/**
 * 국가 상세 위젯(행정부·지도 등)에서 인라인 스타일에 쓰는 라이트/다크 팔레트.
 * `theme.ts`의 시맨틱 색과 병행하되, 글래스/반투명 패널용 값은 여기서 통일합니다.
 */

export type CabinetsSectionPalette = {
  bg: string
  bgSubtle: string
  bgMuted: string
  border: string
  borderMid: string
  text: string
  textMuted: string
  textFaint: string
  accent: string
  accentBg: string
  accentBorder: string
  accentSecondaryBg: string
  accentSecondaryBorder: string
  btnBg: string
  btnHover: string
  avatarBg: string
  avatarBorder: string
  badge: string
  badgeBorder: string
  cardBg: string
  cardBgSelected: string
  cardBgHover: string
  divider: string
  inputBg: string
  inputBorder: string
  placeholderText: string
  iconColor: string
  danger: string
  dangerBg: string
  /** 작은 액션 칩(「등록」 등) */
  chipActionColor: string
  chipActionBg: string
  chipActionBorder: string
  /** 취소 버튼 등 약한 테두리 */
  borderHairline: string
  borderHairline12: string
  /** 섹션 소제목 (취임 정보 등) */
  sectionLabelTint: string
  /** 재임 기록 등 제목 */
  sectionHeading: string
  /** 조약 행 제목 */
  treatyTitleText: string
  treatyRowBg: string
  /** 참여국 칩 */
  signatoryPillBg: string
  signatoryPillText: string
  /** 조약 별칭·연도 등 고정 슬레이트 (라이트에서도 동일) */
  slate400: string
  /** 통계·타임라인 스톤 톤 부제 (라이트: stone-500~600) */
  warmCaption: string
  warmCaptionMuted: string
  warmFilterIdle: string
  warmTitle: string
  /** 카드 호버 시 테두리 강조 */
  borderEmphasis: string
  /** 타임라인 수반 직책 뱃지 — `HEAD_OF_STATE` */
  posPillHeadOfState: string
  /** 타임라인 수반 직책 뱃지 — `HEAD_OF_GOVERNMENT` */
  posPillHeadOfGovernment: string
  /** 타임라인 수반 직책 뱃지 — 그 외 직위 유형 */
  posPillDefault: string
}

let cabinetsSectionPaletteLight: CabinetsSectionPalette | undefined
let cabinetsSectionPaletteDark: CabinetsSectionPalette | undefined

/**
 * 라이트/다크별 객체를 한 번만 생성해 재사용합니다(국가 상세 등에서 빈번 호출).
 */
export function getCabinetsSectionPalette(
  isDark: boolean,
): CabinetsSectionPalette {
  if (isDark) {
    cabinetsSectionPaletteDark ??= buildCabinetsSectionPalette(true)
    return cabinetsSectionPaletteDark
  }
  cabinetsSectionPaletteLight ??= buildCabinetsSectionPalette(false)
  return cabinetsSectionPaletteLight
}

