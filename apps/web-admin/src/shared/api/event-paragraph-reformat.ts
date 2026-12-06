/**
 * 사건 서술 단락을 '요약+항목' 양식으로 바꾸기 — POST /ai/assist/event-paragraph-reformat.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getApiConnection } from './client'

export interface EventParagraphReformatInput {
  eventId: string
  title: string
  contentHtml: string
  preferredModel?: string
}

export interface EventParagraphReformatResponse {
  /** 비면 바꾸지 못한 것(errorDetail 참고) */
  contentHtml: string
  /** 원문 숫자 중 결과에 없는 것 */
  missingNumbers: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export async function reformatEventParagraph(
  input: EventParagraphReformatInput,
): Promise<EventParagraphReformatResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-paragraph-reformat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.headers as Record<string, string>),
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    try {
      const parsed = JSON.parse(raw) as { message?: unknown }
      if (typeof parsed.message === 'string') message = parsed.message
    } catch {
      // 본문이 JSON이 아니면 그대로 쓴다
    }
    throw new Error(message || `HTTP ${response.status}`)
  }
  return (await response.json()) as EventParagraphReformatResponse
}
