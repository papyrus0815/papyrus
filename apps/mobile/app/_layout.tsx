import React, { useCallback, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Stack, useSegments } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useEventListPrefs } from '@/src/entities/event/event-list-prefs-store'
import { useRecentStore } from '@/src/entities/recent/recent-store'
import { useAuthStore } from '@/src/entities/session/auth-store'
import { nav } from '@/src/shared/lib/nav'
import { ThemeProvider, useTheme } from '@/src/shared/theme/theme-provider'
import { LightPalette } from '@/src/shared/theme/tokens'
import { DialogHost } from '@/src/shared/ui/dialog'
import { AppUpdateModal } from '@/src/widgets/app-update/app-update-modal'
import { LaunchSplash } from '@/src/widgets/launch-splash/launch-splash'
import { RecordQuickActions } from '@/src/widgets/quick-actions/record-quick-actions'

// 휴대폰이 띄운 첫 화면은 우리 시작 화면이 그려진 뒤에 걷는다
void SplashScreen.preventAutoHideAsync().catch(() => undefined)
// 같은 그림으로 이어지므로 서서히 지우면 오히려 겹쳐 보인다
SplashScreen.setOptions({ duration: 0, fade: false })

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function NavigationShell() {
  const { colors, scheme } = useTheme()
  const status = useAuthStore((state) => state.status)
  const bootstrap = useAuthStore((state) => state.bootstrap)
  const hydrateBookmarks = useBookmarkStore((state) => state.hydrate)
  const hydrateRecents = useRecentStore((state) => state.hydrate)
  const hydrateEventPrefs = useEventListPrefs((state) => state.hydrate)
  const segments = useSegments()
  const [splashing, setSplashing] = useState(true)
  const endSplash = useCallback(() => setSplashing(false), [])

  useEffect(() => {
    void bootstrap()
    void hydrateBookmarks()
    void hydrateRecents()
    void hydrateEventPrefs()
  }, [bootstrap, hydrateBookmarks, hydrateRecents, hydrateEventPrefs])

  useEffect(() => {
    if (status === 'booting') return
    const inLogin = segments[0] === 'login'

    if (status === 'guest' && !inLogin) {
      queryClient.clear()
      nav.toLogin()
    } else if (status === 'authenticated' && inLogin) {
      nav.toHome()
    }
  }, [status, segments])

  const isBooting = status === 'booting'
  // 시작 화면은 늘 로고색, 로그인은 늘 흰 바탕이다
  const needsLightBar =
    splashing || (scheme === 'dark' && segments[0] !== 'login')

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg.canvas }]}>
      <StatusBar style={needsLightBar ? 'light' : 'dark'} />
      {isBooting ? null : <AppScreens splashing={splashing} />}
      {splashing ? <LaunchSplash ready={!isBooting} onDone={endSplash} /> : null}
    </View>
  )
}

function AppScreens({ splashing }: { splashing: boolean }) {
  const { colors } = useTheme()
  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg.canvas },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen
          name="login"
          options={{
            animation: 'fade',
            contentStyle: { backgroundColor: LightPalette.bg.elevated },
          }}
        />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="event/[id]" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="country/[id]" />
        <Stack.Screen name="historical-country/[id]" />
        <Stack.Screen name="dynasty/[id]" />
        <Stack.Screen
          name="event/form"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="person/form"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="search"
          options={{ presentation: 'modal', animation: 'fade_from_bottom' }}
        />
        <Stack.Screen name="ai-copilot" />
        <Stack.Screen name="bookmarks" />
        <Stack.Screen name="year/[year]" />
        <Stack.Screen name="care/index" />
        <Stack.Screen name="care/[gap]" />
      </Stack>
      <RecordQuickActions />
      <DialogHost base />
      <AppUpdateModal ready={!splashing} />
    </>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <NavigationShell />
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
})
