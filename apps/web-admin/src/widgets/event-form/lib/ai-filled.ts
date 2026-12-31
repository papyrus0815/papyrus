/** AI가 채운 칸 — 도우미의 '채운 칸' 목록과 양식의 ✦ 표시가 함께 쓴다. */
export type AiFilledKey =
  | 'title'
  | 'subtitle'
  | 'originalTitle'
  | 'description'
  | 'startDate'
  | 'endDate'
  | 'location'
  | 'keywords'
  | 'category'
  | 'countries'
  | 'sides'
  | 'persons'
  | 'organizations'
  | 'units'
  | 'treaty'
  | 'election'
  | 'parent'
  | 'related'

export type AiFilledValues = Partial<Record<AiFilledKey, string>>

const FILLED_FIELDS: ReadonlyArray<{ key: AiFilledKey; label: string; step: 2 | 3 | 4 | 5 }> = [
  { key: 'title', label: '사건명', step: 2 },
  { key: 'subtitle', label: '부제', step: 2 },
  { key: 'originalTitle', label: '원어 이름', step: 2 },
  { key: 'startDate', label: '시작', step: 2 },
  { key: 'endDate', label: '종료', step: 2 },
  { key: 'category', label: '분야', step: 2 },
  { key: 'description', label: '개요', step: 2 },
  { key: 'countries', label: '참여 국가', step: 3 },
  { key: 'sides', label: '진영', step: 4 },
  { key: 'persons', label: '인물', step: 4 },
  { key: 'organizations', label: '기구·조직', step: 4 },
  { key: 'units', label: '부대', step: 4 },
  { key: 'treaty', label: '조약', step: 4 },
  { key: 'election', label: '선거', step: 4 },
  { key: 'parent', label: '상위 사건', step: 5 },
  { key: 'related', label: '연관 사건', step: 5 },
  { key: 'location', label: '위치', step: 5 },
  { key: 'keywords', label: '키워드', step: 5 },
]

/** 채운 칸을 단계 순서대로 */
export const listAiFilled = (filled: AiFilledValues) =>
  FILLED_FIELDS.filter((field) => filled[field.key] !== undefined)

/**
 * AI가 이 칸을 써도 되는지 — 비어 있거나, 덮어쓰기를 켰거나, 앞서 AI가 쓴 글을 사람이 고치지 않은 때.
 * 사람이 적은 글은 지키면서도, 설명을 고쳐 다시 채우면 AI가 쓴 칸은 새로 바뀐다.
 */
export const canAiFill = (
  current: string,
  previousAiValue: string | undefined,
  overwrite: boolean,
) => overwrite || !current.trim() || (previousAiValue !== undefined && current === previousAiValue)

/** 지금 값이 AI가 쓴 그대로인 칸만 — 사람이 고치면 표시가 사라진다 */
export const untouchedAiFields = (
  filled: AiFilledValues,
  current: AiFilledValues,
): ReadonlySet<AiFilledKey> =>
  new Set(
    (Object.keys(filled) as AiFilledKey[]).filter(
      (key) => current[key] !== undefined && current[key] === filled[key],
    ),
  )
