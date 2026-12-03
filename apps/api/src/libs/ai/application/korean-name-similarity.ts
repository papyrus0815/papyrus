/**
 * 외래어 표기 흔들림(아르파드/아르파트, 로마노프/로마노브)을 같은 이름으로 보기 위한 비교.
 *
 * 한글 음절을 초성·중성·종성으로 풀어 자모 단위 편집 거리를 잰다 — '드'↔'트'는 초성 하나 차이(거리 1).
 * 본관+성씨(청주 한씨/청주 안씨)처럼 짧은 이름은 한 자모 차이가 곧 다른 가문이므로
 * 비교 대상 이름이 충분히 길 때만(기본 4음절 이상) 근사 일치로 인정한다.
 */

const HANGUL_BASE = 0xac00
const HANGUL_LAST = 0xd7a3

/** 음절 → 자모 토큰. 한글이 아니면 글자 그대로 한 토큰 */
export function toJamoTokens(text: string): string[] {
  const tokens: string[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < HANGUL_BASE || code > HANGUL_LAST) {
      tokens.push(char.toLowerCase())
      continue
    }
    const index = code - HANGUL_BASE
    tokens.push(`c${Math.floor(index / 588)}`, `v${Math.floor((index % 588) / 28)}`)
    const final = index % 28
    if (final > 0) tokens.push(`f${final}`)
  }
  return tokens
}

export function editDistance(left: string[], right: string[]): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row]
    for (let col = 1; col <= right.length; col += 1) {
      current[col] = Math.min(
        previous[col] + 1,
        current[col - 1] + 1,
        previous[col - 1] + (left[row - 1] === right[col - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[right.length]
}

/**
 * 표기만 조금 다른 같은 이름인가 — 둘 다 minLength 글자 이상이고 자모 거리 1 이하.
 * 공백·괄호 같은 정규화는 호출하는 쪽이 끝낸 값을 넘긴다.
 */
export function isNearSpelling(
  left: string,
  right: string,
  minLength = 4,
): boolean {
  if (!left || !right || left === right) return left === right && !!left
  if ([...left].length < minLength || [...right].length < minLength) return false
  return editDistance(toJamoTokens(left), toJamoTokens(right)) <= 1
}
