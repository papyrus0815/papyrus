/**
 * 정당 등록·수정 AI 도우미 — POST /ai/assist/political-party-form.
 * 정당·정치운동·붕당·교섭단체의 명칭·약칭·원어명·창당/해산 시점(BC/AD)·노선·이념·상징색·소속 국가를 추출한다.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'
import type {
  PoliticalPartyKind,
  PoliticalPosition,
} from './political-party'

export type PoliticalPartyAssistElsewhere =
  | 'COMPANY'
  | 'GOVERNMENT_AGENCY'
  | 'MILITARY_UNIT'
  | 'INTERNATIONAL_ORG'
  | 'NGO'

export interface PoliticalPartyAssistDate {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
}

export interface PoliticalPartyAssistIdeology {
  id: string
  name: string
  category: 'IDEOLOGY' | 'POLICY' | 'INTEREST' | 'OTHER'
}

export interface PoliticalPartyFormAssistResponse {
  belongsElsewhere: PoliticalPartyAssistElsewhere | null
  name: string
  shortName: string | null
  localName: string | null
  kind: PoliticalPartyKind
  position: PoliticalPosition | null
  founded: PoliticalPartyAssistDate
  dissolved: PoliticalPartyAssistDate
  isOngoing: boolean
  brandColor: string | null
  colorPalette: string[]
  affiliation: {
    countryId: string | null
    historicalCountryId: string | null
    name: string
  } | null
  ideologies: PoliticalPartyAssistIdeology[]
  unmatchedIdeologyNames: string[]
  description: string | null
  duplicateOf: { id: string; name: string } | null
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}

export async function assistPoliticalPartyForm(input: {
  promptOrText: string
  currentName?: string
  editingPartyId?: string
  contextCountryId?: string
  contextHistoricalCountryId?: string
  preferredModel?: string
}): Promise<PoliticalPartyFormAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(
    `${connection.host}/ai/assist/political-party-form`,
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
    const raw = await response.text()
    let message = raw
    try {
      const parsed = JSON.parse(raw) as { message?: unknown }
      if (typeof parsed.message === 'string') message = parsed.message
    } catch {
      // 본문이 JSON이 아니면 그대로 사용
    }
    throw new Error(message || `HTTP ${response.status}`)
  }
  return (await response.json()) as PoliticalPartyFormAssistResponse
}
