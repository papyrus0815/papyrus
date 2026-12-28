import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common'
import {
  EventCountryRole,
  ObservationSubjectType,
  ParticipationType,
  Prisma,
  PrismaClient,
} from '@prisma/client'

import { removeObservationsForSubjects } from '../../evidence/application/observation-cleanup'

import {
  assertPointOrder,
  normalizePoint,
  pointToColumns,
  type StructuredPoint,
  type StructuredPointInput,
} from '../../shared/structured-point'

/**
 * 사건 참여국 — **쓰기 단일 통로**.
 *
 * 개념: 한 행 = "이 사건에서 이 나라가 맡은 배역". 국가(현대|역사) + 역할 + 역할 서술 +
 * 비고 + 표시 순서. 예전에 따로 놀던 세 개념
 *   - `relatedCountryIds` (id 배열)
 *   - `primaryCountryId` (별표 = 주도국)
 *   - `EventCountryRelation.role` (시드만 쓰던 10종 enum)
 * 은 여기서 하나로 접혔다. **주도국은 role=INITIATOR일 뿐이다.**
 *
 * ## 왜 delete-and-recreate가 아닌가
 * 예전 저장은 `deleteMany` → `create` 전량 재생성이었고, 재생성 시 role을
 * `primary 일치 ? INITIATOR : PARTICIPANT`로만 찍었다. 그 결과 사건 상세에서 관련국을
 * **하나만 추가해도** 그 사건의 역할 10종과 roleDescription이 통째로 날아갔다
 * (실측: 270 사건 중 66건이 큐레이션된 역할·서술을 갖고 있었다). 그래서 이 서비스는
 * 자연키 머지만 한다 — 살아남은 행은 UPDATE조차 하지 않으므로 무손실이다.
 *
 * ## 3상 규약 (레포 공통)
 * - 필드 `undefined` → 그 값은 **건드리지 않는다** (기존 값 유지)
 * - 필드 `null`      → 비운다
 * - 값               → 설정
 *
 * 배열 자체가 `undefined`면 참여국 테이블에 아예 손대지 않는다. `[]`는 전부 제거다.
 */
