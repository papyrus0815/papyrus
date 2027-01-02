/**
 * 파피루스 앱의 색·간격·글자 토큰.
 * 테마색은 살짝 회색이 도는 검정이다 — 바탕·선·글자에 푸른 기운을 섞지 않는다.
 * 어두운 화면에서는 테마색이 밝은 회색으로 뒤집히므로 그 위의 글자는 꼭 brand.onPrimary를 쓴다.
 */

import type { FontVariant } from 'react-native'

export type ThemeMode = 'system' | 'dark' | 'light'
export type ResolvedScheme = 'dark' | 'light'

export interface ColorPalette {
  scheme: ResolvedScheme
  bg: {
    rail: string
    canvas: string
    elevated: string
    card: string
    cardHover: string
    subtle: string
    /** 옅은 바탕 위에서 고른 칸 — 어두운 화면에서도 바탕보다 밝다 */
    picked: string
    input: string
    overlay: string
    floating: string
  }
  border: {
    hairline: string
    default: string
    glass: string
    strong: string
    accent: string
    focus: string
  }
  text: {
    primary: string
    secondary: string
    muted: string
    inverse: string
    accent: string
    danger: string
    success: string
  }
  brand: {
    primary: string
    hover: string
    secondary: string
    cyan: string
    primarySoft: string
    primaryBorder: string
    onPrimary: string
    /** 진영색처럼 밝기 설정과 상관없이 짙은 색 위에 놓는 글자 */
    onTone: string
    gold: string
    goldSoft: string
  }
  status: {
    danger: string
    dangerSoft: string
    success: string
    successSoft: string
    warning: string
    warningSoft: string
  }
}

/** 로고와 시작 화면의 색 — 밝은·어두운 화면에서 똑같다 */
export const BrandMark = {
  background: '#2C2C2E',
  roll: '#FFFFFF',
  sheet: '#FFF6E0',
  /** 말린 끝의 단면과 종이에 지는 그늘 */
  fold: '#E9D9B4',
  ink: '#2C2C2E',
  cheek: '#FFB4A2',
  softText: '#C9C9CE',
} as const

/** 지형 그림 위에 덮는 얇은 막 — 그림의 분홍빛을 눌러 무채색 화면과 어울리게 한다 */
export const MapWash = {
  light: 'rgba(226, 246, 242, 0.42)',
  dark: 'rgba(14, 21, 22, 0.74)',
} as const

export const DarkPalette: ColorPalette = {
  scheme: 'dark',
  bg: {
    rail: '#0F0F10',
    canvas: '#141415',
    elevated: '#1C1C1E',
    card: '#1C1C1E',
    cardHover: '#262628',
    subtle: '#242427',
    picked: '#48484C',
    input: '#242427',
    overlay: 'rgba(0, 0, 0, 0.66)',
    floating: 'rgba(28, 28, 30, 0.96)',
  },
  border: {
    hairline: '#272729',
    default: '#313134',
    glass: 'rgba(255, 255, 255, 0.08)',
    strong: '#48484C',
    accent: 'rgba(255, 255, 255, 0.36)',
    focus: '#E4E4E7',
  },
  text: {
    primary: '#F4F4F5',
    secondary: '#B8B8BE',
    muted: '#8A8A91',
    inverse: '#141415',
    accent: '#E4E4E7',
    danger: '#F87171',
    success: '#4ADE80',
  },
  brand: {
    primary: '#E4E4E7',
    hover: '#CFCFD3',
    secondary: '#C7C7CC',
    cyan: '#38BDF8',
    primarySoft: 'rgba(255, 255, 255, 0.10)',
    primaryBorder: 'rgba(255, 255, 255, 0.26)',
    onPrimary: '#1C1C1E',
    onTone: '#FFFFFF',
    gold: '#FBBF24',
    goldSoft: 'rgba(251, 191, 36, 0.14)',
  },
  status: {
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.14)',
    success: '#34D399',
    successSoft: 'rgba(52, 211, 153, 0.14)',
    warning: '#FBBF24',
    warningSoft: 'rgba(251, 191, 36, 0.14)',
  },
}

