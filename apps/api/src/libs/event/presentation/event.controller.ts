import { reignWhere, tenureWhere } from '../../person/infrastructure/office-holding.query'
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  Request,
  Patch,
  UseGuards,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'

import { ApiTags } from '@nestjs/swagger'
import { EventService } from '../application/event.service'
import {
  describeDeathAtEvent,
  describeExistenceMismatch,
  describeLifespanMismatch,
  keyRange,
  partsOf,
  resolveOfficesAtEvent,
  signedYearOfDate,
} from '../application/person-participation'
import { formatSeriesEditionBadge } from '../domain/event-series-forecast'
import { MilitaryEventService } from '../application/military-event.service'
import { EventSideService } from '../application/event-side.service'
import { EventSeriesService } from '../application/event-series.service'
import { columnsToPoint } from '../../shared/structured-point'
import {
  primaryRowsByKey,
  removeSwitchedParticipant,
  switchParticipantSide,
} from '../application/event-country-participant.service'
import { EventRelationService } from '../application/event-relation.service'
import {
  CreateEventDto,
  UpdateEventDto,
  EventResponseDto,
  EventLinkCandidateDto,
  CountryStatehoodEventsDto,
  StatehoodEventDto,
  ContemporaryLeaderCandidateDto,
  CreateEventRelationDto,
  UpdateEventRelationDto,
  EventRelationItemDto,
  SplitEventDto,
  SplitEventResponseDto,
} from './dto'
import { Event } from '../domain/event.entity'
import { ROOT_EVENT_WHERE } from '../domain/event-hierarchy'
import { EventCountryRole, EventOrganizationRole, PrismaClient } from '@prisma/client'
import { resolveLinkedHistoricalCountryIds } from '../../country/domain/country-scope.util'
import { toEventPhaseDto } from './event-phase.controller'
import { assertEventOwnership, ensureEventOwnership } from '../domain/event-ownership'
import { formatEventDate, parseEventDate } from '../domain/event-date'
import { parseEventDomain, type EventDomainValue } from '../domain/event-domain'
import { parseEventTypes } from '../domain/event-type'
import { displayPersonName } from '../../shared/person-display-name'

/** 방문(놀러가기)용 사건 카드 — 제목·날짜·카테고리만(상세·본문·하위사건·이미지 미개방, 읽기전용) */
export interface VisitedEventCardDto {
  id: string
  title: string
  startEra: string | null
  startYear: number | null
  startDate: string | null
  /** 분야 */
  domain: EventDomainValue
}

/**
 * 목록 응답에서 빼는 본문 필드.
 *
 * background·aftermath는 상세 화면 전용 리치텍스트인데 목록 쿼리가 include만 쓰다 보니
 * 스칼라가 전부 딸려와 그대로 실려 나갔다. 실측(GET /events?limit=100, 사건 138건):
 * 페이로드 310,208 B 중 background 61,308 B(19.8%) · aftermath 16,573 B(5.3%)로
 * **목록이 읽지 않는 리치텍스트가 25.1%**였고, 카탈로그는 autoLoadAll로 전 페이지를
 * 자동 소진하므로 그 전량이 브라우저로 넘어갔다(2026-07-28 검토 DATA-7).
 *
 * DTO가 둘 다 optional이라 undefined로 빠져도 계약을 깨지 않는다.
 * ⚠️ 따라서 *목록 응답에 background가 없다는 사실은 "배경 없음"의 근거가 될 수 없다* —
 * 본문 유무 판정은 상세 응답(getEventById)으로만 하라.
 */
/** `limit=all` — 페이지를 나누지 말고 한 번에 전부 달라는 요청 */
/**
 * 사건 상세의 조약 미리보기 크기 — 「조약 문서」 카드가 서명국 칩·첫 조항 몇 개만 보여준다.
 * 전부 싣지 않는 이유: 다자 조약(베스트팔렌·베르사유)은 서명국·조항이 수십 개라 사건 응답이 커진다.
 * 개수는 `_count`로 따로 오므로 "외 N곳"·"전체 N개 조항"은 정확하다.
 */
const TREATY_SIGNATORY_PREVIEW = 12
const TREATY_TERM_PREVIEW = 3
const TREATY_TERM_EXCERPT_CHARS = 140

const toIsoOrNull = (value: Date | string | null | undefined): string | null =>
  value ? new Date(value).toISOString() : null

/** 공백을 접고 `max`자에서 자른다 — 조항 본문 미리보기용. */
const excerpt = (text: string | null | undefined, max: number): string => {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat
}

/** 취임·즉위 기록 표시에 필요한 필드 — 재임·재위 공통 형태로 접는다(toAccessionDto). */
const ACCESSION_PERSON_SELECT = {
  id: true,
  name: true,
  surname: true,
  middleName: true,
  nameDisplayOrder: true,
  country: { select: { defaultNameDisplayOrder: true } },
} as const

const ACCESSION_TENURE_SELECT = {
  id: true,
  title: true,
  positionType: true,
  startDate: true,
  endDate: true,
  accessionEventId: true,
  person: { select: ACCESSION_PERSON_SELECT },
  positionDefinition: { select: { title: true } },
  country: { select: { name: true } },
  historicalCountry: { select: { name: true } },
} as const

/** 사건 상세 — 재임·재위를 한 관계로 읽는 합집합 select (+군주직 판정) */
const ACCESSION_UNIFIED_SELECT = {
  id: true,
  title: true,
  positionType: true,
  regnalName: true,
  startDate: true,
  startEra: true,
  startYear: true,
  endDate: true,
  endEra: true,
  endYear: true,
  accessionEventId: true,
  person: { select: ACCESSION_PERSON_SELECT },
  positionDefinition: { select: { title: true, isMonarchical: true } },
  country: { select: { name: true } },
  historicalCountry: { select: { name: true } },
} as const

const ACCESSION_REIGN_SELECT = {
  id: true,
  regnalName: true,
  startDate: true,
  startEra: true,
  startYear: true,
  endDate: true,
  endEra: true,
  endYear: true,
  accessionEventId: true,
  person: { select: ACCESSION_PERSON_SELECT },
  positionDefinition: { select: { title: true } },
  country: { select: { name: true } },
  historicalCountry: { select: { name: true } },
} as const

/** 재위는 구조화 연도(BC 포함)가 정본, 재임은 DATETIME(AD1000+ 규약)에서 읽는다 */
const signedYearOf = (
  era: string | null | undefined,
  year: number | null | undefined,
  date: Date | null | undefined,
): number | null => {
  if (year != null) return era === 'BC' ? -year : year
  return date ? new Date(date).getUTCFullYear() : null
}

export interface EventAccessionDto {
  recordId: string
  /** 재위(군주직)인가 — '즉위'/'취임' 문구 */
  isMonarchical: boolean
  personId: string
  personName: string
  /** 직함 — 재임 title → 직위 정의 → null */
  title: string | null
  regnalName: string | null
  countryName: string | null
  startYear: number | null
  endYear: number | null
  /** 이 기록이 이미 다른 사건에 취임 사건으로 걸려 있으면 그 사건 id(후보 목록에서만 의미) */
  accessionEventId: string | null
}

const toAccessionDto = (row: any, isMonarchical: boolean): EventAccessionDto => ({
  recordId: row.id,
  isMonarchical,
  personId: row.person.id,
  personName: displayPersonName(row.person),
  title: row.title ?? row.positionDefinition?.title ?? null,
  regnalName: row.regnalName ?? null,
  countryName: row.historicalCountry?.name ?? row.country?.name ?? null,
  startYear: signedYearOf(row.startEra, row.startYear, row.startDate),
  endYear: signedYearOf(row.endEra, row.endYear, row.endDate),
  accessionEventId: row.accessionEventId ?? null,
})

/** 사건 ↔ 조직 한 줄 — 기업이면 기업 상세 id와 최신 주가 1점 */
const EVENT_ORGANIZATION_SELECT = {
  id: true,
  role: true,
  roleDescription: true,
  sideId: true,
  organization: {
    select: {
      id: true,
      name: true,
      shortName: true,
      type: true,
      logoUrl: true,
      company: {
        select: {
          id: true,
          stockPoints: {
            orderBy: { date: 'desc' },
            take: 1,
            select: { date: true, price: true, marketCap: true, currency: true },
          },
        },
      },
    },
  },
} as const

export interface EventOrganizationDto {
  relationId: string
  role: string
  roleDescription: string | null
  sideId: string | null
  organizationId: string
  name: string
  shortName: string | null
  type: string
  logoUrl: string | null
  /** 기업이면 기업 상세(/companies/:id) id */
  companyId: string | null
  latestStock: {
    date: string | null
    price: string | null
    marketCap: string | null
    currency: string | null
  } | null
}

/** 사건 ↔ 정당 한 줄 — 정본 PoliticalParty 메타데이터 포함 */
const EVENT_POLITICAL_PARTY_SELECT = {
  id: true,
  role: true,
  roleDescription: true,
  note: true,
  sideId: true,
  party: {
    select: {
      id: true,
      name: true,
      shortName: true,
      localName: true,
      ideology: true,
      position: true,
      brandColor: true,
      logoUrl: true,
      foundedDate: true,
      dissolvedDate: true,
      country: { select: { id: true, name: true } },
      historicalCountry: { select: { id: true, name: true } },
    },
  },
} as const

export interface EventPoliticalPartyDto {
  relationId: string
  role: string
  roleDescription: string | null
  note: string | null
  sideId: string | null
  partyId: string
  name: string
  shortName: string | null
  localName: string | null
  ideology: string | null
  position: string | null
  brandColor: string | null
  logoUrl: string | null
  foundedDate: string | null
  dissolvedDate: string | null
  country: { id: string; name: string } | null
  historicalCountry: { id: string; name: string } | null
}

const toEventPoliticalPartyDto = (row: any): EventPoliticalPartyDto => ({
  relationId: row.id,
  role: row.role,
  roleDescription: row.roleDescription ?? null,
  note: row.note ?? null,
  sideId: row.sideId ?? null,
  partyId: row.party.id,
  name: row.party.name,
  shortName: row.party.shortName ?? null,
  localName: row.party.localName ?? null,
  ideology: row.party.ideology ?? null,
  position: row.party.position ?? null,
  brandColor: row.party.brandColor ?? null,
  logoUrl: row.party.logoUrl ?? null,
  foundedDate: toIsoOrNull(row.party.foundedDate),
  dissolvedDate: toIsoOrNull(row.party.dissolvedDate),
  country: row.party.country ?? null,
  historicalCountry: row.party.historicalCountry ?? null,
})

const decimalToString = (value: unknown): string | null => (value == null ? null : String(value))

/** 선택 텍스트 칸 — 생략(undefined)=유지, 빈 문자열·null=비움, 나머지는 앞뒤 공백 정리 */
/**
 * 대표 위치 좌표 — 위도·경도는 짝으로만 받는다(한쪽만 오면 400). 둘 다 생략이면 손대지 않고(undefined),
 * 둘 다 null이면 지운다. 한 점의 반쪽만 저장되면 지도가 (0, 경도)·(위도, 0)에 엉뚱한 핀을 세운다.
 */
const coordinatePair = (dto: {
  locationLatitude?: number | null
  locationLongitude?: number | null
}): { locationLatitude?: number | null; locationLongitude?: number | null } => {
  const latitude = dto.locationLatitude
  const longitude = dto.locationLongitude
  if (latitude === undefined && longitude === undefined) return {}
  const latitudeSet = latitude != null
  const longitudeSet = longitude != null
  if (latitudeSet !== longitudeSet) {
    throw new BadRequestException('위도와 경도는 함께 보내야 합니다(지울 때는 둘 다 null)')
  }
  return { locationLatitude: latitude ?? null, locationLongitude: longitude ?? null }
}

const emptyToNull = (value: string | null | undefined): string | null | undefined =>
  value === undefined ? undefined : value?.trim() || null

const toEventOrganizationDto = (row: any): EventOrganizationDto => {
  const stock = row.organization.company?.stockPoints?.[0] ?? null
  return {
    relationId: row.id,
    role: row.role,
    roleDescription: row.roleDescription ?? null,
    sideId: row.sideId ?? null,
    organizationId: row.organization.id,
    name: row.organization.name,
    shortName: row.organization.shortName ?? null,
    type: row.organization.type,
    logoUrl: row.organization.logoUrl ?? null,
    companyId: row.organization.company?.id ?? null,
    latestStock: stock
      ? {
          date: toIsoOrNull(stock.date),
          price: decimalToString(stock.price),
          marketCap: decimalToString(stock.marketCap),
          currency: stock.currency ?? null,
        }
      : null,
  }
}

const EVENT_ORGANIZATION_ROLES = [
  'PRINCIPAL',
  'FOUNDED',
  'DISSOLVED',
  'ACQUIRER',
  'ACQUIRED',
  'PARTICIPANT',
  'CONTRACTOR',
  'BENEFICIARY',
  'VICTIM',
  'OTHER',
] as const

/** 취임·즉위 후보 창 — 사건 연도 ±이 값 안에서 시작한 기록만 */
const ACCESSION_CANDIDATE_YEAR_WINDOW = 1

const LIST_LIMIT_ALL = 'all'

/**
 * `limit=all`의 안전 상한. '모두'라도 한 응답이 무한정 커질 수는 없다 —
 * 이보다 많으면 호출자가 offset으로 이어 받는다(클라이언트는 이미 그렇게 한다).
 */
const LIST_LIMIT_ALL_MAX = 1000

const LIST_OMITTED_BODY_FIELDS = {
  background: true,
  aftermath: true,
} as const

/**
 * 목록 트리 — 손자 아래로 몇 단 더 싣나. 예전엔 루트 → 자식 → 손자에서 멈춰(계층 3 캡) 전쟁 › 전선 › 작전 ›
 * 전투처럼 깊은 묶음은 넷째 단부터 목록 트리에서 사라졌다(2차대전 규모 투영: 206건 중 94건). 실데이터 최대
 * 깊이는 3이라 그동안 드러나지 않았다. 손자와 같은 경량 include(관련국·국면)를 재귀로 쌓는다.
 */
const LIST_DEEP_LEVELS = 4

