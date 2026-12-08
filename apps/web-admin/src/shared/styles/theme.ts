// src/shared/theme.ts
import 'styled-components'

// spacing/borderRadius/fontSize/fontWeight/zIndex 공통 정의 (라이트/다크 동일)
const BASE_THEME = {
  spacing: {
    xs: '0.25rem',
    sm: '0.5rem',
    md: '1rem',
    lg: '1.5rem',
    xl: '2rem',
    '2xl': '3rem',
  },
  borderRadius: {
    sm: '0.375rem',
    md: '0.5rem',
    lg: '0.75rem',
    xl: '1rem',
    full: '9999px',
  },
  fontSize: {
    xs: '0.75rem',
    sm: '0.875rem',
    md: '1rem',
    lg: '1.125rem',
    xl: '1.25rem',
    '2xl': '1.5rem',
    '3xl': '1.875rem',
  },
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
  fonts: {
    mono: "'IBM Plex Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace",
  },
  zIndex: {
    dropdown: 1000,
    modal: 1050,
    overlay: 1100,
  },
} as const

const lightColors = {
  button: {
    primary: '#0b57d0',
    hover: '#0842a0',
    disabled: '#9ca3af',
    text: '#ffffff',
  },
  header: {
    primary: 'rgba(255, 255, 255, 0.96)',
    secondary: '#f0f4f9',
  },
  background: {
    primary: '#ffffff',
    secondary: '#f8fafd',
    tertiary: '#f0f4f9',
    quaternary: '#e1e6ed',
  },
  white: '#ffffff',
  primary: '#0b57d0',
  secondary: '#1a73e8',
  accent: '#0b57d0',
  success: '#146c2e',
  warning: '#b06000',
  error: '#b3261e',
  active: '#0b57d0',
  activeLight: '#d3e3fd',
  hover: '#f0f4f9',
  text: {
    primary: '#1f1f1f',
    secondary: '#444746',
    tertiary: '#5f6368',
  },
  border: {
    light: '#edf2f7',
    default: '#dde3ea',
    medium: '#c4c7c5',
    dark: '#8e918f',
  },
  shadow: {
    sm: 'rgba(0, 0, 0, 0.04)',
    md: 'rgba(0, 0, 0, 0.08)',
    lg: 'rgba(0, 0, 0, 0.12)',
    xl: 'rgba(0, 0, 0, 0.16)',
  },
  gradient: {
    primary: 'linear-gradient(135deg, #0b57d0 0%, #1a73e8 100%)',
    secondary: 'linear-gradient(135deg, #1a73e8 0%, #4285f4 100%)',
    accent: 'linear-gradient(135deg, #146c2e 0%, #1e8e3e 100%)',
    blue: 'linear-gradient(135deg, #e8f0fe 0%, #d3e3fd 100%)',
    pink: 'linear-gradient(135deg, #fce8e6 0%, #fad2cf 100%)',
  },
  alert: {
    warning: {
      bg: 'transparent',
      fg: '#b06000',
      border: '#fbbc04',
    },
    danger: {
      bg: 'transparent',
      fg: '#b3261e',
      border: '#f2b8b5',
    },
    info: {
      bg: 'transparent',
      fg: '#444746',
      border: '#c4c7c5',
    },
    success: {
      bg: 'transparent',
      fg: '#146c2e',
      border: '#a8dab5',
    },
  },
  focusRing: {
    primary: '0 0 0 2px #0b57d0',
    danger: '0 0 0 2px #b3261e',
  },
}

const darkColors = {
  button: {
    primary: '#1a73e8',
    hover: '#1967d2',
    disabled: '#333537',
    text: '#ffffff',
  },
  header: {
    primary: 'rgba(27, 28, 29, 0.97)',
    secondary: '#131314',
  },
  background: {
    primary: '#1b1c1d', // Google AI Studio 메인 캔버스 서피스
    secondary: '#242628', // 카드·패널 2레벨
    tertiary: '#2d2f31', // 호버·입력 3레벨
    quaternary: '#37393b', // 강조·칩 4레벨
  },
  white: '#1b1c1d',
  primary: '#1a73e8',
  secondary: '#8ab4f8',
  accent: '#a8c7fa',
  success: '#6dd58c',
  warning: '#fcc934',
  error: '#f2b8b5',
  active: '#a8c7fa',
  activeLight: 'rgba(168, 199, 250, 0.16)',
  hover: '#282a2c',
  text: {
    primary: '#e3e3e3',
    secondary: '#c4c7c5',
    tertiary: '#8e918f',
  },
  border: {
    light: '#282a2c',
    default: '#333537',
    medium: '#444746',
    dark: '#5e5e5e',
  },
  shadow: {
    sm: 'rgba(0, 0, 0, 0.22)',
    md: 'rgba(0, 0, 0, 0.32)',
    lg: 'rgba(0, 0, 0, 0.42)',
    xl: 'rgba(0, 0, 0, 0.52)',
  },
  gradient: {
    primary: 'linear-gradient(135deg, #1a73e8 0%, #4285f4 100%)',
    secondary: 'linear-gradient(135deg, #4285f4 0%, #8ab4f8 100%)',
    accent: 'linear-gradient(135deg, #1e8e3e 0%, #34a853 100%)',
    blue: 'linear-gradient(135deg, #1a283d 0%, #1f3556 100%)',
    pink: 'linear-gradient(135deg, #3c1f22 0%, #53262b 100%)',
  },
  alert: {
    warning: {
      bg: 'transparent',
      fg: '#fcc934',
      border: 'rgba(252, 201, 52, 0.4)',
    },
    danger: {
      bg: 'transparent',
      fg: '#f28b82',
      border: 'rgba(242, 139, 130, 0.4)',
    },
    info: {
      bg: 'transparent',
      fg: '#c4c7c5',
      border: 'rgba(255, 255, 255, 0.16)',
    },
    success: {
      bg: 'transparent',
      fg: '#81c995',
      border: 'rgba(129, 201, 149, 0.4)',
    },
  },
  focusRing: {
    primary: '0 0 0 2px #a8c7fa',
    danger: '0 0 0 2px #f28b82',
  },
}

declare module 'styled-components' {
  export interface DefaultTheme {
    mode: 'light' | 'dark'
    colors: typeof lightColors
    spacing: typeof BASE_THEME.spacing
    borderRadius: typeof BASE_THEME.borderRadius
    fontSize: typeof BASE_THEME.fontSize
    fontWeight: typeof BASE_THEME.fontWeight
    fonts: typeof BASE_THEME.fonts
    zIndex: typeof BASE_THEME.zIndex
  }
}

const lightTheme = { ...BASE_THEME, colors: lightColors }
const darkTheme = { ...BASE_THEME, colors: darkColors }

export const theme = lightTheme
export const darkThemeConfig = darkTheme

export const getTheme = (mode: 'light' | 'dark') => ({
  mode,
  ...BASE_THEME,
  colors: mode === 'dark' ? darkColors : lightColors,
})