@Injectable()
export class EventCountryParticipantService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * 참여국 목록 동기화. 배열 순서가 곧 표시 순서(sortOrder)다.
   *
   * @param tx    호출자의 트랜잭션 클라이언트. 사건 본문 저장과 같은 트랜잭션에 묶어
   *              부분 실패로 참여국이 반쯤 지워진 상태를 남기지 않는다.
   */
  async sync(
    tx: Prisma.TransactionClient,
    eventId: string,
    participants: EventCountryParticipantInput[],
  ): Promise<void> {
    const desired = participants.map((participant, index) =>
      normalizeParticipant(participant, index),
    )
    assertNoDuplicateParty(desired)

    const existing = await tx.eventCountryRelation.findMany({
      where: { eventId },
      select: {
        id: true,
        countryId: true,
        historicalCountryId: true,
        role: true,
        roleDescription: true,
        note: true,
        sortOrder: true,
        sideId: true,
        participation: true,
        joinReason: true,
        withdrawReason: true,
        createdAt: true,
      },
    })
    await assertSidesBelongToEvent(tx, eventId, desired)
    const existingByKey = primaryRowsByKey(existing)
    const desiredKeys = new Set(desired.map((participant) => participant.key))

    /** 요청에서 빠진 나라 = 제거 — 편을 바꿔 생긴 뒷줄까지 그 나라 줄은 모두 */
    const removedIds = existing
      .filter((row) => !desiredKeys.has(partyKeyOf(row)))
      .map((row) => row.id)
    if (removedIds.length > 0) {
      // 참여국 줄에 붙은 측정값(병력·사상자)은 FK가 없어 함께 지워야 고아가 되지 않는다
      await removeObservationsForSubjects(tx, ObservationSubjectType.EVENT_PARTICIPANT, removedIds)
      await tx.eventCountryRelation.deleteMany({ where: { id: { in: removedIds } } })
    }

    for (const participant of desired) {
      const current = existingByKey.get(participant.key)

      if (!current) {
        await tx.eventCountryRelation.create({
          data: {
            eventId,
            countryId: participant.countryId,
            historicalCountryId: participant.historicalCountryId,
            // 새 행인데 역할이 지정되지 않았다면 가장 약한 해석인 '참여국'으로 둔다.
            role: participant.role ?? EventCountryRole.PARTICIPANT,
            roleDescription: participant.roleDescription ?? null,
            note: participant.note ?? null,
            sortOrder: participant.sortOrder,
            ...membershipCreateData(participant),
          },
        })
        continue
      }

      /**
       * 살아남은 행 — 실제로 달라지는 값만 UPDATE한다. 3상 규약상 `undefined`인 필드는
       * 후보에서 빠지므로, id만 보내는 호출(예: 국가 칩 추가)은 역할·서술을 보존한다.
       */
      const patch: Prisma.EventCountryRelationUncheckedUpdateInput = {}
      if (participant.role !== undefined && participant.role !== current.role) {
        patch.role = participant.role
      }
      if (
        participant.roleDescription !== undefined &&
        participant.roleDescription !== current.roleDescription
      ) {
        patch.roleDescription = participant.roleDescription
      }
      if (participant.note !== undefined && participant.note !== current.note) {
        patch.note = participant.note
      }
      if (participant.sortOrder !== current.sortOrder) {
        patch.sortOrder = participant.sortOrder
      }
      Object.assign(patch, membershipPatch(participant, current))
      if (Object.keys(patch).length > 0) {
        await tx.eventCountryRelation.update({ where: { id: current.id }, data: patch })
      }
    }
  }

  /**
   * **행 단위 머지** — 나열된 참여국 줄의, 보낸 필드만 고친다(3상). 목록·순서는 건드리지 않는다.
   *
   * 화면이 한 나라의 '한 일'을 고칠 때 참여국 전체 배열을 보내면, 다른 탭·세션이 그새 고친 다른 나라의
   * 값을 화면에 남아 있던 옛값으로 덮었다(마지막 저장이 이김). 이 길은 고친 줄·고친 필드만 실어 보낸다.
   * 줄이 이미 빠졌으면(다른 곳에서 제거) 되살리지 않고 409 — 화면이 다시 읽게 한다.
   */
  async patchRows(
    tx: Prisma.TransactionClient,
    eventId: string,
    rows: EventCountryParticipantInput[],
  ): Promise<void> {
    if (rows.length === 0) return
    const desired = rows.map((row, index) => normalizeParticipant(row, index))
    assertNoDuplicateParty(desired)
    await assertSidesBelongToEvent(tx, eventId, desired)
    const existing = await tx.eventCountryRelation.findMany({
      where: { eventId },
      select: {
        id: true,
        countryId: true,
        historicalCountryId: true,
        role: true,
        roleDescription: true,
        note: true,
        sideId: true,
        participation: true,
        joinReason: true,
        withdrawReason: true,
        createdAt: true,
      },
    })
    const existingByKey = primaryRowsByKey(existing)
    for (const participant of desired) {
      const current = existingByKey.get(participant.key)
      if (!current) {
        throw new ConflictException('이미 참여국에서 빠진 나라입니다. 화면을 새로 고친 뒤 다시 시도하세요.')
      }
      const patch: Prisma.EventCountryRelationUncheckedUpdateInput = {}
      if (participant.role !== undefined && participant.role !== current.role) patch.role = participant.role
      if (participant.roleDescription !== undefined && participant.roleDescription !== current.roleDescription) {
        patch.roleDescription = participant.roleDescription
      }
      if (participant.note !== undefined && participant.note !== current.note) patch.note = participant.note
      Object.assign(patch, membershipPatch(participant, current))
      if (Object.keys(patch).length > 0) {
        await tx.eventCountryRelation.update({ where: { id: current.id }, data: patch })
      }
    }
  }

  /**
   * **없는 나라만 더한다** — 이미 참여국인 나라는 역할·서술·순서 모두 그대로(큐레이션 보존).
   * 영토 이전 줄처럼 다른 기록이 '이 나라도 이 사건의 당사자'임을 알려 줄 때 쓴다. 새 줄은 맨 뒤에.
   */
  async addMissing(
    tx: Prisma.TransactionClient,
    eventId: string,
    parties: Array<{ countryId: string | null; historicalCountryId: string | null; role: EventCountryRole }>,
  ): Promise<number> {
    if (parties.length === 0) return 0
    const existing = await tx.eventCountryRelation.findMany({
      where: { eventId },
      select: { countryId: true, historicalCountryId: true, sortOrder: true },
    })
    const present = new Set(existing.map((row) => partyKeyOf(row)))
    let nextOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
    const missing = parties.filter((party) => !present.has(partyKeyOf(party)))
    for (const party of missing) {
      await tx.eventCountryRelation.create({
        data: {
          eventId,
          countryId: party.countryId,
          historicalCountryId: party.countryId ? null : party.historicalCountryId,
          role: party.role,
          sortOrder: nextOrder++,
        },
      })
    }
    return missing.length
  }

  /**
   * **새로 붙는 나라는 사건 주인 계정의 나라여야 한다** — 국가는 계정별 소유다.
   * sync·createAll 직전에 같은 트랜잭션에서 부른다. 이미 이 사건에 붙어 있던 줄은 묻지 않는다:
   * 예전 데이터·시드에 다른 계정 나라를 가리키는 줄이 있어도 그 사건 수정이 깨지지 않게.
   * 사건 주인을 모르면 새 줄은 막는다(Fail-Closed).
   */
  async assertNewCountriesOwnedBy(
    tx: Prisma.TransactionClient,
    eventId: string,
    participants: EventCountryParticipantInput[],
    ownerAccountId: string | null | undefined,
  ): Promise<void> {
    const desired = participants.map((participant, index) =>
      normalizeParticipant(participant, index),
    )
    if (desired.length === 0) return
    const existing = await tx.eventCountryRelation.findMany({
      where: { eventId },
      select: { countryId: true, historicalCountryId: true },
    })
    const present = new Set(existing.map((row) => partyKeyOf(row)))
    const fresh = desired.filter((participant) => !present.has(participant.key))
    if (fresh.length === 0) return
    if (!ownerAccountId) {
      throw new ForbiddenException('사건 주인 계정을 알 수 없어 참여국을 새로 붙일 수 없습니다.')
    }

    const modernIds = [...new Set(fresh.map((row) => row.countryId).filter((id): id is string => Boolean(id)))]
    const historicalIds = [
      ...new Set(fresh.map((row) => row.historicalCountryId).filter((id): id is string => Boolean(id))),
    ]
    const [ownedModern, ownedHistorical] = await Promise.all([
      modernIds.length > 0
        ? tx.country.findMany({
            where: { id: { in: modernIds }, accountId: ownerAccountId },
            select: { id: true },
          })
        : Promise.resolve([]),
      historicalIds.length > 0
        ? tx.historicalCountry.findMany({
            where: { id: { in: historicalIds }, accountId: ownerAccountId },
            select: { id: true },
          })
        : Promise.resolve([]),
    ])
    const ownedKeys = new Set([
      ...ownedModern.map((row) => `m:${row.id}`),
      ...ownedHistorical.map((row) => `h:${row.id}`),
    ])
    const foreign = fresh.filter((participant) => !ownedKeys.has(participant.key))
    if (foreign.length > 0) {
      throw new ForbiddenException(
        `내 계정에 없는 나라 ${foreign.length}곳은 참여국으로 붙일 수 없습니다. 미등록 후보에서 내 나라로 등록한 뒤 이어 주세요.`,
      )
    }
  }

  /**
   * 사건 생성 직후용 — 기존 행이 없음이 보장되므로 한 번의 createMany로 끝낸다.
   */
  async createAll(
    tx: Prisma.TransactionClient,
    eventId: string,
    participants: EventCountryParticipantInput[],
  ): Promise<void> {
    const desired = participants.map((participant, index) =>
      normalizeParticipant(participant, index),
    )
    assertNoDuplicateParty(desired)
    if (desired.length === 0) return
    await assertSidesBelongToEvent(tx, eventId, desired)

    await tx.eventCountryRelation.createMany({
      data: desired.map((participant) => ({
        eventId,
        countryId: participant.countryId,
        historicalCountryId: participant.historicalCountryId,
        role: participant.role ?? EventCountryRole.PARTICIPANT,
        roleDescription: participant.roleDescription ?? null,
        note: participant.note ?? null,
        sortOrder: participant.sortOrder,
        ...membershipCreateData(participant),
      })),
    })
  }
}

