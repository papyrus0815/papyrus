/**
 * 기구·협의체·조직 등록 AI — 등록 폼 채우기(POST /ai/assist/organization-form).
 * 서버는 초안만 준다. 회원국·소재 국가·인물은 DB에 있는 것에만 이어 돌려준다.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'
import type { OrganizationCountryRole, OrganizationScope, OrganizationType } from './organizations'

export type OrganizationAssistElsewhere =
  | 'POLITICAL_PARTY'
  | 'GOVERNMENT_AGENCY'
  | 'COMPANY'
  | 'MILITARY_UNIT'

export interface OrganizationFormAssistResponse {
  type: OrganizationType
  belongsElsewhere: OrganizationAssistElsewhere | null
  name: string
  shortName: string | null
  localName: string | null
  scope: OrganizationScope | null
  /** 음수 = 기원전. 폼은 1000~9999만 저장한다 */
  foundedYear: number | null
  dissolvedYear: number | null
  description: string | null
  seatHistoricalCountry: { id: string; name: string } | null
  seatCountry: { id: string; name: string } | null
  countryMemberships: Array<{
    countryId: string | null
    historicalCountryId: string | null
    name: string
    role: OrganizationCountryRole
  }>
  members: Array<{ personId: string; name: string; roleTitle: string }>
  duplicateOf: { id: string; name: string } | null
  unmatchedNotes: string[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  diagnostics: string[]
  latencyMs: number
}

export async function assistOrganizationForm(input: {
  promptOrText: string
  currentName?: string
  currentType?: OrganizationType
  contextCountryId?: string
  contextHistoricalCountryId?: string
  preferredModel?: string
}): Promise<OrganizationFormAssistResponse> {
  const connection = getApiConnection()
  const response = await fetch(`${connection.host}/ai/assist/organization-form`, {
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
      // 본문이 JSON이 아니면 그대로 쓴다
    }
    throw new Error(message || `HTTP ${response.status}`)
  }
  return (await response.json()) as OrganizationFormAssistResponse
}
