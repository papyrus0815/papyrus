import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import {
  CountryAffiliationList,
  affiliationFlag,
  affiliationYears,
  countAffiliationCountries,
  groupAffiliationsByCountry,
} from './country-affiliation-list'

import { renderWithTheme } from '@/shared/test/render-with-theme'

jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (path: string) => `/uploads/${path}` }))

const ussr = { id: 'hc-ussr', name: '소비에트 사회주의 공화국 연방' }
const empire = { id: 'hc-ru', name: '러시아 제국' }

const affiliations = [
  { id: 'a1', affiliationType: 'SERVED', priority: 0, startYear: 1922, endYear: 1925, historicalCountry: ussr },
  { id: 'a2', affiliationType: 'BIRTH_PLACE', priority: 1, startYear: 1879, historicalCountry: empire },
  { id: 'a3', affiliationType: 'CITIZENSHIP', priority: 2, startYear: 1922, endYear: 1932, historicalCountry: ussr },
  { id: 'a4', affiliationType: 'EXILE', priority: 3, startYear: 1929, endYear: 1940, historicalCountry: ussr },
  { id: 'a5', affiliationType: 'CITIZENSHIP', priority: 4, startYear: 1879, endYear: 1917, historicalCountry: empire },
]

describe('CountryAffiliationList', () => {
  it('같은 나라는 하나로 묶고, 안에서는 국적이 먼저·나머지는 시작 연도순', () => {
    const groups = groupAffiliationsByCountry(affiliations)
    expect(groups.map((group) => group.head.historicalCountry?.name)).toEqual([
      '소비에트 사회주의 공화국 연방',
      '러시아 제국',
    ])
    expect(groups[0].items.map((aff) => aff.affiliationType)).toEqual(['CITIZENSHIP', 'SERVED', 'EXILE'])
    expect(countAffiliationCountries(affiliations)).toBe(2)
  })

  it('알약에는 연도만 짧게, 출생·사망은 한 해만', () => {
    expect(affiliationYears({ startYear: 1922, endYear: 1932 }, true)).toBe('1922–1932')
    expect(affiliationYears({ affiliationType: 'BIRTH_PLACE', startYear: 1879 }, true)).toBe('1879')
    expect(affiliationYears({ startYear: 768, startEra: 'BC', endYear: 700, endEra: 'BC' }, true)).toBe(
      '기원전 768–기원전 700',
    )
    expect(affiliationYears({ startDate: '1990-03-01' }, false)).toBe('1990–현재')
    expect(affiliationYears({}, true)).toBeNull()
  })

  it('역사 국가는 자기 이미지가 없으면 현대 국가 국기를 빌리지 않는다', () => {
    expect(affiliationFlag({ historicalCountry: { id: 'h', name: '소련' } })).toEqual({ src: null, emoji: null })
    expect(
      affiliationFlag({ historicalCountry: { id: 'h', name: '소련', thumbnailUrl: 'flags/ussr.png' } }).src,
    ).toBe('/uploads/flags/ussr.png')
    expect(
      affiliationFlag({ country: { id: 'c', name: '프랑스', isoCode: 'FR', flagEmoji: '🇫🇷' } }),
    ).toEqual({ src: 'https://flagcdn.com/w80/fr.png', emoji: '🇫🇷' })
  })

  it('알약을 누르면 그 나라를 연다', () => {
    const onOpenCountry = jest.fn()
    renderWithTheme(
      <CountryAffiliationList affiliations={affiliations} isDeceased onOpenCountry={onOpenCountry} />,
    )
    expect(screen.getByText('국적 1922–1932 · 복무 1922–1925 · 망명 1929–1940')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /러시아 제국/ }))
    expect(onOpenCountry).toHaveBeenCalledWith({ id: 'hc-ru', name: '러시아 제국', kind: 'historical' })
  })
})
