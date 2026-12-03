/**
 * 읽기 화면의 본문 HTML 정리 — 편집기가 남긴 **빈 단락·빈 글꼴 태그**를 다듬는다(저장값은 그대로).
 *
 * contentEditable 편집기는 줄을 띄우려 Enter를 두 번 치면 `<p><br></p>`를, 색을 지우면 `<font color="…"></font>`를
 * 남긴다. 예전엔 빈 단락을 **전부** 걷어냈는데(구분선 앞뒤로 150px 가까운 빈칸이 쌓이던 문제 — 실DB 115개 본문),
 * 그러자 글쓴이가 일부러 띄운 빈 줄까지 읽기 화면에서 사라져 '저장하면 개행이 안 보인다'가 됐다.
 *
 * 지금 규칙 (공용 sanitize의 '빈 줄 1줄 유지'와 같은 기준):
 * - 연달아 있는 빈 단락은 **한 줄**로 줄인다.
 * - 본문 맨 앞·맨 끝, 구분선·소제목·목록·표·인용 바로 옆의 빈 단락은 지운다(그 블록이 이미 간격을 준다).
 * - 남는 빈 단락은 `<p><br></p>`로 맞춰 실제 한 줄 높이를 갖게 한다(`<p></p>`는 높이가 0).
 * 표·목록 안의 빈 칸은 건드리지 않는다 — `<p>`만 본다.
 */
const EMPTY_FONT = /<font\b[^>]*>\s*<\/font>/gi
const EMPTY_PARAGRAPH = /<p\b[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>|<font\b[^>]*>\s*<\/font>)*<\/p>/gi

/** 빈 단락 자리표시 — 본문에 나올 수 없는 제어 문자로 감싼다. */
const MARK = '\u0001empty-p\u0001'
const MARK_RUN = new RegExp(`(?:${MARK}\\s*)+`, 'g')

/** 스스로 위아래 간격을 갖는 블록 — 이 옆의 빈 줄은 덧붙는 빈칸일 뿐이다. */
const BLOCK_NAMES = 'h[1-6]|ul|ol|table|blockquote|figure|pre'
const SEPARATOR = `<hr\\b[^>]*>|<div\\b[^>]*role="separator"[^>]*>\\s*</div>`
const MARK_BEFORE_BLOCK = new RegExp(`${MARK}\\s*(?=<(?:${BLOCK_NAMES})\\b|${SEPARATOR})`, 'gi')
const MARK_AFTER_BLOCK = new RegExp(`(</(?:${BLOCK_NAMES})>|${SEPARATOR})\\s*${MARK}`, 'gi')

export function tidyProseHtml(html: string): string {
  if (!html) return html
  let next = html
  /* 빈 글꼴이 빈 글꼴을 감싼 경우까지 — 더 줄지 않을 때까지 */
  for (let guard = 0; guard < 4; guard += 1) {
    const stripped = next.replace(EMPTY_FONT, '')
    if (stripped === next) break
    next = stripped
  }
  return next
    .replace(EMPTY_PARAGRAPH, MARK)
    .replace(MARK_RUN, MARK)
    .replace(new RegExp(`^\\s*${MARK}`), '')
    .replace(new RegExp(`${MARK}\\s*$`), '')
    .replace(MARK_BEFORE_BLOCK, '')
    .replace(MARK_AFTER_BLOCK, '$1')
    .split(MARK)
    .join('<p><br></p>')
}
