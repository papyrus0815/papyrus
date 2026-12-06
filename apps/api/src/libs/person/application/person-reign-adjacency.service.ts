import { reignWhere, tenureWhere } from '../infrastructure/office-holding.query'
import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '@prisma/prisma.service'
import type { ContemporaryRulerPersonDto } from '../presentation/dto/person-contemporaries.response'
import {
  AdjacencyNeighborDto,
  AdjacencyRecordDto,
  AdjacencyRelation,
  PersonReignAdjacencyResponseDto,
  ReignAdjacencyEntryDto,
} from '../presentation/dto/person-reign-adjacency.response'
import { structuredDateKey, toSignedDateString } from '../domain/structured-date.util'
import {
  HEAD_POSITION_TYPES,
  RULER_PERSON_SELECT,
  deathInfoOf,
  effectiveEndYear,
  signedYearFromEraDate,
  signedYearFromStructuredOrDate,
} from './head-record.shared'

/** 이웃 후보 over-fetch 상한 — 동률 클러스터·dedup 붕괴 대비 (depth=1 고정 MVP) */
const NEIGHBOR_OVERFETCH = 16

/**
 * 승계 축 — 국가원수(군주 포함)와 정부수반은 **병렬 공존**하므로 한 시간축이 아니다.
 * 입헌군주정에서 총리와 군주는 동시에 재직하며 서로를 계승하지 않는다.
 *
 * HEAD_OF_STATE/HEAD_OF_GOVERNMENT는 나라에 보통 그 자리가 하나뿐이라 positionType만으로
 * "같은 자리"가 특정된다. 반면 MILITARY_COMMANDER/CABINET_MINISTER는 한 나라에 동시에
 * 여러 자리(참모총장·군단장·외무장관·재무장관…)가 있어 positionType 하나로는 서로 다른
 * 자리가 뒤섞인다(참모총장의 '후임'으로 엉뚱한 여단장이 잡히는 식) — title까지 일치해야
 * 같은 자리다(TITLED). SovereignReign은 군주 전용이라 TITLED 축을 갖지 않는다.
 */
type SuccessionAxis =
  | { kind: 'HEAD_OF_STATE' }
  | { kind: 'HEAD_OF_GOVERNMENT' }
  | {
      kind: 'TITLED'
      positionType: (typeof TITLED_POSITION_TYPES)[number]
      title: string
      administrationDepartmentId?: string | null
      militaryUnitId?: string | null
    }

/**
 * 「같은 국가 전/후 재위」 화면에서만 앵커 후보를 넓히는 확장 — 「동시대 수장」 등 다른
 * 화면과 공유하는 HEAD_POSITION_TYPES(head-record.shared.ts)는 건드리지 않는다(그 화면들은
 * "수장급" 개념 자체가 국가원수·정부수반으로 한정돼 있어, 여기 넓히면 그쪽까지 오염된다).
 */
const TITLED_POSITION_TYPES = ['MILITARY_COMMANDER', 'CABINET_MINISTER'] as const

/**
 * 축 판정은 **직위 정의(positionDefinition.positionType)** 가 진실이다 — record가
 * 재위냐 재임이냐(군주직 여부)는 축이 아니다. 실측: sovereign_reign에
 * 정의가 HEAD_OF_GOVERNMENT인 행이 17건(도쿠가와 쇼군 15·프랑스 제3공화국 총리 2)이고,
 * 프랑스 제3공화국 총리직은 재임 3행 + 재위 2행으로 **두 테이블에 쪼개져** 있다.
 * 테이블로 축을 가르면 클레망소(재임)→푸앵카레(재위)→푸앵카레(재임) 총리 사슬이 끊긴다.
 *
 * 규칙은 화이트리스트 1종 — **HEAD_OF_GOVERNMENT로 명시된 것만 정부수반**, 나머지
 * (HEAD_OF_STATE·ROYAL_NOBLE_TITLE·정의 없음)는 전부 국가원수 축. 정의 미기입 군주
 * (샤를 5세 등 8행)가 자기 왕국 승계선에서 탈락하지 않도록 폴백을 국가원수로 둔다.
 */
const HEAD_OF_GOVERNMENT_TYPE = 'HEAD_OF_GOVERNMENT'

/** 대상 앵커 조회 공통 select — 스코프·경계·정밀도 판정에 필요한 최소셋 */
const ANCHOR_BASE_SELECT = {
  id: true,
  startDate: true,
  endDate: true,
  startEra: true,
  startYear: true,
  startMonth: true,
  startDay: true,
  startKey: true,
  endEra: true,
  endYear: true,
  endMonth: true,
  endDay: true,
  endKey: true,
  startDatePrecision: true,
  countryId: true,
  historicalCountryId: true,
} as const

