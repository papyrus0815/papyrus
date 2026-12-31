import type { Person } from '@/src/shared/api/types'

/**
 * 인물의 나라 이름. 국기는 오늘날의 나라에만 붙인다 —
 * 옛 나라에 실려 오는 국기는 이어진 현대 나라 하나를 고른 것이라
 * 소련에 투르크메니스탄 국기가 붙는 일이 생긴다.
 */
export function formatPersonCountry(person: Pick<Person, 'country'>): string | null {
  const { country } = person
  if (!country) return null
  return country.flagEmoji && !country.isHistorical
    ? `${country.flagEmoji} ${country.name}`
    : country.name
}