/**
 * 편 바꾸기 — '이 나라가 그 시점에 다른 진영으로 넘어갔다'.
 * 지금 줄에 이탈 시점·사유를 적고, 같은 나라의 새 줄을 새 진영에 그 시점 가담으로 만든다.
 * (예: 이탈리아 왕국 — 추축국 ~1943.9 / 연합국 편 1943.10~)
 */
export async function switchParticipantSide(
  tx: Prisma.TransactionClient,
  eventId: string,
  participantId: string,
  input: { sideId: string; at: StructuredPointInput; reason?: string | null },
): Promise<{ id: string }> {
  const source = await tx.eventCountryRelation.findFirst({
    where: { id: participantId, eventId },
    select: {
      id: true,
      countryId: true,
      historicalCountryId: true,
      role: true,
      sideId: true,
      participation: true,
      joinEra: true,
      joinYear: true,
      joinMonth: true,
      joinDay: true,
      withdrawYear: true,
    },
  })
  if (!source) throw new ConflictException('참여국 줄을 찾을 수 없습니다. 화면을 새로 고친 뒤 다시 시도하세요.')
  if (!input?.sideId) throw new BadRequestException('넘어갈 진영을 고르세요.')
  if (input.sideId === source.sideId) throw new BadRequestException('지금과 같은 진영입니다.')
  const side = await tx.eventSide.count({ where: { id: input.sideId, eventId } })
  if (side === 0) throw new BadRequestException('이 사건의 진영이 아닙니다.')
  const at = normalizePoint(input.at, '편을 바꾼 시점')
  const sourceJoin =
    source.joinYear != null && source.joinEra
      ? normalizePoint(
          { era: source.joinEra, year: source.joinYear, month: source.joinMonth, day: source.joinDay },
          '가담 시점',
        )
      : null
  if (sourceJoin) assertPointOrder(sourceJoin, at)
  const reason = input.reason?.trim() || null

  // 앞줄 — 이탈이 비어 있을 때만 그 시점으로 닫는다(이미 적힌 이탈은 큐레이션이라 둔다)
  if (source.withdrawYear == null) {
    await tx.eventCountryRelation.update({
      where: { id: source.id },
      data: { ...withdrawColumns(at), withdrawReason: reason },
    })
  }
  const last = await tx.eventCountryRelation.aggregate({ where: { eventId }, _max: { sortOrder: true } })
  return tx.eventCountryRelation.create({
    data: {
      eventId,
      countryId: source.countryId,
      historicalCountryId: source.countryId ? null : source.historicalCountryId,
      role: source.role,
      sortOrder: (last._max.sortOrder ?? 0) + 1,
      sideId: input.sideId,
      participation: source.participation,
      ...joinColumns(at),
      joinReason: reason,
    },
    select: { id: true },
  })
}