/**
 * 재임 앵커의 축은 자기 positionType(재임은 정의 없이도 타입이 필수 컬럼) — TITLED 축은
 * 거기에 title까지 더해 "같은 자리"를 특정하므로 title도 함께 읽는다.
 */
const ANCHOR_TENURE_SELECT = {
  ...ANCHOR_BASE_SELECT,
  positionType: true,
  title: true,
  administrationDepartmentId: true,
  militaryUnitId: true,
} as const

/** 재위 앵커의 축은 연결된 직위 정의에서 읽는다 (정의 없으면 국가원수 폴백) */
const ANCHOR_REIGN_SELECT = {
  ...ANCHOR_BASE_SELECT,
  positionDefinition: { select: { positionType: true } },
} as const

/** 이웃 record 조회 select — 표시(칩)에 필요한 전 필드 (contemporaries recordSelect + startDatePrecision) */
const NEIGHBOR_SELECT = {
  id: true,
  appointmentMethod: true,
  ordinal: true,
  regnalName: true,
  startDate: true,
  endDate: true,
  startEra: true,
  startYear: true,
  startMonth: true,
  startDay: true,
  startKey: true,
  endEra: true,
  endYear: true,
  endMonth: true,
  endDay: true,
  endKey: true,
  startDatePrecision: true,
  person: { select: RULER_PERSON_SELECT },
  country: { select: { id: true, name: true, flagEmoji: true } },
  historicalCountry: { select: { id: true, name: true } },
  // positionType은 재위 이웃의 축 판정·응답 정직성(toRecordDto)에 쓰인다
  positionDefinition: { select: { id: true, title: true, positionType: true } },
} as const

export interface GetReignAdjacencyParams {
  personId: string
  /** 대상 인물 소유자 게이트(findById 관례) — 결과 이웃 목록은 글로벌 읽기 */
  accountId?: string
  /** 'instance'(정확 국가만) | 'succession'(전이 그래프 확장 — B4). MVP는 instance 동작. */
  scope: 'instance' | 'succession'
}

interface AxisSource {
  positionType?: string | null
  title?: string | null
  administrationDepartmentId?: string | null
  militaryUnitId?: string | null
  positionDefinition?: { positionType?: string | null } | null
}

/**
 * 앵커가 놓인 승계 축 — 재임은 자기 positionType, 재위는 연결된 직위 정의에서 읽는다.
 * 재임이 TITLED 후보(참모총장·장관 등)면 title(+ 부처/부대 ID가 있으면 그 ID까지)을 축에 실어 "같은 자리"만 매칭되게 한다
 * (title이 비어 있으면 매칭 상대가 있을 수 없으므로 국가원수 축으로 안전 폴백 — 빈 이웃).
 * 그 외(재임의 다른 positionType, 재위 전체)는 HEAD_OF_GOVERNMENT가 아니면 국가원수(폴백)라,
 * 값이 비어도 `positionType: undefined`(= 필터 소실) 같은 구멍이 이웃 쿼리로 새지 않는다.
 */
function axisOfAnchor(isMonarchical: boolean, row: AxisSource): SuccessionAxis {
  if (!isMonarchical && (TITLED_POSITION_TYPES as readonly string[]).includes(row.positionType ?? '')) {
    if (row.title) {
      return {
        kind: 'TITLED',
        positionType: row.positionType as (typeof TITLED_POSITION_TYPES)[number],
        title: row.title,
        administrationDepartmentId: row.administrationDepartmentId ?? null,
        militaryUnitId: row.militaryUnitId ?? null,
      }
    }
    return { kind: 'HEAD_OF_STATE' }
  }
  const declared = isMonarchical
    ? (row.positionDefinition?.positionType ?? null)
    : (row.positionType ?? null)
  return declared === HEAD_OF_GOVERNMENT_TYPE ? { kind: 'HEAD_OF_GOVERNMENT' } : { kind: 'HEAD_OF_STATE' }
}

/**
 * 이웃 재위(SovereignReign)의 축 게이트 절. TITLED 축은 호출되지 않는다 — SovereignReign은
 * 군주 전용이라 참모총장·장관 같은 TITLED 자리를 가질 수 없다(fetchNeighbors가 가드).
 *
 * 직위 정의는 필수(eb767f57d 직위 정의 필수화)라 정의 없는 재위는 없다 — 예전의
 * `positionDefinitionId: null` OR 절은 필수 칸에 null 조건을 걸어 Prisma 검증 오류(500)를 냈다.
 */
function reignAxisWhere(axis: { kind: 'HEAD_OF_STATE' } | { kind: 'HEAD_OF_GOVERNMENT' }): object {
  if (axis.kind === 'HEAD_OF_GOVERNMENT') {
    return { positionDefinition: { is: { positionType: HEAD_OF_GOVERNMENT_TYPE } } }
  }
  return {
    positionDefinition: { is: { positionType: { not: HEAD_OF_GOVERNMENT_TYPE } } },
  }
}

