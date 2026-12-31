import { Platform } from 'react-native'
import Constants from 'expo-constants'
import {
  readAccessToken,
  readApiHostOverride,
  saveAccessToken,
} from '../lib/storage'

const DEFAULT_API_PORT = process.env.EXPO_PUBLIC_API_PORT || '8000'

function extractMetroHostUri(): string | null {
  return (
    (Constants.expoConfig as { hostUri?: string } | null)?.hostUri ??
    (Constants as unknown as { expoGoConfig?: { hostUri?: string } }).expoGoConfig?.hostUri ??
    null
  )
}

function getConfiguredEnvApiUrl(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL?.trim()
  if (fromEnv) return normalizeApiHostUrl(fromEnv)

  const extraUrl = (
    Constants.expoConfig?.extra as { defaultApiBaseUrl?: string } | undefined
  )?.defaultApiBaseUrl?.trim()
  if (extraUrl) return normalizeApiHostUrl(extraUrl)

  return null
}

/**
 * 사용자가 '192.168.0.10:8000' 또는 'api.papyrus.kr' 처럼 프로토콜 없이 입력해도
 * 로컬 IP·포트는 http://, 공인 도메인은 https:// 로 안전하게 정규화합니다.
 */
export function normalizeApiHostUrl(rawInput?: string | null): string | null {
  const trimmed = rawInput?.trim()
  if (!trimmed) return null

  const withoutTrailingSlash = trimmed.replace(/\/+$/, '')
  if (/^https?:\/\//i.test(withoutTrailingSlash)) {
    return withoutTrailingSlash
  }

  const isLocalOrPortAddress =
    /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|\d+\.\d+\.\d+\.\d+)/i.test(
      withoutTrailingSlash,
    ) ||
    /\.local(?::\d+)?$/i.test(withoutTrailingSlash) ||
    /:\d+$/.test(withoutTrailingSlash)

  return `${isLocalOrPortAddress ? 'http' : 'https'}://${withoutTrailingSlash}`
}

function detectDevHost(): string {
  const hostUri = extractMetroHostUri()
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
  customHostOverride = normalizeApiHostUrl(host)
}

export function onHttpUnauthorized(cb: (() => void) | null) {
  unauthorizedListener = cb
}

export function getApiBaseUrl(): string {
  if (customHostOverride) return customHostOverride
  const envUrl = getConfiguredEnvApiUrl()
  if (envUrl) return envUrl
  return detectDevHost()
}

/**
 * APK/IPA 실기기 단독 설치 상태에서 EXPO_PUBLIC_API_BASE_URL도 없고
 * 사용자가 아직 커스텀 API 주소도 지정하지 않아 에뮬레이터 루프백(10.0.2.2/localhost)으로 빠지는 상태인지 판별합니다.
 */
export function isStandaloneServerUnconfigured(): boolean {
  if (Platform.OS === 'web') return false
  if (customHostOverride) return false
  if (getConfiguredEnvApiUrl()) return false
  if (extractMetroHostUri()) return false
  return true
}

export interface ServerPingResult {
  ok: boolean
  url: string
  latencyMs: number
  message: string
}

