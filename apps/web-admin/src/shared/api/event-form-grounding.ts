/**
 * 사건 등록 AI 초안의 아카이브 근거 — POST /ai/assist/event-form-grounding.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getApiConnection } from './client'

export interface EventFormGroundingRef {
  refKey: string
  title: string
  locator: string | null
  docKind: string
  snippet: string
  yearLabel: string | null
  sourceTier: string | null
}

export interface EventFormGroundingCheck {
  kind: 'date' | 'person' | 'country'
  label: string
  /** 비면 '근거 없음(확인 필요)' */
  refKeys: string[]
}

export interface EventFormGroundingResponse {
  refs: EventFormGroundingRef[]
  checks: EventFormGroundingCheck[]
  latencyMs: number
}

export interface EventFormGroundingInput {
  title: string
  startDate?: string | null
  personNames?: string[]
  countryNames?: string[]
  domain?: string | null
}

export async function findEventFormGrounding(
  input: EventFormGroundingInput,
): Promise<EventFormGroundingResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-form-grounding`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.headers as Record<string, string>),
    },
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    throw new Error((await response.text()) || `HTTP ${response.status}`)
  }
  return (await response.json()) as EventFormGroundingResponse
}
