/**
 * 사건 상세 인과 도미노 'AI로 찾기' — POST /ai/assist/event-causal-links.
 *
 * 이 사건의 원인 쪽(전신·배경·도화선)·결과 쪽(후속·대응) 사건을 제안만 받는다. 저장하지 않는다 —
 * 등록된 사건은 고른 것만 관련 사건 API(createEventRelation)로 잇고, 미등록 사건은 등록 창을 연다.
 */
import { apiErrorMessageFromBody } from '@/shared/lib/get-api-error-message'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'

export type EventCausalLinksSide = 'BEFORE' | 'AFTER' | 'BOTH'
export type EventCausalRelationType = 'LED_TO' | 'INFLUENCED' | 'RESPONSE_TO'

export interface EventCausalMatch {
  id: string
  title: string
  dateLabel: string | null
}

export interface EventCausalSuggestion {
  key: string
  side: 'BEFORE' | 'AFTER'
  relationType: EventCausalRelationType
  /** 지금 사건 기준 — 원인 쪽 incoming, 결과 쪽 outgoing */
  direction: 'incoming' | 'outgoing'
  title: string
  /** 부호 연도(기원전 음수) */
  year: number | null
  reason: string
  match: EventCausalMatch | null
  possibleMatches: EventCausalMatch[]
  dateConflict: boolean
}

export interface EventCausalLinksResponse {
  eventId: string
  side: EventCausalLinksSide
  suggestions: EventCausalSuggestion[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export async function suggestEventCausalLinks(input: {
  eventId: string
  side: EventCausalLinksSide
  preferredModel?: string
}): Promise<EventCausalLinksResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-causal-links`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(connection.headers as Record<string, string>),
    },
    body: JSON.stringify({
      ...input,
      preferredModel: input.preferredModel || getSavedPreferredAiModel(),
    }),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(apiErrorMessageFromBody(text) ?? `AI 요청에 실패했습니다 (HTTP ${response.status})`)
  }
  const payload = JSON.parse(text) as unknown
  if (payload && typeof payload === 'object' && 'data' in payload && !('suggestions' in payload)) {
    return (payload as { data: EventCausalLinksResponse }).data
  }
  return payload as EventCausalLinksResponse
}

/** '1914' · '기원전 218' */
export function formatCausalYear(year: number | null): string | null {
  if (year == null) return null
  return year < 0 ? `기원전 ${Math.abs(year)}` : String(year)
}

/**
 * 미등록 제안 → 새 사건 등록 창 프리필. 관계 방향은 **새 사건 기준**으로 뒤집는다 —
 * 지금 사건의 원인(incoming)이면 새 사건에서는 지금 사건이 결과(outgoing)다.
 */
export function toCreatePreset(suggestion: Pick<EventCausalSuggestion, 'title' | 'year' | 'relationType' | 'direction' | 'reason'>): {
  title: string
  startDate: string | null
  relationType: EventCausalRelationType
  direction: 'incoming' | 'outgoing'
  description: string
} {
  const year = suggestion.year
  // 등록 폼 날짜 칸은 'YYYY-MM-DD'(기원전 '-YYYY-…') — 연도만 알면 1월 1일, 정밀도는 화면이 연 단위로 둔다
  const startDate =
    year == null ? null : `${year < 0 ? '-' : ''}${String(Math.abs(year)).padStart(4, '0')}-01-01`
  return {
    title: suggestion.title,
    startDate,
    relationType: suggestion.relationType,
    direction: suggestion.direction === 'incoming' ? 'outgoing' : 'incoming',
    description: suggestion.reason,
  }
}
