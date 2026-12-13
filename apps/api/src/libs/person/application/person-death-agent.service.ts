/**
 * 죽음에 관여한 쪽(PersonDeathAgent) — 피살자의 가해자 목록 읽기·동기화.
 *
 * 소유권은 연보·경력과 같은 정책: 행위자가 없으면 401, 피살자 인물이 없으면 404, 남의 인물이면 403.
 * 동기화는 목록 통째 교체(진영 투입 병기와 같은 방식) — 화면이 순서까지 쥐고 있다.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PrismaService } from '@prisma/prisma.service'

import { requireActorId } from '../../shared/actor-context'
import type {
  DeathAgentRoleDto,
  PersonCausedDeathView,
  PersonDeathAgentInputDto,
  PersonDeathAgentsResponse,
  PersonDeathAgentView,
} from '../presentation/dto/person-death-agent.dto'

const PERSON_REF_SELECT = {
  id: true,
  name: true,
  surname: true,
  middleName: true,
  nameDisplayOrder: true,
  country: { select: { defaultNameDisplayOrder: true } },
} as const

const blankToNull = (text: string | null | undefined): string | null => {
  const trimmed = text?.trim()
  return trimmed ? trimmed : null
}

@Injectable()
export class PersonDeathAgentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(personId: string): Promise<PersonDeathAgentsResponse> {
    const exists = await this.prisma.person.findUnique({ where: { id: personId }, select: { id: true } })
    if (!exists) throw new NotFoundException('인물을 찾을 수 없습니다.')

    const [victimRows, agentRows] = await Promise.all([
      this.prisma.personDeathAgent.findMany({
        where: { victimId: personId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          role: true,
          agentLabel: true,
          note: true,
          sortOrder: true,
          agentPerson: { select: PERSON_REF_SELECT },
          agentOrganization: { select: { id: true, name: true } },
          event: { select: { id: true, title: true } },
        },
      }),
      this.prisma.personDeathAgent.findMany({
        where: { agentPersonId: personId },
        orderBy: [{ createdAt: 'asc' }],
        select: {
          id: true,
          role: true,
          note: true,
          event: { select: { id: true, title: true } },
          victim: {
            select: {
              ...PERSON_REF_SELECT,
              deathDate: true,
              deathDatePrecision: true,
              deathEra: true,
              deathType: true,
            },
          },
        },
      }),
    ])

    const asVictim: PersonDeathAgentView[] = victimRows.map((row) => ({
      id: row.id,
      role: row.role as DeathAgentRoleDto,
      agentPerson: row.agentPerson ?? null,
      agentOrganization: row.agentOrganization ?? null,
      agentLabel: row.agentLabel ?? null,
      event: row.event ?? null,
      note: row.note ?? null,
      sortOrder: row.sortOrder,
    }))
    const asAgent: PersonCausedDeathView[] = agentRows
      .map((row) => ({
        id: row.id,
        role: row.role as DeathAgentRoleDto,
        victim: {
          ...row.victim,
          deathDate: row.victim.deathDate ? row.victim.deathDate.toISOString() : null,
          deathDatePrecision: row.victim.deathDatePrecision ?? null,
          deathEra: row.victim.deathEra ?? null,
          deathType: row.victim.deathType ?? null,
        },
        event: row.event ?? null,
        note: row.note ?? null,
      }))
      .sort((left, right) => victimDeathSortKey(left.victim) - victimDeathSortKey(right.victim))
    return { asVictim, asAgent }
  }

  async sync(
    personId: string,
    inputs: PersonDeathAgentInputDto[],
    accountId?: string,
  ): Promise<PersonDeathAgentsResponse> {
    const actorId = requireActorId(accountId)
    const victim = await this.prisma.person.findUnique({
      where: { id: personId },
      select: { accountId: true },
    })
    if (!victim) throw new NotFoundException('인물을 찾을 수 없습니다.')
    if (victim.accountId != null && victim.accountId !== actorId) {
      throw new ForbiddenException('본인이 등록한 인물만 수정할 수 있습니다.')
    }

    const rows = inputs.map((input, index) => {
      const agentPersonId = blankToNull(input.agentPersonId)
      const agentOrganizationId = blankToNull(input.agentOrganizationId)
      const agentLabel = blankToNull(input.agentLabel)
      if (!agentPersonId && !agentOrganizationId && !agentLabel) {
        throw new BadRequestException(`${index + 1}번째 줄: 가해 인물·조직·이름 중 하나는 있어야 합니다`)
      }
      if (agentPersonId === personId) {
        throw new BadRequestException('자기 자신을 가해자로 둘 수 없습니다 — 자살은 사망 유형으로 적어 주세요')
      }
      return {
        victimId: personId,
        role: input.role,
        agentPersonId,
        agentOrganizationId,
        agentLabel,
        eventId: blankToNull(input.eventId),
        note: blankToNull(input.note),
        sortOrder: index,
      }
    })

    const keys = rows.map((row) => `${row.role}|${row.agentPersonId ?? ''}|${row.agentOrganizationId ?? ''}|${row.agentLabel ?? ''}`)
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('같은 가해자가 같은 역할로 두 번 들어 있습니다')
    }
    await this.assertRefsExist(rows)

    await this.prisma.$transaction(async (tx) => {
      await tx.personDeathAgent.deleteMany({ where: { victimId: personId } })
      if (rows.length > 0) await tx.personDeathAgent.createMany({ data: rows })
    })
    return this.list(personId)
  }

  /** 없는 id면 FK 오류(500) 대신 어느 칸이 틀렸는지 400으로 */
  private async assertRefsExist(
    rows: Array<{ agentPersonId: string | null; agentOrganizationId: string | null; eventId: string | null }>,
  ): Promise<void> {
    const unique = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => Boolean(value)))]
    const personIds = unique(rows.map((row) => row.agentPersonId))
    const organizationIds = unique(rows.map((row) => row.agentOrganizationId))
    const eventIds = unique(rows.map((row) => row.eventId))
    const [persons, organizations, events] = await Promise.all([
      personIds.length ? this.prisma.person.count({ where: { id: { in: personIds } } }) : 0,
      organizationIds.length ? this.prisma.organization.count({ where: { id: { in: organizationIds } } }) : 0,
      eventIds.length ? this.prisma.event.count({ where: { id: { in: eventIds }, deletedAt: null } }) : 0,
    ])
    if (persons !== personIds.length) throw new BadRequestException('없는 가해 인물이 있습니다')
    if (organizations !== organizationIds.length) throw new BadRequestException('없는 가해 조직이 있습니다')
    if (events !== eventIds.length) throw new BadRequestException('없는 관련 사건이 있습니다')
  }
}

/**
 * 피살자 사망일 정렬 키 — deathDate는 연도 크기만, 기원전 여부는 deathEra가 든다.
 * 기원전은 음수(오래될수록 작게), 날짜 없음은 맨 뒤.
 */
function victimDeathSortKey(victim: { deathDate: string | null; deathEra: string | null }): number {
  const match = victim.deathDate?.match(/^[+-]?(\d{1,6})-(\d{2})-(\d{2})/)
  if (!match) return Number.POSITIVE_INFINITY
  const magnitude = Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3])
  return victim.deathEra === 'BC' ? -magnitude : magnitude
}
