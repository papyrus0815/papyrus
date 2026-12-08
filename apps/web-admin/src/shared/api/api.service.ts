import { IConnection } from '@nestia/fetcher'

import {
  LOGIN_PATH,
  onAccessTokenRefreshed,
  readStoredAccessToken,
  REFRESH_PATH,
  refreshAccessSession,
  resolveRuntimeApiBaseUrl,
} from './auth-token'

export { readStoredAccessToken, refreshAccessSession }

function buildRetryInitWithFreshToken(init?: RequestInit): RequestInit {
  const nextHeaders = new Headers(init?.headers ?? undefined)
  const freshToken = readStoredAccessToken()
  if (freshToken) {
    nextHeaders.set('Authorization', `Bearer ${freshToken}`)
  } else {
    nextHeaders.delete('Authorization')
  }
  return {
    ...init,
    credentials: init?.credentials ?? 'include',
    headers: nextHeaders,
  }
}

// 401 시 refresh(쿠키) 후 한 번 재시도하는 fetch 래퍼 (토큰 만료 시 자동 복구)
function createFetchWithRefresh(getConnection: () => IConnection): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url
    const isAuthEndpoint =
      url.includes(REFRESH_PATH) || url.includes(LOGIN_PATH)

    let res = await fetch(input, init)

    if (res.status === 401 && !isAuthEndpoint && typeof window !== 'undefined') {
      const ok = await refreshAccessSession(getConnection().host)
      if (ok) {
        getConnection()
        res = await fetch(input, buildRetryInitWithFreshToken(init))
      }
    }

    return res
  }
}

// Nestia SDK를 사용한 API 서비스
export class NestiaApiService {
  private connection: IConnection
  private baseURL: string

  constructor(baseURL: string, token?: string) {
    this.baseURL = baseURL
    this.connection = {
      host: baseURL,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      options: { credentials: 'include' as RequestCredentials },
      fetch: createFetchWithRefresh(() => {
        this.syncTokenFromStorage()
        return this.connection
      }),
    }
  }

  // Axios 유사 인터페이스 호환 메서드 (일부 기존 코드 호환용)
  async get<T = any>(path: string): Promise<{ data: T }> {
    throw new Error(
      `GET ${path} is not supported by NestiaApiService. Replace with SDK call.`,
    )
  }

  // 토큰 업데이트
  updateToken(token: string) {
    this.connection.headers = {
      ...this.connection.headers,
      Authorization: `Bearer ${token}`,
    }
  }

  // 기본 URL 업데이트
  updateBaseURL(baseURL: string) {
    this.connection.host = baseURL
  }

  // 현재 연결 정보 제공 (도메인 레이어에서 SDK 호출 시 사용)
  getConnection(): IConnection {
    this.syncTokenFromStorage()
    this.connection.options = {
      ...this.connection.options,
      credentials: 'include' as RequestCredentials,
    }
    return this.connection
  }

  private syncTokenFromStorage(): void {
    if (typeof window === 'undefined') return

    try {
      const token = readStoredAccessToken()
      const prev = this.connection.headers ?? {}
      const next = { ...prev } as Record<string, IConnection.HeaderValue>
      if (token) next['Authorization'] = `Bearer ${token}`
      else delete next['Authorization']
      this.connection.headers = next
    } catch {
      // ignore
    }
  }
}

// 싱글톤 인스턴스
export const nestiaApiService = new NestiaApiService(resolveRuntimeApiBaseUrl())

onAccessTokenRefreshed((freshToken) => {
  nestiaApiService.updateToken(freshToken)
})
