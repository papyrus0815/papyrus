/**
 * Papyrus Design System — Web-Admin 1:1 동기화 토큰
 * apps/web-admin/src/shared/styles/theme.ts 및 mixins.ts 와 동일한
 * 뉴트럴 다크(#171717 · #181818 · #0b0b0b) / 슬레이트 라이트(#ffffff · #f8fafc) +
 * 인디고·바이올렛(#636af2 / #6366f1) 컬러 시스템.
 */

import type { FontVariant } from 'react-native'

export type ThemeMode = 'system' | 'dark' | 'light'
export type ResolvedScheme = 'dark' | 'light'

export interface ColorPalette {
  scheme: ResolvedScheme
  bg: {
    rail: string // NavRail 배경 (#0b0b0b / #e7eaf0)
    canvas: string // 메인 배경 (#171717 / #ffffff)
    elevated: string // 모달·글래스 카드 (#181818 / #ffffff)
    card: string // 표면 카드 (#1c1c1e / #ffffff)
    cardHover: string // 2레벨 (#212121 / #f8fafc)
    subtle: string // 3레벨 (#2a2a2a / #f1f5f9)
    input: string // darkInputMixin (rgba(255,255,255,0.06) / #ffffff)
    overlay: string
    floating: string
  }
  border: {
    hairline: string // light (#212121 / #f3f4f6)
    default: string // default (#2a2a2a / #e5e7eb)
    glass: string // glassCardMixin (rgba(255,255,255,0.10) / #e5e7eb)
    strong: string // medium (#333333 / #d1d5db)
    accent: string // 인디고 보더 (rgba(99,106,242,0.45))
    focus: string // focusRing (#818cf8 / #6366f1)
  }
  text: {
    primary: string // #f5f5f5 / #1f2937
    secondary: string // #a1a1aa / #4b5563
    muted: string // #909099 / #6b7280
    inverse: string
    accent: string // #a5b4fc / #4f46e5
    danger: string
    success: string
  }
  brand: {
    primary: string // #636af2 / #6366f1
    hover: string // #4f57e8 / #4f46e5
    secondary: string // #9f7aea / #8b5cf6
    cyan: string // #32ade6 / #06b6d4
    primarySoft: string // activeLight: rgba(99,106,242,0.18) / #eef2ff
    primaryBorder: string // rgba(99,106,242,0.42) / #c7d2fe
    onPrimary: string // #ffffff
    gold: string // #fbbf24 / #d97706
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

export const DarkPalette: ColorPalette = {
  scheme: 'dark',
  bg: {
    rail: '#0F1118',
    canvas: '#12141D',
    elevated: '#1A1D29',
    card: '#1A1D29',
    cardHover: '#222636',
    subtle: '#242838',
    input: '#171A25',
    overlay: 'rgba(8, 10, 16, 0.66)',
    floating: 'rgba(26, 29, 41, 0.96)',
  },
  border: {
    hairline: '#232736',
    default: '#2B3042',
    glass: 'rgba(255, 255, 255, 0.08)',
    strong: '#3A4159',
    accent: 'rgba(124, 130, 255, 0.42)',
    focus: '#8B90FF',
  },
  text: {
    primary: '#F3F5F9',
    secondary: '#B2B8CC',
    muted: '#7E869E',
    inverse: '#12141D',
    accent: '#B4B8FF',
    danger: '#F87171',
    success: '#4ADE80',
  },
  brand: {
    primary: '#7A80FF',
    hover: '#686EF5',
    secondary: '#9381FF',
    cyan: '#38BDF8',
    primarySoft: 'rgba(122, 128, 255, 0.16)',
    primaryBorder: 'rgba(122, 128, 255, 0.34)',
    onPrimary: '#FFFFFF',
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
    rail: '#F3F5F8',
    canvas: '#F7F8FA',
    elevated: '#FFFFFF',
    card: '#FFFFFF',
    cardHover: '#F3F4FA',
    subtle: '#EFF1F5',
    input: '#FFFFFF',
    overlay: 'rgba(15, 23, 42, 0.36)',
    floating: 'rgba(255, 255, 255, 0.96)',
  },
  border: {
    hairline: '#F0F2F6',
    default: '#E5E8EF',
    glass: '#E6E9F0',
    strong: '#D3D8E3',
    accent: 'rgba(91, 95, 233, 0.30)',
    focus: '#5B5FE9',
  },
  text: {
    primary: '#191F28',
    secondary: '#4E5968',
    muted: '#8B95A1',
    inverse: '#FFFFFF',
    accent: '#4F52D6',
    danger: '#E11D48',
    success: '#059669',
  },
  brand: {
    primary: '#5B5FE9',
    hover: '#4B4FD9',
    secondary: '#7C7FF2',
    cyan: '#0EA5E9',
    primarySoft: '#EEF0FF',
    primaryBorder: '#D6DAFF',
    onPrimary: '#FFFFFF',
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
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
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
  hero: { fontSize: 28, lineHeight: 34, fontWeight: '800' as const, letterSpacing: -0.6 },
  titleXl: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.3 },
  titleLg: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.2 },
  titleMd: { fontSize: 14.5, lineHeight: 20, fontWeight: '600' as const, letterSpacing: -0.1 },
  titleSm: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  bodyLg: { fontSize: 15, lineHeight: 24, fontWeight: '400' as const },
  bodyMd: { fontSize: 13.5, lineHeight: 20, fontWeight: '400' as const },
  bodySm: { fontSize: 12.5, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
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

export const EVENT_TYPE_LABELS: Record<string, string> = {
  WAR: '전쟁',
  BATTLE: '전투·작전',
  UPRISING: '봉기·반란',
  ATTACK: '습격·테러',
  PROTEST_VIOLENCE: '시위·유혈사태',
  POLITICAL_VIOLENCE: '암살·정변',
  MOBILIZATION: '동원·파병',
  MILITARY_FORMATION: '군제·부대 창설',
  TREATY: '조약·협정',
  SUMMIT: '정상회담·회의',
  WAR_DECLARATION: '선전포고·단교',
  DECLARATION: '선언·성명',
  VISIT: '순방·사절',
  CRISIS: '외교 위기',
  EXPANSION: '팽창·정복',
  STATEHOOD: '건국·멸망·체제전환',
  TERRITORY: '영토 변동',
  POWER_CHANGE: '즉위·취임·퇴위',
  POWER_STRUGGLE: '권력 투쟁·숙청',
  ELECTION: '선거·국민투표',
  LAW_POLICY: '법령·정책·개혁',
  INSTITUTION: '기관·제도 신설',
  INCIDENT: '사건·스캔들',
  MOVEMENT: '사회·민주화 운동',
  PARTY_RALLY: '정당·전당대회',
  JUSTICE: '재판·판결',
  ARREST_DETENTION: '체포·구금·망명',
  CRIME: '범죄·참사',
  COMPANY: '기업·창업·인수',
  MARKET: '금융·시장 충격',
  PRODUCT: '제품·서비스 출시',
  CONSTRUCTION: '건축·토목 준공',
  DISASTER: '자연·사회 재난',
  DISCOVERY: '발견·탐험·발명',
  CREATION: '저술·예술 창작',
  PRESS_PUBLICATION: '언론·출판',
  CONVERSION: '종교 개종·공의회',
  MIGRATION: '이주·디아스포라',
  PERSONAL: '개인사',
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
