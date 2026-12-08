import { BadRequestException } from '@nestjs/common'
import type { PrismaService } from '@prisma/prisma.service'

import {
  outlivesOrEndsWithSuzerain,
  suzerainSuccessorMessage,
} from '../domain/suzerain-successor-guard'

/**
 * 새로 거는 후임 중, 전임국의 상위국(소속)이면서 전임국이 끝날 때까지 품고 있던 나라가 있으면 거부한다.
 * 이미 저장된 계승은 다시 검사하지 않는다 — 이름만 고쳐 저장할 때 옛 기록 때문에 막히지 않게,
 * 호출하는 쪽이 '새로 추가되는 후임'만 넘긴다.
 */
export async function assertSuccessorsAreNotEnclosingSuzerain(
  prisma: PrismaService,
  predecessorId: string,
  newSuccessorIds: ReadonlyArray<string>,
): Promise<void> {
  const candidateIds = [...new Set(newSuccessorIds.filter(Boolean))]
  if (candidateIds.length === 0) return
  const memberships = await prisma.historicalCountryMembership.findMany({
    where: { memberCountryId: predecessorId, historicalCountryId: { in: candidateIds } },
    select: { historicalCountryId: true },
  })
  if (memberships.length === 0) return
  const countries = await prisma.historicalCountry.findMany({
    where: { id: { in: [predecessorId, ...memberships.map((row) => row.historicalCountryId)] } },
    select: { id: true, name: true, endEra: true, endYear: true },
  })
  const predecessor = countries.find((country) => country.id === predecessorId)
  if (!predecessor) return
  for (const membership of memberships) {
    const suzerain = countries.find((country) => country.id === membership.historicalCountryId)
    if (suzerain && outlivesOrEndsWithSuzerain(predecessor, suzerain)) {
      throw new BadRequestException(suzerainSuccessorMessage(predecessor.name, suzerain.name))
    }
  }
}
