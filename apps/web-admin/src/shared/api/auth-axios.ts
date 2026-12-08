import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'

import { VITE_API_BASE_URL } from './api-env'
import { readStoredAccessToken, refreshAccessSession } from './auth-token'

type RetriableAxiosConfig = InternalAxiosRequestConfig & {
  _retriedAfterRefresh?: boolean
}

function setAuthHeader(headers: any, token: string | null) {
  if (!headers) return
  if (token) {
    if (typeof headers.set === 'function') {
      headers.set('Authorization', `Bearer ${token}`)
    } else {
      headers.Authorization = `Bearer ${token}`
    }
  } else if (typeof headers.delete === 'function') {
    headers.delete('Authorization')
  } else {
    delete headers.Authorization
  }
}

/**
 * 쿠키(`withCredentials: true`) + 세션 스토어 Bearer 헤더 동기화 +
 * 401 응답 시 `/auth/refresh` 단일 비행 갱신 후 1회 자동 재시도를 지원하는 공용 Axios 클라이언트 팩토리.
 */
export function createAuthenticatedAxiosClient(
  config?: AxiosRequestConfig,
): AxiosInstance {
  const client = axios.create({
    baseURL: VITE_API_BASE_URL,
    headers: {
      'Content-Type': 'application/json',
    },
    withCredentials: true,
    ...config,
  })

  if (client?.interceptors?.request?.use) {
    client.interceptors.request.use((reqConfig) => {
      reqConfig.withCredentials = reqConfig.withCredentials ?? true
      const token = readStoredAccessToken()
      if (token) {
        reqConfig.headers = reqConfig.headers ?? ({} as any)
        const existing =
          typeof reqConfig.headers.get === 'function'
            ? reqConfig.headers.get('Authorization')
            : reqConfig.headers.Authorization
        if (!existing) {
          setAuthHeader(reqConfig.headers, token)
        }
      }
      return reqConfig
    })
  }

  if (client?.interceptors?.response?.use) {
    client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const status = error?.response?.status
        const originalConfig = error?.config as RetriableAxiosConfig | undefined
        const reqUrl = originalConfig?.url ?? ''
        const isAuthEndpoint =
          reqUrl.includes('/auth/refresh') || reqUrl.includes('/auth/login')

        if (
          status === 401 &&
          originalConfig &&
          !originalConfig._retriedAfterRefresh &&
          !isAuthEndpoint
        ) {
          originalConfig._retriedAfterRefresh = true
          const refreshed = await refreshAccessSession(
            originalConfig.baseURL || undefined,
          )
          if (refreshed) {
            setAuthHeader(originalConfig.headers, readStoredAccessToken())
            return client.request(originalConfig)
          }
        }

        return Promise.reject(error)
      },
    )
  }

  return client
}
