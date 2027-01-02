import type { DateParts, NationTenure } from '@/src/shared/api/nation-records.types'
import {
  formatEraSpan,
  formatStructuredDate,
  parseEventIsoDate,
  toSignedYear,
} from '@/src/shared/lib/date'

type Labels = Record<string, string>

export const GOVERNMENT_FORMS: Labels = {
  PRESIDENTIAL: '대통령제',
  PARLIAMENTARY: '의원내각제',
  SEMI_PRESIDENTIAL: '이원집정부제',
  CONSTITUTIONAL_MONARCHY: '입헌군주제',
  ABSOLUTE_MONARCHY: '절대군주제',
  MILITARY: '군사정권',
  ONE_PARTY: '일당제',
  THEOCRACY: '신정',
  PROVISIONAL: '과도정부',
}
export const LEGISLATURES: Labels = {
  UNICAMERAL: '단원제',
  BICAMERAL: '양원제',
  NONE: '의회 없음',
}
export const STATE_STRUCTURES: Labels = {
  FEDERAL: '연방제',
  UNITARY: '단일국가',
  CONFEDERATION: '국가연합',
}
export const PARTY_SYSTEMS: Labels = {
  ONE_PARTY: '일당제',
  TWO_PARTY: '양당제',
  MULTI_PARTY: '다당제',
  NON_PARTISAN: '정당 없음',
}
export const WAR_POWERS: Labels = {
  MONARCH_PREROGATIVE: '군주 혼자',
  MONARCH_WITH_UPPER_HOUSE: '군주, 상원의 동의를 받아',
  LEGISLATURE_EXCLUSIVE: '의회만',
  EXECUTIVE_WITH_LEGISLATURE_CONSENT: '정부, 의회의 동의를 받아',
  EXECUTIVE_EXCLUSIVE: '원수나 정부 혼자',
  RENOUNCED: '전쟁을 포기함',
}
export const PARTY_POSITIONS: Labels = {
  FAR_LEFT: '극좌',
  LEFT: '좌파',
  CENTER_LEFT: '중도좌파',
  CENTER: '중도',
  CENTER_RIGHT: '중도우파',
  RIGHT: '우파',
  FAR_RIGHT: '극우',
  BIG_TENT: '여러 갈래를 아우름',
}
export const ELECTION_TYPES: Labels = {
  PRESIDENTIAL_OR_HEAD: '대통령·수반 선거',
  PARLIAMENTARY_CONSTITUENCY: '의회 선거',
  PARLIAMENTARY_PROPORTIONAL: '의회 비례대표',
  LOCAL: '지방선거',
  BY_ELECTION: '보궐선거',
  PRIMARY: '경선',
  REFERENDUM_OR_PLEBISCITE: '국민투표',
}
export const DEPARTMENT_KINDS: Labels = {
  MINISTRY: '부처',
  AGENCY: '청·기관',
  COLONIAL_GOVERNMENT: '식민지 정부',
  ROYAL_HOUSEHOLD: '왕실',
  OTHER: '그 밖',
}
export const TREATY_TYPES: Labels = {
  PEACE: '평화',
  ALLIANCE: '동맹',
  NON_AGGRESSION: '불가침',
  FRIENDSHIP: '우호',
  TRADE: '무역',
  TERRITORIAL: '영토',
  BORDER: '국경',
  DISARMAMENT: '군축',
  SECRET: '비밀',
  MULTILATERAL: '여러 나라',
  OTHER: '그 밖',
}
export const UNIT_TYPES: Labels = {
  SUPREME_COMMAND: '최고사령부',
  GENERAL_STAFF: '참모본부',
  SERVICE_HQ: '각군 사령부',
  THEATER: '전구·방면',
  ARMY_GROUP: '집단군',
  FRONT: '전선군',
  MILITARY_DISTRICT: '군관구',
  FIELD_ARMY: '야전군',
  CORPS: '군단',
  DIVISION: '사단',
  BRIGADE: '여단',
  REGIMENT: '연대',
  BATTALION: '대대',
  COMPANY: '중대',
  PLATOON: '소대',
  SQUAD: '분대',
  FLEET: '함대',
  AIR_FLEET: '항공함대',
  AIR_CORPS: '항공군단',
  SQUADRON: '비행대대',
  WING: '비행단',
  SPECIAL_FORCES: '특수부대',
  DETACHMENT: '분견대',
  OTHER: '그 밖',
}
export const ORGANIZATION_TYPES: Labels = {
  INTERGOVERNMENTAL_ORG: '국제기구',
  MULTILATERAL_FORUM: '나라들의 협의체',
  MILITARY_ALLIANCE: '군사 동맹',
  GOVERNMENT_AGENCY: '정부기관',
  POLITICAL_PARTY: '정당',
  NGO: '비정부기구',
  TRADE_UNION: '노동조합',
  RELIGIOUS_ORG: '종교단체',
  BUSINESS_ASSOCIATION: '상공 단체',
  EDUCATION: '학교·연구기관',
  MILITARY_ACADEMY: '군사학교',
  COMPANY: '기업',
  PARTY_ORGAN: '당 기구',
  MASS_ORGANIZATION: '대중 조직',
  PARAMILITARY: '준군사조직',
  MEDIA: '언론·출판',
  POLITICAL_ALLIANCE: '정치 연합',
}
export const MEMBER_ROLES: Labels = {
  MEMBER: '회원국',
  OBSERVER: '참관국',
  FOUNDER: '창립국',
  DIALOGUE_PARTNER: '대화 상대국',
  SECRETARIAT_HOST: '사무국이 있는 나라',
  SUSPENDED: '자격 정지',
  EXPELLED: '제명',
}
export const STATE_TYPES: Labels = {
  EMPIRE: '제국',
  KINGDOM: '왕국',
  REPUBLIC: '공화국',
  PRINCIPALITY: '공국',
  FEDERATION: '연방',
  CONFEDERATION: '연합',
  CITY_STATE: '도시 국가',
  ELECTORATE: '선제후국',
  MARGRAVIATE: '변경백령',
  CALIPHATE: '칼리프국',
  SULTANATE: '술탄국',
  KHANATE: '칸국',
  THEOCRACY: '신정 국가',
  TRIBAL_STATE: '부족 국가',
  NOMADIC_EMPIRE: '유목 제국',
  SHOGUNATE: '막부',
  PERSONAL_UNION: '동군연합',
  DYNASTY: '왕조',
  OTHER: '그 밖',
}
/** 이 나라가 거느린 나라에서 본 말 */
export const UNDER_ROLES: Labels = {
  COLONY: '식민지',
  PROTECTORATE: '보호국',
  DOMINION: '자치령',
  CONFEDERATION_MEMBER: '연방 구성국',
  VASSAL_STATE: '속국',
  FOEDERATUS: '동맹 부족',
  PARTITION: '갈라진 나라',
  ALLY: '동맹',
  UNION: '연합',
}
export const TRANSITIONS: Labels = {
  FOUNDED: '건국',
  CONQUEST: '정복',
  TREATY: '조약',
  INDEPENDENCE: '독립',
  UNIFICATION: '통일',
  UNION: '합쳐짐',
  DISSOLVED: '멸망',
  SUCCESSION: '계승',
  SECULARIZATION: '세속화',
  SPLIT: '갈라짐',
}
export const HOLDING_KINDS: Labels = {
  DIRECT: '직접 다스림',
  SUZERAIN: '속국을 통해',
  OCCUPIED: '점령',
  CONTESTED: '다툼',
}
export const GROUND_TYPES: Labels = {
  mountain: '산',
  river: '강',
  lake: '호수',
  coast: '바다·해안',
  highway: '고속도로',
  railway: '철도',
  airport: '공항',
  port: '항구',
}
export const CABINET_PARTY_ROLES = [
  { key: 'LEADING', label: '이끈 정당' },
  { key: 'COALITION_PARTNER', label: '함께한 정당' },
  { key: 'SUPPORTING_MINOR', label: '도운 정당' },
  { key: 'OTHER', label: '그 밖의 정당' },
]
export const AGE_BANDS = [
  { key: '80Plus', label: '80세부터' },
  { key: '70To79', label: '70대' },
  { key: '60To69', label: '60대' },
  { key: '50To59', label: '50대' },
  { key: '40To49', label: '40대' },
  { key: '30To39', label: '30대' },
  { key: '20To29', label: '20대' },
  { key: '10To19', label: '10대' },
  { key: '0To9', label: '9세까지' },
] as const
export const MATURITY_ORDER = ['M3', 'M6', 'Y1', 'Y2', 'Y3', 'Y5', 'Y7', 'Y10', 'Y20', 'Y30']

