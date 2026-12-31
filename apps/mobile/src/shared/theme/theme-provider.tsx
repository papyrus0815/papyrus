import React, { createContext, useContext, useEffect } from 'react'
import { useColorScheme } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'
import {
  type ColorPalette,
  DarkPalette,
  LightPalette,
  type ResolvedScheme,
  type ThemeMode,
} from './tokens'

const THEME_STORAGE_KEY = 'papyrus.mobile.theme_mode.v2'

interface ThemeStoreState {
  mode: ThemeMode
  hydrated: boolean
  setMode: (mode: ThemeMode) => void
  hydrate: () => Promise<void>
}

export const useThemeStore = create<ThemeStoreState>((set) => ({
  mode: 'light',
  hydrated: false,
  setMode: (mode) => {
    set({ mode })
    void AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch(() => {})
  },
  hydrate: async () => {
    try {
      const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY)
      if (saved === 'system' || saved === 'dark' || saved === 'light') {
        set({ mode: saved, hydrated: true })
        return
      }
    } catch {
      // ignore storage errors
    }
    set({ hydrated: true })
  },
}))

interface ThemeContextValue {
  colors: ColorPalette
  scheme: ResolvedScheme
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
}

const ThemeContext = createContext<ThemeContextValue>({
  colors: LightPalette,
  scheme: 'light',
  mode: 'light',
  setMode: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme()
  const mode = useThemeStore((state) => state.mode)
  const setMode = useThemeStore((state) => state.setMode)
  const hydrate = useThemeStore((state) => state.hydrate)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const scheme: ResolvedScheme =
    mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode

  const colors = scheme === 'dark' ? DarkPalette : LightPalette

  return (
    <ThemeContext.Provider value={{ colors, scheme, mode, setMode }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}
