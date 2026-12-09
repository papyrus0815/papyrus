import type {
  FoundingLinkedCountry,
  HistoricalCountryMembershipDto,
} from '@/shared/api/historical-countries'

import { findLastSuzerain, partitionSuccessors } from './founding-lineage'

const linked = (
  name: string,
  startYear: number | null,
  eventType = 'SUCCESSION',
): FoundingLinkedCountry => ({
  id: name,
  name,
  eventType,
  startEra: startYear == null ? null : 'AD',
  startYear,
  endEra: null,
  endYear: null,
})

const ad = (year: number) => ({
  era: 'AD' as const,
  year,
  month: null,
  day: null,
  precision: 'year' as const,
})

const membership = (
  overrides: Partial<HistoricalCountryMembershipDto>,
): HistoricalCountryMembershipDto => ({
  id: 'm1',
  historicalCountryId: 'franks',
  memberCountryId: 'thuringia',
  role: 'VASSAL_STATE',
  isLeadingMember: false,
  start: ad(631),
  end: ad(719),
  membershipStartDate: null,
  membershipEndDate: null,
  parentName: '프랑크 왕국',
  memberName: '튀링겐 공국',
  createdAt: '',
  updatedAt: '',
  ...overrides,
})

describe('partitionSuccessors — 후신과 분리 독립 구분', () => {
  it('오스만 제국(1922)이 살아 있을 때 분리·독립한 나라만 분리 독립', () => {
    const result = partitionSuccessors(
      [
        linked('불가리아 공국', 1878, 'INDEPENDENCE'),
        linked('알바니아 임시 정부', 1912, 'SPLIT'),
        linked('튀르키예 공화국', 1923),
        linked('앙카라 정부', 1921, 'SPLIT'),
        linked('연도 미상 국가', null, 'SPLIT'),
      ],
      1922,
    )
    expect(result.splitOffs.map((country) => country.name)).toEqual([
      '불가리아 공국',
      '알바니아 임시 정부',
    ])
    expect(result.successors.map((country) => country.name)).toEqual([
      '튀르키예 공화국',
      '앙카라 정부',
      '연도 미상 국가',
    ])
  })

  it('정복·병합한 쪽은 더 오래된 나라여도 후신이다 (대한제국 1910 → 일본 제국 1868)', () => {
    const result = partitionSuccessors(
      [linked('일본 제국', 1868, 'CONQUEST'), linked('카스티야 왕국', 1230, 'UNION')],
      1910,
    )
    expect(result.splitOffs).toEqual([])
    expect(result.successors).toHaveLength(2)
  })

  it('끝난 해를 모르면 나누지 않는다', () => {
    const successors = [linked('조선', 1392)]
    expect(partitionSuccessors(successors, null)).toEqual({ successors, splitOffs: [] })
  })
})

describe('findLastSuzerain — 끝날 때의 상위국', () => {
  it('소속 종료가 나라의 끝과 맞으면 그 상위국', () => {
    expect(findLastSuzerain([membership({})], 'thuringia', 719)).toEqual({
      id: 'franks',
      name: '프랑크 왕국',
      role: 'VASSAL_STATE',
    })
  })

  it('소속 종료 연도가 비어 있으면 고르지 않는다 (날짜 없는 소속을 끝까지 이어진 것으로 읽지 않음)', () => {
    expect(findLastSuzerain([membership({ end: null })], 'thuringia', 719)).toBeNull()
  })

  it('소속이 일찍 끝났거나, 이 나라가 상위국인 행은 고르지 않는다', () => {
    expect(findLastSuzerain([membership({ end: ad(1343) })], 'thuringia', 1349)).toBeNull()
    // 조선(~1897)과 청 속국(~1895) — 2년 차이는 '끝날 때 상위국'이 아니다
    expect(findLastSuzerain([membership({ end: ad(1895) })], 'thuringia', 1897)).toBeNull()
    const asParent = membership({ historicalCountryId: 'thuringia', memberCountryId: 'other' })
    expect(findLastSuzerain([asParent], 'thuringia', 719)).toBeNull()
  })

  it('여러 소속 중 끝과 맞는 것을 고른다 (기이번: 막부 ~1868, 일본 제국 1868~1871)', () => {
    const shogunate = membership({
      historicalCountryId: 'bakufu',
      parentName: '도쿠가와 막부',
      end: ad(1868),
    })
    const empire = membership({
      historicalCountryId: 'japan',
      parentName: '일본 제국',
      end: ad(1871),
    })
    expect(findLastSuzerain([shogunate, empire], 'thuringia', 1871)?.name).toBe('일본 제국')
  })
})
