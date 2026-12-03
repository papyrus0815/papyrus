/**
 * 외래어 표기 흔들림(아르파드/아르파트, 로마노프/로마노브)을 같은 이름으로 보기 위한 비교.
 * 서버 `apps/api/src/libs/ai/application/korean-name-similarity.ts`와 같은 규칙.
 *
 * 한글 음절을 초성·중성·종성으로 풀어 자모 단위 편집 거리를 잰다 — '드'↔'트'는 초성 하나 차이(거리 1).
 * 본관+성씨(청주 한씨/청주 안씨)처럼 짧은 이름은 한 자모 차이가 곧 다른 가문이라 4음절 이상일 때만 인정한다.
 */

const HANGUL_BASE = 0xac00
const HANGUL_LAST = 0xd7a3

export function toJamoTokens(text: string): string[] {
  const tokens: string[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code < HANGUL_BASE || code > HANGUL_LAST) {
      tokens.push(char.toLowerCase())
      continue
    }
    const index = code - HANGUL_BASE
    tokens.push(
      `c${Math.floor(index / 588)}`,
      `v${Math.floor((index % 588) / 28)}`,
    )
    const final = index % 28
    if (final > 0) tokens.push(`f${final}`)
  }
  return tokens
}

function editDistance(left: string[], right: string[]): number {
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

export function isNearSpelling(
  left: string,
  right: string,
  minLength = 4,
): boolean {
  if (!left || !right) return false
  if (left === right) return true
  if ([...left].length < minLength || [...right].length < minLength) {
    return false
  }
  return editDistance(toJamoTokens(left), toJamoTokens(right)) <= 1
}

/** 가문 이름 핵심 — 공백·괄호 정리, '왕조·가문·왕실…' 꼬리 제거(서버 매칭과 같은 규칙) */
export function dynastyNameCore(name: string): string {
  return name
    .replace(/\s+/g, '')
    .replace(/[()（）·-]/g, '')
    .toLowerCase()
    .replace(/(왕실|왕조|왕가|가문|가|황실|씨족|씨)$/g, '')
}

/**
 * 이미 있는 같은 가문 — 핵심 이름이 같으면 그것, 아니면 표기만 조금 다른 가문이 하나뿐일 때 그것.
 * 빠른 생성 전에 중복을 막는 데 쓴다.
 */
export function findSimilarDynasty<T extends { id: string; name: string }>(
  name: string,
  dynasties: ReadonlyArray<T>,
): T | null {
  const core = dynastyNameCore(name)
  if (core.length < 2) return null
  const exact = dynasties.find(
    (dynasty) => dynastyNameCore(dynasty.name) === core,
  )
  if (exact) return exact
  const near = dynasties.filter((dynasty) =>
    isNearSpelling(dynastyNameCore(dynasty.name), core),
  )
  return near.length === 1 ? near[0] : null
}
