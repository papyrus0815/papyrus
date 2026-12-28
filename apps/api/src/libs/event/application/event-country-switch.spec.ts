import { BadRequestException } from '@nestjs/common'

import {
  EventCountryParticipantService,
  primaryRowsByKey,
  removeSwitchedParticipant,
  switchParticipantSide,
} from './event-country-participant.service'

/**
 * 편 바꾸기 — 같은 나라가 시기에 따라 다른 진영.
 * 이탈리아 왕국: 추축국 1940.6 ~ 1943.9 → 연합국 편 1943.10 ~
 */
describe('편 바꾸기 (switch side)', () => {
  type Row = Record<string, any> & { id: string }

  function buildTx(rows: Row[], sideIds = ['axis', 'allies']) {
    const state: Row[] = rows.map((row) => ({ ...row }))
    const tx = {
      eventCountryRelation: {
        findFirst: jest.fn(({ where }: any) =>
          Promise.resolve(state.find((row) => row.id === where.id && row.eventId === where.eventId) ?? null),
        ),
        findMany: jest.fn(() => Promise.resolve(state)),
        aggregate: jest.fn(() =>
          Promise.resolve({ _max: { sortOrder: Math.max(...state.map((row) => row.sortOrder ?? 0)) } }),
        ),
        create: jest.fn(({ data }: any) => {
          const row = { id: `new-${state.length}`, createdAt: new Date('2026-12-28T10:00:00Z'), ...data }
          state.push(row)
          return Promise.resolve({ id: row.id })
        }),
        update: jest.fn(({ where, data }: any) => {
          const row = state.find((candidate) => candidate.id === where.id)!
          Object.assign(row, data)
          return Promise.resolve(row)
        }),
        delete: jest.fn(({ where }: any) => {
          state.splice(
            state.findIndex((row) => row.id === where.id),
            1,
          )
          return Promise.resolve({})
        }),
        deleteMany: jest.fn(({ where }: any) => {
          for (const id of where.id.in) {
            const index = state.findIndex((row) => row.id === id)
            if (index >= 0) state.splice(index, 1)
          }
          return Promise.resolve({ count: where.id.in.length })
        }),
      },
      eventSide: {
        count: jest.fn(({ where }: any) => {
          const ids: string[] = where.id?.in ?? [where.id]
          return Promise.resolve(ids.filter((id) => sideIds.includes(id)).length)
        }),
      },
      observation: {
        findMany: jest.fn((): Promise<Array<{ id: string }>> => Promise.resolve([])),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
      citation: { deleteMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    }
    return { tx, state }
  }

  const italy: Row = {
    id: 'it-1',
    eventId: 'ww2',
    countryId: null,
    historicalCountryId: 'h-italy',
    role: 'PARTICIPANT',
    roleDescription: null,
    note: null,
    sortOrder: 0,
    sideId: 'axis',
    participation: 'FULL',
    joinEra: 'AD',
    joinYear: 1940,
    joinMonth: 6,
    joinDay: null,
    joinReason: null,
    withdrawEra: null,
    withdrawYear: null,
    withdrawMonth: null,
    withdrawDay: null,
    withdrawReason: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  }

  it('앞줄은 그 시점에 이탈, 새 줄은 새 진영에 그 시점 가담', async () => {
    const { tx, state } = buildTx([italy])
    await switchParticipantSide(tx as never, 'ww2', 'it-1', {
      sideId: 'allies',
      at: { era: 'AD', year: 1943, month: 10 },
      reason: ' 카시빌레 휴전 뒤 독일에 선전포고 ',
    })
    expect(state).toHaveLength(2)
    expect(state[0]).toMatchObject({ sideId: 'axis', withdrawYear: 1943, withdrawMonth: 10, withdrawReason: '카시빌레 휴전 뒤 독일에 선전포고' })
    expect(state[1]).toMatchObject({
      historicalCountryId: 'h-italy',
      sideId: 'allies',
      joinYear: 1943,
      joinMonth: 10,
      participation: 'FULL',
      sortOrder: 1,
    })
  })

  it('같은 진영·다른 사건 진영·가담보다 이른 시점은 막는다', async () => {
    const { tx } = buildTx([italy])
    await expect(
      switchParticipantSide(tx as never, 'ww2', 'it-1', { sideId: 'axis', at: { era: 'AD', year: 1943 } }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      switchParticipantSide(tx as never, 'ww2', 'it-1', { sideId: 'other-event', at: { era: 'AD', year: 1943 } }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      switchParticipantSide(tx as never, 'ww2', 'it-1', { sideId: 'allies', at: { era: 'AD', year: 1939 } }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('목록 저장(sync)은 나라의 첫 줄만 다루고 뒷줄은 그대로 둔다', async () => {
    const { tx, state } = buildTx([italy])
    await switchParticipantSide(tx as never, 'ww2', 'it-1', { sideId: 'allies', at: { era: 'AD', year: 1943, month: 10 } })
    const service = new EventCountryParticipantService({} as never)
    await service.sync(tx as never, 'ww2', [{ historicalCountryId: 'h-italy', role: 'INITIATOR' }])
    expect(state).toHaveLength(2)
    expect(state.find((row) => row.id === 'it-1')?.role).toBe('INITIATOR')
    expect(state.find((row) => row.sideId === 'allies')?.role).toBe('PARTICIPANT')
  })

  it('나라를 참여국에서 빼면 뒷줄까지 함께 빠진다', async () => {
    const { tx, state } = buildTx([italy])
    await switchParticipantSide(tx as never, 'ww2', 'it-1', { sideId: 'allies', at: { era: 'AD', year: 1943, month: 10 } })
    const service = new EventCountryParticipantService({} as never)
    await service.sync(tx as never, 'ww2', [])
    expect(state).toHaveLength(0)
  })

  it('뒷줄을 지우면 편 바꾸기가 적은 앞줄의 이탈도 비운다. 첫 줄은 지울 수 없다', async () => {
    const { tx, state } = buildTx([italy])
    const created = await switchParticipantSide(tx as never, 'ww2', 'it-1', {
      sideId: 'allies',
      at: { era: 'AD', year: 1943, month: 10 },
      reason: '휴전',
    })
    await expect(removeSwitchedParticipant(tx as never, 'ww2', 'it-1')).rejects.toBeInstanceOf(BadRequestException)
    await removeSwitchedParticipant(tx as never, 'ww2', created.id)
    expect(state).toHaveLength(1)
    expect(state[0]).toMatchObject({ withdrawYear: null, withdrawReason: null })
  })

  it('첫 줄 = 가장 먼저 만든 줄', () => {
    const rows = [
      { id: 'b', countryId: 'us', historicalCountryId: null, createdAt: new Date('2026-02-01') },
      { id: 'a', countryId: 'us', historicalCountryId: null, createdAt: new Date('2026-03-01') },
      { id: 'c', countryId: null, historicalCountryId: 'h-it', createdAt: new Date('2026-01-01') },
    ]
    const primary = primaryRowsByKey(rows)
    expect(primary.get('m:us')?.id).toBe('b')
    expect(primary.get('h:h-it')?.id).toBe('c')
  })
})