/**
 * 편을 바꿔 생긴 뒷줄 지우기 — 나라의 **첫 줄은 지우지 않는다**(그건 참여국 빼기다).
 * 앞줄의 이탈 시점이 이 줄의 가담 시점과 같으면(편 바꾸기가 적은 값) 함께 비운다.
 */
export async function removeSwitchedParticipant(
  tx: Prisma.TransactionClient,
  eventId: string,
  participantId: string,
): Promise<void> {
  const rows = await tx.eventCountryRelation.findMany({
    where: { eventId },
    select: {
      id: true,
      countryId: true,
      historicalCountryId: true,
      createdAt: true,
      joinEra: true,
      joinYear: true,
      joinMonth: true,
      joinDay: true,
      withdrawEra: true,
      withdrawYear: true,
      withdrawMonth: true,
      withdrawDay: true,
    },
  })
  const target = rows.find((row) => row.id === participantId)
  if (!target) throw new ConflictException('이미 지워진 줄입니다.')
  const primary = primaryRowsByKey(rows).get(partyKeyOf(target))
  if (primary?.id === target.id) {
    throw new BadRequestException('나라의 첫 줄은 여기서 지울 수 없습니다. 참여국에서 빼세요.')
  }
  const samePoint = (row: (typeof rows)[number]) =>
    row.withdrawYear != null &&
    row.withdrawEra === target.joinEra &&
    row.withdrawYear === target.joinYear &&
    (row.withdrawMonth ?? null) === (target.joinMonth ?? null) &&
    (row.withdrawDay ?? null) === (target.joinDay ?? null)
  const previous = rows.filter(
    (row) => row.id !== target.id && partyKeyOf(row) === partyKeyOf(target) && samePoint(row),
  )
  for (const row of previous) {
    await tx.eventCountryRelation.update({
      where: { id: row.id },
      data: { ...withdrawColumns(null), withdrawReason: null },
    })
  }
  await removeObservationsForSubjects(tx, ObservationSubjectType.EVENT_PARTICIPANT, [target.id])
  await tx.eventCountryRelation.delete({ where: { id: target.id } })
}

