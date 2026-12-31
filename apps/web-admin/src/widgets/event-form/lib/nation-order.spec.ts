import { type OrderableNation, orderNations } from './nation-order'

const nation = (name: string, over: Partial<OrderableNation> = {}): OrderableNation => ({
  key: name,
  name,
  historical: true,
  ongoing: false,
  rank: 2,
  ...over,
})
const names = (list: ReadonlyArray<{ name: string }>) => list.map((item) => item.name)

describe('orderNations', () => {
  const europe = [
    nation('카르니올라 공국', { rank: 3 }),
    nation('부르봉 복고 왕정'),
    nation('네덜란드 연합왕국'),
    nation('프로이센 왕국'),
    nation('프랑스 제1제국', { rank: 1 }),
  ]

  it('주요국을 작은 나라보다 앞에 세운다', () => {
    expect(names(orderNations(europe))).toEqual([
      '프랑스 제1제국',
      '프로이센 왕국',
      '네덜란드 연합왕국',
      '부르봉 복고 왕정',
      '카르니올라 공국',
    ])
  })
  it('사건명 → 상위 사건 → 최근 순으로 주요국보다 앞선다', () => {
    const ordered = orderNations(europe, {
      titleKeys: new Set(['네덜란드 연합왕국']),
      parentKeys: new Set(['카르니올라 공국', '네덜란드 연합왕국']),
      recentKeys: new Set(['부르봉 복고 왕정']),
    })
    expect(ordered.slice(0, 4).map((item) => item.reason)).toEqual(['title', 'parent', 'recent', 'major'])
    expect(names(ordered).slice(0, 3)).toEqual(['네덜란드 연합왕국', '카르니올라 공국', '부르봉 복고 왕정'])
  })
  it('한 나라의 여러 이름 가운데 그 시대의 것 하나만 주요국으로 친다', () => {
    const ordered = orderNations([
      nation('러시아', { historical: false, ongoing: true }),
      nation('러시아 소비에트 연방 사회주의 공화국'),
      nation('소비에트 사회주의 공화국 연방'),
      nation('영국', { historical: false, ongoing: true }),
      nation('그레이트브리튼 및 북아일랜드 연합왕국', { ongoing: true }),
    ])
    expect(names(ordered.filter((item) => item.reason === 'major'))).toEqual([
      '영국',
      '소비에트 사회주의 공화국 연방',
    ])
  })
})
