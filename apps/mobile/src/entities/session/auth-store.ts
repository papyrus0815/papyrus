import { create } from 'zustand'
import { useRecentStore } from '@/src/entities/recent/recent-store'
import { accountApi, authApi } from '@/src/shared/api/endpoints'
import {
  getApiBaseUrl,
  hydrateHttpConfig,
  normalizeApiHostUrl,
  onHttpUnauthorized,
  setHttpHostOverride,
  setHttpToken,
} from '@/src/shared/api/http'
import type { AccountMe } from '@/src/shared/api/types'
import {
  readLastVisitor,
  removeAccessToken,
  saveAccessToken,
  saveApiHostOverride,
  saveLastVisitor,
} from '@/src/shared/lib/storage'

export type AuthStatus = 'booting' | 'authenticated' | 'guest'

interface AuthState {
  status: AuthStatus
  token: string | null
  user: AccountMe | null
  apiHostOverride: string | null
  resolvedApiUrl: string
  bootstrap: () => Promise<void>
  signIn: (account: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  refreshMe: () => Promise<void>
  updateApiHost: (url: string | null) => Promise<void>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'booting',
  token: null,
  user: null,
  apiHostOverride: null,
  resolvedApiUrl: getApiBaseUrl(),

  bootstrap: async () => {
    onHttpUnauthorized(() => {
      void get().signOut()
    })

    const { token, hostOverride } = await hydrateHttpConfig()
    set({
      token,
      apiHostOverride: hostOverride,
      resolvedApiUrl: getApiBaseUrl(),
    })

    if (!token) {
      set({ status: 'guest', user: null })
      return
    }

    try {
      const me = await accountApi.me()
      set({ status: 'authenticated', user: me })
    } catch (err: unknown) {
      // 네트워크 일시 오류라면 토큰은 유지하되 인증 상태로 진입 허용, 401이면 게스트 전환
      const isUnauthorized =
        typeof err === 'object' && err !== null && 'status' in err && (err as { status: number }).status === 401
      if (isUnauthorized) {
        await removeAccessToken()
        setHttpToken(null)
        set({ status: 'guest', token: null, user: null })
      } else {
        set({ status: 'authenticated', user: null })
      }
    }
  },

  signIn: async (account: string, password: string) => {
    const res = await authApi.login({ account: account.trim(), password })
    const token = res.accessToken
    if (!token) {
      throw new Error('서버에서 인증 토큰을 받지 못했습니다.')
    }
    setHttpToken(token)
    await saveAccessToken(token)

    let me: AccountMe | null = null
    try {
      me = await accountApi.me()
    } catch {
      // ignore me fetch failure right after login
    }
    // 다른 사람이 들어오면 앞사람이 본 것을 보이지 않는다
    const last = await readLastVisitor()
    if (last && last.account !== account.trim()) useRecentStore.getState().clear()
    await saveLastVisitor({
      account: account.trim(),
      name: me?.displayName || account.trim(),
    })

    set({
      status: 'authenticated',
      token,
      user: me,
    })
  },

  signOut: async () => {
    try {
      if (get().token) {
        await authApi.logout()
      }
    } catch {
      // ignore logout network errors
    }
    setHttpToken(null)
    await removeAccessToken()
    set({
      status: 'guest',
      token: null,
      user: null,
    })
  },

  refreshMe: async () => {
    if (!get().token) return
    try {
      const me = await accountApi.me()
      set({ user: me })
    } catch {
      // ignore
    }
  },

  updateApiHost: async (url: string | null) => {
    const normalized = normalizeApiHostUrl(url)
    setHttpHostOverride(normalized)
    await saveApiHostOverride(normalized)
    set({
      apiHostOverride: normalized,
      resolvedApiUrl: getApiBaseUrl(),
    })
  },
}))