export const LightPalette: ColorPalette = {
  scheme: 'light',
  bg: {
    rail: '#F4F4F5',
    canvas: '#FFFFFF',
    elevated: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F4F4F5',
    subtle: '#F4F4F5',
    picked: '#FFFFFF',
    input: '#F4F4F5',
    overlay: 'rgba(20, 20, 22, 0.40)',
    floating: 'rgba(255, 255, 255, 0.96)',
  },
  border: {
    hairline: '#EFEFF1',
    default: '#E8E8EB',
    glass: '#E8E8EB',
    strong: '#D4D4D7',
    accent: 'rgba(44, 44, 46, 0.30)',
    focus: '#2C2C2E',
  },
  text: {
    primary: '#1C1C1E',
    secondary: '#55555A',
    muted: '#85858B',
    inverse: '#FFFFFF',
    accent: '#2C2C2E',
    danger: '#E11D48',
    success: '#059669',
  },
  brand: {
    primary: '#2C2C2E',
    hover: '#1C1C1E',
    secondary: '#48484A',
    cyan: '#0EA5E9',
    primarySoft: '#F4F4F5',
    primaryBorder: '#D0D0D4',
    onPrimary: '#FFFFFF',
    onTone: '#FFFFFF',
    gold: '#D97706',
    goldSoft: '#FEF3C7',
  },
  status: {
    danger: '#E11D48',
    dangerSoft: '#FFE4E8',
    success: '#10B981',
    successSoft: '#DCFCE7',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
  },
}

export const Space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  hero: 44,
} as const

export const Radii = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 16,
  xl: 20,
  pill: 9999,
} as const

export const Typography = {
  clock: {
    fontSize: 32,
    lineHeight: 36,
    fontWeight: '600' as const,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'] as FontVariant[],
  },
  hero: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.6 },
  titleXl: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.3 },
  titleLg: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const, letterSpacing: -0.2 },
  titleMd: { fontSize: 15.5, lineHeight: 21, fontWeight: '600' as const, letterSpacing: -0.1 },
  titleSm: { fontSize: 14, lineHeight: 19, fontWeight: '600' as const },
  bodyLg: { fontSize: 16, lineHeight: 26, fontWeight: '400' as const },
  bodyMd: { fontSize: 14.5, lineHeight: 22, fontWeight: '400' as const },
  bodySm: { fontSize: 13.5, lineHeight: 19, fontWeight: '400' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  micro: { fontSize: 11.5, lineHeight: 15, fontWeight: '600' as const },
} as const

/**
 * 사건 분야(EventDomain) 레지스트리 — apps/web-admin/src/entities/event/model/event-domain.ts 1:1 정본
 */
export type EventDomainKey =
  | 'POLITICS'
  | 'DIPLOMACY'
  | 'MILITARY'
  | 'ECONOMY'
  | 'SOCIETY'
  | 'CULTURE'
  | 'RELIGION'
  | 'SCIENCE'
  | 'OTHER'

export interface DomainVisual {
  key: EventDomainKey
  label: string
  tagline: string
  color: string // 라이트 액센트
  dark: string // 다크 액센트
  lightText: string
  darkText: string
  lightBg: string
  darkBg: string
  accent: string
}

