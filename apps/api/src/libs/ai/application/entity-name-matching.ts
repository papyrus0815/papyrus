/**
 * 사건 등록 도우미 — AI가 든 참여국·조직 이름 중 DB와 바로 맞지 않은 것을
 * '이미 등록된 ○○일 수 있음' 후보와 이어 주기 위한 느슨한 이름 비교.
 *
 * 자동 연결은 여전히 기존의 정확·포함 비교만 한다. 여기서 비슷하다고 본 것은 사용자에게 묻는 후보일 뿐이다
 * ('바이에른 공국' ↔ '바이에른 왕국'처럼 꼬리 말만 다른 다른 나라도 걸리기 때문).
 */
import { editDistance, toJamoTokens } from './korean-name-similarity'

/** 나라·조직 이름 끝에 붙는 형태 말 — 떼고 나면 핵심 이름이 남는다 */
const ENTITY_SUFFIXES = [
  '선제후국',
  '대공국',
  '공화국',
  '술탄국',
  '공국',
  '왕국',
  '제국',
  '후국',
  '칸국',
  '왕조',
  '연방',
  '동맹',
  '연합',
  '회사',
]

export function normalizeEntityName(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/[()（）·\-.,「」『』]/g, '')
    .toLowerCase()
}

/** '니트라공국' → '니트라' (꼬리 말이 없으면 그대로) */
export function entityNameCore(normalized: string): string {
  for (const suffix of ENTITY_SUFFIXES) {
    if (normalized.endsWith(suffix) && normalized.length - suffix.length >= 2) {
      return normalized.slice(0, -suffix.length)
    }
  }
  return normalized
}

function hangulLength(text: string): number {
  return [...text].filter((char) => /[가-힣]/.test(char)).length
}

/**
 * 두 이름이 '같은 것일 수도 있을 만큼' 비슷하면 거리(작을수록 비슷), 아니면 null.
 * - 같으면 0
 * - 꼬리 말만 다르면(니트라 공국 ↔ 니트라 후국) 1
 * - 4음절 이상이면 자모 1개, 5음절 이상이면 자모 2개 차이까지(대모라비아 ↔ 대모라비야)
 */
export function looseEntityNameDistance(
  leftRaw: string,
  rightRaw: string,
): number | null {
  const left = normalizeEntityName(leftRaw)
  const right = normalizeEntityName(rightRaw)
  if (left.length < 2 || right.length < 2) return null
  if (left === right) return 0

  const leftCore = entityNameCore(left)
  const rightCore = entityNameCore(right)
  if (leftCore === rightCore && hangulLength(leftCore) >= 2) return 1

  const shorter = Math.min(hangulLength(left), hangulLength(right))
  if (shorter < 4) return null
  const limit = shorter >= 5 ? 2 : 1
  const distance = editDistance(toJamoTokens(left), toJamoTokens(right))
  if (distance <= limit) return distance

  // 꼬리 말을 떼고 핵심 이름끼리도 본다(니트라공국 ↔ 니트랴후국)
  if (hangulLength(leftCore) >= 4 && hangulLength(rightCore) >= 4) {
    const coreDistance = editDistance(
      toJamoTokens(leftCore),
      toJamoTokens(rightCore),
    )
    if (coreDistance <= limit) return coreDistance + 1
  }
  return null
}

/** 'AD 830–906', '기원전 27–476' 같은 존속 기간. 모르면 null */
export function formatPolityPeriod(
  start: { era: string | null; year: number | null },
  end: { era: string | null; year: number | null },
): string | null {
  if (start.year == null && end.year == null) return null
  const format = (era: string | null, year: number | null) =>
    year == null ? '?' : era === 'BC' ? `기원전 ${year}` : String(year)
  return `${format(start.era, start.year)}–${format(end.era, end.year)}`
}
