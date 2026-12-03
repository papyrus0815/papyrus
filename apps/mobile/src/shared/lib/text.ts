/**
 * 이름 표기 규칙(동양식 성+이름 vs 서양식 이름+중간이름+성) 및
 * TipTap HTML 본문을 네이티브 단락 블록으로 안전하게 변환하는 유틸리티
 */

export function formatPersonDisplayName(person: {
  name?: string | null
  surname?: string | null
  middleName?: string | null
  nameDisplayOrder?: string | null
  country?: { defaultNameDisplayOrder?: string | null } | null
}): string {
  const name = (person.name ?? '').trim()
  const surname = (person.surname ?? '').trim()
  const middle = (person.middleName ?? '').trim()

  if (!surname && !middle) return name || '이름 없음'

  const order =
    person.nameDisplayOrder ?? person.country?.defaultNameDisplayOrder ?? 'korean'

  if (order === 'western') {
    return [name, middle, surname].filter(Boolean).join(' ')
  }

  // 동양식: 한 글자/두 글자 한글·한자 성이면 붙여 쓰고, 긴 성이나 공백 포함이면 띄어 씀
  const isCompactEastern =
    !middle &&
    surname.length <= 2 &&
    !/[a-zA-Z\s]/.test(surname) &&
    !/[a-zA-Z]/.test(name)

  if (isCompactEastern) {
    return `${surname}${name}`
  }
  return [surname, middle, name].filter(Boolean).join(' ')
}

export interface RichTextBlock {
  type: 'heading' | 'bullet' | 'quote' | 'paragraph'
  text: string
}

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos|mdash|ndash|hellip);/gi, (m) => {
      return ENTITY_MAP[m.toLowerCase()] ?? m
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num, 10)
      return Number.isFinite(code) ? String.fromCharCode(code) : ''
    })
}

export function stripHtmlToPlain(html?: string | null): string {
  if (!html) return ''
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function parseRichTextBlocks(raw?: string | null): RichTextBlock[] {
  if (!raw || !raw.trim()) return []

  // HTML 태그가 없는 일반 텍스트인 경우
  if (!/<[a-z][\s\S]*>/i.test(raw)) {
    return raw
      .split(/\n{2,}|\r\n{2,}/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text) => ({ type: 'paragraph' as const, text }))
  }

  const normalized = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, '\n@@H@@$1\n')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n@@Q@@$1\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n@@B@@$1\n')
    .replace(/<\/(p|div|section|article|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')

  const lines = decodeHtmlEntities(normalized)
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)

  return lines.map((line): RichTextBlock => {
    if (line.startsWith('@@H@@')) {
      return { type: 'heading', text: line.slice(5).trim() }
    }
    if (line.startsWith('@@Q@@')) {
      return { type: 'quote', text: line.slice(5).trim() }
    }
    if (line.startsWith('@@B@@')) {
      return { type: 'bullet', text: line.slice(5).trim() }
    }
    return { type: 'paragraph', text: line }
  }).filter((b) => b.text.length > 0)
}

/**
 * 인물 이니셜 추출
 */
export function getInitials(displayName: string): string {
  const clean = displayName.trim()
  if (!clean) return '?'
  if (/^[가-힣]/.test(clean)) {
    return clean.length >= 2 ? clean.slice(-2) : clean.slice(0, 1)
  }
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}
