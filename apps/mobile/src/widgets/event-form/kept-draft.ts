import { useEffect, useRef } from 'react'
import { useAuthStore } from '@/src/entities/session/auth-store'
import type {
  EventFormAssistParticipant,
  EventFormAssistRelatedEvent,
  EventFormAssistTreaty,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedPerson,
} from '@/src/shared/api/types'
import { readJson, writeJson } from '@/src/shared/lib/storage'
import type { EventDomainKey } from '@/src/shared/theme/tokens'
import type { HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import type {
  CountryParticipantDraft,
  DeployedUnitDraft,
  PersonParticipantDraft,
  SectionDraft,
  SideSlotDraft,
} from './form-draft.types'

/** 쓰다 만 새 사건 — 칸을 늘리거나 뜻을 바꾸면 KEY의 번호도 올린다 */
export interface EventFormDraft {
  step: 'domain' | 'basic' | 'participants' | 'story'
  coverUrl: string | null
  title: string
  subtitle: string
  originalTitle: string
  kind: 'SINGLE' | 'COLLECTION'
  domain: EventDomainKey
  eventType: string | null
  parentEventId: string | null
  startField: HistoricalDateFieldValue
  startDateOriginal: string
  endField: HistoricalDateFieldValue
  location: string
  locationNote: string
  locationLatitude: number | null
  locationLongitude: number | null
  description: string
  background: string
  aftermath: string
  sections: SectionDraft[]
  keywords: string[]
  countryParticipants: CountryParticipantDraft[]
  personParticipants: PersonParticipantDraft[]
  sidesDraft: SideSlotDraft[]
  deployedUnits: DeployedUnitDraft[]
  relatedEventsDraft: EventFormAssistRelatedEvent[]
  treatyDraft: EventFormAssistTreaty
  unmatchedCountries: EventFormAssistParticipant[]
  unmatchedPersons: EventFormAssistUnmatchedPerson[]
  unmatchedUnits: EventFormAssistUnmatchedMilitaryUnit[]
  aiFilled: string[]
}

const KEY = 'papyrus.mobile.event_form_draft.v1'
const KEEP_DELAY_MS = 700

/**
 * 쓰던 새 사건을 휴대폰에 남기고, 다시 열면 이어서 쓸지 묻는다.
 * 계정마다 따로 두어 다른 사람이 로그인해도 보이지 않는다.
 */
export function useKeptDraft({
  enabled,
  draft,
  onRestore,
}: {
  enabled: boolean
  /** 아직 아무것도 적지 않았으면 null */
  draft: EventFormDraft | null
  onRestore: (draft: EventFormDraft) => void
}) {
  const accountId = useAuthStore((state) => state.user?.id)
  const storageKey = `${KEY}.${accountId ?? 'guest'}`
  const text = draft ? JSON.stringify(draft) : null
  const closedRef = useRef(false)
  const restoreRef = useRef(onRestore)
  useEffect(() => {
    restoreRef.current = onRestore
  })

  useEffect(() => {
    if (!enabled) return
    let left = false
    void readJson<EventFormDraft | null>(storageKey, null).then((kept) => {
      if (left || !kept) return
      const name = kept.title.trim()
      showDialog(
        '쓰던 사건이 있어요',
        `${name ? `‘${name}’` : '아직 이름은 없는 글'}, 이어서 쓸까요?\n새로 쓰면 이 글은 지워져요.`,
        [
          {
            text: '새로 쓰기',
            style: 'destructive',
            onPress: () => void writeJson(storageKey, null),
          },
          { text: '이어서 쓰기', onPress: () => restoreRef.current(kept) },
        ],
        'happy',
      )
    })
    return () => {
      left = true
    }
  }, [enabled, storageKey])

  useEffect(() => {
    if (text === null) return
    closedRef.current = false
    const timer = setTimeout(() => {
      if (!closedRef.current) void writeJson(storageKey, JSON.parse(text))
    }, KEEP_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, storageKey])

  return {
    keepNow: () => {
      if (draft) void writeJson(storageKey, draft)
    },
    forget: () => {
      closedRef.current = true
      if (enabled) void writeJson(storageKey, null)
    },
  }
}
