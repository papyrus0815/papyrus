import { asOfficeHolding, reignWhere } from '../infrastructure/office-holding.query'
import {
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Patch,
  Post,
  Put,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { Request } from 'express'
import { ApiTags } from '@nestjs/swagger'
import { PersonService } from '../application/person.service'
import { Public } from '../../shared/auth'
import { requireActorId } from '../../shared/actor-context'
import { parseIncludeConstituentsFlag } from '../../shared/historical-constituent-rollup'
import { PrismaClient } from '@prisma/client'
import {
  CreateGovernmentPositionTenureDto,
  CreateGovernmentPositionDefinitionDto,
  CreateGovernmentPositionDefinitionScopeDto,
  CreateTenureAchievementDto,
  CreateRegnalEraDto,
  MergeGovernmentPositionDefinitionDto,
  UpdateGovernmentPositionDefinitionScopeDto,
  UpdateRegnalEraDto,
  UpdateTenureAchievementDto,
  UpdateGovernmentPositionDefinitionDto,
} from './dto'

const serializeBigInt = (obj: any): any => {
  if (obj === null || obj === undefined) return obj
  if (typeof obj === 'bigint') return obj.toString()
  if (obj instanceof Date) return obj.toISOString()
  if (Array.isArray(obj)) return obj.map(serializeBigInt)
  if (typeof obj === 'object') {
    const result: any = {}
    for (const key in obj) result[key] = serializeBigInt(obj[key])
    return result
  }
  return obj
}

/**
 * 재임·재위 날짜의 BC('-' 시작) **ISO 문자열** 명시 거부.
 * 레거시 문자열 채널은 네이티브 Date 파싱 때 음수 부호가 조용히 사라져 AD로 둔갑 저장되므로 400으로 막는다.
 * 구조화 채널(startDateInfo/endDateInfo)은 era 칸에 BC를 그대로 담으므로, 그쪽이 오면 같은 끝의 문자열은 보지 않는다.
 */
function assertNoBcTenureDates(dto: {
  startDate?: string | null
  endDate?: string | null
  startDateInfo?: unknown
  endDateInfo?: unknown
}): void {
  const legacyStrings = [dto.startDateInfo ? null : dto.startDate, dto.endDateInfo ? null : dto.endDate]
  for (const value of legacyStrings) {
    if (typeof value === 'string' && value.trim().startsWith('-')) {
      throw new BadRequestException('재임·재위 날짜는 기원전(BC)을 문자열로 받지 않습니다 — 구조화 날짜(startDateInfo)로 보내 주세요.')
    }
  }
}

export interface CreateCabinetBody {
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
}

export interface UpdateCabinetBody {
  name?: string | null
  description?: string | null
  headTenureId?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  politicalSystemId?: string | null
  startDateInfo?: any
  endDateInfo?: any
}

export interface AttachCabinetMembersBody {
  tenureId?: string
  departmentId?: string | null
  roleTitle?: string | null
  items?: Array<{
    tenureId: string
    departmentId?: string | null
    roleTitle?: string | null
  }>
}

export interface LinkCabinetWithOtherBody {
  otherCabinetId: string
  eventId: string
}

/**
 * 정부 직위/왕위 관리 컨트롤러
 */
@ApiTags('government-positions')
@Controller('government-positions')
export class GovernmentPositionController {
  constructor(
    private readonly personService: PersonService,
    private readonly prisma: PrismaClient,
  ) {}

  /**
   * 행정부에 연결된 사건 목록 (CabinetEvent N:M, 워크스페이스 공유 읽기)
   */
  @Get('cabinets/:cabinetId/events')
  async getCabinetEvents(
    @Param('cabinetId') cabinetId: string,
  ): Promise<any[]> {
    const cabinet = await this.prisma.cabinet.findUnique({
      where: { id: cabinetId },
      select: { id: true },
    })
    if (!cabinet) throw new NotFoundException('행정부를 찾을 수 없습니다.')
    const rows = await this.prisma.cabinetEvent.findMany({
      where: { cabinetId, event: { deletedAt: null } },
      include: { event: true },
      orderBy: { createdAt: 'asc' },
    })
    return rows
      .filter((r) => !r.event?.deletedAt)
      .map(serializeBigInt)
  }

  /**
   * 현대 국가별 재임 기록 (REST) - GET /government-positions/countries/:countryId/tenures
   */
  @Get('countries/:countryId/tenures')
  async getTenuresByCountryId(@Param('countryId') countryId: string): Promise<any[]> {
    const list = await this.personService.findTenuresByCountry({ countryId })
    return list.map(serializeBigInt)
  }

  /**
   * 현대 국가에 재임이 있는 인물 (REST) - GET /government-positions/countries/:countryId/persons
   */
  @Get('countries/:countryId/persons')
  async getPersonsByCountryId(@Param('countryId') countryId: string): Promise<any[]> {
    return this.personService.findPersonsWithTenureInCountry({ countryId })
  }

  /**
   * 전역 수반(교황 등) 재임 기록 — 국가에 속하지 않는 직책
   */
  @Get('global/tenures')
  async getGlobalTenures(): Promise<any[]> {
    const list = await this.personService.findGlobalTenures()
    return list.map(serializeBigInt)
  }

  /**
   * 직위 보유 연표 (경량) — GET /government-positions/office-holding-timeline
   *
   * 재위·재임이 한 테이블(직위 보유 단일 모델)이 된 뒤의 단일 피드. 군주직 행 전부 +
   * 비군주직 국가원수·정부수반 행을 한 번에 싣고, 행마다 `isMonarchical`로 갈래를 알려 준다.
   * 사건 목록의 즉위·취임 표지와 수장 지도가 쓴다(옛 sovereign-reigns·head-tenures 두 피드를 대체).
   * 축(국가원수/정부수반)은 정의의 positionType이 진실 — 정의 없는 자유입력만 행의 값.
   */
  @Get('office-holding-timeline')
  async listOfficeHoldingTimeline(): Promise<any[]> {
    const HEAD_TYPES = ['HEAD_OF_STATE', 'HEAD_OF_GOVERNMENT'] as const
    const rows = await this.prisma.governmentPositionTenure.findMany({
      where: {
        OR: [
          reignWhere({ OR: [{ startDate: { not: null } }, { startYear: { not: null } }] }),
          {
            positionDefinition: {
              is: { positionType: { in: [...HEAD_TYPES] }, isMonarchical: false },
            },
          },
        ],
      },
      select: {
        id: true,
        personId: true,
        countryId: true,
        historicalCountryId: true,
        positionType: true,
        title: true,
        ordinal: true,
        regnalName: true,
        notes: true,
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
        positionDefinition: { select: { title: true, positionType: true, isMonarchical: true } },
        country: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        person: {
          select: {
            id: true,
            name: true,
            surname: true,
            middleName: true,
            nameDisplayOrder: true,
            profileImageUrl: true,
            isAlive: true,
            deathDate: true,
            deathDatePrecision: true,
            deathEra: true,
          },
        },
      },
    })
    // 재위·재임 같은 모양 — 대수는 ordinal, 갈래는 isMonarchical
    return rows.map((row) => serializeBigInt(asOfficeHolding(row)))
  }

  /**
   * 복합 역사국가의 동시대 구성국(UNION · CONFEDERATION_MEMBER · DOMINION) 목록
   * GET /government-positions/historical-countries/:id/constituents
   */
  @Get('historical-countries/:historicalCountryId/constituents')
  async getConstituentsByHistoricalCountryId(
    @Param('historicalCountryId') historicalCountryId: string,
  ): Promise<any[]> {
    const list = await this.personService.findConstituentHistoricalPolities(
      historicalCountryId,
    )
    return list.map(serializeBigInt)
  }

  /**
   * 역사적 국가별 재임 기록 (REST) - GET /government-positions/historical-countries/:id/tenures
   */
  @Get('historical-countries/:historicalCountryId/tenures')
  async getTenuresByHistoricalCountryId(
    @Param('historicalCountryId') historicalCountryId: string,
    @Query('includeConstituents') includeConstituents?: string,
    /** 분국(PARTITION) 군주 재위도 함께 — 군주·국가원수 목록 전용 */
    @Query('includePartitions') includePartitions?: string,
  ): Promise<any[]> {
    const list = await this.personService.findTenuresByCountry({
      historicalCountryId,
      includeConstituents: parseIncludeConstituentsFlag(includeConstituents),
      includePartitions: parseIncludeConstituentsFlag(includePartitions),
    })
    return list.map(serializeBigInt)
  }

  /**
   * 역사적 국가에 재임이 있는 인물 (REST) - GET /government-positions/historical-countries/:id/persons
   */
  @Get('historical-countries/:historicalCountryId/persons')
  async getPersonsByHistoricalCountryId(
    @Param('historicalCountryId') historicalCountryId: string,
  ): Promise<any[]> {
    return this.personService.findPersonsWithTenureInCountry({
      historicalCountryId,
    })
  }

  /**
   * 인물별 선거 후보 목록 — 재임에 당선 선거(ElectionCandidacy) 연결 시 선택용
   */
  @Get('tenures/election-candidacy-options')
  async getElectionCandidacyOptionsForTenure(
    @Query('personId') personId: string,
  ): Promise<any[]> {
    const id = personId?.trim()
    if (!id) return []
    const list = await this.personService.findElectionCandidaciesForTenureLink(id)
    return list.map(serializeBigInt)
  }

  /**
   * 관직 정의 목록 조회 (전역 단일 레벨)
   */
  @Public()
  @Get('definitions')
  async getDefinitions(
    @Query('countryId') countryId?: string,
    @Query('historicalCountryId') historicalCountryId?: string,
    /** 수정 중인 정의 — 적용 범위 하드컷보다 먼저 통과시켜 편집 중 선택이 유실되지 않게 한다 */
    @Query('includeId') includeId?: string,
    @Query('includeConstituents') includeConstituents?: string,
  ): Promise<any[]> {
    const list = await this.personService.findPositionDefinitions({
      countryId: countryId || undefined,
      historicalCountryId: historicalCountryId || undefined,
      includeIds: includeId ? [includeId] : undefined,
      includeConstituents: parseIncludeConstituentsFlag(includeConstituents),
    })
    return list.map(serializeBigInt)
  }

  /**
   * 직책 피커 전용 조회 — 정의(스코프 하드컷 + 사용 실적 주석) + 자유입력 직책명.
   *
   * ⚠️ 반드시 `@Get('definitions/:id')`보다 **위에** 선언할 것. 아래에 두면 id='picker'로 잡혀
   *    "관직 정의를 찾을 수 없습니다"가 난다.
   */
  @Public()
  @Get('definitions/picker')
  async getDefinitionsForPicker(
    @Query('countryId') countryId?: string,
    @Query('historicalCountryId') historicalCountryId?: string,
    @Query('includeId') includeId?: string,
  ): Promise<any> {
    const result = await this.personService.findPositionDefinitionsForPicker({
      countryId: countryId || undefined,
      historicalCountryId: historicalCountryId || undefined,
      includeIds: includeId ? [includeId] : undefined,
    })
    return serializeBigInt(result)
  }

  /**
   * 일반 정의(isGeneric=true)에 머물러 있는 미정규화 재임 목록 조회.
   * ⚠️ 반드시 `@Get('definitions/:id')`보다 위에 선언할 것.
   */
  @Public()
  @Get('definitions/unnormalized-tenures')
  async getUnnormalizedTenures(): Promise<any[]> {
    const list = await this.personService.findUnnormalizedPositionTenures()
    return list.map(serializeBigInt)
  }

  /**
   * 관직 정의 적용 범위 추가 — 이 정의를 특정 국가/정체 전용으로 만든다.
   * 스코프가 하나라도 붙으면 그 정의는 다른 국가의 피커에서 사라지므로,
   * 총리·대통령·국왕 같은 보편 칭호에는 붙이지 말 것.
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('definitions/:id/scopes')
  async addDefinitionScope(
    @Param('id') id: string,
    @Body() dto: CreateGovernmentPositionDefinitionScopeDto,
  ): Promise<any> {
    const scope = await this.personService.addPositionDefinitionScope({
      definitionId: id,
      countryId: dto.countryId ?? null,
      historicalCountryId: dto.historicalCountryId ?? null,
      localTitle: dto.localTitle ?? null,
      startEra: dto.startEra ?? null,
      startYear: dto.startYear ?? null,
      endEra: dto.endEra ?? null,
      endYear: dto.endYear ?? null,
      note: dto.note ?? null,
    })
    return serializeBigInt(scope)
  }

  /** 관직 정의 적용 범위 수정 (현지 표기·시대 창·비고) */
  @UseGuards(AuthGuard('jwt'))
  @Patch('definitions/scopes/:scopeId')
  async updateDefinitionScope(
    @Param('scopeId') scopeId: string,
    @Body() dto: UpdateGovernmentPositionDefinitionScopeDto,
  ): Promise<any> {
    const updated = await this.personService.updatePositionDefinitionScope(
      scopeId,
      dto,
    )
    return serializeBigInt(updated)
  }

  /** 관직 정의 적용 범위 삭제 — 전부 지우면 그 정의는 다시 전역이 된다. */
  @UseGuards(AuthGuard('jwt'))
  @Delete('definitions/scopes/:scopeId')
  async removeDefinitionScope(@Param('scopeId') scopeId: string): Promise<void> {
    await this.personService.removePositionDefinitionScope(scopeId)
  }

  /**
   * 중복 관직 정의를 대상 정본으로 통합 (재임·정체·조약 서명자·누락 스코프 일괄 이관 후 원본 삭제)
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('definitions/:id/merge')
  async mergeDefinition(
    @Param('id') id: string,
    @Body() dto: MergeGovernmentPositionDefinitionDto,
  ): Promise<any> {
    const merged = await this.personService.mergePositionDefinition(
      id,
      dto.targetDefinitionId,
    )
    return serializeBigInt(merged)
  }

  /**
   * 관직 정의 단건 조회
   */
  @Public()
  @Get('definitions/:id')
  async getDefinitionById(@Param('id') id: string): Promise<any> {
    const def = await this.personService.findPositionDefinitionById(id)
    return serializeBigInt(def)
  }

  /**
   * 관직 정의 생성
   *
   * 카탈로그는 계정 소유가 없는 전역 자원이라 소유권 검사는 불가하지만,
   * 인증 없이 누구나 전역 카탈로그를 바꿀 수 있던 상태는 막는다(읽기 3종은 공개 유지 —
   * 인물·국가 상세의 조회 경로가 비로그인에서도 열려 있음).
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('definitions')
  async createDefinition(
    @Body() dto: CreateGovernmentPositionDefinitionDto,
  ): Promise<any> {
    const def = await this.personService.createPositionDefinition(dto)
    return serializeBigInt(def)
  }

  /**
   * 관직 정의 수정
   */
  @UseGuards(AuthGuard('jwt'))
  @Put('definitions/:id')
  async updateDefinition(
    @Param('id') id: string,
    @Body() dto: UpdateGovernmentPositionDefinitionDto,
  ): Promise<any> {
    const def = await this.personService.updatePositionDefinition(id, dto)
    return serializeBigInt(def)
  }

  /**
   * 관직 정의 삭제
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('definitions/:id')
  async deleteDefinition(@Param('id') id: string): Promise<void> {
    await this.personService.deletePositionDefinition(id)
  }

  /**
   * 특정 수반 재임 하의 각료 목록 (행정부 한눈에 보기) — headTenureId로 Cabinet 조회 후 멤버 반환
   */
  @Get('tenures/by-parent/:parentTenureId')
  async getSubordinateTenures(@Param('parentTenureId') parentTenureId: string): Promise<any[]> {
    const list = await this.personService.findSubordinateTenures(parentTenureId)
    return list.map(serializeBigInt)
  }

  /**
   * 행정부(Cabinet) 목록 — 국가/역사적 국가별(수반 재임 소속 기준).
   * 계정으로 제한하지 않음 — 같은 국가 데이터는 워크스페이스에서 공유.
   */
  @Get('cabinets')
  async getCabinets(
    @Query('countryId') countryId?: string,
    @Query('historicalCountryId') historicalCountryId?: string,
    @Query('includeConstituents') includeConstituents?: string,
    @Query('search') search?: string,
    @Query('activeAtYear') activeAtYear?: string,
    @Query('currentOnly') currentOnly?: string,
    @Query('linkedOnly') linkedOnly?: string,
    @Query('take') take?: string,
  ): Promise<any[]> {
    const parsedActiveAtYear =
      activeAtYear != null && activeAtYear.trim() !== ''
        ? parseInt(activeAtYear, 10)
        : undefined
    const parsedTake =
      take != null && take.trim() !== '' ? parseInt(take, 10) : undefined
    const list = await this.personService.findCabinets({
      countryId,
      historicalCountryId,
      includeConstituents: parseIncludeConstituentsFlag(includeConstituents),
      search: search?.trim() || undefined,
      activeAtYear: Number.isFinite(parsedActiveAtYear)
        ? parsedActiveAtYear
        : undefined,
      currentOnly: parseIncludeConstituentsFlag(currentOnly),
      linkedOnly: parseIncludeConstituentsFlag(linkedOnly),
      take: Number.isFinite(parsedTake) ? parsedTake : undefined,
    })
    return list.map(serializeBigInt)
  }

  /**
   * 행정부 등록 — 수반 재임을 지정해 행정부 생성. 로그인 시 현재 계정 소유로 저장.
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('cabinets')
  async createCabinet(
    @Req() req: Request,
    @Body()
    body: CreateCabinetBody,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const cabinet = await this.personService.createCabinet(body, accountId)
    return serializeBigInt(cabinet)
  }

  /**
   * 수반 재임 ID로 행정부 1건 조회 (해당 수반이 수장인 행정부)
   */
  @Get('cabinets/by-head-tenure/:headTenureId')
  async getCabinetByHeadTenure(@Param('headTenureId') headTenureId: string): Promise<any | null> {
    const cabinet = await this.personService.findCabinetByHeadTenureId(headTenureId)
    return cabinet ? serializeBigInt(cabinet) : null
  }

  /**
   * 다른 나라 행정부와 묶기 — 검색 (로그인·excludeCabinetId 필수)
   */
  @UseGuards(AuthGuard('jwt'))
  @Get('cabinets/search-for-linkage')
  async searchCabinetsForLinkage(
    @Req() req: Request,
    @Query('excludeCabinetId') excludeCabinetId: string,
    @Query('q') q?: string,
    @Query('limit') limitStr?: string,
    @Query('countryId') countryId?: string,
    @Query('historicalCountryId') historicalCountryId?: string,
  ): Promise<any[]> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const ex = excludeCabinetId?.trim()
    if (!ex) return []
    const limit = Math.min(Math.max(parseInt(limitStr ?? '40', 10) || 40, 1), 100)
    const cid = countryId?.trim()
    const hid = historicalCountryId?.trim()
    const filter =
      cid || hid
        ? { countryId: cid || undefined, historicalCountryId: hid || undefined }
        : undefined
    const list = await this.personService.searchCabinetsForLinkage(
      accountId,
      q ?? '',
      ex,
      limit,
      filter,
    )
    return list.map(serializeBigInt)
  }

  /**
   * 사건을 축으로 묶인 행정부 목록 (다국 행정부 연결)
   */
  @Get('cabinets/by-linkage-event/:eventId')
  async getCabinetsByLinkageEventId(@Param('eventId') eventId: string): Promise<any[]> {
    const id = eventId?.trim()
    if (!id) return []
    const list = await this.personService.findCabinetsByLinkageEventId(id)
    return list.map(serializeBigInt)
  }

  /**
   * 행정부 단건 상세 조회 (전역 내각 카탈로그·직접 링크용, 워크스페이스 공유)
   */
  @Get('cabinets/:cabinetId')
  async getCabinetById(@Param('cabinetId') cabinetId: string): Promise<any> {
    const cabinet = await this.personService.findCabinetById(cabinetId)
    if (!cabinet) throw new NotFoundException('행정부를 찾을 수 없습니다.')
    return serializeBigInt(cabinet)
  }

  /**
   * 행정부 수정 (이름 등)
   */
  @UseGuards(AuthGuard('jwt'))
  @Patch('cabinets/:cabinetId')
  async updateCabinet(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
    @Body() body: UpdateCabinetBody,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const cabinet = await this.personService.updateCabinet(cabinetId, body, accountId)
    if (!cabinet) throw new NotFoundException('행정부를 찾을 수 없거나 수정 권한이 없습니다.')
    return serializeBigInt(cabinet)
  }

  /**
   * 행정부 삭제 — 소속 각료·수반 재임 포함 관련 데이터 모두 삭제.
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('cabinets/:cabinetId')
  async deleteCabinet(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
  ): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.deleteCabinet(cabinetId, accountId)
  }

  /**
   * 행정부 ID로 소속 각료(재임) 목록 (워크스페이스 공유 읽기)
   */
  @Get('cabinets/:cabinetId/tenures')
  async getTenuresByCabinetId(
    @Param('cabinetId') cabinetId: string,
  ): Promise<any[]> {
    const list = await this.personService.findTenuresByCabinetId(cabinetId)
    return list.map(serializeBigInt)
  }

  /**
   * 스마트 각료 자동 탐색 — 같은 국가·정체에서 내각 기간과 겹치는 장관·부처 재임 후보 조회
   */
  @Get('cabinets/:cabinetId/suggested-members')
  async getSuggestedCabinetMembers(
    @Param('cabinetId') cabinetId: string,
  ): Promise<any[]> {
    const list = await this.personService.findSuggestedCabinetMembers(cabinetId)
    return list.map(serializeBigInt)
  }

  /**
   * 행정부에 각료(재임) 편입 — 1건 또는 일괄 편입
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('cabinets/:cabinetId/members')
  async attachCabinetMembers(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
    @Body() body: AttachCabinetMembersBody,
  ): Promise<any[]> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const items =
      body.items && body.items.length > 0
        ? body.items
        : body.tenureId
          ? [
              {
                tenureId: body.tenureId,
                departmentId: body.departmentId ?? null,
                roleTitle: body.roleTitle ?? null,
              },
            ]
          : []
    if (items.length === 0) {
      throw new BadRequestException('편입할 재임(tenureId 또는 items)이 필요합니다.')
    }
    const list = await this.personService.attachCabinetMembers(
      cabinetId,
      items,
      accountId,
    )
    return list.map(serializeBigInt)
  }

  /**
   * 행정부에서 특정 각료(재임) 편입 해제 (재임 자체는 삭제하지 않음)
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('cabinets/:cabinetId/members/:tenureId')
  async detachCabinetMember(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
    @Param('tenureId') tenureId: string,
  ): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.detachCabinetMember(cabinetId, tenureId, accountId)
  }

  /**
   * 행정부 한눈에 보기 — 수반·각료·여당을 한 번에. (인물 상세의 "같은 행정부 동료" 표시용)
   * 비공개(계정 소유) 행정부는 소유 계정만 접근 가능 — 그 외에는 null.
   */
  @UseGuards(AuthGuard('jwt'))
  @Get('cabinets/:cabinetId/overview')
  async getCabinetOverview(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
  ): Promise<any | null> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const overview = await this.personService.findCabinetOverview(cabinetId, accountId)
    return overview ? serializeBigInt(overview) : null
  }

  /**
   * 같은 묶음에 속한 다른 행정부 목록 (행정부 단위 다국 연결, 워크스페이스 공유 읽기)
   */
  @Get('cabinets/:cabinetId/linked-cabinets')
  async getLinkedCabinets(
    @Param('cabinetId') cabinetId: string,
  ): Promise<any[]> {
    const list = await this.personService.findLinkedCabinets(cabinetId)
    return list.map(serializeBigInt)
  }

  /**
   * 다른 행정부와 같은 묶음으로 연결
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('cabinets/:cabinetId/link-with')
  async linkCabinetWithOther(
    @Req() req: Request,
    @Param('cabinetId') cabinetId: string,
    @Body() body: LinkCabinetWithOtherBody,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const other = body?.otherCabinetId?.trim()
    const eventId = body?.eventId?.trim()
    if (!other) throw new BadRequestException('otherCabinetId가 필요합니다.')
    if (!eventId) {
      throw new BadRequestException(
        '연결할 사건(eventId)이 필요합니다. 같은 국제 사건을 먼저 선택하세요.',
      )
    }
    const cabinet = await this.personService.linkCabinetWithOther(
      cabinetId,
      other,
      accountId,
      eventId,
    )
    return serializeBigInt(cabinet)
  }

  /**
   * 이 행정부만 묶음에서 제거
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('cabinets/:cabinetId/linkage')
  async leaveCabinetLinkage(@Req() req: Request, @Param('cabinetId') cabinetId: string): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.leaveCabinetLinkageGroup(cabinetId, accountId)
  }

  /**
   * 조직(만철, 관동군, 대만총독부 등) 역대 수장
   */
  @Get('organizations/:organizationId/heads')
  async getOrganizationHeads(@Param('organizationId') organizationId: string): Promise<any[]> {
    const list = await this.personService.findTenuresByOrganizationId(organizationId)
    return list.map(serializeBigInt)
  }

  /**
   * 국가원수/왕위 재임 기록 추가. 로그인 시 현재 계정 소유로 저장.
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('tenures')
  async addTenure(@Req() req: Request, @Body() dto: CreateGovernmentPositionTenureDto): Promise<any> {
    assertNoBcTenureDates(dto)
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.addGovernmentPositionTenure(dto, accountId)
    return serializeBigInt(result)
  }

  /**
   * 국가원수/왕위/공직/군직 재임 기록 수정 (PUT / PATCH 모두 지원)
   */
  @UseGuards(AuthGuard('jwt'))
  @Put('tenures/:id')
  async updateTenure(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: Partial<CreateGovernmentPositionTenureDto>,
  ): Promise<any> {
    assertNoBcTenureDates(dto)
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.updateGovernmentPositionTenure(id, dto, accountId)
    return serializeBigInt(result)
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch('tenures/:id')
  async patchTenure(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: Partial<CreateGovernmentPositionTenureDto>,
  ): Promise<any> {
    assertNoBcTenureDates(dto)
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.updateGovernmentPositionTenure(id, dto, accountId)
    return serializeBigInt(result)
  }

  /**
   * 국가원수/왕위 재임 기록 삭제
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('tenures/:id')
  async deleteTenure(@Req() req: Request, @Param('id') id: string): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.deleteGovernmentPositionTenure(id, accountId)
  }

  /** 재임 1건 + 업적 조회 (수장 비교 등 읽기 팝오버용) */
  @Get('tenures/:id/with-achievements')
  async getTenureWithAchievements(@Param('id') id: string): Promise<any> {
    return this.personService.getTenureWithAchievements(id)
  }

  /**
   * 재임 업적·한일 추가 (사건과 별도 개념, 재위 기간 중 한 일)
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('tenures/:tenureId/achievements')
  async addTenureAchievement(
    @Req() req: Request,
    @Param('tenureId') tenureId: string,
    @Body() dto: CreateTenureAchievementDto,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.createTenureAchievement(tenureId, dto, accountId)
    return serializeBigInt(result)
  }

  /**
   * 동일 사건(eventId)에 연결된 재임 업적 전부 — 다국 행정부에서 같은 사건을 엮었을 때 공유 목록
   */
  @Get('achievements/by-event/:eventId')
  async getTenureAchievementsByEventId(
    @Param('eventId') eventId: string,
  ): Promise<any[]> {
    const list = await this.personService.findTenureAchievementsByEventId(eventId)
    return list.map(serializeBigInt)
  }

  /**
   * 사건 페이지(연대표)에 표시할 업적 목록 (showOnEventsPage=true)
   */
  @Get('achievements/for-events-page')
  async getAchievementsForEventsPage(): Promise<any[]> {
    const list = await this.personService.findAchievementsForEventsPage()
    return list.map(serializeBigInt)
  }

  /**
   * 재임 업적 수정
   */
  @UseGuards(AuthGuard('jwt'))
  @Patch('tenures/:tenureId/achievements/:achievementId')
  async updateTenureAchievement(
    @Req() req: Request,
    @Param('tenureId') tenureId: string,
    @Param('achievementId') achievementId: string,
    @Body() dto: UpdateTenureAchievementDto,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.updateTenureAchievement(
      tenureId,
      achievementId,
      dto,
      accountId,
    )
    return serializeBigInt(result)
  }

  /**
   * 재임 업적 삭제
   */
  @UseGuards(AuthGuard('jwt'))
  @Delete('tenures/:tenureId/achievements/:achievementId')
  async deleteTenureAchievement(
    @Req() req: Request,
    @Param('tenureId') tenureId: string,
    @Param('achievementId') achievementId: string,
  ): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.deleteTenureAchievement(tenureId, achievementId, accountId)
  }

  /**
   * 수반 재임에 연호·시대명 추가 (일본 연호, 유럽식 재위 시대명 등)
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('tenures/:tenureId/regnal-eras')
  async addRegnalEra(
    @Req() req: Request,
    @Param('tenureId') tenureId: string,
    @Body() dto: CreateRegnalEraDto,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.createRegnalEra(tenureId, dto, accountId)
    return serializeBigInt(result)
  }

  @UseGuards(AuthGuard('jwt'))
  @Patch('regnal-eras/:id')
  async patchRegnalEra(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateRegnalEraDto,
  ): Promise<any> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    const result = await this.personService.updateRegnalEra(id, dto, accountId)
    return serializeBigInt(result)
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete('regnal-eras/:id')
  async deleteRegnalEra(@Req() req: Request, @Param('id') id: string): Promise<void> {
    const accountId = (req as any).user?.id ?? (req as any).user?.sub
    await this.personService.deleteRegnalEra(id, accountId)
  }
}