export const EVENT_DOMAINS: Record<EventDomainKey, DomainVisual> = {
  POLITICS: {
    key: 'POLITICS',
    label: '정치',
    tagline: '정권·제도·권력의 변화',
    color: '#6D28D9',
    dark: '#C4B5FD',
    lightText: '#5B21B6',
    darkText: '#C4B5FD',
    lightBg: 'rgba(109, 40, 217, 0.10)',
    darkBg: 'rgba(109, 40, 217, 0.18)',
    accent: '#8B5CF6',
  },
  DIPLOMACY: {
    key: 'DIPLOMACY',
    label: '외교',
    tagline: '조약·회담·국가 간 관계',
    color: '#0EA5E9',
    dark: '#38BDF8',
    lightText: '#0369A1',
    darkText: '#7DD3FC',
    lightBg: 'rgba(2, 132, 199, 0.10)',
    darkBg: 'rgba(2, 132, 199, 0.18)',
    accent: '#38BDF8',
  },
  MILITARY: {
    key: 'MILITARY',
    label: '군사',
    tagline: '전쟁·작전·군비',
    color: '#B91C1C',
    dark: '#F87171',
    lightText: '#991B1B',
    darkText: '#FCA5A5',
    lightBg: 'rgba(185, 28, 28, 0.10)',
    darkBg: 'rgba(185, 28, 28, 0.20)',
    accent: '#F87171',
  },
  ECONOMY: {
    key: 'ECONOMY',
    label: '경제',
    tagline: '기업·시장·산업·재정',
    color: '#B45309',
    dark: '#FBBF24',
    lightText: '#B45309',
    darkText: '#FDBA74',
    lightBg: 'rgba(180, 83, 9, 0.10)',
    darkBg: 'rgba(180, 83, 9, 0.18)',
    accent: '#FBBF24',
  },
  SOCIETY: {
    key: 'SOCIETY',
    label: '사회',
    tagline: '봉기·운동·재해·이주',
    color: '#0D9488',
    dark: '#2DD4BF',
    lightText: '#0F766E',
    darkText: '#5EEAD4',
    lightBg: 'rgba(13, 148, 136, 0.10)',
    darkBg: 'rgba(13, 148, 136, 0.18)',
    accent: '#2DD4BF',
  },
  CULTURE: {
    key: 'CULTURE',
    label: '문화',
    tagline: '문자·예술·출판·유산',
    color: '#DB2777',
    dark: '#F472B6',
    lightText: '#BE185D',
    darkText: '#F9A8D4',
    lightBg: 'rgba(219, 39, 119, 0.10)',
    darkBg: 'rgba(219, 39, 119, 0.18)',
    accent: '#F472B6',
  },
  RELIGION: {
    key: 'RELIGION',
    label: '종교',
    tagline: '개종·교회·종교 정책',
    color: '#A16207',
    dark: '#FACC15',
    lightText: '#854D0E',
    darkText: '#FCD34D',
    lightBg: 'rgba(161, 98, 7, 0.10)',
    darkBg: 'rgba(161, 98, 7, 0.18)',
    accent: '#FACC15',
  },
  SCIENCE: {
    key: 'SCIENCE',
    label: '과학기술',
    tagline: '발견·발명·기술·기반시설',
    color: '#0E7490',
    dark: '#22D3EE',
    lightText: '#155E75',
    darkText: '#67E8F9',
    lightBg: 'rgba(14, 116, 144, 0.10)',
    darkBg: 'rgba(14, 116, 144, 0.18)',
    accent: '#22D3EE',
  },
  OTHER: {
    key: 'OTHER',
    label: '기타',
    tagline: '어디에도 맞지 않는 사건',
    color: '#6B7280',
    dark: '#9CA3AF',
    lightText: '#374151',
    darkText: '#CBD5E1',
    lightBg: 'rgba(107, 114, 128, 0.10)',
    darkBg: 'rgba(107, 114, 128, 0.18)',
    accent: '#9CA3AF',
  },
}

export const EVENT_DOMAIN_ORDER: EventDomainKey[] = [
  'POLITICS',
  'DIPLOMACY',
  'MILITARY',
  'ECONOMY',
  'SOCIETY',
  'CULTURE',
  'RELIGION',
  'SCIENCE',
  'OTHER',
]

export const DOMAIN_ICONS: Record<EventDomainKey, string> = {
  POLITICS: 'ribbon-outline',
  DIPLOMACY: 'globe-outline',
  MILITARY: 'shield-outline',
  ECONOMY: 'trending-up-outline',
  SOCIETY: 'people-outline',
  CULTURE: 'color-palette-outline',
  RELIGION: 'flame-outline',
  SCIENCE: 'planet-outline',
  OTHER: 'document-text-outline',
}

export function getDomainIconName(domain?: string | null): string {
  if (domain && domain in DOMAIN_ICONS) {
    return DOMAIN_ICONS[domain as EventDomainKey]
  }
  return DOMAIN_ICONS.OTHER
}

export function getDomainVisual(domain?: string | null): DomainVisual {
  if (domain && domain in EVENT_DOMAINS) {
    return EVENT_DOMAINS[domain as EventDomainKey]
  }
  return EVENT_DOMAINS.OTHER
}

export function getDomainBarColor(
  domain: string | null | undefined,
  scheme: ResolvedScheme,
): string {
  const def = getDomainVisual(domain)
  return scheme === 'dark' ? def.dark : def.color
}

