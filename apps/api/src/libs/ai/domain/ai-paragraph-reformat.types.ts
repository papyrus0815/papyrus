/**
 * 사건 서술 단락을 '요약+항목' 양식으로 바꾸기 — POST /ai/assist/event-paragraph-reformat.
 * 사실은 더하거나 빼지 않고 양식만 바꾼다. 원문의 숫자(연도·수치)가 결과에 빠지면 알려 준다.
 */
export interface EventParagraphReformatRequestDto {
  eventId: string
  title: string
  contentHtml: string
  preferredModel?: string
}

export interface EventParagraphReformatResponseDto {
  /** 바꾼 본문 HTML — 비면 바꾸지 못한 것(errorDetail 참고) */
  contentHtml: string
  /** 원문에 있던 숫자 중 결과에 없는 것 — 비면 숫자는 모두 남았다 */
  missingNumbers: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
