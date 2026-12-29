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
  UseGuards,
  Request,
} from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthGuard } from '@nestjs/passport'
import { PersonService } from '../application/person.service'
import type { PersonSearchItemDto } from './dto/person-search-item.response'
import { 
  CreatePersonDto,
  UpdatePersonDto,
  PersonResponseDto,
  FamilyTreeResponseDto,
  PersonInfographicItemDto,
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
  AllCareersResponseDto,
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
  CreatePersonHumanRelationshipDto,
  CreatePersonHumanRelationshipPhaseDto,
  UpdatePersonHumanRelationshipDto,
  UpdatePersonHumanRelationshipPhaseDto,
  UpsertPersonStatsDto,
  UpsertPersonTraitsDto,
  UpsertPersonEvaluationDto,
  LinkPersonFamilyDto,
  UpdatePersonSpouseRelationDto,
  UpdatePersonChildMetaDto,
  FamilyLinkKind,
} from './dto'

export interface PersonCountByModernCountry {
  countryId: string
  count: number
}

/**
 * 생몰일 구조화 값(크기값 연도 + 월/일) → UTC 자정 Date.
 * 네이티브 Date 문자열 파싱은 BC 부호가 조용히 무시되고(`new Date('-500-01-01')` → AD 500),
 * 1000년 미만 연도는 로컬 TZ로 해석돼 일·연 경계가 밀리므로 사용 금지.
 * era(BC/AD)는 별도로 birthEra/deathEra 컬럼에 기록한다 — MySQL DATETIME에 음수 연도는 저장하지 않는다.
 */
function buildUtcDateFromParts(year: number, month?: number, day?: number): Date {
  const d = new Date(Date.UTC(2000, (month || 1) - 1, day || 1))
  d.setUTCFullYear(year)
  return d
}

/**
 * 생몰일 정밀도('year'|'month'|'day') 파생. 구조화 입력(dto.birth/death)에서 월/일 존재로 판정 —
 * 월 미입력→'year', 일 미입력→'month', 둘 다→'day'. buildUtcDateFromParts가 01-01로 채운 값을
 * 응답 매퍼가 precision<day면 되돌리는(월/일 null화) 근거다. 날짜 자체가 없으면 undefined.
 * 레거시 ISO 문자열 경로는 완전일자로 간주('day').
 */
function derivePrecision(
  info: { month?: number; day?: number } | null | undefined,
  builtDate: Date | null | undefined,
): string | undefined {
  if (info) return info.month == null ? 'year' : info.day == null ? 'month' : 'day'
  return builtDate ? 'day' : undefined
}

/**
 * 'YYYY-MM-DD'(BC는 '-' 접두) 생몰일 문자열 → era + 크기값 UTC Date.
 * 문자열 직접 파싱(네이티브 Date 파싱 금지). 파싱 불가하면 undefined(필드 무시).
 */
function parsePersonDateString(iso: string): { era: 'BC' | 'AD'; date: Date } | undefined {
  const neg = iso.startsWith('-')
  const m = (neg ? iso.slice(1) : iso).match(/^(\d{1,6})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/)
  if (!m) return undefined
  const year = parseInt(m[1], 10)
  if (!year) return undefined
  return {
    era: neg ? 'BC' : 'AD',
    date: buildUtcDateFromParts(
      year,
      m[2] ? parseInt(m[2], 10) : undefined,
      m[3] ? parseInt(m[3], 10) : undefined,
    ),
  }
}

/**
 * 배우자 혼인일 입력 → 구조화(era + 크기값 연/월/일 + precision) + 저장가능 DateTime.
 * 구조화 값(marriageStart/End)이 있으면 우선, 없으면 레거시 ISO 문자열을 직접 파싱
 * (네이티브 new Date() 금지 — BC '-0044-…'가 AD 2044로 둔갑). 값이 없으면 전부 null(행 단위 절대값).
 * DateTime은 AD 1000~9999만 채운다 — MySQL DATETIME 공식 범위 밖은 드라이버 직렬화에서
 * 2자리 연도 규칙(44→2044)·pre-standard TZ 드리프트로 조용히 손상됨을 실측 확인(구조화 필드가 진실).
 */
function mapSpouseDateInput(
  structured: { era: 'BC' | 'AD'; year: number; month?: number; day?: number } | null | undefined,
  legacyIso: string | null | undefined,
): {
  date: Date | null
  era: 'BC' | 'AD' | null
  precision: string | null
  year: number | null
  month: number | null
  day: number | null
} {
  const fromParts = (era: 'BC' | 'AD', year: number, month?: number, rawDay?: number) => {
    // 월 없는 일은 버림(정밀도 사다리) — precision='year'인데 day 컬럼이 찬 모순 행 방지
    const day = month == null ? undefined : rawDay
    return {
      date:
        era === 'AD' && year >= 1000 && year <= 9999
          ? buildUtcDateFromParts(year, month, day)
          : null,
      era,
      precision: month == null ? 'year' : day == null ? 'month' : 'day',
      year,
      month: month ?? null,
      day: day ?? null,
    }
  }
  if (structured) {
    return fromParts(structured.era, structured.year, structured.month, structured.day)
  }
  if (legacyIso) {
    const neg = legacyIso.startsWith('-')
    const match = (neg ? legacyIso.slice(1) : legacyIso).match(
      /^(\d{1,6})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/,
    )
    const year = match ? parseInt(match[1], 10) : 0
    if (match && year) {
      return fromParts(
        neg ? 'BC' : 'AD',
        year,
        match[2] ? parseInt(match[2], 10) : undefined,
        match[3] ? parseInt(match[3], 10) : undefined,
      )
    }
  }
  return { date: null, era: null, precision: null, year: null, month: null, day: null }
}

/** 혼인 서열 정렬 순서 — enum 정의 순서(정실 우선) */
const MARRIAGE_RANK_ORDER: Record<string, number> = {
  PRIMARY: 0,
  SECONDARY: 1,
  CONCUBINE: 2,
  MORGANATIC: 3,
  COMMON_LAW: 4,
  OTHER: 5,
}

/**
 * 인물 관리 컨트롤러 (개인 정보 플랫폼: 로그인한 계정 소유 데이터만)
 */
@ApiTags('persons')
@Controller('persons')
@UseGuards(AuthGuard('jwt'))
export class PersonController {
  constructor(private readonly personService: PersonService) {}