/** 'YYYY-MM-DD' (dedup·경계 키 — contemporaries와 동일 UTC 날짜 단위) */
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** UTC 월·일 정수(MMDD) — 같은 해 안 정렬용 */
function monthDay(date: Date): number {
  return (date.getUTCMonth() + 1) * 100 + date.getUTCDate()
}

/** 구조화 날짜(startKey / startEra+startYear) 우선, DATETIME 폴백 비교 키 */
function startKeyOfRow(row: {
  startKey?: number | null
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  startDate?: Date | null
}): number | null {
  if (row.startKey != null) return row.startKey
  if (row.startYear != null) {
    return structuredDateKey(row.startEra ?? 'AD', row.startYear, row.startMonth, row.startDay)
  }
  if (row.startDate != null) {
    return row.startDate.getUTCFullYear() * 10000 + monthDay(row.startDate)
  }
  return null
}

/** 구조화 날짜 우선, DATETIME 폴백 'YYYY-MM-DD' / '-YYYY-MM-DD' */
function startIsoDayOfRow(row: {
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  startDate?: Date | null
}): string {
  const fromStructured = toSignedDateString(
    row.startEra,
    row.startYear,
    row.startMonth,
    row.startDay,
  )
  if (fromStructured) return fromStructured
  return row.startDate ? isoDay(row.startDate) : ''
}

/** 구조화 월·일 우선, DATETIME 폴백 MMDD 정수 */
function startMonthDayOfRow(row: {
  startMonth?: number | null
  startDay?: number | null
  startDate?: Date | null
}): number {
  if (row.startMonth != null || row.startDay != null) {
    return (row.startMonth ?? 1) * 100 + (row.startDay ?? 1)
  }
  if (row.startDate != null) {
    return monthDay(row.startDate)
  }
  return 101
}

function toPersonDto(person: any, accountId?: string): ContemporaryRulerPersonDto {
  return {
    id: person.id,
    name: person.name ?? null,
    surname: person.surname ?? null,
    middleName: person.middleName ?? null,
    nameDisplayOrder: person.nameDisplayOrder ?? null,
    country: person.country
      ? { defaultNameDisplayOrder: person.country.defaultNameDisplayOrder ?? null }
      : null,
    profileImageUrl: person.profileImageUrl ?? null,
    isAlive: person.isAlive === true,
    deathYear: signedYearFromEraDate(person.deathEra, person.deathDate),
    // 타계정 인물은 상세(:id)가 소유자 게이트라 열 수 없음 — 칩 비활성 판단용
    isOwned: accountId != null && person.accountId === accountId,
  }
}

function toRecordDto(row: any, isMonarchical: boolean): AdjacencyRecordDto {
  const startYear = signedYearFromStructuredOrDate(
    row.startEra,
    row.startYear,
    row.startDate,
  ) as number
  const endYear = signedYearFromStructuredOrDate(row.endEra, row.endYear, row.endDate)
  const startDate =
    row.startDate != null && row.startEra !== 'BC'
      ? row.startDate.toISOString()
      : (toSignedDateString(row.startEra, row.startYear, row.startMonth, row.startDay) ??
        (row.startDate ? row.startDate.toISOString() : ''))
  const endDate =
    row.endDate != null && row.endEra !== 'BC'
      ? row.endDate.toISOString()
      : (toSignedDateString(row.endEra, row.endYear, row.endMonth, row.endDay) ??
        (row.endDate ? row.endDate.toISOString() : null))
  return {
    recordId: row.id,
    isMonarchical,
    // 재위는 자기 positionType 컬럼이 없어 직위 정의에서 파생한다. 전량 HEAD_OF_STATE로
    // 굳히면 총리 정의로 등록된 재위(푸앵카레)가 응답에서 국가원수로 둔갑한다.
    // 정의 없는 군주는 국가원수 폴백 — axisOfAnchor와 같은 규칙.
    positionType: isMonarchical
      ? (row.positionDefinition?.positionType ?? 'HEAD_OF_STATE')
      : (row.positionType as string),
    title: row.title ?? row.positionDefinition?.title ?? null,
    appointmentMethod: row.appointmentMethod ?? null,
    regnalName: row.regnalName ?? null,
    ordinal: row.ordinal ?? null,
    startYear,
    endYear,
    startDate,
    endDate,
    startDatePrecision: row.startDatePrecision ?? null,
    country: row.country ?? null,
    historicalCountry: row.historicalCountry ?? null,
  }
}

interface NeighborCandidate {
  isMonarchical: boolean
  row: any
  personId: string
  startIsoDay: string
  startMonthDay: number
  startKey: number
  startYear: number
  /** startDatePrecision === 'year' — 같은 해 순서 모호 판정 */
  precisionYear: boolean
}

