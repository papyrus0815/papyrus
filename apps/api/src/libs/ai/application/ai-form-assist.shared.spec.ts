import { PolityReferenceCache } from './ai-form-assist.shared'

/** 국가는 계정별 소유 — AI 이름 맞추기도 화면의 국가 목록과 같은 계정 범위여야 한다 */
describe('PolityReferenceCache', () => {
  function createPrisma() {
    return {
      country: { findMany: jest.fn().mockResolvedValue([]) },
      historicalCountry: { findMany: jest.fn().mockResolvedValue([]) },
    }
  }

  it('계정을 주면 그 계정 소유 나라만 읽는다', async () => {
    const prisma = createPrisma()
    await new PolityReferenceCache().get(prisma as never, 'acc-1')
    expect(prisma.country.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1' } }),
    )
    expect(prisma.historicalCountry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { accountId: 'acc-1' } }),
    )
  })

  it('계정마다 따로 캐시한다 — 한 계정 목록을 다른 계정에 돌려주지 않는다', async () => {
    const prisma = createPrisma()
    prisma.historicalCountry.findMany.mockImplementation(({ where }: { where: { accountId: string } }) =>
      Promise.resolve([{ id: `h-of-${where.accountId}`, name: '프로이센 왕국' }]),
    )
    const cache = new PolityReferenceCache()
    const mine = await cache.get(prisma as never, 'me')
    const admins = await cache.get(prisma as never, 'admin')
    const mineAgain = await cache.get(prisma as never, 'me')

    expect(mine.historical.map((row) => row.id)).toEqual(['h-of-me'])
    expect(admins.historical.map((row) => row.id)).toEqual(['h-of-admin'])
    expect(mineAgain).toBe(mine)
    expect(prisma.historicalCountry.findMany).toHaveBeenCalledTimes(2)
  })

  it('계정 없이 부르면 전체(목록 API와 같은 규칙)', async () => {
    const prisma = createPrisma()
    await new PolityReferenceCache().get(prisma as never)
    expect(prisma.country.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined }),
    )
  })
})
