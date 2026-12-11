import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { AuthGuard } from '@nestjs/passport'
import { PrismaService } from '@prisma/prisma.service'

import { signedYearOf } from '../domain/ethnicity-presence'

export type EthnicityResponseDto = {
  id: string
  name: string
  nameLocal: string | null
  description: string | null
  thumbnailUrl: string | null
  parentId: string | null
  /** 언어 계통 (예: 인도유럽어족 › 게르만어파) */
  languageFamily: string | null
  /** 이후 — 동화·소멸·후손 민족 */
  legacyNote: string | null
  parent?: { id: string; name: string } | null
  /** 전체 목록에서만 — 하위 민족 수 */
  childCount?: number
  /** 전체 목록에서만 — 연결된 현대 국가 수 */
  countryCount?: number
  /** 전체 목록에서만 — 연결된 역사 국가 수 */
  historicalCountryCount?: number
  /** 전체 목록에서만 — 기원·이동 기록 수 */
  presenceCount?: number
  /** 전체 목록에서만 — 활동 시기(기록·이어진 역사 국가 연도 중 가장 이른·늦은 해, 음수 = 기원전) */
  spanStartYear?: number | null
  spanEndYear?: number | null
  createdAt: string
  updatedAt: string
}

/** 민족에 연결된 나라 — 상세 패널의 '연결된 나라' */
export interface EthnicityLinkedCountryDto {
  id: string
  name: string
  /** '481–843' 같은 존속기간 — 현대 국가는 null */
  periodLabel: string | null
  /** 지도용 위치 — 없으면 null */
  latitude: number | null
  longitude: number | null
  /** 부호 있는 연도(음수 = 기원전) — 지도 연대 막대용, 현대 국가는 null */
  startYear: number | null
  endYear: number | null
  /** 역사 국가의 성격 — STATE/REGIME/PERIOD/PEOPLE, 현대 국가는 null */
  entityKind: string | null
}

export interface EthnicityLinksResponseDto {
  countries: EthnicityLinkedCountryDto[]
  historicalCountries: EthnicityLinkedCountryDto[]
}

/** 민족 쪽에서 나라를 잇거나 끊는다 — 나라 쪽의 다른 민족 연결은 그대로 둔다 */
export interface EthnicityLinksChangeDto {
  countryIds?: string[]
  historicalCountryIds?: string[]
}

