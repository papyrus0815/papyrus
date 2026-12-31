import type {
  EventAssistSideOutcome,
  EventAssistSideSlot,
} from '@/src/shared/api/types'

export const SIDE_SLOTS: EventAssistSideSlot[] = ['A', 'B', 'C', 'D']
export const SIDE_COLORS = ['#3B82F6', '#EF4444', '#F59E0B', '#10B981']

export const OUTCOME_OPTIONS: { key: EventAssistSideOutcome; label: string }[] =
  [
    { key: 'VICTORY', label: '승리' },
    { key: 'DEFEAT', label: '패배' },
    { key: 'DRAW', label: '무승부' },
    { key: 'WITHDRAWAL', label: '철수' },
  ]

export const COUNTRY_ROLES = [
  { key: 'INITIATOR', label: '주도국' },
  { key: 'PARTICIPANT', label: '참여국' },
  { key: 'TARGET', label: '대상국' },
  { key: 'ALLY', label: '동맹국' },
  { key: 'ADVERSARY', label: '적대국' },
  { key: 'MEDIATOR', label: '중재국' },
  { key: 'FOUNDED', label: '건국·출범' },
  { key: 'DISSOLVED', label: '소멸·해체' },
] as const

export interface CountryParticipantDraft {
  uid: string
  isHistorical: boolean
  id: string
  name: string
  emoji?: string | null
  role: string
  roleDescription: string
  sideSlot?: EventAssistSideSlot | null
  /** 화면에 못 싣는 다섯째 이후 진영 소속 — 저장할 때 그대로 돌려보낸다 */
  keptSideId?: string | null
}

export interface PersonParticipantDraft {
  personId: string
  name: string
  imageUrl?: string | null
  role: string
  note: string
  countryId?: string | null
  historicalCountryId?: string | null
  sideSlot?: EventAssistSideSlot | null
  keptSideId?: string | null
}

export interface DeployedUnitDraft {
  militaryUnitId: string
  name: string
  countryName?: string | null
  role?: string | null
  note?: string | null
  sideSlot: EventAssistSideSlot
}

export interface SideSlotDraft {
  slot: EventAssistSideSlot
  name: string
  outcome: EventAssistSideOutcome | null
  /** 저장돼 있던 진영의 번호 — 없이 보내면 서버가 진영을 지우고 새로 만들어 부대·목표가 사라진다 */
  id?: string
  color?: string | null
  savedOutcome?: string | null
}

export interface SectionDraft {
  id?: string
  title: string
  content: string
  sectionType?: string
}

export function sideColorOf(
  sides: SideSlotDraft[],
  slot?: EventAssistSideSlot | null,
): string | undefined {
  if (!slot || sides.length < 2) return undefined
  const sideIndex = sides.findIndex((side) => side.slot === slot)
  if (sideIndex < 0) return undefined
  return sides[sideIndex].color || SIDE_COLORS[sideIndex]
}
