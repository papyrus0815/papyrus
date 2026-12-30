/** HTML이 섞인 글을 한 줄 평문으로 */
function toPlainText(html: string | null | undefined): string {
  if (!html) return ''
  const text = /<[a-z/!][^>]*>|&[a-z#0-9]+;/i.test(html)
    ? (new DOMParser().parseFromString(html.replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '$& '), 'text/html')
        .body.textContent ?? '')
    : html
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * 이름 아래 요약 — 약력(biography). 전기 절이 따로 없으면 약력이 곧 본문으로 나오고,
 * 절 안에 같은 글이 이미 있으면 두 번 읽히므로 그때는 두지 않는다.
 */
export function personLede(
  biography: string | null | undefined,
  sections: ReadonlyArray<{ content?: string | null }> | null | undefined,
): string {
  if (!sections || sections.length === 0) return ''
  const lede = toPlainText(biography)
  if (!lede) return ''
  const opening = lede.slice(0, 60)
  return sections.some((section) => toPlainText(section.content).includes(opening)) ? '' : lede
}
