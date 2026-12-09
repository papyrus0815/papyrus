/**
 * 역사국가 상세 '계승' AI 찾기 — POST /ai/assist/historical-country-transitions.
 * 서버는 전신·후신 후보와 DB 역사국가 매칭·상태만 준다. 잇는 것은 기존 createHistoricalCountryTransition으로 한다.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getApiConnection } from './client'
import type { TransitionEventType, TransitionScope } from './historical-countries'

export type HistoricalTransitionDirection = 'predecessor' | 'successor'

export type HistoricalTransitionCandidateStatus =
  | 'LINKED'
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'REVERSED'
  | 'MEMBERSHIP'
  | 'UNREGISTERED'

export interface HistoricalTransitionMatch {
  historicalCountryId: string
  name: string
  periodLabel: string | null
}

export interface HistoricalTransitionCandidate {
  direction: HistoricalTransitionDirection
  name: string
  originalName: string | null
  periodLabel: string | null
  eventType: TransitionEventType
  transitionScope: TransitionScope | null
  evidence: string | null
  status: HistoricalTransitionCandidateStatus
  matches: HistoricalTransitionMatch[]
  /** 상위국·하위국 사이의 병합 — 계승으로 이을 수 있지만 전환 유형은 정복·합병·조약만 */
  suzerainAnnexation: boolean
  /** LINKED일 때 이미 걸린 계승 */
  existingTransition: {
    id: string
    eventType: TransitionEventType
    transitionScope: TransitionScope | null
  } | null
}

export interface HistoricalTransitionAssistResponse {
  candidates: HistoricalTransitionCandidate[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export async function findHistoricalTransitionsWithAi(input: {
  historicalCountryId: string
  preferredModel?: string
}): Promise<HistoricalTransitionAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/historical-country-transitions`, {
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
  return (await response.json()) as HistoricalTransitionAssistResponse
}