/**
 * 나라마다 **첫 줄**(가장 먼저 만든 줄) — 목록 편집(sync·patchRows)이 다루는 줄이다.
 * 같은 나라의 나머지 줄은 편을 바꿔 생긴 '다음 시기' 줄이라 목록 편집이 건드리지 않는다.
 */
export function primaryRowsByKey<
  Row extends { id: string; countryId: string | null; historicalCountryId: string | null; createdAt?: Date | null },
>(rows: readonly Row[]): Map<string, Row> {
  const byKey = new Map<string, Row>()
  for (const row of rows) {
    const key = partyKeyOf(row)
    const current = byKey.get(key)
    if (!current || isEarlier(row, current)) byKey.set(key, row)
  }
  return byKey
}

function isEarlier(
  left: { id: string; createdAt?: Date | null },
  right: { id: string; createdAt?: Date | null },
): boolean {
  const l = left.createdAt?.getTime() ?? 0
  const r = right.createdAt?.getTime() ?? 0
  if (l !== r) return l < r
  return left.id < right.id
}

/** 참여국 입력 — 3상 규약이 적용되는 canonical 입력 형태 */
export interface EventCountryParticipantInput {
  /** 현대 국가 id. historicalCountryId와 **동시 지정 불가** */
  countryId?: string | null
  /** 역사적 국가 id */
  historicalCountryId?: string | null
  role?: EventCountryRole
  roleDescription?: string | null
  note?: string | null
  /** 진영(D1) — 3상 */
  sideId?: string | null
  participation?: ParticipationType | null
  join?: StructuredPointInput | null
  joinReason?: string | null
  withdraw?: StructuredPointInput | null
  withdrawReason?: string | null
}

interface NormalizedParticipant {
  key: string
  countryId: string | null
  historicalCountryId: string | null
  role?: EventCountryRole
  roleDescription?: string | null
  note?: string | null
  sortOrder: number
  sideId?: string | null
  participation?: ParticipationType | null
  join?: StructuredPoint | null
  joinReason?: string | null
  withdraw?: StructuredPoint | null
  withdrawReason?: string | null
}

/**
 * 자연키 — `m:<uuid>` | `h:<uuid>`.
 *
 * 이 키를 DB 컬럼으로 승격해 `@@unique`를 거는 안은 기각했다. 시드 46개 파일이
 * `prisma.eventCountryRelation.create`를 직접 호출하므로 NOT NULL 컬럼이 늘면 전부
 * 깨진다. 한편 `@@unique([eventId, countryId, historicalCountryId])`는 MySQL이 NULL을
 * 서로 다른 값으로 보기 때문에 **아무것도 막지 못한다**(두 FK 중 하나는 항상 NULL).
 * 그래서 중복 방지는 이 서비스가 진다.
 */
function partyKeyOf(row: {
  countryId: string | null
  historicalCountryId: string | null
}): string {
  return row.countryId ? `m:${row.countryId}` : `h:${row.historicalCountryId}`
}

function normalizeParticipant(
  participant: EventCountryParticipantInput,
  index: number,
): NormalizedParticipant {
  const countryId = emptyToNull(participant.countryId)
  const historicalCountryId = emptyToNull(participant.historicalCountryId)

  if (countryId && historicalCountryId) {
    throw new BadRequestException(
      '참여국 한 줄에 현대 국가와 역사적 국가를 동시에 지정할 수 없습니다. 두 줄로 나누세요.',
    )
  }
  if (!countryId && !historicalCountryId) {
    throw new BadRequestException(
      '참여국에는 현대 국가 또는 역사적 국가 중 하나가 반드시 필요합니다.',
    )
  }

  return {
    key: countryId ? `m:${countryId}` : `h:${historicalCountryId}`,
    countryId,
    historicalCountryId,
    role: participant.role,
    roleDescription: trimToNull(participant.roleDescription),
    note: trimToNull(participant.note),
    sortOrder: index,
    sideId: participant.sideId === undefined ? undefined : emptyToNull(participant.sideId),
    participation: participant.participation,
    ...normalizePeriod(participant),
    joinReason: trimToNull(participant.joinReason),
    withdrawReason: trimToNull(participant.withdrawReason),
  }
}

