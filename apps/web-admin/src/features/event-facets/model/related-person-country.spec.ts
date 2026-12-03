import { relatedPersonCountryFields } from './related-person-country'

describe('relatedPersonCountryFields', () => {
  it('현대 국가 칸에 역사 국가와 같은 id가 오면 현대 국가는 뺀다', () => {
    expect(
      relatedPersonCountryFields({
        countryId: 'hist-east-francia',
        historicalCountryId: 'hist-east-francia',
      }),
    ).toEqual({ historicalCountryId: 'hist-east-francia' })
  })

  it('서로 다른 현대·역사 국가는 둘 다 남긴다', () => {
    expect(
      relatedPersonCountryFields({
        countryId: 'mod-germany',
        historicalCountryId: 'hist-east-francia',
      }),
    ).toEqual({
      countryId: 'mod-germany',
      historicalCountryId: 'hist-east-francia',
    })
  })

  it('현대 국가만 있거나 둘 다 없으면 그대로', () => {
    expect(relatedPersonCountryFields({ countryId: 'mod-korea' })).toEqual({
      countryId: 'mod-korea',
    })
    expect(
      relatedPersonCountryFields({
        countryId: null,
        historicalCountryId: null,
      }),
    ).toEqual({})
  })
})
