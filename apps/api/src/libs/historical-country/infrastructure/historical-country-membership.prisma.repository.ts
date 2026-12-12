import { BadRequestException, ConflictException, Injectable } from '@nestjs/common'
import { PrismaService } from '@prisma/prisma.service'
import type {
  IHistoricalCountryMembershipRepository,
  HistoricalCountryMembershipRecord,
  CreateMembershipData,
  UpdateMembershipData,
} from '../domain/historical-country-membership.repository'
import {
  columnsToPoint,
  pointToColumns,
  pointToLegacyDateTime,
  type StructuredPoint,
} from '../../shared/structured-point'
import {
  structuredDateEndKey,
  structuredDateKey,
} from '../../person/domain/structured-date.util'

@Injectable()
export class HistoricalCountryMembershipPrismaRepository
  implements IHistoricalCountryMembershipRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async findManyByHistoricalCountryId(
    historicalCountryId: string,
  ): Promise<HistoricalCountryMembershipRecord[]> {
    return this.findManyByHistoricalCountryIds([historicalCountryId])
  }

  async findManyByHistoricalCountryIds(
    historicalCountryIds: string[],
  ): Promise<HistoricalCountryMembershipRecord[]> {
    if (historicalCountryIds.length === 0) return []
    const rows = await this.prisma.historicalCountryMembership.findMany({
      where: {
        OR: [
          { historicalCountryId: { in: historicalCountryIds } },
          { memberCountryId: { in: historicalCountryIds } },
        ],
      },
      include: {
        historicalCountry: { select: { id: true, name: true } },
        memberCountry: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => this.toRecord(r))
  }

  async findManyByMemberCountryId(
    memberCountryId: string,
  ): Promise<HistoricalCountryMembershipRecord[]> {
    const rows = await this.prisma.historicalCountryMembership.findMany({
      where: { memberCountryId },
      include: {
        historicalCountry: { select: { id: true, name: true } },
        memberCountry: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => this.toRecord(r))
  }

  async findById(id: string): Promise<HistoricalCountryMembershipRecord | null> {
    const row = await this.prisma.historicalCountryMembership.findUnique({
      where: { id },
      include: {
        historicalCountry: { select: { id: true, name: true } },
        memberCountry: { select: { id: true, name: true } },
      },
    })
    return row ? this.toRecord(row) : null
  }

  private assertValidMembershipPeriod(
    start: StructuredPoint | null | undefined,
    end: StructuredPoint | null | undefined,
  ): void {
    if (!start || !end) return
    const startKey = structuredDateKey(start.era, start.year, start.month, start.day)
    const endKey = structuredDateEndKey(end.era ?? start.era, end.year, end.month, end.day)
    if (startKey != null && endKey != null && startKey > endKey) {
      throw new BadRequestException(
        '소속 종료 시점이 소속 시작 시점보다 앞설 수 없습니다.',
      )
    }
  }

  private async assertNoMembershipCycle(
    historicalCountryId: string,
    memberCountryId: string,
  ): Promise<void> {
    if (historicalCountryId === memberCountryId) {
      throw new BadRequestException(
        '자기 자신을 소속·구성 관계로 지정할 수 없습니다.',
      )
    }
    const queue = [memberCountryId]
    const visited = new Set<string>()
    while (queue.length > 0) {
      const current = queue.shift()!
      if (current === historicalCountryId) {
        throw new BadRequestException(
          '상위·하위 소속 관계가 순환(Cycle)합니다. 소속 방향을 확인해 주세요.',
        )
      }
      if (visited.has(current)) continue
      visited.add(current)
      const nextRows = await this.prisma.historicalCountryMembership.findMany({
        where: { historicalCountryId: current },
        select: { memberCountryId: true },
      })
      for (const row of nextRows) {
        if (!visited.has(row.memberCountryId)) {
          queue.push(row.memberCountryId)
        }
      }
    }
  }

  /**
   * 같은 상위·하위·역할의 소속이 **기간이 겹치게** 이미 있으면 막는다.
   * 분국처럼 나뉘었다 합쳐지기를 되풀이한 관계는 시기마다 줄을 따로 두므로, 겹치지 않으면 허용한다.
   * 기간을 모르는 쪽(시작·끝 비움)은 끝없이 열린 것으로 본다 — 겹친다고 판단한다.
   */
  private async assertNoOverlappingMembership(
    target: {
      historicalCountryId: string
      memberCountryId: string
      role: string
      start?: StructuredPoint | null
      end?: StructuredPoint | null
    },
    excludeId?: string,
  ): Promise<void> {
    const siblings = await this.prisma.historicalCountryMembership.findMany({
      where: {
        historicalCountryId: target.historicalCountryId,
        memberCountryId: target.memberCountryId,
        role: target.role as never,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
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
      },
    })
    const range = (
      start: { era?: string | null; year?: number | null; month?: number | null; day?: number | null } | null | undefined,
      end: { era?: string | null; year?: number | null; month?: number | null; day?: number | null } | null | undefined,
    ) => ({
      from:
        structuredDateKey(start?.era, start?.year, start?.month, start?.day) ??
        Number.NEGATIVE_INFINITY,
      to:
        structuredDateEndKey(end?.era ?? start?.era, end?.year, end?.month, end?.day) ??
        Number.POSITIVE_INFINITY,
    })
    const own = range(target.start, target.end)
    const clash = (siblings ?? []).some((row) => {
      const other = range(
        { era: row.startEra, year: row.startYear, month: row.startMonth, day: row.startDay },
        { era: row.endEra, year: row.endYear, month: row.endMonth, day: row.endDay },
      )
      // 끝 해에 다음 줄이 시작하는 것(511~555 / 555~)은 겹침이 아니다 — 연 단위 기록이 맞닿는 흔한 모양
      return own.from < other.to && other.from < own.to && !touchesAtYear(own, other)
    })
    if (clash) {
      throw new ConflictException(
        '같은 기간에 겹치는 소속 관계가 이미 있습니다. 나뉘었다 합쳐진 시기는 기간이 겹치지 않게 따로 적어 주세요.',
      )
    }
  }

  async create(data: CreateMembershipData): Promise<HistoricalCountryMembershipRecord> {
    this.assertValidMembershipPeriod(data.start, data.end)
    await this.assertNoMembershipCycle(data.historicalCountryId, data.memberCountryId)
    await this.assertNoOverlappingMembership(data)
    const row = await this.prisma.historicalCountryMembership.create({
      data: {
        historicalCountryId: data.historicalCountryId,
        memberCountryId: data.memberCountryId,
        role: data.role,
        isLeadingMember: data.isLeadingMember ?? undefined,
        ...pointColumns('start', data.start ?? null),
        ...pointColumns('end', data.end ?? null),
      },
      include: {
        historicalCountry: { select: { id: true, name: true } },
        memberCountry: { select: { id: true, name: true } },
      },
    })
    return this.toRecord(row)
  }

  async update(
    id: string,
    data: UpdateMembershipData,
  ): Promise<HistoricalCountryMembershipRecord> {
    if (data.start !== undefined || data.end !== undefined || data.role !== undefined) {
      const existing = await this.findById(id)
      if (existing) {
        const nextStart = data.start !== undefined ? data.start : existing.start
        const nextEnd = data.end !== undefined ? data.end : existing.end
        this.assertValidMembershipPeriod(nextStart, nextEnd)
        await this.assertNoOverlappingMembership(
          {
            historicalCountryId: existing.historicalCountryId,
            memberCountryId: existing.memberCountryId,
            role: data.role ?? existing.role,
            start: nextStart,
            end: nextEnd,
          },
          id,
        )
      }
    }
    const row = await this.prisma.historicalCountryMembership.update({
      where: { id },
      data: {
        ...(data.role !== undefined && { role: data.role }),
        ...(data.isLeadingMember !== undefined && { isLeadingMember: data.isLeadingMember }),
        ...(data.start !== undefined && pointColumns('start', data.start)),
        ...(data.end !== undefined && pointColumns('end', data.end)),
      },
      include: {
        historicalCountry: { select: { id: true, name: true } },
        memberCountry: { select: { id: true, name: true } },
      },
    })
    return this.toRecord(row)
  }

  async delete(id: string): Promise<void> {
    await this.prisma.historicalCountryMembership.delete({ where: { id } })
  }

  private toRecord(row: {
    id: string
    historicalCountryId: string
    memberCountryId: string
    role: string
    isLeadingMember: boolean | null
    membershipStartDate: Date | null
    membershipEndDate: Date | null
    startEra: 'BC' | 'AD' | null
    startYear: number | null
    startMonth: number | null
    startDay: number | null
    endEra: 'BC' | 'AD' | null
    endYear: number | null
    endMonth: number | null
    endDay: number | null
    historicalCountry: { name: string }
    memberCountry: { name: string }
    createdAt: Date
    updatedAt: Date
  }): HistoricalCountryMembershipRecord {
    return {
      id: row.id,
      historicalCountryId: row.historicalCountryId,
      memberCountryId: row.memberCountryId,
      role: row.role as HistoricalCountryMembershipRecord['role'],
      isLeadingMember: row.isLeadingMember,
      start: columnsToPoint({
        era: row.startEra,
        year: row.startYear,
        month: row.startMonth,
        day: row.startDay,
      }),
      end: columnsToPoint({
        era: row.endEra,
        year: row.endYear,
        month: row.endMonth,
        day: row.endDay,
      }),
      membershipStartDate: row.membershipStartDate,
      membershipEndDate: row.membershipEndDate,
      parentName: row.historicalCountry.name,
      memberName: row.memberCountry.name,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
}

/**
 * 두 기간이 연도 경계에서만 맞닿았나 — 한쪽의 끝 연도와 다른 쪽의 시작 연도가 같고 월·일을 모를 때.
 * 비교 키는 부호 연 × 10000 + 월 × 100 + 일이다.
 */
function touchesAtYear(
  left: { from: number; to: number },
  right: { from: number; to: number },
): boolean {
  const yearOf = (key: number) => Math.floor(key / 10000)
  const isYearEnd = (key: number) => Number.isFinite(key) && key % 10000 === 1231
  const isYearStart = (key: number) => Number.isFinite(key) && key % 10000 === 101
  const touches = (earlier: { to: number }, later: { from: number }) =>
    isYearEnd(earlier.to) && isYearStart(later.from) && yearOf(earlier.to) === yearOf(later.from)
  return touches(left, right) || touches(right, left)
}

/**
 * 시점 → 저장 칼럼. 구조화 5칸 + 하위 호환 DATETIME 사본(AD 1000+ 완전 날짜만, 그 밖은 NULL).
 */
function pointColumns(prefix: 'start' | 'end', point: StructuredPoint | null) {
  const columns = pointToColumns(point)
  const legacy = pointToLegacyDateTime(point)
  return prefix === 'start'
    ? {
        startEra: columns.era,
        startYear: columns.year,
        startMonth: columns.month,
        startDay: columns.day,
        startPrecision: columns.precision,
        membershipStartDate: legacy,
      }
    : {
        endEra: columns.era,
        endYear: columns.year,
        endMonth: columns.month,
        endDay: columns.day,
        endPrecision: columns.precision,
        membershipEndDate: legacy,
      }
}
