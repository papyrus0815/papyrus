import type { DoctrineField } from '@/src/shared/api/event-extras.types'
import type { EventItem, EventSideView } from '@/src/shared/api/types'

export const COUNTRY_ROLE_LABELS: Record<string, string> = {
  INITIATOR: '주도국',
  TARGET: '대상국',
  PARTICIPANT: '참여국',
  ALLY: '동맹국',
  ADVERSARY: '적대국',
  MEDIATOR: '중재국',
  OBSERVER: '참관국',
  VICTIM: '피해국',
  BENEFICIARY: '수혜국',
  FOUNDED: '신설·건국',
  DISSOLVED: '소멸·해체',
  OTHER: '관련국',
}

export const SIDE_OUTCOME_LABELS: Record<string, string> = {
  VICTORY: '승리',
  DEFEAT: '패배',
  DRAW: '무승부·교착',
  STALEMATE: '무승부·교착',
  WITHDRAWAL: '철수',
  INCONCLUSIVE: '결론 없음',
}

/** 진영이 무엇을 노리고 어떻게 싸웠나 */
export const DOCTRINE_FIELDS: { field: DoctrineField; label: string }[] = [
  { field: 'objective', label: '목표' },
  { field: 'strategy', label: '전략' },
  { field: 'tactics', label: '전술' },
  { field: 'intelligence', label: '첩보' },
  { field: 'logistics', label: '보급' },
]

export interface CountryEntry {
  id: string
  name: string
  emoji: string | null
  role?: string | null
  roleDescription?: string | null
  sideName?: string | null
  joinReason?: string | null
  withdrawReason?: string | null
  existenceWarning?: string | null
  isHistorical: boolean
}

export type PersonEntry = NonNullable<EventItem['relatedPersons']>[number]

export interface SideMembers {
  side: EventSideView
  color: string
  countries: CountryEntry[]
  persons: PersonEntry[]
}

const FALLBACK_SIDE_COLORS = ['#4F6BED', '#D9534F', '#2F9E7E', '#C98A1B']

export function getSideColor(side: EventSideView, sideIndex: number): string {
  return side.color || FALLBACK_SIDE_COLORS[sideIndex % FALLBACK_SIDE_COLORS.length]
}

export function collectCountries(event: EventItem): CountryEntry[] {
  return [
    ...(event.relatedCountries ?? []).map((country) => ({
      ...country,
      emoji: country.flagEmoji ?? null,
      existenceWarning: null,
      isHistorical: false,
    })),
    ...(event.relatedHistoricalCountries ?? []).map((country) => ({
      ...country,
      emoji: null,
      isHistorical: true,
    })),
  ]
}

/**
 * 진영마다 소속 나라·인물을 모으고, 어느 진영에도 없는 것만 따로 남긴다.
 * 같은 나라가 진영 칸과 참여국 칸에 두 번 나오지 않게 하려는 것.
 */
export function groupBySide(
  event: EventItem,
  sides: EventSideView[],
): {
  sideMembers: SideMembers[]
  looseCountries: CountryEntry[]
  loosePersons: PersonEntry[]
} {
  const countries = collectCountries(event)
  const persons = event.relatedPersons ?? []
  const placedCountries = new Set<CountryEntry>()
  const placedPersons = new Set<PersonEntry>()

  const sideMembers = sides.map((side, sideIndex) => ({
    side,
    color: getSideColor(side, sideIndex),
    countries: side.participants.map((member): CountryEntry => {
      const memberId = member.historicalCountryId ?? member.countryId
      const isHistorical = Boolean(member.historicalCountryId)
      const matched = countries.find(
        (country) =>
          country.id === memberId && country.isHistorical === isHistorical,
      )
      if (matched) {
        placedCountries.add(matched)
        return {
          ...matched,
          joinReason: member.joinReason ?? matched.joinReason,
          withdrawReason: member.withdrawReason ?? matched.withdrawReason,
        }
      }
      return {
        id: memberId ?? '',
        name: member.name,
        emoji: null,
        role: member.role,
        joinReason: member.joinReason,
        withdrawReason: member.withdrawReason,
        isHistorical,
      }
    }),
    persons: side.persons.map((member): PersonEntry => {
      const matched = persons.find(
        (person) =>
          person.id === member.personEventId ||
          person.personId === member.personId,
      )
      if (matched) {
        placedPersons.add(matched)
        return matched
      }
      return {
        id: member.personEventId,
        personId: member.personId,
        role: member.role,
        person: {
          id: member.personId,
          name: member.name,
          surname: member.surname,
        },
      }
    }),
  }))

  return {
    sideMembers,
    looseCountries: countries.filter((country) => !placedCountries.has(country)),
    loosePersons: persons.filter((person) => !placedPersons.has(person)),
  }
}
