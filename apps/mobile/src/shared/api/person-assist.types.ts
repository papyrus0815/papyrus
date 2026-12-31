/** 인물 상세의 AI 찾기 — 가족과 지낸 자리 */
import type { Era } from '@/src/shared/lib/date'
import type { FamilyLinkInput, FamilyLinkKind } from './types'

export interface FamilyMatch {
  personId: string
  name: string
  lifeLabel: string | null
}

export interface FamilyCandidate {
  role: FamilyLinkKind
  name: string
  surname: string | null
  originalName: string | null
  /** 기원전은 음수 */
  birthYear: number | null
  deathYear: number | null
  gender: 'MALE' | 'FEMALE' | null
  marriageYear: number | null
  evidence: string | null
  status: 'LINKED' | 'MATCHED' | 'AMBIGUOUS' | 'CONFLICT' | 'UNREGISTERED'
  matches: FamilyMatch[]
  marriageRank: string | null
  siblingLineage: NonNullable<FamilyLinkInput['siblingLineage']> | null
  isAdoptive: boolean
}

export interface PersonFamilyAssistResponse {
  candidates: FamilyCandidate[]
  fallbackNotice: string | null
  errorDetail: string | null
}

interface TenureSuggestionDate {
  era: Era
  year: number | null
  month: number | null
  day: number | null
}

export interface TenureSuggestion {
  suggestionKey: string
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  /** 없으면 담을 때 그 나라의 직책으로 새로 올린다 */
  positionDefinitionId: string | null
  positionTitle: string
  positionType: string
  isMonarchical: boolean
  specificTitle: string | null
  regnalName: string | null
  start: TenureSuggestionDate
  end: TenureSuggestionDate
  appointmentMethod: string | null
  endReason: string | null
  note: string | null
  /** 같은 무렵에 이미 적힌 자리 */
  similarTitle: string | null
}

export interface PersonTenuresAssistResponse {
  suggestions: TenureSuggestion[]
  fallbackNotice: string | null
  errorDetail: string | null
}
