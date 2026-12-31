import type { WeaponKind } from '../../military/weapon/weapon.dto'

/** 사건 상세 '쓰인 병기' AI 도우미 DTO */
export interface EventWeaponsAssistRequestDto {
  eventId: string
  preferredModel?: string
}

export interface EventWeaponSuggestionDto {
  suggestionKey: string
  sideId: string
  sideName: string
  kind: WeaponKind
  /** 병기 목록에 있는 것이면 그 id, 없으면 null — 담을 때 새로 올린다 */
  itemId: string | null
  name: string
  category: string | null
  /** 새로 올릴 때 붙일 만든 나라 — 이 사건의 참여국 중에서만 */
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  introducedYear: number | null
  quantity: number | null
  lost: number | null
  role: string | null
  note: string | null
  /** 이름이 비슷한 기존 병기 — 같은 것인지 사람이 봐야 한다 */
  similarName: string | null
}

export interface EventWeaponsAssistResponseDto {
  eventId: string
  suggestions: EventWeaponSuggestionDto[]
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
