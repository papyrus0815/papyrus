/** 선거 폼(등록 모달·상세) 공용 — 날짜·숫자 입력 정리, 서술 칸 줄글 ↔ HTML */
import { sanitizeRichTextHtml } from '@/shared/lib/sanitize-rich-text-html'

/**
 * 등록 모달의 서술 칸(종료 서술·설명)은 textarea — 저장값은 여전히 HTML(상세 지면이 서식 있는 글로 읽는다).
 * 열 때 HTML → 줄글, 저장할 때 줄글 → <p>. 빈 줄 = 문단, 한 줄 바꿈 = <br>.
 */
export function richHtmlToEditableText(html: string | null | undefined): string {
  const raw = (html ?? '').trim()
  if (!raw) return ''
  if (!raw.includes('<')) return raw
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
  let decoded = withBreaks
  if (typeof document !== 'undefined') {
    const decoder = document.createElement('textarea')
    decoder.innerHTML = withBreaks
    decoded = decoder.value
  } else {
    decoded = withBreaks.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  }
  return decoded.replace(/\n{3,}/g, '\n\n').trim()
}

export function plainTextToRichHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  const escapeHtml = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return trimmed
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/** 손대지 않은 칸은 원래 HTML 그대로(인물 링크·서식 보존), 고친 칸만 줄글 → HTML */
export function editableTextToSavedHtml(
  text: string,
  originalHtml: string | null | undefined,
): string | null {
  if (text === richHtmlToEditableText(originalHtml)) {
    return optionalRichTextHtmlOrNull(originalHtml ?? '')
  }
  return optionalRichTextHtmlOrNull(plainTextToRichHtml(text))
}

export function optionalRichTextHtmlOrNull(html: string): string | null {
  const trimmed = html.trim()
  if (!trimmed) return null
  const safe = sanitizeRichTextHtml(trimmed)
  if (typeof document === 'undefined') {
    const stripped = safe
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .trim()
    return stripped === '' ? null : safe
  }
  const div = document.createElement('div')
  div.innerHTML = safe
  const text = div.textContent?.replace(/\u00a0/g, ' ').trim() ?? ''
  return text === '' ? null : safe
}

/**
 * 선거 저장 시 국가 범위 — 역사 국가 상세 페이지면 페이지의 역사 국가만,
 * 현대 국가 상세면 현대 국가 ID + (선택) 역사 국가 ID.
 */
export function resolveElectionScopeForSubmit(
  pageScope: { countryId?: string; historicalCountryId?: string },
  selectedHistoricalCountryId: string,
): { countryId: string | null; historicalCountryId: string | null } {
  if (pageScope.historicalCountryId) {
    return {
      countryId: null,
      historicalCountryId: pageScope.historicalCountryId,
    }
  }
  return {
    countryId: pageScope.countryId ?? null,
    historicalCountryId: selectedHistoricalCountryId.trim() || null,
  }
}

/** UTC 기준 날짜 → 'YYYY-MM-DD' */
function formatUtcYmd(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** API 날짜 → 달력용 YYYY-MM-DD (로컬 날짜 기준) */
export function toLocalDateYmd(value: string | null | undefined): string {
  if (value == null || value === '') return ''
  const text = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    try {
      const parsed = new Date(text)
      if (Number.isNaN(parsed.getTime())) return text.slice(0, 10)
      return formatUtcYmd(parsed)
    } catch {
      return text.slice(0, 10)
    }
  }
  try {
    const parsed = new Date(text)
    if (Number.isNaN(parsed.getTime())) return ''
    return formatUtcYmd(parsed)
  } catch {
    return ''
  }
}

/** 투표율 표시·입력: 소수 첫째 자리까지 */
export function formatPercentOneDecimalForInput(
  value: string | number | null | undefined,
): string {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return ''
  return String(Math.round(numeric * 10) / 10)
}

/** 0~100, 소수 첫째 자리만 입력 허용 (문자 필터) */
export function sanitizePercentInput(raw: string): string {
  const digits = raw.replace(/[^\d.]/g, '')
  if (digits === '') return ''
  const dot = digits.indexOf('.')
  if (dot === -1) {
    return digits.length > 6 ? digits.slice(0, 6) : digits
  }
  const intPart = digits.slice(0, dot).replace(/\D/g, '')
  const after = digits.slice(dot + 1).replace(/\D/g, '')
  const frac = after.slice(0, 1)
  if (frac === '') return intPart === '' ? '0.' : `${intPart}.`
  return `${intPart}.${frac}`
}

/** 0 이상 정수: 숫자만 */
export function sanitizeNonNegativeIntInput(raw: string): string {
  return raw.replace(/\D/g, '')
}

/** 빈 값이면 null, 0 이상 정수면 해당 값, 그 외는 invalid */
export function parseOptionalNonNegativeInt(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric) || numeric < 0) return 'invalid'
  return numeric
}

/** 득표율·투표 참여율: 빈 값 null, 0~100·소수 첫째 자리까지, 그 외 invalid */
export function parseOptionalPercent0to100(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim().replace(/\.$/, '')
  if (trimmed === '') return null
  if (!/^\d+(\.\d)?$/.test(trimmed)) return 'invalid'
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) return 'invalid'
  return Math.round(numeric * 10) / 10
}