function buildCabinetsSectionPalette(isDark: boolean): CabinetsSectionPalette {
  return {
    bg: isDark ? '#1b1c1d' : '#ffffff',
    bgSubtle: isDark ? '#242628' : '#f8fafd',
    bgMuted: isDark ? 'rgba(255,255,255,0.03)' : '#f0f4f9',
    border: isDark ? '#333537' : '#dde3ea',
    borderMid: isDark ? '#444746' : '#c4c7c5',
    text: isDark ? '#e3e3e3' : '#1f1f1f',
    textMuted: isDark ? '#c4c7c5' : '#444746',
    textFaint: isDark ? '#8e918f' : '#747775',
    accent: isDark ? '#a8c7fa' : '#0b57d0',
    accentBg: isDark ? 'rgba(168,199,250,0.14)' : '#e8f0fe',
    accentBorder: isDark ? 'rgba(168,199,250,0.4)' : 'rgba(11,87,208,0.34)',
    accentSecondaryBg: isDark ? 'rgba(168,199,250,0.18)' : '#d3e3fd',
    accentSecondaryBorder: isDark ? 'rgba(168,199,250,0.45)' : 'rgba(11,87,208,0.42)',
    btnBg: isDark ? '#242628' : '#ffffff',
    btnHover: isDark ? '#2d2f31' : '#f0f4f9',
    avatarBg: isDark ? '#282a2c' : '#f0f4f9',
    avatarBorder: isDark ? '#37393b' : '#dde3ea',
    badge: isDark ? '#282a2c' : '#f0f4f9',
    badgeBorder: isDark ? '#37393b' : '#dde3ea',
    cardBg: isDark ? '#242628' : '#ffffff',
    cardBgSelected: isDark ? 'rgba(168,199,250,0.14)' : '#e8f0fe',
    cardBgHover: isDark ? '#2a2c2f' : '#f8fafd',
    divider: isDark ? '#2d2f31' : '#edf2f7',
    inputBg: isDark ? '#242628' : '#f8fafd',
    inputBorder: isDark ? '#37393b' : '#dde3ea',
    placeholderText: isDark ? '#71717a' : '#9ca3af',
    iconColor: isDark ? '#a1a1aa' : '#6b7280',
    danger: '#ef4444',
    dangerBg: isDark ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.06)',
    chipActionColor: isDark ? '#a1a1aa' : '#52525b',
    chipActionBg: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
    chipActionBorder: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
    borderHairline: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
    borderHairline12: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
    sectionLabelTint: isDark ? '#d4d4d8' : '#3f3f46',
    sectionHeading: isDark ? '#f4f4f5' : '#18181b',
    treatyTitleText: isDark ? '#f4f4f5' : '#18181b',
    treatyRowBg: isDark ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.025)',
    signatoryPillBg: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
    signatoryPillText: isDark ? '#d4d4d8' : '#52525b',
    slate400: isDark ? '#a1a1aa' : '#6b7280',
    warmCaption: isDark ? '#a1a1aa' : '#6b7280',
    warmCaptionMuted: isDark ? '#71717a' : '#9ca3af',
    warmFilterIdle: isDark ? '#a1a1aa' : '#52525b',
    warmTitle: isDark ? '#f4f4f5' : '#18181b',
    borderEmphasis: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)',
    posPillHeadOfState: isDark ? '#fbbf24' : '#d97706',
    posPillHeadOfGovernment: isDark ? '#a8c7fa' : '#0b57d0',
    posPillDefault: isDark ? '#a1a1aa' : '#6b7280',
  }
}

export type MapRegionSectionPalette = {
  bg: string
  bgSecondary: string
  bgHover: string
  bgSelected: string
  bgSelectedHover: string
  border: string
  borderMedium: string
  borderSelected: string
  text: string
  textSecondary: string
  textMuted: string
  primary: string
  primaryLight: string
  badgeBg: string
  badgeBorder: string
  badgeText: string
  blueBadgeBg: string
  blueBadgeBorder: string
  blueBadgeText: string
  divider: string
  shadow: (alpha: string) => string
  shadowSelected: string
  shadowHover: string
  shadowNone: string
  gradientBg: string
}

export function getMapRegionSectionPalette(
  isDark: boolean,
): MapRegionSectionPalette {
  return {
    bg: isDark ? '#1b1c1d' : '#ffffff',
    bgSecondary: isDark ? '#242628' : '#f8fafd',
    bgHover: isDark ? '#2d2f31' : '#f0f4f9',
    bgSelected: isDark ? 'rgba(168,199,250,0.14)' : '#e8f0fe',
    bgSelectedHover: isDark ? 'rgba(168,199,250,0.18)' : '#d3e3fd',
    border: isDark ? '#333537' : '#dde3ea',
    borderMedium: isDark ? '#444746' : '#c4c7c5',
    borderSelected: isDark ? 'rgba(168,199,250,0.42)' : 'rgba(11,87,208,0.4)',
    text: isDark ? '#e3e3e3' : '#1f1f1f',
    textSecondary: isDark ? '#c4c7c5' : '#444746',
    textMuted: isDark ? '#8e918f' : '#747775',
    primary: isDark ? '#a8c7fa' : '#0b57d0',
    primaryLight: isDark ? '#c2e7ff' : '#0842a0',
    badgeBg: isDark ? 'rgba(168,199,250,0.14)' : '#e8f0fe',
    badgeBorder: isDark ? 'rgba(168,199,250,0.32)' : 'rgba(11,87,208,0.28)',
    badgeText: isDark ? '#a8c7fa' : '#0b57d0',
    blueBadgeBg: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
    blueBadgeBorder: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
    blueBadgeText: isDark ? '#d4d4d8' : '#52525b',
    divider: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    shadow: () => 'none',
    shadowSelected: 'none',
    shadowHover: 'none',
    shadowNone: 'none',
    gradientBg: isDark ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.03)',
  }
}