function decimalToNumber(value: { toString(): string } | null): number | null {
  if (value == null) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

/** 활동 시기 — 연도가 하나도 없으면 null */
export function activitySpanOf(periods: Array<{ startYear: number | null; endYear: number | null }>): {
  spanStartYear: number | null
  spanEndYear: number | null
} {
  const years = periods.flatMap((period) => [period.startYear, period.endYear]).filter(
    (year): year is number => year != null,
  )
  if (years.length === 0) return { spanStartYear: null, spanEndYear: null }
  return { spanStartYear: Math.min(...years), spanEndYear: Math.max(...years) }
}

function yearText(year: number | null, era: string | null): string | null {
  if (year == null) return null
  return era === 'BC' ? `기원전 ${year}` : String(year)
}

function periodLabelOf(row: {
  startYear: number | null
  startEra: string | null
  endYear: number | null
  endEra: string | null
}): string | null {
  const start = yearText(row.startYear, row.startEra)
  const end = yearText(row.endYear, row.endEra)
  if (!start && !end) return null
  return `${start ?? '?'}–${end ?? ''}`
}

export type CreateEthnicityDto = {
  name: string
  nameLocal?: string | null
  description?: string | null
  thumbnailUrl?: string | null
  parentId?: string | null
  languageFamily?: string | null
  legacyNote?: string | null
}

export type UpdateEthnicityDto = {
  name?: string
  nameLocal?: string | null
  description?: string | null
  thumbnailUrl?: string | null
  parentId?: string | null
  languageFamily?: string | null
  legacyNote?: string | null
}

function toResponse(row: {
  id: string
  name: string
  nameLocal: string | null
  description: string | null
  thumbnailUrl: string | null
  parentId: string | null
  languageFamily: string | null
  legacyNote: string | null
  createdAt: Date
  updatedAt: Date
  parent?: { id: string; name: string } | null
  _count?: { children: number; countries: number; historicalCountries: number; presences: number }
}): EthnicityResponseDto {
  return {
    ...(row._count && {
      childCount: row._count.children,
      countryCount: row._count.countries,
      historicalCountryCount: row._count.historicalCountries,
      presenceCount: row._count.presences,
    }),
    id: row.id,
    name: row.name,
    nameLocal: row.nameLocal ?? null,
    description: row.description ?? null,
    thumbnailUrl: row.thumbnailUrl ?? null,
    parentId: row.parentId ?? null,
    languageFamily: row.languageFamily ?? null,
    legacyNote: row.legacyNote ?? null,
    parent: row.parent ? { id: row.parent.id, name: row.parent.name } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export interface SetCountryEthnicitiesBody {
  ethnicityIds: string[]
}

export interface SetHistoricalCountryEthnicitiesBody {
  ethnicityIds: string[]
}

@ApiTags('ethnicities')
@Controller('ethnicities')
@UseGuards(AuthGuard('jwt'))
export class EthnicityController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 전체 민족 목록 (선택: countryId 또는 historicalCountryId로 해당 국가 구성 민족만)
   */
  @Get()
  async getAll(
    @Query('countryId') countryId?: string,
    @Query('historicalCountryId') historicalCountryId?: string,
  ): Promise<EthnicityResponseDto[]> {
    if (countryId) {
      const country = await this.prisma.country.findUnique({
        where: { id: countryId },
        include: { ethnicities: { include: { parent: { select: { id: true, name: true } } } } },
      })
      if (!country) return []
      return country.ethnicities.map((e) => toResponse({ ...e, parent: e.parent ?? null }))
    }
    if (historicalCountryId) {
      const hist = await this.prisma.historicalCountry.findUnique({
        where: { id: historicalCountryId },
        include: { ethnicities: { include: { parent: { select: { id: true, name: true } } } } },
      })
      if (!hist) return []
      return hist.ethnicities.map((e) => toResponse({ ...e, parent: e.parent ?? null }))
    }
    const list = await this.prisma.ethnicity.findMany({
      orderBy: { name: 'asc' },
      include: {
        parent: { select: { id: true, name: true } },
        _count: { select: { children: true, countries: true, historicalCountries: true, presences: true } },
        presences: { select: { startYear: true, endYear: true } },
        historicalCountries: { select: { startYear: true, startEra: true, endYear: true, endEra: true } },
      },
    })
    return list.map(({ presences, historicalCountries, ...row }) => ({
      ...toResponse({ ...row, parent: row.parent ?? null }),
      ...activitySpanOf([
        ...presences,
        ...historicalCountries.map((country) => ({
          startYear: signedYearOf(country.startYear, country.startEra),
          endYear: signedYearOf(country.endYear, country.endEra),
        })),
      ]),
    }))
  }

  /**
   * 현대 국가에 연결된 민족 ID 목록 설정 (덮어쓰기)
   */
  @Put('country/:countryId')
  async setCountryEthnicities(
    @Param('countryId') countryId: string,
    @Body() body: SetCountryEthnicitiesBody,
  ): Promise<EthnicityResponseDto[]> {
    const country = await this.prisma.country.findUnique({ where: { id: countryId } })
    if (!country) throw new NotFoundException(`Country with id ${countryId} not found`)
    await this.prisma.country.update({
      where: { id: countryId },
      data: {
        ethnicities: {
          set: (body.ethnicityIds ?? []).map((id) => ({ id })),
        },
      },
    })
    const updated = await this.prisma.country.findUnique({
      where: { id: countryId },
      include: { ethnicities: { include: { parent: { select: { id: true, name: true } } } } },
    })
    return (updated?.ethnicities ?? []).map((e) => toResponse({ ...e, parent: e.parent ?? null }))
  }

  /**
   * 역사적 국가에 연결된 민족 ID 목록 설정 (덮어쓰기)
   */
  @Put('historical-country/:historicalCountryId')
  async setHistoricalCountryEthnicities(
    @Param('historicalCountryId') historicalCountryId: string,
    @Body() body: SetHistoricalCountryEthnicitiesBody,
  ): Promise<EthnicityResponseDto[]> {
    const hist = await this.prisma.historicalCountry.findUnique({
      where: { id: historicalCountryId },
    })
    if (!hist) throw new NotFoundException(`Historical country with id ${historicalCountryId} not found`)
    await this.prisma.historicalCountry.update({
      where: { id: historicalCountryId },
      data: {
        ethnicities: {
          set: (body.ethnicityIds ?? []).map((id) => ({ id })),
        },
      },
    })
    const updated = await this.prisma.historicalCountry.findUnique({
      where: { id: historicalCountryId },
      include: { ethnicities: { include: { parent: { select: { id: true, name: true } } } } },
    })
    return (updated?.ethnicities ?? []).map((e) => toResponse({ ...e, parent: e.parent ?? null }))
  }

  /**
   * 이 민족에 연결된 현대·역사 국가
   */
  @Get(':id/links')
  async getLinks(@Param('id') id: string): Promise<EthnicityLinksResponseDto> {
    const row = await this.prisma.ethnicity.findUnique({
      where: { id },
      select: {
        countries: {
          select: { id: true, name: true, latitude: true, longitude: true },
          orderBy: { name: 'asc' },
        },
        historicalCountries: {
          select: {
            id: true,
            name: true,
            startYear: true,
            startEra: true,
            endYear: true,
            endEra: true,
            latitude: true,
            longitude: true,
            entityKind: true,
          },
          orderBy: { startYear: 'asc' },
        },
      },
    })
    if (!row) throw new NotFoundException(`Ethnicity with id ${id} not found`)
    return {
      countries: row.countries.map((country) => ({
        id: country.id,
        name: country.name,
        periodLabel: null,
        latitude: decimalToNumber(country.latitude),
        longitude: decimalToNumber(country.longitude),
        startYear: null,
        endYear: null,
        entityKind: null,
      })),
      historicalCountries: row.historicalCountries
        .map((country) => ({
          id: country.id,
          name: country.name,
          periodLabel: periodLabelOf(country),
          latitude: decimalToNumber(country.latitude),
          longitude: decimalToNumber(country.longitude),
          startYear: signedYearOf(country.startYear, country.startEra),
          endYear: signedYearOf(country.endYear, country.endEra),
          entityKind: country.entityKind ?? null,
        }))
        .sort((left, right) => (left.startYear ?? Infinity) - (right.startYear ?? Infinity)),
    }
  }

  /**
   * 나라 잇기 — 민족 쪽에서 더한다(나라의 다른 민족 연결은 그대로)
   */
  @Post(':id/links')
  async connectLinks(
    @Param('id') id: string,
    @Body() body: EthnicityLinksChangeDto,
  ): Promise<EthnicityLinksResponseDto> {
    await this.changeLinks(id, body, 'connect')
    return this.getLinks(id)
  }

  /**
   * 나라 끊기 — 민족 쪽에서 뺀다
   */
  @Post(':id/links/remove')
  async disconnectLinks(
    @Param('id') id: string,
    @Body() body: EthnicityLinksChangeDto,
  ): Promise<EthnicityLinksResponseDto> {
    await this.changeLinks(id, body, 'disconnect')
    return this.getLinks(id)
  }

  private async changeLinks(
    id: string,
    body: EthnicityLinksChangeDto,
    mode: 'connect' | 'disconnect',
  ): Promise<void> {
    const existing = await this.prisma.ethnicity.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw new NotFoundException(`Ethnicity with id ${id} not found`)
    const countryIds = [...new Set(body.countryIds ?? [])].filter(Boolean)
    const historicalCountryIds = [...new Set(body.historicalCountryIds ?? [])].filter(Boolean)
    if (countryIds.length === 0 && historicalCountryIds.length === 0) return
    await this.prisma.ethnicity.update({
      where: { id },
      data: {
        ...(countryIds.length > 0 && {
          countries: { [mode]: countryIds.map((countryId) => ({ id: countryId })) },
        }),
        ...(historicalCountryIds.length > 0 && {
          historicalCountries: { [mode]: historicalCountryIds.map((countryId) => ({ id: countryId })) },
        }),
      },
    })
  }

  /**
   * 단건 조회
   */
  @Get(':id')
  async getById(@Param('id') id: string): Promise<EthnicityResponseDto | null> {
    const row = await this.prisma.ethnicity.findUnique({
      where: { id },
      include: { parent: { select: { id: true, name: true } } },
    })
    return row ? toResponse({ ...row, parent: row.parent ?? null }) : null
  }

  /**
   * 민족 생성
   */
  @Post()
  async create(@Body() body: CreateEthnicityDto): Promise<EthnicityResponseDto> {
    const row = await this.prisma.ethnicity.create({
      data: {
        name: body.name,
        nameLocal: body.nameLocal ?? undefined,
        description: body.description ?? undefined,
        thumbnailUrl: body.thumbnailUrl ?? undefined,
        parentId: body.parentId ?? undefined,
        languageFamily: body.languageFamily?.trim() || undefined,
        legacyNote: body.legacyNote?.trim() || undefined,
      },
      include: { parent: { select: { id: true, name: true } } },
    })
    return toResponse({ ...row, parent: row.parent ?? null })
  }

  /**
   * 민족 수정
   */
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateEthnicityDto,
  ): Promise<EthnicityResponseDto> {
    const existing = await this.prisma.ethnicity.findUnique({ where: { id } })
    if (!existing) throw new NotFoundException(`Ethnicity with id ${id} not found`)
    const row = await this.prisma.ethnicity.update({
      where: { id },
      data: {
        ...(body.name != null && { name: body.name }),
        ...(body.nameLocal !== undefined && { nameLocal: body.nameLocal }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.thumbnailUrl !== undefined && { thumbnailUrl: body.thumbnailUrl }),
        ...(body.parentId !== undefined && { parentId: body.parentId }),
        ...(body.languageFamily !== undefined && { languageFamily: body.languageFamily?.trim() || null }),
        ...(body.legacyNote !== undefined && { legacyNote: body.legacyNote?.trim() || null }),
      },
      include: { parent: { select: { id: true, name: true } } },
    })
    return toResponse({ ...row, parent: row.parent ?? null })
  }

  /**
   * 민족 삭제
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string): Promise<void> {
    await this.prisma.ethnicity.delete({ where: { id } })
  }
}
