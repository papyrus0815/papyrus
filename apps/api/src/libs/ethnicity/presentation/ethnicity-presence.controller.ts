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
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'

import {
  comparePresences,
  type EthnicityPresenceInput,
  type EthnicityPresenceKindValue,
  normalizePresence,
  type NormalizedPresence,
} from '../domain/ethnicity-presence'

/** 민족 분포·이동 기록 — 기원지·거주지·이동·정착 */
export interface EthnicityPresenceDto {
  id: string
  ethnicityId: string
  kind: EthnicityPresenceKindValue
  /** 음수 = 기원전 */
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: number | null
  longitude: number | null
  radiusKm: number | null
  /** [[lat, lng], ...] — 이동 경로 */
  path: Array<[number, number]> | null
  note: string | null
}

export interface EthnicityPresenceBatchDto {
  items: EthnicityPresenceInput[]
}

const toNumber = (value: { toString(): string } | null): number | null => {
  if (value == null) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

function toPresenceDto(row: {
  id: string
  ethnicityId: string
  kind: string
  startYear: number | null
  endYear: number | null
  regionLabel: string
  latitude: { toString(): string } | null
  longitude: { toString(): string } | null
  radiusKm: number | null
  path: Prisma.JsonValue | null
  note: string | null
}): EthnicityPresenceDto {
  return {
    id: row.id,
    ethnicityId: row.ethnicityId,
    kind: row.kind as EthnicityPresenceKindValue,
    startYear: row.startYear,
    endYear: row.endYear,
    regionLabel: row.regionLabel,
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    radiusKm: row.radiusKm,
    path: Array.isArray(row.path) ? (row.path as Array<[number, number]>) : null,
    note: row.note,
  }
}

function toPrismaData(presence: NormalizedPresence) {
  return {
    kind: presence.kind,
    startYear: presence.startYear,
    endYear: presence.endYear,
    regionLabel: presence.regionLabel,
    latitude: presence.latitude,
    longitude: presence.longitude,
    radiusKm: presence.radiusKm,
    path: presence.path ?? Prisma.DbNull,
    note: presence.note,
  }
}

function requireValid(raw: unknown): NormalizedPresence {
  const presence = normalizePresence(raw)
  if (!presence) {
    throw new BadRequestException(
      '종류·지역 이름과 위치가 필요합니다 — 이동은 2점 이상의 경로, 나머지는 중심점(위도·경도).',
    )
  }
  return presence
}

@ApiTags('ethnicities')
@Controller('ethnicities')
@UseGuards(AuthGuard('jwt'))
export class EthnicityPresenceController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 민족의 기원지·거주지·이동·정착 기록 (연도 순)
   */
  @Get(':id/presences')
  async list(@Param('id') id: string): Promise<EthnicityPresenceDto[]> {
    const rows = await this.prisma.ethnicityPresence.findMany({ where: { ethnicityId: id } })
    return rows.map(toPresenceDto).sort(comparePresences)
  }

  /**
   * 기록 여러 개 더하기 (사람 입력 1개, AI 초안 여러 개) — 하나라도 틀리면 아무것도 저장하지 않는다
   */
  @Post(':id/presences')
  async createMany(
    @Param('id') id: string,
    @Body() body: EthnicityPresenceBatchDto,
  ): Promise<EthnicityPresenceDto[]> {
    const ethnicity = await this.prisma.ethnicity.findUnique({ where: { id }, select: { id: true } })
    if (!ethnicity) throw new NotFoundException('민족을 찾을 수 없습니다.')
    const items = (body.items ?? []).map(requireValid)
    if (items.length === 0) throw new BadRequestException('더할 기록이 없습니다.')
    const lastOrder = await this.prisma.ethnicityPresence.aggregate({
      where: { ethnicityId: id },
      _max: { sortOrder: true },
    })
    const baseOrder = (lastOrder._max.sortOrder ?? -1) + 1
    await this.prisma.$transaction(
      items.map((presence, index) =>
        this.prisma.ethnicityPresence.create({
          data: { ...toPrismaData(presence), ethnicityId: id, sortOrder: baseOrder + index },
        }),
      ),
    )
    return this.list(id)
  }

  /**
   * 기록 고치기 — 통째로 바꾼다
   */
  @Patch('presences/:presenceId')
  async update(
    @Param('presenceId') presenceId: string,
    @Body() body: EthnicityPresenceInput,
  ): Promise<EthnicityPresenceDto> {
    const existing = await this.prisma.ethnicityPresence.findUnique({ where: { id: presenceId } })
    if (!existing) throw new NotFoundException('기록을 찾을 수 없습니다.')
    const row = await this.prisma.ethnicityPresence.update({
      where: { id: presenceId },
      data: toPrismaData(requireValid(body)),
    })
    return toPresenceDto(row)
  }

  /**
   * 기록 지우기
   */
  @Delete('presences/:presenceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('presenceId') presenceId: string): Promise<void> {
    await this.prisma.ethnicityPresence.deleteMany({ where: { id: presenceId } })
  }
}