function listDeepChildrenInclude(levels: number): Record<string, unknown> {
  return {
    where: { deletedAt: null },
    omit: LIST_OMITTED_BODY_FIELDS,
    include: {
      historicalCountry: { select: { id: true, name: true } },
      series: { select: { id: true, title: true, shortTitle: true } },
      countryRelations: {
        include: {
          country: { select: { id: true, name: true, flagEmoji: true } },
          historicalCountry: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
      // 이 단이 묶음이면 그 아래 줄의 '2국면' 표지 근거
      phases: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
      ...(levels > 1 ? { childEvents: listDeepChildrenInclude(levels - 1) } : {}),
    },
    orderBy: { startDate: 'asc' },
  }
}

/**
 * 국가별 사건 스코프 — 참여국 표(event_country_relation) **또는** 사건 본체의 주 무대 역사국가
 * (Event.historicalCountryId).
 *
 * 주 무대만 지정된 사건(시드로 들어온 하위 사건 등, 실측 14건)은 참여국 표에 행이 없어, 그 역사국가의
 * '주요 사건' 목록·개수에서 빠졌다. 상세 화면은 이미 주 무대를 관련국에 합쳐 보여 주므로(F17)
 * 목록·개수도 같은 정의를 쓴다. 참여국 조건 중 역사국가 id 조건을 주 무대 필드에도 그대로 건다.
 * '국가 없음' 필터는 주 무대도 없는 사건만.
 */
function buildCountryScopeWhere(
  countryRelationsFilter: Record<string, unknown> | undefined,
  countryRelationOr: Array<Record<string, unknown>>,
): Record<string, unknown> | undefined {
  if (!countryRelationsFilter) return undefined
  if ('none' in countryRelationsFilter) {
    return { countryRelations: countryRelationsFilter, historicalCountryId: null }
  }
  const mainStageConditions = countryRelationOr
    .filter((condition) => 'historicalCountryId' in condition)
    .map((condition) => ({ historicalCountryId: condition.historicalCountryId }))
  if (mainStageConditions.length === 0) {
    return { countryRelations: countryRelationsFilter }
  }
  return {
    OR: [{ countryRelations: countryRelationsFilter }, ...mainStageConditions],
  }
}

@ApiTags('events')
@Controller('events')
@UseGuards(AuthGuard('jwt'))
export class EventController {
  constructor(
    private readonly eventService: EventService,
    private readonly militaryEventService: MilitaryEventService,
    private readonly eventSideService: EventSideService,
    private readonly eventSeriesService: EventSeriesService,
    private readonly eventRelationService: EventRelationService,
    private readonly prisma: PrismaClient,
  ) {}

  /**
   * Event 엔티티를 EventResponseDto로 변환
   * @param event Event 엔티티
   * @returns EventResponseDto
   */
  /**
   * 국면 손 지정 — 국면은 이 사건의 (바뀐 뒤) 주 상위 것만 받는다. null = 날짜로 자동.
   * 주 상위가 바뀌는데 국면을 같이 보내지 않으면 옛 상위의 국면이 남지 않게 풀어 준다.
   */
  private async resolvePhasePatch(id: string, dto: UpdateEventDto): Promise<string | null | undefined> {
    const current = await this.prisma.event.findUnique({
      where: { id },
      select: { parentEventId: true, phaseId: true },
    })
    const targetParent = dto.parentEventId !== undefined ? (dto.parentEventId ?? null) : (current?.parentEventId ?? null)
    if (dto.phaseId === undefined) {
      const parentChanged = dto.parentEventId !== undefined && targetParent !== (current?.parentEventId ?? null)
      return parentChanged && current?.phaseId ? null : undefined
    }
    if (dto.phaseId === null) return null
    const phase = await this.prisma.eventPhase.findUnique({ where: { id: dto.phaseId }, select: { eventId: true } })
    if (!phase || phase.eventId !== targetParent) {
      throw new BadRequestException('상위 사건의 국면만 지정할 수 있습니다')
    }
    return dto.phaseId
  }

  private toResponseDto(event: any): EventResponseDto {
    // EventSection 변환
    const eventSections = event.eventSections?.map((section: any) => ({
      id: section.id,
      title: section.title,
      // 목록(getAllEvents)은 content를 select하지 않는다(페이로드 축소, P1-5).
      // DTO가 content를 필수 string으로 선언하므로 빈 문자열로 좁혀 계약을 지킨다.
      // ⚠️ 따라서 *목록 응답의 content는 "본문 없음"의 근거가 될 수 없다* —
      // 본문 유무 판정은 상세 응답으로만 하라.
      content: section.content ?? '',
      order: section.order,
      sectionType: section.sectionType,
      subjectEventId: section.subjectEventId ?? null,
    }))

    // EventImage 변환
    const eventImages = event.eventImages?.map((image: any) => ({
      id: image.id,
      imageUrl: image.imageUrl,
      caption: image.caption,
      source: image.source,
      order: image.order,
      isPrimary: image.isPrimary,
    }))

    // 썸네일: isPrimary=true인 이미지 URL
    const thumbnail = eventImages?.find((img: any) => img.isPrimary)?.imageUrl || null

    // 계층 연결 사유 맵 — 상세(loadEventDetail)에서만 로드되므로 미로드 시 빈 맵(사유 undefined).
    //  · reasonByParentId: 이 사건이 자식인 쌍의 상위별 사유(주 상위·추가 상위 표시)
    //  · reasonByChildId:  이 사건이 부모인 쌍의 자식별 사유(하위 카드·추가 하위 표시)
    const reasonByParentId = new Map<string, string>()
    if (Array.isArray(event.hierarchyReasonsAsChild)) {
      for (const row of event.hierarchyReasonsAsChild) {
        reasonByParentId.set(row.parentEventId, row.reason)
      }
    }
    const reasonByChildId = new Map<string, string>()
    if (Array.isArray(event.hierarchyReasonsAsParent)) {
      for (const row of event.hierarchyReasonsAsParent) {
        reasonByChildId.set(row.childEventId, row.reason)
      }
    }

    // 관련 국가 정보 추출
    const relatedCountryIds: string[] = []
    const relatedHistoricalCountryIds: string[] = []
    const relatedCountries: any[] = []
    const relatedHistoricalCountries: any[] = []
    /** 편을 바꿔 생긴 같은 나라의 뒷줄 — 목록(위 두 배열)엔 나라당 첫 줄만 싣는다 */
    const countrySwitches: any[] = []

    if (event.countryRelations && Array.isArray(event.countryRelations)) {
      const primaryIds = new Set(
        [...primaryRowsByKey(event.countryRelations as any[]).values()].map((row: any) => row.id),
      )
      event.countryRelations.forEach((relation: any) => {
        if (relation.id && !primaryIds.has(relation.id)) {
          const name = relation.country?.name ?? relation.historicalCountry?.name
          if (name) {
            countrySwitches.push({
              countryId: relation.countryId ?? null,
              historicalCountryId: relation.countryId ? null : (relation.historicalCountryId ?? null),
              name,
              flagEmoji: relation.country?.flagEmoji ?? null,
              role: relation.role ?? null,
              ...participantMembership(relation),
            })
          }
          return
        }
        if (relation.countryId && relation.country) {
          relatedCountryIds.push(relation.countryId)
          relatedCountries.push({
            id: relation.country.id,
            name: relation.country.name,
            flagEmoji: relation.country.flagEmoji,
            // 사건 내 역할 — 주도국은 INITIATOR. Timeline 대표 국가 선정도 이 값을 본다.
            role: relation.role ?? null,
            roleDescription: relation.roleDescription ?? null,
            note: relation.note ?? null,
            sortOrder: relation.sortOrder ?? 0,
            ...participantMembership(relation),
          })
        }
        if (relation.historicalCountryId && relation.historicalCountry) {
          relatedHistoricalCountryIds.push(relation.historicalCountryId)
          relatedHistoricalCountries.push({
            id: relation.historicalCountry.id,
            name: relation.historicalCountry.name,
            role: relation.role ?? null,
            roleDescription: relation.roleDescription ?? null,
            note: relation.note ?? null,
            sortOrder: relation.sortOrder ?? 0,
            ...participantMembership(relation),
          })
        }
      })
    }

    // F17: 본체 historicalCountryId(주 무대 역사국가)를 관련 역사국가 표시 목록에
    // dedup 합류. event_country_relation 행 없이 본체 FK만 지정된(시드 전용) 자식 사건도
    // 상세 히어로·행위자 칩에 국가 귀속이 표시되도록 한다. 이름 표기를 위해
    // historicalCountry relation이 include된 응답 경로에서만 합류한다.
    if (
      event.historicalCountry &&
      event.historicalCountryId &&
      !relatedHistoricalCountryIds.includes(event.historicalCountryId)
    ) {
      relatedHistoricalCountryIds.push(event.historicalCountryId)
      relatedHistoricalCountries.push({
        id: event.historicalCountry.id,
        name: event.historicalCountry.name,
        role: null,
      })
    }

    return {
      id: event.id,
      title: event.title,
      subtitle: event.subtitle ?? null,
      description: event.description,
      startDate: formatEventDate(event.startDate, event.startEra, event.startYear, event.startMonth, event.startDay),
      startDatePrecision: event.startDatePrecision ?? null,
      /*
       * 연도만 아는 사건(실측 330건 중 43건)은 startDate가 'YYYY-01-01'로 합성돼 나간다.
       * 클라이언트는 그게 합성인지 진짜 1월 1일인지 구분할 수 없으므로 여기서 알려 준다.
       */
      isDayKnown: event.startDay != null || event.startDate != null,
      endDate: formatEventDate(event.endDate, event.endEra, event.endYear, event.endMonth, event.endDay),
      endDatePrecision: event.endDatePrecision ?? null,
      originalTitle: event.originalTitle ?? null,
      startCalendar: event.startCalendar ?? null,
      startDateOriginal: event.startDateOriginal ?? null,
      endCalendar: event.endCalendar ?? null,
      endDateOriginal: event.endDateOriginal ?? null,
      location: event.location,
      locationLatitude: event.locationLatitude ?? null,
      locationLongitude: event.locationLongitude ?? null,
      phaseId: event.phaseId ?? null,
      seriesId: event.seriesId ?? null,
      seriesEdition: event.seriesEdition ?? null,
      seriesEditionLabel: event.seriesEditionLabel ?? null,
      seriesTitle:
        event.series?.shortTitle ?? event.series?.title ?? undefined,
      editionBadge:
        formatSeriesEditionBadge({
          seriesEdition: event.seriesEdition,
          seriesEditionLabel: event.seriesEditionLabel,
        }) ?? undefined,
      locationNote: event.locationNote ?? null,
      // 국면 — 상세에서만 include된다(conditional: 목록·후보 payload를 []로 오염시키지 않게)
      phases: Array.isArray(event.phases) ? event.phases.map(toEventPhaseDto) : undefined,
      domain: event.domain ?? 'OTHER',
      background: event.background,
      aftermath: event.aftermath,
      parentEventId: event.parentEventId,
      // 사건 종류 — 매핑을 빠뜨리면 서버가 보내도 프론트에서 소멸한다(extraParentCount와 같은 사고).
      kind: event.kind ?? 'SINGLE',
      type: event.type ?? null,
      // 소프트삭제된(유령) 부모는 breadcrumb·상위 링크에 노출하지 않는다 — link-candidates의
      // liveParent 정책과 통일. deletedAt은 include된 parentEvent에 실려온다(select 시엔 undefined라
      // 통과). 재귀 호출이 조상 각 단계에도 같은 게이트를 적용한다.
      parentEvent:
        event.parentEvent && !event.parentEvent.deletedAt
          ? this.toResponseDto(event.parentEvent)
          : undefined,
      // 주 상위 연결 사유 — 쌍(this, parentEventId). 상세에서만 실린다(미로드 시 undefined).
      parentLinkReason: event.parentEventId
        ? (reasonByParentId.get(event.parentEventId) ?? undefined)
        : undefined,
      // 자식 원소에 (child, this) 쌍의 사유를 부착 — 쌍 스코프라 재귀 매퍼가 아니라 여기서.
      childEvents: event.childEvents
        ? event.childEvents.map((child: any) => ({
            ...this.toResponseDto(child),
            reason: reasonByChildId.get(child.id) ?? undefined,
          }))
        : undefined,
      // 추가 상위/하위(EventParentLink) — include된 응답 경로(상세)에서만 실린다.
      // conditional 필수: 이 매퍼는 목록·후보 등이 공유하므로 무조건 ?? []는 목록 payload를
      // 오염시키고, 프론트 낙관 갱신이 '[] = 없음'과 '미로드'를 구분 못 하게 된다.
      // 소프트삭제된 상대는 게이트(유령 주 상위 null 정책 승계). 사유는 방출되는 링크 객체에만.
      extraParents: Array.isArray(event.extraParentLinks)
        ? event.extraParentLinks
            .filter((link: any) => link.parentEvent && !link.parentEvent.deletedAt)
            .map((link: any) => ({
              id: link.parentEvent.id,
              title: link.parentEvent.title,
              reason: reasonByParentId.get(link.parentEvent.id) ?? undefined,
            }))
        : undefined,
      extraChildren: Array.isArray(event.extraChildLinks)
        ? event.extraChildLinks
            .filter((link: any) => link.childEvent && !link.childEvent.deletedAt)
            .map((link: any) => ({
              id: link.childEvent.id,
              title: link.childEvent.title,
              startDate: formatEventDate(
                link.childEvent.startDate,
                link.childEvent.startEra,
                link.childEvent.startYear,
                link.childEvent.startMonth,
                link.childEvent.startDay,
              ),
              startDatePrecision: link.childEvent.startDatePrecision ?? null,
              endDate: formatEventDate(
                link.childEvent.endDate,
                link.childEvent.endEra,
                link.childEvent.endYear,
                link.childEvent.endMonth,
                link.childEvent.endDay,
              ),
              endDatePrecision: link.childEvent.endDatePrecision ?? null,
              reason: reasonByChildId.get(link.childEvent.id) ?? undefined,
            }))
        : undefined,
      // 추가 상위 *개수* — 목록(getAllEvents) 경로의 _count(살아있는 부모만 필터 카운트)
      // 로드 시에만 매핑. extraParents 배열의 '미로드 vs 없음' conditional 계약과 동일하게,
      // _count 미로드 응답에선 undefined로 남긴다(무조건 0 채움 금지).
      extraParentCount:
        typeof event._count?.extraParentLinks === 'number'
          ? event._count.extraParentLinks
          : undefined,
      // 관련 사건 개수 — 같은 _count 계약(미로드면 undefined, 0 채움 금지). 양방향 합.
      relatedCount:
        typeof event._count?.relatedEvents === 'number' &&
        typeof event._count?.relatedByEvents === 'number'
          ? event._count.relatedEvents + event._count.relatedByEvents
          : undefined,
      keywords: event.keywords != null ? (Array.isArray(event.keywords) ? event.keywords : []) : null,
      cityId: event.cityId,
      city: event.city
        ? { id: event.city.id, name: event.city.name }
        : null,
      administrativeDivisionId: event.administrativeDivisionId,
      administrativeDivision: event.administrativeDivision
        ? {
            id: event.administrativeDivision.id,
            name: event.administrativeDivision.name,
          }
        : null,
      historicalCountryId: event.historicalCountryId,
      eventSections: eventSections,
      eventImages: eventImages,
      thumbnail: thumbnail,
      relatedCountryIds: relatedCountryIds.length > 0 ? relatedCountryIds : undefined,
      relatedHistoricalCountryIds: relatedHistoricalCountryIds.length > 0 ? relatedHistoricalCountryIds : undefined,
      relatedCountries: relatedCountries.length > 0 ? relatedCountries : undefined,
      relatedHistoricalCountries: relatedHistoricalCountries.length > 0 ? relatedHistoricalCountries : undefined,
      countrySwitches: countrySwitches.length > 0 ? countrySwitches : undefined,
      /**
       * 이 사건에 걸린 조약 요약 — 상세(loadEventDetail) 경로에서만 include되므로
       * 로드됐을 때만 실린다(conditional 계약). 서명국·조항 전문은 /treaties/:id가 정본.
       */
      treaties: Array.isArray((event as any).treatyLinks)
        ? (event as any).treatyLinks.map((link: any) => ({
            linkId: link.id,
            linkType: link.linkType,
            linkNote: link.note ?? null,
            id: link.treaty.id,
            name: link.treaty.name,
            alias: link.treaty.alias ?? null,
            type: link.treaty.type,
            signDate: link.treaty.signDate
              ? new Date(link.treaty.signDate).toISOString()
              : null,
            location: link.treaty.location ?? null,
            summary: link.treaty.summary ?? null,
            signatoryCount: link.treaty._count?.signatories ?? 0,
            termCount: link.treaty._count?.terms ?? 0,
            effectiveDate: toIsoOrNull(link.treaty.effectiveDate),
            expiryDate: toIsoOrNull(link.treaty.expiryDate),
            violationDate: toIsoOrNull(link.treaty.violationDate),
            violationReason: link.treaty.violationReason ?? null,
            signatories: (link.treaty.signatories ?? []).map(
              (signatory: {
                participationType: string
                tenureId?: string | null
                role?: string | null
                country?: { id: string; name: string } | null
                historicalCountry?: { id: string; name: string } | null
                person?: (Parameters<typeof displayPersonName>[0] & {
                  id: string
                }) | null
                positionDefinition?: { title?: string | null } | null
                tenure?: {
                  id?: string
                  title?: string | null
                  rankTitle?: string | null
                  positionDefinition?: { title?: string | null } | null
                  administrationDepartment?: {
                    name?: string | null
                    abbreviation?: string | null
                  } | null
                  militaryUnit?: {
                    name?: string | null
                    abbreviation?: string | null
                  } | null
                } | null
              }) => {
              const tenureObj = signatory.tenure
              const roleText =
                signatory.role ??
                tenureObj?.title ??
                tenureObj?.positionDefinition?.title ??
                signatory.positionDefinition?.title ??
                null
              const instText =
                tenureObj?.administrationDepartment?.abbreviation ??
                tenureObj?.administrationDepartment?.name ??
                tenureObj?.militaryUnit?.abbreviation ??
                tenureObj?.militaryUnit?.name ??
                null
              const roleParts = [
                tenureObj?.rankTitle ?? null,
                roleText,
                instText && roleText && !roleText.includes(instText)
                  ? instText
                  : !roleText
                    ? instText
                    : null,
              ].filter(Boolean)
              return {
                participationType: signatory.participationType,
                countryId: signatory.country?.id ?? null,
                historicalCountryId: signatory.historicalCountry?.id ?? null,
                countryName:
                  signatory.country?.name ??
                  signatory.historicalCountry?.name ??
                  null,
                personId: signatory.person?.id ?? null,
                personName: signatory.person
                  ? displayPersonName(signatory.person)
                  : null,
                tenureId: signatory.tenureId ?? tenureObj?.id ?? null,
                roleLabel: roleParts.length > 0 ? roleParts.join(' · ') : null,
              }
            }),
            termsPreview: (link.treaty.terms ?? []).map((term: any) => ({
              id: term.id,
              order: term.order,
              title: term.title ?? null,
              excerpt: excerpt(term.content, TREATY_TERM_EXCERPT_CHARS),
              isSecret: term.isSecret,
            })),
          }))
        : undefined,
      /** 관련 조직·기업 — 상세에서만 include */
      organizations: Array.isArray((event as any).organizationRelations)
        ? (event as any).organizationRelations.map(toEventOrganizationDto)
        : undefined,
      /** 관련 정당 — 상세에서만 include */
      politicalParties: Array.isArray((event as any).politicalPartyRelations)
        ? (event as any).politicalPartyRelations.map(toEventPoliticalPartyDto)
        : undefined,
      /** 이 사건을 서사로 가진 선거 — 상세에서만 include(conditional 계약) */
      elections: Array.isArray((event as any).electionsWithNarrative)
        ? (event as any).electionsWithNarrative.map((election: any) => ({
            id: election.id,
            name: election.name,
            pollDate: toIsoOrNull(election.pollDate),
            electionType: election.electionType ?? null,
            totalSeats: election.totalSeats ?? null,
            voterTurnoutPercent:
              election.voterTurnoutPercent != null
                ? Number(election.voterTurnoutPercent)
                : null,
            countryId: election.countryId ?? null,
            historicalCountryId: election.historicalCountryId ?? null,
          }))
        : undefined,
      /** 이 사건으로 출범·전환된 헌정 체제 — 상세에서만 include(conditional 계약) */
      politicalSystemsFounded: Array.isArray((event as any).politicalSystemsFounded)
        ? (event as any).politicalSystemsFounded.map((ps: any) => ({
            id: ps.id,
            name: ps.name ?? null,
            governmentForm: ps.governmentForm ?? null,
            legislatureType: ps.legislatureType ?? null,
            startEra: ps.startEra ?? null,
            startYear: ps.startYear ?? null,
            endEra: ps.endEra ?? null,
            endYear: ps.endYear ?? null,
            isCurrent: Boolean(ps.isCurrent),
            countryId: ps.countryId ?? null,
            historicalCountryId: ps.historicalCountryId ?? null,
            countryName:
              ps.historicalCountry?.name ?? ps.country?.name ?? null,
            constitutionLaw: ps.constitutionLaw
              ? { id: ps.constitutionLaw.id, name: ps.constitutionLaw.name }
              : null,
          }))
        : undefined,
      /** 이 사건을 보조 서사로 삼는 국가 선전포고·개전 정본 목록 */
      warDeclarations: Array.isArray((event as any).warDeclarationsAsNarrative)
        ? (event as any).warDeclarationsAsNarrative.map((wd: any) => {
            const declName =
              wd.declaringHistoricalCountry?.name ??
              wd.declaringCountry?.name ??
              '미상 국가'
            const tgtName =
              wd.targetHistoricalCountry?.name ??
              wd.targetCountry?.name ??
              '미상 국가'
            const person = wd.decidedByPerson
            const personDisplay = person
              ? [person.surname, person.middleName, person.name]
                  .filter(Boolean)
                  .join(' ')
                  .trim() || '인물'
              : null
            return {
              id: wd.id,
              kind: wd.kind,
              title: wd.title ?? null,
              displayTitle:
                wd.title?.trim() ||
                `${declName}의 대(對)${tgtName} ${
                  wd.kind === 'ULTIMATUM_EXPIRY'
                    ? '최후통첩 및 개전'
                    : wd.kind === 'ALLIANCE_ENTRY'
                      ? '참전 선언'
                      : wd.kind === 'UNDECLARED_HOSTILITIES'
                        ? '무선전 개전'
                        : wd.kind === 'CO_BELLIGERENCY'
                          ? '재참전·공동교전 선언'
                          : wd.kind === 'DIPLOMATIC_SEVERANCE'
                            ? '국교 단절'
                            : '선전포고'
                }`,
              casusBelli: wd.casusBelli ?? null,
              summary: wd.summary ?? null,
              declaredDate: toIsoOrNull(wd.declaredDate),
              declaredEra: wd.declaredEra ?? null,
              declaredYear: wd.declaredYear ?? null,
              declaredMonth: wd.declaredMonth ?? null,
              declaredDay: wd.declaredDay ?? null,
              declaredPrecision: wd.declaredPrecision ?? null,
              severanceEra: wd.severanceEra ?? null,
              severanceYear: wd.severanceYear ?? null,
              severanceMonth: wd.severanceMonth ?? null,
              severanceDay: wd.severanceDay ?? null,
              declaringCountryId: wd.declaringCountryId ?? null,
              declaringHistoricalCountryId:
                wd.declaringHistoricalCountryId ?? null,
              declaringCountryName: declName,
              declaringFlagEmoji: wd.declaringCountry?.flagEmoji ?? null,
              targetCountryId: wd.targetCountryId ?? null,
              targetHistoricalCountryId: wd.targetHistoricalCountryId ?? null,
              targetCountryName: tgtName,
              targetFlagEmoji: wd.targetCountry?.flagEmoji ?? null,
              cabinet: wd.cabinet
                ? { id: wd.cabinet.id, name: wd.cabinet.name }
                : null,
              decidedByPerson:
                person && personDisplay
                  ? { id: person.id, displayName: personDisplay }
                  : null,
              decidedByTenureTitle:
                wd.decidedByTenure?.title ??
                wd.decidedByTenure?.positionDefinition?.title ??
                null,
              approvedChamber: wd.approvedChamber
                ? { id: wd.approvedChamber.id, name: wd.approvedChamber.name }
                : null,
              yeas: wd.yeas ?? null,
              nays: wd.nays ?? null,
              abstentions: wd.abstentions ?? null,
              warEvent:
                wd.warEvent && wd.warEvent.deletedAt == null
                  ? { id: wd.warEvent.id, title: wd.warEvent.title }
                  : null,
              ultimatumEvent:
                wd.ultimatumEvent && wd.ultimatumEvent.deletedAt == null
                  ? { id: wd.ultimatumEvent.id, title: wd.ultimatumEvent.title }
                  : null,
              terminationKind: wd.terminationKind ?? null,
              endedEra: wd.endedEra ?? null,
              endedYear: wd.endedYear ?? null,
              endedMonth: wd.endedMonth ?? null,
              endedDay: wd.endedDay ?? null,
              peaceTreaty: wd.peaceTreaty
                ? { id: wd.peaceTreaty.id, name: wd.peaceTreaty.name }
                : null,
            }
          })
        : undefined,
      /** 이 사건(최후통첩 등)을 선행 원인으로 삼은 국가 선전포고·개전 정본 목록 */
      warDeclarationsFromUltimatum: Array.isArray(
        (event as any).warDeclarationsAsUltimatum,
      )
        ? (event as any).warDeclarationsAsUltimatum.map((wd: any) => {
            const declName =
              wd.declaringHistoricalCountry?.name ??
              wd.declaringCountry?.name ??
              '미상 국가'
            const tgtName =
              wd.targetHistoricalCountry?.name ??
              wd.targetCountry?.name ??
              '미상 국가'
            return {
              id: wd.id,
              kind: wd.kind,
              displayTitle:
                wd.title?.trim() || `${declName}의 대(對)${tgtName} 개전`,
              casusBelli: wd.casusBelli ?? null,
              declaredEra: wd.declaredEra ?? null,
              declaredYear: wd.declaredYear ?? null,
              declaredMonth: wd.declaredMonth ?? null,
              declaredDay: wd.declaredDay ?? null,
              declaringCountryId: wd.declaringCountryId ?? null,
              declaringHistoricalCountryId:
                wd.declaringHistoricalCountryId ?? null,
              declaringCountryName: declName,
              declaringFlagEmoji: wd.declaringCountry?.flagEmoji ?? null,
              targetCountryId: wd.targetCountryId ?? null,
              targetHistoricalCountryId: wd.targetHistoricalCountryId ?? null,
              targetCountryName: tgtName,
              targetFlagEmoji: wd.targetCountry?.flagEmoji ?? null,
              warEvent:
                wd.warEvent && wd.warEvent.deletedAt == null
                  ? { id: wd.warEvent.id, title: wd.warEvent.title }
                  : null,
              narrativeEventId:
                wd.narrativeEvent && wd.narrativeEvent.deletedAt == null
                  ? wd.narrativeEvent.id
                  : null,
              narrativeEventTitle:
                wd.narrativeEvent && wd.narrativeEvent.deletedAt == null
                  ? wd.narrativeEvent.title
                  : null,
            }
          })
        : undefined,
      /** 이 전쟁(WAR)에 귀속된 국가 선전포고·개전 정본 목록 */
      warDeclarationsInWar: Array.isArray((event as any).warDeclarationsInWar)
        ? (event as any).warDeclarationsInWar.map((wd: any) => {
            const declName =
              wd.declaringHistoricalCountry?.name ??
              wd.declaringCountry?.name ??
              '미상 국가'
            const tgtName =
              wd.targetHistoricalCountry?.name ??
              wd.targetCountry?.name ??
              '미상 국가'
            const person = wd.decidedByPerson
            const personDisplay = person
              ? [person.surname, person.middleName, person.name]
                  .filter(Boolean)
                  .join(' ')
                  .trim() || '인물'
              : null
            return {
              id: wd.id,
              kind: wd.kind,
              displayTitle:
                wd.title?.trim() ||
                `${declName}의 대(對)${tgtName} ${
                  wd.kind === 'ULTIMATUM_EXPIRY'
                    ? '최후통첩 및 개전'
                    : wd.kind === 'ALLIANCE_ENTRY'
                      ? '참전 선언'
                      : wd.kind === 'UNDECLARED_HOSTILITIES'
                        ? '무선전 개전'
                        : wd.kind === 'CO_BELLIGERENCY'
                          ? '재참전·공동교전 선언'
                          : wd.kind === 'DIPLOMATIC_SEVERANCE'
                            ? '국교 단절'
                            : '선전포고'
                }`,
              casusBelli: wd.casusBelli ?? null,
              declaredDate: toIsoOrNull(wd.declaredDate),
              declaredEra: wd.declaredEra ?? null,
              declaredYear: wd.declaredYear ?? null,
              declaredMonth: wd.declaredMonth ?? null,
              declaredDay: wd.declaredDay ?? null,
              declaredPrecision: wd.declaredPrecision ?? null,
              declaringCountryId: wd.declaringCountryId ?? null,
              declaringHistoricalCountryId:
                wd.declaringHistoricalCountryId ?? null,
              declaringCountryName: declName,
              declaringFlagEmoji: wd.declaringCountry?.flagEmoji ?? null,
              targetCountryId: wd.targetCountryId ?? null,
              targetHistoricalCountryId: wd.targetHistoricalCountryId ?? null,
              targetCountryName: tgtName,
              targetFlagEmoji: wd.targetCountry?.flagEmoji ?? null,
              decidedByPerson:
                person && personDisplay
                  ? { id: person.id, displayName: personDisplay }
                  : null,
              decidedByTenureTitle:
                wd.decidedByTenure?.title ??
                wd.decidedByTenure?.positionDefinition?.title ??
                null,
              approvedChamber: wd.approvedChamber
                ? { id: wd.approvedChamber.id, name: wd.approvedChamber.name }
                : null,
              yeas: wd.yeas ?? null,
              nays: wd.nays ?? null,
              ultimatumEvent:
                wd.ultimatumEvent && wd.ultimatumEvent.deletedAt == null
                  ? { id: wd.ultimatumEvent.id, title: wd.ultimatumEvent.title }
                  : null,
              narrativeEventId:
                wd.narrativeEvent && wd.narrativeEvent.deletedAt == null
                  ? wd.narrativeEvent.id
                  : null,
              narrativeEventTitle:
                wd.narrativeEvent && wd.narrativeEvent.deletedAt == null
                  ? wd.narrativeEvent.title
                  : null,
              terminationKind: wd.terminationKind ?? null,
              endedEra: wd.endedEra ?? null,
              endedYear: wd.endedYear ?? null,
              endedMonth: wd.endedMonth ?? null,
              endedDay: wd.endedDay ?? null,
              peaceTreaty: wd.peaceTreaty
                ? { id: wd.peaceTreaty.id, name: wd.peaceTreaty.name }
                : null,
            }
          })
        : undefined,
      /** 이 사건으로 시작된 재임·재위 — 상세에서만 include */
      accessions:
        Array.isArray((event as any).tenureAccessions)
          ? [
              ...((event as any).tenureAccessions ?? [])
                .filter((row: any) => row.positionDefinition?.isMonarchical !== true)
                .map((row: any) => toAccessionDto(row, false)),
              ...((event as any).tenureAccessions ?? [])
                .filter((row: any) => row.positionDefinition?.isMonarchical === true)
                .map((row: any) => toAccessionDto(row, true)),
            ]
          : undefined,
      // 참여 인물(PersonEvent) — 인물 시점 role/note(장문) 포함
      relatedPersons: Array.isArray(event.persons) && event.persons.length > 0
        ? event.persons.map((pe: any) => ({
            id: pe.id,
            personId: pe.personId,
            role: pe.role ?? null,
            note: pe.note ?? null,
            countryId: pe.countryId ?? null,
            historicalCountryId: pe.historicalCountryId ?? null,
            sideId: pe.sideId ?? null,
            // 참여 자격 국가 표시명 — 역사국가 우선(당시의 나라)
            participationCountryName:
              pe.historicalCountry?.name ?? pe.country?.name ?? null,
            person: pe.person
              ? {
                  id: pe.person.id,
                  name: pe.person.name ?? null,
                  surname: pe.person.surname ?? null,
                  middleName: pe.person.middleName ?? null,
                  profileImageUrl: pe.person.profileImageUrl ?? null,
                  nameDisplayOrder: pe.person.nameDisplayOrder ?? null,
                  country: pe.person.country
                    ? {
                        defaultNameDisplayOrder:
                          pe.person.country.defaultNameDisplayOrder ?? null,
                      }
                    : null,
                }
              : null,
          }))
        : undefined,
      warCost: event.warCost ?? null,
      cabinetEvents: event.cabinetEvents
        ? event.cabinetEvents.map((ce: any) => ({
            id: ce.id,
            cabinetId: ce.cabinetId,
            role: ce.role ?? null,
            note: ce.note ?? null,
            cabinet: ce.cabinet
              ? {
                  id: ce.cabinet.id,
                  name: ce.cabinet.name,
                  headTenure: ce.cabinet.headTenure
                    ? {
                        id: ce.cabinet.headTenure.id,
                        startDate: ce.cabinet.headTenure.startDate,
                        endDate: ce.cabinet.headTenure.endDate,
                        person: ce.cabinet.headTenure.person
                          ? {
                              id: ce.cabinet.headTenure.person.id,
                              name: ce.cabinet.headTenure.person.name,
                            }
                          : null,
                        country: ce.cabinet.headTenure.country
                          ? {
                              id: ce.cabinet.headTenure.country.id,
                              name: ce.cabinet.headTenure.country.name,
                              flagEmoji: ce.cabinet.headTenure.country.flagEmoji,
                            }
                          : null,
                        historicalCountry: ce.cabinet.headTenure.historicalCountry
                          ? {
                              id: ce.cabinet.headTenure.historicalCountry.id,
                              name: ce.cabinet.headTenure.historicalCountry.name,
                            }
                          : null,
                      }
                    : null,
                }
              : null,
          }))
        : undefined,
      createdAt: event.createdAt?.toISOString ? event.createdAt.toISOString() : event.createdAt,
      updatedAt: event.updatedAt?.toISOString ? event.updatedAt.toISOString() : event.updatedAt,
      // 휴지통 화면의 '언제 지웠나' — 살아 있는 사건엔 싣지 않는다(목록 페이로드 불변)
      ...(event.deletedAt ? { deletedAt: new Date(event.deletedAt).toISOString() } : {}),
    }
  }

  /**
   * 모든 사건 조회 (페이징 + 다축 필터).
   *
   * 클라이언트 lens 칩(country/hcountry/category/decade/century/quality)을
   * 1:1로 매핑하기 위한 query 파라미터들. 모두 AND 결합. 누락 검사 플래그는
   * "true"/"1"만 의미 있음.
   *
   * @param offset 시작 위치 (기본값: 0)
   * @param limit 가져올 개수 (기본값: 20, 최대: 100). `"all"`을 주면 한 번에 전부
   *   내려보낸다 — 페이지를 나눠 받을 필요가 없는 '모두 가져오기'용. 무제한은
   *   아니고 안전 상한(1,000건)이 걸려 있어, 그보다 많으면 offset으로 이어 받는다.
   * @param countryId (legacy) 단일 국가 — 현대/역사적 양쪽 매칭
   * @param countryIds 쉼표 구분 현대 국가 id 목록 — 다중 OR
   * @param historicalCountryIds 쉼표 구분 역사 국가 id 목록 — 다중 OR
   * @param domain 분야(EventDomain) 정확 매칭 — 예: MILITARY. 무효 값은 무시
   * @param types 세부 분야 쉼표 목록 — 예: BATTLE,TREATY. 무효 값은 무시
   * @param decade 십년대 시작 연도 (예: "1860") — startDate ∈ [year, year+10)
   * @param century 세기 (예: "19") — startDate ∈ 해당 세기
   * @param hasNoDescription "true" 시 description이 null/빈 사건만
   * @param hasNoCountries "true" 시 countryRelations 비어있는 사건만
   * @param hasNoKeywords "true" 시 keywords 비어있는 사건만
   * @param includeSubEvents "true" 시 최상위만 보는 기본 스코프를 풀고 **하위 사건도
   *   각자 한 행으로** 내려보낸다(중첩 childEvents는 싣지 않는다 — 중복이 되므로).
   *   "이 국가의 사건 전부"를 세는 쪽(국가 대시보드)이 쓴다. 목록·트리 뷰는 계층을
   *   스스로 그리므로 기본값(루트만)을 그대로 쓴다.
   * @returns 사건 목록
   * @tag events
   */
  @Get()
  async getAllEvents(
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
    @Query('createdSinceDays') createdSinceDays?: string,
    @Query('countryId') countryId?: string,
    @Query('countryIds') countryIds?: string,
    @Query('historicalCountryIds') historicalCountryIds?: string,
    @Query('domain') domain?: string,
    @Query('types') types?: string,
    @Query('decade') decade?: string,
    @Query('century') century?: string,
    @Query('hasNoDescription') hasNoDescription?: string,
    @Query('hasNoCountries') hasNoCountries?: string,
    @Query('hasNoKeywords') hasNoKeywords?: string,
    @Query('includeSubEvents') includeSubEvents?: string,
    @Query('seriesId') seriesId?: string,
    @Query('includeMilitaryTypes') includeMilitaryTypes?: string,
    @Request() req?: any,
  ): Promise<EventResponseDto[]> {
    const userId = req.user?.id || req.user?.sub // AuthGuard가 이미 인증 체크함
    const skip = offset ? parseInt(offset, 10) : 0
    /*
     * limit=all — '모두 가져오기'. 목록 화면은 정렬·세기 필터·계층 평탄화를 전부
     * 클라이언트 전역으로 하므로 어차피 전 페이지를 소진하는데, 100건 상한 때문에
     * 그 소진이 수십 번의 왕복으로 쪼개졌다. 한 번에 받겠다고 명시한 요청만 상한을
     * 푼다(기본값·숫자 limit의 100 상한은 그대로 — 남의 호출은 건드리지 않는다).
     * 무제한은 아니다: 한 응답이 감당할 수 있는 선(1,000건)에서 끊고, 그보다 많으면
     * 호출자가 offset으로 이어 받는다.
     */
    const rawLimit = limit?.trim().toLowerCase()
    const parsedLimit = rawLimit ? parseInt(rawLimit, 10) : NaN
    const take =
      rawLimit === LIST_LIMIT_ALL
        ? LIST_LIMIT_ALL_MAX
        : Number.isNaN(parsedLimit)
          ? 20
          : Math.min(Math.max(parsedLimit, 1), 100)
    const sinceDays = createdSinceDays ? parseInt(createdSinceDays, 10) : undefined
    const createdAtGte =
      sinceDays != null && !Number.isNaN(sinceDays) && sinceDays > 0
        ? new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000)
        : undefined
    const filterCountryId =
      countryId && typeof countryId === 'string' && countryId.trim()
        ? countryId.trim()
        : undefined

    // 쉼표 구분 ids → 빈값 제거된 배열. 빈 배열은 undefined(필터 미적용).
    const splitIds = (raw?: string): string[] | undefined => {
      if (!raw) return undefined
      const parts = raw.split(',').map((part) => part.trim()).filter(Boolean)
      return parts.length > 0 ? parts : undefined
    }
    const countryIdList = splitIds(countryIds)
    const hCountryIdList = splitIds(historicalCountryIds)

    const isFlagOn = (raw?: string): boolean => raw === 'true' || raw === '1'

    /*
     * 하위 사건까지 평평하게. 기본은 루트만인데, 그 스코프는 '목록/트리가 계층을
     * 스스로 그린다'는 전제에서 나온 것이라 **집계하는 쪽에서는 틀린 모수**가 된다
     * (국가 대시보드에서 미국 43건 중 자식 6건이 통째로 빠져 37건으로 보였다).
     */
    const filterSeriesId =
      seriesId && typeof seriesId === 'string' && seriesId.trim()
        ? seriesId.trim()
        : undefined
    const includeAll = isFlagOn(includeSubEvents) || Boolean(filterSeriesId)

    // 시간 범위 — decade/century 동시 적용 가능 (양쪽 만족하는 교집합).
    const dateRange: { gte?: Date; lt?: Date } = {}
    if (decade) {
      const decadeNum = parseInt(decade, 10)
      if (!Number.isNaN(decadeNum)) {
        dateRange.gte = new Date(`${decadeNum}-01-01T00:00:00.000Z`)
        dateRange.lt = new Date(`${decadeNum + 10}-01-01T00:00:00.000Z`)
      }
    }
    if (century) {
      const centuryNum = parseInt(century, 10)
      if (!Number.isNaN(centuryNum)) {
        const startYear = (centuryNum - 1) * 100 + 1
        const endYear = centuryNum * 100 + 1
        const cGte = new Date(`${startYear}-01-01T00:00:00.000Z`)
        const cLt = new Date(`${endYear}-01-01T00:00:00.000Z`)
        // 교집합: 더 좁은 범위 채택
        dateRange.gte =
          dateRange.gte && dateRange.gte > cGte ? dateRange.gte : cGte
        dateRange.lt =
          dateRange.lt && dateRange.lt < cLt ? dateRange.lt : cLt
      }
    }

    console.log(
      `📄 사건 목록 조회: offset=${skip}, limit=${take}, ` +
        `createdSinceDays=${sinceDays ?? 'all'}, ` +
        `countryId=${filterCountryId ?? 'all'}, ` +
        `domain=${domain ?? 'all'}, decade=${decade ?? '-'}, century=${century ?? '-'}`,
    )

    // countryRelations 단일 필터 — has-no-countries 우선(country 지정 + 빈 관계는
    // 항상 0이라 사용자의 has-no 명시 요청을 그대로 따른다).
    let countryRelationsFilter: Record<string, unknown> | undefined
    const countryRelationOrForScope: Array<Record<string, unknown>> = []
    if (isFlagOn(hasNoCountries)) {
      countryRelationsFilter = { none: {} }
    } else {
      const countryRelationOr = countryRelationOrForScope
      if (filterCountryId) {
        countryRelationOr.push({ countryId: filterCountryId })
        countryRelationOr.push({ historicalCountryId: filterCountryId })
        // F14: filterCountryId가 현대 국가이면 브리지로 연결된 역사국가도 합류시킨다
        // (예: 대한민국 → 조선). 현대국가 대시보드의 인물·선거·정당 카운트와 동일한
        // 소속 정의를 사건 카운트에도 적용해, 브리지 역사국가로 태그된 사건이 빠지지 않게 함.
        // filterCountryId가 역사 국가 id면 브리지 조회가 빈 배열이라 조건이 늘지 않음
        // (레거시 dual-match 동작 보존).
        const linkedHistoricalIds = await resolveLinkedHistoricalCountryIds(
          this.prisma,
          filterCountryId,
        )
        if (linkedHistoricalIds.length > 0) {
          countryRelationOr.push({
            historicalCountryId: { in: linkedHistoricalIds },
          })
        }
      }
      if (countryIdList) {
        countryRelationOr.push({ countryId: { in: countryIdList } })
      }
      if (hCountryIdList) {
        countryRelationOr.push({ historicalCountryId: { in: hCountryIdList } })
      }
      if (countryRelationOr.length > 0) {
        countryRelationsFilter = { some: { OR: countryRelationOr } }
      }
    }
    const countryScopeWhere = buildCountryScopeWhere(
      countryRelationsFilter,
      countryRelationOrForScope,
    )

    // 최상위 사건만 페이징 (본인이 등록한 것만, 삭제되지 않은 것만)
    // — includeSubEvents=true면 루트 조건을 풀어 하위 사건도 한 행씩 선다.
    const events = await this.prisma.event.findMany({
      where: {
        // 루트 판정 — 정의·INV-2 의존 근거는 domain/event-hierarchy.ts(단일출처) 참고.
        ...(includeAll ? {} : ROOT_EVENT_WHERE),
        createdById: userId,
        deletedAt: null,
        ...(filterSeriesId && { seriesId: filterSeriesId }),
        ...(createdAtGte && { createdAt: { gte: createdAtGte } }),
        ...(parseEventDomain(domain) === 'MILITARY' &&
        isFlagOn(includeMilitaryTypes)
          ? {}
          : parseEventDomain(domain)
            ? { domain: parseEventDomain(domain) }
            : {}),
        ...(parseEventTypes(types) && { type: { in: parseEventTypes(types) } }),
        ...((dateRange.gte || dateRange.lt) && { startDate: dateRange }),
        ...((countryScopeWhere ||
          (parseEventDomain(domain) === 'MILITARY' &&
            isFlagOn(includeMilitaryTypes))) && {
          AND: [
            ...(countryScopeWhere ? [countryScopeWhere] : []),
            ...(parseEventDomain(domain) === 'MILITARY' &&
            isFlagOn(includeMilitaryTypes)
              ? [
                  {
                    OR: [
                      { domain: 'MILITARY' as const },
                      {
                        type: {
                          in: [
                            'WAR' as const,
                            'WAR_DECLARATION' as const,
                            'BATTLE' as const,
                            'UPRISING' as const,
                            'MOBILIZATION' as const,
                            'MILITARY_FORMATION' as const,
                          ],
                        },
                      },
                    ],
                  },
                ]
              : []),
          ],
        }),
        ...(isFlagOn(hasNoDescription) && {
          OR: [{ description: null }, { description: '' }],
        }),
        ...(isFlagOn(hasNoKeywords) && {
          // Json? 필드는 Prisma에서 equals: null만 안전. 빈 배열은 못잡음.
          keywords: { equals: null as any },
        }),
      },
      skip,
      take,
      orderBy: createdAtGte ? { createdAt: 'desc' } : { startDate: 'desc' },
      omit: LIST_OMITTED_BODY_FIELDS,
      include: {
        // 추가 상위 개수(PD-3) — 목록 배지 근거. 엣지 배열(extraParentLinks, 상세 전용)
        // 대신 필터 relation count로 개수만 싣는다. 유령(소프트삭제 부모) 엣지는 상세의
        // extraParents 게이트와 동일하게 제외 — 배지 N과 상세 칩 수가 어긋나지 않게.
        _count: {
          select: {
            extraParentLinks: { where: { parentEvent: { deletedAt: null } } },
            // 관련 사건(EventRelation) 개수 — 목록 행 '관련 N' 표지. 한 관계가 양쪽 사건에 걸리므로
            // 이 사건이 출발점인 행 + 도착점인 행을 더한다. 상세와 같게 소프트삭제 상대는 제외.
            relatedEvents: { where: { relatedEvent: { deletedAt: null } } },
            relatedByEvents: { where: { event: { deletedAt: null } } },
          },
        },
        // F17: 본체 historicalCountryId 표시용(관련 역사국가 목록에 dedup 합류)
        historicalCountry: { select: { id: true, name: true } },
        series: { select: { id: true, title: true, shortTitle: true } },
        parentEvent: true,
        // 국면 — 목록이 하위 사건 줄에 '2국면' 표지를 단다(묶음만 행이 있다)
        phases: { orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }] },
        /*
         * 하위 사건 중첩 — 루트만 보는 기본 모드에서만 싣는다.
         * includeSubEvents=true면 자식이 이미 각자 한 행으로 서 있어, 여기서 또
         * 중첩하면 같은 사건이 한 응답에 두 번 실린다(세는 쪽이 곧바로 이중계산한다).
         */
        ...(includeAll
          ? {}
          : {
              childEvents: {
                // 상세(loadEventDetail)와 동일 — 소프트 삭제된 자식 제외.
                where: { deletedAt: null },
                omit: LIST_OMITTED_BODY_FIELDS,
                include: {
                  // 자식 행에도 추가 상위 개수 — 루트와 동일 필터(유령 제외). 손자 레벨은
                  // 경량 include 정책(계층 3 캡)이라 싣지 않는다(undefined=미로드).
                  _count: {
                    select: {
                      extraParentLinks: { where: { parentEvent: { deletedAt: null } } },
                      relatedEvents: { where: { relatedEvent: { deletedAt: null } } },
                      relatedByEvents: { where: { event: { deletedAt: null } } },
                    },
                  },
                  historicalCountry: { select: { id: true, name: true } },
                  series: { select: { id: true, title: true, shortTitle: true } },
                  // 자식 묶음의 국면 — 손자 줄의 '2국면' 표지 근거(입법의회기 › 하위)
                  phases: { orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }] },
                  // 목록은 섹션 *제목*만 소비한다(드로어의 '본문 구성' 칩) —
                  // content 제외 근거는 아래 루트 include 주석 참고.
                  eventSections: {
                    select: { id: true, title: true, order: true, sectionType: true },
                    orderBy: { order: 'asc' },
                  },
                  eventImages: true,
                  /**
                   * 자식의 관련국 — 없으면 toResponseDto가 relatedCountries를 undefined로
                   * 내려보내, 클라의 국가·대륙 필터가 하위 사건을 **절대 매칭하지 못한다**
                   * (2026-07-28 검토 TF-7). 배치 4에서 자식에도 필터를 적용하게 되면서
                   * 이 누락이 곧 '조건 밖'으로 잘리는 결과가 되므로 함께 채운다.
                   * 페이로드는 카드가 쓰는 필드만 select해 억제.
                   */
                  countryRelations: {
                    include: {
                      country: {
                        select: { id: true, name: true, flagEmoji: true },
                      },
                      historicalCountry: { select: { id: true, name: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                  },
                  // 손자(2단 하위) — 트리/목록의 3계층 표시용. 경량 include로 페이로드 팽창을 억제.
                  // 여기서 nested를 멈춰 depth 3(root→자식→손자)에서 캡한다.
                  // toResponseDto가 childEvents를 재귀 매핑하므로 배선 불필요. 손자 아래는
                  // listDeepChildrenInclude가 LIST_DEEP_LEVELS단까지 같은 경량 include로 잇는다.
                  childEvents: {
                    where: { deletedAt: null },
                    omit: LIST_OMITTED_BODY_FIELDS,
                    include: {
                      historicalCountry: { select: { id: true, name: true } },
                      series: { select: { id: true, title: true, shortTitle: true } },
                      phases: { orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }] },
                      childEvents: listDeepChildrenInclude(LIST_DEEP_LEVELS) as { where: { deletedAt: null } },
                      /**
                       * 손자에도 관련국을 실어야 한다 — 자식에만 넣은 수정(TF-7)이 한 계층 앞에서
                       * 멈춰 있었다. 없으면 toResponseDto가 relatedCountries를 undefined로 내려,
                       * 손자 행은 국기가 안 뜨고 국가·대륙 필터에서 **항상 탈락**한다
                       * (필터가 자식에도 적용되므로 곧 '조건 밖'으로 잘리는 결과가 된다).
                       */
                      countryRelations: {
                        include: {
                          country: {
                            select: { id: true, name: true, flagEmoji: true },
                          },
                          historicalCountry: { select: { id: true, name: true } },
                        },
                        orderBy: { createdAt: 'asc' },
                      },
                    },
                    orderBy: { startDate: 'asc' },
                  },
                },
                orderBy: { startDate: 'asc' }, // 하위 사건 시간순 정렬
              },
            }),
        countryRelations: {
          include: {
            country: true,
            historicalCountry: true,
            side: {
              select: {
                id: true,
                name: true,
                color: true,
                outcome: true,
                outcomeNote: true,
              },
            },
          },
          // 표시 순서는 sortOrder가 정본. createdAt은 동률 tiebreak(구 데이터 안전망).
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        /**
         * 목록에서 섹션은 *제목*만 쓰인다 — 카탈로그 드로어의 '본문 구성' 칩
         * (widgets/event-list/ui/event-detail-panel.tsx:309-317)이 유일한 소비처이고,
         * 7개 뷰 중 content를 읽는 곳은 하나도 없다. content는 MEDIUMTEXT(16MB 상한)라
         * 통째로 실으면 페이로드가 폭증한다 — 로컬 실측 399섹션 = 1,430KB이고
         * 카탈로그는 autoLoadAll로 전 페이지를 자동 소진하므로 그 전량이 넘어갔다
         * (2026-07-28 검토 P1-5). 전문이 필요한 상세·편집 하이드레이션 경로
         * (getEventById / getEventsByParentId)는 그대로 둔다.
         */
        eventSections: {
          select: { id: true, title: true, order: true, sectionType: true },
          orderBy: { order: 'asc' },
        },
        eventImages: {
          orderBy: { order: 'asc' },
        },
      },
    })

    const dtos = events.map((event) => this.toResponseDto(event as any))
    await this.attachDeathsAtEvent(events as any[], dtos)
    return dtos
  }

  /**
   * 목록 행의 '사건 중 숨진 인물' — 참여 인물 중 사건 때문에 숨진(전사·처형·피살·자결 등) 사람만.
   * 상세의 deathAtEvent와 같은 판정(describeDeathAtEvent)을 쓰고, 기간과 겹쳤을 뿐인 병사·자연사는
   * 목록에 싣지 않는다(상세에서 '기간 중 별세'로만). 하위 사건 행까지 한 번의 조회로 채운다.
   */
  private async attachDeathsAtEvent(rawEvents: any[], dtos: EventResponseDto[]): Promise<void> {
    const rawById = new Map<string, any>()
    const collectRaw = (rows: any[] | undefined) => {
      for (const row of rows ?? []) {
        if (!row?.id || rawById.has(row.id)) continue
        rawById.set(row.id, row)
        collectRaw(row.childEvents)
      }
    }
    collectRaw(rawEvents)
    if (rawById.size === 0) return

    const eventIds = [...rawById.keys()]
    const [links, agentRows] = await Promise.all([
      this.prisma.personEvent.findMany({
        where: {
          eventId: { in: eventIds },
          OR: [
            { person: { deathDate: { not: null } } },
            { person: { deathAgents: { some: { eventId: { in: eventIds } } } } },
          ],
        },
        select: {
          eventId: true,
          personId: true,
          role: true,
          sortOrder: true,
          person: {
            select: {
              name: true,
              surname: true,
              middleName: true,
              nameDisplayOrder: true,
              country: { select: { defaultNameDisplayOrder: true } },
              deathEra: true,
              deathDate: true,
              deathDatePrecision: true,
              deathType: true,
              deathCause: true,
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.personDeathAgent.findMany({
        where: { eventId: { in: eventIds } },
        select: { eventId: true, victimId: true },
      }),
    ])
    const agentPairKeys = new Set(
      agentRows
        .filter((row) => row.eventId != null)
        .map((row) => `${row.eventId}:${row.victimId}`),
    )
    const deathsByEventId = new Map<string, NonNullable<EventResponseDto['deathsAtEvent']>>()
    for (const link of links) {
      const event = rawById.get(link.eventId)
      if (!event || !link.person) continue
      const death = describeDeathAtEvent(event, link.person, link.role, {
        linkedViaDeathAgent: agentPairKeys.has(`${link.eventId}:${link.personId}`),
      })
      if (!death?.violent) continue
      const bucket = deathsByEventId.get(link.eventId) ?? []
      if (bucket.some((entry) => entry.personId === link.personId)) continue
      bucket.push({
        personId: link.personId,
        name: displayPersonName(link.person),
        label: death.label,
        dateLabel: death.dateLabel,
      })
      deathsByEventId.set(link.eventId, bucket)
    }
    if (deathsByEventId.size === 0) return

    const attach = (rows: EventResponseDto[] | undefined) => {
      for (const row of rows ?? []) {
        const deaths = deathsByEventId.get(row.id)
        if (deaths) row.deathsAtEvent = deaths
        attach(row.childEvents)
      }
    }
    attach(dtos)
  }

  /**
   * 사건 총 개수 — 현재 사용자의 최상위·미삭제 사건 수(선택 필터 반영).
   *
   * 목록 API(getAllEvents)는 배열만 반환하고 total을 주지 않아, 프론트의 "전체 N건"이
   * *로드된 수*에 불과했다. 이 엔드포인트로 권위 있는 총량을 노출한다. where 절은
   * getAllEvents의 서버측 스코프(parentEventId=null · createdById · deletedAt=null + 선택
   * 필터)와 일치시켜 "전체"의 의미가 목록 페이징 대상과 같도록 한다.
   *
   * ⚠️ 라우트는 반드시 @Get(':id')보다 먼저 선언 — 아니면 'count'가 :id로 매칭된다.
   * @param includeSubEvents "true" 시 하위 사건도 세는 모수에 넣는다(목록과 같은 스위치).
   * @returns { total } 총 개수
   * @tag events
   */
  @Get('count')
  async getEventsCount(
    @Query('countryId') countryId?: string,
    @Query('countryIds') countryIds?: string,
    @Query('historicalCountryIds') historicalCountryIds?: string,
    @Query('domain') domain?: string,
    @Query('types') types?: string,
    @Query('decade') decade?: string,
    @Query('century') century?: string,
    @Query('createdSinceDays') createdSinceDays?: string,
    @Query('hasNoDescription') hasNoDescription?: string,
    @Query('hasNoCountries') hasNoCountries?: string,
    @Query('hasNoKeywords') hasNoKeywords?: string,
    @Query('includeSubEvents') includeSubEvents?: string,
    @Query('seriesId') seriesId?: string,
    @Query('includeMilitaryTypes') includeMilitaryTypes?: string,
    @Request() req?: any,
  ): Promise<{ total: number }> {
    const userId = req.user?.id || req.user?.sub

    const sinceDays = createdSinceDays ? parseInt(createdSinceDays, 10) : undefined
    const createdAtGte =
      sinceDays != null && !Number.isNaN(sinceDays) && sinceDays > 0
        ? new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000)
        : undefined
    const filterCountryId =
      countryId && typeof countryId === 'string' && countryId.trim()
        ? countryId.trim()
        : undefined
    const splitIds = (raw?: string): string[] | undefined => {
      if (!raw) return undefined
      const parts = raw.split(',').map((part) => part.trim()).filter(Boolean)
      return parts.length > 0 ? parts : undefined
    }
    const countryIdList = splitIds(countryIds)
    const hCountryIdList = splitIds(historicalCountryIds)
    const isFlagOn = (raw?: string): boolean => raw === 'true' || raw === '1'
    /* 목록과 같은 스위치 — 총량과 목록의 모수가 어긋나면 "전체 N건"이 거짓말이 된다 */
    const filterSeriesId =
      seriesId && typeof seriesId === 'string' && seriesId.trim()
        ? seriesId.trim()
        : undefined
    const includeAll = isFlagOn(includeSubEvents) || Boolean(filterSeriesId)

    const dateRange: { gte?: Date; lt?: Date } = {}
    if (decade) {
      const decadeNum = parseInt(decade, 10)
      if (!Number.isNaN(decadeNum)) {
        dateRange.gte = new Date(`${decadeNum}-01-01T00:00:00.000Z`)
        dateRange.lt = new Date(`${decadeNum + 10}-01-01T00:00:00.000Z`)
      }
    }
    if (century) {
      const centuryNum = parseInt(century, 10)
      if (!Number.isNaN(centuryNum)) {
        const startYear = (centuryNum - 1) * 100 + 1
        const endYear = centuryNum * 100 + 1
        const cGte = new Date(`${startYear}-01-01T00:00:00.000Z`)
        const cLt = new Date(`${endYear}-01-01T00:00:00.000Z`)
        dateRange.gte =
          dateRange.gte && dateRange.gte > cGte ? dateRange.gte : cGte
        dateRange.lt = dateRange.lt && dateRange.lt < cLt ? dateRange.lt : cLt
      }
    }

    let countryRelationsFilter: Record<string, unknown> | undefined
    const countryRelationOrForScope: Array<Record<string, unknown>> = []
    if (isFlagOn(hasNoCountries)) {
      countryRelationsFilter = { none: {} }
    } else {
      const countryRelationOr = countryRelationOrForScope
      if (filterCountryId) {
        countryRelationOr.push({ countryId: filterCountryId })
        countryRelationOr.push({ historicalCountryId: filterCountryId })
        // F14: 목록(getAllEvents)과 동일하게, 현대 국가면 브리지 연결 역사국가도 합류
        // (카운트가 목록과 어긋나지 않도록 스코프 일치). 역사 id면 조회 빈 배열이라 무변화.
        const linkedHistoricalIds = await resolveLinkedHistoricalCountryIds(
          this.prisma,
          filterCountryId,
        )
        if (linkedHistoricalIds.length > 0) {
          countryRelationOr.push({
            historicalCountryId: { in: linkedHistoricalIds },
          })
        }
      }
      if (countryIdList) {
        countryRelationOr.push({ countryId: { in: countryIdList } })
      }
      if (hCountryIdList) {
        countryRelationOr.push({ historicalCountryId: { in: hCountryIdList } })
      }
      if (countryRelationOr.length > 0) {
        countryRelationsFilter = { some: { OR: countryRelationOr } }
      }
    }
    const countryScopeWhere = buildCountryScopeWhere(
      countryRelationsFilter,
      countryRelationOrForScope,
    )

    const total = await this.prisma.event.count({
      where: {
        // 루트 판정 — getAllEvents와 동일 계약(domain/event-hierarchy.ts 단일출처)
        ...(includeAll ? {} : ROOT_EVENT_WHERE),
        createdById: userId,
        deletedAt: null,
        ...(filterSeriesId && { seriesId: filterSeriesId }),
        ...(createdAtGte && { createdAt: { gte: createdAtGte } }),
        ...(parseEventDomain(domain) === 'MILITARY' &&
        isFlagOn(includeMilitaryTypes)
          ? {}
          : parseEventDomain(domain)
            ? { domain: parseEventDomain(domain) }
            : {}),
        ...(parseEventTypes(types) && { type: { in: parseEventTypes(types) } }),
        ...((dateRange.gte || dateRange.lt) && { startDate: dateRange }),
        ...((countryScopeWhere ||
          (parseEventDomain(domain) === 'MILITARY' &&
            isFlagOn(includeMilitaryTypes))) && {
          AND: [
            ...(countryScopeWhere ? [countryScopeWhere] : []),
            ...(parseEventDomain(domain) === 'MILITARY' &&
            isFlagOn(includeMilitaryTypes)
              ? [
                  {
                    OR: [
                      { domain: 'MILITARY' as const },
                      {
                        type: {
                          in: [
                            'WAR' as const,
                            'WAR_DECLARATION' as const,
                            'BATTLE' as const,
                            'UPRISING' as const,
                            'MOBILIZATION' as const,
                            'MILITARY_FORMATION' as const,
                          ],
                        },
                      },
                    ],
                  },
                ]
              : []),
          ],
        }),
        ...(isFlagOn(hasNoDescription) && {
          OR: [{ description: null }, { description: '' }],
        }),
        ...(isFlagOn(hasNoKeywords) && {
          keywords: { equals: null as any },
        }),
      },
    })

    return { total }
  }

  /**
   * 상위·하위 사건 연결 후보 검색 — 경량 응답.
   *
   * 연결 모달의 후보는 그간 목록 API(GET /events)를 재사용했는데, 그 API는
   * ① parentEventId=null(최상위만) ② take 캡 100이라 이미 하위인 사건·오래된 사건이
   * 검색에 안 잡히는 결함이 있었다. 이 엔드포인트는 *하위 사건 포함* 본인 소유
   * 미삭제 전체를 대상으로 title 부분일치 검색한다. q가 비면 최근 수정순 기본 목록.
   *
   * ⚠️ 라우트는 반드시 @Get(':id')보다 먼저 선언 — 아니면 'link-candidates'가 :id로 매칭된다.
   * @param q 사건명 부분일치 검색어 (비면 최근 수정순)
   * @param limit 가져올 개수 (기본 30, 최대 100)
   * @param near 이 부호 연도(BC 음수) 근처 사건만 — 가까운 순. 건국·멸망 사건 연결처럼
   *   시점이 정해진 연결에서 '최근 수정순'은 엉뚱한 세기를 보여 줘서 둔다.
   * @param window near 앞뒤 몇 년까지 (기본 30, 최대 500)
   * @param kind 이 종류만 — 상위 후보는 'COLLECTION'(단일 사건은 하위를 가질 수 없다)
   * @returns 경량 후보 목록 (id·제목·날짜·현재 상위 사건)
   * @tag events
   */
  @Get('link-candidates')
  async getEventLinkCandidates(
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Request() req?: any,
    @Query('near') near?: string,
    @Query('window') windowParam?: string,
    @Query('kind') kindParam?: string,
  ): Promise<EventLinkCandidateDto[]> {
    const kindFilter =
      kindParam === 'SINGLE' || kindParam === 'COLLECTION'
        ? { kind: kindParam as 'SINGLE' | 'COLLECTION' }
        : {}
    const userId = req.user?.id || req.user?.sub
    const term = (q ?? '').trim()
    const parsedLimit = limit ? parseInt(limit, 10) : NaN
    const take = Number.isNaN(parsedLimit)
      ? 30
      : Math.min(Math.max(parsedLimit, 1), 100)

    /*
     * near — 부호 연도 창. 사건 날짜는 두 갈래로 저장된다: 구조화(startEra+startYear, BC·고대)와
     * DATETIME(startDate, AD 1000년 이후만 믿을 수 있음). 둘 다 창으로 거르고, 거리순 정렬은
     * DB가 못 하니(절댓값 정렬) 창 안을 넉넉히 받아 여기서 세운다.
     */
    const parsedNear = near != null && near !== '' ? parseInt(near, 10) : NaN
    const nearYear = Number.isNaN(parsedNear) ? null : parsedNear
    const parsedWindow = windowParam ? parseInt(windowParam, 10) : NaN
    const yearWindow = Number.isNaN(parsedWindow) ? 30 : Math.min(Math.max(parsedWindow, 1), 500)
    const nearWhere =
      nearYear == null
        ? {}
        : (() => {
            const low = nearYear - yearWindow
            const high = nearYear + yearWindow
            const branches: object[] = []
            if (high >= 1) {
              branches.push({
                OR: [{ startEra: 'AD' as const }, { startEra: null }],
                startYear: { gte: Math.max(low, 1), lte: high },
              })
            }
            if (low <= -1) {
              branches.push({
                startEra: 'BC' as const,
                startYear: { gte: Math.max(-high, 1), lte: -low },
              })
            }
            if (high >= 1000) {
              branches.push({
                startYear: null,
                startDate: {
                  gte: new Date(Date.UTC(Math.max(low, 1000), 0, 1)),
                  lt: new Date(Date.UTC(high + 1, 0, 1)),
                },
              })
            }
            return { OR: branches.length > 0 ? branches : [{ id: '__none__' }] }
          })()

    const events = await this.prisma.event.findMany({
      where: {
        createdById: userId,
        deletedAt: null,
        ...(term && {
          OR: [
            { title: { contains: term } },
            { subtitle: { contains: term } },
            { originalTitle: { contains: term } },
          ],
        }),
        ...nearWhere,
        ...kindFilter,
      },
      // 거리순은 받은 뒤 세우므로 창 안은 넉넉히(캡 300) 받는다
      take: nearYear != null ? 300 : take,
      // 검색 시엔 시대순(내림), 기본 목록은 최근 손댄 순 — 방금 만든 사건을 바로 연결하는 흐름.
      // id 2차 정렬로 결정성 확보 — startDate/updatedAt 동률(특히 BC·미상 startDate=NULL이
      // 다수 동률)일 때 순서가 요청마다 뒤바뀌어 take 캡 경계에서 목록이 흔들리던 것 방지.
      orderBy: term
        ? [{ startDate: 'desc' }, { id: 'desc' }]
        : [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        title: true,
        subtitle: true,
        startDate: true,
        startDatePrecision: true,
        endDate: true,
        endDatePrecision: true,
        startEra: true,
        startYear: true,
        endEra: true,
        endYear: true,
        parentEventId: true,
        kind: true,
        parentEvent: { select: { title: true, deletedAt: true } },
        // 추가 상위 — 후보 배지 "(+N)"의 근거. liveParent와 동일 소프트삭제 게이트.
        extraParentLinks: {
          select: {
            parentEvent: { select: { id: true, title: true, deletedAt: true } },
          },
          orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
        },
      },
    })

    const signedStartYear = (event: (typeof events)[number]): number | null =>
      event.startYear != null
        ? event.startEra === 'BC'
          ? -event.startYear
          : event.startYear
        : event.startDate
          ? event.startDate.getUTCFullYear()
          : null
    const ordered =
      nearYear == null
        ? events
        : [...events]
            .sort((left, right) => {
              const leftDistance = Math.abs((signedStartYear(left) ?? Infinity) - nearYear)
              const rightDistance = Math.abs((signedStartYear(right) ?? Infinity) - nearYear)
              return leftDistance - rightDistance || left.id.localeCompare(right.id)
            })
            .slice(0, take)

    return ordered.map((event) => {
      // 부모가 소프트 삭제됐으면 연결 UX상 무부모로 취급 — 삭제된 사건명을
      // "현재 X의 하위" 안내·이동 confirm에 생존 사건처럼 노출하지 않는다.
      const liveParent =
        event.parentEvent && !event.parentEvent.deletedAt ? event.parentEvent : null
      const liveExtraParents = event.extraParentLinks
        .filter((link) => !link.parentEvent.deletedAt)
        .map((link) => ({ id: link.parentEvent.id, title: link.parentEvent.title }))
      return {
        id: event.id,
        title: event.title,
        subtitle: event.subtitle ?? null,
        startDate: event.startDate ? event.startDate.toISOString() : null,
        startDatePrecision: event.startDatePrecision,
        endDate: event.endDate ? event.endDate.toISOString() : null,
        endDatePrecision: event.endDatePrecision,
        startEra: event.startEra,
        startYear: event.startYear,
        endEra: event.endEra,
        endYear: event.endYear,
        kind: event.kind,
        parentEventId: liveParent ? event.parentEventId : null,
        parentEventTitle: liveParent?.title ?? null,
        extraParents: liveExtraParents.length > 0 ? liveExtraParents : undefined,
      }
    })
  }

  /**
   * 관련 조직·기업 연결 — 사건 ↔ 조직 한 줄(역할 포함).
   *
   * 표(event_organization_relation)는 있었지만 쓰는 API가 없어 시드(가스프롬)만 채웠다.
   * 같은 조직이 다른 역할로 두 번 걸릴 수는 있다(인수자이자 수혜) — 같은 역할 중복은 409.
   * @tag events
   */
  @Post(':id/organizations')
  async addEventOrganization(
    @Param('id') id: string,
    @Body()
    body: {
      organizationId: string
      role: string
      roleDescription?: string | null
      sideId?: string | null
    },
    @Request() req?: any,
  ): Promise<EventOrganizationDto> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })
    if (!body?.organizationId) throw new BadRequestException('organizationId가 필요합니다.')
    if (!(EVENT_ORGANIZATION_ROLES as readonly string[]).includes(body.role)) {
      throw new BadRequestException(`역할은 ${EVENT_ORGANIZATION_ROLES.join(', ')} 중 하나여야 합니다.`)
    }
    const organization = await this.prisma.organization.findUnique({
      where: { id: body.organizationId },
      select: { id: true },
    })
    if (!organization) throw new NotFoundException('조직을 찾을 수 없습니다.')
    const duplicate = await this.prisma.eventOrganizationRelation.findFirst({
      where: { eventId: id, organizationId: body.organizationId, role: body.role as EventOrganizationRole },
      select: { id: true },
    })
    if (duplicate) throw new ConflictException('이미 같은 역할로 연결된 조직입니다.')

    const row = await this.prisma.eventOrganizationRelation.create({
      data: {
        eventId: id,
        organizationId: body.organizationId,
        role: body.role as EventOrganizationRole,
        roleDescription: body.roleDescription?.trim() || null,
        sideId: body.sideId ?? null,
      },
      select: EVENT_ORGANIZATION_SELECT,
    })
    return toEventOrganizationDto(row)
  }

  /**
   * 관련 조직 연결 수정(진영 소속·역할·설명 변경)
   * @tag events
   */
  @Patch(':id/organizations/:relationId')
  async updateEventOrganization(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Body()
    body: {
      role?: string
      roleDescription?: string | null
      sideId?: string | null
    },
    @Request() req?: any,
  ): Promise<EventOrganizationDto> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })
    const existing = await this.prisma.eventOrganizationRelation.findFirst({
      where: { id: relationId, eventId: id },
      select: { id: true },
    })
    if (!existing) throw new NotFoundException('연결을 찾을 수 없습니다.')
    if (
      body.role !== undefined &&
      !(EVENT_ORGANIZATION_ROLES as readonly string[]).includes(body.role)
    ) {
      throw new BadRequestException(`역할은 ${EVENT_ORGANIZATION_ROLES.join(', ')} 중 하나여야 합니다.`)
    }
    const updated = await this.prisma.eventOrganizationRelation.update({
      where: { id: relationId },
      data: {
        ...(body.role !== undefined ? { role: body.role as EventOrganizationRole } : {}),
        ...(body.roleDescription !== undefined
          ? { roleDescription: body.roleDescription?.trim() || null }
          : {}),
        ...(body.sideId !== undefined ? { sideId: body.sideId || null } : {}),
      },
      select: EVENT_ORGANIZATION_SELECT,
    })
    return toEventOrganizationDto(updated)
  }

  /**
   * 관련 조직 연결 해제 — 조직 자체는 남는다.
   * @tag events
   */
  @Delete(':id/organizations/:relationId')
  async removeEventOrganization(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Request() req?: any,
  ): Promise<void> {
    const userId = req.user?.id || req.user?.sub
    // 정리하는 쓰기 — 삭제된 사건이어도 끊을 수 있다(ensureEventOwnership 'allow' 관례)
    await assertEventOwnership(this.prisma, id, userId, { action: '수정' })
    const deleted = await this.prisma.eventOrganizationRelation.deleteMany({
      where: { id: relationId, eventId: id },
    })
    if (deleted.count === 0) throw new NotFoundException('연결을 찾을 수 없습니다.')
  }

  /**
   * 관련 정당 연결 — 정본 PoliticalParty를 사건(혁명·봉기·총파업·쿠데타·전당대회 등)에 직접 연결한다.
   * @tag events
   */
  @Post(':id/political-parties')
  async addEventPoliticalParty(
    @Param('id') id: string,
    @Body()
    body: {
      partyId: string
      role: string
      roleDescription?: string | null
      note?: string | null
      sideId?: string | null
    },
    @Request() req?: any,
  ): Promise<EventPoliticalPartyDto> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })
    if (!body?.partyId) throw new BadRequestException('partyId가 필요합니다.')
    if (!(EVENT_ORGANIZATION_ROLES as readonly string[]).includes(body.role)) {
      throw new BadRequestException(`역할은 ${EVENT_ORGANIZATION_ROLES.join(', ')} 중 하나여야 합니다.`)
    }
    const party = await this.prisma.politicalParty.findUnique({
      where: { id: body.partyId },
      select: { id: true, name: true },
    })
    if (!party) throw new NotFoundException('정당을 찾을 수 없습니다.')
    const duplicate = await this.prisma.eventPoliticalPartyRelation.findFirst({
      where: { eventId: id, partyId: body.partyId, role: body.role as EventOrganizationRole },
      select: { id: true },
    })
    if (duplicate) throw new ConflictException(`「${party.name}」은(는) 이미 같은 역할로 연결되어 있습니다.`)

    const count = await this.prisma.eventPoliticalPartyRelation.count({ where: { eventId: id } })
    const row = await this.prisma.eventPoliticalPartyRelation.create({
      data: {
        eventId: id,
        partyId: body.partyId,
        role: body.role as EventOrganizationRole,
        roleDescription: body.roleDescription?.trim() || null,
        note: body.note?.trim() || null,
        sideId: body.sideId ?? null,
        sortOrder: count,
      },
      select: EVENT_POLITICAL_PARTY_SELECT,
    })
    return toEventPoliticalPartyDto(row)
  }

  /**
   * 관련 정당 연결 수정(진영 소속·역할·설명·비고 변경)
   * @tag events
   */
  @Patch(':id/political-parties/:relationId')
  async updateEventPoliticalParty(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Body()
    body: {
      role?: string
      roleDescription?: string | null
      note?: string | null
      sideId?: string | null
    },
    @Request() req?: any,
  ): Promise<EventPoliticalPartyDto> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })
    const existing = await this.prisma.eventPoliticalPartyRelation.findFirst({
      where: { id: relationId, eventId: id },
      select: { id: true, partyId: true, role: true },
    })
    if (!existing) throw new NotFoundException('연결을 찾을 수 없습니다.')
    if (
      body.role !== undefined &&
      !(EVENT_ORGANIZATION_ROLES as readonly string[]).includes(body.role)
    ) {
      throw new BadRequestException(`역할은 ${EVENT_ORGANIZATION_ROLES.join(', ')} 중 하나여야 합니다.`)
    }
    if (body.role !== undefined && body.role !== existing.role) {
      const clash = await this.prisma.eventPoliticalPartyRelation.findFirst({
        where: { eventId: id, partyId: existing.partyId, role: body.role as EventOrganizationRole },
        select: { id: true },
      })
      if (clash) throw new ConflictException('같은 정당이 이미 해당 역할로 연결되어 있습니다.')
    }
    const updated = await this.prisma.eventPoliticalPartyRelation.update({
      where: { id: relationId },
      data: {
        ...(body.role !== undefined ? { role: body.role as EventOrganizationRole } : {}),
        ...(body.roleDescription !== undefined
          ? { roleDescription: body.roleDescription?.trim() || null }
          : {}),
        ...(body.note !== undefined ? { note: body.note?.trim() || null } : {}),
        ...(body.sideId !== undefined ? { sideId: body.sideId || null } : {}),
      },
      select: EVENT_POLITICAL_PARTY_SELECT,
    })
    return toEventPoliticalPartyDto(updated)
  }

  /**
   * 관련 정당 연결 해제 — 정당 자체는 유지된다.
   * @tag events
   */
  @Delete(':id/political-parties/:relationId')
  async removeEventPoliticalParty(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Request() req?: any,
  ): Promise<void> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '수정' })
    const deleted = await this.prisma.eventPoliticalPartyRelation.deleteMany({
      where: { id: relationId, eventId: id },
    })
    if (deleted.count === 0) throw new NotFoundException('연결을 찾을 수 없습니다.')
  }

  /**
   * 취임·즉위 후보 — 이 사건의 **참여 인물**이 가진 재임·재위 중, 사건 연도 ±1년 안에 시작한 기록.
   *
   * '권력 교체' 카드의 연결 동선이다. 재임·재위의 accessionEventId(이 사건으로 취임)는 지금까지
   * 인물 쪽 폼에서만 쓸 수 있어 실DB 0건이었다. 사건 쪽에서 고르게 하되 후보를 좁힌다 — 참여
   * 인물이 아닌 사람이나 수십 년 떨어진 재위를 권하면 잘못 연결하기 쉽다.
   * 사건에 연도가 없으면 연도 필터 없이 참여 인물의 기록 전부(가까운 순 정렬은 생략).
   * 이미 이 사건에 걸린 기록은 뺀다. 다른 사건에 걸린 기록은 accessionEventId로 알린다.
   * @tag events
   */
  @Get(':id/accession-candidates')
  async getAccessionCandidates(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<EventAccessionDto[]> {
    const userId = req.user?.id || req.user?.sub
    await assertEventOwnership(this.prisma, id, userId, { action: '조회', deleted: 'not-found' })

    const event = await this.prisma.event.findUnique({
      where: { id },
      select: {
        startEra: true,
        startYear: true,
        startDate: true,
        persons: { select: { personId: true } },
      },
    })
    const personIds = [...new Set((event?.persons ?? []).map((row) => row.personId))]
    if (!event || personIds.length === 0) return []
    const eventYear = signedYearOf(event.startEra, event.startYear, event.startDate)

    const [tenures, reigns] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: tenureWhere({ personId: { in: personIds } }),
        select: ACCESSION_TENURE_SELECT,
      }),
      // 재위 = 군주직 재임 행 (직위 보유 단일 모델 이행 2단계)
      this.prisma.governmentPositionTenure.findMany({
        where: reignWhere({ personId: { in: personIds } }),
        select: ACCESSION_REIGN_SELECT,
      }),
    ])
    const rows = [
      ...tenures.map((row) => toAccessionDto(row, false)),
      ...reigns.map((row) => toAccessionDto(row, true)),
    ].filter((row) => row.accessionEventId !== id)

    if (eventYear == null) return rows
    return rows
      .filter(
        (row) =>
          row.startYear != null && Math.abs(row.startYear - eventYear) <= ACCESSION_CANDIDATE_YEAR_WINDOW,
      )
      .sort((left, right) => Math.abs((left.startYear ?? 0) - eventYear) - Math.abs((right.startYear ?? 0) - eventYear))
  }

  /**
   * 국가의 건국·멸망 사건 — 참여국 역할 FOUNDED/DISSOLVED로 이 나라를 건 사건들.
   *
   * 역사국가는 historicalCountryId, 현대국가는 countryId 중 하나를 준다.
   * 건국·멸망은 사건의 **카테고리**('건국/멸망')가 아니라 **국가별 배역**으로 판정한다 —
   * 한 사건(예: 명 멸망·청 입관)이 한 나라에겐 멸망, 다른 나라에겐 건국일 수 있어서다.
   * 계층(루트 여부)은 따지지 않는다: 건국 선포가 전쟁의 하위 사건이어도 그 나라의 건국이다.
   *
   * ⚠️ 라우트는 반드시 @Get(':id')보다 먼저 선언 — 아니면 'statehood'가 :id로 매칭된다.
   * @tag events
   */
  @Get('statehood')
  async getCountryStatehoodEvents(
    @Query('historicalCountryId') historicalCountryId?: string,
    @Query('countryId') countryId?: string,
    @Request() req?: any,
  ): Promise<CountryStatehoodEventsDto> {
    const userId = req.user?.id || req.user?.sub
    const hcId = historicalCountryId?.trim()
    const mcId = countryId?.trim()
    if (!hcId && !mcId) {
      throw new BadRequestException('historicalCountryId 또는 countryId가 필요합니다.')
    }

    const relations = await this.prisma.eventCountryRelation.findMany({
      where: {
        role: { in: ['FOUNDED', 'DISSOLVED'] },
        ...(hcId ? { historicalCountryId: hcId } : { countryId: mcId }),
        // 목록 API와 같은 스코프 — 본인이 등록한 미삭제 사건만
        event: { createdById: userId, deletedAt: null },
      },
      select: {
        role: true,
        roleDescription: true,
        event: {
          select: {
            id: true,
            title: true,
            startDate: true,
            startDatePrecision: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            domain: true,
            // 카드 사진 — 대표 지정 > 첫 순서 한 장
            eventImages: {
              select: { imageUrl: true },
              orderBy: [{ isPrimary: 'desc' }, { order: 'asc' }],
              take: 1,
            },
          },
        },
      },
    })

    // 연대순 — BC는 음수 부호 연도. 구조화 연도가 없으면 DATETIME에서 읽는다.
    const signedYear = (event: (typeof relations)[number]['event']): number => {
      if (event.startYear != null) {
        return event.startEra === 'BC' ? -event.startYear : event.startYear
      }
      return event.startDate ? event.startDate.getUTCFullYear() : Number.POSITIVE_INFINITY
    }
    const sorted = [...relations].sort((left, right) => signedYear(left.event) - signedYear(right.event))

    const toDto = (row: (typeof relations)[number]): StatehoodEventDto => ({
      id: row.event.id,
      title: row.event.title,
      startDate: row.event.startDate ? row.event.startDate.toISOString() : null,
      startDatePrecision: row.event.startDatePrecision,
      startEra: row.event.startEra,
      startYear: row.event.startYear,
      startMonth: row.event.startMonth,
      startDay: row.event.startDay,
      domain: row.event.domain,
      roleDescription: row.roleDescription,
      imageUrl: row.event.eventImages[0]?.imageUrl ?? null,
    })

    return {
      founded: sorted.filter((row) => row.role === 'FOUNDED').map(toDto),
      dissolved: sorted.filter((row) => row.role === 'DISSOLVED').map(toDto),
    }
  }

  /**
   * 역사 속 오늘 — start_date의 월·일이 오늘과 같은 사건(연도 무관).
   *
   * 일(day) 정밀도 사건만 의미가 있어 start_date_precision='day'(또는 null=day로 간주)만 매칭한다.
   * MySQL DATETIME은 TZ 없이 저장값 그대로라 MONTH()/DAY()가 입력한 달력 날짜를 그대로 반환한다.
   * 사용자 로컬 기준 '오늘'이 서버와 다를 수 있어, 프론트가 month·day를 넘기면 그것을 우선한다.
   *
   * ⚠️ 라우트는 반드시 @Get(':id')보다 먼저 선언 — 아니면 'on-this-day'가 :id로 매칭된다.
   * @returns 오늘에 해당하는 최상위·미삭제 사건 목록(없으면 빈 배열)
   * @tag events
   */
  @Get('on-this-day')
  async getEventsOnThisDay(
    @Query('month') month?: string,
    @Query('day') day?: string,
    @Query('limit') limit?: string,
    @Request() req?: any,
  ): Promise<EventResponseDto[]> {
    const userId = req.user?.id || req.user?.sub

    const now = new Date()
    const parseInRange = (raw: string | undefined, fallback: number, max: number) => {
      const n = raw != null ? parseInt(raw, 10) : NaN
      return Number.isNaN(n) || n < 1 || n > max ? fallback : n
    }
    const targetMonth = parseInRange(month, now.getMonth() + 1, 12)
    const targetDay = parseInRange(day, now.getDate(), 31)
    const take = parseInRange(limit, 6, 50)

    // 월·일 매칭은 Prisma 쿼리 빌더로 불가 → 원시 SQL로 후보 ID만 추린 뒤
    // 표준 include로 본문을 채운다(toResponseDto 호환).
    // ⚠️ parent_event_id IS NULL 루트 판정의 정본은 domain/event-hierarchy.ts의
    // ROOT_EVENT_WHERE — raw SQL이라 스프레드 치환 불가한 유일 지점이고, 컴파일러·
    // camelCase grep 모두 못 잡는다. 루트 정의(INV-2 의존)가 바뀌면 정본과 함께
    // 이 쿼리도 손으로 고쳐야 한다(docs/event-multi-parent-review.md §7 리스크 3).
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM event
      WHERE parent_event_id IS NULL
        AND created_by = ${userId}
        AND deleted_at IS NULL
        AND start_date IS NOT NULL
        AND (start_date_precision = 'day' OR start_date_precision IS NULL)
        AND MONTH(start_date) = ${targetMonth}
        AND DAY(start_date) = ${targetDay}
      ORDER BY start_date DESC
      LIMIT ${take}
    `

    const ids = rows.map((row) => row.id)
    if (ids.length === 0) return []

    const events = await this.prisma.event.findMany({
      where: { id: { in: ids } },
      // 루트 행에도 본문 제외 — 유일 소비처(대시보드 EventCardItem)가 제목·시대·카테고리·
      // 설명·썸네일만 소비하므로 background/aftermath(@db.Text) 전문 적재 금지
      // (getAllEvents 루트와 동일 형상 — DTO 둘 다 optional이라 undefined로 빠져도 계약 유지).
      omit: LIST_OMITTED_BODY_FIELDS,
      include: {
        // F17: 본체 historicalCountryId 표시용(관련 역사국가 목록에 dedup 합류)
        historicalCountry: { select: { id: true, name: true } },
        // parentEvent는 싣지 않는다 — 위 raw SQL이 루트만 추리므로 항상 null(죽은 로드).
        childEvents: {
          // 소프트 삭제된 자식 제외 — getAllEvents·loadEventDetail과 동일 형상(API-1).
          where: { deletedAt: null },
          omit: LIST_OMITTED_BODY_FIELDS,
          include: {
            historicalCountry: { select: { id: true, name: true } },
            // 섹션은 제목만 — 유일 소비처(대시보드 EventCardItem)가 섹션을 안 쓰므로
            // MEDIUMTEXT content 전문 적재 금지(getAllEvents와 동일 형상, API-2).
            eventSections: {
              select: { id: true, title: true, order: true, sectionType: true },
              orderBy: { order: 'asc' },
            },
            eventImages: true,
          },
          orderBy: { startDate: 'asc' },
        },
        countryRelations: {
          include: { country: true, historicalCountry: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        eventSections: {
          select: { id: true, title: true, order: true, sectionType: true },
          orderBy: { order: 'asc' },
        },
        eventImages: { orderBy: { order: 'asc' } },
      },
    })

    // 원시 쿼리 정렬(start_date desc) 보존 — findMany의 in 순서는 비결정적
    const orderIndex = new Map(ids.map((id, index) => [id, index]))
    events.sort(
      (a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
    )

    return events.map((event) => this.toResponseDto(event as any))
  }

  /**
   * 상위 사건의 하위 사건 목록 조회
   *
   * @param parentEventId 상위 사건 ID
   * @returns 하위 사건 목록
   * @tag events
   */
  @Get('parent/:parentEventId')
  async getEventsByParentId(
    @Param('parentEventId') parentEventId: string,
    @Request() req?: any,
  ): Promise<EventResponseDto[]> {
    const userId = req.user?.id // AuthGuard가 이미 인증 체크함
    
    // 상위 사건의 권한 체크
    await assertEventOwnership(this.prisma, parentEventId, userId, {
      action: '조회',
      notFoundMessage: '상위 사건을 찾을 수 없습니다.',
    })
    
    const events = await this.eventService.getEventsByParentId(parentEventId)
    return events.map((event) => this.toResponseDto(event))
  }

  /**
   * 상세 응답 빌더 — GET·생성·수정이 *동일한 full-include + 군사정보*로 응답을
   * 만들도록 단일화한다. 생성/수정 직후에도 관계(인물·국가·섹션·이미지·카테고리)와
   * 군사 모듈이 모두 채워진 응답을 돌려줘, 프론트가 응답 시딩만으로 완전한 상세를
   * 렌더하게 한다(부분 응답 → refetch 도착 시 레이아웃 점프 방지).
   *
   * 권한 체크는 호출부 책임 — GET은 조회 권한, create/update는 이미 소유권을 확인했다.
   */
  private async loadEventDetail(
    id: string,
  ): Promise<{ event: any; response: EventResponseDto } | null> {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: {
        // F17: 본체 historicalCountryId 표시용(관련 역사국가 목록에 dedup 합류)
        historicalCountry: { select: { id: true, name: true } },
        series: { select: { id: true, title: true, shortTitle: true } },
        // 위치 복원: 편집 폼 PlaceSelect 뱃지에 표시할 이름 (UUID만으론 부족)
        city: { select: { id: true, name: true } },
        administrativeDivision: { select: { id: true, name: true } },
        // 조상 breadcrumb용 — parentEvent를 여러 단계 중첩 로드. 단일레벨(parentEvent:
        // true)만 로드하면 히어로 breadcrumb의 조부모 체인·'…' 말줄임이 죽은 코드가 된다
        // (부모.parentEvent가 늘 undefined). depth 4까지 로드해 CAP(3) 초과 시 '…' 표식이 뜬다.
        // 각 단계에 omit — breadcrumb은 제목·날짜만 쓰는데 include가 background/aftermath
        // (MEDIUMTEXT) 전문까지 실어 조상 수만큼 페이로드가 부풀었다(API-3).
        // ⚠️ select로 좁히지 말 것 — 소프트삭제 조상 은닉(toResponseDto 유령 게이트)이
        // include로 실려오는 deletedAt에 의존한다(위 parentEvent 매핑 주석 참고).
        parentEvent: {
          omit: LIST_OMITTED_BODY_FIELDS,
          include: {
            // 직속 상위의 국면 — 이 사건이 '몇 국면'인지 보이고 손으로 바꾸게(조부모 이상은 싣지 않는다)
            phases: { orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }] },
            parentEvent: {
              omit: LIST_OMITTED_BODY_FIELDS,
              include: {
                parentEvent: {
                  omit: LIST_OMITTED_BODY_FIELDS,
                  include: {
                    parentEvent: { omit: LIST_OMITTED_BODY_FIELDS },
                  },
                },
              },
            },
          },
        },
        // 추가 상위/하위(EventParentLink) — 평면 1단 요약만(id·title·deletedAt).
        // 주 상위 4단 중첩과 달리 조상 체인을 싣지 않는다 — k^4 조합 팽창 원천 차단.
        // 정렬 2키 = 칩 순서 결정성(연결 오래된 순, 승격 기본 제안 순서와 일치).
        extraParentLinks: {
          include: {
            parentEvent: { select: { id: true, title: true, deletedAt: true } },
          },
          orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
        },
        extraChildLinks: {
          include: {
            childEvent: {
              select: {
                id: true,
                title: true,
                deletedAt: true,
                // 전개 타임라인(D2)이 추가 하위도 시간축에 놓는다 — 날짜·정밀도까지
                startDate: true,
                startDatePrecision: true,
                startEra: true,
                startYear: true,
                startMonth: true,
                startDay: true,
                endDate: true,
                endDatePrecision: true,
                endEra: true,
                endYear: true,
                endMonth: true,
                endDay: true,
              },
            },
          },
          orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
        },
        // 계층 연결 사유(EventHierarchyReason) — 쌍 자연키라 두 방향을 각각 로드.
        //  · asChild: 이 사건이 자식인 쌍 → parentEventId별 사유(주 상위·추가 상위 표시)
        //  · asParent: 이 사건이 부모인 쌍 → childEventId별 사유(하위 카드·추가 하위 표시)
        // 상세(loadEventDetail)에서만 로드 — toResponseDto는 로드됐을 때만 매핑(conditional 계약).
        hierarchyReasonsAsChild: {
          select: { parentEventId: true, reason: true },
        },
        hierarchyReasonsAsParent: {
          select: { childEventId: true, reason: true },
        },
        // 국면(묶음 안의 구획) — 상세에서만
        phases: { orderBy: [{ order: 'asc' as const }, { createdAt: 'asc' as const }] },
        childEvents: {
          // 소프트 삭제된 자식 제외 — 유령 카드 방지 + 프론트가 이 목록으로
          // childEventIds 전체 재전송을 만들기 때문에(가드가 삭제 사건을 거부) 필수.
          where: { deletedAt: null },
          include: {
            historicalCountry: { select: { id: true, name: true } },
            // eventSections·eventImages는 카드가 쓰지 않는데 섹션 content(MEDIUMTEXT)까지
            // 매 상세 응답에 실려 페이로드가 부풀었다 — 제거(카드는 title·날짜·설명·분야(domain 스칼라)만 소비).
          },
          orderBy: { startDate: 'asc' }, // 하위 사건 시간순 정렬
        },
        countryRelations: {
          include: {
            country: true,
            historicalCountry: true,
            side: {
              select: {
                id: true,
                name: true,
                color: true,
                outcome: true,
                outcomeNote: true,
              },
            },
          },
          // 표시 순서는 sortOrder가 정본. createdAt은 동률 tiebreak(구 데이터 안전망).
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        // 이 사건을 서사로 가진 선거 — 결과(정당 의석·후보 득표)는 GET /elections/:id가 정본.
        electionsWithNarrative: {
          select: {
            id: true,
            name: true,
            pollDate: true,
            electionType: true,
            totalSeats: true,
            voterTurnoutPercent: true,
            countryId: true,
            historicalCountryId: true,
          },
          orderBy: { pollDate: 'asc' },
        },
        // 이 사건으로 출범·전환된 헌정 체제 (PoliticalSystem.foundingEventId 역참조)
        politicalSystemsFounded: {
          select: {
            id: true,
            name: true,
            governmentForm: true,
            legislatureType: true,
            startEra: true,
            startYear: true,
            endEra: true,
            endYear: true,
            isCurrent: true,
            countryId: true,
            historicalCountryId: true,
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
            constitutionLaw: { select: { id: true, name: true } },
          },
          orderBy: [{ startYear: 'asc' }, { createdAt: 'asc' }],
        },
        warDeclarationsAsNarrative: {
          include: {
            declaringCountry: { select: { id: true, name: true, flagEmoji: true } },
            declaringHistoricalCountry: { select: { id: true, name: true } },
            targetCountry: { select: { id: true, name: true, flagEmoji: true } },
            targetHistoricalCountry: { select: { id: true, name: true } },
            cabinet: { select: { id: true, name: true } },
            decidedByPerson: {
              select: { id: true, name: true, surname: true, middleName: true },
            },
            decidedByTenure: {
              select: {
                id: true,
                title: true,
                positionDefinition: { select: { title: true } },
              },
            },
            approvedChamber: { select: { id: true, name: true } },
            warEvent: { select: { id: true, title: true, deletedAt: true } },
            ultimatumEvent: { select: { id: true, title: true, deletedAt: true } },
            peaceTreaty: { select: { id: true, name: true } },
          },
          orderBy: [{ declaredYear: 'asc' }, { createdAt: 'asc' }],
        },
        warDeclarationsAsUltimatum: {
          include: {
            declaringCountry: { select: { id: true, name: true, flagEmoji: true } },
            declaringHistoricalCountry: { select: { id: true, name: true } },
            targetCountry: { select: { id: true, name: true, flagEmoji: true } },
            targetHistoricalCountry: { select: { id: true, name: true } },
            warEvent: { select: { id: true, title: true, deletedAt: true } },
            narrativeEvent: { select: { id: true, title: true, deletedAt: true } },
          },
          orderBy: [{ declaredYear: 'asc' }, { createdAt: 'asc' }],
        },
        warDeclarationsInWar: {
          include: {
            declaringCountry: { select: { id: true, name: true, flagEmoji: true } },
            declaringHistoricalCountry: { select: { id: true, name: true } },
            targetCountry: { select: { id: true, name: true, flagEmoji: true } },
            targetHistoricalCountry: { select: { id: true, name: true } },
            decidedByPerson: {
              select: { id: true, name: true, surname: true, middleName: true },
            },
            decidedByTenure: {
              select: {
                id: true,
                title: true,
                positionDefinition: { select: { title: true } },
              },
            },
            approvedChamber: { select: { id: true, name: true } },
            ultimatumEvent: { select: { id: true, title: true, deletedAt: true } },
            narrativeEvent: { select: { id: true, title: true, deletedAt: true } },
            peaceTreaty: { select: { id: true, name: true } },
          },
          orderBy: [
            { declaredYear: 'asc' },
            { declaredMonth: 'asc' },
            { declaredDay: 'asc' },
            { createdAt: 'asc' },
          ],
        },
        // 관련 조직·기업 — 기업이면 최신 주가 1점(시총)까지. 지금까지 시드만 쓰고 어디에도 안 보였다.
        organizationRelations: {
          select: EVENT_ORGANIZATION_SELECT,
          orderBy: { createdAt: 'asc' },
        },
        // 관련 정당 — 정본 PoliticalParty 직접 연결
        politicalPartyRelations: {
          select: EVENT_POLITICAL_PARTY_SELECT,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        },
        // 이 사건으로 시작된 재임·재위(취임·즉위) — 전임자는 프론트가 reign-adjacency로 잇는다.
        // 재위·재임이 한 테이블 — 한 번에 읽고 응답에서 군주직 여부로 가른다(같은 관계 이중 include 불가)
        tenureAccessions: { select: ACCESSION_UNIFIED_SELECT },
        // 이 사건에 걸린 조약 — 본문·서명자는 Treaty가 정본이라 여기선 요약만 싣는다.
        treatyLinks: {
          include: {
            treaty: {
              select: {
                id: true,
                name: true,
                alias: true,
                type: true,
                signDate: true,
                effectiveDate: true,
                expiryDate: true,
                violationDate: true,
                violationReason: true,
                location: true,
                summary: true,
                _count: { select: { signatories: true, terms: true } },
                // 사건 지면의 「조약 문서」 카드용 미리보기 — 전문은 /treaties/:id가 정본.
                signatories: {
                  take: TREATY_SIGNATORY_PREVIEW,
                  orderBy: { createdAt: 'asc' },
                  select: {
                    participationType: true,
                    role: true,
                    tenureId: true,
                    country: { select: { id: true, name: true } },
                    historicalCountry: { select: { id: true, name: true } },
                    positionDefinition: { select: { title: true } },
                    tenure: {
                      select: {
                        id: true,
                        title: true,
                        rankTitle: true,
                        positionDefinition: { select: { title: true } },
                        administrationDepartment: {
                          select: { name: true, abbreviation: true },
                        },
                        militaryUnit: {
                          select: { name: true, abbreviation: true },
                        },
                      },
                    },
                    person: {
                      select: {
                        id: true,
                        name: true,
                        surname: true,
                        middleName: true,
                        nameDisplayOrder: true,
                        country: { select: { defaultNameDisplayOrder: true } },
                      },
                    },
                  },
                },
                terms: {
                  take: TREATY_TERM_PREVIEW,
                  orderBy: { order: 'asc' },
                  select: { id: true, order: true, title: true, content: true, isSecret: true },
                },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        eventSections: {
          orderBy: { order: 'asc' },
        },
        eventImages: {
          orderBy: { order: 'asc' },
        },
        // 참여 인물(PersonEvent) — 인물 시점의 role/note(장문) 포함.
        // sortOrder가 표시 순서('위로·아래로'), 참여 자격 국가 이름도 함께.
        persons: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            country: { select: { id: true, name: true, flagEmoji: true } },
            historicalCountry: { select: { id: true, name: true } },
            person: {
              select: {
                id: true,
                name: true,
                surname: true,
                middleName: true,
                profileImageUrl: true,
                // 이름 표시 순서: 개인 오버라이드 → 국가 기본 → 동양식(성→이름)
                nameDisplayOrder: true,
                country: { select: { defaultNameDisplayOrder: true } },
              },
            },
          },
        },
        cabinetEvents: {
          include: {
            cabinet: {
              include: {
                headTenure: {
                  include: {
                    person: true,
                    country: true,
                    historicalCountry: true,
                    positionDefinition: true,
                  },
                },
              },
            },
          },
        },
      },
    })
    if (!event) return null

    // 작전 정보(군사) 조회
    const militaryEvent = await this.militaryEventService.getMilitaryData(id)

    const response = this.toResponseDto(event as any)
    // 진영(D1) — 소속 참여자까지. 측정값(D3)은 GET /events/:id/observations로 따로 받는다
    response.sides = await this.eventSideService.list(id)
    if (event.seriesId) {
      response.seriesContext =
        await this.eventSeriesService.buildSeriesContextForEvent(
          event.seriesId,
          id,
          event.createdById,
        )
    }
    if (militaryEvent) {
      // @ts-ignore
      response.militaryEvent = militaryEvent
    }

    // 참여 인물별 '사건 당시 직위' — 재임·재위 기록에서 파생(저장하지 않는다)
    if (response.relatedPersons && response.relatedPersons.length > 0) {
      const offices = await resolveOfficesAtEvent(
        this.prisma,
        event,
        response.relatedPersons.map((person) => person.personId),
      )
      for (const person of response.relatedPersons) {
        person.officesAtEvent = offices.get(person.personId) ?? []
      }
    }

    // 앞뒤 안 맞는 연결 — 생몰년 밖 참여 인물, 존속 기간 밖 역사 참여국(표시만, 막지 않음).
    // 사건 시작 한 해가 아니라 사건 기간 전체와 견준다(겹치면 맞다).
    const eventYears = {
      start: partsOf(event.startEra, event.startYear, event.startMonth, event.startDay, event.startDate).year,
      end: partsOf(event.endEra, event.endYear, event.endMonth, event.endDay, event.endDate).year,
    }
    if (response.relatedPersons && response.relatedPersons.length > 0) {
      const directChildMap = new Map<string, any>()
      for (const childEvent of event.childEvents ?? []) {
        if (childEvent?.id) directChildMap.set(childEvent.id, childEvent)
      }
      for (const extraLink of event.extraChildLinks ?? []) {
        const extraChild = extraLink?.childEvent
        if (extraChild?.id && !extraChild.deletedAt && !directChildMap.has(extraChild.id)) {
          directChildMap.set(extraChild.id, extraChild)
        }
      }
      const relevantEventIds = [id, ...directChildMap.keys()]

      const lifespans = await this.prisma.person.findMany({
        where: { id: { in: response.relatedPersons.map((person) => person.personId) } },
        select: {
          id: true,
          birthEra: true,
          birthDate: true,
          deathEra: true,
          deathDate: true,
          deathDatePrecision: true,
          deathType: true,
          deathCause: true,
          deathAgents: {
            where: { eventId: { in: relevantEventIds } },
            select: { eventId: true },
          },
        },
      })
      const lifespanById = new Map(lifespans.map((row) => [row.id, row]))
      const unresolvedChildCandidates: string[] = []

      for (const person of response.relatedPersons) {
        const row = lifespanById.get(person.personId)
        person.lifespanWarning =
          row && eventYears.start != null
            ? describeLifespanMismatch(
                eventYears,
                signedYearOfDate(row.birthEra, row.birthDate),
                signedYearOfDate(row.deathEra, row.deathDate),
              )
            : null
        if (!row) {
          person.deathAtEvent = null
          continue
        }
        const directAgentMatch = row.deathAgents.some((agent) => agent.eventId === id)
        const childAgentRow = row.deathAgents.find(
          (agent) => agent.eventId != null && agent.eventId !== id && directChildMap.has(agent.eventId),
        )
        const matched = describeDeathAtEvent(event, row, person.role, {
          linkedViaDeathAgent: directAgentMatch || Boolean(childAgentRow),
        })
        if (matched && childAgentRow?.eventId && !directAgentMatch) {
          const subTitle = directChildMap.get(childAgentRow.eventId)?.title
          person.deathAtEvent = {
            ...matched,
            cause: matched.cause
              ? subTitle && !matched.cause.includes(subTitle)
                ? `${subTitle} — ${matched.cause}`
                : matched.cause
              : (subTitle ?? null),
          }
        } else {
          person.deathAtEvent = matched
        }

        if (!person.deathAtEvent && directChildMap.size > 0 && row.deathDate) {
          unresolvedChildCandidates.push(person.personId)
        }
      }

      // 다년 묶음 사건(예: 임진왜란·제2차 세계 대전)에서 하위 전투·사건 참여 기록으로 전사·피살이 확인되면 상위 참여 목록에도 반영한다.
      if (unresolvedChildCandidates.length > 0 && directChildMap.size > 0) {
        const childLinks = await this.prisma.personEvent.findMany({
          where: {
            personId: { in: unresolvedChildCandidates },
            eventId: { in: [...directChildMap.keys()] },
          },
          select: { personId: true, eventId: true, role: true },
        })
        for (const childLink of childLinks) {
          const targetPerson = response.relatedPersons.find(
            (person) => person.personId === childLink.personId,
          )
          if (!targetPerson || targetPerson.deathAtEvent) continue
          const childEvent = directChildMap.get(childLink.eventId)
          const row = lifespanById.get(childLink.personId)
          if (!childEvent || !row) continue
          const childDeath = describeDeathAtEvent(childEvent, row, childLink.role)
          if (childDeath?.violent) {
            const subTitle = childEvent.title as string | undefined
            targetPerson.deathAtEvent = {
              ...childDeath,
              cause: childDeath.cause
                ? subTitle && !childDeath.cause.includes(subTitle)
                  ? `${subTitle} — ${childDeath.cause}`
                  : childDeath.cause
                : (subTitle ?? null),
            }
          }
        }
      }
    }

    if (eventYears.start != null) {
      if (response.relatedHistoricalCountries) {
        const relationByHistoricalId = new Map(
          (event.countryRelations ?? [])
            .filter((relation: any) => relation.historicalCountryId && relation.historicalCountry)
            .map((relation: any) => [relation.historicalCountryId, relation]),
        )
        for (const country of response.relatedHistoricalCountries) {
          const relation: any = relationByHistoricalId.get(country.id)
          const period = relation?.historicalCountry
          if (!period) continue
          const toSigned = (era: string | null, year: number | null) =>
            year == null ? null : era === 'BC' ? -year : year
          country.existenceWarning = describeExistenceMismatch(
            eventYears,
            relation.role,
            toSigned(period.startEra, period.startYear),
            toSigned(period.endEra, period.endYear),
          )
        }
      }
    }

    return { event, response }
  }

  /**
   * 사건 상세 조회
   *
   * @param id 사건 ID
   * @returns 사건 정보
   * @tag events
   */
  /**
   * 방문(놀러가기): 타 계정이 등록한 사건 목록(카드, 읽기전용).
   * 보수 노출 — 카드 레벨만(제목·날짜·카테고리). 본문·하위사건·이미지·행위자 미개방.
   * 최상위(parentEventId=null)·미삭제만. 편집/삭제 액션은 프론트 viewerIsOwner로 숨김.
   * 주의: `:id` 라우트보다 위에 위치해야 함 (NestJS 라우트 매칭 순서).
   */
  @Get('by-account/:accountId')
  async getEventsByAccount(
    @Param('accountId') accountId: string,
    @Query('limit') limit?: string,
  ): Promise<VisitedEventCardDto[]> {
    const parsedLimit = parseInt(limit ?? '', 10)
    const take = Number.isNaN(parsedLimit) ? 60 : Math.min(Math.max(parsedLimit, 1), 100)
    const rows = await this.prisma.event.findMany({
      // 루트 판정 — domain/event-hierarchy.ts 단일출처(INV-2 의존, 다중 상위 무영향)
      where: { createdById: accountId, ...ROOT_EVENT_WHERE, deletedAt: null },
      take,
      orderBy: { startDate: 'desc' },
      select: {
        id: true,
        title: true,
        startDate: true,
        startEra: true,
        startYear: true,
        domain: true,
      },
    })
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      startEra: row.startEra ?? null,
      startYear: row.startYear ?? null,
      startDate: row.startDate ? row.startDate.toISOString() : null,
      domain: row.domain,
    }))
  }

  /**
   * 참여국 당시 국가원수·정부수반·군주 후보 조회 — 정상회의(SUMMIT)·조약·외교 사건 등록/상세에서
   * 참여국과 시작일 기준으로 당시 재임·재위 중인 수반들을 원클릭으로 불러온다.
   *
   * ⚠️ 라우트는 반드시 @Get(':id')보다 먼저 선언 — 아니면 'contemporary-leaders'가 :id로 매칭된다.
   * @tag events
   */
  @Get('contemporary-leaders')
  async getContemporaryLeaders(
    @Query('date') date?: string,
    @Query('datePrecision') datePrecision?: string,
    @Query('endDate') endDate?: string,
    @Query('endDatePrecision') endDatePrecision?: string,
    @Query('countryIds') countryIds?: string,
    @Query('historicalCountryIds') historicalCountryIds?: string,
    @Request() req?: any,
  ): Promise<ContemporaryLeaderCandidateDto[]> {
    const userId = req.user?.id || req.user?.sub
    if (!userId || !date?.trim()) return []

    const parsed = parseEventDate(date.trim(), datePrecision as any)
    if (!parsed || parsed.year == null) return []

    const signedYear = parsed.era === 'BC' ? -parsed.year : parsed.year
    const prec = datePrecision ?? 'day'
    const startRange = keyRange(
      signedYear,
      prec === 'year' ? null : (parsed.month ?? null),
      prec === 'year' || prec === 'month' ? null : (parsed.day ?? null),
    )
    if (!startRange) return []

    const parsedEnd = endDate?.trim()
      ? parseEventDate(endDate.trim(), endDatePrecision as any)
      : null
    const signedEndYear =
      parsedEnd && parsedEnd.year != null
        ? parsedEnd.era === 'BC'
          ? -parsedEnd.year
          : parsedEnd.year
        : null
    const endPrec = endDatePrecision ?? 'day'
    const endRange =
      signedEndYear != null
        ? keyRange(
            signedEndYear,
            endPrec === 'year' ? null : (parsedEnd?.month ?? null),
            endPrec === 'year' || endPrec === 'month' ? null : (parsedEnd?.day ?? null),
          )
        : null
    const eventSpanStart = startRange[0]
    const eventSpanEnd =
      endRange && endRange[1] >= startRange[0] ? endRange[1] : startRange[1]
    const spanEndYear =
      signedEndYear != null && signedEndYear >= signedYear ? signedEndYear : signedYear

    const splitIds = (raw?: string): string[] =>
      raw
        ? raw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : []

    const modernIds = [...new Set(splitIds(countryIds))]
    const histIds = [...new Set(splitIds(historicalCountryIds))]
    if (modernIds.length === 0 && histIds.length === 0) return []

    // 현대 국가로 들어온 경우(예: 1985 G7 서독) 해당 연도에 존속한 브리지 역사국가도 함께 탐색한다
    const bridgedHistoricalSet = new Set<string>(histIds)
    if (modernIds.length > 0) {
      const bridges = await this.prisma.historicalCountryModernCountry.findMany({
        where: { modernCountryId: { in: modernIds } },
        select: {
          historicalCountry: {
            select: {
              id: true,
              startEra: true,
              startYear: true,
              endEra: true,
              endYear: true,
            },
          },
        },
      })
      for (const b of bridges) {
        const hc = b.historicalCountry
        if (!hc) continue
        const hcStart =
          hc.startYear != null
            ? hc.startEra === 'BC'
              ? -hc.startYear
              : hc.startYear
            : null
        const hcEnd =
          hc.endYear != null
            ? hc.endEra === 'BC'
              ? -hc.endYear
              : hc.endYear
            : null
        const afterStart = hcStart == null || spanEndYear >= hcStart
        const beforeEnd = hcEnd == null || signedYear <= hcEnd
        if (afterStart && beforeEnd) {
          bridgedHistoricalSet.add(hc.id)
        }
      }
    }

    const countryOr: Array<Record<string, unknown>> = []
    if (modernIds.length > 0) {
      countryOr.push({ countryId: { in: modernIds } })
    }
    if (bridgedHistoricalSet.size > 0) {
      countryOr.push({
        historicalCountryId: { in: [...bridgedHistoricalSet] },
      })
    }

    const tenures = await this.prisma.governmentPositionTenure.findMany({
      where: {
        person: { accountId: userId },
        positionType: {
          in: ['HEAD_OF_STATE', 'HEAD_OF_GOVERNMENT', 'REGENT'],
        },
        OR: countryOr,
      },
      select: {
        id: true,
        personId: true,
        positionType: true,
        ordinal: true,
        title: true,
        regnalName: true,
        countryId: true,
        historicalCountryId: true,
        startEra: true,
        startYear: true,
        startMonth: true,
        startDay: true,
        startDate: true,
        endEra: true,
        endYear: true,
        endMonth: true,
        endDay: true,
        endDate: true,
        positionDefinition: {
          select: { title: true, isMonarchical: true, rank: true },
        },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            defaultNameDisplayOrder: true,
          },
        },
        historicalCountry: { select: { id: true, name: true } },
        person: {
          select: {
            id: true,
            name: true,
            surname: true,
            middleName: true,
            profileImageUrl: true,
            nameDisplayOrder: true,
            country: { select: { defaultNameDisplayOrder: true } },
          },
        },
      },
      orderBy: [{ priority: 'asc' }, { startKey: 'asc' }],
    })

    const overlaps = (
      start: ReturnType<typeof partsOf>,
      end: ReturnType<typeof partsOf>,
    ): boolean => {
      const sRange = keyRange(start.year, start.month, start.day)
      if (!sRange) return false
      const eRange = keyRange(end.year, end.month, end.day)
      const endKey = eRange ? eRange[1] : Number.MAX_SAFE_INTEGER
      return sRange[0] <= eventSpanEnd && endKey >= eventSpanStart
    }

    const modernOrder = new Map(modernIds.map((id, idx) => [id, idx]))
    const histOrder = new Map(histIds.map((id, idx) => [id, idx]))

    const byPerson = new Map<string, ContemporaryLeaderCandidateDto>()
    for (const row of tenures) {
      const start = partsOf(
        row.startEra,
        row.startYear,
        row.startMonth,
        row.startDay,
        row.startDate,
      )
      const end = partsOf(
        row.endEra,
        row.endYear,
        row.endMonth,
        row.endDay,
        row.endDate,
      )
      if (!overlaps(start, end)) continue

      const isMonarchical = row.positionDefinition?.isMonarchical === true
      const rawOffice =
        row.title?.trim() ||
        row.positionDefinition?.title?.trim() ||
        (isMonarchical ? '군주' : '수반')
      const regnalSuffix = row.regnalName?.trim()
        ? ` (${row.regnalName.trim()})`
        : ''
      const ordinalPrefix =
        !isMonarchical && row.ordinal != null && row.ordinal > 0
          ? `제${row.ordinal}대 `
          : ''
      const countryName =
        row.historicalCountry?.name ?? row.country?.name ?? ''
      const fullTitle = `${ordinalPrefix}${rawOffice}${regnalSuffix}`.trim()
      const suggestedRole = countryName
        ? `${countryName} ${rawOffice}`
        : rawOffice

      const existing = byPerson.get(row.personId)
      if (existing) {
        if (!existing.title.includes(rawOffice)) {
          existing.title = `${existing.title} · ${fullTitle}`
          existing.suggestedRole = `${existing.suggestedRole} · ${rawOffice}`
        }
        continue
      }

      byPerson.set(row.personId, {
        personId: row.personId,
        personName: displayPersonName(row.person),
        surname: row.person.surname ?? null,
        givenName: row.person.name ?? null,
        profileImageUrl: row.person.profileImageUrl ?? null,
        positionType: row.positionType,
        isMonarchical,
        ordinal: row.ordinal ?? null,
        title: fullTitle,
        suggestedRole,
        countryId:
          row.countryId && modernIds.includes(row.countryId)
            ? row.countryId
            : (row.countryId ?? null),
        historicalCountryId:
          row.historicalCountryId && histIds.includes(row.historicalCountryId)
            ? row.historicalCountryId
            : row.countryId && modernIds.includes(row.countryId)
              ? null
              : (row.historicalCountryId ?? null),
        countryName,
        flagEmoji: row.country?.flagEmoji ?? null,
        tenureStartYear: start.year,
        tenureEndYear: end.year,
      })
    }

    return [...byPerson.values()].sort((a, b) => {
      const orderA =
        (a.countryId != null ? modernOrder.get(a.countryId) : undefined) ??
        (a.historicalCountryId != null
          ? histOrder.get(a.historicalCountryId)
          : undefined) ??
        999
      const orderB =
        (b.countryId != null ? modernOrder.get(b.countryId) : undefined) ??
        (b.historicalCountryId != null
          ? histOrder.get(b.historicalCountryId)
          : undefined) ??
        999
      if (orderA !== orderB) return orderA - orderB
      // 같은 국가 내에서는 정상회의 참석 관례상 정부수반/국가원수 정렬 유지
      if (a.positionType !== b.positionType) {
        return a.positionType === 'HEAD_OF_STATE' ? -1 : 1
      }
      return a.personName.localeCompare(b.personName, 'ko')
    })
  }

  private async syncSeriesPrincipalOrganization(
    eventId: string,
    seriesId: string | null | undefined,
  ): Promise<void> {
    if (!seriesId) return
    const series = await this.prisma.eventSeries.findUnique({
      where: { id: seriesId },
      select: { organizationId: true },
    })
    if (!series?.organizationId) return
    const existing = await this.prisma.eventOrganizationRelation.findFirst({
      where: { eventId, organizationId: series.organizationId },
      select: { id: true },
    })
    if (existing) return
    await this.prisma.eventOrganizationRelation.create({
      data: {
        eventId,
        organizationId: series.organizationId,
        role: 'PRINCIPAL',
      },
    })
  }

  @Get(':id')
  async getEventById(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<EventResponseDto> {
    const userId = req.user?.id // AuthGuard가 이미 인증 체크함

    const loaded = await this.loadEventDetail(id)
    // 권한 체크: 본인 사건만 조회 가능 — 상세 행을 이미 읽었으니 다시 읽지 않는다
    ensureEventOwnership(loaded?.event, userId, { action: '조회' })
    if (!loaded) throw new NotFoundException('사건을 찾을 수 없습니다.')

    return loaded.response
  }

  /**
   * 사건 생성
   *
   * @param dto 사건 생성 정보
   * @returns 생성된 사건
   * @tag events
   */
  @Post()
  async createEvent(
    @Body() dto: CreateEventDto,
    @Request() req?: any,
  ): Promise<EventResponseDto> {
    const userId = req.user?.id! // AuthGuard가 이미 인증 체크함
    
    console.log(`👤 사건 등록 사용자: ${userId}`)
    
    const startParts = parseEventDate(dto.startDate, dto.startDatePrecision)
    const endParts = parseEventDate(dto.endDate, dto.endDatePrecision)
    const event = await this.eventService.createEvent(
      {
        title: dto.title,
        description: dto.description,
        startDate: startParts ? startParts.date : undefined,
        startDatePrecision: dto.startDatePrecision ?? undefined,
        startEra: startParts?.era,
        startYear: startParts?.year,
        startMonth: startParts?.month,
        startDay: startParts?.day,
        endDate: endParts ? endParts.date : undefined,
        endDatePrecision: dto.endDatePrecision ?? undefined,
        endEra: endParts?.era,
        endYear: endParts?.year,
        endMonth: endParts?.month,
        endDay: endParts?.day,
        subtitle: emptyToNull(dto.subtitle),
        originalTitle: emptyToNull(dto.originalTitle),
        startCalendar: dto.startCalendar,
        startDateOriginal: emptyToNull(dto.startDateOriginal),
        endCalendar: dto.endCalendar,
        endDateOriginal: emptyToNull(dto.endDateOriginal),
        location: dto.location,
        locationNote: emptyToNull(dto.locationNote),
        ...coordinatePair(dto),
        domain: dto.domain,
        background: dto.background,
        aftermath: dto.aftermath,
        seriesId: dto.seriesId === '' ? null : dto.seriesId,
        seriesEdition: dto.seriesEdition,
        seriesEditionLabel: emptyToNull(dto.seriesEditionLabel),
        parentEventId: dto.parentEventId,
        kind: dto.kind,
        type: dto.type,
        cityId: dto.cityId,
        administrativeDivisionId: dto.administrativeDivisionId,
        historicalCountryId: dto.historicalCountryId,
        warCost: dto.warCost,
        keywords: dto.keywords,
        childEvents: dto.childEvents, // 🆕 하위 사건 정보 전달
        createdById: userId, // 🆕 등록자 ID
      },
      {
        relatedPersons: dto.relatedPersons,
        parentLinkReasons: dto.parentLinkReasons, // 생성 동시 연결 사유(이 사건=자식)
        relatedCountries: dto.relatedCountries,
        eventSections: dto.eventSections,
        eventImages: dto.eventImages,
        childEventIds: dto.childEventIds, // 기존 사건을 하위로 연결
        extraParentEventIds: dto.extraParentEventIds, // 추가 상위(EventParentLink)
      },
    )

    // 작전 정보 저장 — 진영·사상자는 EventSide·Observation이 정본(D1·D3)
    if (dto.militaryEvent) {
      await this.militaryEventService.saveMilitaryData(event.id, dto.militaryEvent)
    }

    // 소속 시리즈에 주관 조직(organizationId)이 있으면 사건 ↔ 조직(PRINCIPAL) 관계를 자동 동기화
    await this.syncSeriesPrincipalOrganization(
      event.id,
      dto.seriesId === '' ? null : dto.seriesId,
    )

    // 선전포고(WAR_DECLARATION) 사건이면 INITIATOR·TARGET 참여국으로부터 국가 정본 WarDeclaration 자동 생성
    await this.syncCanonicalWarDeclarationFromEvent(event.id, userId)

    // 모든 관계 + 군사정보가 채워진 *조회와 동일한* 응답으로 반환 — 프론트가 시딩만으로
    // 완전한 상세를 렌더하도록(부분 응답 → refetch 점프 방지). 폴백: 재조회 실패 시 bare.
    const loaded = await this.loadEventDetail(event.id)
    return loaded ? loaded.response : this.toResponseDto(event)
  }

  /**
   * 사건 수정
   *
   * @param id 사건 ID
   * @param dto 사건 수정 정보
   * @returns 수정된 사건
   * @tag events
   */
  @Put(':id')
  async updateEvent(
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
    @Request() req?: any,
  ): Promise<EventResponseDto> {
    const userId = req.user?.id! // AuthGuard가 이미 인증 체크함
    
    console.log(`👤 사건 수정 사용자: ${userId}`)

    // 권한 체크: 본인이 등록한 사건만 수정 가능.
    // 소프트삭제된 사건 쓰기 차단(HIER-W3) — 서비스 findById가 deletedAt을 안 거르므로
    // 여기서 막지 않으면 유령 사건에 PUT { childEventIds }로 살아있는 자식이 유령 부모
    // 아래로 attach되어 전 뷰에서 소실된다. 복구(restore) 후 수정해야 한다.
    await assertEventOwnership(this.prisma, id, userId, {
      action: '수정',
      deleted: 'conflict',
    })

    const startPartsU = parseEventDate(dto.startDate, dto.startDatePrecision)
    const endPartsU = parseEventDate(dto.endDate, dto.endDatePrecision)
    const phasePatch = await this.resolvePhasePatch(id, dto)
    const event = await this.eventService.updateEvent(
      id,
      {
        title: dto.title,
        description: dto.description,
        startDate: startPartsU ? startPartsU.date : undefined,
        startDatePrecision: dto.startDatePrecision ?? undefined,
        startEra: startPartsU?.era,
        startYear: startPartsU?.year,
        startMonth: startPartsU?.month,
        startDay: startPartsU?.day,
        endDate: endPartsU ? endPartsU.date : undefined,
        endDatePrecision: dto.endDatePrecision ?? undefined,
        endEra: endPartsU?.era,
        endYear: endPartsU?.year,
        endMonth: endPartsU?.month,
        endDay: endPartsU?.day,
        subtitle: emptyToNull(dto.subtitle),
        originalTitle: emptyToNull(dto.originalTitle),
        startCalendar: dto.startCalendar,
        startDateOriginal: emptyToNull(dto.startDateOriginal),
        endCalendar: dto.endCalendar,
        endDateOriginal: emptyToNull(dto.endDateOriginal),
        location: dto.location,
        locationNote: emptyToNull(dto.locationNote),
        ...coordinatePair(dto),
        phaseId: phasePatch,
        seriesId: dto.seriesId === '' ? null : dto.seriesId,
        seriesEdition:
          dto.seriesId === null || dto.seriesId === ''
            ? null
            : dto.seriesEdition,
        seriesEditionLabel:
          dto.seriesId === null || dto.seriesId === ''
            ? null
            : emptyToNull(dto.seriesEditionLabel),
        domain: dto.domain,
        background: dto.background,
        aftermath: dto.aftermath,
        parentEventId: dto.parentEventId,
        kind: dto.kind,
        type: dto.type,
        cityId: dto.cityId,
        administrativeDivisionId: dto.administrativeDivisionId,
        historicalCountryId: dto.historicalCountryId,
        warCost: dto.warCost,
        keywords: dto.keywords,
      },
      {
        relatedCountries: dto.relatedCountries,
        eventSections: dto.eventSections,
        eventImages: dto.eventImages,
        childEventIds: dto.childEventIds, // 기존 사건을 하위로 연결
        relatedPersons: dto.relatedPersons,
        // 행 단위 머지 — 한 줄만 고칠 때(다른 곳에서 고친 다른 줄을 옛값으로 덮지 않게)
        relatedPersonsPatch: dto.relatedPersonsPatch,
        relatedCountriesPatch: dto.relatedCountriesPatch,
        extraParentEventIds: dto.extraParentEventIds, // 전체목록 — undefined=변경 없음
        parentLinkReasons: dto.parentLinkReasons, // 연결 사유(이 사건=자식) 부분 업서트
        childLinkReasons: dto.childLinkReasons, // 연결 사유(이 사건=부모) 부분 업서트
      },
    )

    // 정규화된 군사 정보 저장
    if (dto.militaryEvent) {
      await this.militaryEventService.saveMilitaryData(id, dto.militaryEvent)
    }

    if (dto.seriesId && dto.seriesId !== '') {
      await this.syncSeriesPrincipalOrganization(id, dto.seriesId)
    }

    // 선전포고(WAR_DECLARATION) 사건이면 국가 정본 WarDeclaration 자동 보강·동기화
    await this.syncCanonicalWarDeclarationFromEvent(id, userId)

    // create와 동일 — 관계·군사정보 포함 full 응답으로 반환(시딩 시 점프 방지).
    const loaded = await this.loadEventDetail(id)
    return loaded ? loaded.response : this.toResponseDto(event)
  }

  /**
   * 사건 삭제 — 휴지통으로(소프트 삭제, 30일 보관 뒤 자동 영구 삭제)
   *
   * @param id 사건 ID
   * @param withChildren "true"면 하위 사건 전부도 함께 휴지통으로(상위 연결 보존 — 복구하면 함께 돌아온다).
   *   아니면 살아있는 하위는 추가 상위로 옮기거나 최상위로 올린다(이 사건을 복구해도 돌아오지 않는다).
   * @tag events
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEvent(
    @Param('id') id: string,
    @Query('withChildren') withChildren?: string,
    @Request() req?: any,
  ): Promise<void> {
    const userId = req.user?.id! // AuthGuard가 이미 인증 체크함
    
    console.log(`👤 사건 삭제 사용자: ${userId}`)
    
    // 권한 체크: 본인이 등록한 사건만 삭제 가능
    await assertEventOwnership(this.prisma, id, userId, { action: '삭제' })
    
    await this.eventService.deleteEvent(id, userId, { withChildren: withChildren === 'true' })
  }

  /**
   * 삭제된 사건 목록 조회
   */
  @Get('deleted/list')
  async getDeletedEvents(@Request() req?: any): Promise<EventResponseDto[]> {
    const userId = req.user?.id!
    const events = await this.eventService.getDeletedEvents(userId)
    return events.map((event) => this.toResponseDto(event))
  }

  /**
   * 단일 사건 → 묶음 사건('하위 사건으로 나누기')
   *
   * 전개 단락 전부의 행선지(하위 사건·배경·여파·버리기)를 받아 한 트랜잭션에 나누고 묶음으로
   * 바꾼다. 전개 단락이 없으면 빈 배열로 바로 묶음이 된다. 규칙은 domain/event-kind.ts.
   *
   * @tag events
   */
  @Post(':id/split')
  @HttpCode(HttpStatus.OK)
  async splitIntoChildren(
    @Param('id') id: string,
    @Body() dto: SplitEventDto,
    @Request() req?: any,
  ): Promise<SplitEventResponseDto> {
    const userId = req.user?.id!
    await assertEventOwnership(this.prisma, id, userId, {
      action: '수정',
      deleted: 'conflict',
    })
    return this.eventService.splitIntoChildren(
      id,
      dto.sections.map((section) => ({
        sectionId: section.sectionId,
        to: section.to,
        title: section.title,
        start: parseEventDate(section.startDate),
        startDatePrecision: section.startDatePrecision,
        end: parseEventDate(section.endDate),
        endDatePrecision: section.endDatePrecision,
      })),
    )
  }

  /**
   * 사건 복구
   */
  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  async restoreEvent(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<EventResponseDto> {
    const userId = req.user?.id!
    const event = await this.eventService.restoreEvent(id, userId)
    // 같이 지운 하위를 함께 되살린 수 — 화면이 '하위 N건도 함께 복구'라고 알린다(toResponseDto는 이 값을 모른다)
    return { ...this.toResponseDto(event), restoredChildCount: event.restoredChildCount ?? 0 }
  }

  /**
   * 사건 완전 삭제
   */
  @Delete(':id/permanent')
  @HttpCode(HttpStatus.NO_CONTENT)
  async permanentlyDeleteEvent(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<void> {
    const userId = req.user?.id!
    await this.eventService.permanentlyDeleteEvent(id, userId)
  }

  // ========================================================================
  // Cabinet ↔ Event N:M 연결 (CabinetEvent)
  // ========================================================================

  /**
   * 사건에 연결된 행정부 목록
   */
  @Get(':id/cabinets')
  async getEventCabinets(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<any[]> {
    const userId = req.user?.id
    await assertEventOwnership(this.prisma, id, userId, { action: '조회' })

    const rows = await this.prisma.cabinetEvent.findMany({
      where: { eventId: id },
      include: {
        cabinet: {
          include: {
            headTenure: {
              include: {
                person: true,
                country: true,
                historicalCountry: true,
                positionDefinition: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    })
    return rows
  }

  /**
   * 사건에 행정부 연결
   */
  @Post(':id/cabinets')
  async linkCabinetToEvent(
    @Param('id') id: string,
    @Body() body: { cabinetId: string; role?: 'ORIGIN' | 'PARTY' | 'MEDIATOR' | 'AFFECTED' | null; note?: string | null },
    @Request() req?: any,
  ): Promise<any> {
    const userId = req.user?.id
    // 유령 사건에 신규 연결 금지 — PUT 게이트(HIER-W3)와 동일 규약(해제는 정리라 허용)
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })

    if (!body?.cabinetId) throw new BadRequestException('cabinetId가 필요합니다.')

    const created = await this.prisma.cabinetEvent.upsert({
      where: { cabinetId_eventId: { cabinetId: body.cabinetId, eventId: id } },
      create: {
        cabinetId: body.cabinetId,
        eventId: id,
        role: (body.role ?? null) as any,
        note: body.note ?? null,
      },
      update: {
        role: (body.role ?? null) as any,
        note: body.note ?? null,
      },
      include: {
        cabinet: {
          include: {
            headTenure: {
              include: { person: true, country: true, historicalCountry: true, positionDefinition: true },
            },
          },
        },
      },
    })
    return created
  }

  /**
   * 사건-행정부 연결 수정 (역할/메모)
   */
  @Patch(':id/cabinets/:cabinetId')
  async updateEventCabinet(
    @Param('id') id: string,
    @Param('cabinetId') cabinetId: string,
    @Body() body: { role?: 'ORIGIN' | 'PARTY' | 'MEDIATOR' | 'AFFECTED' | null; note?: string | null },
    @Request() req?: any,
  ): Promise<any> {
    const userId = req.user?.id
    // 유령 사건 쓰기 차단 — PUT 게이트(HIER-W3)와 동일 규약(해제는 정리라 허용)
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })

    return this.prisma.cabinetEvent.update({
      where: { cabinetId_eventId: { cabinetId, eventId: id } },
      data: {
        ...(body.role !== undefined ? { role: body.role as any } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
    })
  }

  /**
   * 사건에서 행정부 연결 해제
   */
  @Delete(':id/cabinets/:cabinetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unlinkCabinetFromEvent(
    @Param('id') id: string,
    @Param('cabinetId') cabinetId: string,
    @Request() req?: any,
  ): Promise<void> {
    const userId = req.user?.id
    // 해제는 정리라 삭제된 사건에도 허용
    await assertEventOwnership(this.prisma, id, userId, { action: '수정' })

    await this.prisma.cabinetEvent.deleteMany({ where: { cabinetId, eventId: id } })
  }

  // ========================================================================
  // 관련 사건 (EventRelation) — 상위/하위와 별개인 '별개 사건끼리의 연결'
  // ========================================================================

  /**
   * 이 사건에 걸린 관련 사건 목록 — 양방향(이 사건이 출발점·도착점인 행 모두).
   * direction은 이 사건 기준(outgoing = 이 사건 → 상대).
   */
  @Get(':id/relations')
  async getEventRelations(
    @Param('id') id: string,
    @Request() req?: any,
  ): Promise<EventRelationItemDto[]> {
    return this.eventRelationService.list(id, req.user?.id)
  }

  /** 관련 사건 연결 — 한 쌍에 한 행(역방향 중복은 409) */
  @Post(':id/relations')
  async createEventRelation(
    @Param('id') id: string,
    @Body() body: CreateEventRelationDto,
    @Request() req?: any,
  ): Promise<EventRelationItemDto> {
    return this.eventRelationService.create(id, req.user?.id, body)
  }

  /** 관련 사건 수정 — 유형·설명·방향(뒤집기) */
  @Patch(':id/relations/:relationId')
  async updateEventRelation(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Body() body: UpdateEventRelationDto,
    @Request() req?: any,
  ): Promise<EventRelationItemDto> {
    return this.eventRelationService.update(id, relationId, req.user?.id, body)
  }

  /** 관련 사건 연결 해제 */
  @Delete(':id/relations/:relationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEventRelation(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Request() req?: any,
  ): Promise<void> {
    await this.eventRelationService.remove(id, relationId, req.user?.id)
  }

  // ========================================================================
  // 편 바꾸기 — 같은 나라가 시기에 따라 다른 진영
  // ========================================================================

  /**
   * 참여국 줄을 그 시점에 다른 진영으로 넘긴다 — 앞줄은 그 시점 이탈, 새 줄은 그 시점 가담.
   * @tag events
   */
  @Post(':id/participants/:participantId/switch-side')
  async switchParticipantSide(
    @Param('id') id: string,
    @Param('participantId') participantId: string,
    @Body() body: { sideId: string; at: { era: 'BC' | 'AD'; year: number; month?: number | null; day?: number | null }; reason?: string | null },
    @Request() req?: { user?: { id?: string } },
  ): Promise<{ participantId: string }> {
    await assertEventOwnership(this.prisma, id, req?.user?.id, { action: '수정', deleted: 'conflict' })
    if (!body?.at) throw new BadRequestException('편을 바꾼 시점이 필요합니다.')
    const row = await this.prisma.$transaction((tx) => switchParticipantSide(tx, id, participantId, body))
    return { participantId: row.id }
  }

  /**
   * 편을 바꿔 생긴 뒷줄 지우기 — 나라의 첫 줄은 지우지 않는다.
   * @tag events
   */
  @Delete(':id/participants/:participantId/switch-side')
  async removeSwitchedParticipant(
    @Param('id') id: string,
    @Param('participantId') participantId: string,
    @Request() req?: { user?: { id?: string } },
  ): Promise<void> {
    await assertEventOwnership(this.prisma, id, req?.user?.id, { action: '수정' })
    await this.prisma.$transaction((tx) => removeSwitchedParticipant(tx, id, participantId))
  }

  // ========================================================================
  // 건국·멸망 역할 — 역사 국가 쪽에서 '이 사건이 건국(멸망) 사건'이라고 연결
  // ========================================================================

  /**
   * 사건의 관련 역사 국가 역할을 건국(FOUNDED)·멸망(DISSOLVED)으로 지정/해제.
   *
   * 참여국 행은 (사건, 나라)당 한 행이고 역할은 그 행의 속성이다(EventCountryParticipantService
   * 자연키). 그래서 이미 참여국이면 역할만 바꾸고, 아니면 그 역할로 새 행을 만든다.
   * role=null(해제)은 행을 지우지 않고 '참여국'으로 되돌린다 — 참여 사실까지 지우면
   * 역사 국가 화면의 '연결 해제'가 사건의 참여국 목록을 조용히 줄이게 된다.
   */
  @Put(':id/statehood-role')
  async setStatehoodRole(
    @Param('id') id: string,
    @Body() body: { historicalCountryId: string; role: 'FOUNDED' | 'DISSOLVED' | null },
    @Request() req?: { user?: { id?: string } },
  ): Promise<{ eventId: string; historicalCountryId: string; role: string }> {
    const userId = req?.user?.id
    await assertEventOwnership(this.prisma, id, userId, { action: '수정', deleted: 'conflict' })
    if (!body?.historicalCountryId) {
      throw new BadRequestException('historicalCountryId가 필요합니다.')
    }
    if (body.role !== null && body.role !== 'FOUNDED' && body.role !== 'DISSOLVED') {
      throw new BadRequestException('role은 FOUNDED·DISSOLVED·null 중 하나여야 합니다.')
    }
    const country = await this.prisma.historicalCountry.findUnique({
      where: { id: body.historicalCountryId },
      select: { id: true },
    })
    if (!country) throw new NotFoundException('역사 국가를 찾을 수 없습니다.')

    const nextRole: EventCountryRole = body.role ?? EventCountryRole.PARTICIPANT
    const existing = await this.prisma.eventCountryRelation.findFirst({
      where: { eventId: id, historicalCountryId: body.historicalCountryId },
      select: { id: true },
    })
    if (existing) {
      await this.prisma.eventCountryRelation.update({
        where: { id: existing.id },
        data: { role: nextRole },
      })
    } else if (body.role) {
      const last = await this.prisma.eventCountryRelation.findFirst({
        where: { eventId: id },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      })
      await this.prisma.eventCountryRelation.create({
        data: {
          eventId: id,
          historicalCountryId: body.historicalCountryId,
          role: body.role,
          sortOrder: (last?.sortOrder ?? -1) + 1,
        },
      })
    }
    return { eventId: id, historicalCountryId: body.historicalCountryId, role: nextRole }
  }

  /**
   * 사건 등록·수정 모달에서 `type === 'WAR_DECLARATION'`인 사건에 선포국(`INITIATOR`)·대상국(`TARGET`)이
   * 지정되어 있으면, 고아 사건이 남지 않도록 국가 정본 `WarDeclaration` 행을 자동 생성·동기화한다.
   */
  private async syncCanonicalWarDeclarationFromEvent(
    eventId: string,
    accountId?: string,
  ): Promise<void> {
    if (!this.prisma.warDeclaration?.findMany) return
    const ev = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        type: true,
        deletedAt: true,
        startDate: true,
        startEra: true,
        startYear: true,
        startMonth: true,
        startDay: true,
        startDatePrecision: true,
        parentEventId: true,
        parentEvent: { select: { id: true, type: true, deletedAt: true } },
        extraParentLinks: {
          select: {
            parentEvent: { select: { id: true, type: true, deletedAt: true } },
          },
        },
        countryRelations: {
          select: {
            countryId: true,
            historicalCountryId: true,
            role: true,
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    })
    if (!ev || ev.deletedAt != null || ev.type !== 'WAR_DECLARATION') return

    const initiators = ev.countryRelations
      .filter(
        (r) =>
          r.role === 'INITIATOR' &&
          Boolean(r.countryId || r.historicalCountryId) &&
          !(r.countryId && r.historicalCountryId),
      )
      .map((r) => ({
        countryId: r.countryId ?? null,
        historicalCountryId: r.historicalCountryId ?? null,
      }))
    const targets = ev.countryRelations
      .filter(
        (r) =>
          r.role === 'TARGET' &&
          Boolean(r.countryId || r.historicalCountryId) &&
          !(r.countryId && r.historicalCountryId),
      )
      .map((r) => ({
        countryId: r.countryId ?? null,
        historicalCountryId: r.historicalCountryId ?? null,
      }))
    if (initiators.length === 0 || targets.length === 0) return

    const warEventId =
      (ev.parentEvent &&
      ev.parentEvent.deletedAt == null &&
      ev.parentEvent.type === 'WAR'
        ? ev.parentEvent.id
        : null) ??
      ev.extraParentLinks.find(
        (ep) =>
          ep.parentEvent.deletedAt == null && ep.parentEvent.type === 'WAR',
      )?.parentEvent.id ??
      null

    const existingRows = await this.prisma.warDeclaration.findMany({
      where: { narrativeEventId: eventId },
      select: {
        id: true,
        declaringCountryId: true,
        declaringHistoricalCountryId: true,
        targetCountryId: true,
        targetHistoricalCountryId: true,
        declaredYear: true,
        warEventId: true,
      },
    })

    const inferredKind =
      ev.title.includes('최후통첩')
        ? 'ULTIMATUM_EXPIRY'
        : ev.title.includes('재참전') || ev.title.includes('공동교전')
          ? 'CO_BELLIGERENCY'
          : ev.title.includes('단교') || ev.title.includes('국교 단절')
            ? 'DIPLOMATIC_SEVERANCE'
            : 'FORMAL_DECLARATION'

    for (const init of initiators) {
      for (const targ of targets) {
        const sameModern =
          init.countryId != null && init.countryId === targ.countryId
        const sameHist =
          init.historicalCountryId != null &&
          init.historicalCountryId === targ.historicalCountryId
        if (sameModern || sameHist) continue

        const hit = existingRows.find(
          (row) =>
            row.declaringCountryId === init.countryId &&
            row.declaringHistoricalCountryId === init.historicalCountryId &&
            row.targetCountryId === targ.countryId &&
            row.targetHistoricalCountryId === targ.historicalCountryId,
        )
        if (!hit) {
          await this.prisma.warDeclaration.create({
            data: {
              declaringCountryId: init.countryId,
              declaringHistoricalCountryId: init.historicalCountryId,
              targetCountryId: targ.countryId,
              targetHistoricalCountryId: targ.historicalCountryId,
              kind: inferredKind,
              declaredDate: ev.startDate,
              declaredEra: ev.startEra,
              declaredYear: ev.startYear,
              declaredMonth: ev.startMonth,
              declaredDay: ev.startDay,
              declaredPrecision: ev.startDatePrecision,
              warEventId,
              narrativeEventId: eventId,
              accountId: accountId ?? null,
            },
          })
        } else if (
          (hit.declaredYear == null && ev.startYear != null) ||
          (hit.warEventId == null && warEventId != null)
        ) {
          await this.prisma.warDeclaration.update({
            where: { id: hit.id },
            data: {
              ...(hit.declaredYear == null && ev.startYear != null
                ? {
                    declaredDate: ev.startDate,
                    declaredEra: ev.startEra,
                    declaredYear: ev.startYear,
                    declaredMonth: ev.startMonth,
                    declaredDay: ev.startDay,
                    declaredPrecision: ev.startDatePrecision,
                  }
                : {}),
              ...(hit.warEventId == null && warEventId != null
                ? { warEventId }
                : {}),
            },
          })
        }
      }
    }
  }
}

/**
 * 참여국 줄의 진영 소속(D1) — 상세 응답용. participantId는 **참여국 줄 id**다
 * (위 `id`는 국가 id라, 줄 단위 대상(측정값 EVENT_PARTICIPANT)을 가리킬 수 없었다).
 */
function participantMembership(relation: {
  id?: string
  sideId?: string | null
  side?: {
    name?: string | null
    color?: string | null
    outcome?: string | null
    outcomeNote?: string | null
  } | null
  participation?: string | null
  joinEra?: 'BC' | 'AD' | null
  joinYear?: number | null
  joinMonth?: number | null
  joinDay?: number | null
  joinReason?: string | null
  withdrawEra?: 'BC' | 'AD' | null
  withdrawYear?: number | null
  withdrawMonth?: number | null
  withdrawDay?: number | null
  withdrawReason?: string | null
}) {
  return {
    participantId: relation.id ?? null,
    sideId: relation.sideId ?? null,
    sideName: relation.side?.name ?? null,
    sideColor: relation.side?.color ?? null,
    sideOutcome: relation.side?.outcome ?? null,
    sideOutcomeNote: relation.side?.outcomeNote ?? null,
    participation: relation.participation ?? null,
    join: columnsToPoint({
      era: relation.joinEra ?? null,
      year: relation.joinYear ?? null,
      month: relation.joinMonth ?? null,
      day: relation.joinDay ?? null,
    }),
    joinReason: relation.joinReason ?? null,
    withdraw: columnsToPoint({
      era: relation.withdrawEra ?? null,
      year: relation.withdrawYear ?? null,
      month: relation.withdrawMonth ?? null,
      day: relation.withdrawDay ?? null,
    }),
    withdrawReason: relation.withdrawReason ?? null,
  }
}
