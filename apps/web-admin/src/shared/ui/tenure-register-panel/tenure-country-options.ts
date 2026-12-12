/**
 * 재위·재임 등록의 '국가·정체' 검색 드롭다운 항목.
 *
 * 예전엔 칸을 누르면 국가 선택 창(모달 위 모달)이 열렸다. 지금은 그 자리에서 펼쳐 검색하는 드롭다운이고,
 * 고르기 쉬운 순서로 묶는다 — 인물 소속 국가 → 그 시기에 있던 역사 국가 → 나머지 역사 국가 → 현대 국가.
 * 값은 `h:<역사 국가 id>` / `m:<현대 국가 id>` (같은 id가 두 종류에 겹쳐도 구분된다).
 */
import {
  type CountryPeriodShape,
  formatCountryPeriod,
} from '@/shared/lib/country-period'
import {
  type CountryHintYearRange,
  formatHintYearRange,
  matchesHintYearRange,
} from '@/shared/lib/country-picker-filter'
import type { SearchableSelectOption } from '@/shared/ui/searchable-select'

export interface TenureCountryChoice {
  isHistorical: boolean
  id: string
}

export interface TenureModernCountryOption {
  id: string
  name: string
  enName?: string | null
  localName?: string | null
  isoCode?: string | null
}

export interface TenureHistoricalCountryOption extends CountryPeriodShape {
  id: string
  name: string
  enName?: string | null
  localName?: string | null
}

export interface TenureAffiliatedPolity {
  id: string
  name: string
  isHistorical: boolean
}

export const TENURE_COUNTRY_GROUP = {
  affiliated: '인물 소속 국가',
  historical: '역사적 국가',
  modern: '현대 국가',
} as const

export function tenureCountryValue(choice: TenureCountryChoice): string {
  return `${choice.isHistorical ? 'h' : 'm'}:${choice.id}`
}

export function parseTenureCountryValue(value: string): TenureCountryChoice | null {
  const match = /^([hm]):(.+)$/.exec(value)
  if (!match) return null
  return { isHistorical: match[1] === 'h', id: match[2] }
}

/** 지금 고른 국가의 드롭다운 값 — 역사 국가가 우선(둘 다 있으면 역사 국가로 저장된다) */
export function selectedTenureCountryValue(
  countryId: string | null | undefined,
  historicalCountryId: string | null | undefined,
): string {
  if (historicalCountryId) return tenureCountryValue({ isHistorical: true, id: historicalCountryId })
  if (countryId) return tenureCountryValue({ isHistorical: false, id: countryId })
  return ''
}

const byKoreanName = (left: { name: string }, right: { name: string }) =>
  left.name.localeCompare(right.name, 'ko')

const keywordsOf = (...parts: Array<string | null | undefined>) =>
  parts.filter((part): part is string => Boolean(part && part.trim())).join(' ') || undefined

export function buildTenureCountryOptions({
  modernCountries,
  historicalCountries,
  affiliatedPolities = [],
  hintYearRange,
}: {
  modernCountries: ReadonlyArray<TenureModernCountryOption>
  historicalCountries: ReadonlyArray<TenureHistoricalCountryOption>
  affiliatedPolities?: ReadonlyArray<TenureAffiliatedPolity>
  hintYearRange?: CountryHintYearRange | null
}): SearchableSelectOption[] {
  const historicalById = new Map(historicalCountries.map((country) => [country.id, country]))
  const modernById = new Map(modernCountries.map((country) => [country.id, country]))

  const historicalOption = (
    country: TenureHistoricalCountryOption,
    group: string,
  ): SearchableSelectOption => ({
    value: tenureCountryValue({ isHistorical: true, id: country.id }),
    label: country.name,
    group,
    meta: formatCountryPeriod(country, { variant: 'short' }) || undefined,
    keywords: keywordsOf(country.enName, country.localName),
  })
  const modernOption = (
    country: TenureModernCountryOption,
    group: string,
  ): SearchableSelectOption => ({
    value: tenureCountryValue({ isHistorical: false, id: country.id }),
    label: country.name,
    group,
    meta: '현대',
    keywords: keywordsOf(country.enName, country.localName, country.isoCode),
  })

  const options: SearchableSelectOption[] = []
  const used = new Set<string>()

  for (const rawPolity of affiliatedPolities) {
    // 인물 응답의 countryId엔 역사 국가만 있는 인물도 역사 국가 id가 실려 온다 — 현대로 온 역사 국가 id는 역사 국가로
    const polity =
      !rawPolity.isHistorical && !modernById.has(rawPolity.id) && historicalById.has(rawPolity.id)
        ? { ...rawPolity, isHistorical: true }
        : rawPolity
    const value = tenureCountryValue(polity)
    if (used.has(value)) continue
    used.add(value)
    const historical = polity.isHistorical ? historicalById.get(polity.id) : undefined
    const modern = polity.isHistorical ? undefined : modernById.get(polity.id)
    options.push(
      historical
        ? historicalOption(historical, TENURE_COUNTRY_GROUP.affiliated)
        : modern
          ? modernOption(modern, TENURE_COUNTRY_GROUP.affiliated)
          : { value, label: polity.name, group: TENURE_COUNTRY_GROUP.affiliated },
    )
  }

  const restHistorical = historicalCountries
    .filter((country) => !used.has(tenureCountryValue({ isHistorical: true, id: country.id })))
    .sort(byKoreanName)
  const inPeriod = restHistorical.filter((country) => matchesHintYearRange(country, hintYearRange))
  const inPeriodIds = new Set(inPeriod.map((country) => country.id))
  if (inPeriod.length > 0) {
    const periodGroup = `${formatHintYearRange(hintYearRange)}에 있던 나라`
    for (const country of inPeriod) options.push(historicalOption(country, periodGroup))
  }
  for (const country of restHistorical) {
    if (!inPeriodIds.has(country.id)) {
      options.push(historicalOption(country, TENURE_COUNTRY_GROUP.historical))
    }
  }

  for (const country of [...modernCountries].sort(byKoreanName)) {
    if (used.has(tenureCountryValue({ isHistorical: false, id: country.id }))) continue
    options.push(modernOption(country, TENURE_COUNTRY_GROUP.modern))
  }
  return options
}