export const maturityLabel = (maturity: string) =>
  `${maturity.slice(1)}${maturity.startsWith('M') ? '개월' : '년'} 만기`
export const byMaturity = (left: { maturity: string }, right: { maturity: string }) =>
  MATURITY_ORDER.indexOf(left.maturity) - MATURITY_ORDER.indexOf(right.maturity)

export const toChoices = (labels: Labels) =>
  Object.entries(labels).map(([key, label]) => ({ key, label }))

export const joinDots = (...texts: (string | null | undefined | false)[]) =>
  texts.filter(Boolean).join(' · ')

/** 날짜 글로만 담긴 기록은 '해만 아는 것'을 1월 1일로 채워 둔다 — 아는 것처럼 보이지 않게 해만 적는다 */
export function isoParts(iso?: string | null): DateParts | null {
  const parsed = parseEventIsoDate(iso)
  if (!parsed) return null
  return parsed.month === 1 && parsed.day === 1
    ? { era: parsed.era, year: parsed.year }
    : { ...parsed }
}

export const dateText = (parts?: DateParts | null) =>
  parts ? formatStructuredDate({ ...parts }) : null

/** '1871년 – 1918년'. 끝만 알면 '1918년까지' */
export function spanText(start?: DateParts | null, end?: DateParts | null): string | null {
  if (!start?.year && end?.year) return `${dateText({ era: end.era, year: end.year })}까지`
  return formatEraSpan({
    startEra: start?.era,
    startYear: start?.year,
    endEra: end?.era,
    endYear: end?.year,
  })
}

