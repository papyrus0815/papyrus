import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { EventRepository } from '../domain/event.repository'
import { inferParticipationCountries } from './person-participation'
import { Event } from '../domain/event.entity'
import { AggregateType, EventMethod, Prisma, PrismaClient } from '@prisma/client'
import { PointService } from '../../gamification/application/point.service'
import { completenessBonus } from '../../gamification/domain/point.policy'
import { NotificationService } from '../../notification/application/notification.service'
import { yearPreview } from '../../shared/notification-preview.util'
import {
  EventCountryParticipantInput,
  EventCountryParticipantService,
} from './event-country-participant.service'
import { EventSectionService, type EventSectionInput } from './event-section.service'
import {
  type EventKind,
  type SplitSectionPlan,
  assertCanBecomeCollection,
  assertCanBecomeSingle,
  assertCollectionSections,
  assertParentsAreCollections,
  assertSingleHasNoChildren,
  isDevelopmentSectionType,
} from '../domain/event-kind'

/**
 * updateEvent 계층 트랜잭션이 소비하는 추가 상위 엣지(EventParentLink) 쓰기 계획.
 * - none: 엣지 변경 없음
 * - clearAll: 주 상위 해제 통과 — 소프트삭제-부모(유령) 엣지까지 전부 제거(INV-2)
 * - diff: finalExtras로 전체목록 덮어쓰기 — 삭제는 살아있는 부모의 엣지에만(유령 보존)
 */
type ExtraParentEdgePlan =
  | { kind: 'none' }
  | { kind: 'clearAll' }
  | { kind: 'diff'; finalExtras: string[] }

/** 사건 본문 외의 하위 리소스 — 전부 선택. 생략한 항목은 손대지 않는다. */
/**
 * 참여 인물 한 줄. countryId·historicalCountryId(참여 자격 국가)는 3상:
 * 생략=유지(새 줄이면 인물 국적으로 추론) / null=비움 / 값=설정.
 */
export interface RelatedPersonInput {
  personId: string
  role?: string
  note?: string
  countryId?: string | null
  historicalCountryId?: string | null
  /** 진영(D1) — 생략=유지 / null=해제 */
  sideId?: string | null
}

/** 참여 인물 한 줄 고치기 — personId만 필수, 나머지는 3상(생략=유지 / null·빈 값=비움 / 값=설정) */
export interface RelatedPersonRowPatch {
  personId: string
  role?: string | null
  note?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  sideId?: string | null
}

export interface CreateEventOptions {
  relatedPersons?: RelatedPersonInput[]
  /**
   * 생성과 동시에 기입하는 계층 연결 사유(이 사건=자식) — 유효 쌍은 이번 요청의
   * 주 상위·추가 상위뿐. 엣지 쓰기 뒤 같은 tx에서 applyHierarchyReasons로 적용.
   */
  parentLinkReasons?: Array<{ parentEventId: string; reason: string | null }>
  /**
   * 참여국 — 현대·역사 국가를 한 배열에 섞어 담는다. 배열 순서가 표시 순서이고,
   * 주도국은 `role: 'INITIATOR'`로 표현한다(예전의 primaryCountryId 별표를 대체).
   */
  relatedCountries?: EventCountryParticipantInput[]
  eventSections?: EventSectionInput[]
  eventImages?: Array<{
    imageUrl: string
    caption?: string
    source?: string
    order?: number
    isPrimary?: boolean
  }>
  /** 기존 사건을 하위로 연결 */
  childEventIds?: string[]
  /**
   * 추가 상위 사건 ID 목록(EventParentLink 엣지) — 주 상위(parentEventId)가 있을 때만
   * 허용(INV-2)·주 상위와 중복 금지(INV-1). docs/event-multi-parent-review.md §4.2 W4.
   */
  extraParentEventIds?: string[]
}

export interface UpdateEventOptions
  extends Omit<CreateEventOptions, 'parentLinkReasons'> {
  /**
   * 참여국 전체 목록. undefined=손대지 않음, []=전부 제거.
   * 줄 단위 필드는 3상 — 생략=유지, null=비움, 값=설정.
   */
  relatedCountries?: EventCountryParticipantInput[]
  /**
   * 관련 인물 목록. undefined면 손대지 않음(부분 patch), 빈 배열이면 모두 제거.
   * 자연키(personId) 머지 — 배열 순서가 표시 순서(sortOrder).
   */
  relatedPersons?: RelatedPersonInput[]
  /**
   * 참여 인물 **행 단위 머지** — 나열된 인물 줄의 보낸 필드만(3상). 목록·순서는 손대지 않는다.
   * relatedPersons(전체 목록)와 함께 오면 전체 목록을 먼저 적용한다.
   */
  relatedPersonsPatch?: RelatedPersonRowPatch[]
  /** 참여국 행 단위 머지 — 3상, 목록·순서 무변경. 없는 줄이면 409 */
  relatedCountriesPatch?: EventCountryParticipantInput[]
  /**
   * 계층 연결 사유 — *부분 업서트* 규약(전체목록 아님): undefined=변경 없음, 나열된
   * 쌍만 터치. reason 문자열=업서트, null(또는 공백)=행 삭제. 인접(멤버십) 채널과
   * 독립 — hierarchyTouched 게이트를 태우지 않아 무관 편집이 순환 BFS로 막히지 않는다.
   * parentLinkReasons: 이 사건이 자식인 쌍(상위와의 연결). childLinkReasons: 부모인 쌍.
   * docs/event-subevent-link-reason-review.md §2.2.
   */
  parentLinkReasons?: Array<{ parentEventId: string; reason: string | null }>
  childLinkReasons?: Array<{ childEventId: string; reason: string | null }>
}

@Injectable()
export class EventService {
  constructor(
    @Inject('EventRepository')
    private readonly events: EventRepository,
    private readonly prisma: PrismaClient,
    private readonly pointService: PointService,
    private readonly notificationService: NotificationService,
    private readonly countryParticipants: EventCountryParticipantService,
    private readonly sections: EventSectionService,
  ) {}

  /**
   * 모든 사건 조회
   * @returns 모든 사건 목록
   */
  async getAllEvents(): Promise<Event[]> {
    return this.events.findAll()
  }

  /**
   * ID로 사건 조회
   * @param id 사건 ID
   * @returns 사건 정보
   * @throws NotFoundException 사건을 찾을 수 없는 경우
   */
  async getEventById(id: string): Promise<Event> {
    const event = await this.events.findById(id)
    if (!event) {
      throw new NotFoundException(`Event with id ${id} not found`)
    }

    return event
  }

  /**
   * 상위 사건의 하위 사건 목록 조회
   * @param parentEventId 상위 사건 ID
   * @returns 하위 사건 목록
   * @throws NotFoundException 상위 사건을 찾을 수 없는 경우
   */
  async getEventsByParentId(parentEventId: string): Promise<Event[]> {
    // 상위 사건이 존재하는지 확인
    await this.getEventById(parentEventId)

    return this.events.findByParentEventId(parentEventId)
  }

