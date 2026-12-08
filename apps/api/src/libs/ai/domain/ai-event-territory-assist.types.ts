import type { TerritoryTransferMethodValue } from '../../event/presentation/dto/territory-transfer.dto'

export interface EventTerritoryAssistRequestDto {
  eventId: string
  extraText?: string
  preferredModel?: string
}

export interface EventTerritoryAssistPartyDto {
  countryId: string | null
  historicalCountryId: string | null
  name: string | null
  /** DB 등록 국가/역사 국가 매칭 여부 */
  matched: boolean
}

export interface EventTerritoryAssistSuggestionDto {
  suggestionKey: string
  from: EventTerritoryAssistPartyDto
  to: EventTerritoryAssistPartyDto
  regionName: string
  method: TerritoryTransferMethodValue
  areaKm2: number | null
  population: number | null
  treatyId: string | null
  note: string | null
}

export interface EventTerritoryAssistResponseDto {
  eventId: string
  suggestions: EventTerritoryAssistSuggestionDto[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