/** 정렬에 쓰는 수. 모르면 맨 뒤로 */
export function dateKey(parts?: DateParts | null): number | null {
  const year = toSignedYear(parts?.era, parts?.year)
  return year === null ? null : year * 10000 + (parts?.month ?? 0) * 100 + (parts?.day ?? 0)
}

/** 오늘날 나라는 가까운 때부터, 옛 나라는 처음부터 */
export function sortByDate<Item>(
  items: readonly Item[],
  startOf: (item: Item) => DateParts | null | undefined,
  newestFirst: boolean,
): Item[] {
  return items
    .map((item) => ({ item, key: dateKey(startOf(item)) }))
    .sort((left, right) => {
      if (left.key === right.key) return 0
      if (left.key === null) return 1
      if (right.key === null) return -1
      return newestFirst ? right.key - left.key : left.key - right.key
    })
    .map(({ item }) => item)
}

export const tenureStart = (tenure: NationTenure): DateParts | null =>
  tenure.startYear
    ? {
        era: tenure.startEra,
        year: tenure.startYear,
        month: tenure.startMonth,
        day: tenure.startDay,
      }
    : isoParts(tenure.startDate)

export const tenureEnd = (tenure: NationTenure): DateParts | null =>
  tenure.endYear
    ? { era: tenure.endEra, year: tenure.endYear }
    : isoParts(tenure.endDate)

const LEADERS = ['HEAD_OF_STATE', 'HEAD_OF_GOVERNMENT', 'REGENT']

export type TenureGroup = 'leader' | 'commander' | 'diplomat' | 'office'

export function tenureGroup(tenure: NationTenure): TenureGroup {
  if (tenure.isMonarchical || LEADERS.includes(tenure.positionType)) return 'leader'
  if (tenure.positionType === 'MILITARY_COMMANDER') return 'commander'
  return tenure.positionType === 'DIPLOMATIC_POST' ? 'diplomat' : 'office'
}

/** 1234567890 → '12억 3,456만' */
export function countText(value: number): string {
  const eok = Math.floor(value / 1e8)
  const man = Math.round((value % 1e8) / 1e4)
  if (value < 1e4) return value.toLocaleString()
  return [eok ? `${eok.toLocaleString()}억` : null, man ? `${man.toLocaleString()}만` : null]
    .filter(Boolean)
    .join(' ')
}

/** 큰돈을 조·억까지만 */
export function moneyText(value: number, currency?: string | null): string {
  const jo = value / 1e12
  const text =
    jo >= 1
      ? `${jo.toLocaleString(undefined, { maximumFractionDigits: 1 })}조`
      : countText(value)
  return currency ? `${text} ${CURRENCIES[currency] ?? currency}` : text
}

export const CURRENCIES: Labels = {
  USD: '달러',
  KRW: '원',
  JPY: '엔',
  GBP: '파운드',
  EUR: '유로',
  CNY: '위안',
  RUB: '루블',
  DEM: '마르크',
  FRF: '프랑',
}

/** 회사가 걸어온 길의 갈래 */
export const COMPANY_HISTORY_TYPES: Record<string, string> = {
  GENERAL: '그 밖의 일',
  MILESTONE: '큰 고비',
  PRODUCT_LAUNCH: '새 물건',
  CAPITAL_INVESTMENT: '공장과 투자',
  PARTNERSHIP: '손잡음',
  MERGER_ACQUISITION: '합치고 사들임',
  LEADERSHIP: '이끄는 사람',
  FINANCIAL: '벌이와 상장',
  CAPITAL_POLICY: '배당과 주식',
  RESTRUCTURING: '줄이고 나눔',
  LEGAL: '다툼과 재판',
  REGULATORY: '나라의 규제',
  INCIDENT: '사고',
  OTHER: '기타',
}