/** 국가 상세「조약 · 협정」탭 — styled-components `theme.ts`로 주입 */
export type TreatySectionPalette = {
  bg: string
  card: string
  border: string
  borderMid: string
  text: string
  textSub: string
  textMuted: string
  main: string
  mainLight: string
  mainHover: string
  danger: string
  dangerLight: string
  success: string
  successLight: string
  gold: string
  inputBg: string
  signatoryChipBorder: string
  badgeGuarantorBg: string
  badgeGuarantorText: string
  badgeMediatorBg: string
  badgeMediatorText: string
  badgeObserverBg: string
  badgeObserverText: string
  termSecretBg: string
  termSecretBorder: string
  cardHoverShadow: string
  modalShadow: string
}

export function getTreatySectionPalette(isDark: boolean): TreatySectionPalette {
  return {
    bg: isDark ? '#242628' : '#f8fafd',
    card: isDark ? '#1b1c1d' : '#ffffff',
    border: isDark ? '#333537' : '#dde3ea',
    borderMid: isDark ? '#444746' : '#c4c7c5',
    text: isDark ? '#e3e3e3' : '#1f1f1f',
    textSub: isDark ? '#c4c7c5' : '#444746',
    textMuted: isDark ? '#8e918f' : '#747775',
    main: isDark ? '#a8c7fa' : '#0b57d0',
    mainLight: isDark ? 'rgba(168,199,250,0.14)' : '#e8f0fe',
    mainHover: isDark ? '#c2e7ff' : '#0842a0',
    danger: '#ef4444',
    dangerLight: isDark ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.06)',
    success: '#10b981',
    successLight: isDark ? 'rgba(16,185,129,0.12)' : '#ecfdf5',
    gold: isDark ? '#fbbf24' : '#d97706',
    inputBg: isDark ? '#242628' : '#f8fafd',
    signatoryChipBorder: isDark ? 'rgba(168,199,250,0.35)' : 'rgba(11,87,208,0.3)',
    badgeGuarantorBg: isDark ? 'rgba(245,158,11,0.15)' : 'rgba(245,158,11,0.1)',
    badgeGuarantorText: isDark ? '#fbbf24' : '#b45309',
    badgeMediatorBg: isDark ? 'rgba(16,185,129,0.14)' : 'rgba(16,185,129,0.1)',
    badgeMediatorText: isDark ? '#34d399' : '#047857',
    badgeObserverBg: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
    badgeObserverText: isDark ? '#a1a1aa' : '#52525b',
    termSecretBg: isDark ? 'rgba(239,68,68,0.1)' : 'rgba(239,68,68,0.05)',
    termSecretBorder: isDark ? 'rgba(239,68,68,0.32)' : 'rgba(239,68,68,0.25)',
    cardHoverShadow: 'none',
    modalShadow: isDark
      ? '0 20px 60px rgba(0, 0, 0, 0.55)'
      : '0 20px 60px rgba(15, 23, 42, 0.18)',
  }
}

declare module 'styled-components' {
  export interface DefaultTheme {
    /** `TreatySectionWidget`에서 `ThemeProvider`로 병합 */
    ts?: TreatySectionPalette
    /** `GovernmentInfoSection` 부처 카테고리 모달 — `ThemeProvider`로 병합 */
    gov?: CabinetsSectionPalette
  }
}