  /**
   * 인물 목록 조회 (본인 등록분만)
   */
  @Get()
  async getAll(@Request() req: any): Promise<PersonResponseDto[]> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findAll(accountId)
  }

  /**
   * 이름 검색(경량) — 인물 피커용(기업 등록 모달의 창립자 등). 본인 등록분 범위는 목록과 같다.
   * 주의: `:id` 라우트보다 위에 위치해야 함.
   */
  @Get('search')
  async search(
    @Request() req: any,
    @Query('q') query?: string,
    @Query('limit') limit?: string,
  ): Promise<PersonSearchItemDto[]> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.searchByName(query ?? '', accountId, Number(limit) || 20)
  }

  /**
   * 인물 인포그래픽 목록(경량) 조회 — 대시보드 인포그래픽 전용.
   * adapt()가 쓰는 최소 필드만 내려 전체 목록 payload를 축소한다 (본인 등록분만).
   * 주의: `:id` 라우트보다 위에 위치해야 함.
   */
  @Get('infographic')
  async getAllForInfographic(
    @Request() req: any,
  ): Promise<PersonInfographicItemDto[]> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findAllForInfographic(accountId)
  }

  /**
   * 인물 목록 조회 (정부 직책 포함, 본인 등록분만)
   */
  @Get('with-government-positions')
  async getAllWithGovernmentPositions(@Request() req: any): Promise<any[]> {
    const accountId = req.user?.id ?? req.user?.sub
    const persons = await this.personService.findAllWithGovernmentPositions(accountId)

    // BigInt와 Date를 문자열로 변환하는 헬퍼 함수
    const serializeBigInt = (obj: any): any => {
      if (obj === null || obj === undefined) return obj
      if (typeof obj === 'bigint') return obj.toString()
      if (obj instanceof Date) return obj.toISOString()
      if (Array.isArray(obj)) return obj.map(serializeBigInt)
      if (typeof obj === 'object') {
        const result: any = {}
        for (const key in obj) {
          result[key] = serializeBigInt(obj[key])
        }
        return result
      }
      return obj
    }

    return persons.map((person: any) => ({
      id: person.id,
      name: person.name,
      surname: person.surname,
      profileImageUrl: person.profileImageUrl,
      birthEra: person.birthEra,
      birthDate: person.birthDate ? person.birthDate.toISOString() : null,
      deathEra: person.deathEra,
      deathDate: person.deathDate ? person.deathDate.toISOString() : null,
      governmentPositions: serializeBigInt(person.GovernmentTenures || []),
      governmentCareers: [],
    }))
  }

  /**
   * 대시보드용: 현대 국가별 실제 등록 인물 수 (주 국적·재임·소속 합집합, 국가 상세 인물 목록과 동일)
   */
  @Get('dashboard/person-counts-by-modern-country')
  async getPersonCountsByModernCountry(): Promise<PersonCountByModernCountry[]> {
    return this.personService.findModernCountryPersonCounts()
  }

  /**
   * 사용자의 모든 인물 평가(stats + traits) 일괄 조회.
   * 인물 리스트의 평가 indicator·정렬·필터에 사용 — 한 번 호출로 N+1 방지.
   * 주의: 이 라우트는 `:id` 보다 위에 위치해야 함 (NestJS 라우트 매칭 순서).
   */
  @Get('my-evaluations')
  async getAllMyEvaluations(@Request() req: any): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findAllMyEvaluations(accountId)
  }

  /**
   * 방문(놀러가기): 타 계정이 등록한 인물 목록(카드, 읽기전용).
   * 보수 노출 — 카드 레벨만(상세 미개방). 편집·평가 액션은 프론트에서 viewerIsOwner로 숨김.
   * 개별 인물 숨김(Person.isPublic)은 Phase B. 더 엄격히 "대표인물만"을 원하면 여기서 필터.
   * 주의: `:id` 라우트보다 위에 위치해야 함 (NestJS 라우트 매칭 순서).
   */
  @Get('by-account/:accountId')
  async getByAccount(@Param('accountId') accountId: string): Promise<PersonResponseDto[]> {
    return this.personService.findAll(accountId)
  }

  /**
   * ID로 인물 조회 (본인 등록분만)
   */
  @Get(':id')
  async getById(@Param('id') id: string, @Request() req: any): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findById(id, accountId)
  }

  /**
   * 인물의 재임 기록만 조회 (본인 등록 인물만)
   */
  @Get(':id/tenures')
  async getTenuresByPersonId(@Param('id') id: string, @Request() req: any): Promise<any[]> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.findById(id, accountId) // 소유자만 접근
    return this.personService.findTenuresByPersonId(id)
  }

  /**
   * 인물 간 인간관계 목록 (멘토·친밀도 등)
   */
  @Get(':id/human-relationships')
  async getHumanRelationships(@Param('id') id: string, @Request() req: any): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findHumanRelationships(id, accountId)
  }

  /**
   * 인간관계 추가 (MENTOR: body.subjectIsMentor=false면 경로 인물이 제자)
   */
  @Post(':id/human-relationships')
  async createHumanRelationship(
    @Param('id') id: string,
    @Body() dto: CreatePersonHumanRelationshipDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.createHumanRelationship(id, dto, accountId)
  }

  @Put(':personId/human-relationships/:relationshipId')
  async updateHumanRelationship(
    @Param('personId') personId: string,
    @Param('relationshipId') relationshipId: string,
    @Body() dto: UpdatePersonHumanRelationshipDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.updateHumanRelationship(personId, relationshipId, dto, accountId)
  }

  @Delete(':personId/human-relationships/:relationshipId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteHumanRelationship(
    @Param('personId') personId: string,
    @Param('relationshipId') relationshipId: string,
    @Request() req: any,
  ): Promise<void> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.deleteHumanRelationship(personId, relationshipId, accountId)
  }

  // ── 관계 시기 스냅샷(phase) CRUD ────────────────────────────────────
  /** 시기별 스냅샷 추가 — 한 관계에 N개의 phase로 변화 기록 */
  @Post(':personId/human-relationships/:relationshipId/phases')
  async createRelationshipPhase(
    @Param('personId') personId: string,
    @Param('relationshipId') relationshipId: string,
    @Body() dto: CreatePersonHumanRelationshipPhaseDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.createRelationshipPhase(
      personId,
      relationshipId,
      dto,
      accountId,
    )
  }

  @Put(':personId/human-relationships/:relationshipId/phases/:phaseId')
  async updateRelationshipPhase(
    @Param('personId') personId: string,
    @Param('relationshipId') relationshipId: string,
    @Param('phaseId') phaseId: string,
    @Body() dto: UpdatePersonHumanRelationshipPhaseDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.updateRelationshipPhase(
      personId,
      relationshipId,
      phaseId,
      dto,
      accountId,
    )
  }

  @Delete(':personId/human-relationships/:relationshipId/phases/:phaseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRelationshipPhase(
    @Param('personId') personId: string,
    @Param('relationshipId') relationshipId: string,
    @Param('phaseId') phaseId: string,
    @Request() req: any,
  ): Promise<void> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.deleteRelationshipPhase(
      personId,
      relationshipId,
      phaseId,
      accountId,
    )
  }

  /**
   * 멘토 계보 — 인물 중심으로 위쪽 스승 체인과 아래쪽 제자 체인을 깊이 우선 수집
   */
  @Get(':id/mentor-lineage')
  async getMentorLineage(
    @Param('id') id: string,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findMentorLineage(id, accountId)
  }

  // ── 인물 능력치 (사용자별 평가) ───────────────────────────────────
  /** 본인의 능력치 평가 조회 (없으면 null) */
  @Get(':id/my-stats')
  async getMyStats(@Param('id') id: string, @Request() req: any): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findMyStats(id, accountId)
  }

  /** 본인의 능력치 평가 upsert */
  @Put(':id/my-stats')
  async upsertMyStats(
    @Param('id') id: string,
    @Body() dto: UpsertPersonStatsDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.upsertMyStats(id, accountId, dto)
  }

  /** 본인의 능력치 평가 삭제 */
  @Delete(':id/my-stats')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMyStats(
    @Param('id') id: string,
    @Request() req: any,
  ): Promise<void> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.deleteMyStats(id, accountId)
  }

  // ── 인물 성격 태그 (사용자별 다중) ──────────────────────────────
  /** 본인이 부착한 성격 태그 목록 */
  @Get(':id/my-traits')
  async getMyTraits(@Param('id') id: string, @Request() req: any): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findMyTraits(id, accountId)
  }

  /** 본인의 성격 태그 전체 교체 */
  @Put(':id/my-traits')
  async upsertMyTraits(
    @Param('id') id: string,
    @Body() dto: UpsertPersonTraitsDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.upsertMyTraits(id, accountId, dto)
  }

  // ── 능력치 + 성격 태그 합본 (단일 트랜잭션) ──────────────────
  /**
   * 능력치 + 성격 태그를 한 트랜잭션으로 upsert.
   * stats/traits 중 한쪽만 보내면 그쪽만 업데이트.
   */
  @Put(':id/my-evaluation')
  async upsertMyEvaluation(
    @Param('id') id: string,
    @Body() dto: UpsertPersonEvaluationDto,
    @Request() req: any,
  ): Promise<any> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.upsertMyEvaluation(id, accountId, dto)
  }

  /** 능력치 + 성격 태그 일괄 삭제 */
  @Delete(':id/my-evaluation')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMyEvaluation(
    @Param('id') id: string,
    @Request() req: any,
  ): Promise<void> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.deleteMyEvaluation(id, accountId)
  }

  /**
   * 전체 가계도 그래프 (BFS, ego 기준 4세대 위·3세대 아래).
   *
   * @param includeCollaterals 'false' 또는 '0'이면 방계 친척(삼촌·이모·고모, 조카,
   *   종조부, 고종조부 등)을 BFS에서 제외해 응답 크기와 쿼리 비용을 줄인다.
   *   기본 true — 인포그래픽의 "형제 N" 칩이 모든 조상 카드에 표시되려면 필요하다.
   */
  @Get(':id/family-tree')
  async getFamilyTree(
    @Param('id') id: string,
    @Request() req: any,
    @Query('includeCollaterals') includeCollaterals?: string,
    @Query('profile') profile?: string,
  ): Promise<FamilyTreeResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub ?? undefined
    const flag = includeCollaterals === 'false' || includeCollaterals === '0' ? false : true
    const resolvedProfile = profile === 'embed' ? 'embed' : 'full'
    return this.personService.getFamilyTree(id, accountId, {
      includeCollaterals: flag,
      profile: resolvedProfile,
    })
  }

  /**
   * ID로 인물 상세 조회 (본인 등록분만)
   */
  @Get(':id/detail')
  async getDetailById(@Param('id') id: string, @Request() req: any): Promise<{
    id: string
    name: string
    surname: string | null
    middleName: string | null
    nameDisplayOrder: string | null
    originalName: string | null
    surnameMeaning: string | null
    nameMeaning: string | null
    middleNameMeaning: string | null
    nicknames: Array<{ id: string; nickname: string; type: string | null; priority: number | null; reason: string | null }>
    birthEra: any
    birthYear: number | null
    birthMonth: number | null
    birthDay: number | null
    birthDatePrecision: string | null
    deathEra: any
    deathYear: number | null
    deathMonth: number | null
    deathDay: number | null
    deathDatePrecision: string | null
    gender: string | null
    biography: string | null
    biographySections: Array<{
      id: string
      title: string
      content: string
      order: number
      sectionType: string | null
    }>
    profileImageUrl: string | null
    regnalName: string | null
    sovereignReigns: any[]
    dynastyId: string | null
    countryId: string | null
    historicalCountryId: string | null
    fatherId: string | null
    motherId: string | null
    adoptiveFatherId: string | null
    adoptiveMotherId: string | null
    illegitimate: boolean
    birthOrder: number | null
    genderBirthOrder: number | null
    country: any
    dynasty: any
    religion: any
    denomination: any
    birthCityId: string | null
    deathCityId: string | null
    birthAdminDivisionId: string | null
    deathAdminDivisionId: string | null
    birthPlaceText: string | null
    deathPlaceText: string | null
    birthPlaceId: string | null
    deathPlaceId: string | null
    burialPlaceId: string | null
    birthPlaceHistoricalLabel: string | null
    deathPlaceHistoricalLabel: string | null
    burialPlaceHistoricalLabel: string | null
    burialNote: string | null
    birthCity: { id: string; name: string; latitude?: number | null; longitude?: number | null } | null
    deathCity: { id: string; name: string; latitude?: number | null; longitude?: number | null } | null
    birthAdminDivision: { id: string; name: string; centerLat?: number | null; centerLng?: number | null } | null
    deathAdminDivision: { id: string; name: string; centerLat?: number | null; centerLng?: number | null } | null
    birthPlace: any | null
    deathPlace: any | null
    burialPlace: any | null
    places: any[]
    father: any
    mother: any
    adoptiveFather: any
    adoptiveMother: any
    children: any[]
    siblings: any[]
    foundedCompanies: any[]
    books: any[]
    organizationRoles: any[]
    partyLeaderships: any[]
    partyMemberships: any[]
    electionCandidacies: any[]
    militaryCommands: any[]
    battleCommands?: any[]
    events: any[]
    governmentPositions: any[]
    spouseRelations: any[]
    spouse: any
    humanRelationships: any[]
    isBirthDateUnknown: boolean
    isBirthDateApproximate: boolean
    birthNote: string | null
    isDeathDateUnknown: boolean
    isDeathDateApproximate: boolean
    deathType: string | null
    deathCause: string | null
    deathNote: string | null
    isAlive: boolean
    floruitStartYear: number | null
    floruitEndYear: number | null
    floruitEra: any
    influence: number | null
    educations: any[]
    awards: any[]
    careers: any[]
    foundedDynasties: any[]
    countryAffiliations: any[]
    createdAt: string
    updatedAt: string
  }> {
    const accountId = req.user?.id ?? req.user?.sub
    // 소유권은 findByIdWithRelations(id, accountId)가 검증 — 관계 조회는 소유권 재검(중복 findById)
    // 없는 내부 메서드로 분리해 병렬 실행. 미소유면 findByIdWithRelations가 던져 Promise.all이 전파.
    const [person, humanRelationships]: [any, any] = await Promise.all([
      this.personService.findByIdWithRelations(id, accountId),
      this.personService.findHumanRelationshipsForDetail(id),
    ])

    // 출생 서열(birthOrder) 1차(양쪽 보유 시) → 동성 서열(genderBirthOrder) → 부호 출생연도(BC 음수) → 활동연대(floruit) 정렬 유틸
    const extractDateParts = (
      d: any,
    ): { year: number; month: number; day: number } | null => {
      if (!d) return null
      if (d instanceof Date) {
        if (Number.isNaN(d.getTime())) return null
        return {
          year: Math.abs(d.getUTCFullYear()),
          month: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
        }
      }
      if (typeof d === 'string') {
        const m = d.trim().match(/^-?(\d{1,6})-(\d{1,2})-(\d{1,2})/)
        if (m) {
          return {
            year: parseInt(m[1], 10),
            month: parseInt(m[2], 10),
            day: parseInt(m[3], 10),
          }
        }
      }
      const dt = new Date(d)
      if (Number.isNaN(dt.getTime())) return null
      return {
        year: Math.abs(dt.getUTCFullYear()),
        month: dt.getUTCMonth() + 1,
        day: dt.getUTCDate(),
      }
    }
    const signedBirthYearOf = (p: any): number | null => {
      const y = p?.birthYear ?? extractDateParts(p?.birthDate)?.year ?? null
      if (y == null || Number.isNaN(y)) return null
      const isBc =
        p?.birthEra === 'BC' ||
        (typeof p?.birthDate === 'string' && p.birthDate.trim().startsWith('-'))
      return isBc ? -Math.abs(y) : y
    }
    const signedFloruitStartOf = (p: any): number | null => {
      if (p?.floruitStartYear == null) return null
      return p.floruitEra === 'BC' ? -Math.abs(p.floruitStartYear) : p.floruitStartYear
    }
    const compareFamilySiblings = (a: any, b: any): number => {
      if (a?.birthOrder != null && b?.birthOrder != null && a.birthOrder !== b.birthOrder) {
        return a.birthOrder - b.birthOrder
      }
      const ga = (a?.gender ?? '').toUpperCase()
      const gb = (b?.gender ?? '').toUpperCase()
      if (
        ga &&
        gb &&
        ga === gb &&
        a?.genderBirthOrder != null &&
        b?.genderBirthOrder != null &&
        a.genderBirthOrder !== b.genderBirthOrder
      ) {
        return a.genderBirthOrder - b.genderBirthOrder
      }
      const ay = signedBirthYearOf(a)
      const by = signedBirthYearOf(b)
      if (ay != null && by != null && ay !== by) return ay - by
      const ao = a?.birthOrder ?? Number.POSITIVE_INFINITY
      const bo = b?.birthOrder ?? Number.POSITIVE_INFINITY
      if (ao !== bo) return ao - bo
      const ayInf = ay ?? Number.POSITIVE_INFINITY
      const byInf = by ?? Number.POSITIVE_INFINITY
      if (ayInf !== byInf) return ayInf - byInf
      const af = signedFloruitStartOf(a) ?? Number.POSITIVE_INFINITY
      const bf = signedFloruitStartOf(b) ?? Number.POSITIVE_INFINITY
      if (af !== bf) return af - bf
      const ago = a?.genderBirthOrder ?? Number.POSITIVE_INFINITY
      const bgo = b?.genderBirthOrder ?? Number.POSITIVE_INFINITY
      if (ago !== bgo) return ago - bgo
      return String(a?.id ?? '').localeCompare(String(b?.id ?? ''))
    }
    const rankOrderOf = (rank?: string | null): number => {
      switch (rank) {
        case 'PRIMARY': return 0
        case 'SECONDARY': return 1
        case 'CONCUBINE': return 2
        case 'MORGANATIC': return 3
        case 'COMMON_LAW': return 4
        case 'OTHER': return 5
        default: return 99
      }
    }

    const extractRegnalName = (m: any): string | null =>
      m?.regnalName ?? m?.GovernmentTenures?.[0]?.regnalName ?? null
    const extractYear = (d: any): number | null => extractDateParts(d)?.year ?? null
    const extractMonth = (d: any, precision?: string | null): number | null => {
      if (!d || precision === 'year') return null
      return extractDateParts(d)?.month ?? null
    }
    const extractDay = (d: any, precision?: string | null): number | null => {
      if (!d || precision === 'year' || precision === 'month') return null
      return extractDateParts(d)?.day ?? null
    }
    const formatMemberName = (m: any): string | null => {
      if (!m) return null
      const regnal = extractRegnalName(m)
      if (regnal) return regnal
      const order = m.nameDisplayOrder ?? m.country?.defaultNameDisplayOrder ?? 'korean'
      const parts =
        order === 'western'
          ? [m.name, m.middleName, m.surname]
          : [m.surname, m.middleName, m.name]
      const joined = parts
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(order === 'western' ? ' ' : '')
      return joined || m.name || null
    }
    const enrichFamilyMember = (m: any): any => {
      if (!m) return null
      return {
        ...m,
        regnalName: extractRegnalName(m),
        birthYear: m.birthYear ?? extractYear(m.birthDate),
        birthMonth: m.birthMonth ?? extractMonth(m.birthDate, m.birthDatePrecision),
        birthDay: m.birthDay ?? extractDay(m.birthDate, m.birthDatePrecision),
        deathYear: m.deathYear ?? extractYear(m.deathDate),
        deathMonth: m.deathMonth ?? extractMonth(m.deathDate, m.deathDatePrecision),
        deathDay: m.deathDay ?? extractDay(m.deathDate, m.deathDatePrecision),
        father: m.father ? enrichFamilyMember(m.father) : m.father,
        mother: m.mother ? enrichFamilyMember(m.mother) : m.mother,
        adoptiveFather: m.adoptiveFather ? enrichFamilyMember(m.adoptiveFather) : m.adoptiveFather,
        adoptiveMother: m.adoptiveMother ? enrichFamilyMember(m.adoptiveMother) : m.adoptiveMother,
      }
    }

    // 부모와 자녀(친자녀 + 양자녀) 중복 제거
    const childrenMap = new Map()
    person.childrenFromFather?.forEach((child: any) =>
      childrenMap.set(child.id, child),
    )
    person.childrenFromMother?.forEach((child: any) =>
      childrenMap.set(child.id, child),
    )
    person.adoptedChildrenAsFather?.forEach((child: any) =>
      childrenMap.set(child.id, child),
    )
    person.adoptedChildrenAsMother?.forEach((child: any) =>
      childrenMap.set(child.id, child),
    )
    // 각 자녀에 주 배우자(spouse) 평탄화 — 가계도 렌더용.
    // canonical(min,max) 쓰기로 자녀 id가 배우자 id보다 크면 결혼 행이 역방향
    // (spouseRelationsAsSpouse)에 저장되므로 양방향을 모두 합쳐 서열·혼인연도 순으로 정렬한다.
    const children = Array.from(childrenMap.values())
      .sort(compareFamilySiblings)
      .map((child: any) => {
        const sanitizeCoupleRankHolderId = (
          rawHolderId: unknown,
          idA: unknown,
          idB: unknown,
        ): string | null => {
          if (typeof rawHolderId !== 'string' || !rawHolderId) return null
          return rawHolderId === idA || rawHolderId === idB ? rawHolderId : null
        }
        const spouseCandidates = [
          ...(child.spouseRelationsAsPerson ?? []).map((r: any) => ({
            node: r.spouse,
            marriageRank: r.marriageRank ?? null,
            marriageEndReason: r.marriageEndReason ?? null,
            rankHolderId: sanitizeCoupleRankHolderId(r.rankHolderId, child.id, r.spouse?.id),
            marriageStartYear:
              r.marriageStartYear != null
                ? r.marriageStartEra === 'BC' ? -r.marriageStartYear : r.marriageStartYear
                : r.marriageStartDate instanceof Date
                  ? r.marriageStartDate.getUTCFullYear()
                  : null,
            marriageEndYear:
              r.marriageEndYear != null
                ? r.marriageEndEra === 'BC' ? -r.marriageEndYear : r.marriageEndYear
                : r.marriageEndDate instanceof Date
                  ? r.marriageEndDate.getUTCFullYear()
                  : null,
          })),
          ...(child.spouseRelationsAsSpouse ?? []).map((r: any) => ({
            node: r.person,
            marriageRank: r.marriageRank ?? null,
            marriageEndReason: r.marriageEndReason ?? null,
            rankHolderId: sanitizeCoupleRankHolderId(r.rankHolderId, child.id, r.person?.id),
            marriageStartYear:
              r.marriageStartYear != null
                ? r.marriageStartEra === 'BC' ? -r.marriageStartYear : r.marriageStartYear
                : r.marriageStartDate instanceof Date
                  ? r.marriageStartDate.getUTCFullYear()
                  : null,
            marriageEndYear:
              r.marriageEndYear != null
                ? r.marriageEndEra === 'BC' ? -r.marriageEndYear : r.marriageEndYear
                : r.marriageEndDate instanceof Date
                  ? r.marriageEndDate.getUTCFullYear()
                  : null,
          })),
        ]
          .filter((c) => Boolean(c.node))
        // 배우자 ID 중복 제거 (양방향 중복행이 있을 때 비어있지 않은 메타데이터를 필드 단위로 병합한 뒤 정렬)
        const uniqueSpouses: typeof spouseCandidates = []
        const byChildSpouseId = new Map<string, (typeof spouseCandidates)[number]>()
        for (const cand of spouseCandidates) {
          const sid = cand.node?.id ? String(cand.node.id) : null
          if (!sid) {
            uniqueSpouses.push(cand)
            continue
          }
          const existing = byChildSpouseId.get(sid)
          if (!existing) {
            const copy = { ...cand }
            byChildSpouseId.set(sid, copy)
            uniqueSpouses.push(copy)
          } else {
            existing.marriageRank = existing.marriageRank ?? cand.marriageRank
            existing.marriageEndReason = existing.marriageEndReason ?? cand.marriageEndReason
            existing.rankHolderId = existing.rankHolderId ?? cand.rankHolderId
            existing.marriageStartYear = existing.marriageStartYear ?? cand.marriageStartYear
            existing.marriageEndYear = existing.marriageEndYear ?? cand.marriageEndYear
          }
        }
        uniqueSpouses.sort((a, b) => {
          const rd = rankOrderOf(a.marriageRank) - rankOrderOf(b.marriageRank)
          if (rd !== 0) return rd
          const ay = a.marriageStartYear ?? Number.POSITIVE_INFINITY
          const by = b.marriageStartYear ?? Number.POSITIVE_INFINITY
          return ay - by
        })
        const primary = uniqueSpouses[0] ?? null
        const isAdopted = Boolean(
          (child.adoptiveFatherId === person.id || child.adoptiveMotherId === person.id) &&
            child.fatherId !== person.id &&
            child.motherId !== person.id,
        )
        return {
          ...enrichFamilyMember(child),
          isAdopted,
          fatherName:
            child.fatherId && child.fatherId !== person.id
              ? formatMemberName(child.father)
              : null,
          motherName:
            child.motherId && child.motherId !== person.id
              ? formatMemberName(child.mother)
              : null,
          adoptiveFatherName:
            child.adoptiveFatherId && child.adoptiveFatherId !== person.id
              ? formatMemberName(child.adoptiveFather)
              : null,
          adoptiveMotherName:
            child.adoptiveMotherId && child.adoptiveMotherId !== person.id
              ? formatMemberName(child.adoptiveMother)
              : null,
          spouse: primary
            ? {
                ...enrichFamilyMember(primary.node),
                marriageRank: primary.marriageRank,
                marriageEndReason: primary.marriageEndReason,
                rankHolderId: primary.rankHolderId,
                marriageStartYear: primary.marriageStartYear,
                marriageEndYear: primary.marriageEndYear,
              }
            : null,
          extraSpouseCount: Math.max(0, uniqueSpouses.length - 1),
        }
      })

    // BigInt → 문자열, Date → ISO (그대로 두면 Date가 `{}`로 직렬화되어 클라이언트에서 날짜가 사라짐)
    const serializeBigInt = (obj: any): any => {
      if (obj === null || obj === undefined) return obj
      if (typeof obj === 'bigint') return obj.toString()
      if (obj instanceof Date) {
        return Number.isNaN(obj.getTime()) ? null : obj.toISOString()
      }
      if (Array.isArray(obj)) return obj.map(serializeBigInt)
      if (typeof obj === 'object') {
        const result: any = {}
        for (const key in obj) {
          result[key] = serializeBigInt(obj[key])
        }

        return result
      }

      return obj
    }

    // 형제자매 계산 (부·모·양부·양모의 친자녀 및 양자녀 중 본인 제외 — 양방향 슬롯 대칭 수집)
    const siblingMap = new Map<string, any>()
    for (const parentRel of [
      person.father,
      person.mother,
      person.adoptiveFather,
      person.adoptiveMother,
    ]) {
      parentRel?.childrenFromFather?.forEach((s: any) => {
        if (s.id !== person.id) siblingMap.set(s.id, s)
      })
      parentRel?.childrenFromMother?.forEach((s: any) => {
        if (s.id !== person.id) siblingMap.set(s.id, s)
      })
      parentRel?.adoptedChildrenAsFather?.forEach((s: any) => {
        if (s.id !== person.id) siblingMap.set(s.id, s)
      })
      parentRel?.adoptedChildrenAsMother?.forEach((s: any) => {
        if (s.id !== person.id) siblingMap.set(s.id, s)
      })
    }
    const siblings = serializeBigInt(
      Array.from(siblingMap.values())
        .sort(compareFamilySiblings)
        .map((s: any) => ({
          id: s.id,
          name: s.name,
          surname: s.surname,
          middleName: s.middleName ?? null,
          nameDisplayOrder: s.nameDisplayOrder,
          regnalName: extractRegnalName(s),
          country: s.country ?? null,
          gender: s.gender,
          dynasty: s.dynasty,
          birthDate: s.birthDate instanceof Date ? s.birthDate.toISOString() : s.birthDate ?? null,
          birthYear: s.birthYear ?? extractYear(s.birthDate),
          birthMonth: s.birthMonth ?? extractMonth(s.birthDate, s.birthDatePrecision),
          birthDay: s.birthDay ?? extractDay(s.birthDate, s.birthDatePrecision),
          birthEra: s.birthEra ?? null,
          birthDatePrecision: s.birthDatePrecision ?? null,
          isBirthDateApproximate: Boolean(s.isBirthDateApproximate),
          isBirthDateUnknown: Boolean(s.isBirthDateUnknown),
          deathDate: s.deathDate instanceof Date ? s.deathDate.toISOString() : s.deathDate ?? null,
          deathYear: s.deathYear ?? extractYear(s.deathDate),
          deathMonth: s.deathMonth ?? extractMonth(s.deathDate, s.deathDatePrecision),
          deathDay: s.deathDay ?? extractDay(s.deathDate, s.deathDatePrecision),
          deathEra: s.deathEra ?? null,
          deathDatePrecision: s.deathDatePrecision ?? null,
          isDeathDateApproximate: Boolean(s.isDeathDateApproximate),
          isDeathDateUnknown: Boolean(s.isDeathDateUnknown),
          floruitStartYear: s.floruitStartYear ?? null,
          floruitEndYear: s.floruitEndYear ?? null,
          floruitEra: s.floruitEra ?? null,
          birthOrder: s.birthOrder ?? null,
          genderBirthOrder: s.genderBirthOrder ?? null,
          isAlive: Boolean(s.isAlive),
          profileImageUrl: s.profileImageUrl ?? null,
          profileImages: s.profileImages ?? [],
          // 친/이복/이부 판별용 부모 FK + 사생아 마커 — BFS 도착 전 폴백 렌더에서도
          // classifySiblingKinship과 '*' 마커가 동작하도록 가계도 노드와 필드 정합.
          fatherId: s.fatherId ?? null,
          motherId: s.motherId ?? null,
          adoptiveFatherId: s.adoptiveFatherId ?? null,
          adoptiveMotherId: s.adoptiveMotherId ?? null,
          illegitimate: Boolean(s.illegitimate),
        })),
    )

    return {
      id: person.id,
      name: person.name,
      surname: person.surname,
      middleName: person.middleName ?? null,
      nameDisplayOrder: (person.nameDisplayOrder as string | null) ?? null,
      originalName: person.originalName ?? null,
      surnameMeaning: person.surnameMeaning ?? null,
      nameMeaning: person.nameMeaning ?? null,
      middleNameMeaning: person.middleNameMeaning ?? null,
      nicknames: (person.nicknames || []).map((n: any) => ({
        id: n.id,
        nickname: n.nickname,
        type: n.type ?? null,
        priority: n.priority ?? null,
        reason: n.reason ?? null,
      })),
      birthEra: person.birthEra as any,
      // birthDate는 UTC 자정 저장 — UTC getter로 읽어야 입력일이 그대로 복원된다(-1일 방지).
      // precision이 'year'/'month'면 01-01로 채운 월·일을 null로 되돌린다(연도만 앎 → 1월1일 둔갑 차단).
      // 레거시(precision NULL)는 현행대로 월·일 노출.
      birthYear: person.birthDate ? person.birthDate.getUTCFullYear() : null,
      birthMonth:
        person.birthDate && person.birthDatePrecision !== 'year'
          ? person.birthDate.getUTCMonth() + 1
          : null,
      birthDay:
        person.birthDate &&
        person.birthDatePrecision !== 'year' &&
        person.birthDatePrecision !== 'month'
          ? person.birthDate.getUTCDate()
          : null,
      birthDatePrecision: person.birthDatePrecision ?? null,
      deathEra: person.deathEra as any,
      deathYear: person.deathDate ? person.deathDate.getUTCFullYear() : null,
      deathMonth:
        person.deathDate && person.deathDatePrecision !== 'year'
          ? person.deathDate.getUTCMonth() + 1
          : null,
      deathDay:
        person.deathDate &&
        person.deathDatePrecision !== 'year' &&
        person.deathDatePrecision !== 'month'
          ? person.deathDate.getUTCDate()
          : null,
      deathDatePrecision: person.deathDatePrecision ?? null,
      gender: person.gender,
      biography: person.biography,
      biographySections: (person.biographySections ?? []).map((s: any) => ({
        id: s.id,
        title: s.title ?? '',
        content: s.content ?? '',
        order: s.order ?? 0,
        sectionType: s.sectionType ?? null,
      })),
      profileImageUrl: person.profileImageUrl,
      // 대표 왕호 — 재위 기록에서 파생(가장 최근 재위)
      regnalName: person.sovereignReigns?.[0]?.regnalName ?? null,
      sovereignReigns: serializeBigInt(person.sovereignReigns ?? []),
      dynasty: serializeBigInt(person.dynasty),
      religion: serializeBigInt(person.religion),
      denomination: serializeBigInt(person.denomination),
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
      birthPlace: (() => {
        const bp = (person as any).birthPlace
        if (!bp) return null
        return {
          ...bp,
          latitude: bp.latitude != null ? Number(bp.latitude) : null,
          longitude: bp.longitude != null ? Number(bp.longitude) : null,
          countryName: bp.country?.name ?? null,
          countryIsoCode: bp.country?.isoCode ?? null,
        }
      })(),
      deathPlace: (() => {
        const dp = (person as any).deathPlace
        if (!dp) return null
        return {
          ...dp,
          latitude: dp.latitude != null ? Number(dp.latitude) : null,
          longitude: dp.longitude != null ? Number(dp.longitude) : null,
          countryName: dp.country?.name ?? null,
          countryIsoCode: dp.country?.isoCode ?? null,
        }
      })(),
      burialPlace: (() => {
        const brp = (person as any).burialPlace
        if (!brp) return null
        return {
          ...brp,
          latitude: brp.latitude != null ? Number(brp.latitude) : null,
          longitude: brp.longitude != null ? Number(brp.longitude) : null,
          countryName: brp.country?.name ?? null,
          countryIsoCode: brp.country?.isoCode ?? null,
        }
      })(),
      places: (((person as any).places ?? []) as any[]).map((pp) => ({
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
        country: pp.country ?? null,
        historicalCountry: pp.historicalCountry ?? null,
        place: pp.place
          ? {
              ...pp.place,
              latitude: pp.place.latitude != null ? Number(pp.place.latitude) : null,
              longitude: pp.place.longitude != null ? Number(pp.place.longitude) : null,
              countryName: pp.place.country?.name ?? null,
              countryIsoCode: pp.place.country?.isoCode ?? null,
            }
          : null,
      })),
      dynastyId: person.dynastyId ?? null,
      ...(() => {
        // effective 주 국적 도출 — first-class FK 우선(역사>현대), 없으면 CITIZENSHIP priority=0 슬롯 폴백(F6).
        // 목록(repository.resolveCountryBlockForName)과 표기·이름순서를 일치시켜야 목록↔상세가 어긋나지 않는다.
        // HistoricalCountry엔 flag/iso/defaultNameDisplayOrder가 없어 연결 현대국가에서 주입하고,
        // 배지 라우팅용 isHistorical/modernCountryId를 함께 노출한다.
        const buildHistorical = (hc: any) => {
          const mc = hc.modernConnections?.[0]?.modernCountry ?? null
          return {
            countryId: hc.id as string,
            historicalCountryId: hc.id as string,
            country: serializeBigInt({
              id: hc.id,
              name: hc.name,
              thumbnailUrl: hc.thumbnailUrl ?? null,
              flagEmoji: mc?.flagEmoji ?? null,
              isoCode: mc?.isoCode ?? null,
              defaultNameDisplayOrder: mc?.defaultNameDisplayOrder ?? null,
              isHistorical: true,
              modernCountryId: mc?.id ?? null,
            }),
          }
        }
        const buildModern = (c: any) => ({
          countryId: c.id as string,
          historicalCountryId: null as string | null,
          country: serializeBigInt({ ...c, isHistorical: false, modernCountryId: c.id }),
        })
        // 1. first-class FK
        if (person.historicalCountry) return buildHistorical(person.historicalCountry)
        if (person.country) return buildModern(person.country)
        // 2. CITIZENSHIP priority=0 슬롯 폴백
        const affiliations: any[] = person.countryAffiliations ?? []
        const main = affiliations
          .filter((a: any) => String(a.affiliationType) === 'CITIZENSHIP')
          .sort((a: any, b: any) => (a.priority ?? 999) - (b.priority ?? 999))[0]
        if (main?.historicalCountry) return buildHistorical(main.historicalCountry)
        if (main?.country) return buildModern(main.country)
        return {
          countryId: person.countryId ?? null,
          historicalCountryId: person.historicalCountryId ?? null,
          country: null,
        }
      })(),
      fatherId: person.fatherId ?? null,
      motherId: person.motherId ?? null,
      adoptiveFatherId: (person as any).adoptiveFatherId ?? null,
      adoptiveMotherId: (person as any).adoptiveMotherId ?? null,
      // 사생아·서출 — 수정 모달 hydration(체크박스) + 가계도 ego 카드 별표 마커.
      // 누락 시 illegitimate=true 인물을 수정 저장하면 플래그가 무성 클리어된다.
      illegitimate: Boolean(person.illegitimate),
      birthOrder: (person as any).birthOrder ?? null,
      genderBirthOrder: (person as any).genderBirthOrder ?? null,
      father: person.father != null ? serializeBigInt(enrichFamilyMember(person.father)) : null,
      mother: person.mother != null ? serializeBigInt(enrichFamilyMember(person.mother)) : null,
      adoptiveFather:
        (person as any).adoptiveFather != null
          ? serializeBigInt(enrichFamilyMember((person as any).adoptiveFather))
          : null,
      adoptiveMother:
        (person as any).adoptiveMother != null
          ? serializeBigInt(enrichFamilyMember((person as any).adoptiveMother))
          : null,
      children: serializeBigInt(children),
      siblings: siblings,
      foundedCompanies: serializeBigInt(
        (person.foundedCompanies || []).map((company: any) => ({
          id: company.id,
          name: company.organization?.name ?? null,
          foundedAt: company.organization?.foundedDate ?? null,
          foundedAtPrecision: company.organization?.foundedDatePrecision ?? null,
          description: company.organization?.description ?? null,
        })),
      ),
      books: serializeBigInt(person.Book || []),
      organizationRoles: serializeBigInt(person.OrganizationPersonRole || []),
      /* 당직 = 당원 소속 중 LEADERSHIP(옛 지도부 표 제거 후에도 같은 키로) */
      partyLeaderships: serializeBigInt(
        (person.politicalPartyMemberships || []).filter(
          (membership: { roleCategory?: string | null }) => membership.roleCategory === 'LEADERSHIP',
        ),
      ),
      partyMemberships: serializeBigInt(person.politicalPartyMemberships || []),
      electionCandidacies: serializeBigInt(person.electionCandidacies || []),
      militaryCommands: (() => {
        const canonicalUnitIds = new Set<string>(
          ((person.GovernmentTenures ?? []) as any[])
            .map((t) => t?.militaryUnitId ?? t?.militaryUnit?.id)
            .filter(Boolean),
        )
        const rawCommands = (person.MilitaryUnitCommander || []) as any[]
        const deduped = rawCommands.filter((cmd) => {
          const uid = cmd?.unit?.id ?? cmd?.unitId
          return !uid || !canonicalUnitIds.has(uid)
        })
        return serializeBigInt(deduped)
      })(),
      battleCommands: serializeBigInt(
        ((person.commandedDeployedUnits ?? []) as any[]).map((dep) => ({
          id: dep.id,
          role: dep.role ?? null,
          note: dep.note ?? null,
          unit: dep.militaryUnit ?? null,
          side: dep.side
            ? {
                id: dep.side.id,
                name: dep.side.name,
                color: dep.side.color ?? null,
                outcome: dep.side.outcome ?? null,
              }
            : null,
          event: dep.side?.event ?? null,
        })),
      ),
      events: serializeBigInt(
        ((person.PersonEvent || []) as any[]).map((pe) => ({
          ...pe,
          event: pe.event
            ? {
                ...pe.event,
                locationLatitude:
                  pe.event.locationLatitude != null ? Number(pe.event.locationLatitude) : null,
                locationLongitude:
                  pe.event.locationLongitude != null ? Number(pe.event.locationLongitude) : null,
              }
            : null,
        })),
      ),
      governmentPositions: serializeBigInt(person.GovernmentTenures ?? []),
      ...(() => {
        const mapRel = (rel: any, spousePerson: any) => ({
          id: rel.id,
          marriageStartDate: rel.marriageStartDate?.toISOString?.() ?? null,
          marriageStartEra: rel.marriageStartEra ?? null,
          marriageStartYear: rel.marriageStartYear ?? null,
          marriageStartMonth: rel.marriageStartMonth ?? null,
          marriageStartDay: rel.marriageStartDay ?? null,
          marriageStartPrecision: rel.marriageStartPrecision ?? null,
          marriageEndDate: rel.marriageEndDate?.toISOString?.() ?? null,
          marriageEndEra: rel.marriageEndEra ?? null,
          marriageEndYear: rel.marriageEndYear ?? null,
          marriageEndMonth: rel.marriageEndMonth ?? null,
          marriageEndDay: rel.marriageEndDay ?? null,
          marriageEndPrecision: rel.marriageEndPrecision ?? null,
          marriageEndReason: rel.marriageEndReason ?? null,
          marriageRank: rel.marriageRank ?? null,
          rankHolderId:
            typeof rel.rankHolderId === 'string' &&
            (rel.rankHolderId === person.id || rel.rankHolderId === spousePerson?.id)
              ? rel.rankHolderId
              : null,
          note: rel.note ?? null,
          spouse: spousePerson ? serializeBigInt(enrichFamilyMember(spousePerson)) : null,
        })
        // 혼인 시작 부호 연도(BC 음수) — 구조화 연도 우선(DateTime은 AD 1000+ 전용), 레거시는 ISO 연도
        const signedStartYear = (rel: {
          marriageStartDate: string | null
          marriageStartEra: string | null
          marriageStartYear: number | null
        }) => {
          const year =
            rel.marriageStartYear ??
            (rel.marriageStartDate ? parseInt(rel.marriageStartDate.slice(0, 4), 10) : NaN)
          if (year == null || isNaN(year)) return Number.POSITIVE_INFINITY
          return rel.marriageStartEra === 'BC' ? -year : year
        }
        // 배우자별 dedup — 시드 유래 양방향 중복행에서 "먼저 온 빈 행"이 canonical 행의
        // 서열·혼인일을 가리지 않도록, 메타가 더 풍부한 행을 대표로 채택한다.
        const relRichness = (rel: {
          marriageStartYear: number | null
          marriageStartDate: string | null
          marriageEndYear: number | null
          marriageEndDate: string | null
          marriageEndReason: string | null
          marriageRank: string | null
          note: string | null
        }) =>
          [
            rel.marriageStartYear != null || rel.marriageStartDate,
            rel.marriageEndYear != null || rel.marriageEndDate,
            rel.marriageEndReason,
            rel.marriageRank,
            rel.note,
          ].filter(Boolean).length
        const bySpouseId = new Map<string, ReturnType<typeof mapRel>>()
        const noSpouseRows: Array<ReturnType<typeof mapRel>> = []
        for (const rel of [
          ...(person.spouseRelationsAsPerson || []).map((r: any) => mapRel(r, r.spouse)),
          // 역방향: 현재 인물이 spouseId 쪽에 등록된 경우 — rel.person이 실제 배우자
          ...(person.spouseRelationsAsSpouse || []).map((r: any) => mapRel(r, r.person)),
        ]) {
          const spouseId = rel.spouse?.id ? String(rel.spouse.id) : null
          if (!spouseId) {
            noSpouseRows.push(rel)
            continue
          }
          const kept = bySpouseId.get(spouseId)
          if (!kept) {
            bySpouseId.set(spouseId, rel)
          } else {
            const [primary, secondary] =
              relRichness(rel) > relRichness(kept) ? [rel, kept] : [kept, rel]
            bySpouseId.set(spouseId, {
              id: primary.id,
              marriageStartDate: primary.marriageStartDate ?? secondary.marriageStartDate ?? null,
              marriageStartEra: primary.marriageStartEra ?? secondary.marriageStartEra ?? null,
              marriageStartYear: primary.marriageStartYear ?? secondary.marriageStartYear ?? null,
              marriageStartMonth: primary.marriageStartMonth ?? secondary.marriageStartMonth ?? null,
              marriageStartDay: primary.marriageStartDay ?? secondary.marriageStartDay ?? null,
              marriageStartPrecision:
                primary.marriageStartPrecision ?? secondary.marriageStartPrecision ?? null,
              marriageEndDate: primary.marriageEndDate ?? secondary.marriageEndDate ?? null,
              marriageEndEra: primary.marriageEndEra ?? secondary.marriageEndEra ?? null,
              marriageEndYear: primary.marriageEndYear ?? secondary.marriageEndYear ?? null,
              marriageEndMonth: primary.marriageEndMonth ?? secondary.marriageEndMonth ?? null,
              marriageEndDay: primary.marriageEndDay ?? secondary.marriageEndDay ?? null,
              marriageEndPrecision:
                primary.marriageEndPrecision ?? secondary.marriageEndPrecision ?? null,
              marriageEndReason: primary.marriageEndReason ?? secondary.marriageEndReason ?? null,
              marriageRank: primary.marriageRank ?? secondary.marriageRank ?? null,
              rankHolderId: primary.rankHolderId ?? secondary.rankHolderId ?? null,
              note: primary.note ?? secondary.note ?? null,
              spouse: primary.spouse ?? secondary.spouse ?? null,
            })
          }
        }
        const sortedSpouseRelations = [...bySpouseId.values(), ...noSpouseRows]
          // 안정 정렬: 서열(정실 우선, 미분류 후순위) → 혼인 시작 부호 연도 → 행 id.
          // DB 자연 순서(UUID) 의존을 서버에서 제거해 모든 소비자가 같은 순서를 본다.
          .sort((a, b) => {
            const rankA = a.marriageRank ? (MARRIAGE_RANK_ORDER[a.marriageRank] ?? 99) : 99
            const rankB = b.marriageRank ? (MARRIAGE_RANK_ORDER[b.marriageRank] ?? 99) : 99
            if (rankA !== rankB) return rankA - rankB
            const yearA = signedStartYear(a)
            const yearB = signedStartYear(b)
            if (yearA !== yearB) return yearA - yearB
            return String(a.id).localeCompare(String(b.id))
          })
        return {
          spouseRelations: sortedSpouseRelations,
          spouse: sortedSpouseRelations[0]?.spouse ?? null,
        }
      })(),
      humanRelationships,
      isBirthDateUnknown: person.isBirthDateUnknown ?? false,
      isBirthDateApproximate: (person as any).isBirthDateApproximate ?? false,
      birthNote: (person as any).birthNote ?? null,
      isDeathDateUnknown: person.isDeathDateUnknown ?? false,
      isDeathDateApproximate: (person as any).isDeathDateApproximate ?? false,
      deathType: (person as any).deathType ?? null,
      deathCause: (person as any).deathCause ?? null,
      deathNote: (person as any).deathNote ?? null,
      isAlive: person.isAlive ?? false,
      floruitStartYear: (person as any).floruitStartYear ?? null,
      floruitEndYear: (person as any).floruitEndYear ?? null,
      floruitEra: (person as any).floruitEra ?? null,
      influence: (person as any).influence ?? null,
      educations: serializeBigInt(person.educations ?? []),
      awards: serializeBigInt(person.awards ?? []),
      foundedDynasties: serializeBigInt(person.foundedDynasties ?? []),
      countryAffiliations: serializeBigInt(person.countryAffiliations ?? []),
      careers: (() => {
        const out: any[] = []
        const push = (kind: string, list: any[] | undefined) => {
          for (const raw of list ?? []) {
            const c = serializeBigInt(raw) as any
            // 직급/계급 — military는 rank, athlete는 job, 나머지는 position(Job 관계)
            // Job 모델은 title 필드를 쓰므로 UI 호환을 위해 name으로도 노출.
            const rawRank =
              kind === 'military'
                ? c.rank ?? null
                : kind === 'athlete'
                  ? c.job ?? null
                  : c.position ?? null
            const rank = rawRank
              ? { id: rawRank.id, name: rawRank.title ?? rawRank.name ?? null }
              : null
            // 추가 식별 라벨 (군: branch, 학계/언론: department, 운동: sport, 비즈니스: title 등)
            const title =
              c.title ??
              c.position /* athlete의 string 포지션 */ ??
              c.branch ??
              c.department ??
              c.sport ??
              c.specialization ??
              null
            out.push({
              id: c.id,
              kind,
              rank,
              rankId: c.rankId ?? rawRank?.id ?? null,
              positionId:
                kind === 'military'
                  ? (c.rankId ?? rawRank?.id ?? null)
                  : (c.positionId ?? rawRank?.id ?? null),
              organizationId: c.organizationId ?? c.organization?.id ?? null,
              organization: c.organization ?? null,
              militaryUnitId: c.militaryUnitId ?? c.militaryUnit?.id ?? null,
              militaryUnit: c.militaryUnit ?? null,
              timelineTitle: c.timelineTitle ?? null,
              showPositionInfo: c.showPositionInfo ?? true,
              title,
              rawTitle: c.title ?? null,
              position: typeof c.position === 'string' ? c.position : null,
              level: c.level ?? null,
              branch: c.branch ?? null,
              department: c.department ?? null,
              researchField: c.researchField ?? null,
              termNumber: c.termNumber ?? null,
              sport: c.sport ?? null,
              jerseyNumber: c.jerseyNumber ?? null,
              artField: c.artField ?? null,
              genre: c.genre ?? null,
              beat: c.beat ?? null,
              specialization: c.specialization ?? null,
              startDate: c.startDate ?? null,
              startDatePrecision: c.startDatePrecision ?? null,
              endDate: c.endDate ?? null,
              endDatePrecision: c.endDatePrecision ?? null,
              notes: c.notes ?? null,
            })
          }
        }
        push('military', (person as any).militaryCareers)
        push('business', (person as any).businessCareers)
        push('academic', (person as any).academicCareers)
        push('religious', (person as any).religiousCareers)
        push('artist', (person as any).artistCareers)
        push('athlete', (person as any).athleteCareers)
        push('media', (person as any).mediaCareers)
        push('legal', (person as any).legalCareers)
        push('medical', (person as any).medicalCareers)
        return out
      })(),
      createdAt: person.createdAt.toISOString(),
      updatedAt: person.updatedAt.toISOString(),
    }
  }

  /**
   * 인물 생성 (현재 계정 소유로 등록)
   */
  @Post()
  async create(@Body() dto: CreatePersonDto, @Request() req: any): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    // birth/death 구조화 값 → era 컬럼 + 크기값 UTC 날짜 (네이티브 문자열 파싱 금지 — BC가 AD로 둔갑)
    let birthDate: Date | undefined
    let deathDate: Date | undefined
    let birthEra: 'BC' | 'AD' | undefined
    let deathEra: 'BC' | 'AD' | undefined

    if (dto.birth) {
      // birth 객체가 있으면 이를 사용 — era는 birthEra 컬럼에, 날짜는 양수 크기값 연도로 저장
      const { era, year, month, day } = dto.birth
      birthDate = buildUtcDateFromParts(year, month, day)
      birthEra = era
    } else if (dto.birthDate) {
      // birthDate 문자열이 있으면 사용 ('-' 접두면 BC)
      const parsed = parsePersonDateString(dto.birthDate)
      if (parsed) {
        birthDate = parsed.date
        birthEra = parsed.era === 'BC' ? 'BC' : ((dto.birthEra as 'BC' | 'AD' | undefined) ?? parsed.era)
      }
    }

    if (dto.death) {
      // death 객체가 있으면 이를 사용
      const { era, year, month, day } = dto.death
      deathDate = buildUtcDateFromParts(year, month, day)
      deathEra = era
    } else if (dto.deathDate) {
      // deathDate 문자열이 있으면 사용 ('-' 접두면 BC)
      const parsed = parsePersonDateString(dto.deathDate)
      if (parsed) {
        deathDate = parsed.date
        deathEra = parsed.era === 'BC' ? 'BC' : ((dto.deathEra as 'BC' | 'AD' | undefined) ?? parsed.era)
      }
    }

    // 정밀도(연/월/일) 파생 — 월/일 미입력이면 'year'. buildUtcDateFromParts가 01-01로 채운 값을
    // 응답 매퍼가 precision<day면 월/일을 null화해 되돌린다('연도만 앎'이 1월1일로 둔갑하는 손실 차단).
    const birthDatePrecision = derivePrecision(dto.birth, birthDate)
    const deathDatePrecision = derivePrecision(dto.death, deathDate)

    return this.personService.create({
      name: dto.name,
      middleName: dto.middleName,
      surname: dto.surname,
      nameDisplayOrder: dto.nameDisplayOrder,
      originalName: dto.originalName,
      surnameMeaning: dto.surnameMeaning,
      nameMeaning: dto.nameMeaning,
      middleNameMeaning: dto.middleNameMeaning,
      birthDate,
      deathDate,
      birthEra,
      deathEra,
      isBirthDateUnknown: dto.isBirthDateUnknown,
      // 미상↔추정 배타(서버 정규화) — 미상이면 추정 강제 해제.
      isBirthDateApproximate: dto.isBirthDateUnknown ? false : dto.isBirthDateApproximate,
      // 미상이면 정밀도도 무의미 → null.
      birthDatePrecision: dto.isBirthDateUnknown ? null : birthDatePrecision,
      birthNote: dto.birthNote,
      isDeathDateUnknown: dto.isDeathDateUnknown,
      isDeathDateApproximate:
        dto.isAlive || dto.isDeathDateUnknown ? false : dto.isDeathDateApproximate,
      deathDatePrecision:
        dto.isAlive || dto.isDeathDateUnknown ? null : deathDatePrecision,
      deathType: dto.deathType ?? null,
      deathCause: dto.deathCause ?? null,
      deathNote: dto.deathNote ?? null,
      isAlive: dto.isAlive,
      floruitStartYear: dto.floruitStartYear,
      floruitEndYear: dto.floruitEndYear,
      floruitEra: dto.floruitEra,
      influence: dto.influence,
      gender: dto.gender,
      biography: dto.biography,
      profileImageUrl: dto.profileImageUrl,
      showLifespanOnEventList: dto.showLifespanOnEventList,
      dynastyId: dto.dynastyId,
      religionId: dto.religionId,
      denominationId: dto.denominationId,
      fatherId: dto.fatherId,
      motherId: dto.motherId,
      adoptiveFatherId: dto.adoptiveFatherId,
      adoptiveMotherId: dto.adoptiveMotherId,
      // 사생아·서출 — 가계도 카드 별표 마커 (누락 시 체크박스가 조용히 무동작)
      illegitimate: dto.illegitimate,
      birthOrder: dto.birthOrder,
      genderBirthOrder: dto.genderBirthOrder,
      countryId: dto.countryId,
      historicalCountryId: dto.historicalCountryId,
      birthCityId: dto.birthCityId,
      deathCityId: dto.deathCityId,
      birthAdminDivisionId: dto.birthAdminDivisionId,
      deathAdminDivisionId: dto.deathAdminDivisionId,
      birthPlaceText: dto.birthPlaceText,
      deathPlaceText: dto.deathPlaceText,
      birthPlaceId: dto.birthPlaceId,
      deathPlaceId: dto.deathPlaceId,
      burialPlaceId: dto.burialPlaceId,
      birthPlaceHistoricalLabel: dto.birthPlaceHistoricalLabel,
      deathPlaceHistoricalLabel: dto.deathPlaceHistoricalLabel,
      burialPlaceHistoricalLabel: dto.burialPlaceHistoricalLabel,
      burialNote: dto.burialNote,
      personPlaces: dto.personPlaces,
      spouseRelations: dto.spouseRelations?.map((s) => {
        // 구조화 값 우선, 레거시 ISO는 문자열 직접 파싱 — 행 단위 full-replace라 값 없음 = null 클리어
        const start = mapSpouseDateInput(s.marriageStart, s.marriageStartDate)
        const end = mapSpouseDateInput(s.marriageEnd, s.marriageEndDate)
        return {
          spouseId: s.spouseId,
          marriageStartDate: start.date ?? undefined,
          marriageStartEra: start.era,
          marriageStartYear: start.year,
          marriageStartMonth: start.month,
          marriageStartDay: start.day,
          marriageStartPrecision: start.precision,
          marriageEndDate: end.date ?? undefined,
          marriageEndEra: end.era,
          marriageEndYear: end.year,
          marriageEndMonth: end.month,
          marriageEndDay: end.day,
          marriageEndPrecision: end.precision,
          marriageEndReason: s.marriageEndReason ?? null,
          marriageRank: s.marriageRank ?? null,
          rankHolderId: s.rankHolderId,
          note: s.note,
        }
      }),
      countryAffiliations: dto.countryAffiliations,
      // 전기 섹션 — DTO에 선언·검증되면서도 create 매핑 누락으로 무성 드롭되던 것을 배선(update와 대칭).
      sections: dto.sections,
      nicknames: dto.nicknames,
    }, accountId)
  }

  /**
   * 인물 수정 (본인 등록분만)
   */
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePersonDto,
    @Request() req: any,
  ): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    // birth/death 처리 — undefined = 변경 없음, null = 명시적 해제(birthDate·birthEra 동시 클리어).
    // 구조화 값 → era 컬럼 + 크기값 UTC 날짜 (네이티브 문자열 파싱 금지 — BC가 AD로 둔갑)
    let birthDate: Date | null | undefined
    let deathDate: Date | null | undefined
    let birthEra: 'BC' | 'AD' | null | undefined
    let deathEra: 'BC' | 'AD' | null | undefined

    if (dto.birth === null) {
      birthDate = null
      birthEra = null
    } else if (dto.birth) {
      const { era, year, month, day } = dto.birth
      birthDate = buildUtcDateFromParts(year, month, day)
      birthEra = era
    } else if (dto.birthDate) {
      const parsed = parsePersonDateString(dto.birthDate)
      if (parsed) {
        birthDate = parsed.date
        birthEra = parsed.era === 'BC' ? 'BC' : ((dto.birthEra as 'BC' | 'AD' | undefined) ?? parsed.era)
      }
    }

    if (dto.death === null) {
      deathDate = null
      deathEra = null
    } else if (dto.death) {
      const { era, year, month, day } = dto.death
      deathDate = buildUtcDateFromParts(year, month, day)
      deathEra = era
    } else if (dto.deathDate) {
      const parsed = parsePersonDateString(dto.deathDate)
      if (parsed) {
        deathDate = parsed.date
        deathEra = parsed.era === 'BC' ? 'BC' : ((dto.deathEra as 'BC' | 'AD' | undefined) ?? parsed.era)
      }
    }

    // 이중 안전장치 — '출생일 미상'/'생존 중'/'사망일 미상' 전환 시 날짜·era를 함께 클리어해
    // isAlive=true인데 deathDate가 남는 모순 상태를 방지한다.
    if (dto.isBirthDateUnknown === true) {
      birthDate = null
      birthEra = null
    }
    if (dto.isAlive === true || dto.isDeathDateUnknown === true) {
      deathDate = null
      deathEra = null
    }

    // 정밀도 파생(PATCH 의미) — 날짜를 보내지 않으면 undefined(변경 없음), null 해제/미상이면 null.
    let birthDatePrecision: string | null | undefined
    if (dto.birth === null) birthDatePrecision = null
    else if (dto.birth) birthDatePrecision = derivePrecision(dto.birth, birthDate)
    else if (dto.birthDate) birthDatePrecision = 'day'
    if (dto.isBirthDateUnknown === true) birthDatePrecision = null

    let deathDatePrecision: string | null | undefined
    if (dto.death === null) deathDatePrecision = null
    else if (dto.death) deathDatePrecision = derivePrecision(dto.death, deathDate)
    else if (dto.deathDate) deathDatePrecision = 'day'
    if (dto.isAlive === true || dto.isDeathDateUnknown === true) deathDatePrecision = null

    return this.personService.update(id, {
      name: dto.name,
      middleName: dto.middleName,
      surname: dto.surname,
      nameDisplayOrder: dto.nameDisplayOrder,
      originalName: dto.originalName,
      surnameMeaning: dto.surnameMeaning,
      nameMeaning: dto.nameMeaning,
      middleNameMeaning: dto.middleNameMeaning,
      birthDate,
      deathDate,
      birthEra,
      deathEra,
      isBirthDateUnknown: dto.isBirthDateUnknown,
      // 미상↔추정 배타(서버 정규화) — 미상이면 추정 강제 해제.
      isBirthDateApproximate: dto.isBirthDateUnknown ? false : dto.isBirthDateApproximate,
      birthDatePrecision,
      birthNote: dto.birthNote,
      isDeathDateUnknown: dto.isDeathDateUnknown,
      isDeathDateApproximate:
        dto.isAlive || dto.isDeathDateUnknown ? false : dto.isDeathDateApproximate,
      deathDatePrecision,
      // PATCH 의미 — 보내지 않은 필드(undefined)는 변경 없음으로 둔다.
      // `?? null`로 강제하면 전기·프로필 등 부분 업데이트 시 사망 상세가 지워진다.
      // (등록 폼은 생존중 전환 시 명시적 null을 보내므로 "비우기"는 그대로 동작)
      deathType: dto.deathType,
      deathCause: dto.deathCause,
      deathNote: dto.deathNote,
      isAlive: dto.isAlive,
      floruitStartYear: dto.floruitStartYear,
      floruitEndYear: dto.floruitEndYear,
      floruitEra: dto.floruitEra,
      influence: dto.influence,
      gender: dto.gender,
      biography: dto.biography,
      profileImageUrl: dto.profileImageUrl,
      showLifespanOnEventList: dto.showLifespanOnEventList,
      dynastyId: dto.dynastyId,
      religionId: dto.religionId,
      denominationId: dto.denominationId,
      fatherId: dto.fatherId,
      motherId: dto.motherId,
      adoptiveFatherId: dto.adoptiveFatherId,
      adoptiveMotherId: dto.adoptiveMotherId,
      // 사생아·서출 — 가계도 카드 별표 마커 (누락 시 체크박스가 조용히 무동작)
      illegitimate: dto.illegitimate,
      birthOrder: dto.birthOrder,
      genderBirthOrder: dto.genderBirthOrder,
      countryId: dto.countryId,
      historicalCountryId: dto.historicalCountryId,
      birthCityId: dto.birthCityId,
      deathCityId: dto.deathCityId,
      birthAdminDivisionId: dto.birthAdminDivisionId,
      deathAdminDivisionId: dto.deathAdminDivisionId,
      birthPlaceText: dto.birthPlaceText,
      deathPlaceText: dto.deathPlaceText,
      birthPlaceId: dto.birthPlaceId,
      deathPlaceId: dto.deathPlaceId,
      burialPlaceId: dto.burialPlaceId,
      birthPlaceHistoricalLabel: dto.birthPlaceHistoricalLabel,
      deathPlaceHistoricalLabel: dto.deathPlaceHistoricalLabel,
      burialPlaceHistoricalLabel: dto.burialPlaceHistoricalLabel,
      burialNote: dto.burialNote,
      personPlaces: dto.personPlaces,
      spouseRelations: dto.spouseRelations?.map((s) => {
        // 구조화 값 우선, 레거시 ISO는 문자열 직접 파싱 — 행 단위 full-replace라 값 없음 = null 클리어
        const start = mapSpouseDateInput(s.marriageStart, s.marriageStartDate)
        const end = mapSpouseDateInput(s.marriageEnd, s.marriageEndDate)
        return {
          spouseId: s.spouseId,
          marriageStartDate: start.date ?? undefined,
          marriageStartEra: start.era,
          marriageStartYear: start.year,
          marriageStartMonth: start.month,
          marriageStartDay: start.day,
          marriageStartPrecision: start.precision,
          marriageEndDate: end.date ?? undefined,
          marriageEndEra: end.era,
          marriageEndYear: end.year,
          marriageEndMonth: end.month,
          marriageEndDay: end.day,
          marriageEndPrecision: end.precision,
          marriageEndReason: s.marriageEndReason,
          marriageRank: s.marriageRank ?? null,
          rankHolderId: s.rankHolderId,
          note: s.note,
        }
      }),
      countryAffiliations: dto.countryAffiliations,
      sections: dto.sections,
      nicknames: dto.nicknames,
      // 낙관적 동시성 토큰(CC1) — 있으면 repository가 트랜잭션 첫 줄에서 updatedAt 프리컨디션 검사(409).
      expectedUpdatedAt: dto.expectedUpdatedAt,
    }, accountId)
  }

  // ── 전용 가족 관계 원자적 도메인 API ─────────────────────────────────
  @Post(':id/family/links')
  async linkFamilyMember(
    @Param('id') id: string,
    @Body() dto: LinkPersonFamilyDto,
    @Request() req: any,
  ): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.linkFamilyMember(id, dto, accountId)
  }

  @Put(':id/family/spouses/:spouseId')
  async updateSpouseRelation(
    @Param('id') id: string,
    @Param('spouseId') spouseId: string,
    @Body() dto: UpdatePersonSpouseRelationDto,
    @Request() req: any,
  ): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.updateSpouseRelation(id, spouseId, dto, accountId)
  }

  @Put(':id/family/children/:childId')
  async updateChildFamilyMeta(
    @Param('id') id: string,
    @Param('childId') childId: string,
    @Body() dto: UpdatePersonChildMetaDto,
    @Request() req: any,
  ): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.updateChildFamilyMeta(id, childId, dto, accountId)
  }

  @Delete(':id/family/links/:kind/:targetId')
  async unlinkFamilyMember(
    @Param('id') id: string,
    @Param('kind') kind: FamilyLinkKind,
    @Param('targetId') targetId: string,
    @Request() req: any,
  ): Promise<PersonResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.unlinkFamilyMember(id, kind, targetId, accountId)
  }

  /**
   * 인물 삭제 (본인 등록분만)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string, @Request() req: any): Promise<void> {
    const accountId = req.user?.id ?? req.user?.sub
    await this.personService.delete(id, accountId)
  }

  // ========================
  // Career 관리 엔드포인트
  // ========================

  /**
   * 인물의 모든 경력 조회
   */
  @Get(':personId/careers')
  async getAllCareers(@Param('personId') personId: string, @Request() req: any): Promise<AllCareersResponseDto> {
    const accountId = req.user?.id ?? req.user?.sub
    return this.personService.findAllCareers(personId, accountId)
  }

  /**
   * 군인 경력 추가
   */
  @Post('careers/military')
  async addMilitaryCareer(@Body() dto: CreateMilitaryCareerDto, @Request() req: any): Promise<MilitaryCareerResponseDto> {
    return this.personService.addMilitaryCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 기업인 경력 추가
   */
  @Post('careers/business')
  async addBusinessCareer(@Body() dto: CreateBusinessCareerDto, @Request() req: any): Promise<BusinessCareerResponseDto> {
    return this.personService.addBusinessCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 학자 경력 추가
   */
  @Post('careers/academic')
  async addAcademicCareer(@Body() dto: CreateAcademicCareerDto, @Request() req: any): Promise<AcademicCareerResponseDto> {
    return this.personService.addAcademicCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 운동선수 경력 추가
   */
  @Post('careers/athlete')
  async addAthleteCareer(@Body() dto: CreateAthleteCareerDto, @Request() req: any): Promise<AthleteCareerResponseDto> {
    return this.personService.addAthleteCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 종교인 경력 추가
   */
  @Post('careers/religious')
  async addReligiousCareer(@Body() dto: CreateReligiousCareerDto, @Request() req: any): Promise<ReligiousCareerResponseDto> {
    return this.personService.addReligiousCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 예술가 경력 추가
   */
  @Post('careers/artist')
  async addArtistCareer(@Body() dto: CreateArtistCareerDto, @Request() req: any): Promise<ArtistCareerResponseDto> {
    return this.personService.addArtistCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 언론인 경력 추가
   */
  @Post('careers/media')
  async addMediaCareer(@Body() dto: CreateMediaCareerDto, @Request() req: any): Promise<MediaCareerResponseDto> {
    return this.personService.addMediaCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 법조인 경력 추가
   */
  @Post('careers/legal')
  async addLegalCareer(@Body() dto: CreateLegalCareerDto, @Request() req: any): Promise<LegalCareerResponseDto> {
    return this.personService.addLegalCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 의료인 경력 추가
   */
  @Post('careers/medical')
  async addMedicalCareer(@Body() dto: CreateMedicalCareerDto, @Request() req: any): Promise<MedicalCareerResponseDto> {
    return this.personService.addMedicalCareer(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 학력 추가
   */
  @Post('educations')
  async addEducation(@Body() dto: CreateEducationDto, @Request() req: any): Promise<PersonEducationResponseDto> {
    return this.personService.addEducation(dto, req.user?.id ?? req.user?.sub)
  }

  /**
   * 수상/훈장 추가
   */
  @Post('awards')
  async addAward(@Body() dto: CreatePersonAwardDto, @Request() req: any): Promise<PersonAwardResponseDto> {
    return this.personService.addAward(dto, req.user?.id ?? req.user?.sub)
  }

  // ========================
  // Career·학력·수상 수정 엔드포인트
  // ========================

  @Put('careers/military/:id')
  async updateMilitaryCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateMilitaryCareerDto>,
    @Request() req: any,
  ): Promise<MilitaryCareerResponseDto> {
    return this.personService.updateMilitaryCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/business/:id')
  async updateBusinessCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateBusinessCareerDto>,
    @Request() req: any,
  ): Promise<BusinessCareerResponseDto> {
    return this.personService.updateBusinessCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/academic/:id')
  async updateAcademicCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateAcademicCareerDto>,
    @Request() req: any,
  ): Promise<AcademicCareerResponseDto> {
    return this.personService.updateAcademicCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/athlete/:id')
  async updateAthleteCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateAthleteCareerDto>,
    @Request() req: any,
  ): Promise<AthleteCareerResponseDto> {
    return this.personService.updateAthleteCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/religious/:id')
  async updateReligiousCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateReligiousCareerDto>,
    @Request() req: any,
  ): Promise<ReligiousCareerResponseDto> {
    return this.personService.updateReligiousCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/artist/:id')
  async updateArtistCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateArtistCareerDto>,
    @Request() req: any,
  ): Promise<ArtistCareerResponseDto> {
    return this.personService.updateArtistCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/media/:id')
  async updateMediaCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateMediaCareerDto>,
    @Request() req: any,
  ): Promise<MediaCareerResponseDto> {
    return this.personService.updateMediaCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/legal/:id')
  async updateLegalCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateLegalCareerDto>,
    @Request() req: any,
  ): Promise<LegalCareerResponseDto> {
    return this.personService.updateLegalCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('careers/medical/:id')
  async updateMedicalCareer(
    @Param('id') id: string,
    @Body() dto: Partial<CreateMedicalCareerDto>,
    @Request() req: any,
  ): Promise<MedicalCareerResponseDto> {
    return this.personService.updateMedicalCareer(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('educations/:id')
  async updateEducation(
    @Param('id') id: string,
    @Body() dto: Partial<CreateEducationDto>,
    @Request() req: any,
  ): Promise<PersonEducationResponseDto> {
    return this.personService.updateEducation(id, dto, req.user?.id ?? req.user?.sub)
  }

  @Put('awards/:id')
  async updateAward(
    @Param('id') id: string,
    @Body() dto: Partial<CreatePersonAwardDto>,
    @Request() req: any,
  ): Promise<PersonAwardResponseDto> {
    return this.personService.updateAward(id, dto, req.user?.id ?? req.user?.sub)
  }

  // ========================
  // Career·학력·수상 삭제 엔드포인트
  // ========================

  /**
   * 군인 경력 삭제
   */
  @Delete('careers/military/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMilitaryCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteMilitaryCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 기업인 경력 삭제
   */
  @Delete('careers/business/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteBusinessCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteBusinessCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 학자 경력 삭제
   */
  @Delete('careers/academic/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAcademicCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteAcademicCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 운동선수 경력 삭제
   */
  @Delete('careers/athlete/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAthleteCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteAthleteCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 종교인 경력 삭제
   */
  @Delete('careers/religious/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteReligiousCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteReligiousCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 예술가 경력 삭제
   */
  @Delete('careers/artist/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteArtistCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteArtistCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 언론인 경력 삭제
   */
  @Delete('careers/media/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMediaCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteMediaCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 법조인 경력 삭제
   */
  @Delete('careers/legal/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteLegalCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteLegalCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 의료인 경력 삭제
   */
  @Delete('careers/medical/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMedicalCareer(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteMedicalCareer(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 학력 삭제
   */
  @Delete('educations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEducation(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteEducation(id, req.user?.id ?? req.user?.sub)
  }

  /**
   * 수상/훈장 삭제
   */
  @Delete('awards/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAward(@Param('id') id: string, @Request() req: any): Promise<void> {
    await this.personService.deleteAward(id, req.user?.id ?? req.user?.sub)
  }
}