interface EntryContext {
  subjectId: string
  anchorStartYear: number
  anchorEndYear: number
  nowYear: number
  accountId?: string
}

/**
 * 같은 국가 전/후 재위(reign-adjacency) 읽기모델 — 「동시대 수장」의 시간축 인접 자매.
 *
 * 스키마 변경 0: 앵커 record별로 **정확한 국가 인스턴스**(countryId 또는
 * historicalCountryId)로 좁히고, 다시 **앵커의 승계 축**(국가원수 = HEAD_OF_STATE 재임 ∪
 * SovereignReign / 정부수반 = HEAD_OF_GOVERNMENT 재임)으로 좁혀 startDate 인접
 * (직전=선대, 직후=후대)을 뽑는다. `buildSameCountryWhere`(m:n 브리지)는 창이 없어
 * 병렬 정체가 가짜 이웃을 만들므로 **재사용하지 않는다**(검토서 §2.2).
 * 크로스-정체 승계(왕국→공화국)는 HistoricalCountryTransition 그래프로 B4에서 가산.
 *
 * 공간(국가)과 축(직위 계열)은 **직교한 두 게이트**다. 국가만 좁히면 입헌군주정에서
 * 병렬 재직인 군주와 총리가 한 시간축에 섞여, 자기 축에 선대가 없는 앵커의 빈자리를
 * 다른 축이 메운다(러시아 제국 초대 총리 비테의 '선대'로 니콜라이 2세가 잡히던 결함).
 */
/** 이웃 record의 '알려진' 종료 연도 — 종료 기록, 없으면 사망 연도. 둘 다 없으면 null */
function knownEndYearOf(row: {
  endEra?: string | null
  endYear?: number | null
  endDate?: Date | null
  person: Parameters<typeof deathInfoOf>[0]
}): number | null {
  const recordedEnd = signedYearFromStructuredOrDate(
    row.endEra,
    row.endYear ?? null,
    row.endDate ?? null,
  )
  if (recordedEnd != null) return recordedEnd
  return deathInfoOf(row.person).deathSignedYear
}

@Injectable()
export class PersonReignAdjacencyService {
  constructor(private readonly prisma: PrismaService) {}

