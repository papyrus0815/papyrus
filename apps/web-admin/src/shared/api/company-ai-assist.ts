/**
 * 기업 등록·수정 AI — 등록 폼 채우기(POST /ai/assist/company-form).
 * 서버는 초안만 돌려주며, 소속 국가·창립자·본사 도시는 DB 정본에 매칭된 것만 연결한다.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'
import type { CompanyStatus } from './company'

export type CompanyAssistElsewhere =
  | 'POLITICAL_PARTY'
  | 'GOVERNMENT_AGENCY'
  | 'MILITARY_UNIT'
  | 'INTERNATIONAL_ORG'
  | 'NGO'

export interface CompanyFormAssistResponse {
  belongsElsewhere: CompanyAssistElsewhere | null
  name: string
  shortName: string | null
  localName: string | null
  status: CompanyStatus
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' (1000~9999년만) */
  foundedAt: string | null
  foundedYearRaw: number | null
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' (1000~9999년만) */
  dissolvedAt: string | null
  dissolvedYearRaw: number | null
  websiteUrl: string | null
  affiliation: {
    countryId: string | null
    historicalCountryId: string | null
    name: string
  } | null
  founder: { id: string; name: string } | null
  unmatchedFounderName: string | null
  headquartersCity: { id: string; name: string } | null
  unmatchedCityName: string | null
  description: string | null
  duplicateOf: { id: string; name: string } | null
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}

export async function assistCompanyForm(input: {
  promptOrText: string
  currentName?: string
  editingCompanyId?: string
  contextCountryId?: string
  contextHistoricalCountryId?: string
  preferredModel?: string
}): Promise<CompanyFormAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/company-form`, {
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
    const raw = await response.text()
    let message = raw
    try {
      const parsed = JSON.parse(raw) as { message?: unknown }
      if (typeof parsed.message === 'string') message = parsed.message
    } catch {
      // 본문이 JSON이 아니면 원문 그대로 쓴다
    }
    throw new Error(message || `HTTP ${response.status}`)
  }
  return (await response.json()) as CompanyFormAssistResponse
}
