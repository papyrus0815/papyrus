/**
 * 참여 국가 나라 줄의 순서 — 이 사건과 관계있어 보이는 나라부터 세운다.
 *
 * 사건명에 나온 나라 → 상위 사건의 참여국 → 최근 고른 나라 → 그 시대의 주요국 → 나머지(나라의 격 → 가나다).
 * 나라를 골라도 순서는 바뀌지 않는다 — 누를 때마다 단추가 자리를 옮기면 다음 나라를 잘못 누른다.
 */
export type NationReason = 'title' | 'parent' | 'recent' | 'major' | null

export const NATION_REASON_LABEL: Record<Exclude<NationReason, 'major' | null>, string> = {
  title: '사건명에 나온 나라',
  parent: '상위 사건 참여국',
  recent: '최근 고른 나라',
}

/**
 * 주요국 — 한 나라의 여러 시기를 한 묶음으로 보고, 그해에 있던 것 가운데 앞선 것 하나만 주요국으로 친다
 * (1950년의 '소련'과 '러시아 소비에트 연방…'이 첫 줄을 둘 다 차지하지 않게).
 */
const MAJOR_NATIONS: ReadonlyArray<readonly RegExp[]> = [
  [/^프랑스/, /^7월 왕정/, /^부르봉 복고/, /^비시 프랑스/, /^서프랑크/, /^프랑크 왕국/],
  [/^그레이트브리튼|^영국$|^대영/, /^잉글랜드/],
  [/^소비에트 사회주의 공화국 연방|^소련/, /^러시아 (제국|차르국|공화국)/, /^러시아$/, /^러시아 소비에트/],
  [/^나치 독일/, /^독일 제국/, /^바이마르/, /^프로이센/, /^독일 연방 공화국/, /^독일$/],
  [/^오스트리아(-헝가리)? 제국/, /^신성 ?로마/],
  [/^오스만 제국/],
  [/^미국|^미합중국/],
  [/^중국$|^중화인민/, /^중화민국/, /^(청|명|원|송|당|수|한)나라/],
  [/^대한민국/, /^대한제국/, /^조선$/, /^고려$/],
  [/^일본/, /^도쿠가와|^에도/],
  [/^북한|^조선민주주의/],
  [/^이탈리아|^파시스트 이탈리아/, /^사르데냐/, /^베네치아/],
  [/^스페인(국| |$)/, /^카스티야/],
  [/^로마/, /^비잔티움/, /^서로마/],
  [/^폴란드/],
  [/^이집트/, /^맘루크/, /^프톨레마이오스/],
  [/^무굴/, /^인도$/],
  [/^아케메네스/, /^이란$/],
  [/^우마이야/, /^아바스/, /^라시둔/],
  [/^마케도니아/],
  [/^튀르키예/],
  [/^오스트리아/],
]

export interface OrderableNation {
  key: string
  name: string
  historical: boolean
  /** 오늘까지 이어지는 역사 국가 — 같은 나라의 현대 국가가 있으면 그쪽을 앞세운다 */
  ongoing: boolean
  /** 나라의 격(작을수록 먼저) */
  rank: number
}

export interface NationSignals {
  titleKeys?: ReadonlySet<string>
  parentKeys?: ReadonlySet<string>
  recentKeys?: ReadonlySet<string>
}

const REASON_ORDER = ['title', 'parent', 'recent', 'major', null] as const

export function orderNations<Item extends OrderableNation>(
  nations: readonly Item[],
  signals: NationSignals = {},
): Array<Item & { reason: NationReason }> {
  const majorOrder = new Map<string, number>()
  MAJOR_NATIONS.forEach((patterns, order) => {
    let best: { key: string; score: number } | null = null
    for (const nation of nations) {
      const form = patterns.findIndex((pattern) => pattern.test(nation.name))
      if (form < 0) continue
      const score = form * 3 + (!nation.historical ? 1 : nation.ongoing ? 2 : 0)
      if (!best || score < best.score) best = { key: nation.key, score }
    }
    if (best && !majorOrder.has(best.key)) majorOrder.set(best.key, order)
  })

  const reasonOf = (key: string): NationReason => {
    if (signals.titleKeys?.has(key)) return 'title'
    if (signals.parentKeys?.has(key)) return 'parent'
    if (signals.recentKeys?.has(key)) return 'recent'
    return majorOrder.has(key) ? 'major' : null
  }
  const last = MAJOR_NATIONS.length
  return nations
    .map((nation) => ({ ...nation, reason: reasonOf(nation.key) }))
    .sort(
      (first, second) =>
        REASON_ORDER.indexOf(first.reason) - REASON_ORDER.indexOf(second.reason) ||
        (majorOrder.get(first.key) ?? last) - (majorOrder.get(second.key) ?? last) ||
        first.rank - second.rank ||
        first.name.localeCompare(second.name, 'ko'),
    )
}
