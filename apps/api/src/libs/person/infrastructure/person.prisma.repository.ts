import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  Person,
  MilitaryCareer,
  BusinessCareer,
  AcademicCareer,
  AthleteCareer,
  ReligiousCareer,
  ArtistCareer,
  MediaCareer,
  LegalCareer,
  MedicalCareer,
  PersonEducation,
  PersonAward,
  PersonNicknameType,
  Era,
  MarriageRank,
  MarriageEndReason,
  Prisma,
  GovernmentPositionType,
} from '@prisma/client'
import { PrismaService } from '@prisma/prisma.service'
import { serializeBigInt } from '../../shared/serialize.util'
import {
  doesIntervalOverlapConstituentWindows,
  doesRecordOverlapSignedYear,
  extractRecordPeriodKeys,
  groupConstituentWindowsByMemberId,
  PARTITION_MEMBERSHIP_ROLES,
  resolveConstituentPolityWindows,
} from '../../shared/historical-constituent-rollup'
import {
  resolveCountryScopeOr,
  resolveLinkedHistoricalCountryIds,
  buildCountryScopeOr,
} from '../../country/domain/country-scope.util'
import {
  IPersonRepository,
  CreatePersonData,
  UpdatePersonData,
  DeletedSubResource,
} from '../domain/person.repository'
import { careerItemLabel, educationItemLabel, awardItemLabel } from '../domain/subresource-label.util'
import {
  applyDatePrecision,
  mapStructuredDateInput,
  structuredDateEndKey,
  structuredDateKey,
  toSignedDateString,
} from '../domain/structured-date.util'

/**
 * 연보·국가 소속 날짜 한쪽 → 저장 칸들. ISO(기원전 '-0044-…' 포함)를 구조화 날짜로 읽고,
 * 정밀도가 오면 그 아래 단위를 비운다. DATETIME은 서기 1000~9999만(그 밖은 구조화가 진실).
 */
function structuredDateColumns(
  prefix: 'start' | 'end',
  iso: string | null | undefined,
  precision?: string | null,
): Record<string, unknown> {
  if (!iso) {
    return {
      [`${prefix}Date`]: null,
      [`${prefix}Era`]: null,
      [`${prefix}Year`]: null,
      [`${prefix}Month`]: null,
      [`${prefix}Day`]: null,
    }
  }
  const parsed = applyDatePrecision(mapStructuredDateInput(null, iso), precision)
  return {
    [`${prefix}Date`]: parsed.date,
    [`${prefix}Era`]: parsed.era,
    [`${prefix}Year`]: parsed.year,
    [`${prefix}Month`]: parsed.month,
    [`${prefix}Day`]: parsed.day,
  }
}

type StructuredDateRow = {
  startDate?: Date | null
  startEra?: string | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endDate?: Date | null
  endEra?: string | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
}

/** 응답용 — startDate/endDate를 구조화 날짜에서 만든 부호 날짜 문자열로(없으면 기존 DATETIME) */
function withSignedDates<T extends StructuredDateRow>(row: T): T {
  const signed = (
    prefix: 'start' | 'end',
  ): string | Date | null | undefined => {
    const fromParts = toSignedDateString(
      row[`${prefix}Era`],
      row[`${prefix}Year`],
      row[`${prefix}Month`],
      row[`${prefix}Day`],
    )
    return fromParts ?? row[`${prefix}Date`]
  }
  const rawEras = (row as any)?.regnalEras
  return {
    ...row,
    startDate: signed('start'),
    endDate: signed('end'),
    ...(Array.isArray(rawEras)
      ? { regnalEras: sortRegnalErasChronologically(rawEras) }
      : {}),
  } as T
}

/** 연보 항목에 실어 보내는 관련 사건 요약 필드 */
const PERSON_LIFE_EVENT_LINKED_EVENT_SELECT = {
  id: true,
  title: true,
  startEra: true,
  startYear: true,
  startMonth: true,
  startDay: true,
  startDatePrecision: true,
  startDate: true,
  location: true,
  locationLatitude: true,
  locationLongitude: true,
} as const

/** 인물 응답에 실어 보내는 범용 장소(Place) 정본 요약 필드 */
const PERSON_PLACE_SUMMARY_SELECT = {
  id: true,
  kind: true,
  name: true,
  localName: true,
  modernAddress: true,
  latitude: true,
  longitude: true,
  coordinatePrecision: true,
  googlePlaceId: true,
  defaultZoom: true,
  countryId: true,
  country: { select: { id: true, name: true, isoCode: true } },
} as const

function serializePersonPlaceSummary(place: any) {
  if (!place) return null
  return {
    id: place.id,
    kind: place.kind,
    name: place.name,
    localName: place.localName ?? null,
    modernAddress: place.modernAddress ?? null,
    latitude: place.latitude != null ? Number(place.latitude) : null,
    longitude: place.longitude != null ? Number(place.longitude) : null,
    coordinatePrecision: place.coordinatePrecision ?? null,
    googlePlaceId: place.googlePlaceId ?? null,
    defaultZoom: place.defaultZoom ?? null,
    countryId: place.countryId ?? null,
    countryName: place.country?.name ?? null,
    countryIsoCode: place.country?.isoCode ?? null,
  }
}
import {
  CreateMilitaryCareerDto,
  CreateBusinessCareerDto,
  CreateAcademicCareerDto,
  CreateAthleteCareerDto,
  CreateReligiousCareerDto,
  CreateArtistCareerDto,
  CreateMediaCareerDto,
  CreateLegalCareerDto,
  CreateMedicalCareerDto,
  CreateEducationDto,
  CreatePersonAwardDto,
  CreateGovernmentPositionTenureDto,
  CreateGovernmentPositionDefinitionDto,
  CreateTenureAchievementDto,
  CreateRegnalEraDto,
  CreatePersonLifeEventDto,
  UpdatePersonLifeEventDto,
  UpdateRegnalEraDto,
  UpdateTenureAchievementDto,
  UpdateGovernmentPositionDefinitionDto,
  PersonResponseDto,
  FamilyTreeResponseDto,
  PersonInfographicItemDto,
  MilitaryCareerResponseDto,
  BusinessCareerResponseDto,
  AcademicCareerResponseDto,
  AthleteCareerResponseDto,
  ReligiousCareerResponseDto,
  ArtistCareerResponseDto,
  MediaCareerResponseDto,
  LegalCareerResponseDto,
  MedicalCareerResponseDto,
  PersonEducationResponseDto,
  PersonAwardResponseDto,
  AllCareersResponseDto,
} from '../presentation/dto'
import { edgeFromInput, periodColumnsFromEdges, periodKey, truncateEdge } from '../domain/tenure-period.util'
import {
  MONARCHICAL_TENURE,
  NON_MONARCHICAL_TENURE,
  asOfficeHolding,
  reignWhere,
  sortRegnalErasChronologically,
  splitOfficeHoldings,
  tenureWhere as nonReignWhere,
} from './office-holding.query'

/** 재임·행정부 등 nested person에 이름 표시 순서용 국가 필드 포함 */
const PERSON_INCLUDE_COUNTRY_FOR_NAME: Prisma.PersonInclude = {
  country: {
    select: {
      id: true,
      name: true,
      flagEmoji: true,
      isoCode: true,
      defaultNameDisplayOrder: true,
    },
  },
}

/**
 * 출생이 역사적 국가(BIRTH_PLACE)만 있고 Person.countryId는 비어 있는 경우가 많음.
 * 이때도 연결된 현대 국가의 defaultNameDisplayOrder를 쓰려면 affiliation·historical→modern 조인 필요.
 */
const PERSON_INCLUDE_AFFILIATIONS_FOR_NAME: Prisma.PersonCountryAffiliationInclude =
  {
    country: {
      select: {
        id: true,
        name: true,
        flagEmoji: true,
        isoCode: true,
        defaultNameDisplayOrder: true,
      },
    },
    historicalCountry: {
      include: {
        modernConnections: {
          take: 1,
          include: {
            modernCountry: {
              select: {
                id: true,
                name: true,
                flagEmoji: true,
                isoCode: true,
                defaultNameDisplayOrder: true,
              },
            },
          },
        },
      },
    },
  }

/**
 * 인물 주 국적이 역사(과거) 국가일 때의 first-class FK(Person.historicalCountry) include.
 * HistoricalCountry는 include(전체 스칼라: id·name·thumbnailUrl 등) + 연결 현대국가(modernConnections[0])로
 * flagEmoji·isoCode·defaultNameDisplayOrder·배지 라우팅용 modernCountryId를 주입한다.
 * resolveCountryBlockForName / getEffectiveBirthCountryId가 이 관계를 읽으므로
 * mapToPersonResponse를 통과하는 모든 include에 spread해야 한다(누락 시 역사국가 표기 소실).
 */
const PERSON_HISTORICAL_COUNTRY_FOR_NAME = {
  historicalCountry: {
    include: {
      modernConnections: {
        take: 1,
        include: {
          modernCountry: {
            select: {
              id: true,
              name: true,
              flagEmoji: true,
              isoCode: true,
              defaultNameDisplayOrder: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.PersonInclude

/**
 * 인물 카드(목록·스트립·묶음 멤버 등) 공통 include.
 * mapToPersonResponse가 기대하는 국가/가문/직업/출생·사망지/재임/재위를 한 벌로 로드.
 */
const PERSON_CARD_INCLUDE = {
  countryAffiliations: {
    include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
  },
  country: {
    select: {
      id: true,
      name: true,
      flagEmoji: true,
      isoCode: true,
      defaultNameDisplayOrder: true,
    },
  },
  ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
  dynasty: { select: { id: true, name: true } },
  job: { select: { id: true, title: true } },
  birthCity: { select: { id: true, name: true, latitude: true, longitude: true } },
  deathCity: { select: { id: true, name: true, latitude: true, longitude: true } },
  birthAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
  deathAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
  birthPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
  deathPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
  burialPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
  // 재위·재임이 한 테이블 — 한 번에 읽고 매퍼(splitOfficeHoldings)가 군주직 여부로 가른다.
  // Prisma는 같은 관계를 두 번 include할 수 없어 where로 나눠 읽을 수 없다.
  GovernmentTenures: {
    select: {
      id: true,
      positionType: true,
      title: true,
      rankTitle: true,
      startDate: true,
      startDatePrecision: true,
      startEra: true,
      startYear: true,
      startMonth: true,
      startDay: true,
      endDate: true,
      endEra: true,
      endYear: true,
      endMonth: true,
      endDay: true,
      notes: true,
      regnalName: true,
      administrationDepartment: {
        select: { id: true, name: true, abbreviation: true },
      },
      militaryUnit: {
        select: { id: true, name: true, abbreviation: true, unitType: true },
      },
      positionDefinition: {
        select: {
          id: true,
          title: true,
          positionType: true,
          isMonarchical: true,
          category: { select: { id: true, name: true, nameEn: true } },
          organization: { select: { id: true, name: true } },
        },
      },
      country: { select: { id: true, name: true } },
      historicalCountry: { select: { id: true, name: true } },
    },
    orderBy: [{ startKey: 'desc' as const }, { startDate: 'desc' as const }],
  },
} satisfies Prisma.PersonInclude

/**
 * 인물 인포그래픽 목록(경량) 전용 include.
 * mapToPersonInfographicItem이 쓰는 만큼만 로드 — PERSON_CARD_INCLUDE 대비 job/도시/행정구역을 빼고
 * 재임은 분류에 필요한 4개 필드(startDate·positionType·title·positionDefinition title/type)로 축소.
 * countryAffiliations는 서버측 국가명 해석(resolveCountryBlockForName)에 필요해 그대로 로드하되, 응답에는 펼치지 않는다.
 */
const PERSON_INFOGRAPHIC_INCLUDE = {
  countryAffiliations: {
    include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
  },
  country: {
    select: {
      id: true,
      name: true,
      flagEmoji: true,
      isoCode: true,
      defaultNameDisplayOrder: true,
    },
  },
  ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
  dynasty: { select: { name: true } },
  job: { select: { title: true } },
  GovernmentTenures: {
    select: {
      startDate: true,
      startEra: true,
      startYear: true,
      endDate: true,
      endEra: true,
      endYear: true,
      positionType: true,
      title: true,
      notes: true,
      regnalName: true,
      positionDefinition: {
        select: { title: true, positionType: true, isMonarchical: true },
      },
    },
    orderBy: [{ startKey: 'desc' as const }, { startDate: 'desc' as const }],
  },
  militaryCareers: { select: { id: true }, take: 1 },
  MilitaryUnitCommander: { select: { id: true }, take: 1 },
  /* 당직(LEADERSHIP) 한 건이라도 — 정치 경력 힌트 */
  politicalPartyMemberships: { where: { roleCategory: 'LEADERSHIP' as const }, select: { id: true }, take: 1 },
  electionCandidacies: { select: { id: true }, take: 1 },
  artistCareers: { select: { id: true }, take: 1 },
  mediaCareers: { select: { id: true }, take: 1 },
  medicalCareers: { select: { id: true }, take: 1 },
  religiousCareers: { select: { id: true }, take: 1 },
  academicCareers: {
    select: { department: true, researchField: true },
    take: 3,
  },
} satisfies Prisma.PersonInclude

/** 재임 업적 목록 — 사건(Event) 정본 포함 */
const TENURE_ACHIEVEMENTS_INCLUDE = {
  orderBy: [{ orderNum: 'asc' as const }, { startDate: 'asc' as const }],
  include: {
    event: {
      select: {
        id: true,
        title: true,
        description: true,
        startDate: true,
        endDate: true,
        deletedAt: true,
      },
    },
  },
}

/**
 * `select` 컨텍스트(인물 상세 findByIdWithRelations)에서 재임·재위 업적을 함께 내려주기 위한 셀렉트.
 * TENURE_ACHIEVEMENTS_INCLUDE와 동일한 데이터를 select 형태로 노출 — 인물 상세 카드에서 업적 열람·관리에 사용.
 */
const TENURE_ACHIEVEMENTS_SELECT = {
  orderBy: [{ orderNum: 'asc' as const }, { startDate: 'asc' as const }],
  select: {
    id: true,
    title: true,
    description: true,
    startDate: true,
    endDate: true,
    orderNum: true,
    showOnEventsPage: true,
    eventId: true,
    event: {
      select: {
        id: true,
        title: true,
        startDate: true,
        endDate: true,
        deletedAt: true,
      },
    },
  },
}

/** 재임의 구체 직함 — 비었거나 정의 이름과 같으면 저장하지 않는다(정의 이름이 표시된다) */
/**
 * 재임 쓰기 실패를 사용자 말로 — DB가 지키는 규칙
 * - 유일성 uq_gov_tenure_polity_def_ordinal: 같은 정치체·직위에 같은 대수·기수는 한 사람
 * - 유일성 election_candidacy_id: 선거 출마 기록 하나는 재임 하나에만
 * - CHECK chk_gov_tenure_period_order: 종료는 시작보다 앞설 수 없다
 * 대수 충돌은 호출부가 누가 그 대수를 가졌는지 찾아 `ordinalConflictMessage`로 넘긴다(없으면 일반 문구).
 */
function translateTenureWriteError(error: unknown, ordinalConflictMessage?: string | null): never {
  if (isTenureOrdinalConflict(error)) {
    throw new ConflictException(
      ordinalConflictMessage || '같은 국가·직위에 같은 대수(기수)의 재임이 이미 있습니다 — 대수나 기수를 확인하세요',
    )
  }
  const code = (error as { code?: string })?.code
  const message = String((error as { message?: string })?.message ?? '')
  if (code === 'P2002') {
    if (tenureUniqueTarget(error).includes('election_candidacy')) {
      throw new ConflictException('이미 다른 재임 기록에 연결된 선거 출마 기록입니다.')
    }
    throw new ConflictException('같은 내용의 재임 기록이 이미 있습니다.')
  }
  if (message.includes('chk_gov_tenure_period_order')) {
    throw new BadRequestException('종료일이 시작일보다 앞섭니다')
  }
  throw error
}

/** P2002의 대상(인덱스 이름 또는 칼럼 목록)을 한 문자열로 — MySQL은 인덱스 이름, 그 밖은 칼럼 배열 */
function tenureUniqueTarget(error: unknown): string {
  const target = (error as { meta?: { target?: unknown } })?.meta?.target
  return Array.isArray(target) ? target.join(',') : String(target ?? '')
}

function isTenureOrdinalConflict(error: unknown): boolean {
  const code = (error as { code?: string })?.code
  const message = String((error as { message?: string })?.message ?? '')
  if (message.includes('uq_gov_tenure_polity_def_ordinal')) return true
  if (code !== 'P2002') return false
  const target = tenureUniqueTarget(error)
  // 대상을 모르면(빈 값) 이 테이블의 실질 유일성은 대수뿐이라 대수 충돌로 본다
  return !target || target.includes('ordinal') || target.includes('polity')
}

/** 기간 끝 하나를 짧게 — 기원전은 '기원전 N', 서기는 숫자만 */
function tenureEdgeYearLabel(era: string | null | undefined, year: number | null | undefined): string {
  if (year == null) return ''
  return era === 'BC' ? `기원전 ${year}` : String(year)
}

/** 대수 충돌 안내 — "「러시아 황제」 제18대는 이미 니콜라이 2세(1894–1917) 기록에 있습니다 — …" */
function buildTenureOrdinalConflictMessage(args: {
  definitionTitle: string | null
  ordinal: number | null
  subTermNumber: number | null
  holder: {
    personId: string
    personName: string | null
    title: string | null
    startEra: string | null
    startYear: number | null
    endEra: string | null
    endYear: number | null
  } | null
  personId: string | null
}): string | null {
  const { definitionTitle, ordinal, subTermNumber, holder, personId } = args
  if (ordinal == null || !holder) return null
  const positionLabel = holder.title || definitionTitle || '이 직위'
  const ordinalLabel = `제${ordinal}대${subTermNumber ? ` ${subTermNumber}기` : ''}`
  const start = tenureEdgeYearLabel(holder.startEra, holder.startYear)
  const end = tenureEdgeYearLabel(holder.endEra, holder.endYear)
  const period = start ? `(${start}${end && end !== start ? `–${end}` : start && !end ? '–' : ''})` : ''
  if (personId && holder.personId === personId) {
    return `이 인물에게 이미 「${positionLabel}」 ${ordinalLabel}${period} 기록이 있습니다 — 중복 등록인지 확인하세요`
  }
  const holderName = holder.personName || '다른 인물'
  return `「${positionLabel}」 ${ordinalLabel}는 이미 ${holderName}${period}의 기록입니다 — 대수(기수)를 바꾸거나 비워 두세요`
}

function specificTitle(title: string | null | undefined, definitionTitle: string): string | null {
  const trimmed = typeof title === 'string' ? title.trim() : ''
  return trimmed && trimmed !== definitionTitle ? trimmed : null
}

/**
 * 인물의 대표 왕호 — 가장 최근 재위(배열 첫 행)의 왕호.
 * 왕호는 사람이 아니라 재위의 속성이라(제임스 6세/1세) 인물에 저장하지 않고 여기서 파생한다.
 */
function representativeRegnalName(reigns: any[] | null | undefined): string | null {
  const first = Array.isArray(reigns) ? reigns[0] : null
  const stored = typeof first?.regnalName === 'string' ? first.regnalName.trim() : ''
  return stored || null
}

/** 업적 응답의 부모 재임 — 재위·재임 같은 include, 군주직 판정용 isMonarchical 포함 */
const ACHIEVEMENT_PARENT_TENURE_INCLUDE = {
  person: {
    select: { id: true, name: true, surname: true, middleName: true, nameDisplayOrder: true },
  },
  country: {
    select: { id: true, name: true, flagEmoji: true, defaultNameDisplayOrder: true },
  },
  historicalCountry: { select: { id: true, name: true } },
  cabinet: { select: { id: true, name: true } },
  positionDefinition: {
    select: {
      title: true,
      isMonarchical: true,
      category: { select: { id: true, name: true, nameEn: true } },
      organization: { select: { id: true, name: true } },
    },
  },
} as const

/** 업적 행 — 부모 재임을 직위 보유 모양(isMonarchical)으로 변환하고 소프트 삭제된 사건은 제외 */
function withOfficeHoldingParent<
  T extends { tenure?: any; event?: any; eventId?: string | null },
>(row: T): T {
  const activeEvent =
    row.event && row.event.deletedAt == null ? row.event : null
  return {
    ...row,
    ...(row.event !== undefined
      ? { event: activeEvent, eventId: activeEvent ? row.eventId : null }
      : {}),
    tenure: row.tenure ? asOfficeHolding(row.tenure) : row.tenure,
  }
}

/** 연대표(역대 수반) 행 — 재위·재임 같은 모양. 재위는 직함 칸이 비어 있으면 정의 직함(한·영)으로 채운다 */
function asChronologyRow<T extends Record<string, any>>(row: T) {
  const holding = asOfficeHolding(row)
  if (!holding.isMonarchical) return holding
  return {
    ...holding,
    title: holding.title || (row.positionDefinition?.title ?? null),
    titleEn: holding.titleEn || (row.positionDefinition?.titleEn ?? null),
  }
}

/** 인물 상세의 재위 목록 select — 재임 테이블 군주직 행 (대수 = ordinal) */
const PERSON_DETAIL_REIGN_SELECT = {
  id: true,
  positionType: true,
  title: true,
  titleEn: true,
  showPositionInfo: true,
  startDate: true,
  endDate: true,
  notes: true,
  regnalName: true,
  ordinal: true, // 대수 — 예전 재위의 대수 칸
  subTermNumber: true,
  dynastyOrdinal: true,
  appointmentMethod: true,
  appointmentDetail: true,
  startDatePrecision: true,
  // 구조화 재위 기간 — BC·고대·연단위 재위는 startDate/endDate가 NULL이라
  // 이 축이 유일 진실(사건 목록의 군주 재위 표시가 사용).
  startEra: true,
  startYear: true,
  startMonth: true,
  startDay: true,
  endEra: true,
  endYear: true,
  endMonth: true,
  endDay: true,
  accessionEventId: true,
  accessionEvent: { select: { id: true, title: true, deletedAt: true } },
  endReason: true,
  endReasonDetail: true,
  positionDefinition: {
    select: { id: true, title: true, isGeneric: true },
  },
  country: { select: { id: true, name: true } },
  historicalCountry: { select: { id: true, name: true } },
  achievements: TENURE_ACHIEVEMENTS_SELECT,
} satisfies Prisma.GovernmentPositionTenureSelect


/** 수반 재임의 연호·시대명 (일본 연호, 유럽식 재위 시대명 등) */
const REGNAL_ERAS_ORDER = {
  orderBy: { startYear: 'asc' as const },
}

/**
 * Prisma 기반 인물 Repository 구현체
 */
/** 경력·학력 날짜를 어디까지 아는가 — 'year' | 'month' | 'day', null=이전 기록(전체 날짜) */
interface CareerDatePrecisions {
  startDatePrecision?: string | null
  endDatePrecision?: string | null
}

@Injectable()
export class PersonPrismaRepository implements IPersonRepository {
  constructor(private readonly prisma: PrismaService) {}

  private readonly LINKAGE_GROUP_EVENT_SELECT = {
    id: true,
    label: true,
    eventId: true,
    event: { select: { id: true, title: true } },
  } as const

  /**
   * 인물 create/update 시 FK 필드 정리.
   * 빈 문자열('')·undefined인 FK는 객체에서 제거해 Prisma에 전달하지 않음 → country_id 등 FK 위반 방지.
   * null은 '명시적 해제'이므로 그대로 통과시켜 Prisma가 NULL로 지우게 한다 (undefined = 변경 없음).
   */
  /**
   * PersonPlace 컬렉션과 Person 본체의 대표 장소 캐시(birthPlaceId / deathPlaceId / burialPlaceId /
   * *HistoricalLabel / *PlaceText)를 단일 트랜잭션 내에서 원자적으로 동기화한다.
   */
  private async syncPersonPlacesInTx(
    tx: Prisma.TransactionClient,
    personId: string,
    personPlaces: CreatePersonData['personPlaces'],
    scalarInput: Record<string, unknown>,
  ): Promise<void> {
    if (personPlaces !== undefined) {
      await tx.personPlace.deleteMany({ where: { personId } })
      const validRows = personPlaces
        .filter((item) => item.placeId || item.historicalLabel?.trim() || item.note?.trim())
        .map((item, idx) => ({
          personId,
          role: item.role as any,
          placeId: item.placeId || null,
          historicalLabel: item.historicalLabel?.trim() || null,
          countryId: item.countryId || null,
          historicalCountryId: item.historicalCountryId || null,
          estimateRole: (item.estimateRole ?? 'PREFERRED') as any,
          certainty: (item.certainty ?? 'CERTAIN') as any,
          note: item.note?.trim() || null,
          sortOrder: item.sortOrder ?? idx,
        }))

      if (validRows.length > 0) {
        await tx.personPlace.createMany({ data: validRows })
      }

      const pickPreferred = (role: 'BIRTH' | 'DEATH' | 'BURIAL') =>
        validRows.find((r) => r.role === role && r.estimateRole === 'PREFERRED') ??
        validRows.find((r) => r.role === role) ??
        null

      const prefBirth = pickPreferred('BIRTH')
      const prefDeath = pickPreferred('DEATH')
      const prefBurial = pickPreferred('BURIAL')

      const placeIds = [prefBirth?.placeId, prefDeath?.placeId, prefBurial?.placeId].filter(
        Boolean,
      ) as string[]
      const placeNameById = new Map<string, string>()
      if (placeIds.length > 0) {
        const placeRows = await tx.place.findMany({
          where: { id: { in: placeIds } },
          select: { id: true, name: true },
        })
        for (const p of placeRows) placeNameById.set(p.id, p.name)
      }

      const birthTextFallback =
        prefBirth?.historicalLabel ??
        (prefBirth?.placeId ? placeNameById.get(prefBirth.placeId) ?? null : null)
      const deathTextFallback =
        prefDeath?.historicalLabel ??
        (prefDeath?.placeId ? placeNameById.get(prefDeath.placeId) ?? null : null)

      await tx.person.update({
        where: { id: personId },
        data: {
          birthPlaceId: prefBirth?.placeId ?? null,
          birthPlaceHistoricalLabel: prefBirth?.historicalLabel ?? null,
          birthPlaceText: birthTextFallback,
          deathPlaceId: prefDeath?.placeId ?? null,
          deathPlaceHistoricalLabel: prefDeath?.historicalLabel ?? null,
          deathPlaceText: deathTextFallback,
          burialPlaceId: prefBurial?.placeId ?? null,
          burialPlaceHistoricalLabel: prefBurial?.historicalLabel ?? null,
        },
      })
      return
    }

    // 스칼라 캐시 필드만 단독 전송된 경우(하위 호환·부분 수정) 대응하는 PREFERRED 행도 함께 맞춰준다.
    const roleSpecs: Array<{
      role: 'BIRTH' | 'DEATH' | 'BURIAL'
      placeIdKey: string
      labelKey: string
      legacyTextKey?: string
    }> = [
      {
        role: 'BIRTH',
        placeIdKey: 'birthPlaceId',
        labelKey: 'birthPlaceHistoricalLabel',
        legacyTextKey: 'birthPlaceText',
      },
      {
        role: 'DEATH',
        placeIdKey: 'deathPlaceId',
        labelKey: 'deathPlaceHistoricalLabel',
        legacyTextKey: 'deathPlaceText',
      },
      {
        role: 'BURIAL',
        placeIdKey: 'burialPlaceId',
        labelKey: 'burialPlaceHistoricalLabel',
      },
    ]

    for (const spec of roleSpecs) {
      const touched =
        spec.placeIdKey in scalarInput ||
        spec.labelKey in scalarInput ||
        (spec.legacyTextKey ? spec.legacyTextKey in scalarInput : false)
      if (!touched) continue

      const currentPerson = await tx.person.findUnique({
        where: { id: personId },
        select: {
          birthPlaceId: true,
          birthPlaceHistoricalLabel: true,
          birthPlaceText: true,
          deathPlaceId: true,
          deathPlaceHistoricalLabel: true,
          deathPlaceText: true,
          burialPlaceId: true,
          burialPlaceHistoricalLabel: true,
        },
      })
      if (!currentPerson) continue

      const effPlaceId = (currentPerson as any)[spec.placeIdKey] as string | null
      const effLabel =
        ((currentPerson as any)[spec.labelKey] as string | null) ??
        (spec.legacyTextKey ? ((currentPerson as any)[spec.legacyTextKey] as string | null) : null)

      const existingPref = await tx.personPlace.findFirst({
        where: { personId, role: spec.role as any, estimateRole: 'PREFERRED' as any },
        select: { id: true },
      })

      if (!effPlaceId && !effLabel) {
        if (existingPref) {
          await tx.personPlace.delete({ where: { id: existingPref.id } })
        }
      } else if (existingPref) {
        await tx.personPlace.update({
          where: { id: existingPref.id },
          data: {
            placeId: effPlaceId,
            historicalLabel: effLabel,
          },
        })
      } else {
        await tx.personPlace.create({
          data: {
            personId,
            role: spec.role as any,
            placeId: effPlaceId,
            historicalLabel: effLabel,
            estimateRole: 'PREFERRED' as any,
            certainty: 'CERTAIN' as any,
            sortOrder: 0,
          },
        })
      }
    }
  }

  private sanitizePersonFkFields<T extends CreatePersonData | UpdatePersonData>(data: T): T {
    const fkKeys = [
      'countryId',
      'historicalCountryId',
      'birthCityId',
      'deathCityId',
      'birthAdminDivisionId',
      'deathAdminDivisionId',
      'birthPlaceId',
      'deathPlaceId',
      'burialPlaceId',
      'dynastyId',
      'religionId',
      'denominationId',
      'fatherId',
      'motherId',
      'adoptiveFatherId',
      'adoptiveMotherId',
    ] as const
    const out = { ...data } as T & Record<string, unknown>
    for (const key of fkKeys) {
      const v = out[key]
      if (v === '' || v === undefined) delete out[key]
    }
    return out as T
  }

  /**
   * 응답용 effective 국가 ID: first-class FK 우선(역사>현대), 다음 CITIZENSHIP priority=0 슬롯 폴백,
   * 마지막으로 BIRTH_PLACE 소속. 슬롯 폴백은 미백필/롤백 데이터(F6) 대비 — 백필 검증 후 제거 가능.
   */
  private getEffectiveBirthCountryId(person: any): string | null {
    if (person.historicalCountryId) return person.historicalCountryId
    if (person.countryId) return person.countryId
    const affiliations = person.countryAffiliations as Array<{ affiliationType: string; priority?: number | null; historicalCountryId?: string | null; countryId?: string | null }> | undefined
    const main = affiliations
      ?.filter((a) => String(a.affiliationType) === 'CITIZENSHIP')
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))[0]
    if (main?.historicalCountryId) return main.historicalCountryId
    if (main?.countryId) return main.countryId
    const birth = affiliations?.find((a) => String(a.affiliationType) === 'BIRTH_PLACE')
    return birth?.historicalCountryId ?? birth?.countryId ?? null
  }

  /**
   * 이름 표시 순서·배지용 country 블록.
   * 우선순위: 1) person.historicalCountry FK(first-class) 2) person.country FK(현대)
   *          3) CITIZENSHIP priority=0 슬롯 폴백(F6, 미백필/롤백 대비) 4) BIRTH_PLACE 소속.
   * isHistorical/modernCountryId: 역사/현대 축 판별과 연결 현대국가 참조용.
   *   배지 내비게이션은 이 값을 쓰지 않는다 — /country/:id 셸이 역사국가 id도 그대로
   *   resolve하므로 프론트는 축과 무관하게 countryDetail(country.id)로 이동한다.
   * HistoricalCountry엔 flag/iso/defaultNameDisplayOrder가 없어 연결 현대국가에서 주입.
   */
  private resolveCountryBlockForName(person: any): {
    id: string
    name: string
    flagEmoji: string | null
    isoCode: string | null
    defaultNameDisplayOrder: string | null
    isHistorical: boolean
    modernCountryId: string | null
    thumbnailUrl: string | null
  } | null {
    type ModernCountry = { id: string; name: string; flagEmoji: string | null; isoCode: string | null; defaultNameDisplayOrder: string | null; thumbnailUrl?: string | null }
    type HistoricalCountryBlock = { id: string; name: string; thumbnailUrl?: string | null; modernConnections?: Array<{ modernCountry: ModernCountry }> }
    type AffiliationEntry = {
      affiliationType: string
      priority?: number | null
      country?: ModernCountry | null
      historicalCountry?: HistoricalCountryBlock | null
    }
    const fromHistorical = (hc: HistoricalCountryBlock) => {
      const mc = hc.modernConnections?.[0]?.modernCountry
      return {
        id: hc.id,
        name: hc.name,
        flagEmoji: mc?.flagEmoji ?? null,
        isoCode: mc?.isoCode ?? null,
        defaultNameDisplayOrder: mc?.defaultNameDisplayOrder ?? null,
        isHistorical: true,
        modernCountryId: mc?.id ?? null,
        thumbnailUrl: hc.thumbnailUrl ?? null,
      }
    }
    const fromModern = (c: ModernCountry) => ({
      id: c.id,
      name: c.name,
      flagEmoji: c.flagEmoji ?? null,
      isoCode: c.isoCode ?? null,
      defaultNameDisplayOrder: c.defaultNameDisplayOrder ?? null,
      isHistorical: false,
      modernCountryId: c.id,
      thumbnailUrl: c.thumbnailUrl ?? null,
    })

    // 1. first-class FK 우선 (역사 > 현대)
    if (person.historicalCountry != null) return fromHistorical(person.historicalCountry as HistoricalCountryBlock)
    if (person.country != null) return fromModern(person.country as ModernCountry)

    const affiliations = person.countryAffiliations as AffiliationEntry[] | undefined

    // 2. CITIZENSHIP priority=0 슬롯 폴백 (F6)
    const main = affiliations
      ?.filter((a) => String(a.affiliationType) === 'CITIZENSHIP')
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))[0]
    if (main?.historicalCountry != null) return fromHistorical(main.historicalCountry)
    if (main?.country != null) return fromModern(main.country)

    // 3. BIRTH_PLACE 소속
    const birth = affiliations?.find((a) => String(a.affiliationType) === 'BIRTH_PLACE')
    if (birth?.country != null) return fromModern(birth.country)
    if (birth?.historicalCountry != null) return fromHistorical(birth.historicalCountry)
    return null
  }

  /**
   * Prisma Person을 PersonResponseDto로 변환
   */
  private mapToPersonResponse(rawPerson: any): PersonResponseDto {
    // 재위·재임이 한 테이블 — 군주직 여부로 예전 두 목록(governmentTenures / sovereignReigns)으로 가른다
    const person = splitOfficeHoldings(rawPerson)
    // BigInt와 Date를 안전하게 변환

    return {
      id: person.id,
      name: person.name,
      surname: person.surname,
      middleName: person.middleName ?? null,
      nameDisplayOrder: person.nameDisplayOrder ?? null,
      originalName: person.originalName ?? null,
      surnameMeaning: person.surnameMeaning ?? null,
      nameMeaning: person.nameMeaning ?? null,
      middleNameMeaning: person.middleNameMeaning ?? null,
      birthEra: person.birthEra as any,
      // birthDate는 controller에서 `new Date("YYYY-MM-DD")` = UTC 자정으로 저장하므로
      // 로컬 getter(getDate 등)로 읽으면 런타임 TZ가 UTC보다 뒤일 때 하루가 밀린다(-1일).
      // 저장과 동일하게 UTC getter로 읽어 입력한 날짜를 그대로 복원한다.
      birthYear: person.birthDate ? person.birthDate.getUTCFullYear() : null,
      // 정밀도(precision)가 'year'/'month'면 buildUtcDateFromParts가 채운 01-01의 월·일을 되돌린다(null).
      // '연도만 앎'이 1월1일로 둔갑하는 손실 차단. 레거시(precision NULL)는 출처불명이라 현행대로 노출(소급 판정 금지).
      birthMonth:
        person.birthDate && (person as any).birthDatePrecision !== 'year'
          ? person.birthDate.getUTCMonth() + 1
          : null,
      birthDay:
        person.birthDate &&
        (person as any).birthDatePrecision !== 'year' &&
        (person as any).birthDatePrecision !== 'month'
          ? person.birthDate.getUTCDate()
          : null,
      birthDatePrecision: (person as any).birthDatePrecision ?? null,
      deathEra: person.deathEra as any,
      deathYear: person.deathDate ? person.deathDate.getUTCFullYear() : null,
      deathMonth:
        person.deathDate && (person as any).deathDatePrecision !== 'year'
          ? person.deathDate.getUTCMonth() + 1
          : null,
      deathDay:
        person.deathDate &&
        (person as any).deathDatePrecision !== 'year' &&
        (person as any).deathDatePrecision !== 'month'
          ? person.deathDate.getUTCDate()
          : null,
      deathDatePrecision: (person as any).deathDatePrecision ?? null,
      gender: person.gender,
      biography: person.biography,
      profileImageUrl: person.profileImageUrl,
      // 왕/군주 관련 필드
      // 대표 왕호 — 저장 칸이 아니라 재위 기록에서 파생(왕호는 재위의 속성)
      regnalName: representativeRegnalName((person as any).sovereignReigns),
      // 관계
      dynastyId: person.dynastyId,
      dynasty:
        person.dynasty != null
          ? { id: person.dynasty.id, name: person.dynasty.name }
          : null,
      religionId: person.religionId,
      religion: person.religion != null ? { id: person.religion.id, name: person.religion.name } : null,
      denominationId: person.denominationId,
      denomination: person.denomination != null ? { id: person.denomination.id, name: person.denomination.name } : null,
      fatherId: person.fatherId,
      motherId: person.motherId,
      adoptiveFatherId: (person as any).adoptiveFatherId ?? null,
      adoptiveMotherId: (person as any).adoptiveMotherId ?? null,
      illegitimate: Boolean(person.illegitimate),
      birthOrder: (person as any).birthOrder ?? null,
      genderBirthOrder: (person as any).genderBirthOrder ?? null,
      countryId: this.getEffectiveBirthCountryId(person),
      historicalCountryId: person.historicalCountryId ?? null,
      country: this.resolveCountryBlockForName(person),
      birthCityId: person.birthCityId ?? null,
      deathCityId: person.deathCityId ?? null,
      birthAdminDivisionId: person.birthAdminDivisionId ?? null,
      deathAdminDivisionId: person.deathAdminDivisionId ?? null,
      birthPlaceText: person.birthPlaceText ?? null,
      deathPlaceText: person.deathPlaceText ?? null,
      birthPlaceId: (person as any).birthPlaceId ?? null,
      deathPlaceId: (person as any).deathPlaceId ?? null,
      burialPlaceId: (person as any).burialPlaceId ?? null,
      birthPlaceHistoricalLabel: (person as any).birthPlaceHistoricalLabel ?? null,
      deathPlaceHistoricalLabel: (person as any).deathPlaceHistoricalLabel ?? null,
      burialPlaceHistoricalLabel: (person as any).burialPlaceHistoricalLabel ?? null,
      burialNote: (person as any).burialNote ?? null,
      birthCity: person.birthCity
        ? {
            id: person.birthCity.id,
            name: person.birthCity.name,
            latitude: person.birthCity.latitude != null ? Number(person.birthCity.latitude) : null,
            longitude: person.birthCity.longitude != null ? Number(person.birthCity.longitude) : null,
          }
        : null,
      deathCity: person.deathCity
        ? {
            id: person.deathCity.id,
            name: person.deathCity.name,
            latitude: person.deathCity.latitude != null ? Number(person.deathCity.latitude) : null,
            longitude: person.deathCity.longitude != null ? Number(person.deathCity.longitude) : null,
          }
        : null,
      birthAdminDivision: person.birthAdminDivision
        ? {
            id: person.birthAdminDivision.id,
            name: person.birthAdminDivision.name,
            centerLat: person.birthAdminDivision.centerLat != null ? Number(person.birthAdminDivision.centerLat) : null,
            centerLng: person.birthAdminDivision.centerLng != null ? Number(person.birthAdminDivision.centerLng) : null,
          }
        : null,
      deathAdminDivision: person.deathAdminDivision
        ? {
            id: person.deathAdminDivision.id,
            name: person.deathAdminDivision.name,
            centerLat: person.deathAdminDivision.centerLat != null ? Number(person.deathAdminDivision.centerLat) : null,
            centerLng: person.deathAdminDivision.centerLng != null ? Number(person.deathAdminDivision.centerLng) : null,
          }
        : null,
      birthPlace: serializePersonPlaceSummary((person as any).birthPlace),
      deathPlace: serializePersonPlaceSummary((person as any).deathPlace),
      burialPlace: serializePersonPlaceSummary((person as any).burialPlace),
      places: Array.isArray((person as any).places)
        ? (person as any).places.map((pp: any) => ({
            id: pp.id,
            role: pp.role,
            placeId: pp.placeId ?? null,
            historicalLabel: pp.historicalLabel ?? null,
            countryId: pp.countryId ?? null,
            historicalCountryId: pp.historicalCountryId ?? null,
            estimateRole: pp.estimateRole,
            certainty: pp.certainty,
            note: pp.note ?? null,
            sortOrder: pp.sortOrder ?? 0,
            place: serializePersonPlaceSummary(pp.place),
            country: pp.country ?? null,
            historicalCountry: pp.historicalCountry ?? null,
          }))
        : undefined,
      showLifespanOnEventList: person.showLifespanOnEventList,
      isBirthDateUnknown: person.isBirthDateUnknown ?? false,
      isBirthDateApproximate: (person as any).isBirthDateApproximate ?? false,
      birthNote: (person as any).birthNote ?? null,
      isDeathDateUnknown: person.isDeathDateUnknown ?? false,
      isDeathDateApproximate: (person as any).isDeathDateApproximate ?? false,
      deathType: (person as any).deathType ?? null,
      deathCause: (person as any).deathCause ?? null,
      deathNote: (person as any).deathNote ?? null,
      isAlive: person.isAlive ?? false,
      // 활동시기(floruit) — 생몰 전면 미상 인물의 활동 연대(생몰 폴백)
      floruitStartYear: (person as any).floruitStartYear ?? null,
      floruitEndYear: (person as any).floruitEndYear ?? null,
      floruitEra: (person as any).floruitEra ?? null,
      influence: (person as any).influence ?? null,
      // 정부 직위 재임 기록
      governmentTenures: person.GovernmentTenures ? serializeBigInt(person.GovernmentTenures) : undefined,
      sovereignReigns: person.sovereignReigns ? serializeBigInt(person.sovereignReigns) : undefined,
      lifeEvents: (person as any).lifeEvents ? serializeBigInt((person as any).lifeEvents) : undefined,
      createdAt: person.createdAt.toISOString(),
      updatedAt: person.updatedAt.toISOString(),
      accountId: person.accountId ?? undefined,
    }
  }

  /**
   * Prisma Person을 인포그래픽 목록(경량) DTO로 변환.
   * 국가명은 mapToPersonResponse와 동일하게 resolveCountryBlockForName으로 해석(동작 일치),
   * regnalName 폴백(재위 notes에서 왕명 파싱)도 동일 규칙 유지.
   */
  private mapToPersonInfographicItem(rawPerson: any): PersonInfographicItemDto {
    const person = splitOfficeHoldings(rawPerson)
    const countryBlock = this.resolveCountryBlockForName(person)
    const regnalName = representativeRegnalName(person.sovereignReigns)

    // 군주 재위(sovereignReigns)와 일반 관직 재임(GovernmentTenures)을 함께 담아
    // 군주 직함(primaryTitle)과 재위 시작연도(activityYear)가 유실되지 않게 한다.
    const allHoldings = [
      ...(person.sovereignReigns ?? []),
      ...(person.GovernmentTenures ?? []),
    ]

    const academicRows: Array<{
      department?: string | null
      researchField?: string | null
    }> = person.academicCareers ?? []
    const researchText = academicRows
      .flatMap((row) => [row.department, row.researchField])
      .filter((v): v is string => !!v && v.trim().length > 0)
      .join(' ')

    return {
      id: person.id,
      name: person.name,
      surname: person.surname ?? null,
      middleName: person.middleName ?? null,
      nameDisplayOrder: person.nameDisplayOrder ?? null,
      birthEra: person.birthEra as any,
      birthYear: person.birthDate ? person.birthDate.getUTCFullYear() : null,
      isBirthDateApproximate: (person as any).isBirthDateApproximate ?? false,
      deathEra: person.deathEra as any,
      deathYear: person.deathDate ? person.deathDate.getUTCFullYear() : null,
      isDeathDateApproximate: (person as any).isDeathDateApproximate ?? false,
      isAlive: person.isAlive ?? false,
      influence: (person as any).influence ?? null,
      regnalName,
      profileImageUrl: person.profileImageUrl ?? null,
      biography: person.biography ?? null,
      country: countryBlock
        ? {
            name: countryBlock.name,
            isoCode: countryBlock.isoCode,
            defaultNameDisplayOrder: countryBlock.defaultNameDisplayOrder,
          }
        : null,
      dynasty: person.dynasty ? { name: person.dynasty.name } : null,
      governmentTenures: allHoldings.map((t: any) => {
        // BC 또는 AD 1000년 미만 재임/재위는 DB의 startDate/endDate(DATETIME)가 NULL이므로
        // 구조화 연도(startEra·startYear / endEra·endYear)를 우선 사용해 부호 연도 문자열로 내려준다.
        const startDate =
          t.startYear != null && (t.startEra === 'BC' || !(t.startDate instanceof Date))
            ? String(t.startEra === 'BC' ? -t.startYear : t.startYear)
            : t.startDate instanceof Date
              ? t.startDate.toISOString()
              : typeof t.startDate === 'string'
                ? t.startDate
                : null
        const endDate =
          t.endYear != null && (t.endEra === 'BC' || !(t.endDate instanceof Date))
            ? String(t.endEra === 'BC' ? -t.endYear : t.endYear)
            : t.endDate instanceof Date
              ? t.endDate.toISOString()
              : typeof t.endDate === 'string'
                ? t.endDate
                : null
        return {
          startDate,
          endDate,
          positionType: t.positionType ?? null,
          title: t.title ?? null,
          positionDefinition: t.positionDefinition
            ? {
                title: t.positionDefinition.title ?? null,
                positionType: t.positionDefinition.positionType ?? null,
              }
            : null,
        }
      }),
      // 예전 include가 take:1이라 0/1이었다 — 소비처가 '군주였나' 판정으로 쓴다
      sovereignReignCount: Math.min(person.sovereignReigns?.length ?? 0, 1),
      floruitStartYear: (person as any).floruitStartYear ?? null,
      floruitEndYear: (person as any).floruitEndYear ?? null,
      floruitEra: (person as any).floruitEra ?? null,
      jobTitle: person.job?.title ?? null,
      careerHints: {
        military:
          (person.militaryCareers?.length ?? 0) > 0 ||
          (person.MilitaryUnitCommander?.length ?? 0) > 0,
        political:
          (person.politicalPartyMemberships?.length ?? 0) > 0 ||
          (person.electionCandidacies?.length ?? 0) > 0,
        academic: academicRows.length > 0,
        religious: (person.religiousCareers?.length ?? 0) > 0,
        artist:
          (person.artistCareers?.length ?? 0) > 0 ||
          (person.mediaCareers?.length ?? 0) > 0,
        science: (person.medicalCareers?.length ?? 0) > 0,
        researchText: researchText || null,
      },
    }
  }

  /**
   * Prisma Career를 DTO로 변환하는 헬퍼 함수들
   */
  private mapToMilitaryCareerResponse(career: MilitaryCareer): MilitaryCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      rankId: career.rankId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      militaryUnitId: career.militaryUnitId ?? null,
      branch: career.branch,
      position: career.position,
      termNumber: career.termNumber,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToBusinessCareerResponse(career: BusinessCareer): BusinessCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      title: career.title,
      level: career.level,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToAcademicCareerResponse(career: AcademicCareer): AcademicCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      department: career.department,
      researchField: career.researchField,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToAthleteCareerResponse(career: AthleteCareer): AthleteCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      sport: career.sport,
      position: career.position,
      jerseyNumber: career.jerseyNumber,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToReligiousCareerResponse(career: ReligiousCareer): ReligiousCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      religionId: career.religionId,
      denominationId: career.denominationId,
      title: career.title,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToArtistCareerResponse(career: ArtistCareer): ArtistCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      genre: career.genre,
      artField: career.artField,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToMediaCareerResponse(career: MediaCareer): MediaCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      department: career.department,
      beat: career.beat,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToLegalCareerResponse(career: LegalCareer): LegalCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      specialization: career.specialization,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToMedicalCareerResponse(career: MedicalCareer): MedicalCareerResponseDto {
    return {
      id: career.id,
      personId: career.personId,
      timelineTitle: career.timelineTitle,
      showPositionInfo: career.showPositionInfo,
      positionId: career.positionId,
      jobCategoryId: career.jobCategoryId,
      organizationId: career.organizationId,
      specialization: career.specialization,
      department: career.department,
      startDate: career.startDate?.toISOString() || null,
      startDatePrecision: career.startDatePrecision ?? null,
      endDate: career.endDate?.toISOString() || null,
      endDatePrecision: career.endDatePrecision ?? null,
      notes: career.notes,
      createdAt: career.createdAt.toISOString(),
      updatedAt: career.updatedAt.toISOString(),
    }
  }

  private mapToPersonEducationResponse(education: PersonEducation): PersonEducationResponseDto {
    return {
      id: education.id,
      personId: education.personId,
      timelineTitle: education.timelineTitle,
      organizationId: education.organizationId,
      educationType: education.educationType,
      classNumber: education.classNumber,
      degree: education.degree,
      major: education.major,
      department: education.department,
      status: education.status,
      studentNumber: education.studentNumber,
      startDate: education.startDate?.toISOString() || null,
      startDatePrecision: education.startDatePrecision ?? null,
      endDate: education.endDate?.toISOString() || null,
      endDatePrecision: education.endDatePrecision ?? null,
      notes: education.notes,
      createdAt: education.createdAt.toISOString(),
      updatedAt: education.updatedAt.toISOString(),
    }
  }

  private mapToPersonAwardResponse(award: PersonAward): PersonAwardResponseDto {
    return {
      id: award.id,
      personId: award.personId,
      awardName: award.awardName,
      category: award.category,
      awardingBody: award.awardingBody,
      awardDate: award.awardDate?.toISOString() || null,
      awardDatePrecision: award.awardDatePrecision ?? null,
      description: award.description,
      createdAt: award.createdAt.toISOString(),
      updatedAt: award.updatedAt.toISOString(),
    }
  }

  /**
   * 인물 목록 조회 (accountId 있으면 해당 계정 소유만)
   */
  async findAll(accountId?: string): Promise<PersonResponseDto[]> {
    const persons = await this.prisma.person.findMany({
      where: accountId != null ? { accountId } : undefined,
      orderBy: {
        createdAt: 'desc',
      },
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 이름 검색(경량) — 인물 피커용. 범위는 findAll과 같다(accountId가 있으면 본인 등록분만).
   * 띄어 쓴 낱말은 각각 이름·성·원어명 중 하나에 들어 있어야 한다('일론 머스크' → 이름 일론 + 성 머스크).
   * 예전엔 피커가 인물 전량을 받아 클라이언트에서 걸렀다(기업 상세 검토 F14).
   */
  async searchByName(query: string, accountId: string | undefined, limit: number) {
    const tokens = query.trim().split(/\s+/).filter(Boolean).slice(0, 5)
    if (tokens.length === 0) return []
    const rows = await this.prisma.person.findMany({
      where: {
        ...(accountId != null ? { accountId } : {}),
        AND: tokens.map((token) => ({
          OR: [
            { name: { contains: token } },
            { surname: { contains: token } },
            { originalName: { contains: token } },
            { GovernmentTenures: { some: { regnalName: { contains: token } } } },
          ],
        })),
      },
      select: {
        id: true,
        name: true,
        surname: true,
        middleName: true,
        originalName: true,
        nameDisplayOrder: true,
        country: { select: { defaultNameDisplayOrder: true } },
        profileImageUrl: true,
        birthEra: true,
        birthDate: true,
        isBirthDateUnknown: true,
        isBirthDateApproximate: true,
        deathEra: true,
        deathDate: true,
        isDeathDateUnknown: true,
        isDeathDateApproximate: true,
        isAlive: true,
        GovernmentTenures: {
          where: { regnalName: { not: null } },
          orderBy: { startDate: 'desc' },
          take: 1,
          select: { regnalName: true },
        },
      },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      take: limit,
    })
    return rows.map(({ birthDate, deathDate, GovernmentTenures: reigns, ...person }) => ({
      ...person,
      birthYear: birthDate?.getUTCFullYear() ?? null,
      deathYear: deathDate?.getUTCFullYear() ?? null,
      regnalName: representativeRegnalName(reigns),
    }))
  }

  async findAllForInfographic(
    accountId?: string,
  ): Promise<PersonInfographicItemDto[]> {
    const persons = await this.prisma.person.findMany({
      where: accountId != null ? { accountId } : undefined,
      orderBy: {
        createdAt: 'desc',
      },
      include: PERSON_INFOGRAPHIC_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonInfographicItem(p))
  }

  /**
   * 국가별 인물 목록 조회 (person.countryId = countryId, accountId 무관)
   * 국가 페이지 인물 리스트에서 "전체 인물" 표시용.
   */
  async findPersonsByCountryId(countryId: string): Promise<PersonResponseDto[]> {
    const persons = await this.prisma.person.findMany({
      where: { countryId },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 역사국가별 인물 목록 조회 (person.historicalCountryId 직접 매칭, accountId 무관)
   * 현대판 findPersonsByCountryId의 역사 축 대칭 — 본체 FK 기준 (검토서 F21).
   */
  async findPersonsByHistoricalCountryId(
    historicalCountryId: string,
  ): Promise<PersonResponseDto[]> {
    const persons = await this.prisma.person.findMany({
      where: { historicalCountryId },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 현대 국가에 브리지된 과거 국가 목록 — 존속 시작이 이른 순(미상은 뒤).
   * BC는 startEra로 구분되므로 부호 연도로 환산해 정렬한다.
   */
  async findLinkedHistoricalCountries(
    countryId: string,
  ): Promise<Array<{ id: string; name: string; startYear: number | null }>> {
    const links = await this.prisma.historicalCountryModernCountry.findMany({
      where: { modernCountryId: countryId },
      select: {
        historicalCountry: {
          select: { id: true, name: true, startEra: true, startYear: true },
        },
      },
    })
    const rows = links
      .map((link) => link.historicalCountry)
      .filter((hc): hc is NonNullable<typeof hc> => !!hc)
      .map((hc) => ({
        id: hc.id,
        name: hc.name,
        // BC는 음수로 — 원시 startYear로 비교하면 BC 국가가 뒤집힌다
        startYear:
          hc.startYear == null
            ? null
            : hc.startEra === 'BC'
              ? -hc.startYear
              : hc.startYear,
      }))
    return rows.sort((left, right) => {
      if (left.startYear == null && right.startYear == null) {
        return left.name.localeCompare(right.name, 'ko')
      }
      if (left.startYear == null) return 1
      if (right.startYear == null) return -1
      return left.startYear - right.startYear
    })
  }

  /**
   * 여러 역사국가의 인물을 한 번에 조회해 역사국가별로 묶는다 (국가 상세 인물 탭).
   *
   * 축별로 `in` 쿼리 한 번씩 — 역사국가가 수십 개인 나라(독일 등)에서 단건 조회를 N번
   * 돌면 쿼리가 수백 개가 된다. 인물 본체는 마지막에 id 합집합으로 **한 번만** 읽는다.
   */
  async findPersonsByHistoricalCountryIdsGrouped(
    historicalCountryIds: string[],
  ): Promise<Map<string, PersonResponseDto[]>> {
    const result = new Map<string, PersonResponseDto[]>()
    if (historicalCountryIds.length === 0) return result

    const ids = Array.from(new Set(historicalCountryIds))

    // (1) 축별 (역사국가 → 인물id) 쌍 수집
    const [fkRows, tenureRows, reignRows, affiliationRows] = await Promise.all([
      this.prisma.person.findMany({
        where: { historicalCountryId: { in: ids } },
        select: { id: true, historicalCountryId: true },
      }),
      this.prisma.governmentPositionTenure.findMany({
        where: { historicalCountryId: { in: ids } },
        select: { personId: true, historicalCountryId: true },
      }),
      this.prisma.governmentPositionTenure.findMany({
        where: reignWhere({ historicalCountryId: { in: ids } }),
        select: { personId: true, historicalCountryId: true },
      }),
      this.prisma.personCountryAffiliation.findMany({
        where: { historicalCountryId: { in: ids } },
        select: { personId: true, historicalCountryId: true },
      }),
    ])

    const personIdsByHistorical = new Map<string, Set<string>>()
    const add = (historicalId: string | null, personId: string) => {
      if (!historicalId) return
      const bucket = personIdsByHistorical.get(historicalId)
      if (bucket) bucket.add(personId)
      else personIdsByHistorical.set(historicalId, new Set([personId]))
    }
    for (const row of fkRows) add(row.historicalCountryId, row.id)
    for (const row of tenureRows) add(row.historicalCountryId, row.personId)
    for (const row of reignRows) add(row.historicalCountryId, row.personId)
    for (const row of affiliationRows) add(row.historicalCountryId, row.personId)

    // (2) 등장한 인물 전체를 한 번에 읽어 id → DTO 인덱스
    const allPersonIds = new Set<string>()
    for (const bucket of personIdsByHistorical.values()) {
      for (const personId of bucket) allPersonIds.add(personId)
    }
    if (allPersonIds.size === 0) return result

    const persons = await this.prisma.person.findMany({
      where: { id: { in: Array.from(allPersonIds) } },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    const dtoById = new Map<string, PersonResponseDto>()
    for (const person of persons) {
      dtoById.set(person.id, this.mapToPersonResponse(person))
    }

    // (3) 역사국가별로 되돌려 담기 (이름 정렬은 위 orderBy 순서를 그대로 따른다)
    for (const [historicalId, bucket] of personIdsByHistorical) {
      const list: PersonResponseDto[] = []
      for (const person of persons) {
        if (bucket.has(person.id)) {
          const dto = dtoById.get(person.id)
          if (dto) list.push(dto)
        }
      }
      if (list.length > 0) result.set(historicalId, list)
    }
    return result
  }

  /**
   * 인물 ID 집합으로 인물 카드 목록 (묶음 멤버 등). 입력 순서는 보장하지 않음.
   */
  async findPersonsByIds(ids: string[]): Promise<PersonResponseDto[]> {
    if (ids.length === 0) return []
    const persons = await this.prisma.person.findMany({
      where: { id: { in: ids } },
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 가문별 인물 목록 (dynastyId 일치, 대시보드 가문 인포그래픽용)
   */
  async findPersonsByDynastyId(dynastyId: string): Promise<PersonResponseDto[]> {
    const persons = await this.prisma.person.findMany({
      where: { dynastyId },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 해당 현대 국가 또는 연결된 역사적 국가에 소속(affiliation)이 있는 인물 조회
   * Person.countryId가 아닌 PersonCountryAffiliation 기준 (독일 → 신성로마제국 연결 인물 포함)
   */
  async findPersonsByAffiliationInCountry(countryId: string): Promise<PersonResponseDto[]> {
    // 브리지 스코프 공용 헬퍼: countryId 직접 + 연결 역사국가 OR 확장 (검토서 F14)
    const affiliationWhere = await resolveCountryScopeOr(this.prisma, countryId)

    const affs = await this.prisma.personCountryAffiliation.findMany({
      where: affiliationWhere,
      select: { personId: true },
      distinct: ['personId'],
    })
    const personIds = affs.map((a) => a.personId)
    if (personIds.length === 0) return []

    const persons = await this.prisma.person.findMany({
      where: { id: { in: personIds } },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 역사국가에 소속(affiliation)이 있는 인물 조회 (PersonCountryAffiliation.historicalCountryId 직접 매칭)
   * 현대판 findPersonsByAffiliationInCountry의 역사 축 대칭 — 역사국가는 이미
   * 최종 소속 축이므로 브리지 OR 확장을 하지 않는다 (검토서 F21).
   */
  async findPersonsByAffiliationInHistoricalCountry(
    historicalCountryId: string,
  ): Promise<PersonResponseDto[]> {
    const affs = await this.prisma.personCountryAffiliation.findMany({
      where: { historicalCountryId },
      select: { personId: true },
      distinct: ['personId'],
    })
    const personIds = affs.map((a) => a.personId)
    if (personIds.length === 0) return []

    const persons = await this.prisma.person.findMany({
      where: { id: { in: personIds } },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: PERSON_CARD_INCLUDE,
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 현대 국가와 연결된 인물 ID 합집합 (findPersonsByCountry와 동일 기준, 전체 Person 로드 없음)
   */
  private async collectPersonIdsLinkedToModernCountry(
    countryId: string,
  ): Promise<Set<string>> {
    const merged = new Set<string>()

    const direct = await this.prisma.person.findMany({
      where: { countryId },
      select: { id: true },
    })
    for (const r of direct) merged.add(r.id)

    // 브리지 스코프 공용 헬퍼 (검토서 F14) — 연결 역사국가 id는 한 번만 조회하고
    // 재임·소속 두 where에 재사용한다.
    const linkedHistoricalIds = await resolveLinkedHistoricalCountryIds(
      this.prisma,
      countryId,
    )
    const tenureWhere = buildCountryScopeOr(countryId, linkedHistoricalIds)

    const [tenureRows, reignRows] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: tenureWhere,
        select: { personId: true },
        distinct: ['personId'],
      }),
      this.prisma.governmentPositionTenure.findMany({
        where: reignWhere(tenureWhere),
        select: { personId: true },
        distinct: ['personId'],
      }),
    ])
    for (const t of tenureRows) merged.add(t.personId)
    for (const r of reignRows) merged.add(r.personId)

    const affiliationWhere = buildCountryScopeOr(countryId, linkedHistoricalIds)

    const affs = await this.prisma.personCountryAffiliation.findMany({
      where: affiliationWhere,
      select: { personId: true },
      distinct: ['personId'],
    })
    for (const a of affs) merged.add(a.personId)

    return merged
  }

  async findModernCountryPersonCounts(): Promise<
    Array<{ countryId: string; count: number }>
  > {
    const rows = await this.prisma.country.findMany({
      select: { id: true },
      orderBy: { name: 'asc' },
    })
    const CHUNK = 16
    const out: Array<{ countryId: string; count: number }> = []
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK)
      const part = await Promise.all(
        chunk.map(async (c) => ({
          countryId: c.id,
          count: (await this.collectPersonIdsLinkedToModernCountry(c.id)).size,
        })),
      )
      out.push(...part)
    }
    return out
  }

  /**
   * 인물 목록 조회 (정부 직책 포함, accountId 있으면 해당 계정 소유만)
   */
  async findAllWithGovernmentPositions(accountId?: string) {
    const rows = await this.prisma.person.findMany({
      where: accountId != null ? { accountId } : undefined,
      include: {
        GovernmentTenures: {
          where: NON_MONARCHICAL_TENURE,
          select: {
            id: true,
            ordinal: true,
            subTermNumber: true,
            startDate: true,
            startDatePrecision: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endDate: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
            appointmentMethod: true,
            endReason: true,
            endReasonDetail: true,
            notes: true,
            priority: true,
            positionType: true,
            title: true,
            titleEn: true,
            rankTitle: true,
            partyId: true,
            party: { select: { id: true, name: true, shortName: true, brandColor: true } },
            administrationDepartmentId: true,
            administrationDepartment: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                kind: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            militaryUnitId: true,
            militaryUnit: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                unitType: true,
                branch: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            showPositionInfo: true,
            countryId: true,
            historicalCountryId: true,
            positionDefinition: {
              select: {
                id: true,
                title: true,
                titleEn: true,
                positionType: true,
                rank: true,
                description: true,
                categoryId: true,
                category: { select: { id: true, name: true, nameEn: true } },
                organization: { select: { id: true, name: true, shortName: true } },
              },
            },
            country: {
              select: {
                id: true,
                name: true,
              },
            },
            historicalCountry: {
              select: {
                id: true,
                name: true,
              },
            },
          },
          orderBy: [
            { startKey: 'desc' },
            { startDate: 'desc' },
          ],
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    })
    return rows.map((person) => ({
      ...person,
      GovernmentTenures: person.GovernmentTenures.map((t) => asOfficeHolding(t, false)),
    }))
  }

  /**
   * ID로 인물 조회
   */
  async findById(id: string, accountId?: string): Promise<PersonResponseDto | null> {
    const personInclude = {
      countryAffiliations: {
        include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
      },
      country: {
        select: {
          id: true,
          name: true,
          flagEmoji: true,
          isoCode: true,
          defaultNameDisplayOrder: true,
        },
      },
      ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
      dynasty: { select: { id: true, name: true } },
      religion: { select: { id: true, name: true } },
      denomination: { select: { id: true, name: true } },
      GovernmentTenures: {
        include: {
          positionDefinition: true,
          country: true,
          historicalCountry: true,
        },
        orderBy: [{ startKey: 'desc' as const }, { startDate: 'desc' as const }],
      },
      lifeEvents: {
        orderBy: [
          { startDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { sortOrder: Prisma.SortOrder.asc },
          { createdAt: Prisma.SortOrder.asc },
        ],
      },
    } satisfies Prisma.PersonInclude
    const person = accountId != null
      ? await this.prisma.person.findFirst({ where: { id, accountId }, include: personInclude })
      : await this.prisma.person.findUnique({ where: { id }, include: personInclude })
    return person ? this.mapToPersonResponse(person) : null
  }

  /**
   * ID로 인물 상세 조회 (accountId 있으면 해당 계정 소유만)
   */
  async findByIdWithRelations(id: string, accountId?: string) {
    const where = accountId != null ? { id, accountId } : { id }
    const FAMILY_MEMBER_BASE_SELECT = {
      id: true,
      name: true,
      surname: true,
      middleName: true,
      nameDisplayOrder: true,
      country: { select: { defaultNameDisplayOrder: true } },
      gender: true,
      dynasty: { select: { id: true, name: true } },
      birthDate: true,
      birthEra: true,
      birthDatePrecision: true,
      isBirthDateApproximate: true,
      isBirthDateUnknown: true,
      deathDate: true,
      deathEra: true,
      deathDatePrecision: true,
      isDeathDateApproximate: true,
      isDeathDateUnknown: true,
      floruitStartYear: true,
      floruitEndYear: true,
      floruitEra: true,
      birthOrder: true,
      genderBirthOrder: true,
      isAlive: true,
      illegitimate: true,
      fatherId: true,
      motherId: true,
      adoptiveFatherId: true,
      adoptiveMotherId: true,
      parentMarriageId: true,
      GovernmentTenures: {
        where: MONARCHICAL_TENURE,
        select: { regnalName: true, ordinal: true },
        orderBy: [
          { startKey: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { startDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
        ],
        take: 1,
      },
      profileImageUrl: true,
      profileImages: {
        select: { url: true, priority: true },
        orderBy: [{ priority: Prisma.SortOrder.asc }],
        take: 1,
      },
    } satisfies Prisma.PersonSelect

    const CHILD_BIO_PARENT_SELECT = {
      id: true,
      name: true,
      surname: true,
      middleName: true,
      nameDisplayOrder: true,
      country: { select: { defaultNameDisplayOrder: true } },
      GovernmentTenures: {
        where: MONARCHICAL_TENURE,
        select: { regnalName: true, ordinal: true },
        orderBy: [
          { startKey: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { startDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
        ],
        take: 1,
      },
    } satisfies Prisma.PersonSelect

    const CHILD_SPOUSE_SELECT = {
      ...FAMILY_MEMBER_BASE_SELECT,
      father: { select: CHILD_BIO_PARENT_SELECT },
      mother: { select: CHILD_BIO_PARENT_SELECT },
      adoptiveFather: { select: CHILD_BIO_PARENT_SELECT },
      adoptiveMother: { select: CHILD_BIO_PARENT_SELECT },
      // 자녀의 배우자 (가계도에 표시) — 정방향
      spouseRelationsAsPerson: {
        select: {
          id: true,
          marriageStartDate: true,
          marriageStartEra: true,
          marriageStartYear: true,
          marriageEndDate: true,
          marriageEndEra: true,
          marriageEndYear: true,
          marriageEndReason: true,
          marriageRank: true,
          rankHolderId: true,
          spouse: { select: FAMILY_MEMBER_BASE_SELECT },
        },
      },
      // 자녀의 배우자 (가계도에 표시) — 역방향.
      // canonical(min,max) 쓰기로 자녀 id > 배우자 id면 결혼 행이 이쪽에 저장되므로
      // 이걸 함께 조회하지 않으면 자녀 배우자가 절반가량 누락된다.
      spouseRelationsAsSpouse: {
        select: {
          id: true,
          marriageStartDate: true,
          marriageStartEra: true,
          marriageStartYear: true,
          marriageEndDate: true,
          marriageEndEra: true,
          marriageEndYear: true,
          marriageEndReason: true,
          marriageRank: true,
          rankHolderId: true,
          person: { select: FAMILY_MEMBER_BASE_SELECT },
        },
      },
    } satisfies Prisma.PersonSelect

    const include = {
        country: true,
        ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
        dynasty: true,
        religion: true,
        denomination: true,
        father: {
          select: {
            ...FAMILY_MEMBER_BASE_SELECT,
            // 친조부모 (생부모·양부모 포함)
            father: { select: FAMILY_MEMBER_BASE_SELECT },
            mother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveMother: { select: FAMILY_MEMBER_BASE_SELECT },
            // 형제자매 (부의 친자녀·양자녀 — 양방향 슬롯 방어)
            childrenFromFather: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromMother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsMother: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        mother: {
          select: {
            ...FAMILY_MEMBER_BASE_SELECT,
            // 외조부모 (생부모·양부모 포함)
            father: { select: FAMILY_MEMBER_BASE_SELECT },
            mother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveMother: { select: FAMILY_MEMBER_BASE_SELECT },
            // 형제자매 (모의 친자녀·양자녀 — 양방향 슬롯 방어)
            childrenFromFather: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromMother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsMother: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        adoptiveFather: {
          select: {
            ...FAMILY_MEMBER_BASE_SELECT,
            father: { select: FAMILY_MEMBER_BASE_SELECT },
            mother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveMother: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromFather: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromMother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsMother: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        adoptiveMother: {
          select: {
            ...FAMILY_MEMBER_BASE_SELECT,
            father: { select: FAMILY_MEMBER_BASE_SELECT },
            mother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptiveMother: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromFather: { select: FAMILY_MEMBER_BASE_SELECT },
            childrenFromMother: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsFather: { select: FAMILY_MEMBER_BASE_SELECT },
            adoptedChildrenAsMother: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        childrenFromFather: {
          select: CHILD_SPOUSE_SELECT,
        },
        childrenFromMother: {
          select: CHILD_SPOUSE_SELECT,
        },
        adoptedChildrenAsFather: {
          select: CHILD_SPOUSE_SELECT,
        },
        adoptedChildrenAsMother: {
          select: CHILD_SPOUSE_SELECT,
        },
        spouseRelationsAsPerson: {
          select: {
            id: true,
            marriageStartDate: true,
            marriageStartEra: true,
            marriageStartYear: true,
            marriageStartMonth: true,
            marriageStartDay: true,
            marriageStartPrecision: true,
            marriageEndDate: true,
            marriageEndEra: true,
            marriageEndYear: true,
            marriageEndMonth: true,
            marriageEndDay: true,
            marriageEndPrecision: true,
            marriageEndReason: true,
            marriageRank: true,
            rankHolderId: true,
            note: true,
            spouse: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        // 역방향 배우자 관계 (현재 인물이 spouseId 쪽에 등록된 경우)
        spouseRelationsAsSpouse: {
          select: {
            id: true,
            marriageStartDate: true,
            marriageStartEra: true,
            marriageStartYear: true,
            marriageStartMonth: true,
            marriageStartDay: true,
            marriageStartPrecision: true,
            marriageEndDate: true,
            marriageEndEra: true,
            marriageEndYear: true,
            marriageEndMonth: true,
            marriageEndDay: true,
            marriageEndPrecision: true,
            marriageEndReason: true,
            marriageRank: true,
            rankHolderId: true,
            note: true,
            person: { select: FAMILY_MEMBER_BASE_SELECT },
          },
        },
        nicknames: true,
        profileImages: {
          select: { url: true, priority: true },
          orderBy: [{ priority: Prisma.SortOrder.asc }],
          take: 1,
        },
        birthCity: { select: { id: true, name: true, latitude: true, longitude: true } },
        deathCity: { select: { id: true, name: true, latitude: true, longitude: true } },
        birthAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
        deathAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
        birthPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        deathPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        burialPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        places: {
          include: {
            place: { select: PERSON_PLACE_SUMMARY_SELECT },
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: [{ sortOrder: Prisma.SortOrder.asc }, { createdAt: Prisma.SortOrder.asc }],
        },
        foundedCompanies: {
          // 명칭·설립일·설명은 정본 Organization이 보유(Company↔Organization 통합, 방향 B).
          // 응답은 컨트롤러에서 { name, foundedAt, description } 평면화로 프론트 계약 유지.
          select: {
            id: true,
            organization: {
              select: {
                name: true,
                foundedDate: true,
                foundedDatePrecision: true,
                description: true,
              },
            },
          },
        },
        Book: {
          select: {
            id: true,
            title: true,
            publishedYear: true,
            summary: true,
          },
        },
        OrganizationPersonRole: {
          select: {
            id: true,
            roleTitle: true,
            startDate: true,
            endDate: true,
            organization: {
              select: {
                id: true,
                name: true,
                shortName: true,
              },
            },
          },
        },
        politicalPartyMemberships: {
          select: {
            id: true,
            partyId: true,
            startDate: true,
            endDate: true,
            roleCategory: true,
            leadershipTier: true,
            officeKind: true,
            officeOrdinal: true,
            isFounder: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            startPrecision: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
            endPrecision: true,
            roleTitle: true,
            notes: true,
            party: {
              select: {
                id: true,
                name: true,
                shortName: true,
              },
            },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        electionCandidacies: {
          select: {
            id: true,
            nominationType: true,
            ballotOrder: true,
            listRank: true,
            withdrawnDate: true,
            notes: true,
            party: { select: { id: true, name: true, shortName: true } },
            electoralDistrict: { select: { id: true, name: true, code: true } },
            election: {
              select: {
                id: true,
                name: true,
                shortName: true,
                pollDate: true,
                electionType: true,
              },
            },
            result: true,
          },
          orderBy: { id: Prisma.SortOrder.desc },
        },
        MilitaryUnitCommander: {
          select: {
            id: true,
            rank: true,
            role: true,
            startDate: true,
            endDate: true,
            unit: {
              select: {
                id: true,
                name: true,
                unitType: true,
              },
            },
          },
        },
        commandedDeployedUnits: {
          where: {
            side: {
              event: {
                deletedAt: null,
              },
            },
          },
          select: {
            id: true,
            role: true,
            note: true,
            militaryUnit: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                unitType: true,
                branch: true,
              },
            },
            side: {
              select: {
                id: true,
                name: true,
                color: true,
                outcome: true,
                event: {
                  select: {
                    id: true,
                    title: true,
                    kind: true,
                    type: true,
                    startDate: true,
                    startDatePrecision: true,
                    endDate: true,
                    endDatePrecision: true,
                    startEra: true,
                    startYear: true,
                    startMonth: true,
                    startDay: true,
                    parentEventId: true,
                    parentEvent: {
                      select: {
                        id: true,
                        title: true,
                        kind: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        PersonEvent: {
          where: { event: { deletedAt: null } },
          select: {
            id: true,
            role: true,
            note: true,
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
                endDate: true,
                endDatePrecision: true,
                endEra: true,
                endYear: true,
                endMonth: true,
                endDay: true,
                description: true,
                domain: true,
                location: true,
                locationLatitude: true,
                locationLongitude: true,
                countryRelations: {
                  select: {
                    id: true,
                    role: true,
                    roleDescription: true,
                    note: true,
                    country: {
                      select: {
                        id: true,
                        name: true,
                        isoCode: true,
                      },
                    },
                    historicalCountry: {
                      select: {
                        id: true,
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        GovernmentTenures: {
          where: NON_MONARCHICAL_TENURE,
          select: {
            id: true,
            ordinal: true,
            subTermNumber: true,
            positionType: true,
            title: true,
            titleEn: true,
            rankTitle: true,
            partyId: true,
            party: { select: { id: true, name: true, shortName: true, brandColor: true } },
            administrationDepartmentId: true,
            administrationDepartment: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                kind: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            militaryUnitId: true,
            militaryUnit: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                unitType: true,
                branch: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            showPositionInfo: true,
            startDate: true,
            endDate: true,
            appointmentMethod: true,
            appointmentDetail: true,
            startDatePrecision: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
            accessionEventId: true,
            accessionEvent: { select: { id: true, title: true, deletedAt: true } },
            endReason: true,
            endReasonDetail: true,
            notes: true,
            priority: true,
            positionDefinition: {
              select: {
                id: true,
                title: true,
                isGeneric: true,
                rank: true,
                description: true,
                category: { select: { id: true, name: true, nameEn: true } }, organization: { select: { id: true, name: true } },
              },
            },
            country: {
              select: {
                id: true,
                name: true,
              },
            },
            historicalCountry: {
              select: {
                id: true,
                name: true,
              },
            },
            electionCandidacy: {
              select: {
                id: true,
                election: {
                select: {
                  id: true,
                  name: true,
                  pollDate: true,
                  countryId: true,
                  historicalCountryId: true,
                },
              },
              },
            },
            chamber: {
              select: { id: true, name: true, localName: true, role: true },
            },
            // 같은 행정부 동료 표시용: 각료면 cabinet/cabinetMemberships(소속), 수반이면 headedCabinets(수장)
            cabinetId: true,
            cabinet: { select: { id: true, name: true } },
            cabinetMemberships: {
              select: {
                cabinetId: true,
                roleTitle: true,
                cabinet: { select: { id: true, name: true } },
              },
            },
            headedCabinets: { select: { id: true, name: true } },
            achievements: TENURE_ACHIEVEMENTS_SELECT,
          },
          orderBy: [
            { startKey: Prisma.SortOrder.desc },
            { startDate: Prisma.SortOrder.desc },
          ],
        },
        // 전기(생애 서술) 다중 섹션 — 상세 화면에서 order 순으로 렌더링.
        // 연보(lifeEvents)는 상세 응답이 아니라 별도 엔드포인트(listPersonLifeEvents)로
        // 조회한다 — 상세 select에서 제외해 기본 탭의 불필요한 과다fetch를 없앤다.
        biographySections: {
          orderBy: { order: Prisma.SortOrder.asc },
        },
        countryAffiliations: {
          include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
        },
        // 학력
        educations: {
          select: {
            id: true,
            timelineTitle: true,
            educationType: true,
            classNumber: true,
            degree: true,
            major: true,
            department: true,
            studentNumber: true,
            startDate: true,
            startDatePrecision: true,
            endDate: true,
            endDatePrecision: true,
            status: true,
            notes: true,
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        // 수상·훈장
        awards: {
          select: {
            id: true,
            awardName: true,
            category: true,
            awardingBody: true,
            awardDate: true,
            awardDatePrecision: true,
            description: true,
          },
          orderBy: { awardDate: Prisma.SortOrder.desc },
        },
        // 시조 가문
        foundedDynasties: {
          select: { id: true, name: true },
        },
        // 분야별 경력 (9종)
        militaryCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            branch: true, position: true, termNumber: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            militaryUnitId: true,
            rank: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
            militaryUnit: {
              select: { id: true, name: true, abbreviation: true, unitType: true, branch: true },
            },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        businessCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            title: true, level: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        academicCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            department: true, researchField: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        religiousCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            title: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        artistCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            genre: true, artField: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        athleteCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            sport: true, position: true, jerseyNumber: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            job: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        mediaCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            department: true, beat: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        legalCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            specialization: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
        medicalCareers: {
          select: {
            id: true, timelineTitle: true, showPositionInfo: true,
            department: true, specialization: true,
            startDate: true, startDatePrecision: true,
            endDate: true, endDatePrecision: true, notes: true,
            position: { select: { id: true, title: true } },
            organization: { select: { id: true, name: true } },
          },
          orderBy: { startDate: Prisma.SortOrder.desc },
        },
    }
    const person = accountId != null
      ? await this.prisma.person.findFirst({ where, include })
      : await this.prisma.person.findUnique({ where, include })
    if (!person) return person
    // 재위 = 재임 테이블의 군주직 행 — 따로 읽어 재위 구획으로 붙인다(행 모양은 재임과 같다)
    const reigns = await this.prisma.governmentPositionTenure.findMany({
      where: reignWhere({ personId: person.id }),
      select: PERSON_DETAIL_REIGN_SELECT,
      orderBy: [
        { startKey: Prisma.SortOrder.desc },
        { startDate: Prisma.SortOrder.desc },
      ],
    })
    const formatEventDates = (ev: any) => {
      if (!ev) return ev
      const startDate =
        ev.startYear != null && (ev.startEra === 'BC' || ev.startDate == null)
          ? toSignedDateString(
              ev.startEra,
              ev.startYear,
              ev.startMonth ?? (ev.startDate ? ev.startDate.getUTCMonth() + 1 : null),
              ev.startDay ?? (ev.startDate ? ev.startDate.getUTCDate() : null),
            )
          : ev.startDate
      const endDate =
        ev.endYear != null && (ev.endEra === 'BC' || ev.endDate == null)
          ? toSignedDateString(
              ev.endEra,
              ev.endYear,
              ev.endMonth ?? (ev.endDate ? ev.endDate.getUTCMonth() + 1 : null),
              ev.endDay ?? (ev.endDate ? ev.endDate.getUTCDate() : null),
            )
          : ev.endDate
      return { ...ev, startDate, endDate }
    }
    return {
      ...person,
      GovernmentTenures: Array.isArray((person as any).GovernmentTenures)
        ? (person as any).GovernmentTenures.map((tenure: any) => asOfficeHolding(tenure, false))
        : (person as any).GovernmentTenures,
      PersonEvent: Array.isArray((person as any).PersonEvent)
        ? (person as any).PersonEvent.map((pe: any) => ({
            ...pe,
            event: formatEventDates(pe.event),
          }))
        : (person as any).PersonEvent,
      countryAffiliations: Array.isArray((person as any).countryAffiliations)
        ? (person as any).countryAffiliations.map(withSignedDates)
        : (person as any).countryAffiliations,
      sovereignReigns: reigns.map((reign) => asOfficeHolding(reign, true)),
    }
  }

  /**
   * 배우자 관계를 정렬된 페어키(min,max)로 정규화 — 커플당 단일 canonical 행.
   * PersonSpouse @@unique([personId, spouseId])는 방향성 키라 (A,B)·(B,A)가 합법 공존한다.
   * 배우자는 대칭 관계이므로 항상 (min,max) 순으로 저장하면, 어느 쪽에서 편집·재저장해도
   * 동일한 한 행으로 수렴해 역방향 중복행·메타 divergence를 방지한다.
   * 자기 자신·중복 페어는 방어적으로 제거한다.
   */
  private buildCanonicalSpouseRows(
    ownerId: string,
    relations: Array<{
      spouseId: string
      marriageStartDate?: Date | null
      marriageStartEra?: string | null
      marriageStartYear?: number | null
      marriageStartMonth?: number | null
      marriageStartDay?: number | null
      marriageStartPrecision?: string | null
      marriageEndDate?: Date | null
      marriageEndEra?: string | null
      marriageEndYear?: number | null
      marriageEndMonth?: number | null
      marriageEndDay?: number | null
      marriageEndPrecision?: string | null
      marriageEndReason?: string | null
      marriageRank?: string | null
      rankHolderId?: string | null
      note?: string | null
    }>,
    genderById?: Map<string, string | null>,
  ): Array<
    Prisma.PersonSpouseCreateManyInput & {
      explicitMarriageRank?: string | null
      explicitRankHolderId?: string | null
      explicitMarriageEndReason?: string | null
      explicitNote?: string | null
    }
  > {
    const byKey = new Map<
      string,
      Prisma.PersonSpouseCreateManyInput & {
        explicitMarriageRank?: string | null
        explicitRankHolderId?: string | null
        explicitMarriageEndReason?: string | null
        explicitNote?: string | null
      }
    >()
    const ownerGender = (genderById?.get(ownerId) ?? '').toUpperCase()
    for (const relation of relations) {
      if (!relation.spouseId || relation.spouseId === ownerId) continue
      const [personId, spouseId] =
        ownerId < relation.spouseId ? [ownerId, relation.spouseId] : [relation.spouseId, ownerId]
      const key = `${personId}__${spouseId}`
      const rank = (relation.marriageRank as MarriageRank | undefined) ?? null
      const isAsymmetricRank =
        rank === 'PRIMARY' || rank === 'SECONDARY' || rank === 'CONCUBINE'
      const spouseGender = (genderById?.get(relation.spouseId) ?? '').toUpperCase()
      const defaultRankHolderId = !isAsymmetricRank
        ? null
        : (ownerGender === 'FEMALE' && spouseGender !== 'FEMALE') ||
            (spouseGender === 'MALE' && ownerGender !== 'MALE')
          ? ownerId
          : relation.spouseId
      // rankHolderId는 반드시 부부 당사자(ownerId 또는 spouseId) 중 한 명이어야 한다.
      // 배우자 변경 등으로 이전 배우자(제3자)의 UUID가 넘어온 경우 무효화하고 기본 추론값을 사용한다.
      const isValidCoupleHolder =
        relation.rankHolderId === ownerId || relation.rankHolderId === relation.spouseId
      const sanitizedExplicitHolderId = isValidCoupleHolder
        ? relation.rankHolderId!
        : relation.rankHolderId === null
          ? null
          : undefined
      const resolvedInitialHolderId =
        sanitizedExplicitHolderId !== undefined ? sanitizedExplicitHolderId : defaultRankHolderId
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, {
          personId,
          spouseId,
          marriageStartDate: relation.marriageStartDate ?? null,
          // 컨트롤러 mapSpouseDateInput이 era/precision을 보증 — 도메인 계약은 string이라 여기서 좁힘
          marriageStartEra: (relation.marriageStartEra as Era | undefined) ?? null,
          marriageStartYear: relation.marriageStartYear ?? null,
          marriageStartMonth: relation.marriageStartMonth ?? null,
          marriageStartDay: relation.marriageStartDay ?? null,
          marriageStartPrecision: relation.marriageStartPrecision ?? null,
          marriageEndDate: relation.marriageEndDate ?? null,
          marriageEndEra: (relation.marriageEndEra as Era | undefined) ?? null,
          marriageEndYear: relation.marriageEndYear ?? null,
          marriageEndMonth: relation.marriageEndMonth ?? null,
          marriageEndDay: relation.marriageEndDay ?? null,
          marriageEndPrecision: relation.marriageEndPrecision ?? null,
          marriageEndReason: (relation.marriageEndReason as MarriageEndReason | undefined) ?? null,
          explicitMarriageEndReason: relation.marriageEndReason,
          marriageRank: rank,
          explicitMarriageRank: relation.marriageRank,
          rankHolderId: resolvedInitialHolderId,
          explicitRankHolderId: sanitizedExplicitHolderId,
          note: relation.note ?? null,
          explicitNote: relation.note,
        })
      } else {
        existing.marriageStartDate = existing.marriageStartDate ?? relation.marriageStartDate ?? null
        existing.marriageStartEra =
          existing.marriageStartEra ?? ((relation.marriageStartEra as Era | undefined) ?? null)
        existing.marriageStartYear = existing.marriageStartYear ?? relation.marriageStartYear ?? null
        existing.marriageStartMonth = existing.marriageStartMonth ?? relation.marriageStartMonth ?? null
        existing.marriageStartDay = existing.marriageStartDay ?? relation.marriageStartDay ?? null
        existing.marriageStartPrecision =
          existing.marriageStartPrecision ?? relation.marriageStartPrecision ?? null
        existing.marriageEndDate = existing.marriageEndDate ?? relation.marriageEndDate ?? null
        existing.marriageEndEra =
          existing.marriageEndEra ?? ((relation.marriageEndEra as Era | undefined) ?? null)
        existing.marriageEndYear = existing.marriageEndYear ?? relation.marriageEndYear ?? null
        existing.marriageEndMonth = existing.marriageEndMonth ?? relation.marriageEndMonth ?? null
        existing.marriageEndDay = existing.marriageEndDay ?? relation.marriageEndDay ?? null
        existing.marriageEndPrecision =
          existing.marriageEndPrecision ?? relation.marriageEndPrecision ?? null
        existing.marriageEndReason =
          existing.marriageEndReason ??
          ((relation.marriageEndReason as MarriageEndReason | undefined) ?? null)
        if (existing.explicitMarriageEndReason === undefined) {
          existing.explicitMarriageEndReason = relation.marriageEndReason
        }
        existing.marriageRank = existing.marriageRank ?? rank
        if (existing.explicitMarriageRank === undefined) {
          existing.explicitMarriageRank = relation.marriageRank
        }
        existing.rankHolderId = existing.rankHolderId ?? resolvedInitialHolderId
        if (existing.explicitRankHolderId === undefined) {
          existing.explicitRankHolderId = sanitizedExplicitHolderId
        }
        existing.note = existing.note ?? relation.note ?? null
        if (existing.explicitNote === undefined) {
          existing.explicitNote = relation.note
        }
      }
    }
    return [...byKey.values()]
  }

  /**
   * 인물의 친부(fatherId)·친모(motherId) 조합에 대응하는 PersonSpouse 행을 찾아 parentMarriageId를 동기화한다.
   */
  private async syncParentMarriageForPerson(
    tx: Prisma.TransactionClient,
    personId: string,
  ): Promise<void> {
    const person = await tx.person.findUnique({
      where: { id: personId },
      select: { fatherId: true, motherId: true, parentMarriageId: true },
    })
    if (!person) return
    if (!person.fatherId || !person.motherId) {
      if (person.parentMarriageId != null) {
        await tx.person.update({
          where: { id: personId },
          data: { parentMarriageId: null },
        })
      }
      return
    }
    const [pA, pB] =
      person.fatherId < person.motherId
        ? [person.fatherId, person.motherId]
        : [person.motherId, person.fatherId]
    const marriage = await tx.personSpouse.findFirst({
      where: {
        OR: [
          { personId: pA, spouseId: pB },
          { personId: pB, spouseId: pA },
        ],
      },
      select: { id: true },
    })
    const desiredId = marriage?.id ?? null
    if (person.parentMarriageId !== desiredId) {
      await tx.person.update({
        where: { id: personId },
        data: { parentMarriageId: desiredId },
      })
    }
  }

  /**
   * 부부(personA, personB)의 결혼 행이 생성/유지될 때 공통 친자녀들의 parentMarriageId를 해당 결혼 행으로 동기화한다.
   * 과거 삭제된 PersonSpouse.id가 남아 있는(dangling) 경우에도 현재 유효한 marriageId로 갱신한다.
   */
  private async syncChildrenParentMarriageForCouple(
    tx: Prisma.TransactionClient,
    personAId: string,
    personBId: string,
    marriageId: string,
  ): Promise<void> {
    await tx.person.updateMany({
      where: {
        OR: [
          { fatherId: personAId, motherId: personBId },
          { fatherId: personBId, motherId: personAId },
        ],
        NOT: { parentMarriageId: marriageId },
      },
      data: { parentMarriageId: marriageId },
    })
  }

  /**
   * countryAffiliations 배열로 들어온 행이 주 국적 슬롯(CITIZENSHIP priority=0) 자리인지 판별(F26).
   * priority 미지정은 부가 소속으로 간주하는 쓰기 기본값(?? 1)과 맞춘다.
   */
  private isPrimaryCitizenshipRow(row: { affiliationType: string; priority?: number }): boolean {
    return row.affiliationType === 'CITIZENSHIP' && (row.priority ?? 1) === 0
  }

  /**
   * 주 국적 슬롯(CITIZENSHIP priority=0) 유일성 보장 쓰기(F26).
   *
   * 스키마에 unique 제약이 없어 prisma.upsert를 못 쓰므로 findFirst → update/create로 대신한다.
   * 예전 생성 경로는 유일성 검사 없이 무조건 create해서, 저장을 반복할수록 슬롯이 증식했다.
   * FK(Person.historicalCountryId/countryId)가 정본이고 이 슬롯은 발견 인덱스용 미러이므로,
   * 호출부는 FK 값을 그대로 넘긴다. 경합을 줄이려 호출부와 같은 트랜잭션/클라이언트에서 실행한다.
   *
   * startDate·endDate·note는 전달된 경우에만 덮어쓴다 — FK 미러 동기화가 기존 슬롯의 부가 정보를 지우지 않도록.
   */
  private async syncPrimaryCitizenshipSlot(
    client: Prisma.TransactionClient,
    personId: string,
    slot: {
      countryId?: string | null
      historicalCountryId?: string | null
      /** ISO(기원전 '-0044-…' 포함) — 구조화 날짜로 저장 */
      startDate?: string | null
      endDate?: string | null
      note?: string | null
    },
  ): Promise<void> {
    const patch: Record<string, unknown> & {
      countryId: string | null
      historicalCountryId: string | null
    } = {
      countryId: slot.countryId ?? null,
      historicalCountryId: slot.historicalCountryId ?? null,
    }
    if (slot.startDate !== undefined) {
      Object.assign(patch, structuredDateColumns('start', slot.startDate))
    }
    if (slot.endDate !== undefined) {
      Object.assign(patch, structuredDateColumns('end', slot.endDate))
    }
    if (slot.note !== undefined) patch.note = slot.note

    const existing = await client.personCountryAffiliation.findFirst({
      where: { personId, affiliationType: 'CITIZENSHIP' as any, priority: 0 },
    })
    if (existing) {
      await client.personCountryAffiliation.update({
        where: { id: existing.id },
        data: patch,
      })
      return
    }
    await client.personCountryAffiliation.create({
      data: {
        personId,
        affiliationType: 'CITIZENSHIP' as any,
        priority: 0,
        ...patch,
      },
    })
  }

  /**
   * 인물 생성
   * FK 필드 정리 + countryId는 Country에 있을 때만 Person에 저장.
   * 역사적 국가 ID면 Person.countryId는 넣지 않고, PersonCountryAffiliation(CITIZENSHIP, priority=0)에 저장.
   */
  async create(data: CreatePersonData): Promise<PersonResponseDto> {
    const sanitized = this.sanitizePersonFkFields(data) as CreatePersonData & Record<string, unknown>

    // 방어적 하위호환: countryId에 역사국가 id가 오면(구 클라이언트·전환기) historicalCountryId로 이관.
    // 신 프론트는 countryId(현대)·historicalCountryId(역사)를 분리 전송하므로 이 분기는 거의 no-op.
    if (sanitized.countryId && !(sanitized as any).historicalCountryId) {
      const inCountry = await this.prisma.country.findUnique({
        where: { id: sanitized.countryId as string },
        select: { id: true },
      })
      if (!inCountry) {
        const inHistorical = await this.prisma.historicalCountry.findUnique({
          where: { id: sanitized.countryId as string },
          select: { id: true },
        })
        if (inHistorical) (sanitized as any).historicalCountryId = sanitized.countryId
        delete sanitized.countryId
      }
    }

    // 주 국적 상호배타 불변식(역사>현대): historicalCountryId가 지정되면 현대 countryId는 저장하지 않는다.
    if ((sanitized as any).historicalCountryId) {
      delete sanitized.countryId
    }

    // dual-write(F1=A): 역사 주국적이면 first-class FK(person.historicalCountryId, sanitized로 person.create에 기록)에
    // 더해 CITIZENSHIP priority=0 슬롯도 미러 — findPersonsByAffiliationInCountry 발견 인덱스·도출 폴백(F6)을 유지.
    const mainHistoricalId = (sanitized as any).historicalCountryId as string | undefined

    const spouseRelations = (sanitized as CreatePersonData).spouseRelations
    delete (sanitized as Record<string, unknown>).spouseRelations
    const countryAffiliations = (sanitized as CreatePersonData).countryAffiliations
    delete (sanitized as Record<string, unknown>).countryAffiliations
    const nicknames = (sanitized as CreatePersonData).nicknames
    delete (sanitized as Record<string, unknown>).nicknames
    const sections = (sanitized as CreatePersonData).sections
    delete (sanitized as Record<string, unknown>).sections
    const personPlaces = (sanitized as CreatePersonData).personPlaces
    delete (sanitized as Record<string, unknown>).personPlaces

    // 본체 생성과 하위 컬렉션(전기 섹션·배우자·별칭·국가 소속)을 단일 트랜잭션으로 묶어
    // 하위 FK 오류 시 불완전한 고아 Person 행이 남는 현상을 차단한다.
    const person = await this.prisma.$transaction(async (tx) => {
      const createdPerson = await tx.person.create({
        data: sanitized as Parameters<PrismaService['person']['create']>[0]['data'],
      })

      // 전기 섹션 — DTO에 있어도 create에서 무성 드롭되던 것을 update와 대칭으로 저장(BE5).
      if (sections?.length) {
        await tx.personSection.createMany({
          data: sections.map((s, idx) => ({
            personId: createdPerson.id,
            title: s.title,
            content: s.content,
            order: s.order ?? idx,
            sectionType: s.sectionType ?? null,
          })),
        })
      }

      if (spouseRelations?.length) {
        const spouseIdsToLookup = [
          ...new Set(spouseRelations.map((r) => r.spouseId).filter(Boolean)),
        ]
        const genderRows = spouseIdsToLookup.length
          ? await tx.person.findMany({
              where: { id: { in: spouseIdsToLookup } },
              select: { id: true, gender: true },
            })
          : []
        const genderById = new Map<string, string | null>(
          genderRows.map((p) => [p.id, p.gender]),
        )
        genderById.set(createdPerson.id, createdPerson.gender)
        const rows = this.buildCanonicalSpouseRows(createdPerson.id, spouseRelations, genderById)
        for (const {
          explicitMarriageRank: _unusedRank,
          explicitRankHolderId: _unused,
          explicitMarriageEndReason: _unusedEndReason,
          explicitNote: _unusedNote,
          ...row
        } of rows) {
          const createdSpouseRow = await tx.personSpouse.create({ data: row })
          await this.syncChildrenParentMarriageForCouple(
            tx,
            row.personId,
            row.spouseId,
            createdSpouseRow.id,
          )
        }
      }

      if (createdPerson.fatherId || createdPerson.motherId) {
        await this.syncParentMarriageForPerson(tx, createdPerson.id)
      }

      // 별칭(아명·출생명 등) 일괄 생성
      if (nicknames?.length) {
        const rows = nicknames
          .filter((nick) => nick.nickname?.trim())
          .map((nick) => ({
            personId: createdPerson.id,
            nickname: nick.nickname.trim(),
            // DTO @IsEnum(NicknameType)이 토큰을 보증 — 도메인 계약은 string이라 여기서 좁힘
            type: (nick.type as PersonNicknameType | undefined) || null,
            priority: nick.priority ?? 0,
            reason: nick.reason?.trim() || null,
          }))
        if (rows.length) {
          await tx.personNickname.createMany({ data: rows })
        }
      }

      // 주 국적 슬롯(CITIZENSHIP priority=0)은 인물당 1행 계약(F26).
      // 배열에 슬롯 자리 행이 섞여 오면 부가 소속으로 따로 만들지 않고 슬롯 쓰기로 흡수한다 —
      // 그러지 않으면 FK 미러와 배열이 각각 create해 같은 내용의 슬롯이 둘 생긴다.
      const primaryCitizenshipRows = (countryAffiliations ?? []).filter((affiliation) =>
        this.isPrimaryCitizenshipRow(affiliation),
      )
      const extraAffiliations = (countryAffiliations ?? []).filter(
        (affiliation) => !this.isPrimaryCitizenshipRow(affiliation),
      )

      // 역사 국가인 경우 CITIZENSHIP priority=0 소속 생성(FK 미러가 정본)
      if (mainHistoricalId) {
        await this.syncPrimaryCitizenshipSlot(tx, createdPerson.id, {
          historicalCountryId: mainHistoricalId,
        })
      } else if (primaryCitizenshipRows.length) {
        // FK 미러가 없을 때만 배열 행이 슬롯을 채운다. 2행 이상 와도 첫 행만 — 슬롯은 1개 계약.
        const primary = primaryCitizenshipRows[0]
        await this.syncPrimaryCitizenshipSlot(tx, createdPerson.id, {
          countryId: primary.countryId || null,
          historicalCountryId: primary.historicalCountryId || null,
          startDate: primary.startDate || null,
          endDate: primary.endDate || null,
          note: primary.note || null,
        })
      }

      // 추가 국가 소속(다중) 일괄 생성 — 주 국적(countryId)과 별개
      if (extraAffiliations.length) {
        await tx.personCountryAffiliation.createMany({
          data: extraAffiliations.map((a) => ({
            personId: createdPerson.id,
            affiliationType: a.affiliationType as any,
            countryId: a.countryId || null,
            historicalCountryId: a.historicalCountryId || null,
            ...structuredDateColumns('start', a.startDate),
            ...structuredDateColumns('end', a.endDate),
            priority: a.priority ?? 1,
            note: a.note || null,
          })),
        })
      }

      await this.syncPersonPlacesInTx(tx, createdPerson.id, personPlaces, sanitized)

      return createdPerson
    })

    // 응답에 effective countryId(역사적 국가 포함)를 넣기 위해 countryAffiliations 포함해 재조회
    const created = await this.prisma.person.findUnique({
      where: { id: person.id },
      include: {
        countryAffiliations: {
          include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
        },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            isoCode: true,
            defaultNameDisplayOrder: true,
          },
        },
        ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
      },
    })
    if (!created) throw new Error(`Created person ${person.id} not found on re-fetch`)
    return this.mapToPersonResponse(created)
  }

  /**
   * 인물 수정
   * FK 필드 정리 + countryId는 Country에 있을 때만 반영.
   * 역사적 국가면 Person.countryId는 비우고, CITIZENSHIP priority=0 PersonCountryAffiliation에 반영.
   */
  async update(id: string, data: UpdatePersonData): Promise<PersonResponseDto> {
    const sanitized = this.sanitizePersonFkFields(data) as UpdatePersonData & Record<string, unknown>

    // 방어적 하위호환: countryId에 역사국가 id가 오면(구 클라이언트) historicalCountryId로 이관하고
    // countryId(현대 컬럼)는 비운다. 신 프론트는 두 필드를 분리 전송하므로 거의 no-op.
    if (sanitized.countryId && !(sanitized as any).historicalCountryId) {
      const inCountry = await this.prisma.country.findUnique({
        where: { id: sanitized.countryId as string },
        select: { id: true },
      })
      if (!inCountry) {
        const inHistorical = await this.prisma.historicalCountry.findUnique({
          where: { id: sanitized.countryId as string },
          select: { id: true },
        })
        if (inHistorical) (sanitized as any).historicalCountryId = sanitized.countryId
        ;(sanitized as any).countryId = null
      } else if ((sanitized as any).historicalCountryId === undefined) {
        // 현대 주국적으로 전환 시 기존 역사 주국적 FK 및 슬롯도 함께 해제(상호배타 불변식)
        ;(sanitized as any).historicalCountryId = null
      }
    }

    // 역사 주국적이 지정된 경우 현대 countryId는 null로 비워 두 FK가 동시에 남지 않게 보장
    if (typeof (sanitized as any).historicalCountryId === 'string' && (sanitized as any).historicalCountryId) {
      ;(sanitized as any).countryId = null
    }

    // dual-write(F1=A) 슬롯 동기화 키. sanitize가 ''·undefined를 제거하므로
    // undefined=변경없음, null=해제, string=설정. (신 프론트는 주국적 해제 시 null 전송)
    // 주의: 현대 countryId 해제는 더 이상 역사 슬롯을 건드리지 않는다(두 필드 독립).
    const mainHistoricalId = (sanitized as any).historicalCountryId as string | null | undefined

    const spouseRelations = (sanitized as UpdatePersonData).spouseRelations
    delete (sanitized as Record<string, unknown>).spouseRelations
    const countryAffiliations = (sanitized as UpdatePersonData).countryAffiliations
    delete (sanitized as Record<string, unknown>).countryAffiliations
    const sections = (sanitized as UpdatePersonData).sections
    delete (sanitized as Record<string, unknown>).sections
    const nicknames = (sanitized as UpdatePersonData).nicknames
    delete (sanitized as Record<string, unknown>).nicknames
    const personPlaces = (sanitized as UpdatePersonData).personPlaces
    delete (sanitized as Record<string, unknown>).personPlaces
    // 낙관적 동시성 토큰(CC1) — 스칼라 아니므로 person.update 데이터에서 분리.
    const expectedUpdatedAt = (sanitized as UpdatePersonData).expectedUpdatedAt
    delete (sanitized as Record<string, unknown>).expectedUpdatedAt

    const updateData = { ...sanitized } as Parameters<PrismaService['person']['update']>[0]['data']

    // 배우자·섹션·소속은 delete-and-recreate라, 스칼라 update와 함께 하나의 트랜잭션으로
    // 묶는다. 이렇게 하지 않으면 deleteMany가 커밋된 뒤 createMany가 실패(존재하지 않는
    // spouseId FK, 커넥션 단절 등)할 때 결혼/섹션 기록이 무성 소실된다.
    await this.prisma.$transaction(async (tx) => {
      // CC1: 낙관적 동시성 검사 — 클라가 마지막으로 본 updatedAt과 현재 값이 다르면(다른 탭·세션이
      // 먼저 저장) 409로 거부해 stale 스냅샷의 last-write-wins clobber를 막는다. 같은 트랜잭션
      // 내 read→write라 검사 이후 쓰기까지 원자적(MySQL 기본 REPEATABLE READ).
      if (expectedUpdatedAt != null) {
        const current = await tx.person.findUnique({
          where: { id },
          select: { updatedAt: true },
        })
        if (!current) {
          throw new NotFoundException(`인물을 찾을 수 없습니다 (ID: ${id})`)
        }
        if (current.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()) {
          throw new ConflictException(
            '이 인물은 다른 곳에서 먼저 수정되었습니다. 새로고침 후 다시 시도해 주세요.',
          )
        }
      }
      await tx.person.update({
        where: { id },
        data: updateData,
      })

      if (spouseRelations !== undefined) {
        // 이 인물이 얽힌 배우자 행을 canonical(min,max) 페어로 수렴시키되, 통째 delete-recreate가
        // 아니라 페어키로 매칭해 **유지되는 커플은 id를 보존한 채 update**한다. delete-recreate는
        // 매 저장마다 PersonSpouse.id를 새로 발급해 (a) 자녀의 parentMarriageId(FK) 링크를 끊고
        // (b) 배우자와 무관한 인물 편집에도 배우자 행을 churn했다.
        // (폼은 역방향 행도 hydrate하므로 payload가 이 인물의 결혼 전체를 담는다)
        const spouseIdsToLookup = [
          id,
          ...new Set(spouseRelations.map((r) => r.spouseId).filter(Boolean)),
        ]
        const genderRows = await tx.person.findMany({
          where: { id: { in: spouseIdsToLookup } },
          select: { id: true, gender: true },
        })
        const genderById = new Map<string, string | null>(
          genderRows.map((p) => [p.id, p.gender]),
        )
        const desiredRows = this.buildCanonicalSpouseRows(id, spouseRelations, genderById)
        const desiredByKey = new Map(
          desiredRows.map((row) => [`${row.personId}__${row.spouseId}`, row]),
        )
        const existing = await tx.personSpouse.findMany({
          where: { OR: [{ personId: id }, { spouseId: id }] },
          select: {
            id: true,
            personId: true,
            spouseId: true,
            marriageRank: true,
            rankHolderId: true,
            marriageEndReason: true,
            note: true,
          },
        })
        // 정준 방향(personId < spouseId) 행을 먼저 순회하도록 정렬해, 양방향 중복행 정리 시
        // 항상 canonical 행의 id가 kept로 선택되도록 보장한다.
        const sortedExisting = [...existing].sort((a, b) => {
          const aCanon = a.personId < a.spouseId ? 0 : 1
          const bCanon = b.personId < b.spouseId ? 0 : 1
          return aCanon - bCanon
        })
        // canonical 키별 대표 기존 행만 유지하고, 중복·역방향 잔재 행의 메타데이터는 대표 행에 병합한다.
        const keptRowByKey = new Map<
          string,
          {
            id: string
            marriageRank: MarriageRank | null
            rankHolderId: string | null
            marriageEndReason: MarriageEndReason | null
            note: string | null
          }
        >()
        const rowIdsToDelete: string[] = []
        const removedCoupleRowIds: string[] = []
        const duplicateRowMigrations: Array<{ duplicateId: string; keptId: string }> = []
        for (const row of sortedExisting) {
          const [pairPersonId, pairSpouseId] =
            row.personId < row.spouseId ? [row.personId, row.spouseId] : [row.spouseId, row.personId]
          const key = `${pairPersonId}__${pairSpouseId}`
          if (!desiredByKey.has(key)) {
            removedCoupleRowIds.push(row.id)
            rowIdsToDelete.push(row.id)
            continue
          }
          const existingKept = keptRowByKey.get(key)
          if (!existingKept) {
            keptRowByKey.set(key, {
              id: row.id,
              marriageRank: row.marriageRank,
              rankHolderId: row.rankHolderId,
              marriageEndReason: row.marriageEndReason,
              note: row.note,
            })
          } else {
            existingKept.marriageRank = existingKept.marriageRank ?? row.marriageRank
            existingKept.rankHolderId = existingKept.rankHolderId ?? row.rankHolderId
            existingKept.marriageEndReason =
              existingKept.marriageEndReason ?? row.marriageEndReason
            existingKept.note = existingKept.note ?? row.note
            duplicateRowMigrations.push({ duplicateId: row.id, keptId: existingKept.id })
            rowIdsToDelete.push(row.id)
          }
        }
        // 1) 불필요·중복 행 먼저 삭제 — 유지 행을 canonical 방향으로 정규화할 때 unique 충돌 방지.
        // 중복(역방향) 행을 참조하던 자녀의 parentMarriageId는 대표 행(kept.id)으로 이관하고,
        // 완전히 삭제된 커플을 참조하던 자녀의 parentMarriageId만 null로 정리한다.
        if (rowIdsToDelete.length) {
          for (const { duplicateId, keptId } of duplicateRowMigrations) {
            await tx.person.updateMany({
              where: { parentMarriageId: duplicateId },
              data: { parentMarriageId: keptId },
            })
          }
          if (removedCoupleRowIds.length) {
            await tx.person.updateMany({
              where: { parentMarriageId: { in: removedCoupleRowIds } },
              data: { parentMarriageId: null },
            })
          }
          await tx.personSpouse.deleteMany({ where: { id: { in: rowIdsToDelete } } })
        }
        // 2) 유지 커플: id 보존한 채 canonical 방향 + 결혼 메타를 갱신.
        for (const [key, kept] of keptRowByKey) {
          const row = desiredByKey.get(key)!
          // 클라이언트가 marriageRank를 명시하지 않았으면(undefined) 기존(병합된) marriageRank를 보존한다.
          const nextRank =
            row.explicitMarriageRank !== undefined
              ? ((row.marriageRank as MarriageRank | null) ?? null)
              : kept.marriageRank
          // 클라이언트가 rankHolderId를 명시하지 않았고 새 marriageRank가 여전히 비대칭 서열(PRIMARY/SECONDARY/CONCUBINE)이면
          // 기존 rankHolderId를 보존해 반대편(예: 후궁) 프로필 저장·서열 변경 시 rankHolderId가 역전되지 않게 한다.
          const isNextAsymmetric =
            nextRank === 'PRIMARY' || nextRank === 'SECONDARY' || nextRank === 'CONCUBINE'
          const validKeptRankHolderId =
            kept.rankHolderId === row.personId || kept.rankHolderId === row.spouseId
              ? kept.rankHolderId
              : null
          const resolvedRankHolderId =
            row.explicitRankHolderId !== undefined
              ? (row.explicitRankHolderId ?? null)
              : !isNextAsymmetric
                ? null
                : (validKeptRankHolderId ?? (row.rankHolderId ?? null))
          // 클라이언트가 marriageEndReason을 보내지 않은 경우(undefined), 기존 행의 해소 사유를 보존한다.
          const resolvedMarriageEndReason =
            row.explicitMarriageEndReason !== undefined
              ? ((row.explicitMarriageEndReason as MarriageEndReason | null) ?? null)
              : kept.marriageEndReason
          const resolvedNote =
            row.explicitNote !== undefined ? (row.note ?? null) : kept.note
          await tx.personSpouse.update({
            where: { id: kept.id },
            data: {
              personId: row.personId,
              spouseId: row.spouseId,
              marriageStartDate: row.marriageStartDate ?? null,
              marriageStartEra: row.marriageStartEra ?? null,
              marriageStartYear: row.marriageStartYear ?? null,
              marriageStartMonth: row.marriageStartMonth ?? null,
              marriageStartDay: row.marriageStartDay ?? null,
              marriageStartPrecision: row.marriageStartPrecision ?? null,
              marriageEndDate: row.marriageEndDate ?? null,
              marriageEndEra: row.marriageEndEra ?? null,
              marriageEndYear: row.marriageEndYear ?? null,
              marriageEndMonth: row.marriageEndMonth ?? null,
              marriageEndDay: row.marriageEndDay ?? null,
              marriageEndPrecision: row.marriageEndPrecision ?? null,
              marriageEndReason: resolvedMarriageEndReason,
              marriageRank: nextRank,
              rankHolderId: resolvedRankHolderId,
              note: resolvedNote,
            },
          })
          await this.syncChildrenParentMarriageForCouple(tx, row.personId, row.spouseId, kept.id)
        }
        // 3) 신규 커플만 create.
        const rowsToCreate = desiredRows.filter(
          (row) => !keptRowByKey.has(`${row.personId}__${row.spouseId}`),
        )
        for (const {
          explicitMarriageRank: _unusedRank,
          explicitRankHolderId: _unusedRankHolder,
          explicitMarriageEndReason: _unusedEndReason,
          explicitNote: _unusedNote,
          ...row
        } of rowsToCreate) {
          const createdSpouseRow = await tx.personSpouse.create({ data: row })
          await this.syncChildrenParentMarriageForCouple(
            tx,
            row.personId,
            row.spouseId,
            createdSpouseRow.id,
          )
        }
      }

      if ('fatherId' in updateData || 'motherId' in updateData) {
        await this.syncParentMarriageForPerson(tx, id)
      }

      // 전기(생애 서술) 섹션 — id 보존 diff-update(CC3). 기존 delete-and-recreate는 매 저장마다
      // PersonSection.id를 재발급해, 교차 인스턴스(멀티탭·스택 모달)의 serverId 매칭을 무력화하고
      // 상대 저장을 stale 로컬로 덮거나 섹션을 중복 부활시켰다. id로 매칭해 유지 섹션은 update,
      // 신규만 create, 누락은 delete — 유지 섹션의 id가 안정돼 클라 rebase가 정상 동작한다.
      // (클라가 id를 안 보내면 전부 신규 취급 → 기존 delete-recreate와 동일 결과: 하위호환)
      if (sections !== undefined) {
        const existing = await tx.personSection.findMany({
          where: { personId: id },
          select: { id: true },
        })
        const existingIds = new Set(existing.map((row) => row.id))
        const incomingIds = new Set(
          sections.map((s) => s.id).filter((sid): sid is string => !!sid),
        )
        const idsToDelete = [...existingIds].filter((eid) => !incomingIds.has(eid))
        if (idsToDelete.length) {
          await tx.personSection.deleteMany({ where: { id: { in: idsToDelete } } })
        }
        for (let idx = 0; idx < sections.length; idx++) {
          const s = sections[idx]
          const fields = {
            title: s.title,
            content: s.content,
            order: s.order ?? idx,
            sectionType: s.sectionType ?? null,
          }
          if (s.id && existingIds.has(s.id)) {
            await tx.personSection.update({ where: { id: s.id }, data: fields })
          } else {
            await tx.personSection.create({ data: { personId: id, ...fields } })
          }
        }
      }

      // 별칭(아명·출생명 등) — 있으면 통째로 교체(delete-and-recreate)
      if (nicknames !== undefined) {
        await tx.personNickname.deleteMany({ where: { personId: id } })
        const rows = nicknames
          .filter((nick) => nick.nickname?.trim())
          .map((nick) => ({
            personId: id,
            nickname: nick.nickname.trim(),
            // DTO @IsEnum(NicknameType)이 토큰을 보증 — 도메인 계약은 string이라 여기서 좁힘
            type: (nick.type as PersonNicknameType | undefined) || null,
            priority: nick.priority ?? 0,
            reason: nick.reason?.trim() || null,
          }))
        if (rows.length) {
          await tx.personNickname.createMany({ data: rows })
        }
      }

      // 주 국적 슬롯(CITIZENSHIP priority=0)은 인물당 1행 계약(F26).
      // 아래 deleteMany가 슬롯을 보존하므로, 배열에 슬롯 자리 행이 되돌아오면 그대로 createMany 하던
      // 예전 코드는 저장할 때마다 슬롯을 하나씩 늘렸다(구 프론트 왕복분). 배열의 슬롯 행은 슬롯 쓰기로 흡수한다.
      const primaryCitizenshipRows = (countryAffiliations ?? []).filter((affiliation) =>
        this.isPrimaryCitizenshipRow(affiliation),
      )
      const extraAffiliations = countryAffiliations?.filter(
        (affiliation) => !this.isPrimaryCitizenshipRow(affiliation),
      )

      // 역사 국가 변경 시 CITIZENSHIP priority=0 소속 upsert
      if (mainHistoricalId === null) {
        // 주 국적 해제 — 역사국가를 담고 있던 슬롯만 제거(현대 국적 슬롯은 건드리지 않음)
        const existing = await tx.personCountryAffiliation.findFirst({
          where: { personId: id, affiliationType: 'CITIZENSHIP' as any, priority: 0 },
        })
        if (existing?.historicalCountryId) {
          await tx.personCountryAffiliation.delete({ where: { id: existing.id } })
        }
      } else if (mainHistoricalId) {
        await this.syncPrimaryCitizenshipSlot(tx, id, { historicalCountryId: mainHistoricalId })
      } else if (primaryCitizenshipRows.length) {
        // FK 지시(historicalCountryId)가 없을 때만 배열 행이 슬롯을 갱신한다 — FK가 정본.
        const primary = primaryCitizenshipRows[0]
        await this.syncPrimaryCitizenshipSlot(tx, id, {
          countryId: primary.countryId || null,
          historicalCountryId: primary.historicalCountryId || null,
          startDate: primary.startDate || null,
          endDate: primary.endDate || null,
          note: primary.note || null,
        })
      }

      // 추가 국가 소속(다중) — 주 국적(priority 0 CITIZENSHIP)은 보존하고 나머지 전체 교체
      if (countryAffiliations !== undefined) {
        await tx.personCountryAffiliation.deleteMany({
          where: {
            personId: id,
            NOT: { affiliationType: 'CITIZENSHIP' as any, priority: 0 },
          },
        })
        if (extraAffiliations?.length) {
          await tx.personCountryAffiliation.createMany({
            data: extraAffiliations.map((a) => ({
              personId: id,
              affiliationType: a.affiliationType as any,
              countryId: a.countryId || null,
              historicalCountryId: a.historicalCountryId || null,
              ...structuredDateColumns('start', a.startDate),
              ...structuredDateColumns('end', a.endDate),
              priority: a.priority ?? 1,
              note: a.note || null,
            })),
          })
        }
      }

      await this.syncPersonPlacesInTx(tx, id, personPlaces, updateData as Record<string, unknown>)
    })

    // 응답에 effective countryId(역사적 국가 포함)를 넣기 위해 countryAffiliations 포함해 재조회
    const updated = await this.prisma.person.findUnique({
      where: { id },
      include: {
        countryAffiliations: {
          include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
        },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            isoCode: true,
            defaultNameDisplayOrder: true,
          },
        },
        ...PERSON_HISTORICAL_COUNTRY_FOR_NAME,
      },
    })
    if (!updated) throw new Error(`Updated person ${id} not found on re-fetch`)
    return this.mapToPersonResponse(updated)
  }

  /**
   * 인물 삭제
   */
  async delete(id: string): Promise<void> {
    await this.prisma.person.delete({
      where: { id },
    })
  }

  // ========================
  // Career 관리 메서드
  // ========================

  /**
   * YYYY-MM-DD 또는 ISO 날짜 문자열을 Prisma DateTime(Date)으로 변환.
   * undefined = 미전송, null/'' = 명시적 해제(null).
   */
  private toCareerDate(value?: string | Date | null): Date | null | undefined {
    if (value === undefined) return undefined
    if (value === null || value === '') return null
    if (value instanceof Date) return value
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? undefined : parsed
  }

  /**
   * 경력·학력 시작일/종료일 역전 검증 (종료일이 시작일보다 앞설 수 없음).
   * 둘 중 덜 아는 쪽까지만 견준다 — '1950년 3월 ~ 1950년'은 종료가 1950-01-01로 채워져 있어도 역전이 아니다.
   */
  private assertCareerDateRange(
    startDate?: Date | null,
    endDate?: Date | null,
    precision: CareerDatePrecisions = {},
  ): void {
    if (!startDate || !endDate) return
    const known = [precision.startDatePrecision, precision.endDatePrecision]
    const comparable = (date: Date) => {
      if (known.includes('year')) return date.getUTCFullYear()
      if (known.includes('month')) return date.getUTCFullYear() * 12 + date.getUTCMonth()
      return date.getTime()
    }
    if (comparable(endDate) < comparable(startDate)) {
      throw new BadRequestException('종료일이 시작일보다 앞설 수 없습니다.')
    }
  }

  /** 날짜가 바뀌면 정밀도도 함께 정한다 — 안 보냈거나 날짜를 비웠으면 null(옛 '연도만' 표시가 새 날짜에 남지 않게) */
  private async resolveAndAssertUpdateCareerDates(
    delegate: {
      findUnique: (args: any) => Promise<
        ({ startDate?: Date | null; endDate?: Date | null } & CareerDatePrecisions) | null
      >
    },
    id: string,
    startDateInput?: string | Date | null,
    endDateInput?: string | Date | null,
    precision: CareerDatePrecisions = {},
  ): Promise<{ startDate?: Date | null; endDate?: Date | null } & CareerDatePrecisions> {
    const nextStart = this.toCareerDate(startDateInput)
    const nextEnd = this.toCareerDate(endDateInput)
    const startPrecision = nextStart ? (precision.startDatePrecision ?? null) : null
    const endPrecision = nextEnd ? (precision.endDatePrecision ?? null) : null
    if (startDateInput !== undefined || endDateInput !== undefined) {
      const current =
        startDateInput === undefined || endDateInput === undefined
          ? await delegate.findUnique({
              where: { id },
              select: {
                startDate: true,
                endDate: true,
                startDatePrecision: true,
                endDatePrecision: true,
              },
            })
          : null
      this.assertCareerDateRange(
        startDateInput === undefined ? current?.startDate : nextStart,
        endDateInput === undefined ? current?.endDate : nextEnd,
        {
          startDatePrecision:
            startDateInput === undefined ? current?.startDatePrecision : startPrecision,
          endDatePrecision: endDateInput === undefined ? current?.endDatePrecision : endPrecision,
        },
      )
    }
    return {
      ...(startDateInput !== undefined
        ? { startDate: nextStart, startDatePrecision: startPrecision }
        : {}),
      ...(endDateInput !== undefined ? { endDate: nextEnd, endDatePrecision: endPrecision } : {}),
    }
  }

  /**
   * 군인 경력 추가
   */
  async addMilitaryCareer(dto: CreateMilitaryCareerDto): Promise<MilitaryCareerResponseDto> {
    const { images, startDate, endDate, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.militaryCareer.create({
      data: {
        ...careerData,
        branch: careerData.branch || '육군',
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToMilitaryCareerResponse(career)
  }

  /**
   * 기업인 경력 추가
   */
  async addBusinessCareer(dto: CreateBusinessCareerDto): Promise<BusinessCareerResponseDto> {
    const { images, startDate, endDate, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.businessCareer.create({
      data: {
        ...careerData,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToBusinessCareerResponse(career)
  }

  /**
   * 학자 경력 추가
   */
  async addAcademicCareer(dto: CreateAcademicCareerDto): Promise<AcademicCareerResponseDto> {
    const { images, startDate, endDate, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.academicCareer.create({
      data: {
        ...careerData,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToAcademicCareerResponse(career)
  }

  /**
   * 운동선수 경력 추가
   */
  async addAthleteCareer(dto: CreateAthleteCareerDto): Promise<AthleteCareerResponseDto> {
    const { images, startDate, endDate, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.athleteCareer.create({
      data: {
        ...careerData,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToAthleteCareerResponse(career)
  }

  /**
   * 종교인 경력 추가
   */
  async addReligiousCareer(dto: CreateReligiousCareerDto): Promise<ReligiousCareerResponseDto> {
    const { images, startDate, endDate, religion, denomination, rank, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.religiousCareer.create({
      data: {
        ...careerData,
        title: careerData.title ?? rank ?? undefined,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToReligiousCareerResponse(career)
  }

  /**
   * 예술가 경력 추가
   */
  async addArtistCareer(dto: CreateArtistCareerDto): Promise<ArtistCareerResponseDto> {
    const { images, startDate, endDate, artForm, style, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.artistCareer.create({
      data: {
        ...careerData,
        artField: careerData.artField ?? artForm ?? undefined,
        genre: careerData.genre ?? style ?? undefined,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToArtistCareerResponse(career)
  }

  /**
   * 언론인 경력 추가
   */
  async addMediaCareer(dto: CreateMediaCareerDto): Promise<MediaCareerResponseDto> {
    const { images, startDate, endDate, mediaType, role, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.mediaCareer.create({
      data: {
        ...careerData,
        department: careerData.department ?? mediaType ?? undefined,
        beat: careerData.beat ?? role ?? undefined,
        organizationId: careerData.organizationId || '',
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToMediaCareerResponse(career)
  }

  /**
   * 법조인 경력 추가
   */
  async addLegalCareer(dto: CreateLegalCareerDto): Promise<LegalCareerResponseDto> {
    const { images, startDate, endDate, courtLevel, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)
    const mergedSpec = [careerData.specialization, courtLevel]
      .filter((v): v is string => !!v && v.trim().length > 0)
      .join(' · ')
    
    const career = await this.prisma.legalCareer.create({
      data: {
        ...careerData,
        specialization: mergedSpec || undefined,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToLegalCareerResponse(career)
  }

  /**
   * 의료인 경력 추가
   */
  async addMedicalCareer(dto: CreateMedicalCareerDto): Promise<MedicalCareerResponseDto> {
    const { images, startDate, endDate, ...careerData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const career = await this.prisma.medicalCareer.create({
      data: {
        ...careerData,
        organizationId: careerData.organizationId || '',
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToMedicalCareerResponse(career)
  }

  /**
   * 재임 기록의 국가 FK 정리: 빈 문자열/무효 ID 제거, countryId가 역사적 국가 ID면 historicalCountryId로만 저장
   *
   * 두 테이블 어디에도 없는 ID는 무성 드롭하지 않고 BadRequest로 거부한다(F9).
   * 예전에는 필드를 조용히 누락시켜, 오타·삭제된 id를 보내면 '국가 없는 재임'이 200으로 저장되고
   * 어느 수반 목록에도 안 잡히는 유령 기록이 남았다.
   * 빈 값/null(국가 미지정)은 정상 입력이므로 거부 대상이 아니다.
   */
  private async resolveTenureCountryFields(dto: {
    countryId?: string | null
    historicalCountryId?: string | null
  }): Promise<{ countryId?: string | null; historicalCountryId?: string | null }> {
    const result: { countryId?: string | null; historicalCountryId?: string | null } = {}
    const cid = dto.countryId && dto.countryId.trim() !== '' ? dto.countryId.trim() : null
    const hid = dto.historicalCountryId && dto.historicalCountryId.trim() !== '' ? dto.historicalCountryId.trim() : null

    if (cid) {
      const inCountry = await this.prisma.country.findUnique({
        where: { id: cid },
        select: { id: true },
      })
      if (inCountry) {
        result.countryId = cid
      } else {
        // 레거시 이관 경로: 구 클라이언트가 역사국가 id를 countryId 슬롯에 담아 보낸 경우 → historicalCountryId로 재라우팅
        const inHistorical = await this.prisma.historicalCountry.findUnique({
          where: { id: cid },
          select: { id: true },
        })
        if (!inHistorical) {
          throw new BadRequestException(`국가를 찾을 수 없습니다: ${cid}`)
        }
        result.historicalCountryId = cid
      }
    }
    if (hid && result.historicalCountryId === undefined) {
      const inHistorical = await this.prisma.historicalCountry.findUnique({
        where: { id: hid },
        select: { id: true },
      })
      if (!inHistorical) {
        throw new BadRequestException(`역사 국가를 찾을 수 없습니다: ${hid}`)
      }
      result.historicalCountryId = hid
    }
    if (result.countryId && result.historicalCountryId) {
      const bridge = await this.prisma.historicalCountryModernCountry.findFirst({
        where: {
          historicalCountryId: result.historicalCountryId,
          modernCountryId: result.countryId,
        },
        select: { id: true },
      })
      if (!bridge) {
        throw new BadRequestException(
          '지정한 현대 국가와 역사적 국가가 서로 연결되어 있지 않습니다.',
        )
      }
    } else if (!result.countryId && result.historicalCountryId && dto.countryId !== null) {
      const links = await this.prisma.historicalCountryModernCountry.findMany({
        where: { historicalCountryId: result.historicalCountryId },
        select: { modernCountryId: true },
        take: 2,
      })
      if (links.length === 1 && links[0].modernCountryId) {
        result.countryId = links[0].modernCountryId
      }
    }
    return result
  }

  /**
   * 국가원수/왕위 재임 기록 추가
   */
  /**
   * 재임이 가리킬 직위 정의 — 모든 재임은 **DB에 등록된 구체 직책**을 가리킨다(2026-11-27 필수화).
   *
   * - 정의 id가 오면 그것. 단 일반 정의(isGeneric — '각료'·'군 지휘관' 같은 이름 없는 그릇)는 직책이 아니라
   *   고를 수 없다. 이미 그 정의에 묶인 기록을 그대로 다시 저장하는 것만 허용(keepDefinitionId).
   * - 정의 id 없이 이름만 오면 DB 정의로 해석한다: ① 그 부처·부대 전용 직책 ② 그 나라에서 보이는 직책
   *   (전역 또는 그 나라 스코프). 같은 유형을 먼저 고른다.
   * - 어디에도 없으면 400 — 예전엔 일반 정의에 묶고 이름만 문자열로 남겨, 그 직책이 역대 목록·통계·
   *   피커 어디에도 서지 않았다(실DB 123행, 2026-11-27 정리).
   */
  private async resolveDefinitionForWrite(
    positionDefinitionId: string | null | undefined,
    positionType: string | null | undefined,
    context?: {
      title?: string | null
      administrationDepartmentId?: string | null
      militaryUnitId?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
      /** 수정 중인 기록이 이미 가리키는 정의 — 일반 정의라도 '그대로 두기'는 허용 */
      keepDefinitionId?: string | null
    },
  ): Promise<{
    id: string
    positionType: GovernmentPositionType
    title: string
    isMonarchical: boolean
    isGeneric: boolean
    administrationDepartmentId: string | null
    militaryUnitId: string | null
  }> {
    const select = {
      id: true,
      positionType: true,
      title: true,
      isMonarchical: true,
      isGeneric: true,
      administrationDepartmentId: true,
      militaryUnitId: true,
    } as const
    if (positionDefinitionId) {
      const explicitDef = await this.prisma.governmentPositionDefinition.findUnique({
        where: { id: positionDefinitionId },
        select,
      })
      if (!explicitDef) {
        throw new BadRequestException(`직위 정의를 찾을 수 없습니다: ${positionDefinitionId}`)
      }
      if (explicitDef.isGeneric) {
        throw new BadRequestException(
          `'${explicitDef.title}'은(는) 이름 없는 일반 정의라 직책으로 고를 수 없습니다. DB에서 구체 직책을 고르거나 먼저 등록해 주세요.`,
        )
      }
      return explicitDef
    }

    const trimmedTitle = context?.title?.trim() || null
    if (!trimmedTitle) {
      throw new BadRequestException('직책을 DB에서 골라 주세요(positionDefinitionId).')
    }
    const pickSameTypeFirst = <T extends { positionType: GovernmentPositionType }>(rows: T[]): T | null =>
      (positionType ? rows.find((row) => row.positionType === positionType) : undefined) ?? rows[0] ?? null

    /* ① 그 부처·부대 전용 직책 */
    if (context?.administrationDepartmentId || context?.militaryUnitId) {
      const ownedMatches = await this.prisma.governmentPositionDefinition.findMany({
        where: {
          title: trimmedTitle,
          isGeneric: false,
          ...(context.administrationDepartmentId
            ? { administrationDepartmentId: context.administrationDepartmentId }
            : {}),
          ...(context.militaryUnitId ? { militaryUnitId: context.militaryUnitId } : {}),
        },
        select,
      })
      const owned = pickSameTypeFirst(ownedMatches)
      if (owned) return owned
    }

    /* ② 그 나라에서 보이는 직책 — 전역(스코프 0행) 또는 그 나라 스코프. 다른 기관·부대 전용은 제외 */
    const scopeOr = await this.buildCountryScopeOr(
      {
        countryId: context?.countryId ?? undefined,
        historicalCountryId: context?.historicalCountryId ?? undefined,
      },
      { forDefinitionScope: true },
    )
    const catalogMatches = await this.prisma.governmentPositionDefinition.findMany({
      where: {
        title: trimmedTitle,
        isGeneric: false,
        administrationDepartmentId: null,
        militaryUnitId: null,
        OR: [
          { scopes: { none: {} } },
          ...(scopeOr.length > 0 ? [{ scopes: { some: { OR: scopeOr } } }] : []),
        ],
      },
      select: {
        ...select,
        scopes: { select: { id: true } },
      },
    })
    const prioritizedCatalogMatches = [...catalogMatches].sort(
      (left, right) => (right.scopes?.length ?? 0) - (left.scopes?.length ?? 0),
    )
    const catalog = pickSameTypeFirst(prioritizedCatalogMatches)
    if (catalog) {
      const { scopes: _scopes, ...cleanCatalog } = catalog
      return cleanCatalog
    }

    throw new BadRequestException(
      `직책 '${trimmedTitle}'이(가) DB에 없습니다. 직책을 DB에 먼저 등록한 뒤 골라 주세요.`,
    )
  }

  private async areTenureCountryAxesCompatible(
    firstAxis: { countryId?: string | null; historicalCountryId?: string | null },
    secondAxis: { countryId?: string | null; historicalCountryId?: string | null },
    options?: { strictHistoricalMatch?: boolean },
  ): Promise<{ compatible: boolean; reason?: 'historical_mismatch' | 'country_mismatch' }> {
    if (!firstAxis.countryId && !firstAxis.historicalCountryId) return { compatible: true }
    if (!secondAxis.countryId && !secondAxis.historicalCountryId) return { compatible: true }

    if (firstAxis.historicalCountryId && secondAxis.historicalCountryId) {
      if (firstAxis.historicalCountryId === secondAxis.historicalCountryId) {
        return { compatible: true }
      }
      if (options?.strictHistoricalMatch !== false) {
        return { compatible: false, reason: 'historical_mismatch' }
      }
    }
    if (
      firstAxis.countryId &&
      secondAxis.countryId &&
      firstAxis.countryId === secondAxis.countryId &&
      (!firstAxis.historicalCountryId || !secondAxis.historicalCountryId)
    ) {
      return { compatible: true }
    }

    const targetHistoricalId =
      firstAxis.historicalCountryId ?? secondAxis.historicalCountryId
    const targetModernId = firstAxis.historicalCountryId
      ? secondAxis.countryId
      : firstAxis.countryId
    if (targetHistoricalId && targetModernId) {
      const bridge = await this.prisma.historicalCountryModernCountry.findFirst({
        where: {
          historicalCountryId: targetHistoricalId,
          modernCountryId: targetModernId,
        },
        select: { id: true },
      })
      if (bridge) return { compatible: true }
    }
    return { compatible: false, reason: 'country_mismatch' }
  }

  /**
   * 소속 기관(부처)이 재임 기록의 국가(현대·역사 + 브리지)와 호환되는지 검증한다.
   */
  private async assertDepartmentMatchesTenureCountry(
    departmentId: string | null | undefined,
    countryId: string | null | undefined,
    historicalCountryId: string | null | undefined,
  ): Promise<void> {
    if (!departmentId) return
    const dept = await this.prisma.administrationDepartment.findUnique({
      where: { id: departmentId },
      select: { id: true, name: true, countryId: true, historicalCountryId: true },
    })
    if (!dept) {
      throw new BadRequestException(`소속 기관(부처)을 찾을 수 없습니다: ${departmentId}`)
    }
    const check = await this.areTenureCountryAxesCompatible(
      { countryId, historicalCountryId },
      dept,
      { strictHistoricalMatch: true },
    )
    if (!check.compatible) {
      if (check.reason === 'historical_mismatch') {
        throw new BadRequestException(
          `소속 기관(${dept.name})의 역사적 국가와 재임 역사적 국가가 일치하지 않습니다.`,
        )
      }
      throw new BadRequestException(
        `소속 기관(${dept.name})의 국가와 재임 국가가 일치하지 않습니다.`,
      )
    }
  }

  /**
   * 소속 군사 사령부·부대가 재임 기록의 국가(현대·역사 + 브리지)와 호환되는지 검증한다.
   */
  private async assertMilitaryUnitMatchesTenureCountry(
    militaryUnitId: string | null | undefined,
    countryId: string | null | undefined,
    historicalCountryId: string | null | undefined,
  ): Promise<void> {
    if (!militaryUnitId) return
    const unit = await this.prisma.militaryUnit.findUnique({
      where: { id: militaryUnitId },
      select: { id: true, name: true, countryId: true, historicalCountryId: true },
    })
    if (!unit) {
      throw new BadRequestException(`소속 군사 사령부·부대를 찾을 수 없습니다: ${militaryUnitId}`)
    }
    const check = await this.areTenureCountryAxesCompatible(
      { countryId, historicalCountryId },
      unit,
      { strictHistoricalMatch: true },
    )
    if (!check.compatible) {
      if (check.reason === 'historical_mismatch') {
        throw new BadRequestException(
          `소속 군사 부대(${unit.name})의 역사적 국가와 재임 역사적 국가가 일치하지 않습니다.`,
        )
      }
      throw new BadRequestException(
        `소속 군사 부대(${unit.name})의 국가와 재임 국가가 일치하지 않습니다.`,
      )
    }
  }

  /**
   * 소속 행정부(cabinetId)가 재임 기록의 국가·성격(비군주·비수반·비군령지휘관)과 호환되는지 검증한다.
   */
  private async assertCabinetMatchesTenure(
    cabinetId: string | null | undefined,
    countryId: string | null | undefined,
    historicalCountryId: string | null | undefined,
    isMonarchical?: boolean,
    positionType?: string | null,
    tenureId?: string | null,
    militaryUnitId?: string | null,
  ): Promise<void> {
    if (!cabinetId) return
    if (isMonarchical) {
      throw new BadRequestException('군주 재위 기록은 행정부 각료로 편입할 수 없습니다.')
    }
    if (positionType === 'HEAD_OF_STATE' || positionType === 'HEAD_OF_GOVERNMENT') {
      throw new BadRequestException(
        '국가원수·행정수반 재임은 행정부의 수반이므로 하위 각료로 편입할 수 없습니다.',
      )
    }
    if (positionType === 'MILITARY_COMMANDER' || Boolean(militaryUnitId)) {
      throw new BadRequestException(
        '군사 지휘관(최고사령부·참모본부·야전부대) 재임은 행정부·내각 각료로 편입할 수 없습니다. 국방부 장관 등 군정 부처 각료만 편입할 수 있습니다.',
      )
    }
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: {
        id: true,
        name: true,
        countryId: true,
        historicalCountryId: true,
        headTenure: {
          select: { id: true, countryId: true, historicalCountryId: true },
        },
      },
    })
    if (!cabinet) {
      throw new BadRequestException(`소속 행정부를 찾을 수 없습니다: ${cabinetId}`)
    }
    if (tenureId && cabinet.headTenure?.id === tenureId) {
      throw new BadRequestException('행정부 수반 자신을 같은 행정부의 하위 각료로 편입할 수 없습니다.')
    }
    const cabinetAxis =
      cabinet.countryId || cabinet.historicalCountryId
        ? {
            countryId: cabinet.countryId ?? null,
            historicalCountryId: cabinet.historicalCountryId ?? null,
          }
        : cabinet.headTenure
    if (cabinetAxis) {
      const check = await this.areTenureCountryAxesCompatible(
        { countryId, historicalCountryId },
        cabinetAxis,
        { strictHistoricalMatch: true },
      )
      if (!check.compatible) {
        throw new BadRequestException(
          `소속 행정부${cabinet.name ? `(${cabinet.name})` : ''}의 국가·시대와 재임 국가·시대가 일치하지 않습니다.`,
        )
      }
    }
  }

  private async syncTenureCabinetMemberships(
    tenureId: string,
    cabinetIds: string[],
    departmentId: string | null | undefined,
    roleTitle: string | null | undefined,
  ): Promise<void> {
    if (!this.prisma.cabinetMember) return
    const uniqueCabinetIds = [...new Set(cabinetIds.filter(Boolean))]
    await this.prisma.cabinetMember.deleteMany({
      where: {
        tenureId,
        ...(uniqueCabinetIds.length > 0
          ? { cabinetId: { notIn: uniqueCabinetIds } }
          : {}),
      },
    })
    for (const targetCabinetId of uniqueCabinetIds) {
      const existing = await this.prisma.cabinetMember.findUnique({
        where: {
          cabinetId_tenureId: {
            cabinetId: targetCabinetId,
            tenureId,
          },
        },
      })
      if (!existing) {
        await this.prisma.cabinetMember.create({
          data: {
            cabinetId: targetCabinetId,
            tenureId,
            administrationDepartmentId: departmentId ?? null,
            roleTitle: roleTitle ?? null,
          },
        })
      } else if (departmentId !== undefined) {
        await this.prisma.cabinetMember.update({
          where: { id: existing.id },
          data: { administrationDepartmentId: departmentId ?? null },
        })
      }
    }
  }

  /**
   * 직위 정의(positionDefinitionId)가 재임 기록의 국가·시대와 호환되는지 검증한다.
   * - 일반 정의(isGeneric)이거나 국가가 없는 전역 재임이면 통과
   * - 정의에 소속 부처(administrationDepartment)가 있고 특정 국가에 속해 있다면 재임 국가와 호환되어야 함
   * - 정의에 적용 국가 범위(scopes)가 1개 이상 설정되어 있다면(전역이 아닌 특정 국가 전용 직위),
   *   최소 1개의 스코프가 재임 국가·시대와 호환되어야 함
   */
  private async assertDefinitionMatchesTenureCountry(
    definitionId: string | null | undefined,
    countryId: string | null | undefined,
    historicalCountryId: string | null | undefined,
  ): Promise<void> {
    if (!definitionId) return
    if (!countryId && !historicalCountryId) return
    const def = await this.prisma.governmentPositionDefinition.findUnique({
      where: { id: definitionId },
      select: {
        id: true,
        title: true,
        isGeneric: true,
        administrationDepartment: {
          select: { id: true, name: true, countryId: true, historicalCountryId: true },
        },
        scopes: {
          select: { countryId: true, historicalCountryId: true },
        },
      },
    })
    if (!def || def.isGeneric) return

    if (
      def.administrationDepartment &&
      (def.administrationDepartment.countryId || def.administrationDepartment.historicalCountryId)
    ) {
      const deptCheck = await this.areTenureCountryAxesCompatible(
        { countryId, historicalCountryId },
        def.administrationDepartment,
        { strictHistoricalMatch: true },
      )
      if (!deptCheck.compatible) {
        throw new BadRequestException(
          `직위 정의(${def.title})가 귀속된 국가 기관(${def.administrationDepartment.name})의 국가·시대와 재임 국가·시대가 일치하지 않습니다.`,
        )
      }
    }

    const activeScopes = (def.scopes ?? []).filter(
      (s) => Boolean(s.countryId || s.historicalCountryId),
    )
    if (activeScopes.length > 0) {
      let matched = false
      for (const scope of activeScopes) {
        const check = await this.areTenureCountryAxesCompatible(
          { countryId, historicalCountryId },
          scope,
          { strictHistoricalMatch: true },
        )
        if (check.compatible) {
          matched = true
          break
        }
      }
      if (!matched) {
        throw new BadRequestException(
          `직위 정의(${def.title})의 적용 국가 범위와 재임 국가·시대가 일치하지 않습니다.`,
        )
      }
    }
  }

  /**
   * 재임 기록에 선거 출마 기록(electionCandidacyId)을 연결할 때
   * 1) 출마 기록 존재 여부
   * 2) 출마자(personId) 일치 여부
   * 3) 이미 다른 재임 기록에 연결되었는지(1:1 중복 연결 방지)
   * 4) 선거의 관할 국가·시대와 재임 국가·시대 호환 여부
   * 를 검증한다.
   */
  private async assertElectionCandidacyMatchesTenure(
    electionCandidacyId: string | null | undefined,
    personId: string | null | undefined,
    countryId: string | null | undefined,
    historicalCountryId: string | null | undefined,
    tenureId?: string,
  ): Promise<void> {
    if (!electionCandidacyId) return
    if (!this.prisma.electionCandidacy?.findUnique) return
    const candidacy = await this.prisma.electionCandidacy.findUnique({
      where: { id: electionCandidacyId },
      select: {
        id: true,
        personId: true,
        election: {
          select: { id: true, name: true, countryId: true, historicalCountryId: true },
        },
        resultingTenure: {
          select: { id: true },
        },
      },
    })
    if (!candidacy) {
      throw new NotFoundException(`연결할 선거 출마 기록을 찾을 수 없습니다: ${electionCandidacyId}`)
    }
    if (candidacy.personId && personId && candidacy.personId !== personId) {
      throw new BadRequestException(
        '다른 인물의 선거 출마 기록을 이 인물의 재임 기록에 연결할 수 없습니다.',
      )
    }
    if (candidacy.resultingTenure && candidacy.resultingTenure.id !== tenureId) {
      throw new ConflictException(
        '이미 다른 재임 기록에 연결된 선거 출마 기록입니다.',
      )
    }
    if (
      candidacy.election &&
      (candidacy.election.countryId || candidacy.election.historicalCountryId) &&
      (countryId || historicalCountryId)
    ) {
      const check = await this.areTenureCountryAxesCompatible(
        { countryId, historicalCountryId },
        candidacy.election,
        { strictHistoricalMatch: true },
      )
      if (!check.compatible) {
        throw new BadRequestException(
          `연결할 선거(${candidacy.election.name})의 국가·시대와 재임 국가·시대가 일치하지 않습니다.`,
        )
      }
    }
  }

  private async assertAccessionEventExists(
    accessionEventId: string | null | undefined,
  ): Promise<void> {
    if (!accessionEventId) return
    if (!this.prisma.event?.findFirst) return
    const ev = await this.prisma.event.findFirst({
      where: { id: accessionEventId, deletedAt: null },
      select: { id: true },
    })
    if (!ev) {
      throw new NotFoundException(`연결할 취임·즉위 사건을 찾을 수 없습니다: ${accessionEventId}`)
    }
  }

  /**
   * 대수 충돌 시 그 대수를 이미 가진 기록을 찾아 사용자 문구로 — 유일 키(정치체·범위·정의·대수·기수)와 같은 조건.
   * 찾다 실패하면 null(호출부가 일반 문구로 폴백) — 안내를 만들다 원래 409를 500으로 바꾸지 않는다.
   */
  private async describeTenureOrdinalConflict(key: {
    polityId: string | null
    positionDefinitionId: string
    definitionTitle: string | null
    ordinal: number | null
    subTermNumber: number | null
    scopeEntityKey: string
    personId: string | null
    excludeTenureId?: string
  }): Promise<string | null> {
    if (key.ordinal == null || !key.polityId) return null
    try {
      const holder = await this.prisma.governmentPositionTenure.findFirst({
        where: {
          polityId: key.polityId,
          positionDefinitionId: key.positionDefinitionId,
          ordinal: key.ordinal,
          subTermKey: key.subTermNumber ?? 0,
          // 앱은 ''를 쓰지만 DB 트리거가 COALESCE(부처, 부대, 'POLITY_ROOT')로 저장한다
          scopeEntityKey: key.scopeEntityKey || 'POLITY_ROOT',
          ...(key.excludeTenureId && { id: { not: key.excludeTenureId } }),
        },
        select: {
          personId: true,
          title: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
          person: { select: { name: true } },
        },
      })
      if (!holder) return null
      return buildTenureOrdinalConflictMessage({
        definitionTitle: key.definitionTitle,
        ordinal: key.ordinal,
        subTermNumber: key.subTermNumber,
        personId: key.personId,
        holder: {
          personId: holder.personId,
          personName: holder.person?.name ?? null,
          title: holder.title,
          startEra: holder.startEra,
          startYear: holder.startYear,
          endEra: holder.endEra,
          endYear: holder.endYear,
        },
      })
    } catch {
      return null
    }
  }

  /** 수정 때의 대수 충돌 — 저장된 행 위에 이번 수정값을 덮어 '저장하려던 모양'의 키를 만든다 */
  private async describeUpdatedTenureOrdinalConflict(
    id: string,
    updateData: Record<string, unknown>,
  ): Promise<string | null> {
    try {
      const current = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: {
          personId: true,
          countryId: true,
          historicalCountryId: true,
          positionDefinitionId: true,
          ordinal: true,
          subTermNumber: true,
          scopeEntityKey: true,
        },
      })
      if (!current) return null
      const pick = <T>(field: string, stored: T): T => (updateData[field] !== undefined ? (updateData[field] as T) : stored)
      const historicalCountryId = pick('historicalCountryId', current.historicalCountryId)
      const countryId = pick('countryId', current.countryId)
      const positionDefinitionId = pick('positionDefinitionId', current.positionDefinitionId)
      const definition = await this.prisma.governmentPositionDefinition.findUnique({
        where: { id: positionDefinitionId },
        select: { title: true },
      })
      return this.describeTenureOrdinalConflict({
        polityId: historicalCountryId ?? countryId ?? null,
        positionDefinitionId,
        definitionTitle: definition?.title ?? null,
        ordinal: pick('ordinal', current.ordinal),
        subTermNumber: pick('subTermNumber', current.subTermNumber),
        scopeEntityKey: pick('scopeEntityKey', current.scopeEntityKey),
        personId: current.personId,
        excludeTenureId: id,
      })
    } catch {
      return null
    }
  }

  async addGovernmentPositionTenure(dto: CreateGovernmentPositionTenureDto, accountId?: string): Promise<any> {
    const countryFields = await this.resolveTenureCountryFields({
      countryId: dto.countryId,
      historicalCountryId: dto.historicalCountryId,
    })
    // 직위 정의는 필수 — 정의 id, 또는 이름이 가리키는 DB 직책(기관·부대 전용 → 그 나라 카탈로그). 없으면 400
    const definition = await this.resolveDefinitionForWrite(dto.positionDefinitionId, dto.positionType, {
      title: dto.title,
      administrationDepartmentId: dto.administrationDepartmentId,
      militaryUnitId: dto.militaryUnitId,
      countryId: countryFields.countryId,
      historicalCountryId: countryFields.historicalCountryId,
    })
    if (dto.positionDefinitionId) {
      await this.assertDefinitionMatchesTenureCountry(
        definition.id,
        countryFields.countryId,
        countryFields.historicalCountryId,
      )
    }
    await this.assertDepartmentMatchesTenureCountry(
      dto.administrationDepartmentId,
      countryFields.countryId,
      countryFields.historicalCountryId,
    )
    await this.assertMilitaryUnitMatchesTenureCountry(
      dto.militaryUnitId,
      countryFields.countryId,
      countryFields.historicalCountryId,
    )
    const targetCabinetIds =
      dto.cabinetIds !== undefined && dto.cabinetIds !== null
        ? [...new Set(dto.cabinetIds.filter(Boolean))]
        : dto.cabinetId
          ? [dto.cabinetId]
          : []
    for (const targetCabId of targetCabinetIds) {
      await this.assertCabinetMatchesTenure(
        targetCabId,
        countryFields.countryId,
        countryFields.historicalCountryId,
        definition.isMonarchical,
        definition.positionType,
        null,
        dto.militaryUnitId ?? definition.militaryUnitId ?? null,
      )
    }
    if (dto.partyId && this.prisma.politicalParty?.findUnique) {
      const partyRow = await this.prisma.politicalParty.findUnique({
        where: { id: dto.partyId },
        select: { id: true },
      })
      if (!partyRow) {
        throw new NotFoundException(`소속 정당을 찾을 수 없습니다: ${dto.partyId}`)
      }
    }
    await this.assertElectionCandidacyMatchesTenure(
      dto.electionCandidacyId,
      dto.personId,
      countryFields.countryId,
      countryFields.historicalCountryId,
    )
    await this.assertAccessionEventExists(dto.accessionEventId)
    if (dto.chamberId && this.prisma.chamber?.findUnique) {
      const chRow = await this.prisma.chamber.findUnique({
        where: { id: dto.chamberId },
        select: { id: true },
      })
      if (!chRow) {
        throw new NotFoundException(`소속 의회 원(Chamber)을 찾을 수 없습니다: ${dto.chamberId}`)
      }
    }

    // 직위 정의에 특정 국가 기관(administrationDepartmentId)이나 군 부대(militaryUnitId)가 지정되어 있고 호출자가 비웠다면 호환 시 자동 매핑
    let effectiveDepartmentId = dto.administrationDepartmentId || undefined
    if (!effectiveDepartmentId && definition.administrationDepartmentId) {
      const defDept = await this.prisma.administrationDepartment.findUnique({
        where: { id: definition.administrationDepartmentId },
        select: { id: true, countryId: true, historicalCountryId: true },
      })
      if (defDept) {
        const check = await this.areTenureCountryAxesCompatible(
          { countryId: countryFields.countryId, historicalCountryId: countryFields.historicalCountryId },
          defDept,
          { strictHistoricalMatch: true },
        )
        if (check.compatible) {
          effectiveDepartmentId = defDept.id
        }
      }
    }
    let effectiveMilitaryUnitId = dto.militaryUnitId || undefined
    if (!effectiveMilitaryUnitId && definition.militaryUnitId) {
      const defUnit = await this.prisma.militaryUnit.findUnique({
        where: { id: definition.militaryUnitId },
        select: { id: true, countryId: true, historicalCountryId: true },
      })
      if (defUnit) {
        const check = await this.areTenureCountryAxesCompatible(
          { countryId: countryFields.countryId, historicalCountryId: countryFields.historicalCountryId },
          defUnit,
          { strictHistoricalMatch: true },
        )
        if (check.compatible) {
          effectiveMilitaryUnitId = defUnit.id
        }
      }
    }
    const primaryCabinetId = targetCabinetIds[0] ?? undefined
    const resolvedSpecificTitle = specificTitle(dto.title, definition.title)

    // 기간 — 구조화(startDateInfo)가 오면 그것, 아니면 레거시 ISO 문자열의 날짜 부분 + 정밀도.
    // 어느 쪽이든 구조화 칸이 정본이고 DATETIME·키는 그 파생(DB 트리거도 같은 규칙으로 다시 맞춘다)
    const startEdge = edgeFromInput(dto.startDateInfo, dto.startDate, dto.startDatePrecision)
    if (!startEdge) throw new BadRequestException('시작일(startDate 또는 startDateInfo)이 필요합니다')
    const period = periodColumnsFromEdges(
      startEdge,
      edgeFromInput(dto.endDateInfo, dto.endDate, dto.endDatePrecision ?? dto.startDatePrecision),
    )
    let resolvedRankId: string | undefined = dto.militaryRankId || undefined
    let resolvedRankTitle: string | undefined = dto.rankTitle?.trim() || undefined
    if (resolvedRankId && this.prisma.militaryRank?.findUnique) {
      const rankRow = await this.prisma.militaryRank.findUnique({
        where: { id: resolvedRankId },
        select: { id: true, name: true },
      })
      if (!rankRow) {
        throw new NotFoundException(`군 계급을 찾을 수 없습니다: ${resolvedRankId}`)
      }
      if (!resolvedRankTitle) {
        resolvedRankTitle = rankRow.name
      }
    }

    const createdTenure = await this.prisma.governmentPositionTenure.create({
      data: {
        ...period,
        ordinal: dto.ordinal ?? null,
        regnalName: dto.regnalName ?? null,
        dynastyOrdinal: dto.dynastyOrdinal ?? null,
        personId: dto.personId,
        positionType: definition.positionType,
        title: resolvedSpecificTitle,
        titleEn: dto.titleEn ?? undefined,
        militaryRankId: resolvedRankId,
        militaryRoleKind: (dto.militaryRoleKind as any) ?? undefined,
        rankTitle: resolvedRankTitle,
        partyId: dto.partyId || undefined,
        showPositionInfo: dto.showPositionInfo !== false, // 기본값 true
        ...(countryFields.countryId != null && { countryId: countryFields.countryId }),
        ...(countryFields.historicalCountryId != null && {
          historicalCountryId: countryFields.historicalCountryId,
        }),
        positionDefinitionId: definition.id,
        subTermNumber: dto.subTermNumber,
        accessionEventId: dto.accessionEventId ?? undefined,
        appointmentMethod: dto.appointmentMethod as any,
        appointmentDetail: dto.appointmentDetail,
        endReason: dto.endReason as any,
        endReasonDetail: dto.endReasonDetail,
        notes: dto.notes,
        priority: dto.priority,
        cabinetId: primaryCabinetId,
        administrationDepartmentId: effectiveDepartmentId,
        militaryUnitId: effectiveMilitaryUnitId,
        scopeEntityKey: effectiveDepartmentId ?? effectiveMilitaryUnitId ?? '',
        electionCandidacyId: dto.electionCandidacyId ?? undefined,
        chamberId:
          definition.positionType === 'LEGISLATOR'
            ? (dto.chamberId || undefined)
            : undefined,
      },
      select: { id: true },
    }).catch(async (error: unknown) =>
      translateTenureWriteError(
        error,
        isTenureOrdinalConflict(error)
          ? await this.describeTenureOrdinalConflict({
              polityId: countryFields.historicalCountryId ?? countryFields.countryId ?? null,
              positionDefinitionId: definition.id,
              definitionTitle: definition.title,
              ordinal: dto.ordinal ?? null,
              subTermNumber: dto.subTermNumber ?? null,
              scopeEntityKey: effectiveDepartmentId ?? effectiveMilitaryUnitId ?? '',
              personId: dto.personId ?? null,
            })
          : null,
      ),
    )

    if (targetCabinetIds.length > 0) {
      await this.syncTenureCabinetMemberships(
        createdTenure.id,
        targetCabinetIds,
        effectiveDepartmentId ?? null,
        resolvedSpecificTitle ?? definition.title,
      )
    }

    const tenure = await this.prisma.governmentPositionTenure.findUnique({
      where: { id: createdTenure.id },
      include: {
        positionDefinition: true,
        administrationDepartment: {
          select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
        },
        militaryUnit: {
          select: { id: true, name: true, abbreviation: true, unitType: true, branch: true },
        },
        militaryRank: {
          select: {
            id: true,
            name: true,
            nameLocal: true,
            nameEn: true,
            abbreviation: true,
            category: true,
            rankOrder: true,
            natoCode: true,
            branch: true,
          },
        },
        party: { select: { id: true, name: true, shortName: true, brandColor: true } },
        country: true,
        historicalCountry: true,
        person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
        cabinet: {
          include: {
            headTenure: {
              include: { person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME } },
            },
          },
        },
        cabinetMemberships: {
          include: {
            cabinet: { select: { id: true, name: true } },
          },
        },
        headedCabinets: { select: { id: true, name: true } },
        electionCandidacy: {
          select: {
            id: true,
            election: {
              select: {
                id: true,
                name: true,
                pollDate: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            party: { select: { id: true, name: true } },
          },
        },
        chamber: {
          select: { id: true, name: true, localName: true, role: true },
        },
      },
    })

    // BigInt를 문자열로 변환 + 기원전·고대 구조화 날짜를 부호 날짜 문자열로 복원
    return serializeBigInt(asOfficeHolding(tenure!))
  }

  /**
   * 국가원수/왕위 재임 기록 수정
   */
  async updateGovernmentPositionTenure(id: string, dto: Partial<CreateGovernmentPositionTenureDto>): Promise<any> {
    const updateData: any = {}

    // 직위 정의·종류·직함 — 정의가 정본. 정의를 비우거나(null) 종류를 바꾸거나, 일반 정의에 묶인 기록의
    // 이름을 바꾸면 그 이름을 DB 직책으로 해석한다(없으면 400). 직함은 정의 이름과 같으면 비운다(구체 직함만 저장)
    if (dto.positionDefinitionId !== undefined || dto.positionType || dto.title !== undefined) {
      const current = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: {
          title: true,
          administrationDepartmentId: true,
          militaryUnitId: true,
          countryId: true,
          historicalCountryId: true,
          positionDefinition: {
            select: {
              id: true,
              positionType: true,
              title: true,
              isMonarchical: true,
              isGeneric: true,
              administrationDepartmentId: true,
              militaryUnitId: true,
            },
          },
        },
      })
      if (!current) throw new NotFoundException('재임 기록을 찾을 수 없습니다')
      let definition = current.positionDefinition
      if (dto.positionDefinitionId) {
        definition = await this.resolveDefinitionForWrite(dto.positionDefinitionId, undefined)
      } else if (
        dto.positionDefinitionId === null ||
        (dto.positionType && dto.positionType !== definition.positionType) ||
        definition.isGeneric
      ) {
        definition = await this.resolveDefinitionForWrite(
          undefined,
          dto.positionType ?? definition.positionType,
          {
            title: dto.title !== undefined ? dto.title : current.title,
            administrationDepartmentId:
              dto.administrationDepartmentId !== undefined
                ? dto.administrationDepartmentId
                : current.administrationDepartmentId,
            militaryUnitId:
              dto.militaryUnitId !== undefined ? dto.militaryUnitId : current.militaryUnitId,
            countryId: dto.countryId !== undefined ? dto.countryId : current.countryId,
            historicalCountryId:
              dto.historicalCountryId !== undefined
                ? dto.historicalCountryId
                : current.historicalCountryId,
          },
        )
      }
      updateData.positionDefinitionId = definition.id
      updateData.positionType = definition.positionType
      updateData.title = specificTitle(dto.title !== undefined ? dto.title : current.title, definition.title)
    }
    if (dto.titleEn !== undefined) updateData.titleEn = dto.titleEn
    if (dto.militaryRoleKind !== undefined) {
      updateData.militaryRoleKind = (dto.militaryRoleKind as any) || null
    }
    if (dto.militaryRankId !== undefined) {
      if (dto.militaryRankId) {
        const rankRow = this.prisma.militaryRank?.findUnique
          ? await this.prisma.militaryRank.findUnique({
              where: { id: dto.militaryRankId },
              select: { id: true, name: true },
            })
          : { id: dto.militaryRankId, name: dto.rankTitle?.trim() || '' }
        if (!rankRow) {
          throw new NotFoundException(`군 계급을 찾을 수 없습니다: ${dto.militaryRankId}`)
        }
        updateData.militaryRankId = rankRow.id
        if (dto.rankTitle === undefined || !dto.rankTitle?.trim()) {
          updateData.rankTitle = rankRow.name || null
        } else {
          updateData.rankTitle = dto.rankTitle.trim()
        }
      } else {
        updateData.militaryRankId = null
        if (dto.rankTitle !== undefined) {
          updateData.rankTitle = dto.rankTitle?.trim() || null
        }
      }
    } else if (dto.rankTitle !== undefined) {
      updateData.rankTitle = dto.rankTitle?.trim() || null
    }
    if (dto.partyId !== undefined) {
      if (dto.partyId && this.prisma.politicalParty?.findUnique) {
        const partyRow = await this.prisma.politicalParty.findUnique({
          where: { id: dto.partyId },
          select: { id: true },
        })
        if (!partyRow) {
          throw new NotFoundException(`소속 정당을 찾을 수 없습니다: ${dto.partyId}`)
        }
      }
      updateData.partyId = dto.partyId || null
    }
    if (dto.showPositionInfo !== undefined) updateData.showPositionInfo = dto.showPositionInfo
    if (dto.countryId !== undefined || dto.historicalCountryId !== undefined) {
      const existingCountry = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: { countryId: true, historicalCountryId: true },
      })
      const nextRawHistoricalCountryId =
        dto.historicalCountryId !== undefined
          ? dto.historicalCountryId
          : existingCountry?.historicalCountryId
      const nextRawCountryId =
        dto.countryId !== undefined
          ? dto.countryId
          : dto.historicalCountryId !== undefined && dto.historicalCountryId
            ? undefined
            : existingCountry?.countryId
      const countryFields = await this.resolveTenureCountryFields({
        countryId: nextRawCountryId,
        historicalCountryId: nextRawHistoricalCountryId,
      })
      updateData.countryId = countryFields.countryId ?? null
      updateData.historicalCountryId = countryFields.historicalCountryId ?? null
    }
    if (dto.ordinal !== undefined) updateData.ordinal = dto.ordinal ?? null
    if (dto.subTermNumber !== undefined) updateData.subTermNumber = dto.subTermNumber
    if (dto.regnalName !== undefined) updateData.regnalName = dto.regnalName ?? null
    if (dto.dynastyOrdinal !== undefined) updateData.dynastyOrdinal = dto.dynastyOrdinal ?? null
    if (dto.accessionEventId !== undefined) updateData.accessionEventId = dto.accessionEventId || null
    if (dto.appointmentMethod !== undefined) updateData.appointmentMethod = dto.appointmentMethod as any
    if (dto.appointmentDetail !== undefined) updateData.appointmentDetail = dto.appointmentDetail
    if (dto.endReason !== undefined) updateData.endReason = dto.endReason as any
    if (dto.endReasonDetail !== undefined) updateData.endReasonDetail = dto.endReasonDetail
    if (dto.notes !== undefined) updateData.notes = dto.notes
    if (dto.priority !== undefined) updateData.priority = dto.priority
    if (dto.cabinetIds !== undefined) {
      const normalizedCabIds = dto.cabinetIds ? [...new Set(dto.cabinetIds.filter(Boolean))] : []
      updateData.cabinetId = normalizedCabIds[0] ?? null
    } else if (dto.cabinetId !== undefined) {
      updateData.cabinetId = dto.cabinetId || null
    }
    if (dto.administrationDepartmentId !== undefined)
      updateData.administrationDepartmentId = dto.administrationDepartmentId || null
    if (dto.militaryUnitId !== undefined)
      updateData.militaryUnitId = dto.militaryUnitId || null
    if (dto.electionCandidacyId !== undefined)
      updateData.electionCandidacyId = dto.electionCandidacyId || null
    if (dto.chamberId !== undefined)
      updateData.chamberId = dto.chamberId || null

    if (
      updateData.administrationDepartmentId !== undefined ||
      updateData.militaryUnitId !== undefined ||
      updateData.cabinetId !== undefined ||
      dto.cabinetIds !== undefined ||
      updateData.positionDefinitionId !== undefined ||
      updateData.countryId !== undefined ||
      updateData.historicalCountryId !== undefined ||
      updateData.electionCandidacyId !== undefined ||
      updateData.chamberId !== undefined ||
      updateData.accessionEventId !== undefined
    ) {
      const existingForScope = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: {
          personId: true,
          positionType: true,
          administrationDepartmentId: true,
          militaryUnitId: true,
          cabinetId: true,
          electionCandidacyId: true,
          chamberId: true,
          accessionEventId: true,
          countryId: true,
          historicalCountryId: true,
          positionDefinition: {
            select: {
              id: true,
              isMonarchical: true,
              positionType: true,
              administrationDepartmentId: true,
              militaryUnitId: true,
            },
          },
        },
      })
      const effectiveCountryId =
        updateData.countryId !== undefined
          ? updateData.countryId
          : (existingForScope?.countryId ?? null)
      const effectiveHistCountryId =
        updateData.historicalCountryId !== undefined
          ? updateData.historicalCountryId
          : (existingForScope?.historicalCountryId ?? null)
      let effectiveIsMonarchical = Boolean(existingForScope?.positionDefinition?.isMonarchical)
      let effectivePositionType: string | null =
        updateData.positionType ??
        existingForScope?.positionDefinition?.positionType ??
        existingForScope?.positionType ??
        null
      let nextDefDeptId: string | null = null
      let nextDefUnitId: string | null = null
      if (updateData.positionDefinitionId) {
        const nextDef = await this.prisma.governmentPositionDefinition.findUnique({
          where: { id: updateData.positionDefinitionId },
          select: {
            isMonarchical: true,
            positionType: true,
            administrationDepartmentId: true,
            militaryUnitId: true,
          },
        })
        effectiveIsMonarchical = Boolean(nextDef?.isMonarchical)
        effectivePositionType = nextDef?.positionType ?? effectivePositionType
        nextDefDeptId = nextDef?.administrationDepartmentId ?? null
        nextDefUnitId = nextDef?.militaryUnitId ?? null
      }
      const effectiveDefId =
        updateData.positionDefinitionId !== undefined
          ? updateData.positionDefinitionId
          : (existingForScope?.positionDefinition?.id ?? null)
      const defChanged =
        updateData.positionDefinitionId !== undefined &&
        updateData.positionDefinitionId !== existingForScope?.positionDefinition?.id
      const countryChanged =
        (updateData.countryId !== undefined &&
          updateData.countryId !== (existingForScope?.countryId ?? null)) ||
        (updateData.historicalCountryId !== undefined &&
          updateData.historicalCountryId !== (existingForScope?.historicalCountryId ?? null))
      if (effectiveDefId && (defChanged || countryChanged)) {
        await this.assertDefinitionMatchesTenureCountry(
          effectiveDefId,
          effectiveCountryId,
          effectiveHistCountryId,
        )
      }
      // 이 임기가 내각(Cabinet)의 수반(headTenure)인 경우:
      // 1) 비수반 직위로 변경 차단 (군주 친정 내각은 HEAD_OF_STATE 허용)
      // 2) 국가 축 변경 시 이미 소속된 하위 각료와의 국가·시대 불일치 차단
      if (
        updateData.positionDefinitionId !== undefined ||
        updateData.positionType !== undefined ||
        countryChanged
      ) {
        const headCabinets = await this.prisma.cabinet.findMany({
          where: { headTenureId: id },
          select: {
            id: true,
            name: true,
            memberTenures: {
              select: { id: true, countryId: true, historicalCountryId: true },
            },
            members: {
              select: {
                tenure: { select: { id: true, countryId: true, historicalCountryId: true } },
              },
            },
          },
        })
        for (const headCabinet of headCabinets) {
          if (
            effectivePositionType !== 'HEAD_OF_STATE' &&
            effectivePositionType !== 'HEAD_OF_GOVERNMENT'
          ) {
            throw new BadRequestException(
              '이 임기는 행정부의 수반으로 사용 중입니다. 행정부를 먼저 삭제한 뒤 직위를 변경하세요.',
            )
          }
          if (countryChanged) {
            const allMembers = [
              ...headCabinet.memberTenures,
              ...headCabinet.members.map((memberLink) => memberLink.tenure),
            ]
            for (const member of allMembers) {
              const check = await this.areTenureCountryAxesCompatible(
                { countryId: effectiveCountryId, historicalCountryId: effectiveHistCountryId },
                member,
                { strictHistoricalMatch: true },
              )
              if (!check.compatible) {
                throw new BadRequestException(
                  `이 임기가 이끄는 행정부${headCabinet.name ? `(${headCabinet.name})` : ''}의 소속 각료 국가·시대와 변경하려는 국가·시대가 일치하지 않습니다. 소속 각료를 먼저 정리하거나 국가를 맞춰 주세요.`,
                )
              }
            }
          }
        }
      }
      // 직위 정의가 바뀌었을 때 호출자가 부처·부대를 명시하지 않았다면 새 직위 정의의 기본 부처·부대와 동기화
      if (
        updateData.positionDefinitionId &&
        dto.administrationDepartmentId === undefined &&
        nextDefDeptId &&
        (!existingForScope?.administrationDepartmentId ||
          existingForScope.administrationDepartmentId ===
            existingForScope.positionDefinition?.administrationDepartmentId)
      ) {
        const defDept = await this.prisma.administrationDepartment.findUnique({
          where: { id: nextDefDeptId },
          select: { id: true, countryId: true, historicalCountryId: true },
        })
        if (defDept) {
          const check = await this.areTenureCountryAxesCompatible(
            { countryId: effectiveCountryId, historicalCountryId: effectiveHistCountryId },
            defDept,
            { strictHistoricalMatch: true },
          )
          if (check.compatible) {
            updateData.administrationDepartmentId = defDept.id
          }
        }
      }
      if (
        updateData.positionDefinitionId &&
        dto.militaryUnitId === undefined &&
        nextDefUnitId &&
        (!existingForScope?.militaryUnitId ||
          existingForScope.militaryUnitId ===
            existingForScope.positionDefinition?.militaryUnitId)
      ) {
        const defUnit = await this.prisma.militaryUnit.findUnique({
          where: { id: nextDefUnitId },
          select: { id: true, countryId: true, historicalCountryId: true },
        })
        if (defUnit) {
          const check = await this.areTenureCountryAxesCompatible(
            { countryId: effectiveCountryId, historicalCountryId: effectiveHistCountryId },
            defUnit,
            { strictHistoricalMatch: true },
          )
          if (check.compatible) {
            updateData.militaryUnitId = defUnit.id
          }
        }
      }
      const isHeadOrMonarch =
        effectiveIsMonarchical ||
        effectivePositionType === 'HEAD_OF_STATE' ||
        effectivePositionType === 'HEAD_OF_GOVERNMENT'
      if (isHeadOrMonarch && !dto.cabinetId && !dto.cabinetIds?.length && existingForScope?.cabinetId) {
        updateData.cabinetId = null
      }
      const effectiveDeptId =
        updateData.administrationDepartmentId !== undefined
          ? updateData.administrationDepartmentId
          : (existingForScope?.administrationDepartmentId ?? null)
      const effectiveMilitaryUnitId =
        updateData.militaryUnitId !== undefined
          ? updateData.militaryUnitId
          : (existingForScope?.militaryUnitId ?? null)
      updateData.scopeEntityKey = effectiveDeptId ?? effectiveMilitaryUnitId ?? ''

      const effectiveCabinetIds =
        dto.cabinetIds !== undefined && dto.cabinetIds !== null
          ? [...new Set(dto.cabinetIds.filter(Boolean))]
          : updateData.cabinetId !== undefined
            ? updateData.cabinetId
              ? [updateData.cabinetId]
              : []
            : existingForScope?.cabinetId
              ? [existingForScope.cabinetId]
              : []
      const effectiveCandidacyId =
        updateData.electionCandidacyId !== undefined
          ? updateData.electionCandidacyId
          : (existingForScope?.electionCandidacyId ?? null)
      const candidacyChanged =
        updateData.electionCandidacyId !== undefined &&
        updateData.electionCandidacyId !== (existingForScope?.electionCandidacyId ?? null)
      await this.assertDepartmentMatchesTenureCountry(
        effectiveDeptId,
        effectiveCountryId,
        effectiveHistCountryId,
      )
      await this.assertMilitaryUnitMatchesTenureCountry(
        effectiveMilitaryUnitId,
        effectiveCountryId,
        effectiveHistCountryId,
      )
      for (const cabId of effectiveCabinetIds) {
        await this.assertCabinetMatchesTenure(
          cabId,
          effectiveCountryId,
          effectiveHistCountryId,
          effectiveIsMonarchical,
          effectivePositionType,
          id,
          effectiveMilitaryUnitId,
        )
      }
      if (effectiveCandidacyId && (candidacyChanged || countryChanged)) {
        await this.assertElectionCandidacyMatchesTenure(
          effectiveCandidacyId,
          existingForScope?.personId,
          effectiveCountryId,
          effectiveHistCountryId,
          id,
        )
      }
      if (updateData.accessionEventId) {
        await this.assertAccessionEventExists(updateData.accessionEventId)
      }
      if (effectivePositionType && effectivePositionType !== 'LEGISLATOR') {
        if (updateData.chamberId || existingForScope?.chamberId) {
          updateData.chamberId = null
        }
      } else if (updateData.chamberId && this.prisma.chamber?.findUnique) {
        const chRow = await this.prisma.chamber.findUnique({
          where: { id: updateData.chamberId },
          select: { id: true },
        })
        if (!chRow) {
          throw new NotFoundException(`소속 의회 원(Chamber)을 찾을 수 없습니다: ${updateData.chamberId}`)
        }
      }
    }

    // 기간 — 한쪽 끝만 바뀌어도 키·DATETIME·정밀도를 한 덩어리로 다시 계산(안 보낸 끝은 저장값).
    const startTouched =
      dto.startDateInfo !== undefined || dto.startDate !== undefined || dto.startDatePrecision !== undefined
    const endTouched =
      dto.endDateInfo !== undefined || dto.endDate !== undefined || dto.endDatePrecision !== undefined
    if (startTouched || endTouched) {
      const current = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: {
          startDatePrecision: true,
          startEra: true, startYear: true, startMonth: true, startDay: true,
          endEra: true, endYear: true, endMonth: true, endDay: true,
        },
      })
      const stored = (era: any, year: number | null, month: number | null, day: number | null) =>
        year == null ? null : { era: era ?? 'AD', year, month, day }
      const startPrecision =
        dto.startDatePrecision !== undefined ? dto.startDatePrecision : (current?.startDatePrecision ?? null)
      const storedStart = stored(current?.startEra, current?.startYear ?? null, current?.startMonth ?? null, current?.startDay ?? null)
      const start = !startTouched
        ? storedStart
        : dto.startDateInfo !== undefined || dto.startDate !== undefined
          ? edgeFromInput(dto.startDateInfo, dto.startDate, startPrecision)
          : storedStart && truncateEdge(storedStart, startPrecision)
      const end = endTouched
        ? edgeFromInput(dto.endDateInfo, dto.endDate ?? null, dto.endDatePrecision ?? startPrecision)
        : stored(current?.endEra, current?.endYear ?? null, current?.endMonth ?? null, current?.endDay ?? null)
      const period: any = periodColumnsFromEdges(start, end)
      if (!startTouched) {
        delete period.startDate
        delete period.startDatePrecision
      }
      if (!endTouched) delete period.endDate
      Object.assign(updateData, period)
    }

    await this.prisma.governmentPositionTenure.update({
      where: { id },
      data: updateData,
      select: { id: true },
    }).catch(async (error: unknown) =>
      translateTenureWriteError(
        error,
        isTenureOrdinalConflict(error) ? await this.describeUpdatedTenureOrdinalConflict(id, updateData) : null,
      ),
    )

    if (dto.cabinetIds !== undefined || dto.cabinetId !== undefined) {
      const refreshedRow = await this.prisma.governmentPositionTenure.findUnique({
        where: { id },
        select: {
          cabinetId: true,
          administrationDepartmentId: true,
          title: true,
          positionDefinition: { select: { title: true } },
        },
      })
      const nextCabinetIds =
        dto.cabinetIds !== undefined && dto.cabinetIds !== null
          ? [...new Set(dto.cabinetIds.filter(Boolean))]
          : refreshedRow?.cabinetId
            ? [refreshedRow.cabinetId]
            : []
      await this.syncTenureCabinetMemberships(
        id,
        nextCabinetIds,
        refreshedRow?.administrationDepartmentId ?? null,
        refreshedRow?.title ?? refreshedRow?.positionDefinition?.title ?? null,
      )
    }

    const tenure = await this.prisma.governmentPositionTenure.findUnique({
      where: { id },
      include: {
        positionDefinition: true,
        administrationDepartment: {
          select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
        },
        militaryUnit: {
          select: { id: true, name: true, abbreviation: true, unitType: true, branch: true },
        },
        militaryRank: {
          select: {
            id: true,
            name: true,
            nameLocal: true,
            nameEn: true,
            abbreviation: true,
            category: true,
            rankOrder: true,
            natoCode: true,
            branch: true,
          },
        },
        party: { select: { id: true, name: true, shortName: true, brandColor: true } },
        country: true,
        historicalCountry: true,
        person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
        cabinet: {
          include: {
            headTenure: {
              include: { person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME } },
            },
          },
        },
        cabinetMemberships: {
          include: {
            cabinet: { select: { id: true, name: true } },
          },
        },
        headedCabinets: { select: { id: true, name: true } },
        electionCandidacy: {
          select: {
            id: true,
            election: {
              select: {
                id: true,
                name: true,
                pollDate: true,
                countryId: true,
                historicalCountryId: true,
              },
            },
            party: { select: { id: true, name: true } },
          },
        },
        chamber: {
          select: { id: true, name: true, localName: true, role: true },
        },
      },
    })

    return serializeBigInt(asOfficeHolding(tenure!))
  }

  /**
   * 특정 수반 재임(행정부 수반) 하의 각료 목록 — Cabinet 조회 후 memberTenures
   */
  async findSubordinateTenures(headTenureId: string): Promise<any[]> {
    const cabinets = await this.prisma.cabinet.findMany({
      where: { headTenureId },
      select: { id: true },
    })
    if (cabinets.length === 0) return []
    const byTenureId = new Map<string, any>()
    for (const cab of cabinets) {
      const list = await this.findTenuresByCabinetId(cab.id)
      for (const item of list) {
        if (!byTenureId.has(item.id)) byTenureId.set(item.id, item)
      }
    }
    return [...byTenureId.values()]
  }

  /**
   * 같은 CabinetLinkageGroup의 다른 수반 재임에만 있는 업적(동일 사건 eventId)을
   * 각 수반의 achievements 목록에 합쳐서 내려준다(묶인 상대 행정부에서도 사건이 보이게).
   */
  private mergePeerHeadAchievementsIntoOneCabinet(
    cabinet: { headTenure: { id: string; achievements: any[] } | null },
    groupCabinets: Array<{
      linkageGroup?: { eventId?: string | null } | null
      headTenure: { id: string; achievements: any[] } | null
    }>,
  ): void {
    if (!cabinet.headTenure) return
    const ownId = cabinet.headTenure.id
    const groupEventId = groupCabinets[0]?.linkageGroup?.eventId ?? null
    const sharedEventIds = new Set<string>()
    if (groupEventId) sharedEventIds.add(groupEventId)
    for (const groupCab of groupCabinets) {
      if (!groupCab.headTenure) continue
      for (const ach of groupCab.headTenure.achievements ?? []) {
        if (ach.eventId) sharedEventIds.add(ach.eventId)
      }
    }
    const own = [...(cabinet.headTenure.achievements ?? [])]
    const ownIds = new Set(own.map((ach) => ach.id))
    const ownEventKeys = new Set(
      own.map((ach) => ach.eventId).filter((val): val is string => !!val),
    )

    for (const groupCab of groupCabinets) {
      if (!groupCab.headTenure || groupCab.headTenure.id === ownId) continue
      for (const ach of groupCab.headTenure.achievements ?? []) {
        if (ownIds.has(ach.id)) continue
        if (!ach.eventId) continue
        if (!sharedEventIds.has(ach.eventId)) continue
        if (ownEventKeys.has(ach.eventId)) continue
        own.push({ ...ach })
        ownIds.add(ach.id)
        ownEventKeys.add(ach.eventId)
      }
    }
    own.sort((left, right) => {
      const orderLeft = left.orderNum ?? 0
      const orderRight = right.orderNum ?? 0
      if (orderLeft !== orderRight) return orderLeft - orderRight
      const startLeft = left.startDate ? new Date(left.startDate).getTime() : 0
      const startRight = right.startDate ? new Date(right.startDate).getTime() : 0
      return startLeft - startRight
    })
    cabinet.headTenure.achievements = own
  }

  private async mergeLinkagePeerHeadAchievementsForCabinets(
    cabinets: Array<{
      id: string
      linkageGroupId: string | null
      linkageGroup?: { eventId?: string | null } | null
      headTenure: { id: string; achievements: any[] } | null
    }>,
  ): Promise<void> {
    const groupIds = [
      ...new Set(
        cabinets.map((cab) => cab.linkageGroupId).filter((grp): grp is string => !!grp),
      ),
    ]
    if (groupIds.length === 0) return

    const groupCabinetsAll = await this.prisma.cabinet.findMany({
      where: { linkageGroupId: { in: groupIds } },
      include: {
        linkageGroup: { select: { eventId: true } },
        headTenure: {
          include: {
            chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
          },
        },
      },
    })
    const byGroup = new Map<string, typeof groupCabinetsAll>()
    for (const cab of groupCabinetsAll) {
      if (!cab.linkageGroupId) continue
      if (!byGroup.has(cab.linkageGroupId)) byGroup.set(cab.linkageGroupId, [])
      byGroup.get(cab.linkageGroupId)!.push(cab)
    }

    for (const cab of cabinets) {
      if (!cab.linkageGroupId) continue
      const group = byGroup.get(cab.linkageGroupId)
      if (!group || group.length < 2) continue
      this.mergePeerHeadAchievementsIntoOneCabinet(cab, group)
    }
  }

  private formatCabinetRow(cabinet: any): any {
    const cabinetStart =
      cabinet.startYear != null
        ? toSignedDateString(
            cabinet.startEra,
            cabinet.startYear,
            cabinet.startMonth,
            cabinet.startDay,
          )
        : null
    const cabinetEnd =
      cabinet.endYear != null
        ? toSignedDateString(
            cabinet.endEra,
            cabinet.endYear,
            cabinet.endMonth,
            cabinet.endDay,
          )
        : null
    const formattedHead = cabinet.headTenure ? withSignedDates(cabinet.headTenure) : null
    return {
      ...cabinet,
      startDate: cabinetStart ?? formattedHead?.startDate ?? null,
      endDate: cabinetEnd ?? formattedHead?.endDate ?? null,
      headTenure: formattedHead,
    }
  }

  async findCabinetById(cabinetId: string): Promise<any | null> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: { select: { id: true, name: true, flagEmoji: true } },
        historicalCountry: { select: { id: true, name: true } },
        politicalSystem: {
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
          },
        },
        politicalParties: {
          orderBy: [{ createdAt: 'asc' }],
          select: {
            id: true,
            role: true,
            party: {
              select: {
                id: true,
                name: true,
                shortName: true,
                brandColor: true,
              },
            },
          },
        },
        _count: {
          select: {
            members: true,
            memberTenures: true,
            events: true,
            treatySignatories: true,
          },
        },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            party: {
              select: {
                id: true,
                name: true,
                shortName: true,
                brandColor: true,
              },
            },
            country: { select: { id: true, name: true, flagEmoji: true } },
            historicalCountry: { select: { id: true, name: true } },
            chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    if (!cabinet) return null
    await this.mergeLinkagePeerHeadAchievementsForCabinets([cabinet as any])
    return serializeBigInt(this.formatCabinetRow(cabinet))
  }

  async findCabinetByHeadTenureId(headTenureId: string): Promise<any | null> {
    const cabinet = await this.prisma.cabinet.findFirst({
      where: { headTenureId },
      orderBy: [{ startYear: 'asc' }, { createdAt: 'asc' }],
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    if (!cabinet) return null
    await this.mergeLinkagePeerHeadAchievementsForCabinets([cabinet as any])
    return serializeBigInt(this.formatCabinetRow(cabinet))
  }

  async findTenuresByCabinetId(cabinetId: string, _accountId?: string): Promise<any[]> {
    const tenureInclude = {
      person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
      positionDefinition: true,
      administrationDepartment: {
        select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
      },
      militaryUnit: {
        select: { id: true, name: true, abbreviation: true, unitType: true },
      },
      party: { select: { id: true, name: true, shortName: true, brandColor: true } },
      country: true,
      historicalCountry: true,
      achievements: TENURE_ACHIEVEMENTS_INCLUDE,
    } as const

    const [legacyTenures, memberLinks] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: { cabinetId },
        orderBy: [{ startKey: 'asc' }, { startDate: 'asc' }],
        include: tenureInclude,
      }),
      this.prisma.cabinetMember
        ? this.prisma.cabinetMember.findMany({
            where: { cabinetId },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: {
              administrationDepartment: {
                select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
              },
              tenure: { include: tenureInclude },
            },
          })
        : Promise.resolve([]),
    ])

    const isMilitaryCommanderRow = (row: any): boolean => {
      const effPosType =
        row?.positionDefinition?.positionType ?? row?.positionType ?? null
      return effPosType === 'MILITARY_COMMANDER' || Boolean(row?.militaryUnitId)
    }

    const byId = new Map<string, any>()
    for (const link of memberLinks) {
      if (!link.tenure || isMilitaryCommanderRow(link.tenure)) continue
      const mergedTenure = {
        ...link.tenure,
        administrationDepartmentId:
          link.administrationDepartmentId ?? link.tenure.administrationDepartmentId ?? null,
        administrationDepartment:
          link.administrationDepartment ?? link.tenure.administrationDepartment ?? null,
        title: link.roleTitle ?? link.tenure.title,
        cabinetMemberId: link.id,
        isActing: Boolean(link.isActing),
        sortOrder: link.sortOrder ?? 0,
        memberNote: link.note ?? null,
      }
      byId.set(link.tenure.id, mergedTenure)
    }
    for (const legacyRow of legacyTenures) {
      if (isMilitaryCommanderRow(legacyRow)) continue
      if (!byId.has(legacyRow.id)) {
        byId.set(legacyRow.id, legacyRow)
      }
    }

    return [...byId.values()].map((tenureItem) =>
      serializeBigInt(asOfficeHolding(withSignedDates(tenureItem))),
    )
  }

  /**
   * 행정부 한눈에 보기 — 수반(head) + 각료(members) + 여당/연정(parties)을 한 번에.
   * 인물 상세의 재임 카드에서 "같은 행정부 동료"를 보여줄 때 사용.
   */
  async findCabinetOverview(cabinetId: string, accountId?: string): Promise<any | null> {
    const tenureSelect = {
      id: true,
      personId: true,
      countryId: true,
      historicalCountryId: true,
      historicalCountry: {
        select: { id: true, name: true },
      },
      positionType: true,
      title: true,
      titleEn: true,
      rankTitle: true,
      ordinal: true,
      subTermNumber: true,
      regnalName: true,
      regnalEras: REGNAL_ERAS_ORDER,
      startDate: true,
      startEra: true,
      startYear: true,
      startMonth: true,
      startDay: true,
      endDate: true,
      endEra: true,
      endYear: true,
      endMonth: true,
      endDay: true,
      endReason: true,
      administrationDepartmentId: true,
      administrationDepartment: {
        select: { id: true, name: true, abbreviation: true, categoryId: true },
      },
      party: { select: { id: true, name: true, shortName: true, brandColor: true } },
      person: {
        select: {
          id: true,
          name: true,
          surname: true,
          middleName: true,
          nameDisplayOrder: true,
          profileImageUrl: true,
          isAlive: true,
          isDeathDateUnknown: true,
          deathDate: true,
          deathEra: true,
          country: {
            select: { defaultNameDisplayOrder: true, isoCode: true, flagEmoji: true },
          },
        },
      },
      positionDefinition: {
        select: {
          id: true,
          title: true,
          positionType: true,
          isMonarchical: true,
          rank: true,
          categoryId: true,
          administrationDepartmentId: true,
        },
      },
      electionCandidacy: {
        select: {
          id: true,
          result: { select: { voteSharePercent: true, elected: true } },
          election: {
            select: { id: true, name: true, pollDate: true, electionType: true },
          },
        },
      },
    } as const

    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: {
        id: true,
        name: true,
        description: true,
        accountId: true,
        countryId: true,
        historicalCountryId: true,
        startEra: true,
        startYear: true,
        startMonth: true,
        startDay: true,
        endEra: true,
        endYear: true,
        endMonth: true,
        endDay: true,
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        headTenure: { select: tenureSelect },
        members: {
          orderBy: [{ sortOrder: Prisma.SortOrder.asc }, { createdAt: Prisma.SortOrder.asc }],
          select: {
            id: true,
            administrationDepartmentId: true,
            roleTitle: true,
            administrationDepartment: { select: { id: true, name: true, abbreviation: true, categoryId: true } },
            tenure: { select: tenureSelect },
          },
        },
        memberTenures: {
          orderBy: [
            { startKey: Prisma.SortOrder.asc },
            { startDate: Prisma.SortOrder.asc },
          ],
          select: tenureSelect,
        },
        politicalParties: {
          select: {
            id: true,
            role: true,
            notes: true,
            party: { select: { id: true, name: true, shortName: true, brandColor: true } },
          },
        },
      },
    })
    if (!cabinet) return null
    if (accountId != null && cabinet.accountId != null && cabinet.accountId !== accountId) {
      return null
    }
    const { accountId: _ownerAccountId, headTenure, members, memberTenures, ...rest } = cabinet
    const mergedMap = new Map<string, any>()
    for (const memberLink of members ?? []) {
      if (!memberLink.tenure) continue
      mergedMap.set(memberLink.tenure.id, {
        ...withSignedDates(memberLink.tenure),
        administrationDepartmentId:
          memberLink.administrationDepartmentId ?? memberLink.tenure.administrationDepartmentId ?? null,
        administrationDepartment:
          memberLink.administrationDepartment ?? memberLink.tenure.administrationDepartment ?? null,
        title: memberLink.roleTitle ?? memberLink.tenure.title,
      })
    }
    for (const legacyMember of memberTenures ?? []) {
      if (!mergedMap.has(legacyMember.id)) {
        mergedMap.set(legacyMember.id, withSignedDates(legacyMember))
      }
    }
    return serializeBigInt(
      this.formatCabinetRow({
        ...rest,
        headTenure,
        memberTenures: [...mergedMap.values()],
      }),
    )
  }

  async findCabinets(params: {
    countryId?: string
    historicalCountryId?: string
    includeConstituents?: boolean
    search?: string
    activeAtYear?: number
    currentOnly?: boolean
    linkedOnly?: boolean
    take?: number
  }): Promise<any[]> {
    const trimmedSearch = params.search?.trim()
    let linkedHistoricalIds: string[] = []
    if (params.countryId && !params.historicalCountryId) {
      linkedHistoricalIds = await this.prisma.historicalCountryModernCountry
        .findMany({
          where: { modernCountryId: params.countryId },
          select: { historicalCountryId: true },
        })
        .then((rows) => rows.map((row) => row.historicalCountryId))
    }

    const constituentWindows =
      params.historicalCountryId && params.includeConstituents
        ? await resolveConstituentPolityWindows(
            this.prisma,
            params.historicalCountryId,
          )
        : []
    const constituentByMemberId =
      groupConstituentWindowsByMemberId(constituentWindows)
    const targetHistoricalIds = params.historicalCountryId
      ? [params.historicalCountryId, ...constituentByMemberId.keys()]
      : []

    const countryWhere: Prisma.CabinetWhereInput | null = params.historicalCountryId
      ? targetHistoricalIds.length > 1
        ? {
            OR: [
              { historicalCountryId: { in: targetHistoricalIds } },
              {
                headTenure: {
                  historicalCountryId: { in: targetHistoricalIds },
                },
              },
            ],
          }
        : {
            OR: [
              { historicalCountryId: params.historicalCountryId },
              { headTenure: { historicalCountryId: params.historicalCountryId } },
            ],
          }
      : params.countryId
        ? {
            OR: [
              { countryId: params.countryId },
              ...(linkedHistoricalIds.length > 0
                ? [{ historicalCountryId: { in: linkedHistoricalIds } }]
                : []),
              {
                headTenure:
                  linkedHistoricalIds.length > 0
                    ? {
                        OR: [
                          { countryId: params.countryId },
                          { historicalCountryId: { in: linkedHistoricalIds } },
                        ],
                      }
                    : { countryId: params.countryId },
              },
            ],
          }
        : null

    const searchWhere: Prisma.CabinetWhereInput | null = trimmedSearch
      ? {
          OR: [
            { name: { contains: trimmedSearch } },
            { description: { contains: trimmedSearch } },
            { country: { name: { contains: trimmedSearch } } },
            { historicalCountry: { name: { contains: trimmedSearch } } },
            { linkageGroup: { label: { contains: trimmedSearch } } },
            { linkageGroup: { event: { title: { contains: trimmedSearch } } } },
            {
              politicalParties: {
                some: {
                  party: {
                    OR: [
                      { name: { contains: trimmedSearch } },
                      { shortName: { contains: trimmedSearch } },
                    ],
                  },
                },
              },
            },
            {
              headTenure: {
                OR: [
                  { title: { contains: trimmedSearch } },
                  { regnalName: { contains: trimmedSearch } },
                  { positionDefinition: { title: { contains: trimmedSearch } } },
                  { person: { name: { contains: trimmedSearch } } },
                  { person: { surname: { contains: trimmedSearch } } },
                  { party: { name: { contains: trimmedSearch } } },
                  { party: { shortName: { contains: trimmedSearch } } },
                  { country: { name: { contains: trimmedSearch } } },
                  { historicalCountry: { name: { contains: trimmedSearch } } },
                ],
              },
            },
          ],
        }
      : null

    const andClauses: Prisma.CabinetWhereInput[] = []
    if (countryWhere) andClauses.push(countryWhere)
    if (searchWhere) andClauses.push(searchWhere)
    if (params.linkedOnly) {
      andClauses.push({ linkageGroupId: { not: null } })
    }
    if (params.currentOnly) {
      andClauses.push({
        historicalCountryId: null,
        endYear: null,
        OR: [
          {
            headTenureId: { not: null },
            headTenure: {
              historicalCountryId: null,
              endYear: null,
              endDate: null,
            },
          },
          {
            headTenureId: null,
            endYear: null,
          },
        ],
      })
    }

    const combinedWhere: Prisma.CabinetWhereInput | undefined =
      andClauses.length === 1
        ? andClauses[0]
        : andClauses.length > 1
          ? { AND: andClauses }
          : undefined

    const maxTake =
      params.take != null && Number.isFinite(params.take)
        ? Math.min(Math.max(Math.trunc(params.take), 1), 5000)
        : undefined

    const rawList = await this.prisma.cabinet.findMany({
      where: combinedWhere,
      orderBy: [
        { headTenure: { startKey: 'desc' } },
        { headTenure: { startDate: 'desc' } },
        { startYear: 'desc' },
        { createdAt: 'desc' },
      ],
      ...(maxTake && params.activeAtYear == null ? { take: maxTake } : {}),
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: { select: { id: true, name: true, flagEmoji: true } },
        historicalCountry: {
          select: {
            id: true,
            name: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
          },
        },
        politicalSystem: {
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
          },
        },
        politicalParties: {
          orderBy: [{ createdAt: 'asc' }],
          select: {
            id: true,
            role: true,
            party: {
              select: {
                id: true,
                name: true,
                shortName: true,
                brandColor: true,
              },
            },
          },
        },
        _count: {
          select: {
            members: true,
            memberTenures: true,
            events: true,
            treatySignatories: true,
          },
        },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            party: {
              select: {
                id: true,
                name: true,
                shortName: true,
                brandColor: true,
              },
            },
            country: { select: { id: true, name: true, flagEmoji: true } },
            historicalCountry: {
              select: {
                id: true,
                name: true,
                endEra: true,
                endYear: true,
                endMonth: true,
                endDay: true,
              },
            },
            chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })

    // 의례적 군주·천황 자동생성 빈 내각(명시적 명칭·설명·각료·친정 표기·연계그룹이 모두 없는 더미)은 목록에서 제외
    const nonGhostList = rawList.filter((cab) => {
      if (cab.name?.trim() || cab.description?.trim() || cab.linkageGroupId) {
        return true
      }
      const memberTotal =
        (cab._count?.members ?? 0) + (cab._count?.memberTenures ?? 0)
      if (memberTotal > 0) return true
      const head = cab.headTenure
      if (!head) return true
      const effectivePosType =
        head.positionType ?? head.positionDefinition?.positionType ?? null
      if (
        effectivePosType != null &&
        effectivePosType !== 'HEAD_OF_STATE'
      ) {
        return true
      }
      const titleBundle = [
        head.title,
        head.positionDefinition?.title,
        head.positionDefinition?.titleEn,
        head.positionDefinition?.titleLocal,
      ]
        .filter(Boolean)
        .join(' ')
      if (
        /친정|親政|섭정|攝政|내각총리|內閣總理|内閣総理|首相|총리대신|Prime\s+Minister|Regent/i.test(
          titleBundle,
        )
      ) {
        return true
      }
      if (
        head.positionDefinition?.isMonarchical ||
        /천황|황제|皇帝|天皇|국왕|여왕|대공|술탄|Sultan|차르|Tsar|Tsarina|\bKing\b|\bQueen\b|\bMonarch\b/i.test(
          titleBundle,
        )
      ) {
        return false
      }
      return true
    })

    const rolledUpList =
      params.historicalCountryId && constituentByMemberId.size > 0
        ? nonGhostList.filter((cab) => {
            const effHistId =
              cab.headTenure?.historicalCountryId ?? cab.historicalCountryId
            if (!effHistId || effHistId === params.historicalCountryId) {
              return effHistId === params.historicalCountryId
            }
            const memberWindows = constituentByMemberId.get(effHistId)
            if (!memberWindows) return false
            const headBounds = cab.headTenure
              ? extractRecordPeriodKeys(cab.headTenure)
              : { startKey: null, endKey: null }
            const cabBounds = extractRecordPeriodKeys(cab)
            const startKey = cabBounds.startKey ?? headBounds.startKey
            const endKey = cabBounds.endKey ?? headBounds.endKey
            return doesIntervalOverlapConstituentWindows(
              startKey,
              endKey,
              memberWindows,
              'person_or_cabinet',
            )
          })
        : nonGhostList

    const yearFilteredList =
      params.activeAtYear != null && Number.isFinite(params.activeAtYear)
        ? rolledUpList.filter((cab) => {
            const headBounds = cab.headTenure
              ? extractRecordPeriodKeys(cab.headTenure)
              : { startKey: null, endKey: null }
            const cabBounds = extractRecordPeriodKeys(cab)
            const startKey = cabBounds.startKey ?? headBounds.startKey
            const endKey = cabBounds.endKey ?? headBounds.endKey
            const effHist =
              cab.headTenure?.historicalCountry ?? cab.historicalCountry
            const polityBounds = effHist
              ? extractRecordPeriodKeys({
                  endEra: effHist.endEra,
                  endYear: effHist.endYear,
                  endMonth: effHist.endMonth,
                  endDay: effHist.endDay,
                })
              : { endKey: null }
            return doesRecordOverlapSignedYear({
              startKey,
              endKey,
              activeAtYear: params.activeAtYear!,
              kind: 'person_or_cabinet',
              polityEndKey: polityBounds.endKey,
              isHistoricalPolity: Boolean(
                cab.headTenure?.historicalCountryId ?? cab.historicalCountryId,
              ),
            })
          })
        : rolledUpList

    const sortedEffectiveList = [...yearFilteredList].sort((leftCab, rightCab) => {
      const leftHeadBounds = leftCab.headTenure
        ? extractRecordPeriodKeys(leftCab.headTenure)
        : { startKey: null }
      const rightHeadBounds = rightCab.headTenure
        ? extractRecordPeriodKeys(rightCab.headTenure)
        : { startKey: null }
      const leftCabBounds = extractRecordPeriodKeys(leftCab)
      const rightCabBounds = extractRecordPeriodKeys(rightCab)
      const leftStartKey = leftCabBounds.startKey ?? leftHeadBounds.startKey
      const rightStartKey = rightCabBounds.startKey ?? rightHeadBounds.startKey
      if (leftStartKey != null && rightStartKey != null && leftStartKey !== rightStartKey) {
        return rightStartKey - leftStartKey
      }
      if (leftStartKey != null && rightStartKey == null) return -1
      if (leftStartKey == null && rightStartKey != null) return 1
      return (rightCab.createdAt?.getTime?.() ?? 0) - (leftCab.createdAt?.getTime?.() ?? 0)
    })

    const list =
      maxTake && params.activeAtYear != null
        ? sortedEffectiveList.slice(0, maxTake)
        : sortedEffectiveList

    await this.mergeLinkagePeerHeadAchievementsForCabinets(list as any[])
    return list.map((cab) => serializeBigInt(this.formatCabinetRow(cab)))
  }

  private cabinetPeriodColumns(
    startDateInfo?: any,
    endDateInfo?: any,
  ): Record<string, any> {
    const result: Record<string, any> = {}
    if (startDateInfo !== undefined) {
      if (!startDateInfo || startDateInfo.year == null) {
        result.startEra = null
        result.startYear = null
        result.startMonth = null
        result.startDay = null
      } else {
        const mapped = mapStructuredDateInput(startDateInfo, null)
        result.startEra = mapped.era
        result.startYear = mapped.year
        result.startMonth = mapped.month
        result.startDay = mapped.day
      }
    }
    if (endDateInfo !== undefined) {
      if (!endDateInfo || endDateInfo.year == null) {
        result.endEra = null
        result.endYear = null
        result.endMonth = null
        result.endDay = null
      } else {
        const mapped = mapStructuredDateInput(endDateInfo, null)
        result.endEra = mapped.era
        result.endYear = mapped.year
        result.endMonth = mapped.month
        result.endDay = mapped.day
      }
    }
    return result
  }

  async createCabinet(
    dto: {
      headTenureId?: string | null
      name?: string | null
      description?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
      politicalSystemId?: string | null
      startDateInfo?: any
      endDateInfo?: any
      allowReshuffle?: boolean
      memberTenureIds?: string[]
    },
    accountId: string,
  ): Promise<any> {
    const cabinetInclude = {
      country: { select: { id: true, name: true } },
      historicalCountry: { select: { id: true, name: true } },
      politicalSystem: {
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
        },
      },
      _count: { select: { members: true, memberTenures: true } },
      headTenure: {
        include: {
          person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
          positionDefinition: true,
          country: { select: { id: true, name: true } },
          historicalCountry: { select: { id: true, name: true } },
          chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
          regnalEras: REGNAL_ERAS_ORDER,
        },
      },
    } as const

    const trimmedName = dto.name?.trim() || null
    const headTenureId = dto.headTenureId?.trim() || null

    if (headTenureId && !dto.allowReshuffle) {
      const existingList = await this.prisma.cabinet.findMany({
        where: { headTenureId },
        orderBy: { createdAt: 'asc' },
        include: cabinetInclude,
      })
      const exactMatch = existingList.find(
        (cab) => (cab.name ?? null) === trimmedName || (!cab.name && trimmedName),
      )
      if (exactMatch) {
        const shouldPatchExisting =
          (trimmedName && exactMatch.name !== trimmedName) ||
          dto.description !== undefined ||
          dto.politicalSystemId !== undefined ||
          dto.startDateInfo !== undefined ||
          dto.endDateInfo !== undefined
        const resolvedCabinet = shouldPatchExisting
          ? await this.prisma.cabinet.update({
              where: { id: exactMatch.id },
              data: {
                ...(trimmedName && exactMatch.name !== trimmedName
                  ? { name: trimmedName }
                  : {}),
                ...(dto.description !== undefined && {
                  description: dto.description?.trim() || null,
                }),
                ...(dto.politicalSystemId !== undefined && {
                  politicalSystemId: dto.politicalSystemId?.trim() || null,
                }),
                ...this.cabinetPeriodColumns(dto.startDateInfo, dto.endDateInfo),
              },
              include: cabinetInclude,
            })
          : exactMatch
        if (dto.memberTenureIds?.length) {
          await this.attachCabinetMembers(
            resolvedCabinet.id,
            dto.memberTenureIds.map((tenureId) => ({ tenureId })),
            accountId,
          )
        }
        return serializeBigInt(this.formatCabinetRow(resolvedCabinet))
      }
    }

    let resolvedCountryId: string | null = dto.countryId?.trim() || null
    let resolvedHistoricalId: string | null = dto.historicalCountryId?.trim() || null
    let defaultPeriod: Record<string, any> = {}

    if (headTenureId) {
      const head = await this.prisma.governmentPositionTenure.findUnique({
        where: { id: headTenureId },
        select: {
          countryId: true,
          historicalCountryId: true,
          positionType: true,
          startEra: true,
          startYear: true,
          startMonth: true,
          startDay: true,
          startDatePrecision: true,
          startKey: true,
          endEra: true,
          endYear: true,
          endMonth: true,
          endDay: true,
          endKey: true,
          positionDefinition: { select: { isMonarchical: true, positionType: true } },
        },
      })
      if (!head) {
        throw new NotFoundException('행정부 수반 재임 기록을 찾을 수 없습니다')
      }
      const effectivePositionType = head.positionDefinition.positionType ?? head.positionType
      if (
        effectivePositionType !== 'HEAD_OF_STATE' &&
        effectivePositionType !== 'HEAD_OF_GOVERNMENT'
      ) {
        throw new BadRequestException(
          '행정부의 수반은 국가원수(HEAD_OF_STATE) 또는 정부수반(HEAD_OF_GOVERNMENT) 재임이어야 합니다',
        )
      }
      resolvedCountryId = resolvedCountryId ?? head.countryId ?? null
      resolvedHistoricalId = resolvedHistoricalId ?? head.historicalCountryId ?? null
      if (dto.startDateInfo === undefined && head.startYear != null) {
        defaultPeriod = {
          startEra: head.startEra,
          startYear: head.startYear,
          startMonth: head.startMonth,
          startDay: head.startDay,
          endEra: head.endEra,
          endYear: head.endYear,
          endMonth: head.endMonth,
          endDay: head.endDay,
        }
      }
    } else {
      if (!resolvedCountryId && !resolvedHistoricalId) {
        throw new BadRequestException(
          '수반 없이 행정부(집단지도체제·임시정부 등)를 등록할 때는 국가 또는 역사적 국가를 지정해야 합니다.',
        )
      }
      if (!trimmedName) {
        throw new BadRequestException(
          '수반 없이 행정부를 등록할 때는 행정부·내각 이름을 입력해야 합니다.',
        )
      }
      const axis = await this.resolveTenureCountryFields({
        countryId: resolvedCountryId ?? undefined,
        historicalCountryId: resolvedHistoricalId ?? undefined,
      })
      resolvedCountryId = axis.countryId ?? null
      resolvedHistoricalId = axis.historicalCountryId ?? null
    }

    const periodCols = this.cabinetPeriodColumns(dto.startDateInfo, dto.endDateInfo)
    const mergedPeriod = { ...defaultPeriod, ...periodCols }

    let resolvedPoliticalSystemId: string | null = null
    if (dto.politicalSystemId !== undefined) {
      resolvedPoliticalSystemId = dto.politicalSystemId?.trim() || null
    } else if (
      (resolvedCountryId || resolvedHistoricalId) &&
      mergedPeriod.startYear != null &&
      this.prisma.politicalSystem?.findMany
    ) {
      const cabSign = mergedPeriod.startEra === 'BC' ? -1 : 1
      const cabStartKey =
        cabSign * Number(mergedPeriod.startYear) * 10000 +
        (mergedPeriod.startMonth ?? 1) * 100 +
        (mergedPeriod.startDay ?? 1)
      const cabEndJudgeKey =
        cabSign * Number(mergedPeriod.startYear) * 10000 +
        (mergedPeriod.startMonth ?? 12) * 100 +
        (mergedPeriod.startDay ?? 31)

      const candidateSystems = await this.prisma.politicalSystem.findMany({
        where: resolvedHistoricalId
          ? { historicalCountryId: resolvedHistoricalId }
          : { countryId: resolvedCountryId, historicalCountryId: null },
        select: {
          id: true,
          startEra: true,
          startYear: true,
          startMonth: true,
          startDay: true,
          endEra: true,
          endYear: true,
          endMonth: true,
          endDay: true,
          isCurrent: true,
        },
      })
      const covering = (candidateSystems ?? []).filter((sys) => {
        const sKey =
          sys.startYear != null
            ? (sys.startEra === 'BC' ? -1 : 1) * sys.startYear * 10000 +
              (sys.startMonth ?? 1) * 100 +
              (sys.startDay ?? 1)
            : Number.NEGATIVE_INFINITY
        const eKey =
          sys.endYear != null
            ? (sys.endEra === 'BC' ? -1 : 1) * sys.endYear * 10000 +
              (sys.endMonth ?? 12) * 100 +
              (sys.endDay ?? 31)
            : sys.isCurrent
              ? Number.POSITIVE_INFINITY
              : sys.startYear != null
                ? Number.POSITIVE_INFINITY
                : Number.NEGATIVE_INFINITY
        return cabEndJudgeKey >= sKey && cabStartKey <= eKey
      })
      if (covering.length === 1) {
        resolvedPoliticalSystemId = covering[0].id
      }
    }

    const cabinet = await this.prisma.cabinet.create({
      data: {
        headTenureId,
        name: trimmedName,
        description: dto.description?.trim() || null,
        countryId: resolvedCountryId,
        historicalCountryId: resolvedHistoricalId,
        politicalSystemId: resolvedPoliticalSystemId,
        ...mergedPeriod,
        accountId,
      },
      include: cabinetInclude,
    })

    if (dto.memberTenureIds?.length) {
      await this.attachCabinetMembers(
        cabinet.id,
        dto.memberTenureIds.map((tenureId) => ({ tenureId })),
        accountId,
      )
    }

    return serializeBigInt(this.formatCabinetRow(cabinet))
  }

  async updateCabinet(
    cabinetId: string,
    dto: {
      name?: string | null
      description?: string | null
      headTenureId?: string | null
      countryId?: string | null
      historicalCountryId?: string | null
      politicalSystemId?: string | null
      startDateInfo?: any
      endDateInfo?: any
    },
    accountId: string,
  ): Promise<any> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: { accountId: true },
    })
    if (!cabinet) return null
    if (cabinet.accountId != null && cabinet.accountId !== accountId) return null
    const updated = await this.prisma.cabinet.update({
      where: { id: cabinetId },
      data: {
        ...(dto.name !== undefined && { name: dto.name?.trim() || null }),
        ...(dto.description !== undefined && {
          description: dto.description?.trim() || null,
        }),
        ...(dto.headTenureId !== undefined && {
          headTenureId: dto.headTenureId || null,
        }),
        ...(dto.countryId !== undefined && { countryId: dto.countryId || null }),
        ...(dto.historicalCountryId !== undefined && {
          historicalCountryId: dto.historicalCountryId || null,
        }),
        ...(dto.politicalSystemId !== undefined && {
          politicalSystemId: dto.politicalSystemId?.trim() || null,
        }),
        ...this.cabinetPeriodColumns(dto.startDateInfo, dto.endDateInfo),
      },
      include: {
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        politicalSystem: {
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
          },
        },
        _count: { select: { members: true, memberTenures: true } },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
            chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    return serializeBigInt(this.formatCabinetRow(updated))
  }

  async attachCabinetMembers(
    cabinetId: string,
    items: Array<{
      tenureId: string
      departmentId?: string | null
      roleTitle?: string | null
    }>,
    _accountId?: string,
  ): Promise<any[]> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: {
        id: true,
        name: true,
        countryId: true,
        historicalCountryId: true,
        headTenureId: true,
        headTenure: { select: { id: true, countryId: true, historicalCountryId: true } },
      },
    })
    if (!cabinet) throw new NotFoundException('행정부를 찾을 수 없습니다.')

    for (const item of items) {
      const tenure = await this.prisma.governmentPositionTenure.findUnique({
        where: { id: item.tenureId },
        select: {
          id: true,
          countryId: true,
          historicalCountryId: true,
          cabinetId: true,
          administrationDepartmentId: true,
          militaryUnitId: true,
          title: true,
          positionType: true,
          positionDefinition: { select: { isMonarchical: true, positionType: true, title: true } },
        },
      })
      if (!tenure) continue
      await this.assertCabinetMatchesTenure(
        cabinetId,
        tenure.countryId,
        tenure.historicalCountryId,
        tenure.positionDefinition.isMonarchical,
        tenure.positionDefinition.positionType ?? tenure.positionType,
        tenure.id,
        tenure.militaryUnitId,
      )
      await this.prisma.cabinetMember.upsert({
        where: {
          cabinetId_tenureId: {
            cabinetId,
            tenureId: tenure.id,
          },
        },
        create: {
          cabinetId,
          tenureId: tenure.id,
          administrationDepartmentId: item.departmentId ?? tenure.administrationDepartmentId ?? null,
          roleTitle:
            item.roleTitle ?? tenure.title ?? tenure.positionDefinition.title ?? null,
        },
        update: {
          ...(item.departmentId !== undefined && { administrationDepartmentId: item.departmentId }),
          ...(item.roleTitle !== undefined && { roleTitle: item.roleTitle }),
        },
      })
      if (!tenure.cabinetId) {
        await this.prisma.governmentPositionTenure.update({
          where: { id: tenure.id },
          data: { cabinetId },
        })
      }
    }
    return this.findTenuresByCabinetId(cabinetId)
  }

  async detachCabinetMember(
    cabinetId: string,
    tenureId: string,
    _accountId?: string,
  ): Promise<void> {
    await this.prisma.cabinetMember.deleteMany({
      where: { cabinetId, tenureId },
    })
    const tenure = await this.prisma.governmentPositionTenure.findUnique({
      where: { id: tenureId },
      select: { cabinetId: true },
    })
    if (tenure?.cabinetId === cabinetId) {
      const remaining = await this.prisma.cabinetMember.findFirst({
        where: { tenureId },
        select: { cabinetId: true },
      })
      await this.prisma.governmentPositionTenure.update({
        where: { id: tenureId },
        data: { cabinetId: remaining?.cabinetId ?? null },
      })
    }
  }

  /**
   * 스마트 각료 자동 탐색 — 같은 국가·정체에서 이 내각 기간과 겹치는 장관·차관·부수반·부처 소속 재임 중
   * 아직 이 내각에 편입되지 않은 후보를 찾아 반환한다.
   */
  async findSuggestedCabinetMembers(cabinetId: string): Promise<any[]> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      include: {
        headTenure: {
          select: {
            id: true,
            countryId: true,
            historicalCountryId: true,
            startDate: true,
            endDate: true,
            startKey: true,
            endKey: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
          },
        },
        members: { select: { tenureId: true } },
        memberTenures: { select: { id: true } },
      },
    })
    if (!cabinet) throw new NotFoundException('행정부를 찾을 수 없습니다.')

    const targetHistoricalId =
      cabinet.historicalCountryId ?? cabinet.headTenure?.historicalCountryId ?? null
    const targetCountryId =
      cabinet.countryId ?? cabinet.headTenure?.countryId ?? null
    if (!targetHistoricalId && !targetCountryId) return []

    const cabBounds = extractRecordPeriodKeys(cabinet)
    const headBounds = cabinet.headTenure
      ? extractRecordPeriodKeys(cabinet.headTenure)
      : { startKey: null, endKey: null }
    const cabStartKey = cabBounds.startKey ?? headBounds.startKey
    const cabEndKey = cabBounds.endKey ?? headBounds.endKey

    // 시작 연대조차 없는 무기간 합의체 내각에서 전 역사 각료가 통째로 추천되는 현상 방지
    if (cabStartKey == null) return []

    const constituentWindows = targetHistoricalId
      ? await resolveConstituentPolityWindows(this.prisma, targetHistoricalId)
      : []
    const constituentByMemberId =
      groupConstituentWindowsByMemberId(constituentWindows)
    const targetHistoricalIds = targetHistoricalId
      ? [targetHistoricalId, ...constituentByMemberId.keys()]
      : []

    const existingTenureIds = new Set<string>([
      ...(cabinet.headTenureId ? [cabinet.headTenureId] : []),
      ...cabinet.members.map((memberRow) => memberRow.tenureId),
      ...cabinet.memberTenures.map((tenureRow) => tenureRow.id),
    ])

    const candidates = await this.prisma.governmentPositionTenure.findMany({
      where: {
        ...(targetHistoricalId
          ? targetHistoricalIds.length > 1
            ? { historicalCountryId: { in: targetHistoricalIds } }
            : { historicalCountryId: targetHistoricalId }
          : { countryId: targetCountryId! }),
        positionDefinition: { is: { isMonarchical: false } },
        positionType: {
          notIn: ['HEAD_OF_STATE', 'HEAD_OF_GOVERNMENT', 'MILITARY_COMMANDER'],
        },
        OR: [
          {
            positionType: {
              in: ['CABINET_MINISTER', 'VICE_MINISTER', 'DEPUTY_HEAD_OF_STATE'],
            },
          },
          { administrationDepartmentId: { not: null } },
        ],
      },
      orderBy: [{ startKey: 'asc' }, { startDate: 'asc' }],
      include: {
        person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
        positionDefinition: true,
        administrationDepartment: {
          select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
        },
        party: { select: { id: true, name: true, shortName: true, brandColor: true } },
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
      },
    })

    const filtered = candidates.filter((cand) => {
      if (existingTenureIds.has(cand.id)) return false
      const candBounds = extractRecordPeriodKeys(cand)
      const candStart = candBounds.startKey
      const candEnd = candBounds.endKey ?? Number.MAX_SAFE_INTEGER
      if (candStart == null) return false
      if (
        targetHistoricalId &&
        cand.historicalCountryId &&
        cand.historicalCountryId !== targetHistoricalId
      ) {
        const memberWindows = constituentByMemberId.get(cand.historicalCountryId)
        if (
          !memberWindows ||
          !doesIntervalOverlapConstituentWindows(
            candBounds.startKey,
            candBounds.endKey,
            memberWindows,
            'person_or_cabinet',
          )
        ) {
          return false
        }
      }
      const effectiveCabEnd = cabEndKey ?? Number.MAX_SAFE_INTEGER
      return candStart <= effectiveCabEnd && candEnd >= cabStartKey
    })

    return filtered.map((cand) =>
      serializeBigInt(asOfficeHolding(withSignedDates(cand))),
    )
  }

  async deleteCabinet(cabinetId: string, accountId: string): Promise<void> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: { headTenureId: true, accountId: true, linkageGroupId: true },
    })
    if (!cabinet) {
      throw new NotFoundException('행정부를 찾을 수 없습니다.')
    }
    if (cabinet.accountId != null && cabinet.accountId !== accountId) {
      throw new ForbiddenException('행정부를 삭제할 권한이 없습니다.')
    }
    // 행정부(Cabinet) 삭제 시 수반 및 소속 각료의 재임 기록(GovernmentPositionTenure)은 보존하고
    // 각료들의 cabinetId 연결만 해제한 뒤 Cabinet 행만 삭제한다(스키마 onDelete: SetNull 정합).
    // 또한 다국 행정부 묶음(CabinetLinkageGroup)에 남은 행정부가 0개가 되면 빈 그룹도 함께 정리한다.
    await this.prisma.$transaction(async (tx) => {
      await tx.governmentPositionTenure.updateMany({
        where: { cabinetId },
        data: { cabinetId: null },
      })
      await tx.cabinet.delete({ where: { id: cabinetId } })
      if (cabinet.linkageGroupId) {
        const remaining = await tx.cabinet.count({
          where: { linkageGroupId: cabinet.linkageGroupId },
        })
        if (remaining === 0) {
          await tx.cabinetLinkageGroup.delete({
            where: { id: cabinet.linkageGroupId },
          })
        }
      }
    })
  }

  /** 서로 다른 사건(eventId)이 섞이면 묶기 불가 — 단일 값으로 합침 */
  private mergedLinkageEventId(
    ...parts: Array<string | null | undefined>
  ): string | null {
    const ids = parts
      .map((x) => (typeof x === 'string' ? x.trim() : ''))
      .filter((x) => x !== '')
    const unique = [...new Set(ids)]
    if (unique.length > 1) {
      throw new BadRequestException(
        '서로 다른 사건에 속한 행정부 묶음은 합칠 수 없습니다. 같은 사건을 선택했는지 확인하세요.',
      )
    }
    return unique[0] ?? null
  }

  /**
   * 두 행정부를 같은 묶음으로 — 새 그룹 생성 또는 기존 그룹 병합.
   * `eventId`가 있으면 그 사건을 축으로 한 다국 행정부 연결로 기록한다.
   */
  async linkCabinetWithOther(
    cabinetId: string,
    otherCabinetId: string,
    accountId: string,
    eventId?: string | null,
  ): Promise<any> {
    if (cabinetId === otherCabinetId) {
      throw new BadRequestException('같은 행정부는 묶을 수 없습니다.')
    }
    const canLinkThisCabinet = (cab: { accountId: string | null }) =>
      cab.accountId == null || cab.accountId === accountId
    const reqEvent = eventId?.trim() || null

    return this.prisma.$transaction(async (tx) => {
      if (reqEvent) {
        const ev = await tx.event.findFirst({
          where: { id: reqEvent, deletedAt: null },
          select: { id: true },
        })
        if (!ev) {
          throw new NotFoundException('해당 사건을 찾을 수 없습니다.')
        }
      }

      const a = await tx.cabinet.findUnique({
        where: { id: cabinetId },
        select: { id: true, linkageGroupId: true, accountId: true },
      })
      const b = await tx.cabinet.findUnique({
        where: { id: otherCabinetId },
        select: { id: true, linkageGroupId: true, accountId: true },
      })
      if (!a || !b) {
        throw new NotFoundException('행정부를 찾을 수 없습니다.')
      }
      if (!canLinkThisCabinet(a) || !canLinkThisCabinet(b)) {
        throw new ForbiddenException('행정부를 찾을 수 없거나 권한이 없습니다.')
      }
      if (
        a.accountId != null &&
        b.accountId != null &&
        a.accountId !== b.accountId
      ) {
        throw new BadRequestException(
          '서로 다른 계정이 등록한 행정부는 한 묶음으로 묶을 수 없습니다.',
        )
      }
      let gA = a.linkageGroupId
      let gB = b.linkageGroupId
      if (gA && gB && gA === gB) {
        // 이미 동일 묶음 — 사건 정보만 보정
        if (reqEvent) {
          const grp = await tx.cabinetLinkageGroup.findUnique({
            where: { id: gA },
            select: { id: true, eventId: true },
          })
          const merged = this.mergedLinkageEventId(grp?.eventId, reqEvent)
          if (merged !== grp?.eventId) {
            await tx.cabinetLinkageGroup.update({
              where: { id: gA },
              data: { eventId: merged },
            })
          }
        }
      } else if (!gA && !gB) {
        const merged = this.mergedLinkageEventId(null, null, reqEvent)
        const g = await tx.cabinetLinkageGroup.create({
          data: { accountId, eventId: merged ?? undefined },
        })
        await tx.cabinet.updateMany({
          where: { id: { in: [cabinetId, otherCabinetId] } },
          data: { linkageGroupId: g.id },
        })
      } else if (gA && !gB) {
        const grp = await tx.cabinetLinkageGroup.findUnique({
          where: { id: gA },
          select: { id: true, eventId: true },
        })
        const merged = this.mergedLinkageEventId(grp?.eventId, null, reqEvent)
        if (merged !== grp?.eventId) {
          await tx.cabinetLinkageGroup.update({
            where: { id: gA },
            data: { eventId: merged },
          })
        }
        await tx.cabinet.update({
          where: { id: otherCabinetId },
          data: { linkageGroupId: gA },
        })
      } else if (!gA && gB) {
        const grp = await tx.cabinetLinkageGroup.findUnique({
          where: { id: gB },
          select: { id: true, eventId: true },
        })
        const merged = this.mergedLinkageEventId(grp?.eventId, null, reqEvent)
        if (merged !== grp?.eventId) {
          await tx.cabinetLinkageGroup.update({
            where: { id: gB },
            data: { eventId: merged },
          })
        }
        await tx.cabinet.update({
          where: { id: cabinetId },
          data: { linkageGroupId: gB },
        })
      } else {
        const grpA = await tx.cabinetLinkageGroup.findUnique({
          where: { id: gA as string },
          select: { id: true, eventId: true },
        })
        const grpB = await tx.cabinetLinkageGroup.findUnique({
          where: { id: gB as string },
          select: { id: true, eventId: true },
        })
        const merged = this.mergedLinkageEventId(
          grpA?.eventId,
          grpB?.eventId,
          reqEvent,
        )
        const [keep, drop] =
          (gA as string) < (gB as string)
            ? [gA as string, gB as string]
            : [gB as string, gA as string]
        await tx.cabinetLinkageGroup.update({
          where: { id: keep },
          data: { eventId: merged },
        })
        await tx.cabinet.updateMany({
          where: { linkageGroupId: drop },
          data: { linkageGroupId: keep },
        })
        await tx.cabinetLinkageGroup.delete({ where: { id: drop } })
      }
      const updated = await tx.cabinet.findUnique({
        where: { id: cabinetId },
        include: {
          linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
          country: {
            select: {
              id: true,
              name: true,
              flagEmoji: true,
              thumbnailUrl: true,
            },
          },
          historicalCountry: {
            select: { id: true, name: true, thumbnailUrl: true },
          },
          headTenure: {
            include: {
              person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
              positionDefinition: true,
              country: { select: { id: true, name: true } },
              historicalCountry: { select: { id: true, name: true } },
              chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
              regnalEras: REGNAL_ERAS_ORDER,
            },
          },
        },
      })
      return serializeBigInt(updated ? this.formatCabinetRow(updated) : null)
    })
  }

  /**
   * 특정 사건(eventId)을 축으로 묶인 행정부 목록 (다국 행정부 연결 조회)
   */
  async findCabinetsByLinkageEventId(eventId: string): Promise<any[]> {
    const list = await this.prisma.cabinet.findMany({
      where: {
        linkageGroup: { eventId },
      },
      orderBy: [
        { headTenure: { startKey: 'desc' } },
        { headTenure: { startDate: 'desc' } },
        { startYear: 'desc' },
      ],
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            thumbnailUrl: true,
          },
        },
        historicalCountry: {
          select: { id: true, name: true, thumbnailUrl: true },
        },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            country: { select: { id: true, name: true, flagEmoji: true, thumbnailUrl: true } },
            historicalCountry: { select: { id: true, name: true, thumbnailUrl: true } },
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    return list.map((cabinetRow) =>
      serializeBigInt(this.formatCabinetRow(cabinetRow)),
    )
  }

  /** 이 행정부만 묶음에서 빠짐. 남은 행정부가 없으면 그룹 삭제 */
  async leaveCabinetLinkageGroup(cabinetId: string, accountId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const cab = await tx.cabinet.findUnique({
        where: { id: cabinetId },
        select: { linkageGroupId: true, accountId: true },
      })
      if (!cab?.linkageGroupId) return
      if (cab.accountId != null && cab.accountId !== accountId) {
        throw new ForbiddenException('행정부를 찾을 수 없거나 권한이 없습니다.')
      }
      const gid = cab.linkageGroupId
      await tx.cabinet.update({
        where: { id: cabinetId },
        data: { linkageGroupId: null },
      })
      const n = await tx.cabinet.count({ where: { linkageGroupId: gid } })
      if (n === 0) {
        await tx.cabinetLinkageGroup.delete({ where: { id: gid } })
      }
    })
  }

  /**
   * 같은 묶음의 다른 행정부 목록 (로그인한 사용자용; accountId는 API 시그니처 호환용).
   */
  async findLinkedCabinets(cabinetId: string, _accountId: string): Promise<any[]> {
    const cab = await this.prisma.cabinet.findFirst({
      where: { id: cabinetId },
      select: { linkageGroupId: true },
    })
    if (!cab?.linkageGroupId) return []
    const list = await this.prisma.cabinet.findMany({
      where: {
        linkageGroupId: cab.linkageGroupId,
        id: { not: cabinetId },
      },
      orderBy: [
        { headTenure: { startKey: 'desc' } },
        { headTenure: { startDate: 'desc' } },
        { startYear: 'desc' },
      ],
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            thumbnailUrl: true,
          },
        },
        historicalCountry: {
          select: { id: true, name: true, thumbnailUrl: true },
        },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            positionDefinition: true,
            country: {
              select: {
                id: true,
                name: true,
                flagEmoji: true,
                thumbnailUrl: true,
              },
            },
            historicalCountry: {
              select: { id: true, name: true, thumbnailUrl: true },
            },
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    return list.map((cabinetRow) =>
      serializeBigInt(this.formatCabinetRow(cabinetRow)),
    )
  }

  /**
   * 묶기 대상 행정부 검색 — 로그인한 사용자가 DB 전체에서 고름(계정별 제한 없음).
   * `filter`에 countryId / historicalCountryId 가 있으면 해당 영토의 행정부만(수반 중심 및 합의체 내각 모두 지원).
   */
  async searchCabinetsForLinkage(
    _accountId: string,
    q: string,
    excludeCabinetId: string,
    limit = 40,
    filter?: { countryId?: string; historicalCountryId?: string },
  ): Promise<any[]> {
    const term = q.trim()
    const fc = filter?.countryId?.trim()
    const fh = filter?.historicalCountryId?.trim()

    /**
     * 영토 필터 없이 검색어만 있으면 DB 전역 텍스트 검색이 되어 다른 나라 행정부가 섞임.
     * 묶기 UI는 항상 국가(현대/역사)를 고른 뒤 검색하므로, 필터 없는 전역 검색은 금지.
     */
    if (!fc && !fh && term.length > 0) {
      return []
    }

    let territoryWhere: Prisma.GovernmentPositionTenureWhereInput | null = null
    let cabinetTerritoryWhere: Prisma.CabinetWhereInput | null = null
    if (fh) {
      territoryWhere = { historicalCountryId: fh }
      cabinetTerritoryWhere = { historicalCountryId: fh }
    } else if (fc) {
      const linkedHistoricalIds = await this.prisma.historicalCountryModernCountry
        .findMany({
          where: { modernCountryId: fc },
          select: { historicalCountryId: true },
        })
        .then((rows) => rows.map((r) => r.historicalCountryId))
      territoryWhere =
        linkedHistoricalIds.length > 0
          ? {
              OR: [
                { countryId: fc },
                { historicalCountryId: { in: linkedHistoricalIds } },
              ],
            }
          : { countryId: fc }
      cabinetTerritoryWhere =
        linkedHistoricalIds.length > 0
          ? {
              OR: [
                { countryId: fc },
                { historicalCountryId: { in: linkedHistoricalIds } },
              ],
            }
          : { countryId: fc }
    }

    /** 국가 미지정·검색어 없을 때: 다른 영토 위주 후보 */
    let excludeSameTerritory: Prisma.CabinetWhereInput | null = null
    if (!territoryWhere && term.length === 0) {
      const self = await this.prisma.cabinet.findUnique({
        where: { id: excludeCabinetId },
        select: {
          countryId: true,
          historicalCountryId: true,
          headTenure: { select: { countryId: true, historicalCountryId: true } },
        },
      })
      const selfCountryId = self?.headTenure?.countryId ?? self?.countryId ?? null
      const selfHistoricalId =
        self?.headTenure?.historicalCountryId ?? self?.historicalCountryId ?? null
      const or: Array<{ countryId?: string; historicalCountryId?: string }> = []
      if (selfCountryId) or.push({ countryId: selfCountryId })
      if (selfHistoricalId) or.push({ historicalCountryId: selfHistoricalId })
      if (or.length > 0) {
        excludeSameTerritory = {
          NOT: {
            OR: [{ headTenure: { OR: or } }, ...or],
          },
        }
      }
    }

    const textClause: Prisma.CabinetWhereInput | null =
      term.length > 0
        ? {
            OR: [
              { name: { contains: term } },
              { description: { contains: term } },
              { country: { name: { contains: term } } },
              { historicalCountry: { name: { contains: term } } },
              { headTenure: { person: { name: { contains: term } } } },
              { headTenure: { country: { name: { contains: term } } } },
              { headTenure: { historicalCountry: { name: { contains: term } } } },
            ],
          }
        : null

    const territoryClause: Prisma.CabinetWhereInput | null =
      territoryWhere && cabinetTerritoryWhere
        ? {
            OR: [{ headTenure: territoryWhere }, cabinetTerritoryWhere],
          }
        : null

    const list = await this.prisma.cabinet.findMany({
      where: {
        id: { not: excludeCabinetId },
        ...(excludeSameTerritory ?? {}),
        ...(territoryClause && textClause
          ? { AND: [territoryClause, textClause] }
          : territoryClause
            ? territoryClause
            : textClause
              ? textClause
              : {}),
      },
      take: limit,
      orderBy: [
        { headTenure: { startKey: 'desc' } },
        { headTenure: { startDate: 'desc' } },
        { startYear: 'desc' },
      ],
      include: {
        linkageGroup: { select: this.LINKAGE_GROUP_EVENT_SELECT },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            thumbnailUrl: true,
          },
        },
        historicalCountry: {
          select: { id: true, name: true, thumbnailUrl: true },
        },
        headTenure: {
          include: {
            person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
            country: {
              select: {
                id: true,
                name: true,
                flagEmoji: true,
                thumbnailUrl: true,
              },
            },
            historicalCountry: {
              select: { id: true, name: true, thumbnailUrl: true },
            },
            positionDefinition: { select: { title: true } },
            regnalEras: REGNAL_ERAS_ORDER,
          },
        },
      },
    })
    return list.map((cabinetRow) =>
      serializeBigInt(this.formatCabinetRow(cabinetRow)),
    )
  }

  /**
   * 조직(만철, 관동군, 대만총독부 등) 역대 수장 — positionDefinition.organizationId 기준
   */
  async findTenuresByOrganizationId(organizationId: string): Promise<any[]> {
    const tenures = await this.prisma.governmentPositionTenure.findMany({
      where: {
        positionDefinition: { organizationId },
      },
      orderBy: [{ startKey: 'asc' }, { startDate: 'asc' }],
      include: {
        person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
        positionDefinition: true,
        country: true,
        historicalCountry: true,
        achievements: TENURE_ACHIEVEMENTS_INCLUDE,
      },
    })
    return tenures.map((t) => serializeBigInt(withSignedDates(t)))
  }

  /**
   * 재임 기록 단건 조회 (삭제 전 알림 및 수반 자격 검증용)
   */
  async findTenureById(id: string): Promise<any | null> {
    const tenure = await this.prisma.governmentPositionTenure.findUnique({
      where: { id },
      include: {
        person: { include: PERSON_INCLUDE_COUNTRY_FOR_NAME },
        positionDefinition: true,
        achievements: TENURE_ACHIEVEMENTS_INCLUDE,
      },
    })
    if (!tenure) return null
    return serializeBigInt(tenure)
  }

  /**
   * 국가원수/왕위 재임 기록 삭제
   */
  async deleteGovernmentPositionTenure(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const headCabinets = tx.cabinet.findMany
        ? await tx.cabinet.findMany({
            where: { headTenureId: id },
            select: { id: true, linkageGroupId: true },
          })
        : []
      for (const headCabinet of headCabinets) {
        await tx.governmentPositionTenure.updateMany({
          where: { cabinetId: headCabinet.id },
          data: { cabinetId: null },
        })
        await tx.cabinet.delete({ where: { id: headCabinet.id } })
        if (headCabinet.linkageGroupId) {
          const remaining = await tx.cabinet.count({
            where: { linkageGroupId: headCabinet.linkageGroupId },
          })
          if (remaining === 0) {
            await tx.cabinetLinkageGroup.delete({
              where: { id: headCabinet.linkageGroupId },
            })
          }
        }
      }
      await tx.governmentPositionTenure.delete({
        where: { id },
      })
    })
  }

  /**
   * 재임 업적·한일 추가 (사건과 별도)
   */
  async createTenureAchievement(
    tenureId: string,
    dto: CreateTenureAchievementDto,
  ): Promise<any> {
    const startDate = dto.startDate ? new Date(dto.startDate) : undefined
    const endDate = dto.endDate ? new Date(dto.endDate) : undefined
    if (
      startDate &&
      endDate &&
      !Number.isNaN(startDate.getTime()) &&
      !Number.isNaN(endDate.getTime()) &&
      startDate.getTime() > endDate.getTime()
    ) {
      throw new BadRequestException('업적 종료일이 시작일보다 앞설 수 없습니다.')
    }
    if (dto.eventId && this.prisma.event?.findFirst) {
      const ev = await this.prisma.event.findFirst({
        where: { id: dto.eventId, deletedAt: null },
        select: { id: true },
      })
      if (!ev) {
        throw new NotFoundException('연결할 사건을 찾을 수 없습니다.')
      }
    }
    const achievement = await this.prisma.tenureAchievement.create({
      data: {
        tenureId,
        title: dto.title,
        description: dto.description ?? undefined,
        startDate,
        endDate,
        orderNum: dto.orderNum ?? 0,
        showOnEventsPage: dto.showOnEventsPage ?? true,
        eventId: dto.eventId ?? undefined,
      },
    })
    return serializeBigInt(achievement)
  }

  /**
   * 동일 사건(eventId)에 연결된 재임 업적 전부 — 여러 국가 행정부와 같은 사건을 엮었을 때 목록
   */
  async findTenureAchievementsByEventId(eventId: string): Promise<any[]> {
    const rows = await this.prisma.tenureAchievement.findMany({
      where: { eventId, event: { deletedAt: null } },
      include: {
        event: { select: { id: true, title: true, deletedAt: true } },
        tenure: { include: ACHIEVEMENT_PARENT_TENURE_INCLUDE },
      },
      orderBy: [{ createdAt: 'asc' }],
    })
    // 재위 업적도 같은 재임 업적 — 부모 재임 행의 isMonarchical로만 갈린다
    return serializeBigInt(rows.map(withOfficeHoldingParent))
  }

  /**
   * 사건 페이지에 표시할 업적 목록 (showOnEventsPage=true)
   */
  async findAchievementsForEventsPage(): Promise<any[]> {
    const rows = await this.prisma.tenureAchievement.findMany({
      where: { showOnEventsPage: true },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            description: true,
            startDate: true,
            endDate: true,
            deletedAt: true,
          },
        },
        tenure: { include: ACHIEVEMENT_PARENT_TENURE_INCLUDE },
      },
      orderBy: [{ startDate: 'asc' }, { orderNum: 'asc' }, { createdAt: 'asc' }],
    })
    return serializeBigInt(rows.map(withOfficeHoldingParent))
  }

  /**
   * 재임 업적 수정
   */
  async updateTenureAchievement(
    tenureId: string,
    achievementId: string,
    dto: UpdateTenureAchievementDto,
  ): Promise<any> {
    const existing = await this.prisma.tenureAchievement.findFirst({
      where: { id: achievementId, tenureId },
    })
    if (!existing) {
      throw new NotFoundException('재임 업적을 찾을 수 없습니다.')
    }
    const data: any = {}
    if (dto.title !== undefined) data.title = dto.title
    if (dto.description !== undefined) data.description = dto.description
    if (dto.startDate !== undefined) data.startDate = dto.startDate ? new Date(dto.startDate) : null
    if (dto.endDate !== undefined) data.endDate = dto.endDate ? new Date(dto.endDate) : null
    if (dto.orderNum !== undefined) data.orderNum = dto.orderNum
    if (dto.showOnEventsPage !== undefined) data.showOnEventsPage = dto.showOnEventsPage
    if (dto.eventId !== undefined) data.eventId = dto.eventId

    const effectiveStart =
      data.startDate !== undefined ? data.startDate : existing.startDate
    const effectiveEnd =
      data.endDate !== undefined ? data.endDate : existing.endDate
    if (
      effectiveStart &&
      effectiveEnd &&
      !Number.isNaN(effectiveStart.getTime()) &&
      !Number.isNaN(effectiveEnd.getTime()) &&
      effectiveStart.getTime() > effectiveEnd.getTime()
    ) {
      throw new BadRequestException('업적 종료일이 시작일보다 앞설 수 없습니다.')
    }
    if (dto.eventId && this.prisma.event?.findFirst) {
      const ev = await this.prisma.event.findFirst({
        where: { id: dto.eventId, deletedAt: null },
        select: { id: true },
      })
      if (!ev) {
        throw new NotFoundException('연결할 사건을 찾을 수 없습니다.')
      }
    }
    const achievement = await this.prisma.tenureAchievement.update({
      where: { id: achievementId },
      data,
    })
    return serializeBigInt(achievement)
  }

  /**
   * 재임 업적 삭제
   */
  async deleteTenureAchievement(tenureId: string, achievementId: string): Promise<void> {
    await this.prisma.tenureAchievement.deleteMany({
      where: { id: achievementId, tenureId },
    })
  }

  private assertRegnalEraWithinTenureYears(
    tenure: {
      startEra?: string | null
      startYear?: number | null
      endEra?: string | null
      endYear?: number | null
    },
    era: {
      startEra: 'BC' | 'AD'
      startYear: number
      endEra?: 'BC' | 'AD' | null
      endYear?: number | null
    },
  ): void {
    const signedYear = (e: string | null | undefined, y: number) =>
      (e ?? 'AD') === 'BC' ? -Math.abs(y) : Math.abs(y)

    const eraStart = signedYear(era.startEra, era.startYear)
    if (tenure.startYear != null) {
      const tenureStart = signedYear(tenure.startEra, tenure.startYear)
      if (eraStart < tenureStart) {
        throw new BadRequestException(
          '연호 시작 연도가 재임 시작 연도보다 앞설 수 없습니다.',
        )
      }
    }
    if (tenure.endYear != null) {
      const tenureEnd = signedYear(tenure.endEra ?? tenure.startEra, tenure.endYear)
      if (eraStart > tenureEnd) {
        throw new BadRequestException(
          '연호 시작 연도가 재임 종료 연도보다 늦을 수 없습니다.',
        )
      }
      if (era.endYear != null) {
        const eraEnd = signedYear(era.endEra ?? era.startEra, era.endYear)
        if (eraEnd > tenureEnd) {
          throw new BadRequestException(
            '연호 종료 연도가 재임 종료 연도보다 늦을 수 없습니다.',
          )
        }
      }
    }
  }

  async createRegnalEra(
    parent: { tenureId: string },
    dto: CreateRegnalEraDto,
  ): Promise<any> {
    const { tenureId } = parent
    const tenure = await this.prisma.governmentPositionTenure.findUnique({
      where: { id: tenureId },
      select: {
        id: true,
        startEra: true,
        startYear: true,
        endEra: true,
        endYear: true,
      },
    })
    if (!tenure) {
      throw new NotFoundException('재임 기록을 찾을 수 없습니다.')
    }
    const eraName = dto.eraName.trim()
    if (this.prisma.regnalEra?.findFirst) {
      const duplicate = await this.prisma.regnalEra.findFirst({
        where: { tenureId, eraName },
        select: { id: true },
      })
      if (duplicate) {
        throw new ConflictException(
          '이미 이 재임에 동일한 연호명이 등록되어 있습니다.',
        )
      }
    }
    const startEra = (dto.startEra ?? tenure.startEra ?? 'AD') as 'BC' | 'AD'
    const endEra =
      dto.endYear != null
        ? ((dto.endEra ?? startEra) as 'BC' | 'AD')
        : ((dto.endEra ?? null) as 'BC' | 'AD' | null)
    if (dto.endYear != null) {
      const startKey = periodKey(
        { era: startEra, year: dto.startYear, month: dto.startMonth ?? null, day: dto.startDay ?? null },
        'start',
      )
      const endKey = periodKey(
        {
          era: endEra ?? startEra,
          year: dto.endYear,
          month: dto.endMonth ?? null,
          day: dto.endDay ?? null,
        },
        'end',
      )
      if (endKey < startKey) {
        throw new BadRequestException('연호 종료 시점이 시작 시점보다 앞섭니다')
      }
    }
    this.assertRegnalEraWithinTenureYears(tenure, {
      startEra,
      startYear: dto.startYear,
      endEra,
      endYear: dto.endYear ?? null,
    })
    const row = await this.prisma.regnalEra.create({
      data: {
        tenureId,
        eraName,
        eraNameEn: dto.eraNameEn?.trim() || null,
        startEra: startEra as any,
        startYear: dto.startYear,
        startMonth: dto.startMonth ?? null,
        startDay: dto.startDay ?? null,
        endEra: endEra as any,
        endYear: dto.endYear ?? null,
        endMonth: dto.endMonth ?? null,
        endDay: dto.endDay ?? null,
        changeReason: dto.changeReason?.trim() || null,
      },
    })
    return serializeBigInt(row)
  }

  async updateRegnalEra(id: string, dto: UpdateRegnalEraDto): Promise<any> {
    const existing = await this.prisma.regnalEra.findUnique({ where: { id } })
    if (!existing) {
      throw new NotFoundException('연호를 찾을 수 없습니다.')
    }
    const data: any = {}
    if (dto.eraName !== undefined) {
      const nextEraName = dto.eraName.trim()
      if (nextEraName !== existing.eraName && this.prisma.regnalEra?.findFirst) {
        const duplicate = await this.prisma.regnalEra.findFirst({
          where: {
            tenureId: existing.tenureId,
            eraName: nextEraName,
            id: { not: id },
          },
          select: { id: true },
        })
        if (duplicate) {
          throw new ConflictException(
            '이미 이 재임에 동일한 연호명이 등록되어 있습니다.',
          )
        }
      }
      data.eraName = nextEraName
    }
    if (dto.eraNameEn !== undefined) data.eraNameEn = dto.eraNameEn?.trim() || null
    if (dto.startEra !== undefined) data.startEra = (dto.startEra ?? 'AD') as any
    if (dto.startYear !== undefined) data.startYear = dto.startYear
    if (dto.startMonth !== undefined) data.startMonth = dto.startMonth
    if (dto.startDay !== undefined) data.startDay = dto.startDay
    if (dto.endEra !== undefined) data.endEra = dto.endEra as any
    if (dto.endYear !== undefined) data.endYear = dto.endYear
    if (dto.endMonth !== undefined) data.endMonth = dto.endMonth
    if (dto.endDay !== undefined) data.endDay = dto.endDay
    if (dto.changeReason !== undefined) data.changeReason = dto.changeReason?.trim() || null

    const effectiveStartEra = ((data.startEra ?? existing.startEra ?? 'AD') as 'BC' | 'AD')
    const effectiveStartYear = (data.startYear !== undefined ? data.startYear : existing.startYear)
    const effectiveStartMonth = (data.startMonth !== undefined ? data.startMonth : existing.startMonth)
    const effectiveStartDay = (data.startDay !== undefined ? data.startDay : existing.startDay)
    const effectiveEndYear = (data.endYear !== undefined ? data.endYear : existing.endYear)
    const effectiveEndEra =
      effectiveEndYear != null
        ? (((data.endEra !== undefined ? data.endEra : existing.endEra) ?? effectiveStartEra) as 'BC' | 'AD')
        : null
    if (effectiveEndYear == null && dto.endYear === null && dto.endEra === undefined) {
      data.endEra = null
    } else if (effectiveEndYear != null && data.endEra === undefined && !existing.endEra) {
      data.endEra = effectiveEndEra
    }
    if (effectiveEndYear != null) {
      const effectiveEndMonth = (data.endMonth !== undefined ? data.endMonth : existing.endMonth)
      const effectiveEndDay = (data.endDay !== undefined ? data.endDay : existing.endDay)
      const startKey = periodKey(
        {
          era: effectiveStartEra,
          year: effectiveStartYear,
          month: effectiveStartMonth ?? null,
          day: effectiveStartDay ?? null,
        },
        'start',
      )
      const endKey = periodKey(
        {
          era: effectiveEndEra ?? effectiveStartEra,
          year: effectiveEndYear,
          month: effectiveEndMonth ?? null,
          day: effectiveEndDay ?? null,
        },
        'end',
      )
      if (endKey < startKey) {
        throw new BadRequestException('연호 종료 시점이 시작 시점보다 앞섭니다')
      }
    }
    if (existing.tenureId && this.prisma.governmentPositionTenure?.findUnique) {
      const parentTenure = await this.prisma.governmentPositionTenure.findUnique({
        where: { id: existing.tenureId },
        select: {
          id: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      })
      if (parentTenure) {
        this.assertRegnalEraWithinTenureYears(parentTenure, {
          startEra: effectiveStartEra,
          startYear: effectiveStartYear,
          endEra: effectiveEndEra,
          endYear: effectiveEndYear ?? null,
        })
      }
    }

    const row = await this.prisma.regnalEra.update({ where: { id }, data })
    return serializeBigInt(row)
  }

  async deleteRegnalEra(id: string): Promise<void> {
    if (this.prisma.regnalEra?.findUnique) {
      const existing = await this.prisma.regnalEra.findUnique({
        where: { id },
        select: { id: true },
      })
      if (!existing) {
        throw new NotFoundException('연호를 찾을 수 없습니다.')
      }
    }
    await this.prisma.regnalEra.delete({ where: { id } })
  }

  /**
   * 국가 컨텍스트 매칭 절 — 현대/역사 두 축은 **반드시 OR**, 그리고 **브리지 1홉 확장**.
   *
   * 두 축을 AND로 묶으면 안 되는 이유: 실측상 재임 65행의 귀속이 역사국가만 54 / 현대만 11 /
   * 둘 다 0이다. 값이 있는 축만 절에 넣으므로 NULL 동등비교로 아무 행이나 걸리는 사고도 없다.
   *
   * 브리지(historical_country_modern_country)를 타는 이유: 사용자가 '독일'만 골랐는데 기록은
   * '독일 제국'에 붙어 있는 식의 축 불일치가 지배적이다. 이걸 안 타면 (a) 현대 국가 컨텍스트의
   * 사용 실적이 항상 0이 되어 "이 국가에서 쓰인 직책" 그룹이 통째로 꺼지고, (b) 역사국가에만
   * 스코프된 직책이 대응 현대 국가에서 사라진다(그 반대도 마찬가지).
   * 이 확장은 tenure/reign 행과 스코프 행 모두 (countryId, historicalCountryId) 두 컬럼을
   * 가지므로 양쪽에 그대로 쓸 수 있다.
   */
  private async buildCountryScopeOr(
    params?: {
      countryId?: string
      historicalCountryId?: string
      includeConstituents?: boolean
    },
    options?: { forDefinitionScope?: boolean },
  ): Promise<Array<Record<string, any>>> {
    const countryIds = new Set<string>()
    const historicalIds = new Set<string>()
    if (params?.countryId) countryIds.add(params.countryId)
    if (params?.historicalCountryId) historicalIds.add(params.historicalCountryId)
    if (countryIds.size === 0 && historicalIds.size === 0) return []

    // 역사적 국가가 명시된 경우:
    // - 다른 시대 역사국가(형제 정체)나 현대 국가 전용(historicalCountryId: null) 정의로 번지는 역방향 확장을 하지 않는다.
    // - 단, includeConstituents=true일 때는 동시대 구성국(UNION·CONFEDERATION_MEMBER·DOMINION) 스코프 정의까지 포함한다.
    // - 전역(무스코프·무부처) 보편 칭호는 findPositionDefinitions의 별도 OR 절({ scopes: { none: {} }, administrationDepartmentId: null })에서 포함된다.
    if (params?.historicalCountryId) {
      if (params.includeConstituents) {
        const constituentWindows = await resolveConstituentPolityWindows(
          this.prisma,
          params.historicalCountryId,
        )
        const targetIds = Array.from(
          new Set([
            params.historicalCountryId,
            ...constituentWindows.map((win) => win.memberCountryId),
          ]),
        )
        return targetIds.length > 1
          ? [{ historicalCountryId: { in: targetIds } }]
          : [{ historicalCountryId: params.historicalCountryId }]
      }
      return [{ historicalCountryId: params.historicalCountryId }]
    }

    // 현대 국가만 지정된 경우: 정방향 브리지(연결된 역사국가들)로 확장
    if (params?.countryId) {
      const links = await this.prisma.historicalCountryModernCountry.findMany({
        where: { modernCountryId: params.countryId },
        select: { historicalCountryId: true },
      })
      for (const link of links) {
        if (link.historicalCountryId) historicalIds.add(link.historicalCountryId)
      }
    }

    const clauses: Array<Record<string, any>> = []
    if (countryIds.size > 0) clauses.push({ countryId: { in: [...countryIds] } })
    if (historicalIds.size > 0) {
      clauses.push({ historicalCountryId: { in: [...historicalIds] } })
    }
    return clauses
  }

  /**
   * 관직 정의 목록 조회 — 재임·재위 피커와 카탈로그 관리 공통.
   *
   * 스코프 규칙: **스코프 행 0개 = 전역(항상 노출), 1개 이상 = 그 국가에서만 노출.**
   * 국가 컨텍스트가 하나도 없으면 필터하지 않고 전량 반환한다 — 카탈로그 관리 화면과
   * 무파라미터 소비자(국가 상세 직위 섹션 등)가 전량 반환에 의존하기 때문.
   *
   * includeIds(수정 중인 재임이 참조하는 정의)는 **어떤 하드컷보다 먼저** 통과시킨다.
   * 목록에서 빠지면 편집 화면에서 직책이 비어 보이고 재저장 시 연결이 유실된다.
   */
  async findPositionDefinitions(params?: {
    countryId?: string
    historicalCountryId?: string
    includeIds?: string[]
    includeConstituents?: boolean
  }): Promise<any[]> {
    const scopeOr = await this.buildCountryScopeOr(params, { forDefinitionScope: true })
    const includeIds = (params?.includeIds ?? []).filter(Boolean)

    const where =
      scopeOr.length === 0
        ? { isGeneric: false }
        : {
            isGeneric: false,
            OR: [
              // 스코프가 하나도 없고 특정 국가 부처·부대에도 귀속되지 않은 정의 = 어느 나라에서나 쓰는 보편 칭호(총리·대통령·국왕·사령관…)
              { scopes: { none: {} }, administrationDepartmentId: null, militaryUnitId: null },
              { scopes: { some: { OR: scopeOr } } },
              { administrationDepartment: { is: { OR: scopeOr } } },
              { militaryUnit: { is: { OR: scopeOr } } },
              ...(includeIds.length > 0 ? [{ id: { in: includeIds } }] : []),
            ],
          }

    const systemSummarySelect = {
      select: {
        id: true,
        name: true,
        governmentForm: true,
        isCurrent: true,
        countryId: true,
        historicalCountryId: true,
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
      },
    } as const

    const list = await this.prisma.governmentPositionDefinition.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, nameEn: true } },
        administrationDepartment: {
          select: { id: true, name: true, categoryId: true, countryId: true, historicalCountryId: true },
        },
        militaryUnit: {
          select: { id: true, name: true, abbreviation: true, unitType: true, countryId: true, historicalCountryId: true },
        },
        organization: { select: { id: true, name: true, shortName: true } },
        // 적용 범위 칩·편집용 — 빈 배열이면 "전역"이라는 뜻이다(별도 플래그 없음)
        scopes: {
          include: {
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        _count: {
          select: {
            tenures: true,
            treatySignatories: true,
          },
        },
        politicalSystemsAsHeadOfState: systemSummarySelect,
        politicalSystemsAsHeadOfGovernment: systemSummarySelect,
      },
      orderBy: [{ rank: 'asc' }, { title: 'asc' }],
    })
    return list.map((row) => this.serializeDefinition(row))
  }

  /**
   * 직책 피커 전용 조회 — 스코프 하드컷을 통과한 정의에 "이 국가에서 실제로 쓰였는가"를 주석으로 붙이고,
   * 카탈로그에 없어 자유입력(positionDefinitionId NULL)으로 저장된 직책명도 함께 돌려준다.
   *
   * 제외가 아니라 **주석**이라는 점이 핵심 — 순서·그룹은 프론트가 정한다. 서버가 조용히 빼면
   * "있어야 할 직책이 안 보인다"는 반대편 버그가 생긴다.
   *
   * ⚠️ GovernmentPositionTenure·SovereignReign에는 deletedAt 필드가 없다(소프트삭제 개념 자체가 없음).
   *    집계 where에 넣으면 Prisma validation 오류로 500이 난다.
   */
  async findPositionDefinitionsForPicker(params?: {
    countryId?: string
    historicalCountryId?: string
    includeIds?: string[]
  }): Promise<{
    definitions: any[]
    recentTitles: Array<{ title: string; positionType: string; count: number }>
  }> {
    const definitions = await this.findPositionDefinitions(params)
    const scopeOr = await this.buildCountryScopeOr(params)

    if (scopeOr.length === 0) {
      return {
        definitions: definitions.map((def) => ({
          ...def,
          usedCount: 0,
          usedInThisCountry: false,
        })),
        recentTitles: [],
      }
    }

    // 재위가 재임 테이블로 옮겨져 재임 집계 하나가 재위·재임 사용을 다 센다
    const [tenureUsage, freeTitles] = await Promise.all([
      this.prisma.governmentPositionTenure.groupBy({
        by: ['positionDefinitionId'],
        where: { OR: scopeOr },
        _count: { _all: true },
      }),
      // 이 국가에서 쓰인 구체 직함 — 일반 정의(카탈로그에 맞는 정의가 없던 재임)에 붙은 직함
      this.prisma.governmentPositionTenure.groupBy({
        by: ['title', 'positionType'],
        where: { positionDefinition: { is: { isGeneric: true } }, title: { not: null }, OR: scopeOr },
        _count: { _all: true },
      }),
    ])

    const usedCountById = new Map<string, number>()
    for (const row of tenureUsage) {
      const key = row.positionDefinitionId
      usedCountById.set(key, (usedCountById.get(key) ?? 0) + (row._count as { _all: number })._all)
    }

    return {
      definitions: definitions.map((def) => {
        const usedCount = usedCountById.get(def.id) ?? 0
        return { ...def, usedCount, usedInThisCountry: usedCount > 0 }
      }),
      recentTitles: freeTitles
        .filter((row) => (row.title ?? '').trim().length > 0)
        .map((row) => ({
          title: row.title as string,
          positionType: row.positionType as string,
          count: (row._count as { _all: number })._all,
        }))
        .sort((left, right) => right.count - left.count || left.title.localeCompare(right.title)),
    }
  }

  /**
   * 관직 정의 단건 조회
   */
  async findPositionDefinitionById(id: string): Promise<any | null> {
    const systemSummarySelect = {
      select: {
        id: true,
        name: true,
        governmentForm: true,
        isCurrent: true,
        countryId: true,
        historicalCountryId: true,
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
      },
    } as const
    const row = await this.prisma.governmentPositionDefinition.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, nameEn: true } },
        administrationDepartment: {
          select: { id: true, name: true, categoryId: true, countryId: true, historicalCountryId: true },
        },
        militaryUnit: {
          select: { id: true, name: true, abbreviation: true, unitType: true, countryId: true, historicalCountryId: true },
        },
        organization: { select: { id: true, name: true, shortName: true } },
        // 적용 범위 칩·편집용 — 빈 배열이면 "전역"이라는 뜻이다(별도 플래그 없음)
        scopes: {
          include: {
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        _count: {
          select: {
            tenures: true,
            treatySignatories: true,
          },
        },
        politicalSystemsAsHeadOfState: systemSummarySelect,
        politicalSystemsAsHeadOfGovernment: systemSummarySelect,
        tenures: {
          take: 150,
          orderBy: [
            { startYear: 'desc' },
            { startMonth: 'desc' },
            { startDay: 'desc' },
            { ordinal: 'desc' },
          ],
          select: {
            id: true,
            title: true,
            positionType: true,
            ordinal: true,
            subTermNumber: true,
            regnalName: true,
            rankTitle: true,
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
            countryId: true,
            historicalCountryId: true,
            person: {
              select: {
                id: true,
                name: true,
                surname: true,
                originalName: true,
                nameDisplayOrder: true,
                profileImageUrl: true,
              },
            },
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
            administrationDepartment: { select: { id: true, name: true } },
            militaryUnit: { select: { id: true, name: true } },
            cabinet: { select: { id: true, name: true } },
          },
        },
      },
    })
    return row ? this.serializeDefinition(row) : null
  }

  /**
   * 관직 정의 생성
   */
  async createPositionDefinition(
    dto: CreateGovernmentPositionDefinitionDto,
  ): Promise<any> {
    let resolvedCategoryId = dto.categoryId ?? undefined
    let deptScope: { countryId: string | null; historicalCountryId: string | null } | null = null
    if (dto.administrationDepartmentId) {
      const dept = await this.prisma.administrationDepartment.findUnique({
        where: { id: dto.administrationDepartmentId },
        select: { id: true, categoryId: true, countryId: true, historicalCountryId: true },
      })
      if (!dept) {
        throw new BadRequestException('연결할 국가 기관(부처)을 찾을 수 없습니다.')
      }
      if (resolvedCategoryId === undefined && dept.categoryId) {
        resolvedCategoryId = dept.categoryId
      }
      if (dept.countryId || dept.historicalCountryId) {
        deptScope = {
          countryId: dept.countryId ?? null,
          historicalCountryId: dept.historicalCountryId ?? null,
        }
      }
    }
    if (dto.organizationId && this.prisma.organization?.findUnique) {
      const org = await this.prisma.organization.findUnique({
        where: { id: dto.organizationId },
        select: { id: true, countryId: true, historicalCountryId: true },
      })
      if (!org) {
        throw new NotFoundException('연결할 조직을 찾을 수 없습니다.')
      }
      if (deptScope && (org.countryId || org.historicalCountryId)) {
        const compat = await this.areTenureCountryAxesCompatible(deptScope, {
          countryId: org.countryId,
          historicalCountryId: org.historicalCountryId,
        })
        if (!compat.compatible) {
          throw new BadRequestException(
            '연결할 조직의 소속 국가·시대와 국가 기관(부처)의 소속 국가·시대가 일치하지 않습니다.',
          )
        }
      }
    }
    const establishedDate = dto.establishedDate ? new Date(dto.establishedDate) : undefined
    const abolishedDate = dto.abolishedDate ? new Date(dto.abolishedDate) : undefined
    if (establishedDate && Number.isNaN(establishedDate.getTime())) {
      throw new BadRequestException('유효하지 않은 관직 신설일(establishedDate)입니다.')
    }
    if (abolishedDate && Number.isNaN(abolishedDate.getTime())) {
      throw new BadRequestException('유효하지 않은 관직 폐지일(abolishedDate)입니다.')
    }
    if (
      establishedDate &&
      abolishedDate &&
      establishedDate.getTime() > abolishedDate.getTime()
    ) {
      throw new BadRequestException('관직 폐지일은 신설일 이후여야 합니다.')
    }

    const row = await this.prisma.governmentPositionDefinition.create({
      data: {
        positionType: dto.positionType as any,
        title: dto.title,
        titleEn: dto.titleEn ?? undefined,
        titleLocal: dto.titleLocal ?? undefined,
        description: dto.description ?? undefined,
        rank: dto.rank ?? undefined,
        isMonarchical: dto.isMonarchical ?? undefined,
        categoryId: resolvedCategoryId,
        administrationDepartmentId: dto.administrationDepartmentId ?? undefined,
        militaryUnitId: dto.militaryUnitId ?? undefined,
        organizationId: dto.organizationId ?? undefined,
        establishedDate,
        abolishedDate,
        ...(deptScope
          ? {
              scopes: {
                create: {
                  countryId: deptScope.countryId,
                  historicalCountryId: deptScope.historicalCountryId,
                },
              },
            }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true, nameEn: true } },
        administrationDepartment: {
          select: { id: true, name: true, categoryId: true, countryId: true, historicalCountryId: true },
        },
        organization: { select: { id: true, name: true, shortName: true } },
        // 적용 범위 칩·편집용 — 빈 배열이면 "전역"이라는 뜻이다(별도 플래그 없음)
        scopes: {
          include: {
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    return this.serializeDefinition(row)
  }

  /**
   * 관직 정의 수정
   */
  async updatePositionDefinition(
    id: string,
    dto: UpdateGovernmentPositionDefinitionDto,
  ): Promise<any> {
    const existing = await this.prisma.governmentPositionDefinition.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        isGeneric: true,
        positionType: true,
        isMonarchical: true,
        categoryId: true,
        administrationDepartmentId: true,
        organizationId: true,
        establishedDate: true,
        abolishedDate: true,
        administrationDepartment: {
          select: { categoryId: true, countryId: true, historicalCountryId: true },
        },
        organization: {
          select: { countryId: true, historicalCountryId: true },
        },
        scopes: {
          select: { id: true, countryId: true, historicalCountryId: true },
        },
      },
    })
    if (!existing) {
      throw new NotFoundException(`관직 정의를 찾을 수 없습니다 (ID: ${id})`)
    }
    if (
      existing.isGeneric &&
      ((dto.positionType !== undefined && dto.positionType !== existing.positionType) ||
        (dto.isMonarchical !== undefined && dto.isMonarchical !== existing.isMonarchical))
    ) {
      throw new BadRequestException(
        `시스템 기본 직위 정의(${existing.title})의 직위 유형이나 군주직 여부는 변경할 수 없습니다.`,
      )
    }

    const nextPositionType =
      dto.positionType !== undefined ? dto.positionType : existing.positionType
    const nextIsMonarchical =
      dto.isMonarchical !== undefined ? dto.isMonarchical : existing.isMonarchical

    if (dto.positionType !== undefined && dto.positionType !== existing.positionType) {
      if (nextPositionType !== 'HEAD_OF_STATE') {
        const hosCount = await this.prisma.politicalSystem.count({
          where: { headOfStatePositionId: id },
        })
        if (hosCount > 0) {
          throw new BadRequestException(
            `이 직위(${existing.title})는 정체(정치체제)의 국가원수 직위로 사용 중(${hosCount}건)이어서 직위 유형을 변경할 수 없습니다.`,
          )
        }
      }
      if (nextPositionType !== 'HEAD_OF_GOVERNMENT') {
        const hogCount = await this.prisma.politicalSystem.count({
          where: { headOfGovernmentPositionId: id },
        })
        if (hogCount > 0) {
          throw new BadRequestException(
            `이 직위(${existing.title})는 정체(정치체제)의 행정수반 직위로 사용 중(${hogCount}건)이어서 직위 유형을 변경할 수 없습니다.`,
          )
        }
      }
    }

    if (
      (dto.positionType !== undefined && dto.positionType !== existing.positionType) ||
      (dto.isMonarchical !== undefined && dto.isMonarchical !== existing.isMonarchical)
    ) {
      if (
        nextPositionType !== 'HEAD_OF_STATE' &&
        nextPositionType !== 'HEAD_OF_GOVERNMENT'
      ) {
        const cabinetCount = await this.prisma.cabinet.count({
          where: { headTenure: { positionDefinitionId: id } },
        })
        if (cabinetCount > 0) {
          throw new BadRequestException(
            `이 직위(${existing.title})를 사용하는 재임이 행정부(내각)의 수반으로 등록되어 있어(${cabinetCount}건) 비수반 직위로 변경할 수 없습니다.`,
          )
        }
      }
    }

    const data: any = {}
    if (dto.title !== undefined) data.title = dto.title
    if (dto.titleEn !== undefined) data.titleEn = dto.titleEn
    if (dto.titleLocal !== undefined) data.titleLocal = dto.titleLocal
    if (dto.positionType !== undefined) data.positionType = dto.positionType as any
    if (dto.description !== undefined) data.description = dto.description
    if (dto.rank !== undefined) data.rank = dto.rank
    if (dto.isMonarchical !== undefined) data.isMonarchical = dto.isMonarchical
    if (dto.categoryId !== undefined) data.categoryId = dto.categoryId
    if (dto.administrationDepartmentId !== undefined)
      data.administrationDepartmentId = dto.administrationDepartmentId
    if (dto.militaryUnitId !== undefined) data.militaryUnitId = dto.militaryUnitId
    let resolvedOrg: { id?: string; countryId: string | null; historicalCountryId: string | null } | null =
      dto.organizationId === undefined ? ((existing as any).organization ?? null) : null
    if (dto.organizationId !== undefined) {
      if (dto.organizationId && this.prisma.organization?.findUnique) {
        const org = await this.prisma.organization.findUnique({
          where: { id: dto.organizationId },
          select: { id: true, countryId: true, historicalCountryId: true },
        })
        if (!org) {
          throw new NotFoundException('연결할 조직을 찾을 수 없습니다.')
        }
        resolvedOrg = org
      }
      data.organizationId = dto.organizationId
    }
    if (dto.establishedDate !== undefined) {
      const parsed = dto.establishedDate ? new Date(dto.establishedDate) : null
      if (parsed && Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('유효하지 않은 관직 신설일(establishedDate)입니다.')
      }
      data.establishedDate = parsed
    }
    if (dto.abolishedDate !== undefined) {
      const parsed = dto.abolishedDate ? new Date(dto.abolishedDate) : null
      if (parsed && Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('유효하지 않은 관직 폐지일(abolishedDate)입니다.')
      }
      data.abolishedDate = parsed
    }

    const effectiveEstablished: Date | null =
      data.establishedDate !== undefined
        ? data.establishedDate
        : (existing.establishedDate ?? null)
    const effectiveAbolished: Date | null =
      data.abolishedDate !== undefined
        ? data.abolishedDate
        : (existing.abolishedDate ?? null)
    if (
      effectiveEstablished &&
      effectiveAbolished &&
      !Number.isNaN(effectiveEstablished.getTime()) &&
      !Number.isNaN(effectiveAbolished.getTime()) &&
      effectiveEstablished.getTime() > effectiveAbolished.getTime()
    ) {
      throw new BadRequestException('관직 폐지일은 신설일 이후여야 합니다.')
    }

    let resolvedDept: {
      id?: string
      categoryId?: string | null
      countryId: string | null
      historicalCountryId: string | null
    } | null =
      dto.administrationDepartmentId === undefined
        ? (existing.administrationDepartment ?? null)
        : null

    if (dto.administrationDepartmentId) {
      const dept = await this.prisma.administrationDepartment.findUnique({
        where: { id: dto.administrationDepartmentId },
        select: { id: true, categoryId: true, countryId: true, historicalCountryId: true },
      })
      if (!dept) {
        throw new BadRequestException('연결할 국가 기관(부처)을 찾을 수 없습니다.')
      }
      resolvedDept = dept
      if (
        dto.categoryId === undefined &&
        (!existing.categoryId ||
          existing.categoryId === existing.administrationDepartment?.categoryId) &&
        dept.categoryId
      ) {
        data.categoryId = dept.categoryId
      }
    }

    if (
      resolvedDept &&
      resolvedOrg &&
      (resolvedDept.countryId || resolvedDept.historicalCountryId) &&
      (resolvedOrg.countryId || resolvedOrg.historicalCountryId)
    ) {
      const compat = await this.areTenureCountryAxesCompatible(
        {
          countryId: resolvedDept.countryId ?? null,
          historicalCountryId: resolvedDept.historicalCountryId ?? null,
        },
        {
          countryId: resolvedOrg.countryId ?? null,
          historicalCountryId: resolvedOrg.historicalCountryId ?? null,
        },
      )
      if (!compat.compatible) {
        throw new BadRequestException(
          '연결할 조직의 소속 국가·시대와 국가 기관(부처)의 소속 국가·시대가 일치하지 않습니다.',
        )
      }
    }

    if (dto.administrationDepartmentId && resolvedDept) {
      if (
        existing.administrationDepartmentId !== dto.administrationDepartmentId &&
        (resolvedDept.countryId || resolvedDept.historicalCountryId)
      ) {
        const targetAxis = {
          countryId: resolvedDept.countryId ?? null,
          historicalCountryId: resolvedDept.historicalCountryId ?? null,
        }
        const [defTenures, defPoliticalSystems] = await Promise.all([
          this.prisma.governmentPositionTenure?.findMany
            ? this.prisma.governmentPositionTenure.findMany({
                where: { positionDefinitionId: id },
                select: { id: true, countryId: true, historicalCountryId: true },
              })
            : Promise.resolve([]),
          this.prisma.politicalSystem?.findMany
            ? this.prisma.politicalSystem.findMany({
                where: {
                  OR: [
                    { headOfStatePositionId: id },
                    { headOfGovernmentPositionId: id },
                  ],
                },
                select: {
                  id: true,
                  name: true,
                  countryId: true,
                  historicalCountryId: true,
                },
              })
            : Promise.resolve([]),
        ])
        for (const defTenure of defTenures ?? []) {
          const compat = await this.areTenureCountryAxesCompatible(
            targetAxis,
            {
              countryId: defTenure.countryId ?? null,
              historicalCountryId: defTenure.historicalCountryId ?? null,
            },
          )
          if (!compat.compatible) {
            throw new BadRequestException(
              '이미 이 직위 정의를 참조하는 재임 기록의 소속 국가·시대와 변경하려는 국가 기관(부처)의 소속 국가·시대가 일치하지 않습니다.',
            )
          }
        }
        for (const polSys of defPoliticalSystems ?? []) {
          const compat = await this.areTenureCountryAxesCompatible(
            targetAxis,
            {
              countryId: polSys.countryId ?? null,
              historicalCountryId: polSys.historicalCountryId ?? null,
            },
          )
          if (!compat.compatible) {
            throw new BadRequestException(
              `이미 이 직위 정의를 참조하는 정체(${polSys.name ?? polSys.id})의 소속 국가·시대와 변경하려는 국가 기관(부처)의 소속 국가·시대가 일치하지 않습니다.`,
            )
          }
        }
      }

      const existingScopes = existing.scopes ?? []
      if (
        existing.administrationDepartmentId &&
        existing.administrationDepartmentId !== dto.administrationDepartmentId &&
        existing.administrationDepartment
      ) {
        const prevDeptScope = existingScopes.find(
          (scopeItem) =>
            scopeItem.countryId === (existing.administrationDepartment?.countryId ?? null) &&
            scopeItem.historicalCountryId ===
              (existing.administrationDepartment?.historicalCountryId ?? null),
        )
        if (
          prevDeptScope &&
          (prevDeptScope.countryId !== (resolvedDept.countryId ?? null) ||
            prevDeptScope.historicalCountryId !== (resolvedDept.historicalCountryId ?? null))
        ) {
          await this.prisma.governmentPositionDefinitionScope.delete({
            where: { id: prevDeptScope.id },
          })
        }
      }
      if (
        (existingScopes.length === 0 ||
          existing.administrationDepartmentId !== dto.administrationDepartmentId) &&
        (resolvedDept.countryId || resolvedDept.historicalCountryId)
      ) {
        await this.addPositionDefinitionScope({
          definitionId: id,
          countryId: resolvedDept.countryId,
          historicalCountryId: resolvedDept.historicalCountryId,
        })
      }
    } else if (
      dto.administrationDepartmentId === null &&
      existing.administrationDepartmentId &&
      existing.administrationDepartment
    ) {
      const existingScopes = existing.scopes ?? []
      if (existingScopes.length === 1) {
        const onlyScope = existingScopes[0]
        if (
          onlyScope.countryId === (existing.administrationDepartment.countryId ?? null) &&
          onlyScope.historicalCountryId ===
            (existing.administrationDepartment.historicalCountryId ?? null)
        ) {
          await this.prisma.governmentPositionDefinitionScope.delete({
            where: { id: onlyScope.id },
          })
        }
      }
    }

    const row = await this.prisma.governmentPositionDefinition.update({
      where: { id },
      data,
      include: {
        category: { select: { id: true, name: true, nameEn: true } },
        administrationDepartment: {
          select: { id: true, name: true, categoryId: true, countryId: true, historicalCountryId: true },
        },
        organization: { select: { id: true, name: true, shortName: true } },
        // 적용 범위 칩·편집용 — 빈 배열이면 "전역"이라는 뜻이다(별도 플래그 없음)
        scopes: {
          include: {
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (dto.positionType !== undefined && dto.positionType !== existing.positionType) {
      await this.prisma.governmentPositionTenure.updateMany({
        where: { positionDefinitionId: id },
        data: { positionType: dto.positionType as any },
      })
    }

    if (
      dto.title !== undefined &&
      dto.title.trim() !== existing.title &&
      this.prisma.politicalSystem?.updateMany
    ) {
      await Promise.all([
        this.prisma.politicalSystem.updateMany({
          where: {
            headOfStatePositionId: id,
            headOfStateTitle: { not: null },
          },
          data: { headOfStateTitle: null },
        }),
        this.prisma.politicalSystem.updateMany({
          where: {
            headOfGovernmentPositionId: id,
            headOfGovernmentTitle: { not: null },
          },
          data: { headOfGovernmentTitle: null },
        }),
      ])
    }

    return this.serializeDefinition(row)
  }

  /**
   * 관직 정의 삭제
   */
  async deletePositionDefinition(id: string): Promise<void> {
    const def = await this.prisma.governmentPositionDefinition.findUnique({
      where: { id },
      select: { id: true, title: true, isGeneric: true },
    })
    if (!def) {
      throw new NotFoundException(`관직 정의를 찾을 수 없습니다 (ID: ${id})`)
    }
    if (def.isGeneric) {
      throw new BadRequestException(
        `시스템 기본 직위 정의(${def.title})는 삭제할 수 없습니다.`,
      )
    }
    const [tenureCount, psCount, treatySignatoryCount] = await Promise.all([
      this.prisma.governmentPositionTenure.count({
        where: { positionDefinitionId: id },
      }),
      this.prisma.politicalSystem.count({
        where: {
          OR: [
            { headOfStatePositionId: id },
            { headOfGovernmentPositionId: id },
            { commanderInChiefPositionId: id },
          ],
        },
      }),
      this.prisma.treatySignatory.count({
        where: { positionDefinitionId: id },
      }),
    ])
    const refs: string[] = []
    if (tenureCount > 0) refs.push(`공직 재임 ${tenureCount}건`)
    if (psCount > 0) refs.push(`정체(정치체제) ${psCount}건`)
    if (treatySignatoryCount > 0) refs.push(`조약 서명자 ${treatySignatoryCount}건`)
    if (refs.length > 0) {
      throw new ConflictException(
        `이 직위 정의(${def.title})를 참조 중인 기록(${refs.join(', ')})이 있어 삭제할 수 없습니다.`,
      )
    }

    await this.prisma.governmentPositionDefinition.delete({
      where: { id },
    })
  }

  /**
   * 관직 정의 적용 범위 추가 — 이 정의를 특정 국가/정체 전용으로 만든다.
   * 첫 스코프가 붙는 순간 그 정의는 전역에서 내려오므로(스코프 0=전역 규칙) 호출부는
   * 보편 칭호(총리·대통령·국왕 등)에 이걸 붙이지 않도록 주의해야 한다.
   *
   * 멱등: @@unique를 안 걸었으므로(MySQL NULL 유니크는 반쪽 보증) 앱에서 findFirst→create.
   */
  private assertScopeEraWindow(params: {
    startEra?: 'BC' | 'AD' | null
    startYear?: number | null
    endEra?: 'BC' | 'AD' | null
    endYear?: number | null
  }): void {
    if (params.startYear != null && params.endYear != null) {
      const signedStart =
        (params.startEra ?? 'AD') === 'BC' ? -params.startYear : params.startYear
      const signedEnd =
        (params.endEra ?? 'AD') === 'BC' ? -params.endYear : params.endYear
      if (signedStart > signedEnd) {
        throw new BadRequestException(
          '적용 범위 종료 연도는 시작 연도 이후여야 합니다.',
        )
      }
    }
  }

  async addPositionDefinitionScope(dto: {
    definitionId: string
    countryId?: string | null
    historicalCountryId?: string | null
    localTitle?: string | null
    startEra?: 'BC' | 'AD' | null
    startYear?: number | null
    endEra?: 'BC' | 'AD' | null
    endYear?: number | null
    note?: string | null
  }): Promise<any> {
    const rawCid = dto.countryId && dto.countryId.trim() !== '' ? dto.countryId.trim() : null
    const rawHid =
      dto.historicalCountryId && dto.historicalCountryId.trim() !== ''
        ? dto.historicalCountryId.trim()
        : null
    if (!rawCid && !rawHid) {
      throw new BadRequestException(
        '관직 정의 적용 범위에는 국가(countryId) 또는 역사적 국가(historicalCountryId) 중 하나 이상이 필요합니다.',
      )
    }
    this.assertScopeEraWindow(dto)
    if (this.prisma.governmentPositionDefinition?.findUnique) {
      const def = await this.prisma.governmentPositionDefinition.findUnique({
        where: { id: dto.definitionId },
        select: { id: true, title: true, isGeneric: true },
      })
      if (!def) {
        throw new NotFoundException(`관직 정의를 찾을 수 없습니다 (ID: ${dto.definitionId})`)
      }
      if (def.isGeneric) {
        throw new BadRequestException(
          `시스템 기본 직위 정의(${def.title})에는 특정 국가 범위를 제한할 수 없습니다.`,
        )
      }
    }
    const resolved = await this.resolveTenureCountryFields({
      // 스코프는 역사국가 전용으로만 걸 수도 있으므로 countryId가 비었을 때 자동 dual-fill하지 않게 null 전달
      countryId: rawCid,
      historicalCountryId: rawHid,
    })
    const countryId = resolved.countryId ?? null
    const historicalCountryId = resolved.historicalCountryId ?? null
    const existing = await this.prisma.governmentPositionDefinitionScope.findFirst({
      where: { definitionId: dto.definitionId, countryId, historicalCountryId },
    })
    if (existing) {
      if (
        dto.localTitle !== undefined ||
        dto.startEra !== undefined ||
        dto.startYear !== undefined ||
        dto.endEra !== undefined ||
        dto.endYear !== undefined ||
        dto.note !== undefined
      ) {
        const updated = await this.prisma.governmentPositionDefinitionScope.update({
          where: { id: existing.id },
          data: {
            ...(dto.localTitle !== undefined ? { localTitle: dto.localTitle } : {}),
            ...(dto.startEra !== undefined ? { startEra: dto.startEra as any } : {}),
            ...(dto.startYear !== undefined ? { startYear: dto.startYear } : {}),
            ...(dto.endEra !== undefined ? { endEra: dto.endEra as any } : {}),
            ...(dto.endYear !== undefined ? { endYear: dto.endYear } : {}),
            ...(dto.note !== undefined ? { note: dto.note } : {}),
          },
          include: {
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
        })
        return serializeBigInt(updated)
      }
      return serializeBigInt(existing)
    }

    const usage = await this.countPositionDefinitionUsageContexts(dto.definitionId)
    if (usage.scopeCount === 0 && usage.contextCount > 0) {
      for (const ctx of usage.contexts) {
        const check = await this.areTenureCountryAxesCompatible(
          ctx,
          { countryId, historicalCountryId },
          { strictHistoricalMatch: true },
        )
        if (!check.compatible) {
          throw new BadRequestException(
            '이 직책은 이미 다른 국가·시대의 재임 기록 또는 정체(정치체제)에서 사용 중이어서 해당 국가를 제외한 범위로 제한할 수 없습니다.',
          )
        }
      }
    }

    const row = await this.prisma.governmentPositionDefinitionScope.create({
      data: {
        definitionId: dto.definitionId,
        countryId,
        historicalCountryId,
        localTitle: dto.localTitle ?? null,
        startEra: (dto.startEra ?? (dto.startYear != null ? 'AD' : null)) as any,
        startYear: dto.startYear ?? null,
        endEra: (dto.endEra ?? (dto.endYear != null ? 'AD' : null)) as any,
        endYear: dto.endYear ?? null,
        note: dto.note ?? null,
      },
      include: {
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
      },
    })
    return serializeBigInt(row)
  }

  async updatePositionDefinitionScope(
    scopeId: string,
    dto: {
      localTitle?: string | null
      startEra?: 'BC' | 'AD' | null
      startYear?: number | null
      endEra?: 'BC' | 'AD' | null
      endYear?: number | null
      note?: string | null
    },
  ): Promise<any> {
    const existing = await this.prisma.governmentPositionDefinitionScope.findUnique({
      where: { id: scopeId },
    })
    if (!existing) {
      throw new NotFoundException('수정할 직위 적용 범위를 찾을 수 없습니다.')
    }
    const nextStartYear =
      dto.startYear !== undefined ? dto.startYear : existing.startYear
    const nextStartEra =
      dto.startEra !== undefined
        ? dto.startEra
        : ((existing.startEra as 'BC' | 'AD' | null) ?? null)
    const nextEndYear =
      dto.endYear !== undefined ? dto.endYear : existing.endYear
    const nextEndEra =
      dto.endEra !== undefined
        ? dto.endEra
        : ((existing.endEra as 'BC' | 'AD' | null) ?? null)
    this.assertScopeEraWindow({
      startEra: nextStartEra,
      startYear: nextStartYear,
      endEra: nextEndEra,
      endYear: nextEndYear,
    })

    const updated = await this.prisma.governmentPositionDefinitionScope.update({
      where: { id: scopeId },
      data: {
        ...(dto.localTitle !== undefined
          ? { localTitle: dto.localTitle?.trim() || null }
          : {}),
        ...(dto.startYear !== undefined
          ? {
              startYear: dto.startYear,
              startEra:
                dto.startYear == null
                  ? null
                  : ((dto.startEra ?? nextStartEra ?? 'AD') as any),
            }
          : dto.startEra !== undefined
            ? { startEra: dto.startEra as any }
            : {}),
        ...(dto.endYear !== undefined
          ? {
              endYear: dto.endYear,
              endEra:
                dto.endYear == null
                  ? null
                  : ((dto.endEra ?? nextEndEra ?? 'AD') as any),
            }
          : dto.endEra !== undefined
            ? { endEra: dto.endEra as any }
            : {}),
        ...(dto.note !== undefined
          ? { note: dto.note?.trim() || null }
          : {}),
      },
      include: {
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
      },
    })
    return serializeBigInt(updated)
  }

  async findUnnormalizedPositionTenures(): Promise<any[]> {
    const rows = await this.prisma.governmentPositionTenure.findMany({
      where: {
        positionDefinition: { is: { isGeneric: true } },
      },
      orderBy: [{ startYear: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        positionType: true,
        ordinal: true,
        startEra: true,
        startYear: true,
        endEra: true,
        endYear: true,
        countryId: true,
        historicalCountryId: true,
        administrationDepartmentId: true,
        militaryUnitId: true,
        positionDefinition: {
          select: { id: true, title: true, positionType: true, isGeneric: true },
        },
        person: {
          select: {
            id: true,
            name: true,
            surname: true,
            originalName: true,
            nameDisplayOrder: true,
          },
        },
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        administrationDepartment: { select: { id: true, name: true } },
        militaryUnit: { select: { id: true, name: true } },
      },
    })
    return rows.map(serializeBigInt)
  }

  async mergePositionDefinition(
    sourceId: string,
    targetDefinitionId: string,
  ): Promise<any> {
    if (!sourceId || !targetDefinitionId || sourceId === targetDefinitionId) {
      throw new BadRequestException('서로 다른 두 직책 정본을 선택해야 통합할 수 있습니다.')
    }
    const [source, target] = await Promise.all([
      this.prisma.governmentPositionDefinition.findUnique({
        where: { id: sourceId },
        include: { scopes: true },
      }),
      this.prisma.governmentPositionDefinition.findUnique({
        where: { id: targetDefinitionId },
        include: { scopes: true },
      }),
    ])
    if (!source) {
      throw new NotFoundException(`통합 원본 직책 정의를 찾을 수 없습니다 (ID: ${sourceId})`)
    }
    if (!target) {
      throw new NotFoundException(`통합 대상 직책 정의를 찾을 수 없습니다 (ID: ${targetDefinitionId})`)
    }
    if (source.isGeneric || target.isGeneric) {
      throw new BadRequestException('시스템 기본(일반) 직위 정의는 통합 원본이나 대상으로 사용할 수 없습니다.')
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.governmentPositionTenure.updateMany({
        where: { positionDefinitionId: sourceId },
        data: {
          positionDefinitionId: targetDefinitionId,
          positionType: target.positionType,
        },
      })
      await tx.politicalSystem.updateMany({
        where: { headOfStatePositionId: sourceId },
        data: { headOfStatePositionId: targetDefinitionId },
      })
      await tx.politicalSystem.updateMany({
        where: { headOfGovernmentPositionId: sourceId },
        data: { headOfGovernmentPositionId: targetDefinitionId },
      })
      await tx.politicalSystem.updateMany({
        where: { commanderInChiefPositionId: sourceId },
        data: { commanderInChiefPositionId: targetDefinitionId },
      })
      await tx.treatySignatory.updateMany({
        where: { positionDefinitionId: sourceId },
        data: { positionDefinitionId: targetDefinitionId },
      })

      // 대상 정본이 이미 특정 국가 스코프 직책인 경우, 누락된 원본 스코프를 합집합으로 보강
      if (target.scopes.length > 0 && source.scopes.length > 0) {
        const targetScopeKeys = new Set(
          target.scopes.map(
            (sc) => `${sc.countryId ?? ''}:${sc.historicalCountryId ?? ''}`,
          ),
        )
        for (const srcScope of source.scopes) {
          const key = `${srcScope.countryId ?? ''}:${srcScope.historicalCountryId ?? ''}`
          if (!targetScopeKeys.has(key)) {
            targetScopeKeys.add(key)
            await tx.governmentPositionDefinitionScope.create({
              data: {
                definitionId: targetDefinitionId,
                countryId: srcScope.countryId,
                historicalCountryId: srcScope.historicalCountryId,
                localTitle: srcScope.localTitle,
                startEra: srcScope.startEra,
                startYear: srcScope.startYear,
                endEra: srcScope.endEra,
                endYear: srcScope.endYear,
                note: srcScope.note,
              },
            })
          }
        }
      }

      await tx.governmentPositionDefinition.delete({
        where: { id: sourceId },
      })
    })

    return this.findPositionDefinitionById(targetDefinitionId)
  }

  /**
   * 정의가 실제로 쓰이는 서로 다른 국가 컨텍스트 수 + 현재 스코프 행 수.
   * "아직 전역인데 여러 나라에서 쓰이는 정의"를 좁히려는 시도를 막는 판정 근거.
   */
  async countPositionDefinitionUsageContexts(
    definitionId: string,
  ): Promise<{
    contextCount: number
    scopeCount: number
    contexts: Array<{ countryId: string | null; historicalCountryId: string | null }>
  }> {
    const [tenures, politicalSystems, scopeCount] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: { positionDefinitionId: definitionId },
        select: { countryId: true, historicalCountryId: true },
      }),
      this.prisma.politicalSystem?.findMany
        ? this.prisma.politicalSystem.findMany({
            where: {
              OR: [
                { headOfStatePositionId: definitionId },
                { headOfGovernmentPositionId: definitionId },
              ],
            },
            select: { countryId: true, historicalCountryId: true },
          })
        : Promise.resolve([]),
      this.prisma.governmentPositionDefinitionScope.count({
        where: { definitionId },
      }),
    ])
    const contextMap = new Map<
      string,
      { countryId: string | null; historicalCountryId: string | null }
    >()
    for (const row of [...tenures, ...politicalSystems]) {
      if (row.historicalCountryId) {
        contextMap.set(`h:${row.historicalCountryId}`, {
          countryId: row.countryId ?? null,
          historicalCountryId: row.historicalCountryId,
        })
      } else if (row.countryId) {
        contextMap.set(`c:${row.countryId}`, {
          countryId: row.countryId,
          historicalCountryId: null,
        })
      }
    }
    return {
      contextCount: contextMap.size,
      scopeCount,
      contexts: [...contextMap.values()],
    }
  }

  /** 관직 정의 적용 범위 삭제 — 마지막 스코프를 지우면 그 정의는 다시 전역이 된다. */
  async removePositionDefinitionScope(scopeId: string): Promise<void> {
    if (this.prisma.governmentPositionDefinitionScope?.findUnique) {
      const scope = await this.prisma.governmentPositionDefinitionScope.findUnique({
        where: { id: scopeId },
        select: { id: true, definitionId: true },
      })
      if (!scope) {
        throw new NotFoundException('삭제할 직위 적용 범위를 찾을 수 없습니다.')
      }
      if (this.prisma.governmentPositionDefinitionScope?.findMany) {
        const remainingScopes = await this.prisma.governmentPositionDefinitionScope.findMany({
          where: { definitionId: scope.definitionId, id: { not: scopeId } },
          select: { countryId: true, historicalCountryId: true },
        })
        if (remainingScopes.length > 0) {
          const usage = await this.countPositionDefinitionUsageContexts(scope.definitionId)
          for (const ctx of usage.contexts) {
            let matched = false
            for (const rem of remainingScopes) {
              const check = await this.areTenureCountryAxesCompatible(
                ctx,
                rem,
                { strictHistoricalMatch: true },
              )
              if (check.compatible) {
                matched = true
                break
              }
            }
            if (!matched) {
              throw new ConflictException(
                '이 국가 범위를 사용하는 재임 기록 또는 정체(정치체제)가 존재하여 해당 적용 범위를 삭제할 수 없습니다.',
              )
            }
          }
        }
      }
    }
    await this.prisma.governmentPositionDefinitionScope.delete({ where: { id: scopeId } })
  }

  private serializeDefinition(row: any): any {
    const serialized = serializeBigInt(row)
    if (!serialized || typeof serialized !== 'object') return serialized
    return {
      ...serialized,
      tenureCount:
        typeof serialized._count?.tenures === 'number'
          ? serialized._count.tenures
          : (serialized.tenureCount ?? 0),
      treatySignatoryCount:
        typeof serialized._count?.treatySignatories === 'number'
          ? serialized._count.treatySignatories
          : (serialized.treatySignatoryCount ?? 0),
      politicalSystemsAsHeadOfState: Array.isArray(
        serialized.politicalSystemsAsHeadOfState,
      )
        ? serialized.politicalSystemsAsHeadOfState
        : [],
      politicalSystemsAsHeadOfGovernment: Array.isArray(
        serialized.politicalSystemsAsHeadOfGovernment,
      )
        ? serialized.politicalSystemsAsHeadOfGovernment
        : [],
    }
  }

  /**
   * 학력 추가
   */
  async addEducation(dto: CreateEducationDto): Promise<PersonEducationResponseDto> {
    const { images, startDate, endDate, ...educationData } = dto
    const resolvedStart = this.toCareerDate(startDate) ?? undefined
    const resolvedEnd = this.toCareerDate(endDate) ?? undefined
    this.assertCareerDateRange(resolvedStart, resolvedEnd, dto)

    const education = await this.prisma.personEducation.create({
      data: {
        ...educationData,
        startDate: resolvedStart,
        endDate: resolvedEnd,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToPersonEducationResponse(education)
  }

  /**
   * 수상/훈장 추가
   */
  async addAward(dto: CreatePersonAwardDto): Promise<PersonAwardResponseDto> {
    const { images, awardDate, ...awardData } = dto
    
    const award = await this.prisma.personAward.create({
      data: {
        ...awardData,
        awardDate: this.toCareerDate(awardDate) ?? undefined,
        images: images && images.length > 0 ? {
          create: images
        } : undefined
      } as any,
    })
    
    return this.mapToPersonAwardResponse(award)
  }

  async updateMilitaryCareer(id: string, dto: Partial<CreateMilitaryCareerDto>): Promise<MilitaryCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.militaryCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.militaryCareer.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToMilitaryCareerResponse(row)
  }

  async updateBusinessCareer(id: string, dto: Partial<CreateBusinessCareerDto>): Promise<BusinessCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.businessCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.businessCareer.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToBusinessCareerResponse(row)
  }

  async updateAcademicCareer(id: string, dto: Partial<CreateAcademicCareerDto>): Promise<AcademicCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.academicCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.academicCareer.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToAcademicCareerResponse(row)
  }

  async updateAthleteCareer(id: string, dto: Partial<CreateAthleteCareerDto>): Promise<AthleteCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.athleteCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.athleteCareer.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToAthleteCareerResponse(row)
  }

  async updateReligiousCareer(id: string, dto: Partial<CreateReligiousCareerDto>): Promise<ReligiousCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, religion: _rel, denomination: _den, rank, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.religiousCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.religiousCareer.update({
      where: { id },
      data: {
        ...rest,
        ...(rest.title !== undefined || rank !== undefined ? { title: rest.title ?? rank ?? null } : {}),
        ...dates,
      } as any,
    })
    return this.mapToReligiousCareerResponse(row)
  }

  async updateArtistCareer(id: string, dto: Partial<CreateArtistCareerDto>): Promise<ArtistCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, artForm, style, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.artistCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.artistCareer.update({
      where: { id },
      data: {
        ...rest,
        ...(rest.artField !== undefined || artForm !== undefined ? { artField: rest.artField ?? artForm ?? null } : {}),
        ...(rest.genre !== undefined || style !== undefined ? { genre: rest.genre ?? style ?? null } : {}),
        ...dates,
      } as any,
    })
    return this.mapToArtistCareerResponse(row)
  }

  async updateMediaCareer(id: string, dto: Partial<CreateMediaCareerDto>): Promise<MediaCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, mediaType, role, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.mediaCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.mediaCareer.update({
      where: { id },
      data: {
        ...rest,
        ...(rest.department !== undefined || mediaType !== undefined ? { department: rest.department ?? mediaType ?? null } : {}),
        ...(rest.beat !== undefined || role !== undefined ? { beat: rest.beat ?? role ?? null } : {}),
        ...dates,
      } as any,
    })
    return this.mapToMediaCareerResponse(row)
  }

  async updateLegalCareer(id: string, dto: Partial<CreateLegalCareerDto>): Promise<LegalCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, courtLevel, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.legalCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const specDefined = rest.specialization !== undefined || courtLevel !== undefined
    const mergedSpec = [rest.specialization, courtLevel]
      .filter((v): v is string => !!v && v.trim().length > 0)
      .join(' · ')
    const row = await this.prisma.legalCareer.update({
      where: { id },
      data: {
        ...rest,
        ...(specDefined ? { specialization: mergedSpec || null } : {}),
        ...dates,
      } as any,
    })
    return this.mapToLegalCareerResponse(row)
  }

  async updateMedicalCareer(id: string, dto: Partial<CreateMedicalCareerDto>): Promise<MedicalCareerResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.medicalCareer,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.medicalCareer.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToMedicalCareerResponse(row)
  }

  async updateEducation(id: string, dto: Partial<CreateEducationDto>): Promise<PersonEducationResponseDto> {
    const { images: _images, personId: _personId, startDate, endDate, ...rest } = dto
    const dates = await this.resolveAndAssertUpdateCareerDates(
      this.prisma.personEducation,
      id,
      startDate,
      endDate,
      dto,
    )
    const row = await this.prisma.personEducation.update({
      where: { id },
      data: {
        ...rest,
        ...dates,
      } as any,
    })
    return this.mapToPersonEducationResponse(row)
  }

  async updateAward(id: string, dto: Partial<CreatePersonAwardDto>): Promise<PersonAwardResponseDto> {
    const { images: _images, personId: _personId, awardDate, ...rest } = dto
    const row = await this.prisma.personAward.update({
      where: { id },
      data: {
        ...rest,
        ...(awardDate !== undefined ? {
              awardDate: this.toCareerDate(awardDate),
              awardDatePrecision: awardDate ? (dto.awardDatePrecision ?? null) : null,
            } : {}),
      } as any,
    })
    return this.mapToPersonAwardResponse(row)
  }

  async deleteMilitaryCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.militaryCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteBusinessCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.businessCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteAcademicCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.academicCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteAthleteCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.athleteCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteReligiousCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.religiousCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteArtistCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.artistCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteMediaCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.mediaCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteLegalCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.legalCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteMedicalCareer(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.medicalCareer.delete({ where: { id } })
    return { personId: row.personId, itemLabel: careerItemLabel(row) ?? null }
  }

  async deleteEducation(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.personEducation.delete({ where: { id } })
    return { personId: row.personId, itemLabel: educationItemLabel(row) ?? null }
  }

  async deleteAward(id: string): Promise<DeletedSubResource> {
    const row = await this.prisma.personAward.delete({ where: { id } })
    return { personId: row.personId, itemLabel: awardItemLabel(row) ?? null }
  }

  /**
   * 인물의 재임 기록만 조회 (GovernmentPositionTenure)
   * 수정 페이지에서 경력을 확실히 불러오기 위해 전용 API로 사용
   */
  async findTenuresByPersonId(personId: string): Promise<any[]> {
    const tenureInclude = {
      positionDefinition: true,
      administrationDepartment: {
        select: {
          id: true,
          name: true,
          abbreviation: true,
          kind: true,
          categoryId: true,
          countryId: true,
          historicalCountryId: true,
        },
      },
      militaryUnit: {
        select: {
          id: true,
          name: true,
          abbreviation: true,
          unitType: true,
          branch: true,
          countryId: true,
          historicalCountryId: true,
        },
      },
      party: {
        select: { id: true, name: true, shortName: true, brandColor: true },
      },
      cabinet: { select: { id: true, name: true } },
      cabinetMemberships: {
        select: {
          cabinetId: true,
          roleTitle: true,
          cabinet: { select: { id: true, name: true } },
        },
      },
      headedCabinets: { select: { id: true, name: true } },
      country: true,
      historicalCountry: true,
      achievements: TENURE_ACHIEVEMENTS_INCLUDE,
      // 수정 폼의 대관식 링크 칩 표시용(스칼라 accessionEventId는 include에서 자동)
      accessionEvent: { select: { id: true, title: true, deletedAt: true } },
      electionCandidacy: {
        select: {
          id: true,
          election: {
            select: {
              id: true,
              name: true,
              pollDate: true,
              countryId: true,
              historicalCountryId: true,
            },
          },
          party: { select: { id: true, name: true } },
        },
      },
      chamber: {
        select: { id: true, name: true, localName: true, role: true },
      },
    } as const

    // 재위·재임 한 번에 — 같은 재임 행 모양, 갈래는 isMonarchical. 정렬은 BC까지 맞는 구조화 키
    const merged = (
      await this.prisma.governmentPositionTenure.findMany({
        where: { personId },
        include: tenureInclude,
        orderBy: [{ startKey: 'desc' }, { startDate: 'desc' }],
      })
    ).map(asChronologyRow)

    return serializeBigInt(merged)
  }

  /**
   * 인물이 후보로 등록된 선거 후보 행 — 재임에 연결할 때 선택용
   */
  async findElectionCandidaciesForTenureLink(personId: string): Promise<any[]> {
    const rows = await this.prisma.electionCandidacy.findMany({
      where: { personId },
      include: {
        election: {
          select: {
            id: true,
            name: true,
            pollDate: true,
            electionType: true,
            countryId: true,
            historicalCountryId: true,
            chamberId: true,
          },
        },
        party: { select: { id: true, name: true, shortName: true } },
        result: {
          select: {
            elected: true,
            voteSharePercent: true,
            resultRank: true,
            seatsWon: true,
          },
        },
        resultingTenure: {
          select: { id: true, title: true },
        },
      },
      orderBy: [{ election: { pollDate: 'desc' } }, { id: 'desc' }],
    })
    return serializeBigInt(rows)
  }

  private async buildCountryScopeWhere(params: {
    countryId?: string
    historicalCountryId?: string
  }): Promise<any | null> {
    const { countryId, historicalCountryId } = params
    if (!countryId && !historicalCountryId) return null

    // 역사적 국가로 조회 시: 해당 historicalCountryId 레코드만 정확히 매칭한다.
    // (역방향으로 modernLinks(countryId)를 OR 확장하면 현대 국가 재임 및 타 시대 dual-fill 재임이 섞이는 오염이 발생함)
    if (historicalCountryId) {
      return { historicalCountryId }
    }

    // 현대 국가로 조회 시: 연결된 역사 국가들까지 정방향 OR 확장
    const linkedHistoricalIds = await this.prisma.historicalCountryModernCountry
      .findMany({
        where: { modernCountryId: countryId },
        select: { historicalCountryId: true },
      })
      .then((rows) => rows.map((r) => r.historicalCountryId))
    return buildCountryScopeOr(countryId!, linkedHistoricalIds)
  }

  async findConstituentHistoricalPolities(
    historicalCountryId: string,
  ): Promise<any[]> {
    const windows = await resolveConstituentPolityWindows(
      this.prisma,
      historicalCountryId,
    )
    const seen = new Set<string>()
    const items: any[] = []
    for (const win of windows) {
      if (seen.has(win.memberCountryId)) continue
      seen.add(win.memberCountryId)
      items.push({
        id: win.memberCountryId,
        name: win.memberCountryName,
        enName: win.memberCountryEnName,
        role: win.role,
        isLeadingMember: win.isLeadingMember,
        startEra: win.startEra,
        startYear: win.startYear,
        startMonth: win.startMonth,
        startDay: win.startDay,
        endEra: win.endEra,
        endYear: win.endYear,
        endMonth: win.endMonth,
        endDay: win.endDay,
        windowStartKey: win.windowStartKey,
        windowEndKey: win.windowEndKey,
      })
    }
    return items
  }

  /**
   * 국가 또는 역사적 국가별 재임 기록 조회 (연대표 국가 페이지 수장 목록용)
   * 재위(군주직)·재임 모두 — 행마다 isMonarchical
   */
  async findTenuresByCountry(params: {
    countryId?: string
    historicalCountryId?: string
    includeConstituents?: boolean
    /** 분국(PARTITION)의 군주 재위도 함께 — 분국 소속 기간과 겹치는 재위만, 군주직만 */
    includePartitions?: boolean
  }): Promise<any[]> {
    const constituentWindows =
      params.historicalCountryId && params.includeConstituents
        ? await resolveConstituentPolityWindows(
            this.prisma,
            params.historicalCountryId,
          )
        : []
    const constituentByMemberId =
      groupConstituentWindowsByMemberId(constituentWindows)
    const partitionWindows =
      params.historicalCountryId && params.includePartitions
        ? await resolveConstituentPolityWindows(
            this.prisma,
            params.historicalCountryId,
            PARTITION_MEMBERSHIP_ROLES,
          )
        : []
    const partitionByMemberId = groupConstituentWindowsByMemberId(partitionWindows)
    const rolledUpMemberIds = new Set([
      ...constituentByMemberId.keys(),
      ...partitionByMemberId.keys(),
    ])
    rolledUpMemberIds.delete(params.historicalCountryId ?? '')

    const where =
      params.historicalCountryId && rolledUpMemberIds.size > 0
        ? {
            historicalCountryId: {
              in: [params.historicalCountryId, ...rolledUpMemberIds],
            },
          }
        : await this.buildCountryScopeWhere(params)
    if (!where) return []

    const headPersonSelect = {
      id: true,
      name: true,
      surname: true,
      middleName: true,
      nameDisplayOrder: true,
      profileImageUrl: true,
      birthDate: true,
      birthEra: true,
      deathDate: true,
      deathEra: true,
      isAlive: true,
      isDeathDateUnknown: true,
      fatherId: true,
      motherId: true,
      adoptiveFatherId: true,
      adoptiveMotherId: true,
      dynastyId: true,
      dynasty: { select: { id: true, name: true } },
      countryId: true,
      country: {
        select: {
          id: true,
          name: true,
          defaultNameDisplayOrder: true,
        },
      },
      birthCityId: true,
      birthAdminDivisionId: true,
      birthPlaceText: true,
      birthCity: { select: { id: true, name: true } },
      birthAdminDivision: { select: { id: true, name: true } },
    } as const

    const tenureInclude = {
      positionDefinition: true,
      administrationDepartment: {
        select: { id: true, name: true, abbreviation: true, kind: true, categoryId: true },
      },
      militaryUnit: {
        select: { id: true, name: true, abbreviation: true, unitType: true, branch: true },
      },
      party: { select: { id: true, name: true, shortName: true, brandColor: true } },
      country: true,
      historicalCountry: true,
      cabinet: { select: { id: true, name: true } },
      cabinetMemberships: {
        select: { cabinetId: true, cabinet: { select: { id: true, name: true } } },
      },
      headedCabinets: { select: { id: true, name: true } },
      person: { select: headPersonSelect },
      electionCandidacy: {
        select: {
          id: true,
          election: {
            select: {
              id: true,
              name: true,
              pollDate: true,
              countryId: true,
              historicalCountryId: true,
            },
          },
          party: { select: { id: true, name: true } },
        },
      },
      chamber: {
        select: { id: true, name: true, localName: true, role: true },
      },
      achievements: TENURE_ACHIEVEMENTS_INCLUDE,
      regnalEras: REGNAL_ERAS_ORDER,
    } as const

    // 재위·재임 한 번에 — 같은 재임 행 모양, 갈래는 isMonarchical. 정렬은 BC까지 맞는 구조화 키
    const rawRows = await this.prisma.governmentPositionTenure.findMany({
      where: where,
      include: tenureInclude,
      orderBy: [{ startKey: 'desc' }, { startDate: 'desc' }],
    })

    /** 분국에서 온 재위 id — 화면이 '분국 왕'으로 묶어 보이도록 rollupRole을 단다 */
    const partitionRowIds = new Set<string>()
    const filteredRows =
      params.historicalCountryId && rolledUpMemberIds.size > 0
        ? rawRows.filter((row) => {
            if (row.historicalCountryId === params.historicalCountryId) {
              return true
            }
            if (!row.historicalCountryId) return false
            const bounds = extractRecordPeriodKeys(row)
            const memberWindows = constituentByMemberId.get(
              row.historicalCountryId,
            )
            if (
              memberWindows &&
              doesIntervalOverlapConstituentWindows(
                bounds.startKey,
                bounds.endKey,
                memberWindows,
                'person_or_cabinet',
              )
            ) {
              return true
            }
            const partitionMemberWindows = partitionByMemberId.get(
              row.historicalCountryId,
            )
            if (
              partitionMemberWindows &&
              row.positionDefinition?.isMonarchical === true &&
              doesIntervalOverlapConstituentWindows(
                bounds.startKey,
                bounds.endKey,
                partitionMemberWindows,
                'person_or_cabinet',
              )
            ) {
              partitionRowIds.add(row.id)
              return true
            }
            return false
          })
        : rawRows

    const merged = filteredRows.map((row) => {
      const chronologyRow = asChronologyRow(row)
      return partitionRowIds.has(row.id)
        ? { ...chronologyRow, rollupRole: 'PARTITION' as const }
        : chronologyRow
    })

    return serializeBigInt(merged)
  }

  // ==================
  // PersonLifeEvent — 인물 연보 (자유 서술형 시간축)
  // ==================
  async addPersonLifeEvent(
    dto: CreatePersonLifeEventDto,
    accountId: string,
  ): Promise<any> {
    const startCols = structuredDateColumns('start', dto.startDate, dto.startDatePrecision)
    const endCols = structuredDateColumns('end', dto.endDate, dto.endDatePrecision)
    const startKey = structuredDateKey(
      startCols.startEra as string | null,
      startCols.startYear as number | null,
      startCols.startMonth as number | null,
      startCols.startDay as number | null,
    )
    const endKey = structuredDateEndKey(
      endCols.endEra as string | null,
      endCols.endYear as number | null,
      endCols.endMonth as number | null,
      endCols.endDay as number | null,
    )
    if (startKey != null && endKey != null && startKey > endKey) {
      throw new BadRequestException('종료일이 시작일보다 앞설 수 없습니다.')
    }
    return this.prisma.personLifeEvent.create({
      data: {
        personId: dto.personId,
        title: dto.title,
        description: dto.description ?? null,
        category: dto.category ?? null,
        ...startCols,
        startDatePrecision: dto.startDate ? (dto.startDatePrecision ?? 'day') : null,
        ...endCols,
        endDatePrecision: dto.endDate ? (dto.endDatePrecision ?? 'day') : null,
        sortOrder: dto.sortOrder ?? 0,
        eventId: dto.eventId ?? null,
        placeId: dto.placeId ?? null,
        placeHistoricalLabel: dto.placeHistoricalLabel?.trim() || null,
        accountId,
      },
      include: {
        event: { select: PERSON_LIFE_EVENT_LINKED_EVENT_SELECT },
        place: { select: PERSON_PLACE_SUMMARY_SELECT },
      },
    }).then((row) => ({
      ...withSignedDates(row),
      place: serializePersonPlaceSummary((row as any).place),
      event: row.event
        ? {
            ...row.event,
            locationLatitude:
              row.event.locationLatitude != null ? Number(row.event.locationLatitude) : null,
            locationLongitude:
              row.event.locationLongitude != null ? Number(row.event.locationLongitude) : null,
          }
        : null,
    }))
  }

  async updatePersonLifeEvent(
    id: string,
    dto: UpdatePersonLifeEventDto,
  ): Promise<any> {
    const existing = await this.prisma.personLifeEvent.findUnique({ where: { id } })
    if (!existing) throw new NotFoundException('생애 사건을 찾을 수 없습니다.')

    const data: Prisma.PersonLifeEventUpdateInput = {}
    if (dto.title !== undefined) data.title = dto.title
    if (dto.description !== undefined) data.description = dto.description
    if (dto.category !== undefined) data.category = dto.category

    const existingStartIso =
      toSignedDateString(existing.startEra, existing.startYear, existing.startMonth, existing.startDay) ??
      (existing.startDate ? existing.startDate.toISOString().slice(0, 10) : null)
    const existingEndIso =
      toSignedDateString(existing.endEra, existing.endYear, existing.endMonth, existing.endDay) ??
      (existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null)

    const effectiveStartIso = dto.startDate !== undefined ? dto.startDate : existingStartIso
    const effectiveStartPrecision =
      dto.startDatePrecision !== undefined
        ? dto.startDatePrecision
        : existing.startDatePrecision ?? 'day'
    const effectiveEndIso = dto.endDate !== undefined ? dto.endDate : existingEndIso
    const effectiveEndPrecision =
      dto.endDatePrecision !== undefined
        ? dto.endDatePrecision
        : existing.endDatePrecision ?? 'day'

    const startCols = structuredDateColumns(
      'start',
      effectiveStartIso,
      effectiveStartIso ? effectiveStartPrecision : null,
    )
    const endCols = structuredDateColumns(
      'end',
      effectiveEndIso,
      effectiveEndIso ? effectiveEndPrecision : null,
    )
    const startKey = structuredDateKey(
      startCols.startEra as string | null,
      startCols.startYear as number | null,
      startCols.startMonth as number | null,
      startCols.startDay as number | null,
    )
    const endKey = structuredDateEndKey(
      endCols.endEra as string | null,
      endCols.endYear as number | null,
      endCols.endMonth as number | null,
      endCols.endDay as number | null,
    )
    if (startKey != null && endKey != null && startKey > endKey) {
      throw new BadRequestException('종료일이 시작일보다 앞설 수 없습니다.')
    }

    if (dto.startDate !== undefined || dto.startDatePrecision !== undefined) {
      Object.assign(data, startCols)
      data.startDatePrecision = effectiveStartIso ? (effectiveStartPrecision ?? 'day') : null
    }
    if (dto.endDate !== undefined || dto.endDatePrecision !== undefined) {
      Object.assign(data, endCols)
      data.endDatePrecision = effectiveEndIso ? (effectiveEndPrecision ?? 'day') : null
    }
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder
    if (dto.eventId !== undefined) {
      data.event = dto.eventId
        ? { connect: { id: dto.eventId } }
        : { disconnect: true }
    }
    if (dto.placeId !== undefined) {
      data.place = dto.placeId
        ? { connect: { id: dto.placeId } }
        : { disconnect: true }
    }
    if (dto.placeHistoricalLabel !== undefined) {
      data.placeHistoricalLabel = dto.placeHistoricalLabel?.trim() || null
    }
    return this.prisma.personLifeEvent
      .update({
        where: { id },
        data,
        include: {
          event: { select: PERSON_LIFE_EVENT_LINKED_EVENT_SELECT },
          place: { select: PERSON_PLACE_SUMMARY_SELECT },
        },
      })
      .then((row) => ({
        ...withSignedDates(row),
        place: serializePersonPlaceSummary((row as any).place),
        event: row.event
          ? {
              ...row.event,
              locationLatitude:
                row.event.locationLatitude != null ? Number(row.event.locationLatitude) : null,
              locationLongitude:
                row.event.locationLongitude != null ? Number(row.event.locationLongitude) : null,
            }
          : null,
      }))
  }

  async deletePersonLifeEvent(id: string): Promise<void> {
    await this.prisma.personLifeEvent.delete({ where: { id } })
  }

  async findPersonLifeEventById(id: string): Promise<any | null> {
    return this.prisma.personLifeEvent.findUnique({ where: { id } })
  }

  async findPersonLifeEventsByPersonId(personId: string): Promise<any[]> {
    const rows = await this.prisma.personLifeEvent.findMany({
      where: { personId },
      // 관련 사건 요약 — 소프트삭제된 사건은 연결이 없는 것처럼 보여야 한다(아래 매핑에서 null로)
      include: {
        event: { select: { ...PERSON_LIFE_EVENT_LINKED_EVENT_SELECT, deletedAt: true } },
        place: { select: PERSON_PLACE_SUMMARY_SELECT },
      },
      orderBy: [
        { startDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
        { sortOrder: Prisma.SortOrder.asc },
        { createdAt: Prisma.SortOrder.asc },
      ],
    })
    // 정렬은 구조화 날짜로 — DATETIME 정렬은 기원전·서기 1000년 이전 연보(DATETIME 없음)를 맨 뒤로 보냈다
    const keyOf = (row: (typeof rows)[number]) =>
      structuredDateKey(row.startEra, row.startYear, row.startMonth, row.startDay)
    rows.sort((left, right) => {
      const leftKey = keyOf(left)
      const rightKey = keyOf(right)
      if (leftKey == null || rightKey == null) {
        if (leftKey == null && rightKey == null) {
          return (left.sortOrder ?? 0) - (right.sortOrder ?? 0)
        }
        return leftKey == null ? 1 : -1
      }
      if (leftKey !== rightKey) return leftKey - rightKey
      return (left.sortOrder ?? 0) - (right.sortOrder ?? 0)
    })
    return rows.map(({ event, place, ...row }) => ({
      ...withSignedDates(row),
      place: serializePersonPlaceSummary(place),
      event: event && !event.deletedAt
        ? {
            id: event.id,
            title: event.title,
            startEra: event.startEra,
            startYear: event.startYear,
            startDatePrecision: (event as any).startDatePrecision ?? null,
            location: event.location ?? null,
            locationLatitude:
              event.locationLatitude != null ? Number(event.locationLatitude) : null,
            locationLongitude:
              event.locationLongitude != null ? Number(event.locationLongitude) : null,
            startDate:
              event.startYear != null && (event.startEra === 'BC' || event.startDate == null)
                ? toSignedDateString(
                    event.startEra,
                    event.startYear,
                    (event as any).startMonth ?? (event.startDate ? event.startDate.getUTCMonth() + 1 : null),
                    (event as any).startDay ?? (event.startDate ? event.startDate.getUTCDate() : null),
                  )
                : event.startDate,
          }
        : null,
    }))
  }

  /**
   * 전역 수반(국가에 속하지 않는 직책: 교황 등) 재임 기록 조회
   * countryId, historicalCountryId가 모두 null인 tenure
   */
  async findGlobalTenures(): Promise<any[]> {
    const globalWhere = {
      countryId: null,
      historicalCountryId: null,
    }

    const personSelect = {
      id: true,
      name: true,
      surname: true,
      middleName: true,
      nameDisplayOrder: true,
      profileImageUrl: true,
      birthDate: true,
      birthEra: true,
      deathDate: true,
      deathEra: true,
      isAlive: true,
      isDeathDateUnknown: true,
      fatherId: true,
      motherId: true,
      adoptiveFatherId: true,
      adoptiveMotherId: true,
      dynastyId: true,
      dynasty: { select: { id: true, name: true } },
      countryId: true,
      country: {
        select: {
          id: true,
          name: true,
          defaultNameDisplayOrder: true,
        },
      },
      birthCityId: true,
      birthAdminDivisionId: true,
      birthPlaceText: true,
      birthCity: { select: { id: true, name: true } },
      birthAdminDivision: { select: { id: true, name: true } },
    } as const

    // 재위·재임 한 번에 — 같은 재임 행 모양, 갈래는 isMonarchical. 정렬은 BC까지 맞는 구조화 키
    const merged = (
      await this.prisma.governmentPositionTenure.findMany({
        where: globalWhere,
        include: {
          positionDefinition: true,
          country: true,
          historicalCountry: true,
          person: {
            select: personSelect,
          },
          electionCandidacy: {
            select: {
              id: true,
              election: {
                select: {
                  id: true,
                  name: true,
                  pollDate: true,
                  countryId: true,
                  historicalCountryId: true,
                },
              },
              party: { select: { id: true, name: true } },
            },
          },
          chamber: {
            select: { id: true, name: true, localName: true, role: true },
          },
          achievements: TENURE_ACHIEVEMENTS_INCLUDE,
        },
        orderBy: [{ startKey: 'desc' }, { startDate: 'desc' }],
      })
    ).map(asChronologyRow)

    return serializeBigInt(merged)
  }

  /**
   * 해당 국가(또는 연결된 역사적 국가)에 재임 기록이 있는 인물만 조회 (역대 수반 인물 선택용)
   */
  async findPersonsWithTenureInCountry(params: {
    countryId?: string
    historicalCountryId?: string
  }): Promise<PersonResponseDto[]> {
    const { countryId, historicalCountryId } = params
    if (!countryId && !historicalCountryId) return []

    let tenureWhere: any = historicalCountryId
      ? { historicalCountryId }
      : { countryId: countryId! }

    if (countryId) {
      const linkedHistoricalIds = await this.prisma.historicalCountryModernCountry
        .findMany({
          where: { modernCountryId: countryId },
          select: { historicalCountryId: true },
        })
        .then((rows) => rows.map((r) => r.historicalCountryId))
      if (linkedHistoricalIds.length > 0) {
        tenureWhere = {
          OR: [
            { countryId },
            { historicalCountryId: { in: linkedHistoricalIds } },
          ],
        }
      }
    }

    const [tenureRows, reignRows] = await Promise.all([
      this.prisma.governmentPositionTenure.findMany({
        where: tenureWhere,
        select: { personId: true },
        distinct: ['personId'],
      }),
      this.prisma.governmentPositionTenure.findMany({
        where: reignWhere(tenureWhere),
        select: { personId: true },
        distinct: ['personId'],
      }),
    ])
    const personIdSet = new Set<string>()
    for (const t of tenureRows) personIdSet.add(t.personId)
    for (const r of reignRows) personIdSet.add(r.personId)
    const personIds = [...personIdSet]
    if (personIds.length === 0) return []

    const persons = await this.prisma.person.findMany({
      where: { id: { in: personIds } },
      orderBy: [{ name: 'asc' }, { surname: 'asc' }],
      include: {
        countryAffiliations: {
          include: PERSON_INCLUDE_AFFILIATIONS_FOR_NAME,
        },
        country: {
          select: {
            id: true,
            name: true,
            flagEmoji: true,
            isoCode: true,
            defaultNameDisplayOrder: true,
          },
        },
        dynasty: { select: { id: true, name: true } },
        job: { select: { id: true, title: true } },
        birthCity: { select: { id: true, name: true, latitude: true, longitude: true } },
        deathCity: { select: { id: true, name: true, latitude: true, longitude: true } },
        birthAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
        deathAdminDivision: { select: { id: true, name: true, centerLat: true, centerLng: true } },
        birthPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        deathPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        burialPlace: { select: PERSON_PLACE_SUMMARY_SELECT },
        places: {
          include: {
            place: { select: PERSON_PLACE_SUMMARY_SELECT },
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: [{ sortOrder: Prisma.SortOrder.asc }, { createdAt: Prisma.SortOrder.asc }],
        },
        // 재위·재임 한 테이블 — 한 번에 읽고 매퍼(splitOfficeHoldings)가 군주직으로 가른다
        GovernmentTenures: {
          select: {
            id: true,
            positionType: true,
            title: true,
            rankTitle: true,
            startDate: true,
            startDatePrecision: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endDate: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
            regnalName: true,
            ordinal: true,
            dynastyOrdinal: true,
            notes: true,
            showPositionInfo: true,
            administrationDepartment: {
              select: { id: true, name: true, abbreviation: true },
            },
            militaryUnit: {
              select: { id: true, name: true, abbreviation: true, unitType: true },
            },
            positionDefinition: {
              select: {
                id: true,
                title: true,
                positionType: true,
                isMonarchical: true,
                category: { select: { id: true, name: true, nameEn: true } }, organization: { select: { id: true, name: true } },
              },
            },
            country: { select: { id: true, name: true } },
            historicalCountry: { select: { id: true, name: true } },
          },
          orderBy: [{ startKey: 'desc' }, { startDate: 'desc' }],
        },
      },
    })
    return persons.map((p) => this.mapToPersonResponse(p))
  }

  /**
   * 인물의 모든 경력 조회
   *
   * 경력 타입별로 테이블이 나뉘어 있어도, Prisma는 한 번의 findUnique + include로
   * Person과 연결된 모든 경력 테이블을 한 번에 조회한다.
   * (타입이 늘어나면 include에 키만 추가하면 되고, API 호출 횟수는 1회로 유지)
   */
  async findAllCareers(personId: string): Promise<AllCareersResponseDto> {
    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      include: {
        militaryCareers: true,
        businessCareers: true,
        academicCareers: true,
        religiousCareers: true,
        artistCareers: true,
        athleteCareers: true,
        mediaCareers: true,
        legalCareers: true,
        medicalCareers: true,
        educations: true,
        awards: true,
      }
    })

    if (!person) {
      return {
        military: [],
        government: [],
        business: [],
        academic: [],
        athlete: [],
        religious: [],
        artist: [],
        media: [],
        legal: [],
        medical: [],
        education: [],
        awards: []
      }
    }

    return {
      military: person.militaryCareers.map(c => this.mapToMilitaryCareerResponse(c)),
      government: [],
      business: person.businessCareers.map(c => this.mapToBusinessCareerResponse(c)),
      academic: person.academicCareers.map(c => this.mapToAcademicCareerResponse(c)),
      athlete: person.athleteCareers.map(c => this.mapToAthleteCareerResponse(c)),
      religious: person.religiousCareers.map(c => this.mapToReligiousCareerResponse(c)),
      artist: person.artistCareers.map(c => this.mapToArtistCareerResponse(c)),
      media: person.mediaCareers.map(c => this.mapToMediaCareerResponse(c)),
      legal: person.legalCareers.map(c => this.mapToLegalCareerResponse(c)),
      medical: person.medicalCareers.map(c => this.mapToMedicalCareerResponse(c)),
      education: person.educations.map(e => this.mapToPersonEducationResponse(e)),
      awards: person.awards.map(a => this.mapToPersonAwardResponse(a)),
    }
  }

  /**
   * 가계도 BFS — ego를 중심으로 부·모 / 조부모(고조부모까지) /
   * 형제·삼촌·이모·고모·조카 / 자녀·손자녀·증손자녀 / 배우자·처가·시가까지 수집.
   *
   * @param accountId — 트리 자체는 공개(계정 무관 BFS)로 유지하되, 각 노드에
   *   isOwned(현재 계정이 상세를 열 수 있는지 = findByIdWithRelations 스코프와 동일 술어)를
   *   계산해 내려준다. 비소유 노드는 프론트에서 클릭 비활성 처리 → "노드는 보이나 열면 404"
   *   불일치 제거. accountId 미전달(비인증) 시 상세도 무스코프라 전 노드 isOwned=true.
   * @param opts.includeCollaterals — false면 방계 친척(7b/7c/7d/7e)을 BFS에서 제외.
   *   기본 true. 합스부르크·이씨조선급 가계는 방계 호출 비용이 커서 성능·트래픽
   *   민감한 곳에서 옵트아웃할 수 있다. 끄면 조상 카드의 "형제 N" 칩이 사라진다.
   */
  async findFamilyTree(
    personId: string,
    accountId?: string,
    opts?: { includeCollaterals?: boolean; profile?: 'full' | 'embed' },
  ): Promise<FamilyTreeResponseDto> {
    const includeCollaterals = opts?.includeCollaterals !== false
    const isEmbedProfile = opts?.profile === 'embed'
    // ── 공통 select ───────────────────────────────────────────────────
    // 카드 정보 풍부도 (B4·B6·E1)와 결혼 메타(A3·H1)를 위해 확장.
    const PERSON_SELECT = {
      id: true, name: true, surname: true, middleName: true,
      nameDisplayOrder: true, gender: true,
      profileImageUrl: true, birthDate: true, deathDate: true,
      // BC/AD — birthDate는 크기값(양수) 연도로 저장되므로 era 없이는 BC가 AD로 둔갑한다.
      birthEra: true, deathEra: true,
      isBirthDateApproximate: true, isDeathDateApproximate: true,
      deathType: true,
      birthOrder: true, genderBirthOrder: true, isAlive: true,
      floruitStartYear: true, floruitEndYear: true, floruitEra: true,
      fatherId: true, motherId: true,
      adoptiveFatherId: true, adoptiveMotherId: true,
      // 소유권 — 노드 isOwned(상세 열람 가능 여부) 계산에 사용
      accountId: true,
      // 사생아·서출 플래그 (UI 별표 마커)
      illegitimate: true,
      // 어떤 결혼에서 태어난 자녀인지 (다중 배우자 분기에 사용)
      parentMarriageId: true,
      // 추가 이름 메타 — 카드 호버/확장에 사용
      originalName: true,
      // 출생/사망지 라벨 — 신 공간 정본(당대 표기·Place) 우선, 구 City·텍스트 폴백
      birthPlaceHistoricalLabel: true, deathPlaceHistoricalLabel: true,
      birthPlace: { select: { id: true, name: true } },
      deathPlace: { select: { id: true, name: true } },
      birthPlaceText: true, deathPlaceText: true,
      birthCity: { select: { id: true, name: true } },
      deathCity: { select: { id: true, name: true } },
      // 군주 카드 즉위국·재위 번호 (가장 이른 재위 1건) — 재위 = 군주직 재임 행
      GovernmentTenures: {
        where: MONARCHICAL_TENURE,
        select: {
          ordinal: true,
          regnalName: true,
          dynastyOrdinal: true,
          startYear: true,
          startEra: true,
          endYear: true,
          endEra: true,
          startDate: true,
          endDate: true,
          country: {
            select: {
              id: true, name: true,
              flagEmoji: true, isoCode: true, thumbnailUrl: true,
            },
          },
          historicalCountry: {
            select: {
              id: true, name: true, thumbnailUrl: true,
              // 역사 국가는 emoji/isoCode 부재 → 연결된 현대 국가의 깃발로 폴백
              modernConnections: {
                take: 1,
                select: {
                  modernCountry: {
                    select: {
                      id: true, name: true,
                      flagEmoji: true, isoCode: true, thumbnailUrl: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [
          { startKey: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { startDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
        ],
        take: 1,
      },
      // 일반 인물 카드 국기 — Person.countryId (현대 주 국적)
      // defaultNameDisplayOrder: 가계도 노드 이름 표시 순서(개인 오버라이드 없을 때 국가 기본)
      country: {
        select: {
          id: true, name: true,
          flagEmoji: true, isoCode: true, thumbnailUrl: true,
          defaultNameDisplayOrder: true,
        },
      },
      // 역사(과거) 국가가 주 국적인 인물 — 연결 현대국가 깃발로 폴백(비군주 역사국적 노드 국기 누락 방지)
      historicalCountry: {
        select: {
          id: true, name: true, thumbnailUrl: true,
          modernConnections: {
            take: 1,
            select: {
              modernCountry: {
                select: {
                  id: true, name: true,
                  flagEmoji: true, isoCode: true, thumbnailUrl: true,
                  defaultNameDisplayOrder: true,
                },
              },
            },
          },
        },
      },
      dynasty: { select: { id: true, name: true } },
      // 결혼 메타 — 가계도 spouse 엣지에 결혼 기간/이혼/메모 표시
      spouseRelationsAsPerson: {
        select: {
          spouseId: true,
          marriageStartDate: true,
          marriageStartEra: true,
          marriageStartYear: true,
          marriageEndDate: true,
          marriageEndEra: true,
          marriageEndYear: true,
          marriageEndReason: true,
          marriageRank: true,
          rankHolderId: true,
          note: true,
        },
      },
      spouseRelationsAsSpouse: {
        select: {
          personId: true,
          marriageStartDate: true,
          marriageStartEra: true,
          marriageStartYear: true,
          marriageEndDate: true,
          marriageEndEra: true,
          marriageEndYear: true,
          marriageEndReason: true,
          marriageRank: true,
          rankHolderId: true,
          note: true,
        },
      },
    } satisfies Prisma.PersonSelect

    const nodeMap        = new Map<string, any>()
    const parentChildSet = new Set<string>()  // "parentId__childId" (biological)
    const adoptiveParentChildSet = new Set<string>() // "parentId__childId" (adoptive)
    /** spouse 엣지 키 → 메타 (정렬된 "a__b"). 첫 번째 등장한 메타를 보존 */
    const spouseEdgeMeta = new Map<string, {
      /** 부호 연도 — BC는 음수 (marriageStartEra로 복원; DATETIME은 크기값 저장) */
      marriageStartYear: number | null
      marriageEndYear: number | null
      marriageEndReason: string | null
      marriageRank: string | null
      rankHolderId: string | null
      note: string | null
      /** true = 실제 PersonSpouse 없이 자녀의 다른 친부모로 추론된 엣지(점선 '추정'용).
       *  false = 실제 PersonSpouse 유래(결혼일·메모가 비어 있어도 확정 관계). */
      derived: boolean
    }>()
    /** truncated 사유 모음 (BFS take 절단 통지) */
    const truncations: Array<{ scope: string; took: number; limit: number }> = []

    const addPCEdge = (p: string, c: string) => parentChildSet.add(`${p}__${c}`)
    const addAdoptivePCEdge = (p: string, c: string) => adoptiveParentChildSet.add(`${p}__${c}`)
    const yearOfDate = (d: Date | string | null | undefined): number | null => {
      if (!d) return null
      const dt = d instanceof Date ? d : new Date(d)
      const t = dt.getTime()
      // birthDate는 UTC 자정 저장 — 연도도 UTC 기준으로 읽어 연초 경계에서 -1년 안 되게.
      return Number.isNaN(t) ? null : dt.getUTCFullYear()
    }
    const addSpouseEdge = (
      a: string,
      b: string,
      meta?: {
        marriageStartDate?: Date | null
        marriageStartEra?: string | null
        marriageStartYear?: number | null
        marriageEndDate?: Date | null
        marriageEndEra?: string | null
        marriageEndYear?: number | null
        marriageEndReason?: string | null
        marriageRank?: string | null
        rankHolderId?: string | null
        note?: string | null
      },
      derived = false,
    ) => {
      const key = [a, b].sort().join('__')
      // 구조화 연도 우선(BC·고대는 DateTime이 null), 레거시 행은 DateTime 연도 폴백
      const startYear = meta?.marriageStartYear ?? yearOfDate(meta?.marriageStartDate)
      const endYear = meta?.marriageEndYear ?? yearOfDate(meta?.marriageEndDate)
      const incomingStartYear =
        startYear != null && meta?.marriageStartEra === 'BC' ? -startYear : startYear
      const incomingEndYear =
        endYear != null && meta?.marriageEndEra === 'BC' ? -endYear : endYear
      const incomingEndReason = (meta?.marriageEndReason ?? null) as string | null
      const incomingRank = (meta?.marriageRank ?? null) as string | null
      const incomingRankHolderId = (meta?.rankHolderId ?? null) as string | null
      const incomingNote = (meta?.note ?? null) as string | null

      const existing = spouseEdgeMeta.get(key)
      if (!existing) {
        spouseEdgeMeta.set(key, {
          // BC는 음수 부호 연도로 — 소비자(♥ 라벨·정렬)가 era 없이도 순서·표기 판단 가능
          marriageStartYear: incomingStartYear,
          marriageEndYear: incomingEndYear,
          marriageEndReason: incomingEndReason,
          marriageRank: incomingRank,
          rankHolderId: incomingRankHolderId,
          note: incomingNote,
          derived,
        })
      } else {
        // 양방향 PersonSpouse 행 중 한쪽에만 marriageRank·혼인연도·메모가 기록된 경우나
        // derived 엣지가 먼저 생성된 경우에도 non-null 메타데이터가 유실되지 않도록 병합한다.
        existing.marriageStartYear = existing.marriageStartYear ?? incomingStartYear
        existing.marriageEndYear = existing.marriageEndYear ?? incomingEndYear
        existing.marriageEndReason = existing.marriageEndReason ?? incomingEndReason
        existing.marriageRank = existing.marriageRank ?? incomingRank
        existing.rankHolderId = existing.rankHolderId ?? incomingRankHolderId
        existing.note = existing.note ?? incomingNote
        existing.derived = existing.derived && derived
      }
    }

    const getSpouseIds = (p: any): string[] => [
      ...(p?.spouseRelationsAsPerson ?? []).map((r: any) => r.spouseId  as string),
      ...(p?.spouseRelationsAsSpouse ?? []).map((r: any) => r.personId as string),
    ]

    /**
     * 아직 nodeMap에 없는 id만 DB에서 가져와 등록.
     * cap을 지정하면 unique id 수를 cap으로 잘라 fetch — 절단되면 truncations에 scope 기록.
     * 합스부르크·이씨조선처럼 깊게 연결된 가계에서 Step 9~11의 결혼·인척 batch가
     * 무제한 부풀지 않도록 사용처에서 명시적 cap을 걸어준다.
     */
    const fetchBatch = async (
      ids: string[],
      opts?: { cap?: number; scope?: string },
    ): Promise<void> => {
      let unique = [...new Set(ids)].filter(id => id && !nodeMap.has(id))
      if (!unique.length) return
      if (opts?.cap != null && unique.length > opts.cap) {
        if (opts.scope) {
          truncations.push({ scope: opts.scope, took: opts.cap, limit: opts.cap })
        }
        unique = unique.slice(0, opts.cap)
      }
      const persons = await this.prisma.person.findMany({
        where: { id: { in: unique } },
        select: PERSON_SELECT,
      })
      for (const p of persons) {
        nodeMap.set(p.id, p)
        if (p.fatherId) addPCEdge(p.fatherId, p.id)
        if (p.motherId) addPCEdge(p.motherId, p.id)
        if (p.adoptiveFatherId) addAdoptivePCEdge(p.adoptiveFatherId, p.id)
        if (p.adoptiveMotherId) addAdoptivePCEdge(p.adoptiveMotherId, p.id)
        for (const r of p.spouseRelationsAsPerson ?? []) {
          addSpouseEdge(p.id, r.spouseId, r)
        }
        for (const r of p.spouseRelationsAsSpouse ?? []) {
          addSpouseEdge(p.id, r.personId, r)
        }
      }
    }

    /** 자녀·형제 등 출생 서열·기원전 포함 부호 출생연도 오름차순으로 페치 (정렬 안정성) */
    const fetchChildrenOf = async (
      parentIds: string[],
      opts: { take: number; scope: string; excludeIds?: string[] },
    ): Promise<string[]> => {
      if (parentIds.length === 0) return []
      const where: Prisma.PersonWhereInput = {
        OR: parentIds.flatMap(pid => [
          { fatherId: pid },
          { motherId: pid },
          { adoptiveFatherId: pid },
          { adoptiveMotherId: pid },
        ]),
      }
      if (opts.excludeIds && opts.excludeIds.length > 0) {
        where.NOT = { id: { in: opts.excludeIds } }
      }
      // BC(기원전) 인물은 birthDate 연도가 크기값(양수)이라 DB 단순 ASC에서는 나이순이 역전되므로,
      // 넉넉히 조회한 뒤 애플리케이션 레벨에서 부호 연도(BC는 음수) 기준 재정렬 후 take만큼 절단한다.
      const rows = await this.prisma.person.findMany({
        where,
        select: {
          id: true,
          gender: true,
          birthOrder: true,
          genderBirthOrder: true,
          birthDate: true,
          birthEra: true,
          floruitStartYear: true,
          floruitEra: true,
        },
        orderBy: [
          { birthOrder: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { birthDate: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { floruitStartYear: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { genderBirthOrder: { sort: Prisma.SortOrder.asc, nulls: Prisma.NullsOrder.last } },
          { id: Prisma.SortOrder.asc },
        ],
        take: Math.max(opts.take + 1, 200),
      })
      const signedBirthYear = (r: { birthDate: Date | null; birthEra: Era | null }): number | null => {
        const y = yearOfDate(r.birthDate)
        if (y == null) return null
        return r.birthEra === 'BC' ? -Math.abs(y) : y
      }
      const signedFloruitStart = (r: {
        floruitStartYear: number | null
        floruitEra: Era | null
      }): number | null => {
        if (r.floruitStartYear == null) return null
        return r.floruitEra === 'BC' ? -Math.abs(r.floruitStartYear) : r.floruitStartYear
      }
      rows.sort((a, b) => {
        if (a.birthOrder != null && b.birthOrder != null && a.birthOrder !== b.birthOrder) {
          return a.birthOrder - b.birthOrder
        }
        const ga = (a.gender ?? '').toUpperCase()
        const gb = (b.gender ?? '').toUpperCase()
        if (
          ga &&
          gb &&
          ga === gb &&
          a.genderBirthOrder != null &&
          b.genderBirthOrder != null &&
          a.genderBirthOrder !== b.genderBirthOrder
        ) {
          return a.genderBirthOrder - b.genderBirthOrder
        }
        const yearA = signedBirthYear(a)
        const yearB = signedBirthYear(b)
        if (yearA != null && yearB != null && yearA !== yearB) return yearA - yearB

        const orderA = a.birthOrder ?? Number.POSITIVE_INFINITY
        const orderB = b.birthOrder ?? Number.POSITIVE_INFINITY
        if (orderA !== orderB) return orderA - orderB

        const yearInfA = yearA ?? Number.POSITIVE_INFINITY
        const yearInfB = yearB ?? Number.POSITIVE_INFINITY
        if (yearInfA !== yearInfB) return yearInfA - yearInfB

        const floruitA = signedFloruitStart(a) ?? Number.POSITIVE_INFINITY
        const floruitB = signedFloruitStart(b) ?? Number.POSITIVE_INFINITY
        if (floruitA !== floruitB) return floruitA - floruitB

        const genderOrderA = a.genderBirthOrder ?? Number.POSITIVE_INFINITY
        const genderOrderB = b.genderBirthOrder ?? Number.POSITIVE_INFINITY
        if (genderOrderA !== genderOrderB) return genderOrderA - genderOrderB

        return a.id.localeCompare(b.id)
      })
      const truncated = rows.length > opts.take
      if (truncated) {
        truncations.push({ scope: opts.scope, took: opts.take, limit: opts.take })
      }
      const ids = rows.slice(0, opts.take).map(r => r.id)
      await fetchBatch(ids)
      return ids
    }

    // ── Step 1: ego ───────────────────────────────────────────────────
    await fetchBatch([personId])
    const ego = nodeMap.get(personId)
    if (!ego) return { egoId: personId, nodes: [], edges: [] }

    // ── Step 2: 부모(생부모 + 양부모) + 명시적 배우자 ─────────────────
    const egoParentIds        = [
      ego.fatherId,
      ego.motherId,
      ego.adoptiveFatherId,
      ego.adoptiveMotherId,
    ].filter(Boolean) as string[]
    const egoExplicitSpouseIds = getSpouseIds(ego)
    await fetchBatch([...egoParentIds, ...egoExplicitSpouseIds])

    // ── Step 3: 조부모 + 증조부모 (생가 + 양가 다세대 순회) ────────────────
    const collectAllParentIds = (node: any): string[] => {
      if (!node) return []
      return [
        node.fatherId,
        node.motherId,
        node.adoptiveFatherId,
        node.adoptiveMotherId,
      ].filter(Boolean) as string[]
    }

    const gpIds: string[] = []
    for (const pid of egoParentIds) {
      gpIds.push(...collectAllParentIds(nodeMap.get(pid)))
    }
    await fetchBatch(gpIds)

    const ggpIds: string[] = []
    for (const gpId of gpIds) {
      ggpIds.push(...collectAllParentIds(nodeMap.get(gpId)))
    }
    await fetchBatch(ggpIds)

    // ── Step 3c: 고조부모 (4세대 위) ─────────────────────────────
    const gggpIds: string[] = []
    for (const ggpId of ggpIds) {
      gggpIds.push(...collectAllParentIds(nodeMap.get(ggpId)))
    }
    await fetchBatch(gggpIds)

    // ── Step 4: ego의 자녀 (출생연도순) ──────────────────────────────────
    const childIds = await fetchChildrenOf([personId], {
      take: 80,
      scope: 'children',
    })

    // ── Step 5: 자녀의 다른 쪽 부모 → 추론 배우자 + 양자녀의 생부모·출계 자녀의 양부모 보조 수집 ──
    // ego가 실제로 친부모인 자녀는 반대편 친부모를, 양부모인 자녀는 반대편 양부모를 추론 배우자로 수집한다.
    // 양자녀의 친부모(fatherId/motherId) 및 출계(出系)한 친생자의 양부모(adoptiveFatherId/adoptiveMotherId)는
    // ego의 배우자가 아니므로 추론 배우자에는 넣지 않고, 보조 노드(supportOnly)로 페치해
    // 자녀 카드 툴팁·라벨에서 생부/생모·양부/양모 이름이 해소되도록 보장한다.
    const inferredSpouseIds: string[] = []
    const adoptedChildBioParentIds: string[] = []
    for (const cid of childIds) {
      const child = nodeMap.get(cid)
      if (!child) continue
      const egoIsBioParent = child.fatherId === personId || child.motherId === personId
      const egoIsAdoptParent =
        child.adoptiveFatherId === personId || child.adoptiveMotherId === personId
      if (egoIsBioParent) {
        if (child.fatherId && child.fatherId !== personId) inferredSpouseIds.push(child.fatherId)
        if (child.motherId && child.motherId !== personId) inferredSpouseIds.push(child.motherId)
        if (child.adoptiveFatherId && child.adoptiveFatherId !== personId) {
          adoptedChildBioParentIds.push(child.adoptiveFatherId)
        }
        if (child.adoptiveMotherId && child.adoptiveMotherId !== personId) {
          adoptedChildBioParentIds.push(child.adoptiveMotherId)
        }
      }
      if (egoIsAdoptParent) {
        if (child.adoptiveFatherId && child.adoptiveFatherId !== personId) {
          inferredSpouseIds.push(child.adoptiveFatherId)
        }
        if (child.adoptiveMotherId && child.adoptiveMotherId !== personId) {
          inferredSpouseIds.push(child.adoptiveMotherId)
        }
        if (child.fatherId && child.fatherId !== personId) {
          adoptedChildBioParentIds.push(child.fatherId)
        }
        if (child.motherId && child.motherId !== personId) {
          adoptedChildBioParentIds.push(child.motherId)
        }
      }
    }
    await fetchBatch(inferredSpouseIds)
    // 추론된 배우자 — PersonSpouse 레코드가 없는 경우만 spouse 엣지 추가 (derived=true).
    // (first-wins라 실제 결혼이 이미 등록돼 있으면 이 호출은 무시됨)
    for (const sid of inferredSpouseIds) {
      if (nodeMap.has(sid)) addSpouseEdge(personId, sid, undefined, true)
    }

    // ── Step 6: 명시 배우자의 자녀 (임베드 위젯은 미렌더 → embed 프로파일에서 스킵) ──
    if (!isEmbedProfile && egoExplicitSpouseIds.length > 0) {
      await fetchChildrenOf(egoExplicitSpouseIds, {
        take: 40,
        scope: 'spouse-children',
        excludeIds: [personId, ...childIds],
      })
    }

    // 모든 실질적 배우자 (명시 + 추론)
    const allEgoSpouseIds = [
      ...new Set([
        ...egoExplicitSpouseIds,
        ...inferredSpouseIds.filter(id => nodeMap.has(id)),
      ]),
    ]

    // ── Step 7: 형제자매 ─────────────────────────────────────────────
    const sibIds = await fetchChildrenOf(egoParentIds, {
      take: 40,
      scope: 'siblings',
      excludeIds: [personId],
    })

    // ── Step 7b/7c/7d/7e: 방계 친척 ── includeCollaterals=false면 일괄 스킵 ─
    let auntsUnclesIds: string[] = []
    if (includeCollaterals) {
      // 7b: 부모의 형제자매 (삼촌·이모·고모)
      auntsUnclesIds = await fetchChildrenOf(gpIds, {
        take: 60,
        scope: 'aunts-uncles',
        excludeIds: [...egoParentIds],
      })

      // 7b-2: 부모 형제자매의 자녀 (4촌 사촌: 종형제·고종·외종·이종사촌 — 전체 가계도 전용)
      if (!isEmbedProfile && auntsUnclesIds.length > 0) {
        await fetchChildrenOf(auntsUnclesIds, {
          take: 60,
          scope: 'cousins',
          excludeIds: [personId, ...sibIds],
        })
      }

      // 7c: 형제의 자녀 (조카 — 전체 가계도 전용)
      if (!isEmbedProfile && sibIds.length > 0) {
        await fetchChildrenOf(sibIds, {
          take: 80,
          scope: 'nephews',
        })
      }

      // 7d: 조부모의 형제자매 (=증조부모의 자녀, 종조부·종조모 등)
      if (ggpIds.length > 0) {
        await fetchChildrenOf(ggpIds, {
          take: 80,
          scope: 'grand-aunts-uncles',
          excludeIds: [...gpIds],
        })
      }

      // 7e: 증조부모의 형제자매 (=고조부모의 자녀) — 깊은 방계
      if (gggpIds.length > 0) {
        await fetchChildrenOf(gggpIds, {
          take: 80,
          scope: 'great-grand-aunts-uncles',
          excludeIds: [...ggpIds],
        })
      }
    }

    // ── Step 8: 손자녀 (출생연도순) ────────────────────────────────────
    const grandchildIds = await fetchChildrenOf(childIds, {
      take: 80,
      scope: 'grandchildren',
    })

    // ── Step 8a: 자녀의 추론 배우자 (사위·며느리 — 손자녀의 반대편 친부모·양부모) ─
    if (grandchildIds.length > 0 && childIds.length > 0) {
      const childIdSet = new Set(childIds)
      const childInferredSpouseIds: string[] = []
      for (const gcid of grandchildIds) {
        const gc = nodeMap.get(gcid)
        if (!gc) continue
        const fInChild = gc.fatherId && childIdSet.has(gc.fatherId)
        const mInChild = gc.motherId && childIdSet.has(gc.motherId)
        if (fInChild || mInChild) {
          if (gc.fatherId && !childIdSet.has(gc.fatherId)) childInferredSpouseIds.push(gc.fatherId)
          if (gc.motherId && !childIdSet.has(gc.motherId)) childInferredSpouseIds.push(gc.motherId)
          if (gc.adoptiveFatherId && !childIdSet.has(gc.adoptiveFatherId)) {
            adoptedChildBioParentIds.push(gc.adoptiveFatherId)
          }
          if (gc.adoptiveMotherId && !childIdSet.has(gc.adoptiveMotherId)) {
            adoptedChildBioParentIds.push(gc.adoptiveMotherId)
          }
        }
        const afInChild = gc.adoptiveFatherId && childIdSet.has(gc.adoptiveFatherId)
        const amInChild = gc.adoptiveMotherId && childIdSet.has(gc.adoptiveMotherId)
        if (afInChild || amInChild) {
          if (gc.adoptiveFatherId && !childIdSet.has(gc.adoptiveFatherId)) {
            childInferredSpouseIds.push(gc.adoptiveFatherId)
          }
          if (gc.adoptiveMotherId && !childIdSet.has(gc.adoptiveMotherId)) {
            childInferredSpouseIds.push(gc.adoptiveMotherId)
          }
          if (gc.fatherId && !childIdSet.has(gc.fatherId)) {
            adoptedChildBioParentIds.push(gc.fatherId)
          }
          if (gc.motherId && !childIdSet.has(gc.motherId)) {
            adoptedChildBioParentIds.push(gc.motherId)
          }
        }
      }
      await fetchBatch(childInferredSpouseIds, { cap: 60, scope: 'children-inferred-spouses' })
    }

    // ── Step 8b: 증손자녀 (손자녀의 자녀) 및 손자녀의 추론 배우자(손자부·손서) ──
    if (grandchildIds.length > 0) {
      const greatGrandchildIds = await fetchChildrenOf(grandchildIds, {
        take: 100,
        scope: 'great-grandchildren',
      })
      if (greatGrandchildIds.length > 0) {
        const grandchildIdSet = new Set(grandchildIds)
        const grandchildInferredSpouseIds: string[] = []
        for (const ggcid of greatGrandchildIds) {
          const ggc = nodeMap.get(ggcid)
          if (!ggc) continue
          const fInGc = ggc.fatherId && grandchildIdSet.has(ggc.fatherId)
          const mInGc = ggc.motherId && grandchildIdSet.has(ggc.motherId)
          if (fInGc || mInGc) {
            if (ggc.fatherId && !grandchildIdSet.has(ggc.fatherId)) {
              grandchildInferredSpouseIds.push(ggc.fatherId)
            }
            if (ggc.motherId && !grandchildIdSet.has(ggc.motherId)) {
              grandchildInferredSpouseIds.push(ggc.motherId)
            }
            if (ggc.adoptiveFatherId && !grandchildIdSet.has(ggc.adoptiveFatherId)) {
              adoptedChildBioParentIds.push(ggc.adoptiveFatherId)
            }
            if (ggc.adoptiveMotherId && !grandchildIdSet.has(ggc.adoptiveMotherId)) {
              adoptedChildBioParentIds.push(ggc.adoptiveMotherId)
            }
          }
          const afInGc = ggc.adoptiveFatherId && grandchildIdSet.has(ggc.adoptiveFatherId)
          const amInGc = ggc.adoptiveMotherId && grandchildIdSet.has(ggc.adoptiveMotherId)
          if (afInGc || amInGc) {
            if (ggc.adoptiveFatherId && !grandchildIdSet.has(ggc.adoptiveFatherId)) {
              grandchildInferredSpouseIds.push(ggc.adoptiveFatherId)
            }
            if (ggc.adoptiveMotherId && !grandchildIdSet.has(ggc.adoptiveMotherId)) {
              grandchildInferredSpouseIds.push(ggc.adoptiveMotherId)
            }
            if (ggc.fatherId && !grandchildIdSet.has(ggc.fatherId)) {
              adoptedChildBioParentIds.push(ggc.fatherId)
            }
            if (ggc.motherId && !grandchildIdSet.has(ggc.motherId)) {
              adoptedChildBioParentIds.push(ggc.motherId)
            }
          }
        }
        if (!isEmbedProfile) {
          await fetchBatch(grandchildInferredSpouseIds, {
            cap: 60,
            scope: 'grandchildren-inferred-spouses',
          })
        }
      }
    }

    // ── Step 8c (구 7a): 형제의 반대편 부모 + 양자녀의 생부모·출계 자녀의 양부모 보조 노드 (cap 40) ──
    // 반드시 방계 친척(Step 7b~7e) 및 후손·자녀 배우자(Step 8~8b) 수집 이후에 실행한다.
    // 그렇지 않으면 백숙부·사촌이 양자의 생부로 먼저 조회될 때 supportOnlyNodeIds로 낙인찍혀
    // Step 9 배우자 페치 및 Step 12 부부 간선 생성에서 누락된다.
    const siblingOtherParentIds: string[] = [...adoptedChildBioParentIds]
    for (const sid of sibIds) {
      const sib = nodeMap.get(sid)
      if (!sib) continue
      if (sib.fatherId && !egoParentIds.includes(sib.fatherId)) siblingOtherParentIds.push(sib.fatherId)
      if (sib.motherId && !egoParentIds.includes(sib.motherId)) siblingOtherParentIds.push(sib.motherId)
      if (sib.adoptiveFatherId && !egoParentIds.includes(sib.adoptiveFatherId))
        siblingOtherParentIds.push(sib.adoptiveFatherId)
      if (sib.adoptiveMotherId && !egoParentIds.includes(sib.adoptiveMotherId))
        siblingOtherParentIds.push(sib.adoptiveMotherId)
    }
    // 정규 혈족·방계·후손 수집 이후에도 아직 nodeMap에 없던 순수 보조 노드만 기억 —
    // Step 9 배우자 수집(cap 200)에서 제외해 이름 해소 보조용 노드의 배우자가 예산을 선점하지 않게 한다.
    const supportOnlyCandidateIds = siblingOtherParentIds.filter(id => !nodeMap.has(id))
    await fetchBatch(siblingOtherParentIds, { cap: 40, scope: 'sibling-other-parents' })
    const supportOnlyNodeIds = new Set(supportOnlyCandidateIds.filter(id => nodeMap.has(id)))

    // ── Step 9: 수집된 모든 인물의 배우자 (cap 200) ───────────────────
    // 4대 조상·방계·후손이 모두 nodeMap에 들어와 있어 부풀 위험이 큰 단계.
    // cap을 두지 않으면 합스부르크급 가계에서 한번에 수천 행을 페치하게 된다.
    const allSpouseIds: string[] = []
    for (const [nid, p] of nodeMap) {
      // 이름 해소 보조 전용 노드 — 배우자는 임베드가 렌더하지 않는 데이터라 cap 예산에서 제외
      if (supportOnlyNodeIds.has(nid)) continue
      for (const sid of getSpouseIds(p)) allSpouseIds.push(sid)
    }
    for (const sid of allSpouseIds) supportOnlyNodeIds.delete(sid)
    await fetchBatch(allSpouseIds, { cap: 200, scope: 'all-spouses' })

    // ── Step 10~11: ego 배우자의 부모·양부모 및 그 배우자 (처가/시가 — 전체 가계도 전용) ──
    if (!isEmbedProfile) {
      const spouseParentIds: string[] = []
      for (const sid of allEgoSpouseIds) {
        const s = nodeMap.get(sid)
        if (s?.fatherId) spouseParentIds.push(s.fatherId)
        if (s?.motherId) spouseParentIds.push(s.motherId)
        if (s?.adoptiveFatherId) spouseParentIds.push(s.adoptiveFatherId)
        if (s?.adoptiveMotherId) spouseParentIds.push(s.adoptiveMotherId)
      }
      for (const pid of spouseParentIds) supportOnlyNodeIds.delete(pid)
      await fetchBatch(spouseParentIds, { cap: 80, scope: 'spouse-parents' })

      const spouseParentSpouseIds: string[] = []
      for (const pid of spouseParentIds) {
        const p = nodeMap.get(pid)
        for (const sid of getSpouseIds(p ?? {})) spouseParentSpouseIds.push(sid)
      }
      for (const sid of spouseParentSpouseIds) supportOnlyNodeIds.delete(sid)
      await fetchBatch(spouseParentSpouseIds, { cap: 80, scope: 'spouse-parent-spouses' })
    }

    // ── Step 12: 전 세대 공동 부모(fatherId + motherId) 추론 부부 간선 보강 ─
    // 조상·방계·자녀·후손 중 어떤 노드에 fatherId와 motherId가 모두 기록되어 있고
    // 양쪽 부모가 그래프(nodeMap)에 존재할 때, PersonSpouse 레코드가 없더라도
    // 부부(derived=true) 간선으로 연결한다. (명시적 PersonSpouse가 있으면 addSpouseEdge가 derived=false 유지)
    for (const [nid, p] of nodeMap) {
      const fId = p.fatherId as string | null | undefined
      const mId = p.motherId as string | null | undefined
      if (
        fId &&
        mId &&
        fId !== mId &&
        fId !== nid &&
        mId !== nid &&
        nodeMap.has(fId) &&
        nodeMap.has(mId) &&
        !supportOnlyNodeIds.has(fId) &&
        !supportOnlyNodeIds.has(mId)
      ) {
        addSpouseEdge(fId, mId, undefined, true)
      }
      const afId = p.adoptiveFatherId as string | null | undefined
      const amId = p.adoptiveMotherId as string | null | undefined
      if (
        afId &&
        amId &&
        afId !== amId &&
        afId !== nid &&
        amId !== nid &&
        nodeMap.has(afId) &&
        nodeMap.has(amId) &&
        !supportOnlyNodeIds.has(afId) &&
        !supportOnlyNodeIds.has(amId)
      ) {
        addSpouseEdge(afId, amId, undefined, true)
      }
    }

    // ── 결과 구성 ─────────────────────────────────────────────────────
    const nodes = [...nodeMap.values()].map(p => {
      const firstReign = (p.GovernmentTenures ?? [])[0]
      const reign = firstReign as
        | {
            ordinal?: number | null
            startYear?: number | null
            startEra?: string | null
            endYear?: number | null
            endEra?: string | null
            startDate?: Date | string | null
            endDate?: Date | string | null
            country?: {
              id: string; name: string
              flagEmoji?: string | null; isoCode?: string | null; thumbnailUrl?: string | null
            } | null
            historicalCountry?: {
              id: string; name: string; thumbnailUrl?: string | null
              modernConnections?: Array<{
                modernCountry?: {
                  id: string; name: string
                  flagEmoji?: string | null; isoCode?: string | null; thumbnailUrl?: string | null
                } | null
              }>
            } | null
          }
        | undefined
      // 역사 국가 → 연결된 현대 국가 깃발 (emoji 우선 노출)
      const reignHcModernCountry = reign?.historicalCountry?.modernConnections?.[0]?.modernCountry ?? null
      // 카드 국기 source 우선순위:
      //   1. reign.country (modern, 즉위국이 현대국이면)
      //   2. reign.historicalCountry의 연결 modern country (역사국 emoji 폴백)
      //   3. reign.historicalCountry 자체 (thumbnail만)
      //   4. Person.country (legacy 주 국적)
      const reignCountrySrc =
        reign?.country
          ?? reignHcModernCountry
          ?? reign?.historicalCountry
          ?? null
      // 역사(과거) 국가가 주 국적인 비군주 인물 — 연결 현대국가 깃발로 폴백(노드 국기 누락 방지).
      const personHc = (p as any).historicalCountry as {
        id: string; name: string; thumbnailUrl?: string | null
        modernConnections?: Array<{ modernCountry: { id: string; name: string; flagEmoji?: string | null; isoCode?: string | null; thumbnailUrl?: string | null; defaultNameDisplayOrder?: string | null } }>
      } | null | undefined
      const personHcModern = personHc?.modernConnections?.[0]?.modernCountry ?? null
      const personCountrySrc = ((p.country as any) ??
        (personHc
          ? {
              id: personHc.id,
              name: personHc.name,
              flagEmoji: personHcModern?.flagEmoji ?? null,
              isoCode: personHcModern?.isoCode ?? null,
              thumbnailUrl: personHc.thumbnailUrl ?? personHcModern?.thumbnailUrl ?? null,
              defaultNameDisplayOrder: personHcModern?.defaultNameDisplayOrder ?? null,
            }
          : null)) as {
        id: string; name: string
        flagEmoji?: string | null; isoCode?: string | null; thumbnailUrl?: string | null
        defaultNameDisplayOrder?: string | null
      } | null
      const flagSrc = reignCountrySrc ?? personCountrySrc
      return {
        id:              p.id              as string,
        // 현재 계정이 이 노드 상세를 열 수 있는지 (findByIdWithRelations 스코프와 동일 술어).
        // 비인증(accountId 없음)이면 상세도 무스코프라 전 노드 열람 가능.
        isOwned:         accountId == null ? true : (p.accountId as string | null) === accountId,
        name:            p.name            as string,
        surname:         (p.surname        ?? null) as string | null,
        middleName:      (p.middleName     ?? null) as string | null,
        nameDisplayOrder:(p.nameDisplayOrder ?? null) as string | null,
        gender:          (p.gender         ?? null) as string | null,
        regnalName:      representativeRegnalName(p.GovernmentTenures),
        profileImageUrl: (p.profileImageUrl ?? null) as string | null,
        // birthYear는 크기값(양수). BC/AD 판정은 era로 — 프론트가 'BC n' 표시·연대순 정렬에 사용.
        birthEra:   p.birthEra ?? null,
        deathEra:   p.deathEra ?? null,
        birthYear:  yearOfDate(p.birthDate),
        deathYear:  yearOfDate(p.deathDate),
        isBirthDateApproximate: Boolean(p.isBirthDateApproximate),
        isDeathDateApproximate: Boolean(p.isDeathDateApproximate),
        deathType:  (p.deathType ?? null) as string | null,
        birthOrder: (p.birthOrder ?? null) as number | null,
        genderBirthOrder: (p.genderBirthOrder ?? null) as number | null,
        isAlive:    Boolean(p.isAlive),
        floruitStartYear: (p.floruitStartYear ?? null) as number | null,
        floruitEndYear:   (p.floruitEndYear ?? null) as number | null,
        floruitEra:       (p.floruitEra ?? null) as any,
        dynasty: p.dynasty ? { id: p.dynasty.id as string, name: p.dynasty.name as string } : null,
        // 사생아·서출 + 어머니별 분기용 결혼 FK
        illegitimate: Boolean(p.illegitimate),
        parentMarriageId: (p.parentMarriageId ?? null) as string | null,
        // 부모 FK 스칼라 — 형제 친/이복/이부 판별용. 엣지는 양끝이 nodeMap에 있을 때만
        // 방출되므로 '미상(NULL)'과 '그래프 밖(미페치)'은 이 값으로만 구분 가능.
        // 자기부모(fatherId===id) 손상 행은 엣지 억제(src===tgt continue)와 동일 정책으로
        // 스칼라에서도 null 새니타이즈 — 클라이언트가 유령 조상 카드를 그리지 않게.
        fatherId: (p.fatherId && p.fatherId !== p.id ? p.fatherId : null) as string | null,
        motherId: (p.motherId && p.motherId !== p.id ? p.motherId : null) as string | null,
        adoptiveFatherId:
          (p.adoptiveFatherId && p.adoptiveFatherId !== p.id ? p.adoptiveFatherId : null) as string | null,
        adoptiveMotherId:
          (p.adoptiveMotherId && p.adoptiveMotherId !== p.id ? p.adoptiveMotherId : null) as string | null,
        // 새 메타 필드 (UI 카드 hover/확장에 사용)
        originalName:         (p.originalName ?? null) as string | null,
        birthPlace: (
          p.birthPlaceHistoricalLabel ??
          p.birthPlace?.name ??
          p.birthCity?.name ??
          p.birthPlaceText ??
          null
        ) as string | null,
        deathPlace: (
          p.deathPlaceHistoricalLabel ??
          p.deathPlace?.name ??
          p.deathCity?.name ??
          p.deathPlaceText ??
          null
        ) as string | null,
        // 가장 이른 재임 — 군주 카드용 (id/name은 즉위국 자체, flag는 modern 폴백)
        sovereignCountry: reign
          ? (() => {
              const rawStart = reign.startYear ?? yearOfDate(reign.startDate)
              const rawEnd = reign.endYear ?? yearOfDate(reign.endDate)
              const signedStart =
                rawStart != null ? (reign.startEra === 'BC' ? -Math.abs(rawStart) : rawStart) : null
              const signedEnd =
                rawEnd != null ? (reign.endEra === 'BC' ? -Math.abs(rawEnd) : rawEnd) : null
              return {
                id: (reign.country?.id ?? reign.historicalCountry?.id ?? null) as string | null,
                name: (reign.country?.name ?? reign.historicalCountry?.name ?? null) as string | null,
                ordinal: reign.ordinal ?? null,
                reignStartYear: signedStart,
                reignEndYear: signedEnd,
                // emoji/iso는 modern country 우선
                flagEmoji:
                  (reign.country?.flagEmoji ?? reignHcModernCountry?.flagEmoji ?? null) as string | null,
                isoCode:
                  (reign.country?.isoCode ?? reignHcModernCountry?.isoCode ?? null) as string | null,
                thumbnailUrl:
                  (reign.country?.thumbnailUrl
                    ?? reignHcModernCountry?.thumbnailUrl
                    ?? reign.historicalCountry?.thumbnailUrl
                    ?? null) as string | null,
              }
            })()
          : null,
        // 일반 인물 카드 국기 (legacy 주 국적)
        country: personCountrySrc
          ? {
              id: personCountrySrc.id,
              name: personCountrySrc.name,
              flagEmoji: personCountrySrc.flagEmoji ?? null,
              isoCode: personCountrySrc.isoCode ?? null,
              thumbnailUrl: personCountrySrc.thumbnailUrl ?? null,
              defaultNameDisplayOrder: personCountrySrc.defaultNameDisplayOrder ?? null,
            }
          : null,
        // 카드용 국기 통합 필드 — 우선순위 적용 결과 (UI 편의)
        flag: flagSrc
          ? {
              countryId: flagSrc.id,
              countryName: flagSrc.name,
              flagEmoji: ('flagEmoji' in flagSrc ? flagSrc.flagEmoji : null) ?? null,
              isoCode: ('isoCode' in flagSrc ? flagSrc.isoCode : null) ?? null,
              thumbnailUrl: ('thumbnailUrl' in flagSrc ? flagSrc.thumbnailUrl : null) ?? null,
            }
          : null,
      }
    })

    const edges: Array<{
      source: string
      target: string
      type: 'parent-child' | 'spouse'
      lineage?: 'biological' | 'adoptive'
      /** 부호 연도 — BC는 음수 */
      marriageStartYear?: number | null
      marriageEndYear?: number | null
      marriageEndReason?: string | null
      /** 혼인 서열/형태 (MarriageRank 토큰) */
      marriageRank?: string | null
      rankHolderId?: string | null
      note?: string | null
      /** PersonSpouse 레코드가 없고 자녀의 다른 친부모로 추정된 배우자 */
      inferred?: boolean
    }> = []
    for (const key of parentChildSet) {
      const [src, tgt] = key.split('__')
      // 자기부모(fatherId===self 등) 손상 데이터가 자기 자신을 부모 카드로 렌더하지 않도록 방어.
      // 쓰기 경로(PersonService)에서 막지만 기존 손상 행에 대한 read-side 안전망.
      if (src === tgt) continue
      if (nodeMap.has(src) && nodeMap.has(tgt))
        edges.push({ source: src, target: tgt, type: 'parent-child', lineage: 'biological' })
    }
    for (const key of adoptiveParentChildSet) {
      if (parentChildSet.has(key)) continue
      const [src, tgt] = key.split('__')
      if (src === tgt) continue
      if (nodeMap.has(src) && nodeMap.has(tgt))
        edges.push({ source: src, target: tgt, type: 'parent-child', lineage: 'adoptive' })
    }
    for (const [key, meta] of spouseEdgeMeta) {
      const [a, b] = key.split('__')
      if (nodeMap.has(a) && nodeMap.has(b)) {
        edges.push({
          source: a,
          target: b,
          type: 'spouse',
          marriageStartYear: meta.marriageStartYear,
          marriageEndYear: meta.marriageEndYear,
          marriageEndReason: meta.marriageEndReason,
          marriageRank: meta.marriageRank,
          rankHolderId: meta.rankHolderId,
          note: meta.note,
          // 결혼일·메모가 비어 있어도 실제 PersonSpouse면 확정(실선). 추론 엣지만 '추정'(점선).
          inferred: meta.derived,
        })
      }
    }

    return {
      egoId: personId,
      nodes,
      edges,
      truncations: truncations.length > 0 ? truncations : undefined,
    }
  }
}
