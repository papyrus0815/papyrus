import { useSessionStore } from '@/entities/session/session.store'

import { VITE_API_BASE_URL } from './api-env'

export const REFRESH_PATH = '/auth/refresh'
export const LOGIN_PATH = '/auth/login'

export function resolveRuntimeApiBaseUrl(): string {
  const envUrl = VITE_API_BASE_URL

  const isElectron =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'file:' ||
      (window as unknown as { electron?: unknown }).electron !== undefined)

  if (!envUrl || envUrl.trim() === '') {
    if (isElectron) return 'http://localhost:8000'
    return typeof window !== 'undefined' ? window.location.origin : ''
  }

  return envUrl
}

/**
 * zustand 세션 스토어 및 localStorage / sessionStorage 에서 최신 액세스 토큰 조회
 */
export function readStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null
  try {
    let token: string | null = useSessionStore.getState().token ?? null
    if (!token) {
      const persisted =
        localStorage.getItem('session-storage') ??
        sessionStorage.getItem('session-storage')
      if (persisted) {
        const parsed = JSON.parse(persisted)
        token = (parsed?.state?.token as string) ?? null
      }
    }
    if (!token) token = localStorage.getItem('token')
    return token
  } catch {
    return null
  }
}

let sharedRefreshPromise: Promise<boolean> | null = null
const tokenListeners = new Set<(token: string) => void>()

export function onAccessTokenRefreshed(
  listener: (token: string) => void,
): () => void {
  tokenListeners.add(listener)
  return () => {
    tokenListeners.delete(listener)
  }
}

/**
 * 401 발생 시 /auth/refresh(httpOnly refresh_token 쿠키)로 액세스 토큰을 단일 비행(single-flight) 갱신한다.
 * 서버가 새 accessToken을 본문에 내려주면 세션 스토어와 구독 클라이언트 헤더까지 즉시 동기화한다.
 */
export function refreshAccessSession(baseHost?: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (!sharedRefreshPromise) {
    sharedRefreshPromise = (async () => {
      try {
        const resolvedBase = (baseHost ?? resolveRuntimeApiBaseUrl()).replace(
          /\/$/,
          '',
        )
        const response = await fetch(`${resolvedBase}${REFRESH_PATH}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        })
        if (!response.ok) return false
        const body = (await response.json().catch(() => null)) as
          | { ok?: boolean; accessToken?: string }
          | null
        if (body && body.ok === false) return false
        if (body?.accessToken) {
          const currentUsername = useSessionStore.getState().username
          useSessionStore.getState().setSession({
            token: body.accessToken,
            username: currentUsername,
          })
          tokenListeners.forEach((fn) => fn(body.accessToken!))
        }
        return true
      } catch {
        return false
      } finally {
        sharedRefreshPromise = null
      }
    })()
  }
  return sharedRefreshPromise
}