/** 가담·이탈 시점 — 3상. 둘 다 오면 순서를 검증한다 */
function normalizePeriod(participant: EventCountryParticipantInput): {
  join?: StructuredPoint | null
  withdraw?: StructuredPoint | null
} {
  const join =
    participant.join === undefined
      ? undefined
      : participant.join
        ? normalizePoint(participant.join, '가담 시점')
        : null
  const withdraw =
    participant.withdraw === undefined
      ? undefined
      : participant.withdraw
        ? normalizePoint(participant.withdraw, '이탈 시점')
        : null
  if (join && withdraw) assertPointOrder(join, withdraw)
  return {
    ...(join !== undefined && { join }),
    ...(withdraw !== undefined && { withdraw }),
  }
}

function joinColumns(point: StructuredPoint | null) {
  const columns = pointToColumns(point)
  return {
    joinEra: columns.era,
    joinYear: columns.year,
    joinMonth: columns.month,
    joinDay: columns.day,
    joinPrecision: columns.precision,
  }
}

function withdrawColumns(point: StructuredPoint | null) {
  const columns = pointToColumns(point)
  return {
    withdrawEra: columns.era,
    withdrawYear: columns.year,
    withdrawMonth: columns.month,
    withdrawDay: columns.day,
    withdrawPrecision: columns.precision,
  }
}

/** 새 줄의 진영 소속 칼럼 */
function membershipCreateData(participant: NormalizedParticipant) {
  return {
    sideId: participant.sideId ?? null,
    participation: participant.participation ?? null,
    ...joinColumns(participant.join ?? null),
    joinReason: participant.joinReason ?? null,
    ...withdrawColumns(participant.withdraw ?? null),
    withdrawReason: participant.withdrawReason ?? null,
  }
}

/**
 * 살아남은 줄의 진영 소속 — 3상(undefined=유지). 시점은 바뀔 때만 칼럼 5개를 통째로 쓴다.
 * (현재 시점 값을 읽지 않고 쓰므로 '같은 값 재기록'은 허용한다 — 칼럼 수를 줄이려 비교하지 않는다.)
 */
function membershipPatch(
  participant: NormalizedParticipant,
  current: {
    sideId: string | null
    participation: ParticipationType | null
    joinReason: string | null
    withdrawReason: string | null
  },
): Prisma.EventCountryRelationUncheckedUpdateInput {
  const patch: Prisma.EventCountryRelationUncheckedUpdateInput = {}
  if (participant.sideId !== undefined && participant.sideId !== current.sideId) {
    patch.sideId = participant.sideId
  }
  if (participant.participation !== undefined && participant.participation !== current.participation) {
    patch.participation = participant.participation
  }
  if (participant.join !== undefined) Object.assign(patch, joinColumns(participant.join))
  if (participant.withdraw !== undefined) Object.assign(patch, withdrawColumns(participant.withdraw))
  if (participant.joinReason !== undefined && participant.joinReason !== current.joinReason) {
    patch.joinReason = participant.joinReason
  }
  if (participant.withdrawReason !== undefined && participant.withdrawReason !== current.withdrawReason) {
    patch.withdrawReason = participant.withdrawReason
  }
  return patch
}

/** 진영은 같은 사건의 것이어야 한다 — 다른 사건의 진영 id로 소속을 거는 것을 막는다 */
async function assertSidesBelongToEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  participants: NormalizedParticipant[],
): Promise<void> {
  const sideIds = [
    ...new Set(participants.map((participant) => participant.sideId).filter((id): id is string => !!id)),
  ]
  if (sideIds.length === 0) return
  const found = await tx.eventSide.count({ where: { id: { in: sideIds }, eventId } })
  if (found !== sideIds.length) {
    throw new BadRequestException('이 사건의 진영이 아닌 sideId가 들어 있습니다.')
  }
}

function assertNoDuplicateParty(participants: NormalizedParticipant[]): void {
  const seen = new Set<string>()
  for (const participant of participants) {
    if (seen.has(participant.key)) {
      throw new BadRequestException(
        '같은 국가가 참여국 목록에 두 번 들어 있습니다. 한 국가는 한 줄이어야 합니다.',
      )
    }
    seen.add(participant.key)
  }
}

function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** 3상 보존 — undefined는 undefined 그대로 넘겨 '건드리지 않음'을 유지한다. */
function trimToNull(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}
