/**
 * 이름 표기 규칙(동양식 성+이름 vs 서양식 이름+중간이름+성) 및
 * TipTap HTML 본문(인라인 엔티티 멘션 링크 포함)을 네이티브 단락 블록으로 변환·보존하는 유틸리티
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

export interface RichTextSegment {
  text: string
  entityType?: string
  entityId?: string
  bold?: boolean
}

export interface RichTextBlock {
  type: 'heading' | 'bullet' | 'quote' | 'paragraph'
  text: string
  segments?: RichTextSegment[]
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
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos|mdash|ndash|hellip);/gi, (matchStr) => {
      return ENTITY_MAP[matchStr.toLowerCase()] ?? matchStr
    })
    .replace(/&#(\d+);/g, (_, numText: string) => {
      const code = parseInt(numText, 10)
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function plainTextToParagraphHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  return trimmed
    .split(/\n{2,}|\r\n\r\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/**
 * 모바일 멀티라인 입력창에서 본문 텍스트를 건드리지 않았다면
 * 웹 TipTap이 만든 원본 HTML(인라인 엔티티 링크·제목·목록·인용구)을 100% 보존합니다.
 */
export function preserveRichHtmlIfUnchanged(
  originalHtml: string | null | undefined,
  editedPlainText: string,
): string | null {
  const trimmedEdit = editedPlainText.trim()
  if (!trimmedEdit) return null

  if (originalHtml && stripHtmlToPlain(originalHtml) === trimmedEdit) {
    return originalHtml
  }

  if (originalHtml && /<[a-z][\s\S]*>/i.test(originalHtml)) {
    return plainTextToParagraphHtml(trimmedEdit)
  }

  return trimmedEdit
}

const ENTITY_TOKEN_REGEX = /@@EL:([a-zA-Z]+):([^@]+)@@([\s\S]*?)@@\/EL@@/g

function extractEntityLinkTokens(rawHtml: string): string {
  return rawHtml.replace(
    /<(span|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (fullMatch, _tagName: string, attrString: string, innerHtml: string) => {
      const typeMatch = /data-entity-type=["']([^"']+)["']/i.exec(attrString)
      const idMatch = /data-entity-id=["']([^"']+)["']/i.exec(attrString)
      if (!typeMatch || !idMatch) return fullMatch
      const cleanInner = innerHtml.replace(/<[^>]+>/g, '').trim()
      if (!cleanInner) return ''
      return `@@EL:${typeMatch[1]}:${idMatch[1]}@@${cleanInner}@@/EL@@`
    },
  )
}

/** 본문에 남아 있는 마크다운 굵게(**글자**) 표시를 굵은 조각으로 바꾼다. 짝이 안 맞으면 그대로 둔다. */
function applyBoldMarks(segments: RichTextSegment[]): RichTextSegment[] {
  const markCount = segments.reduce(
    (total, segment) => total + segment.text.split('**').length - 1,
    0,
  )
  if (markCount === 0 || markCount % 2 !== 0) return segments
  let bold = false
  return segments.flatMap((segment) =>
    segment.text.split('**').flatMap((text, partIndex) => {
      if (partIndex > 0) bold = !bold
      return text ? [{ ...segment, text, bold: bold || undefined }] : []
    }),
  )
}

/** 목록 요약용 — 태그와 굵게 표시를 걷어 낸 한 덩어리 글 */
export function toPreviewText(html?: string | null): string {
  return stripHtmlToPlain(html)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
}

function parseInlineSegments(tokenizedLine: string): {
  plainText: string
  segments: RichTextSegment[]
} {
  const rawSegments: RichTextSegment[] = []
  let lastIndex = 0
  let matchResult: RegExpExecArray | null = null
  const matcher = new RegExp(ENTITY_TOKEN_REGEX.source, 'g')

  while ((matchResult = matcher.exec(tokenizedLine)) !== null) {
    if (matchResult.index > lastIndex) {
      const beforeText = tokenizedLine.slice(lastIndex, matchResult.index)
      if (beforeText) rawSegments.push({ text: beforeText })
    }
    const entityType = matchResult[1]
    const entityId = matchResult[2]
    const labelText = matchResult[3]
    if (labelText) {
      rawSegments.push({
        text: labelText,
        entityType,
        entityId,
      })
    }
    lastIndex = matchResult.index + matchResult[0].length
  }

  if (lastIndex < tokenizedLine.length) {
    const trailing = tokenizedLine.slice(lastIndex)
    if (trailing) rawSegments.push({ text: trailing })
  }

  const segments = applyBoldMarks(rawSegments)
  const plainText = segments.map((seg) => seg.text).join('').trim()
  return {
    plainText,
    segments: segments.length > 0 ? segments : [{ text: plainText }],
  }
}

export function parseRichTextBlocks(raw?: string | null): RichTextBlock[] {
  if (!raw || !raw.trim()) return []

  if (!/<[a-z][\s\S]*>/i.test(raw)) {
    return raw
      .split(/\n{2,}|\r\n{2,}/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const { plainText, segments } = parseInlineSegments(line)
        return { type: 'paragraph' as const, text: plainText, segments }
      })
  }

  const withEntityTokens = extractEntityLinkTokens(raw)
  const normalized = withEntityTokens
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, '\n@@H@@$1\n')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n@@Q@@$1\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n@@B@@$1\n')
    .replace(/<\/(p|div|section|article|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')

  const lines = decodeHtmlEntities(normalized)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

  return lines
    .map((line): RichTextBlock => {
      let blockType: RichTextBlock['type'] = 'paragraph'
      let bodyLine = line
      if (line.startsWith('@@H@@')) {
        blockType = 'heading'
        bodyLine = line.slice(5).trim()
      } else if (line.startsWith('@@Q@@')) {
        blockType = 'quote'
        bodyLine = line.slice(5).trim()
      } else if (line.startsWith('@@B@@')) {
        blockType = 'bullet'
        bodyLine = line.slice(5).trim()
      }
      const { plainText, segments } = parseInlineSegments(bodyLine)
      return {
        type: blockType,
        text: plainText,
        segments,
      }
    })
    .filter((block) => block.text.length > 0)
}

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
