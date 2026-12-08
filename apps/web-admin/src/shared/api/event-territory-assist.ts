import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'
import type { TerritoryTransferMethod } from './territory-transfers'

export interface EventTerritoryAssistParty {
  countryId: string | null
  historicalCountryId: string | null
  name: string | null
  matched: boolean
}

export interface EventTerritoryAssistSuggestion {
  suggestionKey: string
  from: EventTerritoryAssistParty
  to: EventTerritoryAssistParty
  regionName: string
  method: TerritoryTransferMethod
  areaKm2: number | null
  population: number | null
  treatyId: string | null
  note: string | null
}

export interface EventTerritoryAssistResponse {
  eventId: string
  suggestions: EventTerritoryAssistSuggestion[]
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
    if (Array.isArray(parsed.message) && parsed.message.length > 0) {
      return parsed.message.join(', ')
    }
  } catch {
    // plain text body
  }
  return text || `HTTP ${status}`
}

export async function assistEventTerritoryTransfers(input: {
  eventId: string
  extraText?: string
  preferredModel?: string
}): Promise<EventTerritoryAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/event-territory`, {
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
  return (await response.json()) as EventTerritoryAssistResponse
}