export async function pingApiServer(candidateInput?: string | null): Promise<ServerPingResult> {
  const targetBase = normalizeApiHostUrl(candidateInput) ?? getApiBaseUrl()
  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4500)

  try {
    const response = await fetch(`${targetBase}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    const latencyMs = Date.now() - startedAt
    const rawText = await response.text()
    let parsedBody: Record<string, unknown> | null = null
    if (rawText) {
      try {
        parsedBody = JSON.parse(rawText) as Record<string, unknown>
      } catch {
        parsedBody = null
      }
    }

    if (response.ok) {
      const checks = parsedBody?.checks as
        | { database?: { status?: string } }
        | undefined
      const dbLabel =
        checks?.database?.status === 'ok' ? ' · DB 정상' : ''
      return {
        ok: true,
        url: targetBase,
        latencyMs,
        message: `서버 응답 확인 (${latencyMs}ms${dbLabel})`,
      }
    }

    return {
      ok: false,
      url: targetBase,
      latencyMs,
      message: `서버가 상태 코드 ${response.status}로 응답했습니다. Papyrus API 포트(:8000)인지 확인해 주세요.`,
    }
  } catch (error: unknown) {
    const latencyMs = Date.now() - startedAt
    const isAborted =
      error instanceof Error &&
      (error.name === 'AbortError' || /aborted/i.test(error.message))
    return {
      ok: false,
      url: targetBase,
      latencyMs,
      message: isAborted
        ? `${targetBase} 응답 시간이 초과되었습니다. 동일 Wi-Fi 여부 및 서버 방화벽을 확인해 주세요.`
        : `${targetBase} 에 연결할 수 없습니다. 서버 실행 상태(` +
          '`npm run serve:api:lan`' +
          `)와 주소를 확인해 주세요.`,
    }
  } finally {
    clearTimeout(timer)
  }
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
    if (err.status === 401) return '오래 자리를 비워 문이 닫혔어요. 다시 로그인해 주세요.'
    if (err.status === 403) return '이 기록은 볼 수 있는 사람이 따로 있어요.'
    if (err.status === 404) return '그 기록을 찾지 못했어요. 이미 지워졌을 수 있어요.'
    if (err.status === 409) return err.message || '다른 곳에서 먼저 고쳤어요. 새로 불러온 뒤 다시 해 주세요.'
    return err.message || `서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요. (${err.status})`
  }
  if (err instanceof Error) {
    if (err.name === 'AbortError' || /aborted/i.test(err.message)) {
      return '서버가 한참 대답이 없어요. 컴퓨터와 같은 와이파이를 쓰는지 확인해 주세요.'
    }
    if (/Network request failed|Failed to fetch/i.test(err.message)) {
      return '서버에 닿지 못했어요. 컴퓨터의 파피루스 서버가 켜져 있는지 확인해 주세요.'
    }
    return err.message
  }
  return '까닭 모를 문제가 생겼어요. 다시 한번 해 주세요.'
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined | null>
  body?: unknown
  skipAuth?: boolean
  timeoutMs?: number
  isRetryAfterRefresh?: boolean
}

let inflightRefreshPromise: Promise<string | null> | null = null

async function tryRefreshAccessToken(base: string): Promise<string | null> {
  if (inflightRefreshPromise) return inflightRefreshPromise

  inflightRefreshPromise = (async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    try {
      const response = await fetch(`${base}/auth/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        signal: controller.signal,
      })
      if (!response.ok) return null
      const rawText = await response.text()
      if (!rawText) return null
      const parsed = unwrapData<{ ok?: boolean; accessToken?: string }>(
        JSON.parse(rawText),
      )
      if (parsed?.ok && parsed.accessToken) {
        cachedToken = parsed.accessToken
        await saveAccessToken(parsed.accessToken)
        return parsed.accessToken
      }
      return null
    } catch {
      return null
    } finally {
      clearTimeout(timer)
      inflightRefreshPromise = null
    }
  })()

  return inflightRefreshPromise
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

function extractServerErrorMessage(parsed: unknown, status: number): string {
  if (typeof parsed === 'object' && parsed !== null) {
    const record = parsed as Record<string, unknown>
    if ('message' in record && record.message) {
      return Array.isArray(record.message)
        ? (record.message as string[]).join('\n')
        : String(record.message)
    }
    if (
      'error' in record &&
      typeof record.error === 'object' &&
      record.error !== null &&
      'message' in (record.error as Record<string, unknown>)
    ) {
      const nestedMsg = (record.error as Record<string, unknown>).message
      return Array.isArray(nestedMsg)
        ? (nestedMsg as string[]).join('\n')
        : String(nestedMsg)
    }
  }
  return `요청 실패 (${status})`
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    query,
    body,
    skipAuth = false,
    timeoutMs = 15000,
    isRetryAfterRefresh = false,
  } = options
  const base = getApiBaseUrl()
  const cleanPath = path.startsWith('/') ? path : `/${path}`

  const params = new URLSearchParams()
  if (query) {
    for (const [paramKey, paramVal] of Object.entries(query)) {
      if (paramVal !== undefined && paramVal !== null && paramVal !== '') {
        params.set(paramKey, String(paramVal))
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

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }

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
    if (
      res.status === 401 &&
      !skipAuth &&
      !cleanPath.startsWith('/auth/') &&
      !isRetryAfterRefresh
    ) {
      const refreshedToken = await tryRefreshAccessToken(base)
      if (refreshedToken) {
        return httpRequest<T>(path, {
          ...options,
          isRetryAfterRefresh: true,
        })
      }
      unauthorizedListener?.()
    } else if (
      res.status === 401 &&
      !skipAuth &&
      !cleanPath.startsWith('/auth/')
    ) {
      unauthorizedListener?.()
    }
    throw new ApiError(extractServerErrorMessage(parsed, res.status), res.status, parsed)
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
