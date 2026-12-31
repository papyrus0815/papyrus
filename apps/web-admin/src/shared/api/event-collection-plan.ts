import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'

export type EventCollectionPlanMode = 'phases' | 'children' | 'both'

export interface SuggestedEventPhase {
  title: string
  startEra: 'BC' | 'AD'
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: 'BC' | 'AD'
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  description: string | null
}

export interface SuggestedChildEvent {
  title: string
  eventType: string | null
  startEra: 'BC' | 'AD'
  startYear: number | null
  startMonth: number | null
  startDay: number | null
  endEra: 'BC' | 'AD'
  endYear: number | null
  endMonth: number | null
  endDay: number | null
  summary: string | null
  location?: string | null
  locationLatitude?: number | null
  locationLongitude?: number | null
  winnerSideId?: string | null
  winnerSideName?: string | null
  battleOutcomeKind?: 'SIDE_VICTORY' | 'DRAW' | null
  matchedPhaseId: string | null
  suggestedPhaseIndex: number | null
}

export interface EventCollectionPlanResponse {
  suggestedPhases: SuggestedEventPhase[]
  suggestedChildEvents: SuggestedChildEvent[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

function readErrorMessage(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text) as { message?: string | string[] }
    if (typeof parsed.message === 'string' && parsed.message) {
      return parsed.message
    }
    if (Array.isArray(parsed.message) && parsed.message.length) {
      return parsed.message.join(', ')
    }
  } catch {
    // ignore JSON parse error
  }
  return text || `HTTP ${status}`
}

export async function assistEventCollectionPlan(input: {
  eventId: string
  mode?: EventCollectionPlanMode
  preferredModel?: string
}): Promise<EventCollectionPlanResponse> {
  const connection = getApiConnection()
  const response = await fetch(
    `${connection.host}/ai/assist/event-collection-plan`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(connection.headers as Record<string, string>),
      },
      body: JSON.stringify({
        ...input,
        preferredModel: input.preferredModel || getSavedPreferredAiModel(),
      }),
    },
  )
  if (!response.ok) {
    throw new Error(readErrorMessage(await response.text(), response.status))
  }
  return (await response.json()) as EventCollectionPlanResponse
}
