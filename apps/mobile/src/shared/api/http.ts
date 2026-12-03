import { Platform } from 'react-native'
import Constants from 'expo-constants'
import { readAccessToken, readApiHostOverride } from '../lib/storage'

const DEFAULT_API_PORT = process.env.EXPO_PUBLIC_API_PORT || '8000'

function detectDevHost(): string {
  const hostUri =
    (Constants.expoConfig as { hostUri?: string } | null)?.hostUri ??
    (Constants as unknown as { expoGoConfig?: { hostUri?: string } }).expoGoConfig?.hostUri ??
    null

  if (hostUri) {
    const host = hostUri.split(':')[0]
    if (host) return `http://${host}:${DEFAULT_API_PORT}`
  }

  if (Platform.OS === 'android') {
    return `http://10.0.2.2:${DEFAULT_API_PORT}`
  }

  return `http://localhost:${DEFAULT_API_PORT}`
}

let cachedToken: string | null = null
let customHostOverride: string | null = null
let unauthorizedListener: (() => void) | null = null

export function setHttpToken(token: string | null) {
  cachedToken = token
}

export function setHttpHostOverride(host: string | null) {
  customHostOverride = host ? host.replace(/\/$/, '') : null
}

export function onHttpUnauthorized(cb: (() => void) | null) {
  unauthorizedListener = cb
}

export function getApiBaseUrl(): string {
  if (customHostOverride) return customHostOverride
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim()
  if (envUrl) return envUrl.replace(/\/$/, '')
  return detectDevHost()
}

export async function hydrateHttpConfig(): Promise<{
  token: string | null
  hostOverride: string | null
}> {
  const [token, hostOverride] = await Promise.all([
    readAccessToken(),
    readApiHostOverride(),
  ])
  cachedToken = token
  customHostOverride = hostOverride
  return { token, hostOverride }
}

/**
 * 서버 업로드 경로(/uploads/...) 및 DB 내 이전 localhost URL을 현재 API 호스트 기준으로 정규화
 */
export function resolveImageUrl(rawPath?: string | null): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null
  const trimmed = rawPath.trim()
  if (!trimmed) return null

  const base = getApiBaseUrl()

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if (parsed.pathname.startsWith('/uploads/')) {
        return `${base}${parsed.pathname}${parsed.search}`
      }
    } catch {
      return trimmed
    }
    return trimmed
  }

  return trimmed.startsWith('/') ? `${base}${trimmed}` : `${base}/${trimmed}`
}

export class ApiError extends Error {
  status: number
  details?: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

export function formatErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return '인증이 만료되었습니다. 다시 로그인해 주세요.'
    if (err.status === 403) return '접근 권한이 없습니다.'
    if (err.status === 404) return '요청한 기록을 찾을 수 없습니다.'
    if (err.status === 409) return err.message || '다른 곳에서 먼저 수정되었습니다. 새로고침 후 다시 시도해 주세요.'
    return err.message || `서버 오류가 발생했습니다 (${err.status})`
  }
  if (err instanceof Error) {
    if (/Network request failed|Failed to fetch/i.test(err.message)) {
      return `서버(${getApiBaseUrl()})에 연결할 수 없습니다. API 서버 실행 상태와 주소를 확인해 주세요.`
    }
    return err.message
  }
  return '알 수 없는 오류가 발생했습니다.'
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined | null>
  body?: unknown
  skipAuth?: boolean
}

function unwrapData<T>(payload: unknown): T {
  if (
    payload &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    'data' in payload &&
    Object.keys(payload as Record<string, unknown>).length <= 3 &&
    ('success' in payload || 'statusCode' in payload || Object.keys(payload as Record<string, unknown>).length === 1)
  ) {
    return (payload as { data: T }).data
  }
  return payload as T
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, skipAuth = false } = options
  const base = getApiBaseUrl()
  const cleanPath = path.startsWith('/') ? path : `/${path}`

  const params = new URLSearchParams()
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v))
      }
    }
  }
  const qs = params.toString()
  const url = qs ? `${base}${cleanPath}?${qs}` : `${base}${cleanPath}`

  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (!skipAuth && cachedToken) {
    headers.Authorization = `Bearer ${cachedToken}`
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (res.status === 204) {
    return undefined as T
  }

  const text = await res.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuth && !cleanPath.startsWith('/auth/')) {
      unauthorizedListener?.()
    }
    const msg =
      typeof parsed === 'object' && parsed !== null && 'message' in parsed
        ? Array.isArray((parsed as { message: unknown }).message)
          ? ((parsed as { message: string[] }).message).join('\n')
          : String((parsed as { message: unknown }).message)
        : `요청 실패 (${res.status})`
    throw new ApiError(msg, res.status, parsed)
  }

  return unwrapData<T>(parsed)
}

export type UploadCategory =
  | 'persons'
  | 'events'
  | 'countries'
  | 'dynasties'
  | 'attachments'

export interface UploadResponse {
  url: string
  filename: string
  originalName: string
  size: number
  mimetype: string
}

export async function uploadImageAsset(params: {
  uri: string
  fileName?: string | null
  mimeType?: string | null
  category: UploadCategory
}): Promise<UploadResponse> {
  const base = getApiBaseUrl()
  const url = `${base}/upload/image?category=${encodeURIComponent(params.category)}`

  const formData = new FormData()
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(params.fileName || params.uri)
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg'
  const name = params.fileName || `upload-${Date.now()}.${ext}`
  const type = params.mimeType || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg')

  if (Platform.OS === 'web') {
    const blobRes = await fetch(params.uri)
    const blob = await blobRes.blob()
    formData.append('file', blob, name)
  } else {
    formData.append('file', {
      uri: params.uri,
      name,
      type,
    } as unknown as Blob)
  }

  const headers: Record<string, string> = {}
  if (cachedToken) {
    headers.Authorization = `Bearer ${cachedToken}`
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: formData,
  })

  const text = await res.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = text
  }

  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed !== null && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : `이미지 업로드 실패 (${res.status})`
    throw new ApiError(msg, res.status, parsed)
  }

  return unwrapData<UploadResponse>(parsed)
}
