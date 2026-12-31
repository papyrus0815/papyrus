import { CountryPrismaRepository } from './country.prisma.repository'

const MINE_OR_SHARED = { OR: [{ accountId: null }, { accountId: 'acc-1' }] }

describe('CountryPrismaRepository — 이어진 옛 나라의 계정 범위', () => {
  it('나라를 하나 읽을 때 다른 계정이 등록한 옛 나라는 빼고 싣는다', async () => {
    const findFirst = jest.fn().mockResolvedValue(null)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const repo = new CountryPrismaRepository({ country: { findFirst } } as any)

    await repo.findById('fr', 'acc-1')

    expect(findFirst.mock.calls[0][0].include.historicalConnections.where).toEqual({
      historicalCountry: MINE_OR_SHARED,
    })
  })

  it('나라 목록과 이어진 나라 목록도 같은 범위를 쓴다', async () => {
    const findCountries = jest.fn().mockResolvedValue([])
    const findLinks = jest.fn().mockResolvedValue([])
    const repo = new CountryPrismaRepository({
      country: { findMany: findCountries },
      historicalCountryModernCountry: { findMany: findLinks },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)

    await repo.findAll('acc-1')
    await repo.findHistoricalCountriesByModernCountryId('fr', 'acc-1')

    expect(
      findCountries.mock.calls[0][0].include.historicalConnections.where,
    ).toEqual({ historicalCountry: MINE_OR_SHARED })
    expect(findLinks.mock.calls[0][0].where).toEqual({
      modernCountryId: 'fr',
      historicalCountry: MINE_OR_SHARED,
    })
  })
})
