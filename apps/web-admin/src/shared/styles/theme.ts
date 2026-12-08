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
    primary: '#1f1f1f',
    hover: '#333333',
    disabled: '#a3a3a3',
    text: '#ffffff',
  },
  header: {
    primary: 'rgba(255, 255, 255, 0.96)',
    secondary: '#fcfcfc',
  },
  background: {
    primary: '#ffffff',
    secondary: '#f7f7f7',
    tertiary: '#efefef',
    quaternary: '#e4e4e4',
  },
  white: '#ffffff',
  primary: '#1f1f1f',
  secondary: '#404040',
  accent: '#1f1f1f',
  success: '#146c2e',
  warning: '#b06000',
  error: '#b3261e',
  active: '#1f1f1f',
  activeLight: '#ededed',
  hover: '#f2f2f2',
  text: {
    primary: '#1f1f1f',
    secondary: '#5e5e5e',
    tertiary: '#8a8a8a',
  },
  border: {
    light: '#efefef',
    default: '#e5e5e5',
    medium: '#d4d4d4',
    dark: '#a3a3a3',
  },
  shadow: {
    sm: 'rgba(0, 0, 0, 0.04)',
    md: 'rgba(0, 0, 0, 0.08)',
    lg: 'rgba(0, 0, 0, 0.12)',
    xl: 'rgba(0, 0, 0, 0.16)',
  },
  gradient: {
    primary: 'linear-gradient(135deg, #1f1f1f 0%, #333333 100%)',
    secondary: 'linear-gradient(135deg, #333333 0%, #525252 100%)',
    accent: 'linear-gradient(135deg, #146c2e 0%, #1e8e3e 100%)',
    blue: 'linear-gradient(135deg, #f5f5f5 0%, #ebebeb 100%)',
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
      fg: '#5e5e5e',
      border: '#d4d4d4',
    },
    success: {
      bg: 'transparent',
      fg: '#146c2e',
      border: '#a8dab5',
    },
  },
  focusRing: {
    primary: '0 0 0 2px rgba(31, 31, 31, 0.25)',
    danger: '0 0 0 2px #b3261e',
  },
}

const darkColors = {
  button: {
    primary: '#2f2f2f',
    hover: '#3a3a3a',
    disabled: '#262626',
    text: '#f2f2f2',
  },
  header: {
    primary: 'rgba(24, 24, 24, 0.97)',
    secondary: '#141414',
  },
  background: {
    primary: '#181818',
    secondary: '#202020',
    tertiary: '#282828',
    quaternary: '#333333',
  },
  white: '#181818',
  primary: '#333333',
  secondary: '#a3a3a3',
  accent: '#e5e5e5',
  success: '#6dd58c',
  warning: '#fcc934',
  error: '#f2b8b5',
  active: '#f0f0f0',
  activeLight: 'rgba(255, 255, 255, 0.09)',
  hover: '#242424',
  text: {
    primary: '#ebebeb',
    secondary: '#a3a3a3',
    tertiary: '#787878',
  },
  border: {
    light: '#242424',
    default: '#2c2c2c',
    medium: '#3d3d3d',
    dark: '#525252',
  },
  shadow: {
    sm: 'rgba(0, 0, 0, 0.22)',
    md: 'rgba(0, 0, 0, 0.32)',
    lg: 'rgba(0, 0, 0, 0.42)',
    xl: 'rgba(0, 0, 0, 0.52)',
  },
  gradient: {
    primary: 'linear-gradient(135deg, #2b2b2b 0%, #3a3a3a 100%)',
    secondary: 'linear-gradient(135deg, #333333 0%, #484848 100%)',
    accent: 'linear-gradient(135deg, #1e8e3e 0%, #34a853 100%)',
    blue: 'linear-gradient(135deg, #202020 0%, #2a2a2a 100%)',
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
      fg: '#a3a3a3',
      border: 'rgba(255, 255, 255, 0.16)',
    },
    success: {
      bg: 'transparent',
      fg: '#81c995',
      border: 'rgba(129, 201, 149, 0.4)',
    },
  },
  focusRing: {
    primary: '0 0 0 2px rgba(255, 255, 255, 0.28)',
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
