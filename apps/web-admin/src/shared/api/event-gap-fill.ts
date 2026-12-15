/**
 * 사건 상세 'AI로 빈 칸 채우기' — POST /ai/assist/event-gap-fill.
 *
 * 등록 AI를 사건의 지금 기록으로 돌려, 비어 있거나 아직 안 이어진 것(부제·장소·키워드·참여국·인물·
 * 조직·상위/연관 사건)만 받는다. ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import type {
  EventFormAssistMilitaryUnit,
  EventFormAssistOrganization,
  EventFormAssistParticipant,
  EventFormAssistPerson,
  EventFormAssistRelatedEvent,
  EventFormAssistSides,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedPerson,
} from './ai-copilot'
import { getApiConnection } from './client'

export interface EventGapFillResponse {
  eventId: string
  subtitle: string | null
  suggestedEventType?: string | null
  sides?: EventFormAssistSides | null
  location: {
    location: string
    locationNote: string | null
    latitude: number | null
    longitude: number | null
  } | null
  keywords: string[]
  participants: EventFormAssistParticipant[]
  /** DB에서 못 맞춘 참여국(비슷한 기존 나라 후보와 함께) — 옛 서버 빌드면 오지 않는다 */
  unmatchedParticipants?: EventFormAssistParticipant[]
  persons: EventFormAssistPerson[]
  unmatchedPersons: EventFormAssistUnmatchedPerson[]
  organizations: EventFormAssistOrganization[]
  militaryUnits?: EventFormAssistMilitaryUnit[]
  unmatchedMilitaryUnits?: EventFormAssistUnmatchedMilitaryUnit[]
  parentEvent: { id: string; title: string } | null
  relatedEvents: EventFormAssistRelatedEvent[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

/** 서버 오류 본문(JSON message 또는 글)을 사람이 읽을 문장으로 */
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

export async function fillEventGaps(input: {
  eventId: string
  extraText?: string
  preferredModel?: string
}): Promise<EventGapFillResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-gap-fill`, {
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
  return (await response.json()) as EventGapFillResponse
}
