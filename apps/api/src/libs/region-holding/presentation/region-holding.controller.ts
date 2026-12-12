import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'

import {
  type NormalizedHolding,
  type RegionBoundary,
  type RegionHoldingInput,
  type RegionHoldingKindValue,
  compareHoldings,
  findOverlap,
  normalizeBoundary,
  normalizeHolding,
} from '../domain/region-holding'

/** 권역 한 곳 — 경계가 있는 장소(REGION) */
export interface RegionDto {
  id: string
  name: string
  localName: string | null
  boundary: RegionBoundary | null
  boundaryNote: string | null
}

/** 권역 보유 한 줄 */
export interface RegionHoldingDto {
  id: string
  placeId: string
  placeName: string
  historicalCountryId: string
  historicalCountryName: string
  kind: RegionHoldingKindValue
  /** 음수 = 기원전 */
  startYear: number
  /** 이 해부터는 다음 주인 (null = 나라가 끝날 때까지) */
  endYear: number | null
  eventId: string | null
  eventTitle: string | null
  note: string | null
}

/** 분국 소속 — 지도가 분국을 상위 왕국과 같은 계열 색으로 칠하는 근거 */
export interface RegionPartitionDto {
  parentId: string
  parentName: string
  memberId: string
  memberName: string
  startYear: number | null
  endYear: number | null
}

/** 지도 영역 레이어 원천 — 한 번 받아 클라이언트에서 연도별로 자른다 */
export interface RegionAtlasDto {
  regions: RegionDto[]
  holdings: RegionHoldingDto[]
  partitions: RegionPartitionDto[]
}

export interface RegionHoldingBatchDto {
  items: RegionHoldingInput[]
}

export interface RegionBoundaryUpdateDto {
  boundary: RegionBoundary | null
  boundaryNote?: string | null
}

const HOLDING_INCLUDE = {
  place: { select: { name: true } },
  historicalCountry: { select: { name: true } },
  event: { select: { title: true } },
} as const

type HoldingRow = Prisma.RegionHoldingGetPayload<{ include: typeof HOLDING_INCLUDE }>

function toHoldingDto(row: HoldingRow): RegionHoldingDto {
  return {
    id: row.id,
    placeId: row.placeId,
    placeName: row.place.name,
    historicalCountryId: row.historicalCountryId,
    historicalCountryName: row.historicalCountry.name,
    kind: row.kind as RegionHoldingKindValue,
    startYear: row.startYear,
    endYear: row.endYear,
    eventId: row.eventId,
    eventTitle: row.event?.title ?? null,
    note: row.note,
  }
}

function toRegionDto(row: {
  id: string
  name: string
  localName: string | null
  boundary: Prisma.JsonValue | null
  boundaryNote: string | null
}): RegionDto {
  return {
    id: row.id,
    name: row.name,
    localName: row.localName,
    boundary: normalizeBoundary(row.boundary),
    boundaryNote: row.boundaryNote,
  }
}

const signedYear = (year: number | null, era: string | null): number | null =>
  year == null ? null : era === 'BC' ? -year : year

function requireValid(raw: unknown): NormalizedHolding {
  const holding = normalizeHolding(raw)
  if (!holding) {
    throw new BadRequestException(
      '권역·나라·시작 연도가 필요합니다. 끝 연도는 시작보다 늦어야 합니다(끝 = 다음 주인이 시작하는 해).',
    )
  }
  return holding
}