  /**
   * 사건 생성
   * @param data 사건 생성 데이터
   * @param relatedPersons 관련 인물 목록
   * @param parentLinkReasons 생성과 동시에 기입하는 계층 연결 사유(이 사건=자식)
   * @param sections 섹션 기반 내용 (멘션 정보 포함)
   * @param childEvents 하위 사건 목록 (빠른 등록용)
   * @returns 생성된 사건
   * @throws ConflictException 동일한 제목의 사건이 이미 존재하는 경우
   */
  async createEvent(
    data: Omit<Event, 'id'> & {
    childEvents?: Array<{
      title: string
      startDate?: string
      endDate?: string
      description?: string
      location?: string
      images?: Array<{ imageUrl: string; isPrimary?: boolean }>
    }>
    },
    options: CreateEventOptions = {},
  ): Promise<Event> {
    const {
      relatedPersons,
      parentLinkReasons,
      relatedCountries,
      eventSections,
      eventImages,
      childEventIds,
      extraParentEventIds,
    } = options

    // 중복 체크 — 같은 계정의 미삭제 사건 안에서만(타 계정 제목 충돌·소프트삭제 좀비 제외).
    const existing = await this.events.findByTitle(
      data.title,
      data.createdById ?? undefined,
    )
    if (existing) {
      throw new ConflictException(
        `Event with title ${data.title} already exists`,
      )
    }

    // 상위·하위·추가 상위 연결 가드 — 존재·소유권 + 불변식(INV-1·2) + 순환.
    // (childEventIds는 상대 사건의 부모 FK를 덮어쓰므로 update와 동일하게 가드.)
    const extraIds = [...new Set(extraParentEventIds ?? [])]

    // 종류 규칙(domain/event-kind.ts) — 단일은 하위를 못 갖고, 묶음은 전개 단락을 못 쓰며,
    // 상위로 걸 사건은 묶음이어야 한다.
    const kind: EventKind = data.kind ?? 'SINGLE'
    assertSingleHasNoChildren(
      kind,
      (childEventIds?.length ?? 0) + (data.childEvents?.length ?? 0),
    )
    assertCollectionSections(kind, eventSections)
    await this.assertParentIdsAreCollections([
      ...(data.parentEventId ? [data.parentEventId] : []),
      ...extraIds,
    ])

    if (
      data.parentEventId ||
      (childEventIds && childEventIds.length > 0) ||
      extraIds.length > 0
    ) {
      // INV-2: 추가 상위는 주 상위가 있는 사건에만 — 루트판정 보존. 이 가드가 지키는
      // 루트 정의의 정본은 domain/event-hierarchy.ts(isRootEvent) — 여기는 '루트로
      // 남을 사건인가'라는 시맨틱 검사라 헬퍼 치환 대상이 아니다.
      if (extraIds.length > 0 && !data.parentEventId) {
        throw new ConflictException(
          '주 상위가 없는 사건에는 추가 상위를 연결할 수 없습니다 — 먼저 상위 사건을 지정하세요.',
        )
      }
      // INV-1: 주 상위와 중복 엣지 금지 — 명시 제출은 fail-loud.
      if (data.parentEventId && extraIds.includes(data.parentEventId)) {
        throw new ConflictException(
          '이미 대표 상위 사건입니다 — 추가 상위로 중복 연결할 수 없습니다.',
        )
      }
      await this.assertLinkTargetsOwnedBy(data.createdById, [
        ...(childEventIds ?? []),
        ...(data.parentEventId ? [data.parentEventId] : []),
        ...extraIds,
      ])
      // 순환: 신설 사건이라도 위(주·추가 상위)와 아래(childEventIds)를 동시에 연결하면
      // 생성 즉시 순환이 가능(예: 새 부모 P가 이번에 붙는 자식 C의 자손 — 기존
      // '새 사건은 순환 불가' 전제의 잠복 구멍). 위·아래가 모두 있을 때만 반영 후
      // 그래프로 검사 — 센티널 id는 DB에 없어 childSet 치환으로만 도달된다.
      if (
        (data.parentEventId || extraIds.length > 0) &&
        childEventIds &&
        childEventIds.length > 0
      ) {
        await this.assertNoHierarchyCycle(
          EventService.CREATE_CYCLE_SENTINEL,
          data.parentEventId ?? null,
          childEventIds,
          extraIds,
        )
      }
    }

    // 연결 사유(생성 동시 기입) — 같은 배열 내 중복 쌍 선차단(400). 유효 쌍(주·추가 상위)
    // 검증도 본체 생성 *전*에 한 번 — tx 안 applyHierarchyReasons가 정본이고 이제 본체도 같은
    // tx라 실패하면 통째로 되돌지만, 쓰기 전에 걸러 트랜잭션을 열지 않는 편이 싸다(fail-fast).
    // 삭제 의미(null/공백) 항목은 신설 사건에 지울 행이 없어 no-op — 검증 대상에서 제외. childLinkReasons는 create 범위 외 —
    // 자식 연결 사유는 자식 쪽 편집(PUT parentLinkReasons)으로 단일화된 규약이라 받지 않는다.
    if (parentLinkReasons !== undefined) {
      assertNoDuplicateKey(
        parentLinkReasons,
        (entry) => entry.parentEventId,
        '같은 상위 사건에 대한 연결 사유가 중복 제출되었습니다',
      )
      const validParents = new Set<string>([
        ...(data.parentEventId ? [data.parentEventId] : []),
        ...extraIds,
      ])
      for (const entry of parentLinkReasons) {
        const normalized = (entry.reason ?? '').trim()
        if (normalized && !validParents.has(entry.parentEventId)) {
          throw new BadRequestException(
            '연결되지 않은 상위 사건에는 연결 사유를 기록할 수 없습니다',
          )
        }
      }
    }

    /*
     * 사건 생성 — 본체·단락·이미지·참여국·참여 인물·계층 연결을 **한 트랜잭션**으로.
     *
     * 예전엔 본체를 먼저 커밋한 뒤 나머지를 따로 썼다. 그래서 참여 인물의 국가 FK가 틀리면(P2003)
     * 요청은 400인데 사건·참여국은 이미 저장돼 있었고, 다시 누르면 '이미 있는 사건'(409)이 났다
     * — 인물·진영 없는 사건만 남는 고아. 이제 하나라도 실패하면 사건까지 통째로 되돌린다.
     * 하위 사건 자동 생성·점수·알림은 커밋 뒤에 한다(상위가 커밋돼 있어야 하고, 실패해도 상위는 유지).
     */
    const hasReasonWrites =
      parentLinkReasons !== undefined && parentLinkReasons.length > 0
    const event = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.events.create(data, tx)

        // EventSection 생성
        if (eventSections && eventSections.length > 0) {
          await Promise.all(
            eventSections.map((section, index) =>
              tx.eventSection.create({
                data: {
                  eventId: created.id,
                  title: section.title,
                  content: section.content,
                  order: section.order !== undefined ? section.order : index,
                  sectionType: section.sectionType || 'content',
                },
              }),
            ),
          )
        }

        // EventImage 생성
        if (eventImages && eventImages.length > 0) {
          await Promise.all(
            eventImages.map((image, index) =>
              tx.eventImage.create({
                data: {
                  eventId: created.id,
                  imageUrl: image.imageUrl,
                  caption: image.caption,
                  source: image.source,
                  order: image.order !== undefined ? image.order : index,
                  isPrimary: image.isPrimary !== undefined ? image.isPrimary : index === 0,
                },
              }),
            ),
          )
        }

        // 멘션된 인물 추출 (제거 - 복잡도 감소)
        const allMentionedPersons = new Map<string, string>()

        // 관련 인물 연결 (명시적으로 선택한 인물 + 멘션된 인물)
        const allRelatedPersons = new Map<string, RelatedPersonInput>()

        // 명시적으로 선택한 인물
        if (relatedPersons) {
          relatedPersons.forEach((person) => {
            if (!allRelatedPersons.has(person.personId)) {
              allRelatedPersons.set(person.personId, person)
            }
          })
        }

        // 멘션된 인물 추가 (중복 제거)
        allMentionedPersons.forEach((role, personId) => {
          if (!allRelatedPersons.has(personId)) {
            allRelatedPersons.set(personId, { personId, role })
          }
        })

        // 참여국 — 배열 순서가 표시 순서, 역할은 각 줄이 들고 온다(주도국=INITIATOR).
        // 참여 인물보다 **먼저** 쓴다 — 인물의 참여 자격 국가를 이 참여국에서 추론하기 때문.
        if (relatedCountries && relatedCountries.length > 0) {
          // 국가는 계정별 소유 — 사건 주인 계정의 나라만 붙인다
          await this.countryParticipants.assertNewCountriesOwnedBy(
            tx,
            created.id,
            relatedCountries,
            data.createdById,
          )
          await this.countryParticipants.createAll(
            tx,
            created.id,
            relatedCountries,
          )
        }

        // PersonEvent 생성 — 배열 순서 = 표시 순서(sortOrder), 참여 자격 국가는 안 주면 추론
        if (allRelatedPersons.size > 0) {
          const entries = Array.from(allRelatedPersons.entries())
          const inferred = await inferParticipationCountries(
            tx,
            created.id,
            entries.map(([personId]) => personId),
          )
          await tx.personEvent.createMany({
            data: entries.map(([personId, info], index) => ({
              personId,
              eventId: created.id,
              role: info.role,
              note: info.note,
              sortOrder: index,
              countryId:
                info.countryId !== undefined
                  ? info.countryId
                  : (inferred.get(personId)?.countryId ?? null),
              historicalCountryId:
                info.historicalCountryId !== undefined
                  ? info.historicalCountryId
                  : (inferred.get(personId)?.historicalCountryId ?? null),
            })),
          })
        }

        // 기존 사건을 하위로 연결 + 추가 상위 엣지 + 연결 사유 — 같은 트랜잭션.
        // 신설 사건을 가리키는 기존 엣지는 있을 수 없어 attach collapse는 자연 no-op — 생략.
        if (
          (childEventIds && childEventIds.length > 0) ||
          extraIds.length > 0 ||
          hasReasonWrites
        ) {
          if (childEventIds && childEventIds.length > 0) {
            console.log(
              `🔗 기존 사건 ${childEventIds.length}개를 하위 사건으로 연결...`,
            )
            await tx.event.updateMany({
              where: { id: { in: childEventIds } },
              data: { parentEventId: created.id },
            })
          }
          if (extraIds.length > 0) {
            await tx.eventParentLink.createMany({
              data: extraIds.map((parentId) => ({
                childEventId: created.id,
                parentEventId: parentId,
              })),
              skipDuplicates: true,
            })
          }
          // 순환 재검(HIER-W7) — updateEvent tx 재검의 거울. 사전 BFS와 동일 조건
          // (위·아래 동시 연결일 때만 순환 가능)·동일 인자로, tx 클라이언트를 주입해
          // 이 tx의 엣지·자식 쓰기가 보이는 상태에서 재실행한다. 위반 시 전체 롤백.
          if (
            (data.parentEventId || extraIds.length > 0) &&
            childEventIds &&
            childEventIds.length > 0
          ) {
            await this.assertNoHierarchyCycle(
              EventService.CREATE_CYCLE_SENTINEL,
              data.parentEventId ?? null,
              childEventIds,
              extraIds,
              tx,
            )
          }
          // 연결 사유 — update와 동일하게 엣지 쓰기 *후* 같은 tx에서 적용(방금 쓴 엣지가
          // 유효 쌍으로 보인다). create의 effective 주 상위 = 같은 tx에서 방금 본체에 쓴 parentEventId
          // (본체 쓰기가 이 tx 안에서 먼저 보이므로 update의 '구값 미반영' 문제가 없다).
          if (hasReasonWrites) {
            await this.applyHierarchyReasons(
              tx,
              created.id,
              data.parentEventId ?? null,
              parentLinkReasons,
              undefined,
            )
          }
        }

        return created
      },
      // 본체·단락·이미지·참여국·인물을 한 번에 — 기본 5초는 단락·이미지가 많을 때 빠듯하다
      { timeout: 30_000 },
    )

    if (childEventIds && childEventIds.length > 0) {
      console.log(`✅ ${childEventIds.length}개 사건이 하위 사건으로 연결됨`)
    }

    // 🆕 하위 사건 자동 생성
    if (data.childEvents && Array.isArray(data.childEvents) && data.childEvents.length > 0) {
      console.log(`📝 하위 사건 ${data.childEvents.length}개 생성 시작...`)
      
      for (const childData of data.childEvents) {
        try {
          await this.createEvent({
            title: childData.title,
            description: childData.description || null,
            startDate: childData.startDate ? new Date(childData.startDate) : null,
            endDate: childData.endDate ? new Date(childData.endDate) : null,
            location: childData.location || null,
            parentEventId: event.id, // 방금 생성한 사건을 상위로 설정
            domain: data.domain, // 상위 사건의 분야 상속
            background: null,
            aftermath: null,
            cityId: null,
            administrativeDivisionId: null,
            historicalCountryId: null,
            warCost: null,
            createdById: data.createdById, // 상위 사건의 등록자 상속
          })
          console.log(`✅ 하위 사건 생성 완료: ${childData.title}`)
        } catch (error) {
          console.error(`❌ 하위 사건 생성 실패: ${childData.title}`, error)
          // 하위 사건 생성 실패해도 상위 사건은 유지
        }
      }
    }

    // 게이미피케이션: 등록자에게 점수 적립 (기본 + 완성도 보너스, 하위 사건도 각자 적립됨)
    const completenessSignals =
      (eventImages && eventImages.length > 0 ? 1 : 0) +
      (eventSections && eventSections.length > 0 ? 1 : 0) +
      (data.background ? 1 : 0)
    await this.pointService.awardForCreate(
      data.createdById,
      AggregateType.EVENT,
      event.id,
      completenessBonus(completenessSignals),
    )
    await this.notificationService.notifyEvent(
      event.title,
      EventMethod.CREATE,
      event.id,
      yearPreview(event.startEra, event.startYear),
    )

    return event
  }

  /**
   * 사건 정보 수정
   * @param id 사건 ID
   * @param data 수정할 데이터
   * @returns 수정된 사건
   * @throws NotFoundException 사건을 찾을 수 없는 경우
   * @throws ConflictException 변경하려는 제목이 이미 존재하는 경우
   */
  async updateEvent(
    id: string,
    data: Partial<Omit<Event, 'id'>>,
    options: UpdateEventOptions = {},
  ): Promise<Event> {
    const {
      relatedCountries,
      relatedCountriesPatch,
      relatedPersonsPatch,
      eventSections,
      eventImages,
      childEventIds,
      relatedPersons,
      extraParentEventIds,
      parentLinkReasons,
      childLinkReasons,
    } = options

    // 존재 여부 확인 (소유자 스코프한 제목 중복 검사에 사용)
    const target = await this.getEventById(id)

    // 제목 변경 시 중복 체크 — 같은 계정의 미삭제 사건 안에서, 자기 자신 제외.
    if (data.title) {
      const existing = await this.events.findByTitle(
        data.title,
        target.createdById ?? undefined,
      )
      if (existing && existing.id !== id) {
        throw new ConflictException(
          `Event with title ${data.title} already exists`,
        )
      }
    }

    // 종류 규칙 — 전환 가능 여부·묶음의 전개 단락 금지·단일의 하위 금지·상위는 묶음.
    await this.assertKindRules(
      id,
      (target.kind ?? 'SINGLE') as EventKind,
      data.kind as EventKind | undefined,
      eventSections,
      childEventIds,
      data.parentEventId,
      extraParentEventIds,
    )

    // 상위·하위·추가 상위 연결 검증 — 존재·소유권·불변식(INV-1·2·3)·순환.
    // 순환은 단일 부모 체인이 아닌 '주 상위 FK ∪ 추가 상위 엣지' 합집합 그래프의
    // 반영 후 상향 도달성(BFS)으로 검사한다. 쓰기 시작 전(비트랜잭션 구간 앞)에 전부
    // 검증하고, 통과 시 아래 계층 트랜잭션이 소비할 엣지 쓰기 계획을 받는다.
    const hierarchyTouched =
      data.parentEventId !== undefined ||
      childEventIds !== undefined ||
      extraParentEventIds !== undefined
    let edgePlan: ExtraParentEdgePlan = { kind: 'none' }
    /** tx 내 순환 재검(HIER-W7)이 사전 BFS와 같은 오버레이로 재실행하기 위한 반영 후 상위 집합 */
    let cycleOverlay: { effectiveParentId: string | null; bfsExtras: string[] } | null =
      null
    if (hierarchyTouched) {
      const hierarchyPlan = await this.assertHierarchyLinkable(
        id,
        target,
        data.parentEventId,
        childEventIds,
        extraParentEventIds,
      )
      edgePlan = hierarchyPlan.edgePlan
      cycleOverlay = {
        effectiveParentId: hierarchyPlan.effectiveParentId,
        bfsExtras: hierarchyPlan.bfsExtras,
      }
    }

    // 연결 사유(부분 업서트) — 인접 채널과 독립. 같은 배열 내 중복 쌍은 비결정 동작이라
    // 선차단(400). 유효 쌍(실제 링크) 밖 업서트는 트랜잭션 안에서 반영 후 상태로 검증.
    const reasonsTouched =
      parentLinkReasons !== undefined || childLinkReasons !== undefined
    if (parentLinkReasons !== undefined) {
      assertNoDuplicateKey(
        parentLinkReasons,
        (entry) => entry.parentEventId,
        '같은 상위 사건에 대한 연결 사유가 중복 제출되었습니다',
      )
    }
    if (childLinkReasons !== undefined) {
      assertNoDuplicateKey(
        childLinkReasons,
        (entry) => entry.childEventId,
        '같은 하위 사건에 대한 연결 사유가 중복 제출되었습니다',
      )
    }

    /**
     * 참여국 동기화 — **자연키 머지**(delete-and-recreate 아님).
     * 살아남은 국가의 역할·역할 서술·비고는 요청이 그 필드를 명시하지 않는 한 그대로
     * 산다. 그래서 "국가 칩 하나 추가"가 그 사건의 큐레이션을 지우지 않는다.
     */
    if (relatedCountries !== undefined) {
      await this.prisma.$transaction(async (tx) => {
        // 새로 붙는 나라만 사건 주인 계정 소유인지 본다 — 이미 붙어 있던 줄은 그대로 통과
        await this.countryParticipants.assertNewCountriesOwnedBy(
          tx,
          id,
          relatedCountries,
          target.createdById,
        )
        await this.countryParticipants.sync(tx, id, relatedCountries)
      })
    }
    if (relatedCountriesPatch !== undefined && relatedCountriesPatch.length > 0) {
      await this.prisma.$transaction((tx) =>
        this.countryParticipants.patchRows(tx, id, relatedCountriesPatch),
      )
    }

    // EventSection 업데이트 — id 자연키 머지(단락 id 유지 → 단락이 가리키는 하위 사건·인용이 살아남는다)
    if (eventSections !== undefined) {
      await this.prisma.$transaction((tx) => this.sections.sync(tx, id, eventSections))
    }

    /**
     * EventImage — 통째 교체를 **한 트랜잭션**으로. 예전엔 트랜잭션 밖에서 deleteMany 후 행마다 create라,
     * 중간에 하나라도 실패하면(잘못된 URL 길이 등) 지운 이미지가 돌아오지 않고 사건의 사진이 전부 사라졌다.
     */
    if (eventImages !== undefined) {
      await this.prisma.$transaction(async (tx) => {
        await tx.eventImage.deleteMany({ where: { eventId: id } })
        if (eventImages.length === 0) return
        await tx.eventImage.createMany({
          data: eventImages.map((image, index) => ({
            eventId: id,
            imageUrl: image.imageUrl,
            caption: image.caption,
            source: image.source,
            order: image.order !== undefined ? image.order : index,
            isPrimary: image.isPrimary !== undefined ? image.isPrimary : index === 0,
          })),
        })
      })
    }

    /**
     * 참여 인물 동기화 — 참여국과 같은 **자연키(personId) 머지**를 한 트랜잭션으로.
     *
     * 예전엔 트랜잭션 밖에서 `deleteMany` 후 행마다 `create`(delete-and-recreate)라, 중간에
     * 하나라도 실패하면(같은 인물 중복 → @@unique 위반 등) 이미 지운 참여자가 **통째로 사라졌다**.
     * 이제 요청에 없는 인물만 지우고, 남는 인물은 역할·비고만 갱신(생성 시각 보존)한다.
     * 같은 인물이 두 번 오면 앞의 것 하나로 접는다.
     */
    if (relatedPersons !== undefined) {
      const wanted = new Map<string, RelatedPersonInput>()
      for (const person of relatedPersons) {
        if (person.personId && !wanted.has(person.personId)) {
          wanted.set(person.personId, person)
        }
      }
      await this.prisma.$transaction(async (tx) => {
        /* 진영은 같은 사건의 것이어야 한다 */
        const sideIds = [
          ...new Set([...wanted.values()].map((person) => person.sideId).filter((sideId): sideId is string => !!sideId)),
        ]
        if (sideIds.length > 0) {
          const found = await tx.eventSide.count({ where: { id: { in: sideIds }, eventId: id } })
          if (found !== sideIds.length) {
            throw new BadRequestException('이 사건의 진영이 아닌 sideId가 들어 있습니다.')
          }
        }
        await tx.personEvent.deleteMany({
          where: { eventId: id, personId: { notIn: [...wanted.keys()] } },
        })
        // 참여 자격 국가: 새로 추가되는 인물(!existing)만 추론한다.
        // 기존 행의 (null, null)은 사용자가 '없음'으로 비운 선택일 수 있으므로 순서 변경·추가 시 덮어쓰지 않는다.
        const existing = await tx.personEvent.findMany({
          where: { eventId: id },
          select: { personId: true, countryId: true, historicalCountryId: true },
        })
        const existingById = new Map(existing.map((row) => [row.personId, row]))
        const inferred = await inferParticipationCountries(
          tx,
          id,
          [...wanted.keys()].filter((personId) => !existingById.has(personId)),
        )
        let index = 0
        for (const [personId, person] of wanted) {
          const guess = inferred.get(personId)
          const countryId =
            person.countryId !== undefined ? person.countryId : guess?.countryId
          const historicalCountryId =
            person.historicalCountryId !== undefined
              ? person.historicalCountryId
              : guess?.historicalCountryId
          await tx.personEvent.upsert({
            where: { personId_eventId: { personId, eventId: id } },
            create: {
              personId,
              eventId: id,
              role: person.role,
              note: person.note,
              sortOrder: index,
              countryId: countryId ?? null,
              historicalCountryId: historicalCountryId ?? null,
              sideId: person.sideId ?? null,
            },
            update: {
              role: person.role ?? null,
              note: person.note ?? null,
              // 배열 순서가 곧 표시 순서 — '위로·아래로'가 여기서 저장된다
              sortOrder: index,
              ...(countryId !== undefined && { countryId }),
              ...(historicalCountryId !== undefined && { historicalCountryId }),
              ...(person.sideId !== undefined && { sideId: person.sideId }),
            },
          })
          index += 1
        }
      })
    }

    /**
     * 참여 인물 행 단위 머지 — 고친 인물·고친 필드만. 전체 배열을 보내던 예전 길은 다른 탭이 그새 고친
     * 인물의 역할·비고를 화면의 옛값으로 덮었다. 이미 빠진 인물이면 되살리지 않고 409.
     */
    if (relatedPersonsPatch !== undefined && relatedPersonsPatch.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        const sideIds = [
          ...new Set(relatedPersonsPatch.map((row) => row.sideId).filter((sideId): sideId is string => !!sideId)),
        ]
        if (sideIds.length > 0) {
          const found = await tx.eventSide.count({ where: { id: { in: sideIds }, eventId: id } })
          if (found !== sideIds.length) {
            throw new BadRequestException('이 사건의 진영이 아닌 sideId가 들어 있습니다.')
          }
        }
        for (const row of relatedPersonsPatch) {
          const data: Prisma.PersonEventUncheckedUpdateInput = {}
          if (row.role !== undefined) data.role = row.role?.trim() || null
          if (row.note !== undefined) data.note = row.note?.trim() || null
          if (row.countryId !== undefined) data.countryId = row.countryId || null
          if (row.historicalCountryId !== undefined) data.historicalCountryId = row.historicalCountryId || null
          if (row.sideId !== undefined) data.sideId = row.sideId || null
          const updated = await tx.personEvent.updateMany({
            where: { eventId: id, personId: row.personId },
            data,
          })
          if (updated.count === 0) {
            throw new ConflictException('이미 참여 인물에서 빠진 인물입니다. 화면을 새로 고친 뒤 다시 시도하세요.')
          }
        }
      })
    }

    // 🆕 계층 쓰기(하위 재설정·추가 상위 엣지 diff)와 본체 update를 단일 $transaction으로
    // 원자화 — 기존 '자식 tx vs 본체 쓰기' 분리(부분 실패 시 계층만 반영) 부채 해소.
    //
    // detach는 *살아있는* 자식만(deletedAt:null). 소프트삭제된 자식은 부모 FK를
    // 보존해야 한다 — deleteEvent가 deletedAt만 세팅하고 restoreEvent가 부모를
    // 복원하지 않으므로, 여기서 null로 만들면 복구 시 부모를 영구히 잃는다. 게다가
    // 프론트가 만드는 childEventIds에는 소프트삭제 자식이 애초에 없어(loadEventDetail이
    // deletedAt:null로 걸러 응답) 재링크에서도 빠진다.
    // (존재·소유권·불변식·순환·detach 409는 위 assertHierarchyLinkable에서 선검증.)
    const updated =
      hierarchyTouched || reasonsTouched
        ? await this.prisma.$transaction(async (tx) => {
          if (childEventIds !== undefined) {
            console.log(
              `🔗 기존 사건 ${childEventIds.length}개를 하위 사건으로 연결...`,
            )
            // 분리로 루트가 되는 자식(새 목록에 없는 현행 자식) 선캡처 — detach 후엔
            // parentEventId가 이미 null이라 식별 불가.
            const detachingRows = await tx.event.findMany({
              where: {
                parentEventId: id,
                deletedAt: null,
                ...(childEventIds.length > 0
                  ? { id: { notIn: childEventIds } }
                  : {}),
              },
              select: { id: true },
            })
            await tx.event.updateMany({
              where: { parentEventId: id, deletedAt: null },
              data: { parentEventId: null },
            })
            if (childEventIds.length > 0) {
              await tx.event.updateMany({
                where: { id: { in: childEventIds } },
                data: { parentEventId: id },
              })
              // attach collapse(INV-1): 이 사건을 '추가 상위'로 갖던 자식이 주 상위로
              // 붙으면 중복 엣지가 되므로 자동 제거 — 엣지 축소라 auto-heal 안전.
              await tx.eventParentLink.deleteMany({
                where: { childEventId: { in: childEventIds }, parentEventId: id },
              })
              console.log(`✅ ${childEventIds.length}개 사건이 하위 사건으로 연결됨`)
            }
            if (detachingRows.length > 0) {
              // 루트 승격된 분리 자식의 잔존 엣지 정리(HIER-W6) — 살아있는 부모 엣지는
              // detach 가드(409)가 선차단했으므로 여기 남는 건 유령(소프트삭제 부모)
              // 엣지뿐. INV-2('주 상위 없이 엣지 존속 불가')가 부활 약속에 우선한다
              // (자식측 clearAll/V1-7 규약의 거울).
              await tx.eventParentLink.deleteMany({
                where: {
                  childEventId: { in: detachingRows.map((row) => row.id) },
                },
              })
            }
          }
          if (edgePlan.kind === 'clearAll') {
            // 주 상위 해제(살아있는 추가 상위 0) 통과 — 소프트삭제-부모 엣지까지 정리.
            // '주 상위 없이 엣지 존속 불가'(INV-2) 계약이 부활 약속에 우선한다.
            await tx.eventParentLink.deleteMany({ where: { childEventId: id } })
          } else if (edgePlan.kind === 'diff') {
            // 삭제는 살아있는 부모의 엣지에만(childEventIds detach의 deletedAt:null
            // 정책 거울) — 소프트삭제 부모의 엣지는 보존해 복구 시 관계가 부활한다.
            await tx.eventParentLink.deleteMany({
              where: {
                childEventId: id,
                parentEventId: { notIn: edgePlan.finalExtras },
                parentEvent: { deletedAt: null },
              },
            })
            if (edgePlan.finalExtras.length > 0) {
              await tx.eventParentLink.createMany({
                data: edgePlan.finalExtras.map((parentId) => ({
                  childEventId: id,
                  parentEventId: parentId,
                })),
                skipDuplicates: true,
              })
            }
          }
          // 순환 재검(HIER-W7, V1-5 정공법) — 사전 BFS는 tx 밖 검증이라, 동시 PUT
          // 2건(X→Y·Y→X)이 각자 사전검사를 통과한 뒤 커밋되면 순환이 영구 성립할 수
          // 있다. 계층 쓰기 후·본체 update 전에 tx 클라이언트로 1회 재실행해 위반 시
          // 전체 롤백한다.
          if (cycleOverlay) {
            await this.assertNoHierarchyCycle(
              id,
              cycleOverlay.effectiveParentId,
              childEventIds,
              cycleOverlay.bfsExtras,
              tx,
            )
          }
          // 연결 사유 — 엣지·자식 인접 쓰기 *후* 실행해 엣지 집합은 반영 후 tx 상태로
          // 읽는다(같은 patch가 방금 붙인 링크에도 사유를 쓸 수 있게). 단, 주 상위 FK는
          // 본체 update가 이 뒤에 오므로 DB가 아직 구값 — effective 값(제출값 ?? 기존값)을
          // 인자로 전달한다(HIER-W1). 승격 swap 등은 슬롯만 바꾸므로 쌍 자연키 사유는
          // 자동으로 따라간다(이관 코드 없음).
          if (reasonsTouched) {
            await this.applyHierarchyReasons(
              tx,
              id,
              data.parentEventId !== undefined
                ? data.parentEventId
                : (target.parentEventId ?? null),
              parentLinkReasons,
              childLinkReasons,
            )
          }
          return this.events.update(id, data, tx)
        })
        : await this.events.update(id, data)
    await this.notificationService.notifyEvent(
      updated.title,
      EventMethod.UPDATE,
      updated.id,
      yearPreview(updated.startEra, updated.startYear),
    )
    return updated
  }

  /** create 경로 순환검사용 센티널 id — DB에 존재하지 않아 childSet 치환으로만 도달된다. */
  private static readonly CREATE_CYCLE_SENTINEL = '__create-cycle-sentinel__'

  /**
   * 순환 BFS fail-closed 캡(정책 — docs/event-multi-parent-review.md §4.4).
   * 초과 시 409: 통과(fail-open)는 순환 유입 통로라 금지. 합법 초대형 계보가
   * 오탐되면 이 상수를 튜닝한다(그때 warn 텔레메트리 근거 확보).
   */
  private static readonly CYCLE_MAX_VISITED = 500
  private static readonly CYCLE_MAX_DEPTH = 50

  /**
   * 상위·하위·추가 상위 연결 검증 — 존재·소유권·불변식(INV-1·2·3)·순환.
   * 통과 시 updateEvent의 계층 트랜잭션이 소비할 추가 상위 엣지 쓰기 계획과, tx 내
   * 순환 재검(HIER-W7)이 같은 오버레이로 재실행할 반영 후 상위 집합
   * (effectiveParentId·bfsExtras)을 반환한다.
   *
   * 불변식(docs/event-multi-parent-review.md §4.2 매트릭스):
   * - W1(extras patch): 자기참조·주 상위 중복(a-1)·주 상위 부재(b-추가)·유령 주 상위
   *   상태의 신규 엣지는 409. diff 삭제는 살아있는 부모의 엣지에만.
   * - W2(parent patch): 새 주 상위가 기존 엣지와 겹치면 자동 collapse(스칼라 경유 승격 —
   *   정보 무손실 격 상승). null 해제인데 살아있는 추가 상위 잔존이면 409(b-해제),
   *   통과 시 소프트삭제-부모 엣지까지 정리(clearAll).
   * - W3(childEventIds patch): 분리 예정 자식이 엣지 보유 시 409(몰래 승격·무성 엣지
   *   삭제 금지), 새로 붙는 자식의 기존 엣지는 attach collapse(트랜잭션에서).
   * - 가드 스코프: (b)류 '유효 상태' 검증은 계층 키가 patch에 있을 때만 평가 —
   *   기존/레이스 유입 고아 행이 무관 편집(제목 자동저장 등)을 잠그지 않게 한다.
   *
   * @param id 수정 대상 사건 ID
   * @param target 수정 대상 엔티티(존재 확인 완료 — createdById·parentEventId 사용)
   * @param parentEventId 새 주 상위 — undefined면 변경 없음, null이면 해제(3상)
   * @param childEventIds 새 하위 전체 목록 — undefined면 변경 없음
   * @param extraParentEventIds 새 추가 상위 전체 목록 — undefined면 변경 없음, []면 전부 해제
   */
  private async assertHierarchyLinkable(
    id: string,
    target: Event,
    parentEventId?: string | null,
    childEventIds?: string[],
    extraParentEventIds?: string[],
  ): Promise<{
    edgePlan: ExtraParentEdgePlan
    effectiveParentId: string | null
    bfsExtras: string[]
  }> {
    const childSet = new Set(childEventIds ?? [])
    if (childSet.has(id)) {
      throw new ConflictException('자기 자신을 하위 사건으로 연결할 수 없습니다')
    }
    if (parentEventId === id) {
      throw new ConflictException('자기 자신을 상위 사건으로 지정할 수 없습니다')
    }
    const extrasPatch =
      extraParentEventIds === undefined
        ? undefined
        : [...new Set(extraParentEventIds)]
    if (extrasPatch?.includes(id)) {
      // INV-3
      throw new ConflictException('자기 자신을 추가 상위로 연결할 수 없습니다')
    }

    // 현행 엣지 로드 — 유령(소프트삭제 부모) 판별 포함. 이후 모든 가드가 재사용한다.
    const currentEdges = await this.prisma.eventParentLink.findMany({
      where: { childEventId: id },
      select: {
        parentEventId: true,
        parentEvent: { select: { deletedAt: true } },
      },
    })
    const currentAllExtraIds = currentEdges.map((edge) => edge.parentEventId)
    const currentLiveExtraIds = currentEdges
      .filter((edge) => !edge.parentEvent.deletedAt)
      .map((edge) => edge.parentEventId)
    const ghostExtraIds = currentEdges
      .filter((edge) => edge.parentEvent.deletedAt)
      .map((edge) => edge.parentEventId)
    const knownEdgeSet = new Set(currentAllExtraIds)

    // effective 값 통일 — 가드는 '제출값 ?? DB의 살아있는-부모 엣지' 기준으로 평가한다.
    const effectiveParentId =
      parentEventId === undefined ? (target.parentEventId ?? null) : parentEventId
    const effectiveExtras = extrasPatch ?? currentLiveExtraIds

    // (a-1) INV-1: 명시 제출된 추가 상위가 주 상위와 중복 — fail-loud.
    // (스칼라 경유 — parent patch가 기존 엣지 위로 이동 — 는 아래 (a-2) 자동 collapse.)
    if (
      extrasPatch !== undefined &&
      effectiveParentId &&
      extrasPatch.includes(effectiveParentId)
    ) {
      throw new ConflictException(
        '이미 대표 상위 사건입니다 — 추가 상위로 중복 연결할 수 없습니다.',
      )
    }

    // (b) INV-2: 주 상위 없이 추가 상위 존속 불가 — 방향별 문구. 루트 정의의 정본은
    // domain/event-hierarchy.ts(isRootEvent) — 여기는 effective(제출값 병합) 상태 검사라
    // 헬퍼 치환 대상이 아니다.
    if (effectiveParentId === null && effectiveExtras.length > 0) {
      if (extrasPatch !== undefined) {
        throw new ConflictException(
          '주 상위가 없는 사건에는 추가 상위를 연결할 수 없습니다 — 먼저 상위 사건을 지정하세요.',
        )
      }
      // parentEventId: null 해제 요청인데 살아있는 추가 상위 잔존.
      throw new ConflictException(
        `추가 상위 ${effectiveExtras.length}개가 연결되어 있어 상위를 해제할 수 없습니다 — 추가 상위를 대표로 승격하거나 함께 해제하세요.`,
      )
    }

    // 존재 + 소유권 — 연결에 등장하는 모든 상대 사건을 한 번에 검사.
    // 소프트삭제 통과 예외(역할별 — 전체목록 재전송으로 무관 편집이 404로 막히는 회귀 방지):
    //  · 하위: 이미 이 사건의 자식인 항목만(기존 정책 — 링크 불변)
    //  · 추가 상위: 이미 엣지가 있는 항목만(상세 응답이 걸러 보낸 목록의 재전송 — 링크 불변)
    //  · 새 주 상위: 예외 없음 — 유령 승격 금지(§4.5-4).
    const linkedIds = [
      ...new Set([
        ...(childEventIds ?? []),
        ...(parentEventId ? [parentEventId] : []),
        ...(extrasPatch ?? []),
      ]),
    ]
    if (linkedIds.length > 0) {
      const rows = await this.prisma.event.findMany({
        where: { id: { in: linkedIds } },
        select: {
          id: true,
          createdById: true,
          deletedAt: true,
          parentEventId: true,
        },
      })
      const byId = new Map(rows.map((row) => [row.id, row]))
      for (const linkedId of linkedIds) {
        const row = byId.get(linkedId)
        if (!row) {
          throw new NotFoundException(
            `연결하려는 사건을 찾을 수 없습니다: ${linkedId}`,
          )
        }
        if (row.deletedAt) {
          const asNewParent = linkedId === parentEventId
          const keptChild = childSet.has(linkedId) && row.parentEventId === id
          const keptExtra =
            (extrasPatch?.includes(linkedId) ?? false) && knownEdgeSet.has(linkedId)
          if (asNewParent || !(keptChild || keptExtra)) {
            throw new NotFoundException(
              `연결하려는 사건을 찾을 수 없습니다: ${linkedId}`,
            )
          }
        }
        if (row.createdById !== target.createdById) {
          throw new ForbiddenException('본인이 등록한 사건만 연결할 수 있습니다')
        }
      }
    }

    // (유령) 주 상위가 소프트삭제 상태에서 '신규' 엣지 추가는 409 — UI는 '주 상위 없음'
    // 으로 보이는데 추가 상위만 자라는 모순 차단. 기존 엣지 재전송은 통과(위 예외와 짝).
    // patch로 온 새 주 상위는 위 존재 검사가 유령을 404로 걸렀으므로, 여기 대상은
    // '변경 없음(undefined)'으로 DB에서 온 현행 주 상위뿐이다.
    if (
      extrasPatch !== undefined &&
      effectiveParentId &&
      parentEventId === undefined &&
      extrasPatch.some((pid) => !knownEdgeSet.has(pid))
    ) {
      const parentRow = await this.prisma.event.findUnique({
        where: { id: effectiveParentId },
        select: { deletedAt: true },
      })
      if (parentRow?.deletedAt) {
        throw new ConflictException(
          '현재 상위 사건이 삭제 상태입니다 — 복구하거나 상위를 정리한 뒤 추가 상위를 연결하세요.',
        )
      }
    }

    // W3 detach 가드: 분리 예정 자식이 추가 상위 엣지를 보유하면 409 — 몰래 승격도,
    // 무성 엣지 삭제도 하지 않는다(자식 본인의 주 상위 해제 409와 대칭).
    if (childEventIds !== undefined) {
      const detachRows = await this.prisma.event.findMany({
        where: {
          parentEventId: id,
          deletedAt: null,
          ...(childSet.size > 0 ? { id: { notIn: [...childSet] } } : {}),
        },
        select: { id: true, title: true },
      })
      if (detachRows.length > 0) {
        const blocked = await this.prisma.eventParentLink.findFirst({
          where: {
            childEventId: { in: detachRows.map((row) => row.id) },
            // 유령(소프트삭제 부모) 엣지는 차단 사유가 아니다(HIER-W6) — 상세 응답이
            // 걸러 사용자에게 보이지도 않는 엣지로 분리를 409하면 해소 경로가 없다.
            // 자식측 등가 조작(주 상위 해제)이 currentLiveExtraIds로 유령을 무시하는
            // 것과 대칭. 유령만 남은 자식은 tx에서 잔존 엣지를 정리하고 루트 승격한다.
            parentEvent: { deletedAt: null },
          },
          select: { childEventId: true },
        })
        if (blocked) {
          const blockedTitle =
            detachRows.find((row) => row.id === blocked.childEventId)?.title ??
            blocked.childEventId
          throw new ConflictException(
            `'${blockedTitle}'에 추가 상위가 연결되어 있어 하위에서 분리할 수 없습니다 — 해당 사건에서 추가 상위를 정리하세요.`,
          )
        }
      }
    }

    // 엣지 쓰기 계획 확정
    let edgePlan: ExtraParentEdgePlan = { kind: 'none' }
    if (extrasPatch !== undefined) {
      edgePlan =
        effectiveParentId === null
          ? { kind: 'clearAll' } // (b) 통과 = extras []·주 상위 해제 — 유령 엣지까지 정리
          : { kind: 'diff', finalExtras: extrasPatch }
    } else if (parentEventId !== undefined) {
      if (parentEventId === null) {
        // (b-해제) 통과 = 살아있는 엣지 0 — 잔존 유령 엣지 정리(V1-7: INV-2가 부활 약속에 우선).
        edgePlan = { kind: 'clearAll' }
      } else if (currentAllExtraIds.includes(parentEventId)) {
        // (a-2) 스칼라 경유 승격 — 새 주 상위와 겹치는 엣지 자동 collapse.
        edgePlan = {
          kind: 'diff',
          finalExtras: currentLiveExtraIds.filter((pid) => pid !== parentEventId),
        }
      }
    }

    // 순환 검사 — 반영 후 이 사건의 상위 집합(주 상위 + 엣지, 보존되는 유령 엣지 포함).
    const bfsExtras =
      edgePlan.kind === 'clearAll'
        ? []
        : edgePlan.kind === 'diff'
          ? [...new Set([...edgePlan.finalExtras, ...ghostExtraIds])]
          : currentAllExtraIds
    await this.assertNoHierarchyCycle(id, effectiveParentId, childEventIds, bfsExtras)

    return { edgePlan, effectiveParentId, bfsExtras }
  }

  /**
   * 계층 연결 사유(EventHierarchyReason) 부분 업서트 — 트랜잭션 안에서 인접 쓰기 *후* 실행.
   *
   * 유효 쌍 검증은 반영 후(effective) 상태로 한다:
   *  - parentLinkReasons(이 사건=자식): 유효 상위 = effective 주 상위 ∪ 모든 엣지(살아있는+유령).
   *    주 상위 FK의 본체 update는 이 뒤에 실행되므로 DB 재조회는 항상 '구' 주 상위다 —
   *    호출부가 effective 값(제출값 ?? 기존값)을 effectiveParentId로 넘긴다(HIER-W1).
   *    구 주 상위는 엣지로 잔존(승격 swap·유령)하지 않는 한 유효 집합에서 빠진다.
   *    유령(소프트삭제 부모) 쌍도 허용 — R-1 부활 약속의 거울(재연결 시 사유 부활).
   *  - childLinkReasons(이 사건=부모): 유효 자식 = 살아있는 주 상위 FK 자식(편집 자식 쪽 단일화).
   *
   * reason 정규화: trim 후 빈 문자열이면 행 삭제(NOT NULL 컬럼에 '' 저장 금지). 삭제(빈/누락)는
   * 링크 상태와 무관하게 허용(정리 어포던스). 업서트는 delete-then-create — 이벤트 도메인 관례.
   */
  private async applyHierarchyReasons(
    tx: Prisma.TransactionClient,
    id: string,
    effectiveParentId: string | null,
    parentLinkReasons?: Array<{ parentEventId: string; reason: string | null }>,
    childLinkReasons?: Array<{ childEventId: string; reason: string | null }>,
  ): Promise<void> {
    if (parentLinkReasons !== undefined && parentLinkReasons.length > 0) {
      const edges = await tx.eventParentLink.findMany({
        where: { childEventId: id },
        select: { parentEventId: true },
      })
      // 유령(소프트삭제 부모) 엣지까지 포함 — R-1 부활 약속. effective 주 상위가 유령이어도
      // FK가 여전히 가리키는 상태라면 유효 집합에 든다.
      const validParents = new Set<string>([
        ...(effectiveParentId ? [effectiveParentId] : []),
        ...edges.map((edge) => edge.parentEventId),
      ])
      for (const entry of parentLinkReasons) {
        const normalized = (entry.reason ?? '').trim()
        await tx.eventHierarchyReason.deleteMany({
          where: { childEventId: id, parentEventId: entry.parentEventId },
        })
        if (!normalized) continue
        if (!validParents.has(entry.parentEventId)) {
          throw new BadRequestException(
            '연결되지 않은 상위 사건에는 연결 사유를 기록할 수 없습니다',
          )
        }
        await tx.eventHierarchyReason.create({
          data: {
            childEventId: id,
            parentEventId: entry.parentEventId,
            reason: normalized,
          },
        })
      }
    }

    if (childLinkReasons !== undefined && childLinkReasons.length > 0) {
      const children = await tx.event.findMany({
        where: { parentEventId: id, deletedAt: null },
        select: { id: true },
      })
      const validChildren = new Set(children.map((child) => child.id))
      for (const entry of childLinkReasons) {
        const normalized = (entry.reason ?? '').trim()
        await tx.eventHierarchyReason.deleteMany({
          where: { childEventId: entry.childEventId, parentEventId: id },
        })
        if (!normalized) continue
        if (!validChildren.has(entry.childEventId)) {
          throw new BadRequestException(
            '연결되지 않은 하위 사건에는 연결 사유를 기록할 수 없습니다',
          )
        }
        await tx.eventHierarchyReason.create({
          data: {
            childEventId: entry.childEventId,
            parentEventId: id,
            reason: normalized,
          },
        })
      }
    }
  }

  /**
   * 순환 검사 — '주 상위 FK ∪ 추가 상위 엣지' 합집합 그래프에서 *반영 후* 상태의
   * 상향 BFS 도달성. 레벨 단위 배치 로드(스텝당 이벤트·엣지 각 1쿼리)로 기존
   * 노드당 findUnique N+1을 제거했다. 소프트삭제 무시 — 전 엣지를 걷어, 삭제된
   * 중간 조상을 복구하는 순간 순환이 성립하는 상태를 애초에 차단한다.
   *
   * fail-closed: visited·depth 캡 초과 시 409(§4.4 — 통과는 순환 유입 통로라 금지).
   * visited 재방문은 '해당 노드 확장 생략'(다이아몬드 dedup·기존 데이터의 선재 순환
   * 무한루프 방어)으로, '기존 데이터의 죄'와 '검사 미완'을 구분한다.
   *
   * @param id 수정 대상 — create는 CREATE_CYCLE_SENTINEL(DB에 없어 childSet 치환으로만 도달)
   * @param effectiveParentId 반영 후 주 상위(undefined 해소 완료 값)
   * @param childEventIds 새 하위 전체 목록 — undefined면 변경 없음(절단 분기 비활성)
   * @param extraParentIds 반영 후 이 사건의 추가 상위 엣지(보존 유령 포함)
   * @param db 그래프를 읽을 클라이언트 — tx 내 재검(HIER-W7)은 tx를 주입해 자기 쓰기를 본다
   */
  private async assertNoHierarchyCycle(
    id: string,
    effectiveParentId: string | null,
    childEventIds: string[] | undefined,
    extraParentIds: string[],
    db: Prisma.TransactionClient | PrismaClient = this.prisma,
  ): Promise<void> {
    const childSet = new Set(childEventIds ?? [])
    const start = [
      ...new Set([
        ...(effectiveParentId ? [effectiveParentId] : []),
        ...extraParentIds,
      ]),
    ]
    if (start.length === 0) return

    /** 경로 역추적용 — prev.get(p) = p를 발견한 자식 노드(진단성 409 문구, G3) */
    const prev = new Map<string, string>()
    const visited = new Set(start)
    let frontier = start
    let depth = 0

    while (frontier.length > 0) {
      depth += 1
      if (depth > EventService.CYCLE_MAX_DEPTH) {
        throw new ConflictException(
          '계층이 너무 깊어 순환 검사를 완료할 수 없습니다.',
        )
      }
      const [rows, links] = await Promise.all([
        db.event.findMany({
          where: { id: { in: frontier } },
          select: { id: true, parentEventId: true },
        }),
        db.eventParentLink.findMany({
          where: { childEventId: { in: frontier } },
          select: { childEventId: true, parentEventId: true },
        }),
      ])
      const fkByNode = new Map(rows.map((row) => [row.id, row.parentEventId]))
      const extrasByNode = new Map<string, string[]>()
      for (const link of links) {
        const list = extrasByNode.get(link.childEventId)
        if (list) list.push(link.parentEventId)
        else extrasByNode.set(link.childEventId, [link.parentEventId])
      }

      const next: string[] = []
      for (const nodeId of frontier) {
        const nodeExtras = extrasByNode.get(nodeId) ?? []
        const dbParent = fkByNode.get(nodeId) ?? null
        // 오버레이 — 노드별 *반영 후* 부모 집합 P'(x)
        let parents: (string | null)[]
        if (childSet.has(nodeId)) {
          // 이번 요청으로 이 노드의 주 상위가 id가 될 예정 — 체인을 id로 치환.
          parents = [id, ...nodeExtras]
        } else if (childEventIds !== undefined && dbParent === id) {
          // 현재는 id의 자식이지만 새 목록에 없음 → 분리 예정 — 주 상위 체인 절단.
          // (W3 detach 409가 엣지 보유 자식을 선차단하므로 nodeExtras는 실질 빈
          //  집합이지만, 오버레이는 일반형 유지 — 가드 순서 변경에 견고.)
          parents = [...nodeExtras]
        } else {
          parents = [dbParent, ...nodeExtras]
        }
        for (const parentId of parents) {
          if (!parentId) continue
          if (parentId === id) {
            const pathLabel = await this.cyclePathTitles(nodeId, prev, db)
            throw new ConflictException(
              `순환 계층은 만들 수 없습니다: ${pathLabel} — 지정한 상위가 이 사건의 하위 계보에 있습니다`,
            )
          }
          if (!visited.has(parentId)) {
            visited.add(parentId)
            prev.set(parentId, nodeId)
            next.push(parentId)
          }
        }
      }
      if (visited.size > EventService.CYCLE_MAX_VISITED) {
        throw new ConflictException(
          '계층이 너무 깊어 순환 검사를 완료할 수 없습니다.',
        )
      }
      frontier = next
    }
  }

  /** 순환 검출 지점부터 prev 포인터 역추적으로 경로 사건 제목 최대 3개(진단성 — G3). */
  private async cyclePathTitles(
    fromNodeId: string,
    prev: Map<string, string>,
    db: Prisma.TransactionClient | PrismaClient = this.prisma,
  ): Promise<string> {
    const pathIds: string[] = []
    let cursor: string | undefined = fromNodeId
    while (cursor && pathIds.length < 3) {
      pathIds.push(cursor)
      cursor = prev.get(cursor)
    }
    const rows = await db.event.findMany({
      where: { id: { in: pathIds } },
      select: { id: true, title: true },
    })
    const titleById = new Map(rows.map((row) => [row.id, row.title]))
    return pathIds
      .map((nodeId) => `'${titleById.get(nodeId) ?? nodeId}'`)
      .join(' → ')
  }

  /**
   * 연결 대상 존재·소유권만 검증 — create 경로용(새 사건은 어떤 체인에도 없어
   * 순환이 불가능하므로 순환 워크는 생략). childEventIds는 상대 사건의
   * parentEventId를 덮어쓰는 쓰기라 소유권 검증 없이는 타 계정 사건 탈취 통로가 된다.
   */
  /** 상위로 걸려는 사건이 모두 묶음인가 — 단일 사건 아래로의 연결은 어느 경로로도 막는다 */
  private async assertParentIdsAreCollections(parentIds: string[]): Promise<void> {
    if (parentIds.length === 0) return
    const parents = await this.prisma.event.findMany({
      where: { id: { in: [...new Set(parentIds)] } },
      select: { id: true, title: true, kind: true },
    })
    assertParentsAreCollections(parents)
  }

  /** 살아 있는 하위 수 — 주 상위 FK + 추가 상위 엣지 */
  private async countLiveChildren(id: string): Promise<number> {
    const [primary, extra] = await Promise.all([
      this.prisma.event.count({ where: { parentEventId: id, deletedAt: null } }),
      this.prisma.eventParentLink.count({
        where: { parentEventId: id, childEvent: { deletedAt: null } },
      }),
    ])
    return primary + extra
  }

  /**
   * 수정 요청의 종류 규칙 — 반영 후 종류(nextKind) 기준으로 검사한다.
   *  - 단일: 하위 목록을 보내면 비어 있어야 하고, 묶음에서 내려오면 남은 하위가 0이어야 한다.
   *  - 묶음: 보낸 단락에 전개가 없어야 하고, 단일에서 올라오면 기존 전개 단락이 0이어야 한다
   *    (있으면 POST /events/:id/split 로 나눈다).
   *  - 새로 거는 주 상위·추가 상위는 묶음이어야 한다.
   */
  private async assertKindRules(
    id: string,
    currentKind: EventKind,
    requestedKind: EventKind | undefined,
    eventSections: EventSectionInput[] | undefined,
    childEventIds: string[] | undefined,
    parentEventId: string | null | undefined,
    extraParentEventIds: string[] | undefined,
  ): Promise<void> {
    const nextKind = requestedKind ?? currentKind
    if (nextKind === 'SINGLE') {
      if (childEventIds !== undefined) assertSingleHasNoChildren('SINGLE', childEventIds.length)
      if (currentKind === 'COLLECTION') {
        assertCanBecomeSingle(
          childEventIds !== undefined ? childEventIds.length : await this.countLiveChildren(id),
        )
      }
    } else {
      assertCollectionSections('COLLECTION', eventSections)
      if (currentKind === 'SINGLE' && eventSections === undefined) {
        const sections = await this.prisma.eventSection.findMany({
          where: { eventId: id },
          select: { sectionType: true },
        })
        assertCanBecomeCollection(
          sections.filter((section) => isDevelopmentSectionType(section.sectionType)).length,
        )
      }
    }
    await this.assertParentIdsAreCollections([
      ...(parentEventId ? [parentEventId] : []),
      ...(extraParentEventIds ?? []),
    ])
  }

  /**
   * 단일 → 묶음 전환('하위 사건으로 나누기') — 한 트랜잭션.
   *
   * 전개 단락마다 행선지를 받는다. CHILD는 단락 **행 자체를 옮긴다**(eventId 교체) — 본문·인용이
   * 그대로 하위 사건의 전개 단락이 된다. 단락이 이미 하위 사건을 가리키면(D2 subjectEventId)
   * 새로 만들지 않고 그 사건으로 옮긴다. 배경·여파는 유형만 바꾸고, DROP은 지운다.
   * 새 하위의 등록자·갈래는 상위를 따른다(갈래는 상세에서 바로 고칠 수 있다).
   */
  async splitIntoChildren(
    id: string,
    plans: SplitSectionPlan[],
  ): Promise<{ createdChildIds: string[]; movedToExistingChild: number }> {
    const target = await this.getEventById(id)
    if (target.kind === 'COLLECTION') {
      throw new ConflictException('이미 묶음 사건입니다.')
    }
    const sections = await this.prisma.eventSection.findMany({
      where: { eventId: id },
      orderBy: { order: 'asc' },
      select: { id: true, title: true, sectionType: true, subjectEventId: true },
    })
    const development = sections.filter((section) => isDevelopmentSectionType(section.sectionType))
    const developmentIds = new Set(development.map((section) => section.id))
    const planById = new Map<string, SplitSectionPlan>()
    for (const plan of plans) {
      if (!developmentIds.has(plan.sectionId)) {
        throw new BadRequestException(`이 사건의 전개 단락이 아닙니다: ${plan.sectionId}`)
      }
      if (planById.has(plan.sectionId)) {
        throw new BadRequestException('같은 단락이 두 번 지정되었습니다')
      }
      planById.set(plan.sectionId, plan)
    }
    const unplanned = development.filter((section) => !planById.has(section.id))
    if (unplanned.length > 0) {
      throw new BadRequestException(
        `전개 단락 ${unplanned.length}개의 행선지가 빠졌습니다 — 묶음 사건에는 전개 단락이 남을 수 없습니다.`,
      )
    }

    // 단락이 가리키는 기존 하위가 묶음이면 전개 단락을 받을 수 없다(묶음의 전개는 그 아래 하위가 맡는다).
    const subjectIds = development
      .filter((section) => planById.get(section.id)!.to === 'CHILD' && section.subjectEventId)
      .map((section) => section.subjectEventId!)
    if (subjectIds.length > 0) {
      const collectionSubject = await this.prisma.event.findFirst({
        where: { id: { in: subjectIds }, kind: 'COLLECTION' },
        select: { title: true },
      })
      if (collectionSubject) {
        throw new BadRequestException(
          `'${collectionSubject.title}'은(는) 묶음 사건이라 전개 단락을 받을 수 없습니다 — 배경·여파로 보내세요.`,
        )
      }
    }

    // 새 하위 사건 제목 — 비지 않아야 하고, 같은 계정 안에서 겹치지 않아야 한다(createEvent와 같은 규칙).
    const newChildTitles = new Map<string, string>()
    for (const section of development) {
      const plan = planById.get(section.id)!
      if (plan.to !== 'CHILD' || section.subjectEventId) continue
      const title = (plan.title ?? section.title).trim()
      if (!title) {
        throw new BadRequestException('하위 사건이 될 단락에 제목이 없습니다 — 제목을 정해 주세요.')
      }
      newChildTitles.set(section.id, title)
    }
    const titles = [...newChildTitles.values()]
    if (new Set(titles).size !== titles.length) {
      throw new BadRequestException('새 하위 사건 제목이 서로 겹칩니다.')
    }
    for (const title of titles) {
      const existing = await this.events.findByTitle(title, target.createdById ?? undefined)
      if (existing) throw new ConflictException(`'${title}' 사건이 이미 있습니다 — 다른 제목을 정해 주세요.`)
    }

    const createdChildIds: string[] = []
    let movedToExistingChild = 0
    await this.prisma.$transaction(async (tx) => {
      for (const section of development) {
        const plan = planById.get(section.id)!
        if (plan.to === 'DROP') {
          await tx.eventSection.delete({ where: { id: section.id } })
          continue
        }
        if (plan.to === 'BACKGROUND' || plan.to === 'AFTERMATH') {
          await tx.eventSection.update({
            where: { id: section.id },
            data: {
              sectionType: plan.to === 'BACKGROUND' ? 'background' : 'aftermath',
              subjectEventId: null,
            },
          })
          continue
        }
        let childId = section.subjectEventId
        if (childId) {
          movedToExistingChild += 1
        } else {
          const child = await tx.event.create({
            data: {
              title: newChildTitles.get(section.id)!,
              kind: 'SINGLE',
              parentEventId: id,
              domain: target.domain,
              createdById: target.createdById,
              startDate: plan.start?.date ?? null,
              startDatePrecision: plan.start ? (plan.startDatePrecision ?? 'day') : null,
              startEra: plan.start?.era ?? null,
              startYear: plan.start?.year ?? null,
              startMonth: plan.start?.month ?? null,
              startDay: plan.start?.day ?? null,
              endDate: plan.end?.date ?? null,
              endDatePrecision: plan.end ? (plan.endDatePrecision ?? 'day') : null,
              endEra: plan.end?.era ?? null,
              endYear: plan.end?.year ?? null,
              endMonth: plan.end?.month ?? null,
              endDay: plan.end?.day ?? null,
            },
            select: { id: true },
          })
          childId = child.id
          createdChildIds.push(child.id)
        }
        const last = await tx.eventSection.aggregate({
          where: { eventId: childId },
          _max: { order: true },
        })
        await tx.eventSection.update({
          where: { id: section.id },
          data: {
            eventId: childId,
            sectionType: 'narrative',
            subjectEventId: null,
            order: (last._max.order ?? -1) + 1,
          },
        })
      }
      await tx.event.update({ where: { id }, data: { kind: 'COLLECTION' } })
    })
    return { createdChildIds, movedToExistingChild }
  }

  private async assertLinkTargetsOwnedBy(
    ownerId: string | null | undefined,
    linkedIds: string[],
  ): Promise<void> {
    const unique = [...new Set(linkedIds)]
    if (unique.length === 0) return
    const rows = await this.prisma.event.findMany({
      where: { id: { in: unique } },
      select: { id: true, createdById: true, deletedAt: true },
    })
    const byId = new Map(rows.map((row) => [row.id, row]))
    for (const linkedId of unique) {
      const row = byId.get(linkedId)
      if (!row || row.deletedAt) {
        throw new NotFoundException(
          `연결하려는 사건을 찾을 수 없습니다: ${linkedId}`,
        )
      }
      if (row.createdById !== ownerId) {
        throw new ForbiddenException('본인이 등록한 사건만 연결할 수 있습니다')
      }
    }
  }

  /**
   * 사건 삭제 (소프트 삭제)
   * @param id 사건 ID
   * @param userId 삭제하는 사용자 ID
   * @throws NotFoundException 사건을 찾을 수 없는 경우
   */
  async deleteEvent(
    id: string,
    userId?: string,
    options: { withChildren?: boolean } = {},
  ): Promise<{ deletedChildCount: number }> {
    // 존재 여부 확인 (라벨용으로 캡처)
    const event = await this.getEventById(id)
    /** 한 번의 삭제에 같은 시각을 찍는다 — 복구가 '같이 지운 하위'를 이 시각으로 알아본다 */
    const deletedAt = new Date()

    /**
     * 하위도 함께 휴지통으로 — 1차세계대전(하위 18건)을 지우면 하위가 전부 최상위로 흩어지고, 묶음을 복구해도
     * 돌아오지 않았다. 이 경로는 하위를 **옮기지 않고**(상위 연결 보존) 같은 deletedAt으로 함께 지운다.
     * restoreEvent가 같은 시각에 지워진 하위를 함께 되살린다.
     */
    if (options.withChildren) {
      const descendantIds = await this.collectDescendantIds(id, { deletedAt: null })
      await this.prisma.$transaction(async (tx) => {
        await tx.event.updateMany({
          where: { id: { in: [id, ...descendantIds] } },
          data: { deletedAt, deletedById: userId || null },
        })
      })
      for (const descendantId of descendantIds) {
        await this.pointService.revokeForRecord(AggregateType.EVENT, descendantId)
      }
      await this.pointService.revokeForRecord(AggregateType.EVENT, id)
      await this.notificationService.notifyEvent(
        event.title,
        EventMethod.DELETE,
        id,
        yearPreview(event.startEra, event.startYear),
      )
      return { deletedChildCount: descendantIds.length }
    }

    /**
     * 자식 재배치 + 소프트 삭제를 한 트랜잭션으로.
     *
     * 왜 필요한가: 목록 API는 루트(parentEventId IS NULL)만 페이징하고 자식은 부모의
     * childEvents include로만 싣는다. 부모에 deletedAt만 세팅하면 그 부모는 루트
     * 쿼리에서 빠지고, 살아있는 자식들은 parentEventId가 남아 루트도 아니라서
     * *어느 뷰에도 나타나지 않는* 고아가 된다(2026-07-28 검토 P1-6).
     *
     * 재배치 규칙은 완전삭제(permanentlyDeleteEvent)의 확립된 규약을 따른다 —
     * 추가 상위(EventParentLink)가 있으면 가장 오래된 엣지를 주 상위로 승격해
     * 사용자가 기록한 연결을 보존하고(INV-2: 추가 상위는 주 상위 필수), 엣지가
     * 없으면 최상위로 올린다.
     *
     * 대상은 *살아있는* 자식만이다. 소프트삭제된 자식은 부모 FK를 보존해야 한다 —
     * restoreEvent가 부모를 복원하지 않으므로 여기서 끊으면 복구 시 부모를 영구히
     * 잃는다(updateEvent의 detach 규약과 동일).
     *
     * 트레이드오프: 이 사건을 복구해도 승격된 자식은 되돌아오지 않는다. 프론트
     * 확인 다이얼로그가 이 사실을 사전 고지한다.
     */
    await this.prisma.$transaction(async (tx) => {
      const liveChildren = await tx.event.findMany({
        where: { parentEventId: id, deletedAt: null },
        select: { id: true },
      })

      if (liveChildren.length > 0) {
        const childIds = liveChildren.map((child) => child.id)
        const links = await tx.eventParentLink.findMany({
          where: {
            childEventId: { in: childIds },
            parentEventId: { not: id }, // INV-1 방어 — 삭제 대상으로의 승격 금지
            // 유령(소프트삭제 부모) 엣지 승격 금지(HIER-W2) — 승격하면 자식의 주 상위가
            // 소프트삭제 사건이 되어 루트도 자식도 아닌 고아로 전 뷰에서 소실(P1-6 부활).
            parentEvent: { deletedAt: null },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, childEventId: true, parentEventId: true },
        })

        const promotionByChild = new Map<
          string,
          { id: string; parentEventId: string }
        >()
        for (const link of links) {
          if (!promotionByChild.has(link.childEventId)) {
            promotionByChild.set(link.childEventId, link)
          }
        }

        for (const [childId, link] of promotionByChild) {
          await tx.event.update({
            where: { id: childId },
            data: { parentEventId: link.parentEventId },
          })
          await tx.eventParentLink.delete({ where: { id: link.id } })
        }

        // 승격할 (살아있는) 엣지가 없던 자식은 최상위로.
        const orphanIds = childIds.filter(
          (childId) => !promotionByChild.has(childId),
        )
        if (orphanIds.length > 0) {
          await tx.event.updateMany({
            where: { id: { in: orphanIds } },
            data: { parentEventId: null },
          })
          // 루트 승격된 자식의 잔존(유령) 엣지 정리 — INV-2('주 상위 없이 엣지 존속
          // 불가')가 소프트삭제-부모 엣지의 부활 약속에 우선한다(clearAll/V1-7 규약의
          // 거울). 살아있는 엣지가 있었다면 위에서 승격됐으므로 여기 남는 건 유령뿐.
          await tx.eventParentLink.deleteMany({
            where: { childEventId: { in: orphanIds } },
          })
        }
      }

      // 소프트 삭제: deletedAt 설정
      await tx.event.update({
        where: { id },
        data: {
          deletedAt,
          deletedById: userId || null,
        },
      })
    })

    // 게이미피케이션: 소프트 삭제 시 점수 회수(어뷰징 방지). 복구 시 복원됨.
    await this.pointService.revokeForRecord(AggregateType.EVENT, id)
    await this.notificationService.notifyEvent(
      event.title,
      EventMethod.DELETE,
      id,
      yearPreview(event.startEra, event.startYear),
    )

    console.log(`🗑️ 사건 소프트 삭제: ${id} (휴지통 ${EventService.TRASH_RETENTION_DAYS}일 보관)`)
    return { deletedChildCount: 0 }
  }

  /** 휴지통 보관 기간 — 지나면 매일 정리 작업(EventTrashCleanupTask)이 영구 삭제한다 */
  static readonly TRASH_RETENTION_DAYS = 30

  /**
   * 하위 전부의 id(너비 우선, 깊이 상한 12) — where로 살아있는 것만·특정 시각에 지워진 것만을 고른다.
   * 순환 데이터가 있어도 방문 표시로 멈춘다.
   */
  private async collectDescendantIds(
    rootId: string,
    where: { deletedAt: Date | null },
  ): Promise<string[]> {
    const seen = new Set<string>([rootId])
    const result: string[] = []
    let frontier = [rootId]
    for (let depth = 0; depth < 12 && frontier.length > 0; depth += 1) {
      const rows = await this.prisma.event.findMany({
        where: { parentEventId: { in: frontier }, deletedAt: where.deletedAt },
        select: { id: true },
      })
      frontier = []
      for (const row of rows) {
        if (seen.has(row.id)) continue
        seen.add(row.id)
        result.push(row.id)
        frontier.push(row.id)
      }
    }
    return result
  }

  /**
   * 삭제된 사건 목록 조회
   */
  async getDeletedEvents(userId: string): Promise<any[]> {
    const events = await this.prisma.event.findMany({
      where: {
        createdById: userId,
        deletedAt: { not: null },
      },
      orderBy: { deletedAt: 'desc' },
    })
    
    return events
  }

  /**
   * 사건 복구
   */
  async restoreEvent(id: string, userId: string): Promise<any> {
    const event = await this.prisma.event.findUnique({
      where: { id },
    })
    
    if (!event) {
      throw new NotFoundException('사건을 찾을 수 없습니다.')
    }

    if (event.createdById !== userId) {
      throw new ForbiddenException('본인이 삭제한 사건만 복구할 수 있습니다.')
    }
    
    /**
     * 유령 부모 가드 — 주 상위가 소프트삭제된 상태로 복구하면 그 사건은 되살아나되
     * **어느 목록에도 안 나온다**: 루트 목록은 parentEventId가 있어서 빼고, 부모는
     * 삭제돼 있어 그 하위로도 도달할 수 없다(휴지통에서 꺼냈는데 사라지는 것처럼 보임).
     *
     * 그래서 부모가 죽어 있으면 **최상위로 올려** 복구하고 그 사실을 응답으로 고지한다.
     * ⚠️ 이때 `extraParentLinks`를 같은 트랜잭션에서 반드시 비운다 — INV-2('추가 상위는
     * 주 상위가 있는 사건에만')가 곧바로 깨지기 때문. 이 정리를 빠뜨린 가드는
     * 가드 자체가 불변식 위반의 원천이 된다.
     */
    // 상위가 그사이 단일 사건이 됐어도 그 아래로는 못 돌아간다(단일은 하위를 갖지 않는다) — 같은 처리.
    const liveParent = event.parentEventId
      ? await this.prisma.event.findFirst({
          where: { id: event.parentEventId, deletedAt: null, kind: 'COLLECTION' },
          select: { id: true },
        })
      : null
    const restoredAsRoot = Boolean(event.parentEventId) && !liveParent

    const restored = await this.prisma.$transaction(async (tx) => {
      if (restoredAsRoot) {
        await tx.eventParentLink.deleteMany({ where: { childEventId: id } })
      }
      return tx.event.update({
        where: { id },
        data: {
          deletedAt: null,
          deletedById: null,
          ...(restoredAsRoot ? { parentEventId: null } : {}),
        },
      })
    })

    /**
     * 같이 지운 하위 — 이 사건과 **같은 시각에** 지워진 하위(하위도 함께 삭제한 경우)를 함께 되살린다.
     * 상위 연결은 지울 때 보존했으므로 그대로 제자리다. 따로따로 지운 하위(시각이 다름)는 건드리지 않는다.
     */
    const batchChildIds = event.deletedAt
      ? await this.collectDescendantIds(id, { deletedAt: event.deletedAt })
      : []
    if (batchChildIds.length > 0) {
      await this.prisma.event.updateMany({
        where: { id: { in: batchChildIds } },
        data: { deletedAt: null, deletedById: null },
      })
    }

    // 게이미피케이션: 복구 시 회수했던 점수 복원
    await this.pointService.restoreForRecord(AggregateType.EVENT, id)
    for (const childId of batchChildIds) {
      await this.pointService.restoreForRecord(AggregateType.EVENT, childId)
    }

    console.log(
      `♻️ 사건 복구: ${id}${restoredAsRoot ? ' (상위가 삭제돼 최상위로 복구)' : ''}`,
    )
    // 호출부(컨트롤러)가 사용자에게 '최상위로 복구됐다'고 알릴 수 있도록 플래그를 얹는다.
    return { ...restored, restoredAsRoot, restoredChildCount: batchChildIds.length }
  }

  /**
   * 사건 완전 삭제
   */
  async permanentlyDeleteEvent(id: string, userId: string): Promise<void> {
    const event = await this.prisma.event.findUnique({
      where: { id },
    })
    
    if (!event) {
      throw new NotFoundException('사건을 찾을 수 없습니다.')
    }

    if (event.createdById !== userId) {
      throw new ForbiddenException('본인이 삭제한 사건만 완전히 삭제할 수 있습니다.')
    }
    // 휴지통을 거친 사건만 — API가 살아있는 사건도 바로 지울 수 있었다(되돌릴 길 없는 경로)
    if (!event.deletedAt) {
      throw new ConflictException('휴지통에 있는 사건만 영구 삭제할 수 있습니다 — 먼저 삭제하세요.')
    }
    await this.hardDeleteWithBatch(id, event.deletedAt)
  }

  /**
   * 휴지통 정리 — 보관 기간이 지난 사건을 영구 삭제한다(매일 EventTrashCleanupTask). 같이 지운 하위는
   * 상위와 함께 사라진다. 하나가 실패해도 나머지는 계속한다.
   */
  async purgeExpiredTrash(retentionDays = EventService.TRASH_RETENTION_DAYS): Promise<number> {
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)
    const expired = await this.prisma.event.findMany({
      where: { deletedAt: { lt: cutoff } },
      orderBy: { deletedAt: 'asc' },
      select: { id: true, deletedAt: true },
    })
    let removed = 0
    for (const item of expired) {
      const still = await this.prisma.event.findUnique({ where: { id: item.id }, select: { deletedAt: true } })
      if (!still?.deletedAt) continue // 앞선 상위와 함께 이미 사라졌거나 그사이 복구됨
      try {
        removed += await this.hardDeleteWithBatch(item.id, still.deletedAt)
      } catch (error) {
        console.error(`휴지통 정리 실패: ${item.id}`, error)
      }
    }
    return removed
  }

  /** 영구 삭제 + 같은 시각에 함께 지워진 하위(깊은 것부터). 지운 건수 */
  private async hardDeleteWithBatch(id: string, deletedAt: Date): Promise<number> {
    const batchChildIds = await this.collectDescendantIds(id, { deletedAt })
    for (const childId of [...batchChildIds].reverse()) {
      await this.hardDeleteEvent(childId)
    }
    await this.hardDeleteEvent(id)
    return batchChildIds.length + 1
  }

  /** 영구 삭제 본체 — 소유·휴지통 확인은 호출부가 한다 */
  private async hardDeleteEvent(id: string): Promise<void> {
    // 완전 삭제 — ParentChildEvent FK가 SetNull이라 주-자식의 FK는 앱이 개입 못 하는
    // 지점에서 무통보 NULL이 되는데, 자식의 event_parent_link는 이 사건의 Cascade 대상이
    // 아니라 잔존해 INV-2(추가 상위는 주 상위 필수)가 DB 레벨에서 깨진다.
    // → 엣지 보유 자식은 최소 엣지(createdAt asc → id asc)를 주 상위로 자동 승격 후 삭제.
    //   완전삭제는 이미 파괴적 confirm을 거친 맥락 — 남은 상위 연결은 사용자가 기록한
    //   정보라 보존을 우선한다(G4). 소프트삭제된 자식도 포함(엣지 불변식은 자식 생존과 무관).
    //   docs/event-multi-parent-review.md §4.6.
    await this.prisma.$transaction(async (tx) => {
      const children = await tx.event.findMany({
        where: { parentEventId: id },
        select: { id: true },
      })
      if (children.length > 0) {
        const links = await tx.eventParentLink.findMany({
          where: {
            childEventId: { in: children.map((child) => child.id) },
            parentEventId: { not: id }, // INV-1 위반 데이터 방어 — 삭제 대상으로의 승격 금지
            // 유령(소프트삭제 부모) 엣지 승격 금지(HIER-W2) — deleteEvent와 동일 규약.
            parentEvent: { deletedAt: null },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, childEventId: true, parentEventId: true },
        })
        const promotionByChild = new Map<
          string,
          { id: string; parentEventId: string }
        >()
        for (const link of links) {
          if (!promotionByChild.has(link.childEventId)) {
            promotionByChild.set(link.childEventId, link)
          }
        }
        for (const [childId, link] of promotionByChild) {
          await tx.event.update({
            where: { id: childId },
            data: { parentEventId: link.parentEventId },
          })
          await tx.eventParentLink.delete({ where: { id: link.id } })
        }
        // 승격 못 한 자식은 본체 delete의 SetNull로 루트가 된다 — 잔존(유령) 엣지를
        // 같은 tx에서 정리해 INV-2가 DB 레벨에서 깨지지 않게 한다(부활 약속보다 우선,
        // clearAll/V1-7 규약의 거울). 이 사건으로의 엣지는 Cascade가 지우므로 무해 중복.
        const orphanIds = children
          .map((child) => child.id)
          .filter((childId) => !promotionByChild.has(childId))
        if (orphanIds.length > 0) {
          await tx.eventParentLink.deleteMany({
            where: { childEventId: { in: orphanIds } },
          })
        }
      }
      // 이후 본체 delete — SetNull은 엣지 없는 자식(정상 루트 승격)에만 발화하고,
      // 이 사건을 부모로 갖는 엣지 행은 Cascade로 동반 소멸한다.
      await this.events.delete(id, tx)
    })
    // 게이미피케이션: 소프트 삭제 단계에서 회수됐겠지만, 활성 상태에서 바로 완전삭제된 경우 대비(멱등)
    await this.pointService.revokeForRecord(AggregateType.EVENT, id)
    console.log(`🔥 사건 완전 삭제: ${id}`)
  }
}

/** 같은 키가 배열에 두 번 이상이면 400 — 부분 업서트의 비결정 동작 차단(연결 사유). */
function assertNoDuplicateKey<T>(
  items: T[],
  keyOf: (item: T) => string,
  message: string,
): void {
  const seen = new Set<string>()
  for (const item of items) {
    const key = keyOf(item)
    if (seen.has(key)) throw new BadRequestException(message)
    seen.add(key)
  }
}