  async getReignAdjacency(
    params: GetReignAdjacencyParams,
  ): Promise<PersonReignAdjacencyResponseDto> {
    const { personId, accountId, scope } = params
    const nowYear = new Date().getUTCFullYear()

    const subject = await this.prisma.person.findFirst({
      where: accountId != null ? { id: personId, accountId } : { id: personId },
      select: {
        id: true,
        deathEra: true,
        deathDate: true,
        isAlive: true,
        isDeathDateUnknown: true,
      },
    })
    if (!subject) throw new NotFoundException('인물을 찾을 수 없습니다')
    const subjectDeath = deathInfoOf(subject)

    // 대상 앵커 — head tenure ∪ TITLED tenure(참모총장·장관 등, title 필수) ∪ reign 전량.
    // 앵커는 dedup하지 않는다: 카드가 record별로 렌더되므로 각 카드가 자기 승계 박스를
    // 가져야 함(복위·다국가). TITLED는 title이 없으면 매칭 상대를 특정할 수 없어 제외한다
    // (axisOfAnchor의 null-title 폴백은 이 게이트 덕에 실질 도달 불가 — 방어용).
    const [anchorTenures, anchorReigns] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: tenureWhere({
          personId,
          OR: [
            { positionType: { in: [...HEAD_POSITION_TYPES] } },
            {
              positionType: { in: [...TITLED_POSITION_TYPES] },
              title: { not: null },
            },
          ],
        }),
        select: ANCHOR_TENURE_SELECT,
      }),
      // 재위 = 군주직 재임 행
      this.prisma.governmentPositionTenure.findMany({
          where: reignWhere({ personId }),
          select: { ...ANCHOR_REIGN_SELECT, ordinal: true },
        }),
    ])
    const anchors = [
      ...anchorTenures.map((row) => ({ isMonarchical: false, row })),
      ...anchorReigns.map((row) => ({ isMonarchical: true, row })),
    ]

    let bcSkippedCount = 0
    let noCountryCount = 0
    const entries: ReignAdjacencyEntryDto[] = []

    for (const anchor of anchors) {
      const anchorStartDate = anchor.row.startDate
      const anchorStartYear = signedYearFromStructuredOrDate(
        anchor.row.startEra,
        anchor.row.startYear,
        anchorStartDate,
      )
      const anchorStartKey = startKeyOfRow(anchor.row)
      const hasStructuredStart = anchor.row.startYear != null && anchor.row.startYear >= 1
      // 구조화 연도(startYear)가 없는 레거시 DATETIME 행에서 연도<1(BC)이거나 날짜가 없으면 계산 생략.
      // 구조화 축(startEra/startYear/startKey)이 채워진 고대(AD<1000)·BC 행은 startKey 기반으로 정상 계산한다.
      if (
        anchorStartYear == null ||
        anchorStartKey == null ||
        (!hasStructuredStart && (anchorStartDate == null || anchorStartYear < 1))
      ) {
        bcSkippedCount++
        continue
      }
      const resolved = await this.resolveScope(anchor.row, scope)
      if (!resolved) {
        // 국가 정보 없음(교황 등) — 같은 국가 정의 불가. record 단위로 이 앵커만 제외.
        noCountryCount++
        continue
      }

      const anchorEndYear = effectiveEndYear({
        startYear: anchorStartYear,
        endYear: signedYearFromStructuredOrDate(
          anchor.row.endEra,
          anchor.row.endYear,
          anchor.row.endDate,
        ),
        death: subjectDeath,
        nowYear,
      })
      const context: EntryContext = {
        subjectId: subject.id,
        anchorStartYear,
        anchorEndYear,
        nowYear,
        accountId,
      }

      // 축(국가원수/정부수반)은 앵커가 정한다 — 총리 카드에 군주가, 군주 카드에 총리가
      // 선/후대로 섞여 들어오는 것을 막는다(둘은 병렬 재직이지 승계 관계가 아님).
      const axis = axisOfAnchor(anchor.isMonarchical, anchor.row as AxisSource)

      const [predRows, succRows] = await Promise.all([
        this.fetchNeighbors(resolved.predecessorWhere, anchor.row, anchorStartKey, 'PREDECESSOR', axis),
        this.fetchNeighbors(resolved.successorWhere, anchor.row, anchorStartKey, 'SUCCESSOR', axis),
      ])
      const predecessors = this.nearestGroup(predRows, 'PREDECESSOR', context)
      const successors = this.nearestGroup(succRows, 'SUCCESSOR', context)

      entries.push({
        subjectRecordId: anchor.row.id,
        subjectIsMonarchical: anchor.isMonarchical,
        scope: {
          countryId: anchor.row.countryId ?? null,
          historicalCountryId: anchor.row.historicalCountryId ?? null,
          degradedToStrict: resolved.degradedToStrict,
        },
        predecessors: predecessors.neighbors,
        successors: successors.neighbors,
        omittedCoBoundaryCount: predecessors.omitted + successors.omitted,
      })
    }

    return {
      meta: {
        scope,
        totalSubjectRecords: entries.length,
        bcSkippedCount,
        noCountryCount,
      },
      entries,
    }
  }

  /**
   * 앵커 record의 「같은 국가」 스코프 — 선대·후대 방향별로 따로.
   *
   * - `instance`(기본): 앵커의 **정확한 국가 인스턴스** 하나(역사국가 우선). 확장 0. 두 방향 같다.
   * - `succession`(B4): 역사 정체 앵커면 `HistoricalCountryTransition`(방향성
   *   predecessor/successor) **1-hop** 그래프로 직전/직후 정체를 가산 —
   *   STATE_SUCCESSION(주권 계승)·REGIME_CHANGE(정권 교체, 예 차르국→제국) 모두 승계 축.
   *   병렬 공존 정체는 전이 엣지가 없어 유입되지 않는다. 전이 미시드 국가는 instance-only로
   *   강등(degradedToStrict, 체인 단절 감수 > 가짜 이웃).
   *   - **방향을 지킨다**: 선대는 앵커·직전 정체에서만, 후대는 앵커·직후 정체에서만 찾는다.
   *     섞으면 '프랑크 왕국에 정복된 아바르 칸국' 쪽 국가가 루트비히 1세의 후대 후보가 된다.
   *   - historical→modern(linkedModern)은 왕국→공화국(초대 대통령) 크로스를 잇는 장치라
   *     **역사 정체가 비어 있는 현대-filed 재임**만 들인다. 다른 역사 정체 재위가 현대 국가
   *     이름만으로 들어오면 안 된다(니트라 공국 프리비나 — 현대 국가 '슬로바키아'가 아바르
   *     칸국 연결과 겹쳐 루트비히 1세의 후대로 잡히던 결함).
   *   (현대→역사 역방향은 금지 — 현대 깃발 하나에 매달린 모든 역사 정체를 끌어와 오염).
   *
   * ⚠️ 어느 모드든 buildSameCountryWhere(m:n 브리지) 재사용 금지 — 창이 없는 adjacency에선
   * 병렬 정체가 날짜순으로 섞여 가짜 선/후대를 만든다(검토서 §2.2).
   */
  private async resolveScope(
    anchorRow: { countryId: string | null; historicalCountryId: string | null },
    scope: 'instance' | 'succession',
  ): Promise<{
    predecessorWhere: object
    successorWhere: object
    degradedToStrict: boolean
  } | null> {
    const primaryHistorical = anchorRow.historicalCountryId
    const primaryModern = anchorRow.countryId
    if (!primaryHistorical && !primaryModern) return null

    // instance, 또는 모던-only 앵커(현대 수반) — 정확한 인스턴스 하나. 확장 없음.
    // (모던-only는 succession이어도 역방향 전이 확장 대상 아님 — 오염 회피, 검토 §5-4)
    if (scope === 'instance' || !primaryHistorical) {
      const where = primaryHistorical
        ? { historicalCountryId: primaryHistorical }
        : { countryId: primaryModern as string }
      return { predecessorWhere: where, successorWhere: where, degradedToStrict: false }
    }

    // succession + 역사 정체: 전이 그래프 1-hop 확장
    const edges = await this.prisma.historicalCountryTransition.findMany({
      where: {
        OR: [
          { predecessorId: primaryHistorical },
          { successorId: primaryHistorical },
        ],
      },
      select: { predecessorId: true, successorId: true },
    })
    if (edges.length === 0) {
      // 전이 미시드 → instance-only 폴백(가짜로 채우지 않음)
      const where = { historicalCountryId: primaryHistorical }
      return { predecessorWhere: where, successorWhere: where, degradedToStrict: true }
    }

    const earlierStates = new Set<string>([primaryHistorical])
    const laterStates = new Set<string>([primaryHistorical])
    for (const edge of edges) {
      if (edge.successorId === primaryHistorical) earlierStates.add(edge.predecessorId)
      if (edge.predecessorId === primaryHistorical) laterStates.add(edge.successorId)
    }
    // historical→modern: 확장된 역사 정체 체인이 현대-filed 수반(초대 대통령 등)에 닿게 한다
    const links = await this.prisma.historicalCountryModernCountry.findMany({
      where: {
        historicalCountryId: { in: [...new Set([...earlierStates, ...laterStates])] },
      },
      select: { historicalCountryId: true, modernCountryId: true },
    })

    const scopeWhereFor = (states: Set<string>): object => {
      const modernIds = new Set<string>()
      if (primaryModern) modernIds.add(primaryModern)
      for (const link of links) {
        if (states.has(link.historicalCountryId)) modernIds.add(link.modernCountryId)
      }
      const clauses: object[] = [{ historicalCountryId: { in: [...states] } }]
      if (modernIds.size > 0) {
        clauses.push({ countryId: { in: [...modernIds] }, historicalCountryId: null })
      }
      return { OR: clauses }
    }
    return {
      predecessorWhere: scopeWhereFor(earlierStates),
      successorWhere: scopeWhereFor(laterStates),
      degradedToStrict: false,
    }
  }

  /**
   * 스코프 **및 앵커의 승계 축** 안에서 방향(직전/직후) 이웃 후보를 over-fetch.
   * 경계는 앵커의 **실제 저장 startDate**와 비교(합성 연도-경계가 아니라) — MySQL
   * <AD1000 DATETIME 불안정 구간에서도 저장값끼리의 비교라 안전. 진실은 JS 후처리.
   *
   * 축 게이트: 재임은 자기 positionType(+ TITLED면 title까지), 재위는 직위 정의로
   * **앵커와 같은 축**만 남긴다. 축을 합치면 자기 축에 선대가 없는 앵커(입헌군주국
   * 초대 총리 등)의 빈자리를 다른 축의 재직자가 조용히 메워 가짜 승계가 된다
   * (비테 총리 ← 니콜라이 2세). 반대로 테이블로 축을 가르면 한 직위가 두 테이블에 쪼개진
   * 국가에서 사슬이 끊긴다(프랑스 제3공화국 총리) — 그래서 게이트는 정의 기준이다.
   * 왕→초대 대통령 크로스는 대통령이 HEAD_OF_STATE라 국가원수 축 안에서 그대로 성립한다.
   * TITLED 축은 SovereignReign을 아예 조회하지 않는다 — 군주 전용 테이블이라 참모총장·
   * 장관 자리를 가질 수 없다(reignAxisWhere를 TITLED로 부르면 타입 자체가 막는다).
   */
  private async fetchNeighbors(
    scopeWhere: object,
    anchorRow: {
      startDate?: Date | null
      startYear?: number | null
      startKey?: number | null
    },
    anchorStartKey: number,
    relation: AdjacencyRelation,
    axis: SuccessionAxis,
  ): Promise<NeighborCandidate[]> {
    const anchorStartDate = anchorRow.startDate ?? null
    const hasStructuredAnchor = anchorRow.startYear != null || anchorRow.startKey != null
    let dateFilter: object
    let orderBy: any
    if (anchorStartDate != null && !hasStructuredAnchor) {
      dateFilter =
        relation === 'PREDECESSOR'
          ? { startDate: { lt: anchorStartDate } }
          : { startDate: { gt: anchorStartDate } }
      orderBy = {
        startDate: relation === 'PREDECESSOR' ? ('desc' as const) : ('asc' as const),
      }
    } else if (anchorStartDate != null) {
      // AD >= 1000 앵커라도 선대(PREDECESSOR)가 AD < 1000 / BC(startDate=null)일 수 있으므로
      // startKey 비교를 함께 열어 AD 1000 경계 단절을 막는다.
      dateFilter =
        relation === 'PREDECESSOR'
          ? {
              OR: [
                { startDate: { lt: anchorStartDate } },
                { startDate: null, startKey: { lt: anchorStartKey } },
              ],
            }
          : {
              OR: [
                { startDate: { gt: anchorStartDate } },
                { startKey: { gt: anchorStartKey } },
              ],
            }
      orderBy = [
        { startKey: relation === 'PREDECESSOR' ? ('desc' as const) : ('asc' as const) },
        { startDate: relation === 'PREDECESSOR' ? ('desc' as const) : ('asc' as const) },
      ]
    } else {
      // AD < 1000 · BC 앵커(startDate=null): startKey 기준 탐색 + 후대가 AD >= 1000인 경우 포함
      dateFilter =
        relation === 'PREDECESSOR'
          ? { startKey: { lt: anchorStartKey } }
          : {
              OR: [
                { startKey: { gt: anchorStartKey } },
                { startDate: { not: null } },
              ],
            }
      orderBy = [
        { startKey: relation === 'PREDECESSOR' ? ('desc' as const) : ('asc' as const) },
        { startDate: relation === 'PREDECESSOR' ? ('desc' as const) : ('asc' as const) },
      ]
    }
    // 이웃 tenure는 **앵커와 같은 축**만 — 장관·의원은 물론 다른 축 수장도 배제.
    // TITLED는 positionType과 title이 둘 다 같아야 "같은 자리"다.
    const tenureAxisWhere =
      axis.kind === 'TITLED'
        ? {
            positionType: axis.positionType,
            title: axis.title,
            ...(axis.administrationDepartmentId
              ? { administrationDepartmentId: axis.administrationDepartmentId }
              : {}),
            ...(axis.militaryUnitId ? { militaryUnitId: axis.militaryUnitId } : {}),
          }
        : { positionType: axis.kind }
    const [tenureRows, reignRows] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: tenureWhere({ AND: [scopeWhere, tenureAxisWhere, dateFilter] }),
        select: { ...NEIGHBOR_SELECT, positionType: true, title: true },
        orderBy,
        take: NEIGHBOR_OVERFETCH,
      }),
      axis.kind === 'TITLED'
        ? Promise.resolve([])
        : this.prisma.governmentPositionTenure
            .findMany({
              // 재위 = 군주직 재임 행. 축은 여전히 정의의 positionType으로 거른다
              where: reignWhere({ AND: [scopeWhere, reignAxisWhere(axis), dateFilter] }),
              select: { ...NEIGHBOR_SELECT, ordinal: true, regnalName: true },
              orderBy,
              take: NEIGHBOR_OVERFETCH,
            })
    ])
    const candidates: NeighborCandidate[] = []
    for (const row of tenureRows) {
      const candidate = this.toCandidate(row, false, anchorStartKey, relation)
      if (candidate) candidates.push(candidate)
    }
    for (const row of reignRows) {
      const candidate = this.toCandidate(row, true, anchorStartKey, relation)
      if (candidate) candidates.push(candidate)
    }
    return candidates
  }

  private toCandidate(
    row: any,
    isMonarchical: boolean,
    anchorStartKey: number,
    relation: AdjacencyRelation,
  ): NeighborCandidate | null {
    const startYear = signedYearFromStructuredOrDate(
      row.startEra,
      row.startYear,
      row.startDate,
    )
    const startKey = startKeyOfRow(row)
    if (startYear == null || startKey == null) return null
    if (relation === 'PREDECESSOR' && startKey >= anchorStartKey) return null
    if (relation === 'SUCCESSOR' && startKey <= anchorStartKey) return null
    return {
      isMonarchical,
      row,
      personId: row.person.id,
      startIsoDay: startIsoDayOfRow(row),
      startMonthDay: startMonthDayOfRow(row),
      startKey,
      startYear,
      precisionYear: row.startDatePrecision === 'year',
    }
  }

  /**
   * dedup → 정밀도 인지 경계 그룹핑 → 최근접 경계 그룹(동률 전부) 선택.
   * depth=1: 각 방향으로 최근접 경계 하나만(그 경계의 공동군주는 배열로 전부).
   */
  private nearestGroup(
    candidates: NeighborCandidate[],
    relation: AdjacencyRelation,
    context: EntryContext,
  ): { neighbors: AdjacencyNeighborDto[]; omitted: number } {
    // 후대는 앵커보다 먼저 끝난 사람이 될 수 없다 — 앵커 재위 중에 시작해 그 안에서 끝난
    // 동시대 군주(다른 나라·대립왕 등)를 거른다. 끝을 모르면(종료·사망 연도 미상) 남긴다.
    const eligible =
      relation === 'SUCCESSOR'
        ? candidates.filter((candidate) => {
            const knownEnd = knownEndYearOf(candidate.row)
            // 종료가 시작보다 이르게 적힌 행은 시작 연도로 본다(effectiveEndYear와 같은 클램프)
            return (
              knownEnd == null ||
              Math.max(candidate.startYear, knownEnd) >= context.anchorEndYear
            )
          })
        : candidates
    if (eligible.length === 0) return { neighbors: [], omitted: 0 }

    // dedup: 같은 인물·같은 UTC 날짜는 한 번만 — 연결된 정체 범위에서 같은 날 두 왕위에 오른
    // 군주(동군연합)가 선대로 두 번 서지 않게. (재위·재임 이중 입력은 한 테이블이 된 뒤 없다.)
    const byDedup = new Map<string, NeighborCandidate>()
    for (const candidate of eligible) {
      const key = `${candidate.personId}:${candidate.startIsoDay}`
      if (!byDedup.has(key)) byDedup.set(key, candidate)
    }
    const deduped = [...byDedup.values()]

    // 정밀도 인지 경계: 한 연도에 year-precision 후보가 하나라도 있으면 그 연도 전체를
    // '순서 미상' 동률로 묶는다(01-01 관행 채움이 만든 가짜 순서 방지, 검토서 #5).
    const ambiguousYear = new Set<number>()
    for (const candidate of deduped) {
      if (candidate.precisionYear) ambiguousYear.add(candidate.startYear)
    }
    const boundaryKey = (candidate: NeighborCandidate) =>
      ambiguousYear.has(candidate.startYear)
        ? `Y:${candidate.startYear}`
        : `D:${candidate.startIsoDay}`
    const rank = (candidate: NeighborCandidate) =>
      candidate.startYear * 10000 +
      (ambiguousYear.has(candidate.startYear) ? 0 : candidate.startMonthDay)

    // 가까운 순: 선대=내림차순, 후대=오름차순. 동률 안정정렬은 record.id.
    deduped.sort((left, right) => {
      const diff =
        relation === 'PREDECESSOR'
          ? rank(right) - rank(left)
          : rank(left) - rank(right)
      return diff !== 0 ? diff : left.row.id.localeCompare(right.row.id)
    })

    const nearestKey = boundaryKey(deduped[0]!)
    const group = deduped.filter((candidate) => boundaryKey(candidate) === nearestKey)

    // 병리적 동률(같은 경계에 over-fetch 상한 이상 record)만 무성 절단 신호 — 현실엔 거의 없음
    const omitted = group.length >= NEIGHBOR_OVERFETCH ? group.length : 0

    const coBoundary = group.length > 1
    const neighbors = group.map((candidate) =>
      this.toNeighbor(candidate, relation, context, coBoundary),
    )
    return { neighbors, omitted }
  }

  private toNeighbor(
    candidate: NeighborCandidate,
    relation: AdjacencyRelation,
    context: EntryContext,
    coBoundary: boolean,
  ): AdjacencyNeighborDto {
    const neighborEndYear = effectiveEndYear({
      startYear: candidate.startYear,
      endYear: signedYearFromStructuredOrDate(
        candidate.row.endEra,
        candidate.row.endYear,
        candidate.row.endDate,
      ),
      death: deathInfoOf(candidate.row.person),
      nowYear: context.nowYear,
    })
    // 공동/중첩/대립왕 표시 — 경계에서 '엄격'하게 본다. 정상 승계(선대 종료 연도 ==
    // 앵커 시작 연도, 또는 앵커 종료 == 후대 시작)는 겹침이 아니다(연 단위 handover).
    // 선대: 앵커 시작 이후까지 재위했는가(종료 > 앵커 시작). 후대: 앵커 종료 전에
    // 시작했는가(시작 < 앵커 종료). >=/<= 로 보면 모든 정상 승계가 겹침으로 오탐된다.
    const overlapsAnchor =
      relation === 'PREDECESSOR'
        ? neighborEndYear > context.anchorStartYear
        : candidate.startYear < context.anchorEndYear
    return {
      relation,
      person: toPersonDto(candidate.row.person, context.accountId),
      record: toRecordDto(candidate.row, candidate.isMonarchical),
      overlapsAnchor,
      coBoundary,
      // 대상 본인의 다른 재위 단계(복위·공동→단독) — 프론트는 딥링크 비활성
      isSelf: candidate.personId === context.subjectId,
    }
  }
}