@ApiTags('region-holdings')
@Controller('region-holdings')
@UseGuards(AuthGuard('jwt'))
export class RegionHoldingController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 지도 영역 레이어 원천 — 경계가 있는 권역, 모든 보유 기록, 분국 소속.
   */
  @Get('atlas')
  async atlas(): Promise<RegionAtlasDto> {
    const [regions, holdings, memberships] = await Promise.all([
      this.prisma.place.findMany({
        where: { boundary: { not: Prisma.DbNull } },
        select: { id: true, name: true, localName: true, boundary: true, boundaryNote: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.regionHolding.findMany({ include: HOLDING_INCLUDE }),
      this.prisma.historicalCountryMembership.findMany({
        where: { role: 'PARTITION' },
        include: {
          historicalCountry: { select: { name: true } },
          memberCountry: { select: { name: true } },
        },
      }),
    ])
    return {
      regions: regions.map(toRegionDto),
      holdings: holdings.map(toHoldingDto).sort(compareHoldings),
      partitions: memberships.map((row) => ({
        parentId: row.historicalCountryId,
        parentName: row.historicalCountry.name,
        memberId: row.memberCountryId,
        memberName: row.memberCountry.name,
        startYear: signedYear(row.startYear, row.startEra),
        endYear: signedYear(row.endYear, row.endEra),
      })),
    }
  }

  /**
   * 보유 기록 목록 — 나라 또는 권역으로 거른다 (연도 순)
   */
  @Get()
  async list(
    @Query('historicalCountryId') historicalCountryId?: string,
    @Query('placeId') placeId?: string,
  ): Promise<RegionHoldingDto[]> {
    const rows = await this.prisma.regionHolding.findMany({
      where: {
        ...(historicalCountryId ? { historicalCountryId } : {}),
        ...(placeId ? { placeId } : {}),
      },
      include: HOLDING_INCLUDE,
    })
    return rows.map(toHoldingDto).sort(compareHoldings)
  }

  /**
   * 기록 여러 개 더하기 — 하나라도 틀리거나 같은 권역·형태로 기간이 겹치면 아무것도 저장하지 않는다
   */
  @Post()
  async createMany(@Body() body: RegionHoldingBatchDto): Promise<RegionHoldingDto[]> {
    const items = (body.items ?? []).map(requireValid)
    if (items.length === 0) throw new BadRequestException('더할 기록이 없습니다.')
    await this.assertReferences(items)
    await this.assertNoOverlap(items)
    const created = await this.prisma.$transaction(
      items.map((holding) =>
        this.prisma.regionHolding.create({ data: holding, include: HOLDING_INCLUDE }),
      ),
    )
    return created.map(toHoldingDto).sort(compareHoldings)
  }

  /**
   * 기록 고치기 — 통째로 바꾼다
   */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: RegionHoldingInput): Promise<RegionHoldingDto> {
    const existing = await this.prisma.regionHolding.findUnique({ where: { id }, select: { id: true } })
    if (!existing) throw new NotFoundException('기록을 찾을 수 없습니다.')
    const holding = requireValid(body)
    await this.assertReferences([holding])
    await this.assertNoOverlap([{ ...holding, id }])
    const row = await this.prisma.regionHolding.update({
      where: { id },
      data: holding,
      include: HOLDING_INCLUDE,
    })
    return toHoldingDto(row)
  }

  /**
   * 기록 지우기
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string): Promise<void> {
    await this.prisma.regionHolding.deleteMany({ where: { id } })
  }

  /**
   * 권역 경계 고치기 — null이면 경계를 지운다(지도에서 빠진다)
   */
  @Patch('regions/:placeId/boundary')
  async updateBoundary(
    @Param('placeId') placeId: string,
    @Body() body: RegionBoundaryUpdateDto,
  ): Promise<RegionDto> {
    const place = await this.prisma.place.findUnique({ where: { id: placeId }, select: { id: true } })
    if (!place) throw new NotFoundException('권역을 찾을 수 없습니다.')
    const boundary = body.boundary == null ? null : normalizeBoundary(body.boundary)
    if (body.boundary != null && !boundary) {
      throw new BadRequestException('경계는 3점 이상 다각형의 묶음(MULTI_POLYGON, [위도, 경도])이어야 합니다.')
    }
    const boundaryNote =
      typeof body.boundaryNote === 'string' && body.boundaryNote.trim()
        ? body.boundaryNote.trim().slice(0, 300)
        : null
    const row = await this.prisma.place.update({
      where: { id: placeId },
      data: {
        boundary: boundary ? (boundary as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        boundaryNote,
      },
      select: { id: true, name: true, localName: true, boundary: true, boundaryNote: true },
    })
    return toRegionDto(row)
  }

  private async assertReferences(items: NormalizedHolding[]): Promise<void> {
    const placeIds = [...new Set(items.map((item) => item.placeId))]
    const countryIds = [...new Set(items.map((item) => item.historicalCountryId))]
    const eventIds = [...new Set(items.map((item) => item.eventId).filter((id): id is string => !!id))]
    const [places, countries, events] = await Promise.all([
      this.prisma.place.count({ where: { id: { in: placeIds } } }),
      this.prisma.historicalCountry.count({ where: { id: { in: countryIds } } }),
      eventIds.length ? this.prisma.event.count({ where: { id: { in: eventIds } } }) : Promise.resolve(0),
    ])
    if (places !== placeIds.length) throw new BadRequestException('없는 권역이 있습니다.')
    if (countries !== countryIds.length) throw new BadRequestException('없는 나라가 있습니다.')
    if (events !== eventIds.length) throw new BadRequestException('없는 사건이 있습니다.')
  }

  private async assertNoOverlap(items: Array<NormalizedHolding & { id?: string }>): Promise<void> {
    const existing = await this.prisma.regionHolding.findMany({
      where: { placeId: { in: [...new Set(items.map((item) => item.placeId))] } },
      select: { id: true, placeId: true, kind: true, startYear: true, endYear: true },
    })
    const overlap = findOverlap(items, existing)
    if (!overlap) return
    const [incoming, other] = overlap
    const range = (span: { startYear: number; endYear: number | null }) =>
      `${span.startYear}~${span.endYear ?? ''}`
    throw new BadRequestException(
      `같은 권역에 같은 형태로 기간이 겹치는 기록이 있습니다 (${range(incoming)} ↔ ${range(other)}).`,
    )
  }
}
