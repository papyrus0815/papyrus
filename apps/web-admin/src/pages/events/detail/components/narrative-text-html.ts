/* 서버 apps/api/src/libs/ai/application/narrative-text-html.ts와 같은 규칙 — AI 초안을 고쳐 반영할 때 목록이 산문으로 눌리지 않게 */
/**
 * 사건 서술 AI의 글 ↔ 본문 HTML.
 *
 * AI는 JSON 안에 평문으로 쓴다. 예전 변환은 모든 기호를 글자 그대로 옮겨, AI가 `* 항목: 내용` 목록을
 * 써도 화면에 `*`가 찍혔다. 여기서는 줄 맨 앞 `*`·`-`·`•` 줄을 순서 없는 목록으로, 목록 줄의
 * `항목: 내용` 앞부분과 `**굵게**`를 굵은 글씨로 바꾼다. 나머지는 예전처럼 빈 줄로 문단을 나눈다.
 */

const LIST_LINE = /^\s*[*\-•]\s+(.*)$/
/** 목록 줄의 '항목: 내용' — 콜론 뒤에 공백이 있어야 한다('03:00' 같은 시각은 건드리지 않는다) */
const LABELED_ITEM = /^(?:\*\*)?([^:：*]{1,40}?)(?:\*\*)?\s*[:：]\s+(\S.*)$/

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** 이미 이스케이프된 글의 `**굵게**` → <strong> */
function inlineBold(escaped: string): string {
  return escaped.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
}

function listItemHtml(itemText: string): string {
  const labeled = LABELED_ITEM.exec(itemText.trim())
  if (labeled && !/^\d+$/.test(labeled[1].trim())) {
    return `<li><strong>${escapeHtml(labeled[1].trim())}</strong>: ${inlineBold(escapeHtml(labeled[2].trim()))}</li>`
  }
  return `<li>${inlineBold(escapeHtml(itemText.trim()))}</li>`
}

export function narrativeTextToHtml(rawText: string): string {
  const blocks = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)

  const html: string[] = []
  for (const block of blocks) {
    let paragraphLines: string[] = []
    let listItems: string[] = []
    const flushParagraph = () => {
      if (paragraphLines.length === 0) return
      html.push(`<p>${paragraphLines.map((line) => inlineBold(escapeHtml(line))).join('<br/>')}</p>`)
      paragraphLines = []
    }
    const flushList = () => {
      if (listItems.length === 0) return
      html.push(`<ul>${listItems.map(listItemHtml).join('')}</ul>`)
      listItems = []
    }
    for (const line of block.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const listMatch = LIST_LINE.exec(trimmed)
      // '**굵게**'로 시작하는 문장은 목록이 아니다 — '* '처럼 별표 뒤에 공백이 있어야 목록
      if (listMatch && !trimmed.startsWith('**')) {
        flushParagraph()
        listItems.push(listMatch[1])
      } else {
        flushList()
        paragraphLines.push(trimmed)
      }
    }
    flushParagraph()
    flushList()
  }
  return html.join('')
}

/** 본문 HTML → AI에게 보여 줄 글. 목록은 `* 항목: 내용` 줄로 남겨 AI가 양식을 이어 쓰게 한다 */
export function htmlToNarrativeText(html: string | null | undefined): string {
  return (html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n* ')
    .replace(/<\/li>/gi, '')
    .replace(/<\/(ul|ol)>/gi, '\n\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h\d>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