/** 세부 이름 — 웹(event-type-registry)과 같은 말을 쓴다 */
export const EVENT_TYPE_LABELS: Record<string, string> = {
  WAR: '전쟁',
  BATTLE: '전투·작전',
  UPRISING: '봉기·혁명·정변',
  ATTACK: '암살·학살',
  PROTEST_VIOLENCE: '시위·집회·소요',
  POLITICAL_VIOLENCE: '폭력·테러',
  MOBILIZATION: '동원·배치·지령',
  MILITARY_FORMATION: '군 창설·편제·준군사조직',
  TREATY: '조약·협정·가입',
  SUMMIT: '회담·회의·교섭',
  WAR_DECLARATION: '선전포고',
  DECLARATION: '선언·통첩·연설',
  VISIT: '방문·사절',
  CRISIS: '위기',
  EXPANSION: '진출·식민',
  STATEHOOD: '건국·멸망·독립',
  TERRITORY: '영토 변경',
  POWER_CHANGE: '즉위·취임·실각',
  POWER_STRUGGLE: '내분·권력투쟁',
  ELECTION: '선거',
  LAW_POLICY: '법령·정책·개혁',
  INSTITUTION: '기관·조직 설립',
  INCIDENT: '탄압·음모·스캔들',
  MOVEMENT: '운동·캠페인',
  PARTY_RALLY: '정당·집회·선전',
  JUSTICE: '사법·재판',
  ARREST_DETENTION: '치안·체포·구금',
  CRIME: '범죄',
  COMPANY: '기업 활동',
  MARKET: '시장·지표',
  PRODUCT: '제품·기술 발표',
  CONSTRUCTION: '건설·개통',
  DISASTER: '재해·사고',
  DISCOVERY: '발견·학술',
  CREATION: '창제·저작·작품',
  PRESS_PUBLICATION: '언론·출판',
  CONVERSION: '개종·세례',
  MIGRATION: '이주·천도',
  PERSONAL: '인물 행적',
}

export const DOMAIN_RECOMMENDED_TYPES: Record<EventDomainKey, string[]> = {
  MILITARY: ['WAR', 'BATTLE', 'UPRISING', 'ATTACK', 'MOBILIZATION', 'MILITARY_FORMATION', 'WAR_DECLARATION'],
  POLITICS: ['STATEHOOD', 'POWER_CHANGE', 'POWER_STRUGGLE', 'ELECTION', 'LAW_POLICY', 'INSTITUTION', 'POLITICAL_VIOLENCE'],
  DIPLOMACY: ['TREATY', 'SUMMIT', 'DECLARATION', 'VISIT', 'CRISIS', 'TERRITORY', 'WAR_DECLARATION'],
  ECONOMY: ['COMPANY', 'MARKET', 'PRODUCT', 'LAW_POLICY', 'TREATY', 'CONSTRUCTION'],
  SOCIETY: ['MOVEMENT', 'PROTEST_VIOLENCE', 'DISASTER', 'JUSTICE', 'INCIDENT', 'MIGRATION', 'CRIME'],
  CULTURE: ['CREATION', 'PRESS_PUBLICATION', 'CONSTRUCTION', 'INSTITUTION'],
  RELIGION: ['CONVERSION', 'INSTITUTION', 'MOVEMENT', 'UPRISING'],
  SCIENCE: ['DISCOVERY', 'PRODUCT', 'CONSTRUCTION', 'INSTITUTION'],
  OTHER: ['INCIDENT', 'PERSONAL', 'DISASTER', 'CREATION'],
}

const FIGHTING_TYPES = new Set(['WAR', 'BATTLE', 'MOBILIZATION'])

/** 정치 묶음 안의 전투처럼 싸움이 분명한 사건은 군사로 본다 */
export function getEventMarkDomain<Domain extends string | null | undefined>(
  domain: Domain,
  type?: string | null,
): Domain | 'MILITARY' {
  return type && FIGHTING_TYPES.has(type) ? 'MILITARY' : domain
}

export function getEventTypeLabel(type?: string | null): string | null {
  if (!type) return null
  return EVENT_TYPE_LABELS[type] ?? type
}

export function formatDomainPathLabel(
  domain?: string | null,
  type?: string | null,
): string {
  const dom = getDomainVisual(domain).label
  const sub = getEventTypeLabel(type)
  return sub ? `${dom} › ${sub}` : dom
}
