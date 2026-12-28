/**
 * 사건 상세 참여 탭 'AI로 진영 정리' — POST /ai/assist/event-sides.
 *
 * 이미 이어진 참여국·인물·조직·정당을 바탕으로 진영 구성(이름·결과·소개)과
 * 아직 진영이 없는 참여자의 배정만 받는다. 이미 정한 것은 서버가 걸러 돌려주지 않는다.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'
import type { StructuredPoint } from './evidence'
import type { SideOutcome } from './event-sides'

export type EventSidesAssistActorKind =
  | 'COUNTRY'
  | 'PERSON'
  | 'ORGANIZATION'
  | 'POLITICAL_PARTY'

export interface EventSidesAssistSide {
  /** 배정이 가리키는 키('S1' = 기존 진영, 'N1' = 새 진영) */
  sideKey: string
  existingSideId: string | null
  currentName: string | null
  /** 새 진영 이름, 또는 기본 이름('진영 N')인 기존 진영의 새 이름 */
  name: string | null
  outcome: SideOutcome | null
  outcomeNote: string | null
  description: string | null
}

export interface EventSidesAssistAssignment {
  kind: EventSidesAssistActorKind
  /** 국가 = 'm:id'·'h:id' 줄 키, 인물 = personId, 조직·정당 = 사건-관계 id */
  targetId: string
  name: string
  sideKey: string
  /** 이미 해당 진영에 배정된 국가에 가담·이탈 시점만 새로 제안하는 경우 true */
  sideAlreadyAssigned?: boolean
  join?: StructuredPoint | null
  joinReason?: string | null
  withdraw?: StructuredPoint | null
  withdrawReason?: string | null
}

export interface EventSidesAssistResponse {
  eventId: string
  sides: EventSidesAssistSide[]
  assignments: EventSidesAssistAssignment[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

function readErrorMessage(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text) as { message?: unknown }
    if (typeof parsed.message === 'string' && parsed.message) return parsed.message
    if (Array.isArray(parsed.message) && parsed.message.length) {
      return parsed.message.join(', ')
    }
  } catch {
    // JSON이 아니면 본문 그대로
  }
  return text || `HTTP ${status}`
}

export async function assistEventSides(input: {
  eventId: string
  preferredModel?: string
}): Promise<EventSidesAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-sides`, {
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
  if (!response.ok) {
    throw new Error(readErrorMessage(await response.text(), response.status))
  }
  return (await response.json()) as EventSidesAssistResponse
}
