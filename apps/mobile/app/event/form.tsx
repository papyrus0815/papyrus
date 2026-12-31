import React, { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  batchCreateEventAiCandidates,
  type FallbackCountryRef,
  quickCreateHistoricalCountryFromAi,
  quickCreateMilitaryUnitFromAi,
  quickCreatePersonFromAi,
} from '@/src/features/event-ai/batch-create-candidates'
import {
  aiApi,
  countriesApi,
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
  treatiesApi,
  uploadApi,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import type {
  ContemporaryLeaderCandidate,
  CreateEventPayload,
  EventAssistSideOutcome,
  EventAssistSideSlot,
  EventFormAssistMilitaryUnit,
  EventFormAssistParticipant,
  EventFormAssistRelatedEvent,
  EventFormAssistTreaty,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedPerson,
} from '@/src/shared/api/types'
import {
  buildEventIsoString,
  formatPersonLifespan,
  parseEventIsoDate,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import {
  formatPersonDisplayName,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import {
  type HistoricalDateFieldValue,
  HistoricalDateInput,
} from '@/src/shared/ui/historical-date-input'
import {
  DomainBadge,
  LoadingState,
  ScreenHeader,
  SectionCard,
} from '@/src/shared/ui/primitives'
import {
  AiAssistHeaderButton,
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  getPreferredAiModel,
} from '@/src/widgets/ai-assist/ai-form-assist'
import {
  DOMAIN_RECOMMENDED_TYPES,
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  EVENT_TYPE_LABELS,
  type EventDomainKey,
  getDomainBarColor,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

const COUNTRY_ROLES = [
  { key: 'INITIATOR', label: '주도국' },
  { key: 'PARTICIPANT', label: '참여국' },
  { key: 'TARGET', label: '대상국' },
  { key: 'ALLY', label: '동맹국' },
  { key: 'ADVERSARY', label: '적대국' },
  { key: 'MEDIATOR', label: '중재국' },
  { key: 'FOUNDED', label: '건국·출범' },
  { key: 'DISSOLVED', label: '소멸·해체' },
] as const

const SIDE_SLOTS: EventAssistSideSlot[] = ['A', 'B', 'C', 'D']
const SIDE_COLORS = ['#3B82F6', '#EF4444', '#F59E0B', '#10B981']
const OUTCOME_OPTIONS: { key: EventAssistSideOutcome; label: string }[] = [
  { key: 'VICTORY', label: '승리' },
  { key: 'DEFEAT', label: '패배' },
  { key: 'DRAW', label: '무승부' },
  { key: 'WITHDRAWAL', label: '철수' },
]

interface CountryParticipantDraft {
  uid: string
  isHistorical: boolean
  id: string
  name: string
  emoji?: string | null
  role: string
  roleDescription: string
  sideSlot?: EventAssistSideSlot | null
}

interface PersonParticipantDraft {
  personId: string
  name: string
  role: string
  note: string
  countryId?: string | null
  historicalCountryId?: string | null
  sideSlot?: EventAssistSideSlot | null
}

interface DeployedUnitDraft {
  militaryUnitId: string
  name: string
  countryName?: string | null
  role?: string | null
  note?: string | null
  sideSlot: EventAssistSideSlot
}

interface SideSlotDraft {
  slot: EventAssistSideSlot
  name: string
  outcome: EventAssistSideOutcome | null
}

interface AiUndoSnapshot {
  title: string
  subtitle: string
  originalTitle: string
  kind: 'SINGLE' | 'COLLECTION'
  domain: EventDomainKey
  eventType: string | null
  parentEventId: string | null
  startField: HistoricalDateFieldValue
  endField: HistoricalDateFieldValue
  location: string
  locationNote: string
  locationLatitude: number | null
  locationLongitude: number | null
  description: string
  keywords: string[]
  countryParticipants: CountryParticipantDraft[]
  personParticipants: PersonParticipantDraft[]
  sidesDraft: SideSlotDraft[]
  deployedUnits: DeployedUnitDraft[]
  relatedEventsDraft: EventFormAssistRelatedEvent[]
  treatyDraft: EventFormAssistTreaty
}

function isValidSideSlot(
  slotVal?: string | null,
): slotVal is EventAssistSideSlot {
  return (
    slotVal === 'A' || slotVal === 'B' || slotVal === 'C' || slotVal === 'D'
  )
}

function isoToFieldValue(
  iso: string | null | undefined,
  precision?: string | null,
): HistoricalDateFieldValue {
  const parsed = parseEventIsoDate(iso)
  if (!parsed) return { era: 'AD', year: '', month: '', day: '' }
  const eff = precision ?? 'day'
  return {
    era: parsed.era,
    year: String(parsed.year),
    month: eff === 'year' || !parsed.month ? '' : String(parsed.month),
    day: eff === 'day' && parsed.day ? String(parsed.day) : '',
  }
}

type FormSectionFilter = 'all' | 'basic' | 'participants' | 'context'

export default function EventFormScreen() {
  const params = useLocalSearchParams<{
    id?: string
    countryId?: string
    parentId?: string
  }>()
  const editId = params.id
  const isEdit = Boolean(editId)
  const hasInitialPreset = Boolean(params.countryId || params.parentId)

  const { colors, scheme } = useTheme()
  const queryClient = useQueryClient()

  // 참조 쿼리
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
  })
  const histCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })
  const parentCandidatesQuery = useQuery({
    queryKey: qk.events.list({ limit: 100 }),
    queryFn: () => eventsApi.getAll({ limit: 100 }),
  })
  const detailQuery = useQuery({
    queryKey: qk.events.detail(editId ?? ''),
    queryFn: () => eventsApi.getById(editId!),
    enabled: isEdit,
  })

  const [introStageOpen, setIntroStageOpen] = useState(
    !isEdit && !hasInitialPreset,
  )
  const [sectionTab, setSectionTab] = useState<FormSectionFilter>('all')

  // AI 초안 및 미등록 후보 상태
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiSummaryNote, setAiSummaryNote] = useState<string | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<AiUndoSnapshot | null>(
    null,
  )

  const [unmatchedCountries, setUnmatchedCountries] = useState<
    EventFormAssistParticipant[]
  >([])
  const [unmatchedPersons, setUnmatchedPersons] = useState<
    EventFormAssistUnmatchedPerson[]
  >([])
  const [unmatchedUnits, setUnmatchedUnits] = useState<
    EventFormAssistUnmatchedMilitaryUnit[]
  >([])
  const [creatingCandidateKey, setCreatingCandidateKey] = useState<
    string | null
  >(null)
  const [batchProgress, setBatchProgress] = useState<{
    done: number
    total: number
  } | null>(null)

  // 폼 상태
  const [hydrated, setHydrated] = useState(!isEdit)
  const [dirty, setDirty] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)

  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [originalTitle, setOriginalTitle] = useState('')
  const [kind, setKind] = useState<'SINGLE' | 'COLLECTION'>('SINGLE')
  const [domain, setDomain] = useState<EventDomainKey>('POLITICS')
  const [eventType, setEventType] = useState<string | null>(null)
  const [showAllTypes, setShowAllTypes] = useState(false)
  const [parentEventId, setParentEventId] = useState<string | null>(
    params.parentId ?? null,
  )

  const [startField, setStartField] = useState<HistoricalDateFieldValue>({
    era: 'AD',
    year: '',
    month: '',
    day: '',
  })
  const [startDateOriginal, setStartDateOriginal] = useState('')
  const [endField, setEndField] = useState<HistoricalDateFieldValue>({
    era: 'AD',
    year: '',
    month: '',
    day: '',
  })

  const [location, setLocation] = useState('')
  const [locationNote, setLocationNote] = useState('')
  const [locationLatitude, setLocationLatitude] = useState<number | null>(null)
  const [locationLongitude, setLocationLongitude] = useState<number | null>(
    null,
  )
  const [description, setDescription] = useState('')
  const [background, setBackground] = useState('')
  const [aftermath, setAftermath] = useState('')

  const [sections, setSections] = useState<
    { id?: string; title: string; content: string }[]
  >([])
  const [keywordDraft, setKeywordDraft] = useState('')
  const [keywords, setKeywords] = useState<string[]>([])

  const [countryParticipants, setCountryParticipants] = useState<
    CountryParticipantDraft[]
  >([])
  const [personParticipants, setPersonParticipants] = useState<
    PersonParticipantDraft[]
  >([])
  const [sidesDraft, setSidesDraft] = useState<SideSlotDraft[]>([])
  const [deployedUnits, setDeployedUnits] = useState<DeployedUnitDraft[]>([])
  const [relatedEventsDraft, setRelatedEventsDraft] = useState<
    EventFormAssistRelatedEvent[]
  >([])
  const [treatyDraft, setTreatyDraft] = useState<EventFormAssistTreaty>({
    mode: 'none',
  })

  // 피커 모달 상태
  const [pickerTarget, setPickerTarget] = useState<
    null | 'modernCountry' | 'histCountry' | 'person' | 'parentEvent'
  >(null)
  const [personSearchQ, setPersonSearchQ] = useState('')
  const [leaderCandidates, setLeaderCandidates] = useState<
    ContemporaryLeaderCandidate[]
  >([])
  const [loadingLeaders, setLoadingLeaders] = useState(false)
  const [leadersSearched, setLeadersSearched] = useState(false)

  const handleFetchContemporaryLeaders = async () => {
    const builtStart = buildEventIsoString({
      era: startField.era,
      yearText: startField.year,
      monthText: startField.month,
      dayText: startField.day,
    })
    if (!builtStart.iso) {
      Alert.alert(
        '시점 입력 필요',
        '먼저 발생 시점(시작 연도)을 입력하면 당시 재위·재임 중이던 국가 지도자를 자동으로 탐색합니다.',
      )
      return
    }
    const builtEnd = buildEventIsoString({
      era: endField.era,
      yearText: endField.year,
      monthText: endField.month,
      dayText: endField.day,
    })
    const modernIds = countryParticipants
      .filter((cp) => !cp.isHistorical)
      .map((cp) => cp.id)
    const histIds = countryParticipants
      .filter((cp) => cp.isHistorical)
      .map((cp) => cp.id)

    setLoadingLeaders(true)
    setLeadersSearched(true)
    try {
      const found = await eventsApi.getContemporaryLeaders({
        date: builtStart.iso,
        datePrecision: builtStart.precision,
        endDate: builtEnd.iso || undefined,
        endDatePrecision: builtEnd.precision || undefined,
        countryIds: modernIds.length > 0 ? modernIds.join(',') : undefined,
        historicalCountryIds:
          histIds.length > 0 ? histIds.join(',') : undefined,
      })
      setLeaderCandidates(found)
      haptics.selection()
    } catch (err) {
      Alert.alert('지도자 조회 실패', formatErrorMessage(err))
    } finally {
      setLoadingLeaders(false)
    }
  }

  const personSearchQuery = useQuery({
    queryKey: qk.persons.search(personSearchQ),
    queryFn: () => personsApi.search(personSearchQ, 30),
    enabled: pickerTarget === 'person',
  })

  // 초기 국가 프리셋 적용 (신규 등록 시)
  useEffect(() => {
    if (isEdit || !params.countryId || !countriesQuery.data) return
    const found = countriesQuery.data.find(
      (countryItem) => countryItem.id === params.countryId,
    )
    if (found && countryParticipants.length === 0) {
      setCountryParticipants([
        {
          uid: `c-${found.id}`,
          isHistorical: false,
          id: found.id,
          name: found.name,
          emoji: found.flagEmoji,
          role: 'INITIATOR',
          roleDescription: '',
        },
      ])
    }
  }, [
    isEdit,
    params.countryId,
    countriesQuery.data,
    countryParticipants.length,
  ])

  // 수정 모드 초기값 복원
  useEffect(() => {
    if (!isEdit || hydrated || !detailQuery.data) return
    const ev = detailQuery.data

    setCoverUrl(
      ev.eventImages?.find((img) => img.isPrimary)?.imageUrl ||
        ev.eventImages?.[0]?.imageUrl ||
        ev.thumbnail ||
        null,
    )
    setTitle(ev.title ?? '')
    setSubtitle(ev.subtitle ?? '')
    setOriginalTitle(ev.originalTitle ?? '')
    setKind(ev.kind === 'COLLECTION' ? 'COLLECTION' : 'SINGLE')
    setDomain(ev.domain ?? 'OTHER')
    setEventType(ev.type ?? null)
    setParentEventId(ev.parentEventId ?? null)

    setStartField(isoToFieldValue(ev.startDate, ev.startDatePrecision))
    setStartDateOriginal(ev.startDateOriginal ?? '')
    setEndField(isoToFieldValue(ev.endDate, ev.endDatePrecision))

    setLocation(ev.location ?? '')
    setLocationNote(ev.locationNote ?? '')
    setLocationLatitude(
      ev.locationLatitude != null && Number.isFinite(Number(ev.locationLatitude))
        ? Number(ev.locationLatitude)
        : null,
    )
    setLocationLongitude(
      ev.locationLongitude != null &&
        Number.isFinite(Number(ev.locationLongitude))
        ? Number(ev.locationLongitude)
        : null,
    )
    setDescription(stripHtmlToPlain(ev.description))
    setBackground(stripHtmlToPlain(ev.background))
    setAftermath(stripHtmlToPlain(ev.aftermath))

    setSections(
      (ev.eventSections ?? []).map((secItem) => ({
        id: secItem.id,
        title: secItem.title,
        content: stripHtmlToPlain(secItem.content),
      })),
    )
    setKeywords(ev.keywords ?? [])

    // 기존 진영 복원
    const existingSides = ev.sides ?? []
    const sideIdToSlot = new Map<string, EventAssistSideSlot>()
    if (existingSides.length > 0) {
      const restoredSides: SideSlotDraft[] = existingSides
        .slice(0, 4)
        .map((sideRow, idx) => {
          const slot = SIDE_SLOTS[idx] ?? 'A'
          sideIdToSlot.set(sideRow.id, slot)
          const validOutcome = OUTCOME_OPTIONS.some(
            (opt) => opt.key === sideRow.outcome,
          )
            ? (sideRow.outcome as EventAssistSideOutcome)
            : null
          return {
            slot,
            name: sideRow.name,
            outcome: validOutcome,
          }
        })
      setSidesDraft(restoredSides)
    }

    setCountryParticipants([
      ...(ev.relatedCountries ?? []).map((countryRow) => ({
        uid: `c-${countryRow.id}`,
        isHistorical: false,
        id: countryRow.id,
        name: countryRow.name,
        emoji: countryRow.flagEmoji,
        role: countryRow.role ?? 'PARTICIPANT',
        roleDescription: countryRow.roleDescription ?? '',
        sideSlot: countryRow.sideId
          ? (sideIdToSlot.get(countryRow.sideId) ?? null)
          : null,
      })),
      ...(ev.relatedHistoricalCountries ?? []).map((histRow) => ({
        uid: `hc-${histRow.id}`,
        isHistorical: true,
        id: histRow.id,
        name: histRow.name,
        emoji: null,
        role: histRow.role ?? 'PARTICIPANT',
        roleDescription: histRow.roleDescription ?? '',
        sideSlot: histRow.sideId
          ? (sideIdToSlot.get(histRow.sideId) ?? null)
          : null,
      })),
    ])

    setPersonParticipants(
      (ev.relatedPersons ?? []).map((personRow) => ({
        personId: personRow.personId,
        name: personRow.person
          ? formatPersonDisplayName(personRow.person)
          : '인물',
        role: personRow.role ?? '',
        note: personRow.note ?? '',
        countryId: personRow.countryId ?? null,
        historicalCountryId: personRow.historicalCountryId ?? null,
        sideSlot: personRow.sideId
          ? (sideIdToSlot.get(personRow.sideId) ?? null)
          : null,
      })),
    )

    setHydrated(true)
  }, [isEdit, hydrated, detailQuery.data])

  const resolveFallbackCountryForSlot = (
    slot?: EventAssistSideSlot | null,
  ): FallbackCountryRef | null => {
    const bySlot = slot
      ? countryParticipants.find((cp) => cp.sideSlot === slot)
      : undefined
    const target = bySlot ?? countryParticipants[0]
    if (!target) return null
    return target.isHistorical
      ? { countryId: null, historicalCountryId: target.id }
      : { countryId: target.id, historicalCountryId: null }
  }

  /**
   * AI 사건 초안 실행 (POST /ai/assist/event-form — scope: 'full' 동기화)
   */
  const runEventAiAssist = async (
    promptText: string,
    preferredModel?: string,
    options?: { keepExisting?: boolean },
  ) => {
    const trimmed = promptText.trim()
    if (!trimmed || aiLoading) return

    setAiLoading(true)
    try {
      const modelToUse = preferredModel || (await getPreferredAiModel())
      const parentTitle = parentEventId
        ? parentCandidatesQuery.data?.find(
            (candEv) => candEv.id === parentEventId,
          )?.title || detailQuery.data?.parentEvent?.title
        : null
      const participantHints = countryParticipants
        .map((cp) => cp.name)
        .filter(Boolean)

      const res = await aiApi.assistEventForm({
        promptOrText: trimmed,
        scope: 'full',
        currentTitle: title.trim() || undefined,
        currentDomain: domain || undefined,
        currentEventType: eventType || undefined,
        parentEventContext: parentTitle
          ? { id: parentEventId ?? undefined, title: parentTitle }
          : null,
        participantHints:
          participantHints.length > 0 ? participantHints : undefined,
        preferredModel: modelToUse,
      })

      setAiUndoSnapshot({
        title,
        subtitle,
        originalTitle,
        kind,
        domain,
        eventType,
        parentEventId,
        startField: { ...startField },
        endField: { ...endField },
        location,
        locationNote,
        locationLatitude,
        locationLongitude,
        description,
        keywords: [...keywords],
        countryParticipants: countryParticipants.map((cp) => ({ ...cp })),
        personParticipants: personParticipants.map((pp) => ({ ...pp })),
        sidesDraft: sidesDraft.map((sd) => ({ ...sd })),
        deployedUnits: deployedUnits.map((du) => ({ ...du })),
        relatedEventsDraft: [...relatedEventsDraft],
        treatyDraft,
      })

      const shouldOverwrite = options?.keepExisting ? false : aiOverwrite
      let filledCount = 0

      if (res.title && (shouldOverwrite || !title.trim())) {
        setTitle(res.title)
        filledCount += 1
      }
      if (res.subtitle && (shouldOverwrite || !subtitle.trim())) {
        setSubtitle(res.subtitle)
        filledCount += 1
      }
      if (res.originalTitle && (shouldOverwrite || !originalTitle.trim())) {
        setOriginalTitle(res.originalTitle)
        filledCount += 1
      }
      if (res.description && (shouldOverwrite || !description.trim())) {
        setDescription(stripHtmlToPlain(res.description))
        filledCount += 1
      }
      if (res.startDate && (shouldOverwrite || !startField.year.trim())) {
        setStartField(isoToFieldValue(res.startDate, res.startDatePrecision))
        filledCount += 1
      }
      if (res.endDate && (shouldOverwrite || !endField.year.trim())) {
        setEndField(isoToFieldValue(res.endDate, res.endDatePrecision))
        filledCount += 1
      }
      if (res.location && (shouldOverwrite || !location.trim())) {
        setLocation(res.location)
        filledCount += 1
      }
      if (res.locationNote && (shouldOverwrite || !locationNote.trim())) {
        setLocationNote(res.locationNote)
        filledCount += 1
      }
      if (
        res.locationLatitude != null &&
        res.locationLongitude != null &&
        (shouldOverwrite ||
          (locationLatitude == null && locationLongitude == null))
      ) {
        setLocationLatitude(res.locationLatitude)
        setLocationLongitude(res.locationLongitude)
      }
      if (
        res.keywords &&
        res.keywords.length > 0 &&
        (shouldOverwrite || keywords.length === 0)
      ) {
        setKeywords(res.keywords)
        filledCount += 1
      }
      if (res.domain && res.domain in EVENT_DOMAINS) {
        setDomain(res.domain as EventDomainKey)
        filledCount += 1
      }
      if (res.eventType && res.eventType in EVENT_TYPE_LABELS) {
        if (shouldOverwrite || !eventType) {
          setEventType(res.eventType)
          filledCount += 1
        }
      }
      if (!isEdit && res.kind) {
        setKind(res.kind)
      }
      if (!isEdit && res.parentEvent && (shouldOverwrite || !parentEventId)) {
        setParentEventId(res.parentEvent.id)
        filledCount += 1
      }

      // 진영(Sides A/B/C/D) 추출
      const hasSideSignal = Boolean(
        res.sides?.sideAName?.trim() ||
          res.sides?.sideBName?.trim() ||
          res.sides?.sideAOutcome ||
          res.sides?.sideBOutcome ||
          (res.participants ?? []).some((part) => isValidSideSlot(part.side)) ||
          (res.persons ?? []).some((per) => isValidSideSlot(per.side)) ||
          (res.unmatchedPersons ?? []).some((up) => isValidSideSlot(up.side)),
      )

      if (hasSideSignal && (shouldOverwrite || sidesDraft.length === 0)) {
        const nextSides: SideSlotDraft[] = [
          {
            slot: 'A',
            name: res.sides?.sideAName?.trim() || '1진영 (A)',
            outcome: res.sides?.sideAOutcome ?? null,
          },
          {
            slot: 'B',
            name: res.sides?.sideBName?.trim() || '2진영 (B)',
            outcome: res.sides?.sideBOutcome ?? null,
          },
        ]
        if (
          res.sides?.sideCName?.trim() ||
          (res.participants ?? []).some((part) => part.side === 'C')
        ) {
          nextSides.push({
            slot: 'C',
            name: res.sides?.sideCName?.trim() || '3진영 (C)',
            outcome: res.sides?.sideCOutcome ?? null,
          })
        }
        if (
          res.sides?.sideDName?.trim() ||
          (res.participants ?? []).some((part) => part.side === 'D')
        ) {
          nextSides.push({
            slot: 'D',
            name: res.sides?.sideDName?.trim() || '4진영 (D)',
            outcome: res.sides?.sideDOutcome ?? null,
          })
        }
        setSidesDraft(nextSides)
        filledCount += 1
      }

      // 참여국 매칭 + 미등록 참여국 분리 보존
      const modList = countriesQuery.data ?? []
      const histList = histCountriesQuery.data ?? []
      const mappedCountries: CountryParticipantDraft[] = []
      const pendingUnmatchedCountries: EventFormAssistParticipant[] = []
      const seenUids = new Set<string>()

      for (const part of res.participants ?? []) {
        let histId = part.matchedHistoricalCountryId
        let modId = part.matchedCountryId
        let resolvedName = part.name
        let emoji: string | null | undefined = null

        if (histId && !histList.some((histItem) => histItem.id === histId)) {
          histId = null
        }
        if (modId && !modList.some((modItem) => modItem.id === modId)) {
          modId = null
        }

        if (histId) {
          const histFound = histList.find((histItem) => histItem.id === histId)
          if (histFound) resolvedName = histFound.name
        } else if (modId) {
          const modFound = modList.find((modItem) => modItem.id === modId)
          if (modFound) {
            resolvedName = modFound.name
            emoji = modFound.flagEmoji
          }
        } else if (part.name) {
          const histByName = histList.find(
            (histItem) => histItem.name === part.name,
          )
          if (histByName) {
            histId = histByName.id
            resolvedName = histByName.name
          } else {
            const modByName = modList.find(
              (modItem) => modItem.name === part.name,
            )
            if (modByName) {
              modId = modByName.id
              resolvedName = modByName.name
              emoji = modByName.flagEmoji
            }
          }
        }

        if (!histId && !modId) {
          if (
            part.name &&
            !pendingUnmatchedCountries.some((item) => item.name === part.name)
          ) {
            pendingUnmatchedCountries.push({
              ...part,
              matchedCountryId: null,
              matchedHistoricalCountryId: null,
            })
          }
          continue
        }

        const uid = histId ? `hc-${histId}` : `c-${modId}`
        if (seenUids.has(uid)) continue
        seenUids.add(uid)
        mappedCountries.push({
          uid,
          isHistorical: Boolean(histId),
          id: (histId || modId)!,
          name: resolvedName,
          emoji,
          role: part.role || 'PARTICIPANT',
          roleDescription: part.roleDescription ?? '',
          sideSlot: isValidSideSlot(part.side) ? part.side : null,
        })
      }

      setUnmatchedCountries(pendingUnmatchedCountries)

      let effectiveCountries = countryParticipants
      if (mappedCountries.length > 0) {
        if (shouldOverwrite || countryParticipants.length === 0) {
          effectiveCountries = mappedCountries
          setCountryParticipants(mappedCountries)
          filledCount += 1
        } else {
          const existingSet = new Set(
            countryParticipants.map((row) => row.uid),
          )
          const additions = mappedCountries.filter(
            (row) => !existingSet.has(row.uid),
          )
          if (additions.length > 0) {
            effectiveCountries = [...countryParticipants, ...additions]
            setCountryParticipants(effectiveCountries)
            filledCount += 1
          }
        }
      }

      // 참여 인물 매칭 (행적 note + 진영 side + 기존 목록 병합!)
      const countrySideByUid = new Map<string, EventAssistSideSlot>()
      for (const countryRow of effectiveCountries) {
        if (countryRow.sideSlot) {
          countrySideByUid.set(countryRow.uid, countryRow.sideSlot)
        }
      }

      if (res.persons && res.persons.length > 0) {
        const mappedPersons: PersonParticipantDraft[] = res.persons
          .filter((personEntry) => Boolean(personEntry.personId))
          .map((personEntry) => {
            const inferredSide = isValidSideSlot(personEntry.side)
              ? personEntry.side
              : personEntry.historicalCountryId
                ? (countrySideByUid.get(
                    `hc-${personEntry.historicalCountryId}`,
                  ) ?? null)
                : personEntry.countryId
                  ? (countrySideByUid.get(`c-${personEntry.countryId}`) ?? null)
                  : null

            return {
              personId: personEntry.personId,
              name: personEntry.name,
              role: personEntry.role ?? '',
              note: personEntry.note ?? '',
              countryId: personEntry.countryId,
              historicalCountryId: personEntry.historicalCountryId,
              sideSlot: inferredSide,
            }
          })

        if (mappedPersons.length > 0) {
          if (shouldOverwrite || personParticipants.length === 0) {
            setPersonParticipants(mappedPersons)
            filledCount += 1
          } else {
            const existingIds = new Set(
              personParticipants.map((row) => row.personId),
            )
            const freshPersons = mappedPersons.filter(
              (row) => !existingIds.has(row.personId),
            )
            if (freshPersons.length > 0) {
              setPersonParticipants([...personParticipants, ...freshPersons])
              filledCount += 1
            }
          }
        }
      }

      // 미등록 인물 후보 보존!
      setUnmatchedPersons(res.unmatchedPersons ?? [])

      // 군부대 매칭 + 미등록 군부대 후보 보존
      if (res.militaryUnits && res.militaryUnits.length > 0) {
        const mappedUnits: DeployedUnitDraft[] = res.militaryUnits.map(
          (unitItem: EventFormAssistMilitaryUnit) => {
            const inferredSide: EventAssistSideSlot = isValidSideSlot(
              unitItem.side,
            )
              ? unitItem.side
              : (unitItem.historicalCountryId
                  ? countrySideByUid.get(`hc-${unitItem.historicalCountryId}`)
                  : unitItem.countryId
                    ? countrySideByUid.get(`c-${unitItem.countryId}`)
                    : undefined) ?? 'A'
            return {
              militaryUnitId: unitItem.militaryUnitId,
              name: unitItem.name,
              countryName: unitItem.countryName,
              role: unitItem.role,
              note: unitItem.note,
              sideSlot: inferredSide,
            }
          },
        )
        setDeployedUnits((prev) => {
          if (shouldOverwrite || prev.length === 0) return mappedUnits
          const seenUnitIds = new Set(prev.map((row) => row.militaryUnitId))
          return [
            ...prev,
            ...mappedUnits.filter((row) => !seenUnitIds.has(row.militaryUnitId)),
          ]
        })
      }
      setUnmatchedUnits(res.unmatchedMilitaryUnits ?? [])

      // 연관 인과 사건 초안 보존
      if (!isEdit && res.relatedEvents && res.relatedEvents.length > 0) {
        setRelatedEventsDraft(res.relatedEvents)
      }

      // 조약 초안 보존
      if (!isEdit && res.treaty && res.treaty.mode !== 'none') {
        setTreatyDraft(res.treaty)
      }

      if (introStageOpen) {
        setIntroStageOpen(false)
      }

      const unmatchedTotal =
        pendingUnmatchedCountries.length +
        (res.unmatchedPersons?.length ?? 0) +
        (res.unmatchedMilitaryUnits?.length ?? 0)
      const sec = (res.latencyMs / 1000).toFixed(1)
      setAiSummaryNote(
        `${filledCount}개 항목 자동 채움 완료 (${res.modelName} · ${sec}초)${
          unmatchedTotal > 0 ? ` · 미등록 후보 ${unmatchedTotal}건 발견` : ''
        }`,
      )
      setDirty(true)
      haptics.success()

      if (res.fallbackNotice) {
        Alert.alert('AI 모델 안내', res.fallbackNotice)
      }
    } catch (err) {
      haptics.error()
      Alert.alert('AI 초안 생성 실패', formatErrorMessage(err))
    } finally {
      setAiLoading(false)
    }
  }

  const handleUndoAi = () => {
    if (!aiUndoSnapshot) return
    setTitle(aiUndoSnapshot.title)
    setSubtitle(aiUndoSnapshot.subtitle)
    setOriginalTitle(aiUndoSnapshot.originalTitle)
    setKind(aiUndoSnapshot.kind)
    setDomain(aiUndoSnapshot.domain)
    setEventType(aiUndoSnapshot.eventType)
    setParentEventId(aiUndoSnapshot.parentEventId)
    setStartField(aiUndoSnapshot.startField)
    setEndField(aiUndoSnapshot.endField)
    setLocation(aiUndoSnapshot.location)
    setLocationNote(aiUndoSnapshot.locationNote)
    setLocationLatitude(aiUndoSnapshot.locationLatitude)
    setLocationLongitude(aiUndoSnapshot.locationLongitude)
    setDescription(aiUndoSnapshot.description)
    setKeywords(aiUndoSnapshot.keywords)
    setCountryParticipants(aiUndoSnapshot.countryParticipants)
    setPersonParticipants(aiUndoSnapshot.personParticipants)
    setSidesDraft(aiUndoSnapshot.sidesDraft)
    setDeployedUnits(aiUndoSnapshot.deployedUnits)
    setRelatedEventsDraft(aiUndoSnapshot.relatedEventsDraft)
    setTreatyDraft(aiUndoSnapshot.treatyDraft)
    setUnmatchedCountries([])
    setUnmatchedPersons([])
    setUnmatchedUnits([])
    setAiUndoSnapshot(null)
    setAiSummaryNote('이전 값으로 복원되었습니다.')
    haptics.selection()
  }

  const handleBatchCreateAllUnmatched = async (): Promise<boolean> => {
    if (batchProgress) return false
    const total =
      unmatchedCountries.length +
      unmatchedPersons.length +
      unmatchedUnits.length
    if (total === 0) return true

    haptics.medium()
    setBatchProgress({ done: 0, total })
    try {
      const result = await batchCreateEventAiCandidates({
        eventTitle: title,
        unmatchedCountries,
        unmatchedPersons,
        unmatchedUnits,
        resolveFallbackCountryForSlot,
        onProgress: (done, countTotal) =>
          setBatchProgress({ done, total: countTotal }),
        onCountryCreated: (cand, created) => {
          const uid = `hc-${created.id}`
          setCountryParticipants((prev) =>
            prev.some((row) => row.uid === uid)
              ? prev
              : [
                  ...prev,
                  {
                    uid,
                    isHistorical: true,
                    id: created.id,
                    name: created.name,
                    role: cand.role || 'PARTICIPANT',
                    roleDescription: cand.roleDescription ?? '',
                    sideSlot: isValidSideSlot(cand.side) ? cand.side : null,
                  },
                ],
          )
          setUnmatchedCountries((prev) =>
            prev.filter((item) => item.name !== cand.name),
          )
        },
        onPersonCreated: (cand, created) => {
          setPersonParticipants((prev) =>
            prev.some((row) => row.personId === created.personId)
              ? prev
              : [
                  ...prev,
                  {
                    personId: created.personId,
                    name: created.displayName,
                    role: cand.role ?? '',
                    note: cand.note ?? '',
                    countryId: created.countryId,
                    historicalCountryId: created.historicalCountryId,
                    sideSlot: isValidSideSlot(cand.side) ? cand.side : null,
                  },
                ],
          )
          setUnmatchedPersons((prev) =>
            prev.filter((item) => item.name !== cand.name),
          )
        },
        onUnitCreated: (cand, created) => {
          setDeployedUnits((prev) =>
            prev.some((row) => row.militaryUnitId === created.militaryUnitId)
              ? prev
              : [
                  ...prev,
                  {
                    militaryUnitId: created.militaryUnitId,
                    name: created.name,
                    countryName: cand.countryName,
                    role: cand.role,
                    note: cand.note,
                    sideSlot: isValidSideSlot(cand.side) ? cand.side : 'A',
                  },
                ],
          )
          setUnmatchedUnits((prev) =>
            prev.filter((item) => item.name !== cand.name),
          )
        },
      })

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: qk.historicalCountries.all,
        }),
        queryClient.invalidateQueries({ queryKey: qk.persons.all }),
      ])
      setDirty(true)
      haptics.success()

      if (result.failedCount > 0) {
        Alert.alert(
          '일부 후보 생성 안내',
          `${result.createdCount}건 생성·연결 완료, ${result.failedCount}건은 추가 정보가 필요해 건너뛰었습니다.`,
        )
      }
      return true
    } catch (err) {
      haptics.error()
      Alert.alert('일괄 생성 실패', formatErrorMessage(err))
      return false
    } finally {
      setBatchProgress(null)
    }
  }

  const handleSingleCreateCountry = async (
    candidate: EventFormAssistParticipant,
  ) => {
    const key = `country:${candidate.name}`
    if (creatingCandidateKey) return
    setCreatingCandidateKey(key)
    try {
      const created = await quickCreateHistoricalCountryFromAi({
        candidate,
        eventTitle: title,
      })
      const uid = `hc-${created.id}`
      setCountryParticipants((prev) =>
        prev.some((row) => row.uid === uid)
          ? prev
          : [
              ...prev,
              {
                uid,
                isHistorical: true,
                id: created.id,
                name: created.name,
                role: candidate.role || 'PARTICIPANT',
                roleDescription: candidate.roleDescription ?? '',
                sideSlot: isValidSideSlot(candidate.side)
                  ? candidate.side
                  : null,
              },
            ],
      )
      setUnmatchedCountries((prev) =>
        prev.filter((item) => item.name !== candidate.name),
      )
      await queryClient.invalidateQueries({
        queryKey: qk.historicalCountries.all,
      })
      setDirty(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('역사국가 생성 실패', formatErrorMessage(err))
    } finally {
      setCreatingCandidateKey(null)
    }
  }

  const handleSingleCreatePerson = async (
    candidate: EventFormAssistUnmatchedPerson,
  ) => {
    const key = `person:${candidate.name}`
    if (creatingCandidateKey) return
    setCreatingCandidateKey(key)
    try {
      const created = await quickCreatePersonFromAi({
        candidate,
        eventTitle: title,
        fallbackCountry: resolveFallbackCountryForSlot(candidate.side),
      })
      setPersonParticipants((prev) =>
        prev.some((row) => row.personId === created.personId)
          ? prev
          : [
              ...prev,
              {
                personId: created.personId,
                name: created.displayName,
                role: candidate.role ?? '',
                note: candidate.note ?? '',
                countryId: created.countryId,
                historicalCountryId: created.historicalCountryId,
                sideSlot: isValidSideSlot(candidate.side)
                  ? candidate.side
                  : null,
              },
            ],
      )
      setUnmatchedPersons((prev) =>
        prev.filter((item) => item.name !== candidate.name),
      )
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      setDirty(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('인물 AI 생성 실패', formatErrorMessage(err))
    } finally {
      setCreatingCandidateKey(null)
    }
  }

  const handleSingleCreateUnit = async (
    candidate: EventFormAssistUnmatchedMilitaryUnit,
  ) => {
    const key = `unit:${candidate.name}`
    if (creatingCandidateKey) return
    const fallbackCountry = resolveFallbackCountryForSlot(candidate.side)
    if (
      !candidate.matchedCountryId &&
      !candidate.matchedHistoricalCountryId &&
      !fallbackCountry
    ) {
      Alert.alert(
        '소속 국가 필요',
        '먼저 참여 국가를 추가하거나 생성한 뒤 군부대를 생성해 주세요.',
      )
      return
    }
    setCreatingCandidateKey(key)
    try {
      const created = await quickCreateMilitaryUnitFromAi({
        candidate,
        fallbackCountry,
      })
      setDeployedUnits((prev) =>
        prev.some((row) => row.militaryUnitId === created.militaryUnitId)
          ? prev
          : [
              ...prev,
              {
                militaryUnitId: created.militaryUnitId,
                name: created.name,
                countryName: candidate.countryName,
                role: candidate.role,
                note: candidate.note,
                sideSlot: isValidSideSlot(candidate.side)
                  ? candidate.side
                  : 'A',
              },
            ],
      )
      setUnmatchedUnits((prev) =>
        prev.filter((item) => item.name !== candidate.name),
      )
      setDirty(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('군부대 생성 실패', formatErrorMessage(err))
    } finally {
      setCreatingCandidateKey(null)
    }
  }

  const handleResetForm = () => {
    Alert.alert('입력 초기화', '작성 중인 내용을 모두 비우시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '초기화',
        style: 'destructive',
        onPress: () => {
          setCoverUrl(null)
          setTitle('')
          setSubtitle('')
          setOriginalTitle('')
          setKind('SINGLE')
          setEventType(null)
          setParentEventId(null)
          setStartField({ era: 'AD', year: '', month: '', day: '' })
          setStartDateOriginal('')
          setEndField({ era: 'AD', year: '', month: '', day: '' })
          setLocation('')
          setLocationNote('')
          setLocationLatitude(null)
          setLocationLongitude(null)
          setDescription('')
          setBackground('')
          setAftermath('')
          setSections([])
          setKeywords([])
          setCountryParticipants([])
          setPersonParticipants([])
          setSidesDraft([])
          setDeployedUnits([])
          setRelatedEventsDraft([])
          setTreatyDraft({ mode: 'none' })
          setUnmatchedCountries([])
          setUnmatchedPersons([])
          setUnmatchedUnits([])
          setAiSummaryNote(null)
          setAiUndoSnapshot(null)
          setDirty(false)
          haptics.warning()
        },
      },
    ])
  }

  const displayedTypeKeys = useMemo(() => {
    if (showAllTypes) return Object.keys(EVENT_TYPE_LABELS)
    const rec = DOMAIN_RECOMMENDED_TYPES[domain] ?? []
    if (eventType && !rec.includes(eventType)) {
      return [eventType, ...rec]
    }
    return rec
  }, [domain, showAllTypes, eventType])

  const modernOptions: PickerOption[] = useMemo(
    () =>
      (countriesQuery.data ?? []).map((countryRow) => ({
        id: countryRow.id,
        label: countryRow.name,
        subtitle: countryRow.capital
          ? `수도 ${countryRow.capital}`
          : countryRow.fullName,
        emoji: countryRow.flagEmoji,
      })),
    [countriesQuery.data],
  )

  const histOptions: PickerOption[] = useMemo(
    () =>
      (histCountriesQuery.data ?? []).map((histRow) => ({
        id: histRow.id,
        label: histRow.name,
        subtitle: histRow.enName,
      })),
    [histCountriesQuery.data],
  )

  const personOptions: PickerOption[] = useMemo(
    () =>
      (personSearchQuery.data ?? []).map((personRow) => ({
        id: personRow.id,
        label: formatPersonDisplayName(personRow),
        subtitle: formatPersonLifespan(personRow),
        imageUrl: personRow.profileImageUrl,
      })),
    [personSearchQuery.data],
  )

  const parentOptions: PickerOption[] = useMemo(
    () =>
      (parentCandidatesQuery.data ?? [])
        .filter((evRow) => evRow.id !== editId)
        .map((evRow) => ({
          id: evRow.id,
          label: evRow.title,
          subtitle: evRow.subtitle,
          badge: EVENT_DOMAINS[evRow.domain]?.label,
        })),
    [parentCandidatesQuery.data, editId],
  )

  const parentLabel = useMemo(() => {
    if (!parentEventId) return '최상위 사건 (없음)'
    const found =
      parentCandidatesQuery.data?.find((evRow) => evRow.id === parentEventId)
        ?.title || detailQuery.data?.parentEvent?.title
    return found ?? '선택된 상위 사건'
  }, [parentEventId, parentCandidatesQuery.data, detailQuery.data])

  const handlePickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) {
      Alert.alert('권한 필요', '사진 보관함 접근 권한을 허용해 주세요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    })
    if (result.canceled || !result.assets[0]) return
    const asset = result.assets[0]
    setUploadingCover(true)
    try {
      const uploaded = await uploadApi.image({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        category: 'events',
      })
      setCoverUrl(uploaded.url)
      setDirty(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('업로드 실패', formatErrorMessage(err))
    } finally {
      setUploadingCover(false)
    }
  }

  const addKeyword = () => {
    const kw = keywordDraft.trim().replace(/^#/, '')
    if (!kw) return
    if (!keywords.includes(kw)) {
      setKeywords((prev) => [...prev, kw])
      setDirty(true)
    }
    setKeywordDraft('')
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) {
        throw new Error('사건명(필수)을 입력해 주세요.')
      }

      const builtStart = buildEventIsoString({
        era: startField.era,
        yearText: startField.year,
        monthText: startField.month,
        dayText: startField.day,
      })

      const builtEnd = buildEventIsoString({
        era: endField.era,
        yearText: endField.year,
        monthText: endField.month,
        dayText: endField.day,
      })

      const origEv = detailQuery.data
      const resolvedDescription = isEdit
        ? (preserveRichHtmlIfUnchanged(origEv?.description, description) ??
          undefined)
        : description.trim() || undefined
      const resolvedBackground = isEdit
        ? (preserveRichHtmlIfUnchanged(origEv?.background, background) ??
          undefined)
        : background.trim() || undefined
      const resolvedAftermath = isEdit
        ? (preserveRichHtmlIfUnchanged(origEv?.aftermath, aftermath) ??
          undefined)
        : aftermath.trim() || undefined

      const preservedImages = (() => {
        if (!coverUrl) return undefined
        if (isEdit && origEv?.eventImages && origEv.eventImages.length > 1) {
          const rest = origEv.eventImages
            .filter((img) => img.imageUrl !== coverUrl)
            .map((img, idx) => ({
              imageUrl: img.imageUrl,
              caption: img.caption ?? undefined,
              source: img.source ?? undefined,
              isPrimary: false,
              order: idx + 1,
            }))
          return [
            { imageUrl: coverUrl, isPrimary: true, order: 0 },
            ...rest,
          ]
        }
        return [{ imageUrl: coverUrl, isPrimary: true, order: 0 }]
      })()

      const payload: CreateEventPayload = {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        originalTitle: originalTitle.trim() || null,
        kind,
        domain,
        type: eventType,
        parentEventId: parentEventId || null,
        startDate: builtStart.iso,
        startDatePrecision: builtStart.precision,
        startDateOriginal: startDateOriginal.trim() || null,
        endDate: builtEnd.iso,
        endDatePrecision: builtEnd.precision,
        location: location.trim() || undefined,
        locationNote: locationNote.trim() || null,
        locationLatitude: locationLatitude ?? undefined,
        locationLongitude: locationLongitude ?? undefined,
        description: resolvedDescription,
        background: resolvedBackground,
        aftermath: resolvedAftermath,
        keywords,
        eventImages: preservedImages,
        eventSections: sections
          .filter((secRow) => secRow.title.trim() || secRow.content.trim())
          .map((secRow, idx) => {
            const origSec =
              isEdit && secRow.id
                ? origEv?.eventSections?.find(
                    (existingSec) => existingSec.id === secRow.id,
                  )
                : undefined
            return {
              id: secRow.id,
              title: secRow.title.trim() || `단락 ${idx + 1}`,
              content:
                (origSec
                  ? preserveRichHtmlIfUnchanged(origSec.content, secRow.content)
                  : secRow.content.trim()) ?? '',
              order: idx,
            }
          }),
        relatedCountries: countryParticipants.map((cp) => ({
          countryId: cp.isHistorical ? undefined : cp.id,
          historicalCountryId: cp.isHistorical ? cp.id : undefined,
          role: cp.role,
          roleDescription: cp.roleDescription.trim() || null,
        })),
        relatedPersons: personParticipants.map((pp) => ({
          personId: pp.personId,
          role: pp.role.trim() || undefined,
          note: pp.note.trim() || undefined,
          countryId: pp.countryId ?? undefined,
          historicalCountryId: pp.historicalCountryId ?? undefined,
        })),
      }

      const saved =
        isEdit && editId
          ? await eventsApi.update(editId, payload)
          : await eventsApi.create(payload)

      // 진영(Sides) 및 참여 주체 진영 배정 + 투입 군부대 동기화
      const activeSides = sidesDraft.filter((sd) => sd.name.trim().length > 0)
      if (activeSides.length >= 2 || deployedUnits.length > 0) {
        const sidesToSync: SideSlotDraft[] =
          activeSides.length >= 2
            ? activeSides
            : [
                { slot: 'A', name: '1진영 (A)', outcome: null },
                { slot: 'B', name: '2진영 (B)', outcome: null },
              ]
        try {
          const syncedSides = await eventsApi.syncSides(
            saved.id,
            sidesToSync.map((sd, idx) => ({
              name: sd.name.trim(),
              level: 'COALITION',
              color: SIDE_COLORS[idx] ?? SIDE_COLORS[0],
              outcome: sd.outcome ?? undefined,
            })),
          )
          const slotToSideId = new Map<EventAssistSideSlot, string>()
          sidesToSync.forEach((sd, idx) => {
            const sideId = syncedSides[idx]?.id
            if (sideId) slotToSideId.set(sd.slot, sideId)
          })

          const hasCountrySide = countryParticipants.some((cp) =>
            Boolean(cp.sideSlot && slotToSideId.has(cp.sideSlot)),
          )
          const hasPersonSide = personParticipants.some((pp) =>
            Boolean(pp.sideSlot && slotToSideId.has(pp.sideSlot)),
          )

          if (hasCountrySide || hasPersonSide) {
            await eventsApi.update(saved.id, {
              ...(hasCountrySide
                ? {
                    relatedCountries: countryParticipants.map((cp) => ({
                      countryId: cp.isHistorical ? undefined : cp.id,
                      historicalCountryId: cp.isHistorical ? cp.id : undefined,
                      role: cp.role,
                      roleDescription: cp.roleDescription.trim() || null,
                      sideId: cp.sideSlot
                        ? (slotToSideId.get(cp.sideSlot) ?? null)
                        : null,
                    })),
                  }
                : {}),
              ...(hasPersonSide
                ? {
                    relatedPersons: personParticipants.map((pp) => ({
                      personId: pp.personId,
                      role: pp.role.trim() || undefined,
                      note: pp.note.trim() || undefined,
                      countryId: pp.countryId ?? undefined,
                      historicalCountryId: pp.historicalCountryId ?? undefined,
                      sideId: pp.sideSlot
                        ? (slotToSideId.get(pp.sideSlot) ?? null)
                        : null,
                    })),
                  }
                : {}),
            })
          }

          if (!isEdit && deployedUnits.length > 0) {
            for (const [unitIdx, unitDraft] of deployedUnits.entries()) {
              const targetSideId =
                slotToSideId.get(unitDraft.sideSlot) ?? syncedSides[0]?.id
              if (!targetSideId) continue
              await eventsApi
                .addSideUnit(saved.id, targetSideId, {
                  militaryUnitId: unitDraft.militaryUnitId,
                  role: unitDraft.role ?? undefined,
                  note: unitDraft.note ?? undefined,
                  order: unitIdx,
                })
                .catch(() => undefined)
            }
          }
        } catch {
          // 진영 부가 저장 실패 시 본 사건 저장은 유지
        }
      }

      // 신규 생성 시 AI가 찾은 연관 인과 사건 및 조약 자동 연결
      if (!isEdit) {
        if (relatedEventsDraft.length > 0) {
          for (const relItem of relatedEventsDraft) {
            if (relItem.relatedEventId === parentEventId) continue
            await eventsApi
              .createRelation(saved.id, {
                relatedEventId: relItem.relatedEventId,
                relationType: relItem.relationType,
                direction: relItem.direction,
                description: relItem.description || null,
              })
              .catch(() => undefined)
          }
        }

        if (treatyDraft.mode === 'link') {
          await treatiesApi
            .linkEvent(treatyDraft.treatyId, {
              eventId: saved.id,
              linkType: 'SIGNING',
            })
            .catch(() => undefined)
        } else if (treatyDraft.mode === 'create' && treatyDraft.name.trim()) {
          await treatiesApi
            .create({
              name: treatyDraft.name.trim(),
              signDate: builtStart.iso || new Date().toISOString(),
              location: location.trim() || null,
              summary: treatyDraft.summary?.trim() || null,
              signatories: countryParticipants.map((cp) => ({
                countryId: cp.isHistorical ? null : cp.id,
                historicalCountryId: cp.isHistorical ? cp.id : null,
                participationType: 'PARTY',
              })),
            })
            .then((createdTreaty) =>
              treatiesApi.linkEvent(createdTreaty.id, {
                eventId: saved.id,
                linkType: 'SIGNING',
              }),
            )
            .catch(() => undefined)
        }
      }

      return saved
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      if (isEdit) {
        nav.back()
      } else {
        nav.back()
        setTimeout(() => nav.toEventDetail(saved.id), 80)
      }
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('사건 저장 실패', formatErrorMessage(err))
    },
  })

  const handleSubmitPress = () => {
    if (!title.trim()) {
      Alert.alert('필수 입력', '사건명을 입력해 주세요.')
      return
    }
    const pendingCount =
      unmatchedCountries.length +
      unmatchedPersons.length +
      unmatchedUnits.length
    if (!isEdit && pendingCount > 0) {
      Alert.alert(
        `미등록 후보 ${pendingCount}건 남음`,
        'AI가 찾은 인물·국가·군부대 후보가 아직 생성되지 않았습니다. 함께 AI로 생성해 사건에 연결하고 등록할까요?',
        [
          { text: '취소', style: 'cancel' },
          {
            text: '현재 항목만 등록',
            onPress: () => saveMutation.mutate(),
          },
          {
            text: '함께 생성 후 등록',
            onPress: () => {
              void (async () => {
                const ok = await handleBatchCreateAllUnmatched()
                if (ok) saveMutation.mutate()
              })()
            },
          },
        ],
      )
      return
    }
    saveMutation.mutate()
  }

  const handleClose = () => {
    if (!dirty) {
      nav.back()
      return
    }
    Alert.alert('작성 중인 내용', '저장하지 않고 창을 닫으시겠습니까?', [
      { text: '계속 작성', style: 'cancel' },
      { text: '닫기', style: 'destructive', onPress: () => nav.back() },
    ])
  }

  if (isEdit && detailQuery.isLoading) {
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: colors.bg.canvas }]}
      >
        <ScreenHeader title="사건 수정" backIcon="close" onBack={handleClose} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  const resolvedCover = resolveImageUrl(coverUrl)
  const showBasic = sectionTab === 'all' || sectionTab === 'basic'
  const showParticipants =
    sectionTab === 'all' || sectionTab === 'participants'
  const showContext = sectionTab === 'all' || sectionTab === 'context'
  const totalUnmatchedCount =
    unmatchedCountries.length + unmatchedPersons.length + unmatchedUnits.length
  const activeSlotOptions =
    sidesDraft.length >= 2
      ? sidesDraft.map((sd) => sd.slot)
      : (['A', 'B'] as EventAssistSideSlot[])

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={
          isEdit
            ? '사건 기록 수정'
            : introStageOpen
              ? '어떤 분야의 사건인가요?'
              : '새 사건 등록'
        }
        backIcon="close"
        onBack={handleClose}
        right={
          <AiAssistHeaderButton
            active={aiPanelOpen}
            loading={aiLoading}
            onPress={() => {
              setIntroStageOpen(false)
              setAiPanelOpen((prev) => !prev)
            }}
          />
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {introStageOpen ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable
              onPress={() => {
                haptics.medium()
                setIntroStageOpen(false)
                setAiPanelOpen(true)
              }}
              style={[
                styles.aiQuickStartBanner,
                {
                  backgroundColor: colors.brand.primarySoft,
                  borderColor: colors.brand.primaryBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.aiBannerIcon,
                  { backgroundColor: colors.brand.primary },
                ]}
              >
                <Ionicons name="flash" size={16} color="#FFFFFF" />
              </View>
              <View style={styles.flex}>
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  AI 초안 도우미로 바로 채우기
                </Text>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.secondary, marginTop: 2 },
                  ]}
                >
                  사건명만 넣어도 연대·참여국·진영·핵심 인물·행적까지 자동 구성합니다
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.brand.primary}
              />
            </Pressable>

            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              또는 기록할 사건의 1단계 분야를 선택하세요
            </Text>

            <View style={styles.domainIntroGrid}>
              {EVENT_DOMAIN_ORDER.map((domKey) => {
                const def = EVENT_DOMAINS[domKey]
                const barColor = getDomainBarColor(domKey, scheme)
                const selected = domain === domKey
                return (
                  <Pressable
                    key={domKey}
                    onPress={() => {
                      haptics.selection()
                      setDomain(domKey)
                      setEventType(null)
                    }}
                    style={[
                      styles.domainIntroCard,
                      {
                        backgroundColor: selected
                          ? scheme === 'dark'
                            ? def.darkBg
                            : def.lightBg
                          : colors.bg.elevated,
                        borderColor: selected ? barColor : colors.border.default,
                      },
                    ]}
                  >
                    <View style={styles.domainIntroHeader}>
                      <View
                        style={[styles.dotLg, { backgroundColor: barColor }]}
                      />
                      <Text
                        style={[
                          Typography.titleMd,
                          { color: colors.text.primary, fontWeight: '700' },
                        ]}
                      >
                        {def.label}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[
                        Typography.micro,
                        { color: colors.text.muted, fontWeight: '400' },
                      ]}
                    >
                      {def.tagline}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <SectionCard
              title={`${EVENT_DOMAINS[domain].label} › 세부 유형 선택 (선택)`}
            >
              <View style={styles.chipWrap}>
                {(DOMAIN_RECOMMENDED_TYPES[domain] ?? []).map((typeKey) => (
                  <Pressable
                    key={typeKey}
                    onPress={() => {
                      haptics.light()
                      setEventType(typeKey)
                      setIntroStageOpen(false)
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: colors.bg.cardHover,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    <Text
                      style={[Typography.caption, { color: colors.text.primary }]}
                    >
                      {EVENT_TYPE_LABELS[typeKey] ?? typeKey}
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={12}
                      color={colors.text.muted}
                    />
                  </Pressable>
                ))}
              </View>
            </SectionCard>
          </ScrollView>
        ) : (
          <>
            <View
              style={[
                styles.subNavStrip,
                {
                  backgroundColor: colors.bg.canvas,
                  borderBottomColor: colors.border.hairline,
                },
              ]}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subNavScroll}
              >
                {!isEdit ? (
                  <Pressable
                    onPress={() => {
                      haptics.selection()
                      setIntroStageOpen(true)
                    }}
                    style={styles.domainSwitchTrigger}
                  >
                    <DomainBadge domain={domain} type={eventType} />
                  </Pressable>
                ) : null}

                {(
                  [
                    { key: 'all', label: '전체' },
                    { key: 'basic', label: '기본 정보' },
                    {
                      key: 'participants',
                      label: `참여·진영 (${
                        countryParticipants.length +
                        personParticipants.length +
                        totalUnmatchedCount
                      })`,
                    },
                    { key: 'context', label: '서술·맥락' },
                  ] as const
                ).map((tab) => {
                  const active = sectionTab === tab.key
                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => {
                        haptics.selection()
                        setSectionTab(tab.key)
                      }}
                      style={[
                        styles.subNavTab,
                        {
                          backgroundColor: active
                            ? colors.brand.primarySoft
                            : 'transparent',
                          borderColor: active
                            ? colors.brand.primaryBorder
                            : colors.border.default,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.micro,
                          {
                            color: active
                              ? colors.brand.primary
                              : colors.text.secondary,
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            </View>

            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
            >
              <AiFormAssistPanel
                visible={aiPanelOpen}
                loading={aiLoading}
                seedText={title}
                overwriteExisting={aiOverwrite}
                onOverwriteChange={setAiOverwrite}
                onRun={(promptText, modelId) =>
                  void runEventAiAssist(promptText, modelId)
                }
                onClose={() => setAiPanelOpen(false)}
                lastSummaryNote={aiSummaryNote}
                onUndo={aiUndoSnapshot ? handleUndoAi : undefined}
              />

              {/* AI가 찾은 미등록 후보 (국가 · 인물 · 군부대) 원클릭 생성 카드 — 4면 1px 플랫 보더 준수 */}
              {totalUnmatchedCount > 0 ? (
                <SectionCard
                  title="AI가 찾은 미등록 후보"
                  count={totalUnmatchedCount}
                  rightAction={
                    <Pressable
                      disabled={Boolean(batchProgress || creatingCandidateKey)}
                      onPress={() => void handleBatchCreateAllUnmatched()}
                      style={[
                        styles.batchCreateBtn,
                        {
                          backgroundColor: colors.brand.primary,
                          opacity:
                            batchProgress || creatingCandidateKey ? 0.6 : 1,
                        },
                      ]}
                    >
                      {batchProgress ? (
                        <>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                          <Text style={styles.batchCreateBtnText}>
                            생성 중 {batchProgress.done}/{batchProgress.total}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Ionicons name="sparkles" size={12} color="#FFFFFF" />
                          <Text style={styles.batchCreateBtnText}>
                            전체 AI 생성·연결
                          </Text>
                        </>
                      )}
                    </Pressable>
                  }
                >
                  <View style={styles.formStack}>
                    <Text
                      style={[
                        Typography.caption,
                        { color: colors.text.secondary },
                      ]}
                    >
                      아카이브에 아직 등재되지 않은 핵심 인물·역사국가·군부대입니다. 한 번에 AI로 약력·생몰·연대를 채워 생성하고 본 사건에 즉시 연결합니다.
                    </Text>

                    {/* 미등록 국가 후보 */}
                    {unmatchedCountries.map((countryCand) => {
                      const rowBusy =
                        creatingCandidateKey === `country:${countryCand.name}`
                      return (
                        <View
                          key={`uc-${countryCand.name}`}
                          style={[
                            styles.candidateCard,
                            {
                              backgroundColor: colors.bg.subtle,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <View style={styles.candidateTitleRow}>
                              <View
                                style={[
                                  styles.kindBadge,
                                  { backgroundColor: colors.brand.primarySoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.brand.primary },
                                  ]}
                                >
                                  국가{countryCand.side ? ` · ${countryCand.side}진영` : ''}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {countryCand.name}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() =>
                                setUnmatchedCountries((prev) =>
                                  prev.filter(
                                    (item) => item.name !== countryCand.name,
                                  ),
                                )
                              }
                              hitSlop={8}
                            >
                              <Ionicons
                                name="close"
                                size={16}
                                color={colors.text.muted}
                              />
                            </Pressable>
                          </View>

                          {countryCand.roleDescription ? (
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.text.secondary },
                              ]}
                            >
                              {countryCand.roleDescription}
                            </Text>
                          ) : null}

                          {countryCand.possibleMatches &&
                          countryCand.possibleMatches.length > 0 ? (
                            <View style={styles.chipWrap}>
                              {countryCand.possibleMatches.map((matchItem) => (
                                <Pressable
                                  key={matchItem.id}
                                  onPress={() => {
                                    const uid = matchItem.isHistorical
                                      ? `hc-${matchItem.id}`
                                      : `c-${matchItem.id}`
                                    setCountryParticipants((prev) =>
                                      prev.some((row) => row.uid === uid)
                                        ? prev
                                        : [
                                            ...prev,
                                            {
                                              uid,
                                              isHistorical:
                                                matchItem.isHistorical,
                                              id: matchItem.id,
                                              name: matchItem.name,
                                              role:
                                                countryCand.role ||
                                                'PARTICIPANT',
                                              roleDescription:
                                                countryCand.roleDescription ??
                                                '',
                                              sideSlot: isValidSideSlot(
                                                countryCand.side,
                                              )
                                                ? countryCand.side
                                                : null,
                                            },
                                          ],
                                    )
                                    setUnmatchedCountries((prev) =>
                                      prev.filter(
                                        (item) =>
                                          item.name !== countryCand.name,
                                      ),
                                    )
                                    setDirty(true)
                                    haptics.selection()
                                  }}
                                  style={[
                                    styles.chip,
                                    {
                                      backgroundColor: colors.bg.elevated,
                                      borderColor: colors.brand.primaryBorder,
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name="link-outline"
                                    size={12}
                                    color={colors.brand.primary}
                                  />
                                  <Text
                                    style={[
                                      Typography.micro,
                                      { color: colors.brand.primary },
                                    ]}
                                  >
                                    기존 「{matchItem.name}」 연결
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : null}

                          <Pressable
                            disabled={Boolean(rowBusy || batchProgress)}
                            onPress={() =>
                              void handleSingleCreateCountry(countryCand)
                            }
                            style={[
                              styles.singleCreateBtn,
                              {
                                backgroundColor: colors.bg.elevated,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            {rowBusy ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.brand.primary}
                              />
                            ) : (
                              <>
                                <Ionicons
                                  name="add-circle-outline"
                                  size={14}
                                  color={colors.brand.primary}
                                />
                                <Text
                                  style={[
                                    Typography.caption,
                                    {
                                      color: colors.brand.primary,
                                      fontWeight: '600',
                                    },
                                  ]}
                                >
                                  AI로 역사국가 생성 후 연결
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      )
                    })}

                    {/* 미등록 인물 후보 */}
                    {unmatchedPersons.map((personCand) => {
                      const rowBusy =
                        creatingCandidateKey === `person:${personCand.name}`
                      return (
                        <View
                          key={`up-${personCand.name}`}
                          style={[
                            styles.candidateCard,
                            {
                              backgroundColor: colors.bg.subtle,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <View style={styles.candidateTitleRow}>
                              <View
                                style={[
                                  styles.kindBadge,
                                  { backgroundColor: colors.brand.primarySoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.brand.primary },
                                  ]}
                                >
                                  인물{personCand.side ? ` · ${personCand.side}진영` : ''}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {personCand.name}
                                {personCand.originalName
                                  ? ` (${personCand.originalName})`
                                  : ''}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() =>
                                setUnmatchedPersons((prev) =>
                                  prev.filter(
                                    (item) => item.name !== personCand.name,
                                  ),
                                )
                              }
                              hitSlop={8}
                            >
                              <Ionicons
                                name="close"
                                size={16}
                                color={colors.text.muted}
                              />
                            </Pressable>
                          </View>

                          {personCand.role ? (
                            <Text
                              style={[
                                Typography.caption,
                                {
                                  color: colors.text.primary,
                                  fontWeight: '600',
                                },
                              ]}
                            >
                              역할: {personCand.role}
                            </Text>
                          ) : null}

                          {personCand.note ? (
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.text.secondary },
                              ]}
                            >
                              {personCand.note}
                            </Text>
                          ) : null}

                          {personCand.possibleMatches &&
                          personCand.possibleMatches.length > 0 ? (
                            <View style={styles.chipWrap}>
                              {personCand.possibleMatches.map((matchPerson) => (
                                <Pressable
                                  key={matchPerson.personId}
                                  onPress={() => {
                                    setPersonParticipants((prev) =>
                                      prev.some(
                                        (row) =>
                                          row.personId === matchPerson.personId,
                                      )
                                        ? prev
                                        : [
                                            ...prev,
                                            {
                                              personId: matchPerson.personId,
                                              name: matchPerson.name,
                                              role: personCand.role ?? '',
                                              note: personCand.note ?? '',
                                              countryId: matchPerson.countryId,
                                              historicalCountryId:
                                                matchPerson.historicalCountryId,
                                              sideSlot: isValidSideSlot(
                                                personCand.side,
                                              )
                                                ? personCand.side
                                                : null,
                                            },
                                          ],
                                    )
                                    setUnmatchedPersons((prev) =>
                                      prev.filter(
                                        (item) => item.name !== personCand.name,
                                      ),
                                    )
                                    setDirty(true)
                                    haptics.selection()
                                  }}
                                  style={[
                                    styles.chip,
                                    {
                                      backgroundColor: colors.bg.elevated,
                                      borderColor: colors.brand.primaryBorder,
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name="link-outline"
                                    size={12}
                                    color={colors.brand.primary}
                                  />
                                  <Text
                                    style={[
                                      Typography.micro,
                                      { color: colors.brand.primary },
                                    ]}
                                  >
                                    기존 「{matchPerson.name}
                                    {matchPerson.lifeLabel
                                      ? ` · ${matchPerson.lifeLabel}`
                                      : ''}
                                    」 연결
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : null}

                          <Pressable
                            disabled={Boolean(rowBusy || batchProgress)}
                            onPress={() =>
                              void handleSingleCreatePerson(personCand)
                            }
                            style={[
                              styles.singleCreateBtn,
                              {
                                backgroundColor: colors.bg.elevated,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            {rowBusy ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.brand.primary}
                              />
                            ) : (
                              <>
                                <Ionicons
                                  name="person-add-outline"
                                  size={14}
                                  color={colors.brand.primary}
                                />
                                <Text
                                  style={[
                                    Typography.caption,
                                    {
                                      color: colors.brand.primary,
                                      fontWeight: '600',
                                    },
                                  ]}
                                >
                                  AI로 인물 생성 후 사건에 추가
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      )
                    })}

                    {/* 미등록 군부대 후보 */}
                    {unmatchedUnits.map((unitCand) => {
                      const rowBusy =
                        creatingCandidateKey === `unit:${unitCand.name}`
                      return (
                        <View
                          key={`uu-${unitCand.name}`}
                          style={[
                            styles.candidateCard,
                            {
                              backgroundColor: colors.bg.subtle,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <View style={styles.candidateTitleRow}>
                              <View
                                style={[
                                  styles.kindBadge,
                                  { backgroundColor: colors.brand.primarySoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.micro,
                                    { color: colors.brand.primary },
                                  ]}
                                >
                                  군부대{unitCand.side ? ` · ${unitCand.side}진영` : ''}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {unitCand.name}
                                {unitCand.countryName
                                  ? ` (${unitCand.countryName})`
                                  : ''}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() =>
                                setUnmatchedUnits((prev) =>
                                  prev.filter(
                                    (item) => item.name !== unitCand.name,
                                  ),
                                )
                              }
                              hitSlop={8}
                            >
                              <Ionicons
                                name="close"
                                size={16}
                                color={colors.text.muted}
                              />
                            </Pressable>
                          </View>

                          {unitCand.note ? (
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.text.secondary },
                              ]}
                            >
                              {unitCand.note}
                            </Text>
                          ) : null}

                          <Pressable
                            disabled={Boolean(rowBusy || batchProgress)}
                            onPress={() =>
                              void handleSingleCreateUnit(unitCand)
                            }
                            style={[
                              styles.singleCreateBtn,
                              {
                                backgroundColor: colors.bg.elevated,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            {rowBusy ? (
                              <ActivityIndicator
                                size="small"
                                color={colors.brand.primary}
                              />
                            ) : (
                              <>
                                <Ionicons
                                  name="shield-outline"
                                  size={14}
                                  color={colors.brand.primary}
                                />
                                <Text
                                  style={[
                                    Typography.caption,
                                    {
                                      color: colors.brand.primary,
                                      fontWeight: '600',
                                    },
                                  ]}
                                >
                                  군부대 생성 후 진영에 투입
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      )
                    })}
                  </View>
                </SectionCard>
              ) : null}

              {showBasic ? (
                <>
                  <SectionCard title="기본 정보 · 분류">
                    <View style={styles.formStack}>
                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          사건명 (필수) *
                        </Text>
                        <TextInput
                          value={title}
                          onChangeText={(nextVal) => {
                            setTitle(nextVal)
                            setDirty(true)
                          }}
                          placeholder="예: 임진왜란, 베스트팔렌 조약, 살수대첩"
                          placeholderTextColor={colors.text.muted}
                          style={[
                            styles.input,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                            },
                          ]}
                        />

                        <AiInlineQuickFillButton
                          visible={!aiPanelOpen && title.trim().length >= 2}
                          loading={aiLoading}
                          subjectLabel={title.trim()}
                          onPress={() =>
                            void runEventAiAssist(title.trim(), undefined, {
                              keepExisting: true,
                            })
                          }
                        />
                      </View>

                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          부제 · 이칭 · 핵심 의의
                        </Text>
                        <TextInput
                          value={subtitle}
                          onChangeText={(nextVal) => {
                            setSubtitle(nextVal)
                            setDirty(true)
                          }}
                          placeholder="한 줄 요약 또는 작전명"
                          placeholderTextColor={colors.text.muted}
                          style={[
                            styles.input,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                            },
                          ]}
                        />
                      </View>

                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          원어·한자 사건명
                        </Text>
                        <TextInput
                          value={originalTitle}
                          onChangeText={(nextVal) => {
                            setOriginalTitle(nextVal)
                            setDirty(true)
                          }}
                          placeholder="예: 壬辰倭亂 / Peace of Westphalia"
                          placeholderTextColor={colors.text.muted}
                          style={[
                            styles.input,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                            },
                          ]}
                        />
                      </View>

                      <Text
                        style={[
                          Typography.caption,
                          { color: colors.text.secondary },
                        ]}
                      >
                        사건 구조
                      </Text>
                      <View style={styles.chipWrap}>
                        {(
                          [
                            { key: 'SINGLE', label: '단일 사건' },
                            {
                              key: 'COLLECTION',
                              label: '묶음 사건 (전쟁·연속사건)',
                            },
                          ] as const
                        ).map((kindOpt) => {
                          const active = kind === kindOpt.key
                          return (
                            <Pressable
                              key={kindOpt.key}
                              onPress={() => {
                                setKind(kindOpt.key)
                                setDirty(true)
                              }}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor: active
                                    ? colors.brand.primarySoft
                                    : colors.bg.cardHover,
                                  borderColor: active
                                    ? colors.brand.primary
                                    : colors.border.default,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.caption,
                                  {
                                    color: active
                                      ? colors.brand.primary
                                      : colors.text.secondary,
                                  },
                                ]}
                              >
                                {kindOpt.label}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>

                      <Text
                        style={[
                          Typography.caption,
                          { color: colors.text.secondary },
                        ]}
                      >
                        분야 (1단계)
                      </Text>
                      <View style={styles.chipWrap}>
                        {EVENT_DOMAIN_ORDER.map((domKey) => {
                          const def = EVENT_DOMAINS[domKey]
                          const barColor = getDomainBarColor(domKey, scheme)
                          const active = domain === domKey
                          return (
                            <Pressable
                              key={domKey}
                              onPress={() => {
                                haptics.selection()
                                setDomain(domKey)
                                setDirty(true)
                              }}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor: active
                                    ? scheme === 'dark'
                                      ? def.darkBg
                                      : def.lightBg
                                    : colors.bg.cardHover,
                                  borderColor: active
                                    ? barColor
                                    : colors.border.default,
                                },
                              ]}
                            >
                              <View
                                style={[styles.dot, { backgroundColor: barColor }]}
                              />
                              <Text
                                style={[
                                  Typography.caption,
                                  {
                                    color: active
                                      ? colors.text.primary
                                      : colors.text.secondary,
                                  },
                                ]}
                              >
                                {def.label}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>

                      <View style={styles.rowBetween}>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          세부 유형 (2단계 · 선택)
                        </Text>
                        <Pressable
                          onPress={() => setShowAllTypes((prev) => !prev)}
                        >
                          <Text
                            style={[
                              Typography.micro,
                              { color: colors.brand.primary },
                            ]}
                          >
                            {showAllTypes ? '추천만 보기' : '전체 39종 보기'}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={styles.chipWrap}>
                        {displayedTypeKeys.map((typeKey) => {
                          const active = eventType === typeKey
                          return (
                            <Pressable
                              key={typeKey}
                              onPress={() => {
                                haptics.selection()
                                setEventType(active ? null : typeKey)
                                setDirty(true)
                              }}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor: active
                                    ? colors.brand.primarySoft
                                    : colors.bg.cardHover,
                                  borderColor: active
                                    ? colors.brand.primary
                                    : colors.border.default,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.caption,
                                  {
                                    color: active
                                      ? colors.brand.primary
                                      : colors.text.secondary,
                                  },
                                ]}
                              >
                                {EVENT_TYPE_LABELS[typeKey] ?? typeKey}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>
                    </View>
                  </SectionCard>

                  <SectionCard title="발생 시점 · 장소">
                    <View style={styles.formStack}>
                      <HistoricalDateInput
                        label="시작 시점"
                        value={startField}
                        onChange={(next) => {
                          setStartField(next)
                          setDirty(true)
                        }}
                      />

                      <TextInput
                        value={startDateOriginal}
                        onChangeText={(nextVal) => {
                          setStartDateOriginal(nextVal)
                          setDirty(true)
                        }}
                        placeholder="당대 역법·연호 원문 (예: 선조 25년 4월 13일)"
                        placeholderTextColor={colors.text.muted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.bg.input,
                            borderColor: colors.border.default,
                            color: colors.text.primary,
                          },
                        ]}
                      />

                      <HistoricalDateInput
                        label="종료 시점 (단일 일자면 비워도 됨)"
                        value={endField}
                        onChange={(next) => {
                          setEndField(next)
                          setDirty(true)
                        }}
                      />

                      <TextInput
                        value={location}
                        onChangeText={(nextVal) => {
                          setLocation(nextVal)
                          setDirty(true)
                        }}
                        placeholder="발생 장소 (예: 한산도 앞바다)"
                        placeholderTextColor={colors.text.muted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.bg.input,
                            borderColor: colors.border.default,
                            color: colors.text.primary,
                          },
                        ]}
                      />

                      <TextInput
                        value={locationNote}
                        onChangeText={(nextVal) => {
                          setLocationNote(nextVal)
                          setDirty(true)
                        }}
                        placeholder="위치 보충 설명 (예: 현 경상남도 통영시 한산면)"
                        placeholderTextColor={colors.text.muted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.bg.input,
                            borderColor: colors.border.default,
                            color: colors.text.primary,
                          },
                        ]}
                      />
                    </View>
                  </SectionCard>
                </>
              ) : null}

              {showParticipants ? (
                <>
                  {/* 대립 진영 (Sides) */}
                  <SectionCard
                    title="대립 · 협상 진영"
                    count={sidesDraft.length || undefined}
                    rightAction={
                      sidesDraft.length === 0 ? (
                        <Pressable
                          onPress={() => {
                            haptics.selection()
                            setSidesDraft([
                              { slot: 'A', name: '1진영 (A)', outcome: null },
                              { slot: 'B', name: '2진영 (B)', outcome: null },
                            ])
                            setDirty(true)
                          }}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.primary },
                            ]}
                          >
                            + 진영 구성
                          </Text>
                        </Pressable>
                      ) : sidesDraft.length < 4 ? (
                        <Pressable
                          onPress={() => {
                            const nextSlot = SIDE_SLOTS[sidesDraft.length]
                            if (!nextSlot) return
                            setSidesDraft((prev) => [
                              ...prev,
                              {
                                slot: nextSlot,
                                name: `${sidesDraft.length + 1}진영 (${nextSlot})`,
                                outcome: null,
                              },
                            ])
                            setDirty(true)
                          }}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.primary },
                            ]}
                          >
                            + 다자 진영 추가
                          </Text>
                        </Pressable>
                      ) : null
                    }
                  >
                    {sidesDraft.length === 0 ? (
                      <Text
                        style={[Typography.caption, { color: colors.text.muted }]}
                      >
                        전쟁·전투·외교 분쟁 사건이면 AI 초안이 진영과 승패를 자동으로 채우며, 수동으로 추가할 수도 있습니다.
                      </Text>
                    ) : (
                      <View style={styles.formStack}>
                        {sidesDraft.map((sideRow, idx) => (
                          <View
                            key={sideRow.slot}
                            style={[
                              styles.subBox,
                              {
                                backgroundColor: colors.bg.cardHover,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <View style={styles.candidateTitleRow}>
                                <View
                                  style={[
                                    styles.dot,
                                    {
                                      backgroundColor:
                                        SIDE_COLORS[idx] ?? SIDE_COLORS[0],
                                    },
                                  ]}
                                />
                                <Text
                                  style={[
                                    Typography.titleSm,
                                    { color: colors.text.primary },
                                  ]}
                                >
                                  {sideRow.slot} 진영
                                </Text>
                              </View>
                              {sidesDraft.length <= 2 && idx === 0 ? (
                                <Pressable
                                  onPress={() => {
                                    setSidesDraft([])
                                    setDirty(true)
                                  }}
                                >
                                  <Text
                                    style={[
                                      Typography.micro,
                                      { color: colors.status.danger },
                                    ]}
                                  >
                                    진영 해제
                                  </Text>
                                </Pressable>
                              ) : idx >= 2 ? (
                                <Pressable
                                  onPress={() => {
                                    setSidesDraft((prev) =>
                                      prev.filter((_, itemIdx) => itemIdx !== idx),
                                    )
                                    setDirty(true)
                                  }}
                                >
                                  <Ionicons
                                    name="trash-outline"
                                    size={15}
                                    color={colors.status.danger}
                                  />
                                </Pressable>
                              ) : null}
                            </View>

                            <TextInput
                              value={sideRow.name}
                              onChangeText={(nextVal) => {
                                const copy = [...sidesDraft]
                                copy[idx] = { ...copy[idx], name: nextVal }
                                setSidesDraft(copy)
                                setDirty(true)
                              }}
                              placeholder="진영명 (예: 조명 연합군, 동맹군)"
                              placeholderTextColor={colors.text.muted}
                              style={[
                                styles.input,
                                {
                                  backgroundColor: colors.bg.input,
                                  borderColor: colors.border.default,
                                  color: colors.text.primary,
                                },
                              ]}
                            />

                            <View style={styles.chipWrap}>
                              {OUTCOME_OPTIONS.map((outOpt) => {
                                const active = sideRow.outcome === outOpt.key
                                return (
                                  <Pressable
                                    key={outOpt.key}
                                    onPress={() => {
                                      const copy = [...sidesDraft]
                                      copy[idx] = {
                                        ...copy[idx],
                                        outcome: active ? null : outOpt.key,
                                      }
                                      setSidesDraft(copy)
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.miniRoleChip,
                                      {
                                        backgroundColor: active
                                          ? colors.brand.primary
                                          : colors.bg.subtle,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        Typography.micro,
                                        {
                                          color: active
                                            ? '#FFFFFF'
                                            : colors.text.secondary,
                                        },
                                      ]}
                                    >
                                      {outOpt.label}
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          </View>
                        ))}
                      </View>
                    )}
                  </SectionCard>

                  {/* 참여 국가 */}
                  <SectionCard
                    title="참여 국가 · 정치체"
                    count={countryParticipants.length}
                    rightAction={
                      <View style={styles.inlineBtns}>
                        <Pressable
                          onPress={() => setPickerTarget('modernCountry')}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.primary },
                            ]}
                          >
                            + 현대국
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setPickerTarget('histCountry')}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.primary },
                            ]}
                          >
                            + 역사국
                          </Text>
                        </Pressable>
                      </View>
                    }
                  >
                    <View style={styles.formStack}>
                      {countryParticipants.map((cp, idx) => (
                        <View
                          key={cp.uid}
                          style={[
                            styles.subBox,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text
                              style={[
                                Typography.titleSm,
                                { color: colors.text.primary },
                              ]}
                            >
                              {cp.emoji ? `${cp.emoji} ` : ''}
                              {cp.name}
                              {cp.isHistorical ? ' (역사)' : ''}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setCountryParticipants((prev) =>
                                  prev.filter((_, rowIdx) => rowIdx !== idx),
                                )
                                setDirty(true)
                              }}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color={colors.status.danger}
                              />
                            </Pressable>
                          </View>

                          {sidesDraft.length >= 2 ? (
                            <View style={styles.inlineBtns}>
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.text.muted },
                                ]}
                              >
                                소속 진영:
                              </Text>
                              {activeSlotOptions.map((slotOpt) => {
                                const active = cp.sideSlot === slotOpt
                                return (
                                  <Pressable
                                    key={slotOpt}
                                    onPress={() => {
                                      const copy = [...countryParticipants]
                                      copy[idx] = {
                                        ...copy[idx],
                                        sideSlot: active ? null : slotOpt,
                                      }
                                      setCountryParticipants(copy)
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.miniRoleChip,
                                      {
                                        backgroundColor: active
                                          ? colors.brand.primary
                                          : colors.bg.subtle,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        Typography.micro,
                                        {
                                          color: active
                                            ? '#FFFFFF'
                                            : colors.text.secondary,
                                        },
                                      ]}
                                    >
                                      {slotOpt}진영
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          ) : null}

                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                          >
                            <View style={styles.inlineBtns}>
                              {COUNTRY_ROLES.map((roleOpt) => {
                                const active = cp.role === roleOpt.key
                                return (
                                  <Pressable
                                    key={roleOpt.key}
                                    onPress={() => {
                                      const copy = [...countryParticipants]
                                      copy[idx] = {
                                        ...copy[idx],
                                        role: roleOpt.key,
                                      }
                                      setCountryParticipants(copy)
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.miniRoleChip,
                                      active
                                        ? {
                                            backgroundColor:
                                              colors.brand.primary,
                                          }
                                        : {
                                            backgroundColor: colors.bg.subtle,
                                          },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        Typography.micro,
                                        {
                                          color: active
                                            ? '#FFFFFF'
                                            : colors.text.secondary,
                                        },
                                      ]}
                                    >
                                      {roleOpt.label}
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          </ScrollView>

                          <TextInput
                            value={cp.roleDescription}
                            onChangeText={(nextVal) => {
                              const copy = [...countryParticipants]
                              copy[idx] = {
                                ...copy[idx],
                                roleDescription: nextVal,
                              }
                              setCountryParticipants(copy)
                              setDirty(true)
                            }}
                            placeholder="국가별 역할 설명 (선택)"
                            placeholderTextColor={colors.text.muted}
                            style={[
                              styles.input,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />
                        </View>
                      ))}

                      {countryParticipants.length === 0 ? (
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.muted },
                          ]}
                        >
                          상단 + 현대국 / + 역사국 버튼 또는 AI 초안으로 자동 연결할 수 있습니다.
                        </Text>
                      ) : null}
                    </View>
                  </SectionCard>

                  {/* 참여 인물 */}
                  <SectionCard
                    title="참여 인물"
                    count={personParticipants.length}
                    rightAction={
                      <View style={styles.inlineBtns}>
                        <Pressable
                          disabled={loadingLeaders}
                          onPress={() => void handleFetchContemporaryLeaders()}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.gold, fontWeight: '700' },
                            ]}
                          >
                            {loadingLeaders ? '탐색 중…' : '당시 지도자 찾기'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setPersonSearchQ('')
                            setPickerTarget('person')
                          }}
                        >
                          <Text
                            style={[
                              Typography.caption,
                              { color: colors.brand.primary, fontWeight: '700' },
                            ]}
                          >
                            + 인물 연결
                          </Text>
                        </Pressable>
                      </View>
                    }
                  >
                    <View style={styles.formStack}>
                      {leadersSearched ? (
                        <View
                          style={[
                            styles.subBox,
                            {
                              backgroundColor: colors.bg.subtle,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text
                              style={[
                                Typography.micro,
                                {
                                  color: colors.text.primary,
                                  fontWeight: '700',
                                },
                              ]}
                            >
                              시점·참여국 기준 당대 지도자 (
                              {leaderCandidates.length})
                            </Text>
                            <Pressable
                              onPress={() => {
                                setLeadersSearched(false)
                                setLeaderCandidates([])
                              }}
                            >
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.text.muted },
                                ]}
                              >
                                닫기
                              </Text>
                            </Pressable>
                          </View>

                          {loadingLeaders ? (
                            <ActivityIndicator
                              size="small"
                              color={colors.brand.primary}
                            />
                          ) : leaderCandidates.length === 0 ? (
                            <Text
                              style={[
                                Typography.micro,
                                { color: colors.text.muted, fontWeight: '400' },
                              ]}
                            >
                              해당 연도·참여국에 재위/재임 기록이 있는 인물을 찾지 못했습니다.
                            </Text>
                          ) : (
                            <View style={styles.chipWrap}>
                              {leaderCandidates.map((leader) => {
                                const alreadyAdded = personParticipants.some(
                                  (existing) =>
                                    existing.personId === leader.personId,
                                )
                                return (
                                  <Pressable
                                    key={`${leader.personId}-${leader.title}`}
                                    disabled={alreadyAdded}
                                    onPress={() => {
                                      haptics.selection()
                                      setPersonParticipants((prev) => [
                                        ...prev,
                                        {
                                          personId: leader.personId,
                                          name: leader.personName,
                                          role:
                                            leader.suggestedRole ||
                                            leader.title,
                                          note: '',
                                          countryId: leader.countryId,
                                          historicalCountryId:
                                            leader.historicalCountryId,
                                        },
                                      ])
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.chip,
                                      {
                                        backgroundColor: alreadyAdded
                                          ? colors.brand.primarySoft
                                          : colors.bg.elevated,
                                        borderColor: alreadyAdded
                                          ? colors.brand.primaryBorder
                                          : colors.border.default,
                                        opacity: alreadyAdded ? 0.65 : 1,
                                      },
                                    ]}
                                  >
                                    <Ionicons
                                      name={
                                        leader.isMonarchical
                                          ? 'ribbon-outline'
                                          : 'briefcase-outline'
                                      }
                                      size={12}
                                      color={
                                        alreadyAdded
                                          ? colors.brand.primary
                                          : colors.text.secondary
                                      }
                                    />
                                    <Text
                                      style={[
                                        Typography.micro,
                                        {
                                          color: alreadyAdded
                                            ? colors.brand.primary
                                            : colors.text.primary,
                                        },
                                      ]}
                                    >
                                      {leader.personName} · {leader.countryName}{' '}
                                      ({leader.title}){' '}
                                      {alreadyAdded ? '추가됨' : '+'}
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          )}
                        </View>
                      ) : null}

                      {personParticipants.map((pp, idx) => (
                        <View
                          key={pp.personId}
                          style={[
                            styles.subBox,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text
                              style={[
                                Typography.titleSm,
                                { color: colors.text.primary },
                              ]}
                            >
                              {pp.name}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setPersonParticipants((prev) =>
                                  prev.filter((_, rowIdx) => rowIdx !== idx),
                                )
                                setDirty(true)
                              }}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color={colors.status.danger}
                              />
                            </Pressable>
                          </View>

                          {sidesDraft.length >= 2 ? (
                            <View style={styles.inlineBtns}>
                              <Text
                                style={[
                                  Typography.micro,
                                  { color: colors.text.muted },
                                ]}
                              >
                                소속 진영:
                              </Text>
                              {activeSlotOptions.map((slotOpt) => {
                                const active = pp.sideSlot === slotOpt
                                return (
                                  <Pressable
                                    key={slotOpt}
                                    onPress={() => {
                                      const copy = [...personParticipants]
                                      copy[idx] = {
                                        ...copy[idx],
                                        sideSlot: active ? null : slotOpt,
                                      }
                                      setPersonParticipants(copy)
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.miniRoleChip,
                                      {
                                        backgroundColor: active
                                          ? colors.brand.primary
                                          : colors.bg.subtle,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        Typography.micro,
                                        {
                                          color: active
                                            ? '#FFFFFF'
                                            : colors.text.secondary,
                                        },
                                      ]}
                                    >
                                      {slotOpt}진영
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          ) : null}

                          <TextInput
                            value={pp.role}
                            onChangeText={(nextVal) => {
                              const copy = [...personParticipants]
                              copy[idx] = { ...copy[idx], role: nextVal }
                              setPersonParticipants(copy)
                              setDirty(true)
                            }}
                            placeholder="역할 (예: 삼도수군통제사 · 조선 수군 지휘)"
                            placeholderTextColor={colors.text.muted}
                            style={[
                              styles.input,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />

                          <TextInput
                            value={pp.note}
                            onChangeText={(nextVal) => {
                              const copy = [...personParticipants]
                              copy[idx] = { ...copy[idx], note: nextVal }
                              setPersonParticipants(copy)
                              setDirty(true)
                            }}
                            placeholder="사건 내 구체적 행적 메모 (선택)"
                            placeholderTextColor={colors.text.muted}
                            multiline
                            style={[
                              styles.noteInput,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />
                        </View>
                      ))}
                      {personParticipants.length === 0 ? (
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.muted },
                          ]}
                        >
                          연결된 인물이 없습니다.
                        </Text>
                      ) : null}
                    </View>
                  </SectionCard>

                  {/* 투입 군부대 (AI 또는 생성 연결분) */}
                  {deployedUnits.length > 0 ? (
                    <SectionCard
                      title="투입 군부대"
                      count={deployedUnits.length}
                    >
                      <View style={styles.formStack}>
                        {deployedUnits.map((unitRow, idx) => (
                          <View
                            key={unitRow.militaryUnitId}
                            style={[
                              styles.subBox,
                              {
                                backgroundColor: colors.bg.cardHover,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                {unitRow.name}
                                {unitRow.countryName
                                  ? ` · ${unitRow.countryName}`
                                  : ''}
                              </Text>
                              <Pressable
                                onPress={() =>
                                  setDeployedUnits((prev) =>
                                    prev.filter((_, rowIdx) => rowIdx !== idx),
                                  )
                                }
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={15}
                                  color={colors.status.danger}
                                />
                              </Pressable>
                            </View>
                            {unitRow.note ? (
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.text.secondary },
                                ]}
                              >
                                {unitRow.sideSlot}진영 · {unitRow.note}
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    </SectionCard>
                  ) : null}
                </>
              ) : null}

              {showContext ? (
                <>
                  {/* AI가 매칭한 인과 사건 & 조약 미리보기 */}
                  {!isEdit &&
                  (relatedEventsDraft.length > 0 ||
                    treatyDraft.mode !== 'none') ? (
                    <SectionCard title="연관 사건 · 조약 자동 연결">
                      <View style={styles.formStack}>
                        {treatyDraft.mode !== 'none' ? (
                          <View
                            style={[
                              styles.subBox,
                              {
                                backgroundColor: colors.bg.subtle,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary },
                                ]}
                              >
                                조약:{' '}
                                {treatyDraft.mode === 'link'
                                  ? treatyDraft.treatyName
                                  : treatyDraft.name}
                              </Text>
                              <Pressable
                                onPress={() => setTreatyDraft({ mode: 'none' })}
                              >
                                <Ionicons
                                  name="close"
                                  size={16}
                                  color={colors.text.muted}
                                />
                              </Pressable>
                            </View>
                            <Text
                              style={[
                                Typography.micro,
                                { color: colors.brand.primary },
                              ]}
                            >
                              {treatyDraft.mode === 'link'
                                ? '기존 조약에 체결 사건으로 연결됩니다'
                                : '사건 등록 시 새 조약을 함께 생성·연결합니다'}
                            </Text>
                          </View>
                        ) : null}

                        {relatedEventsDraft.map((relEv) => (
                          <View
                            key={relEv.relatedEventId}
                            style={[
                              styles.subBox,
                              {
                                backgroundColor: colors.bg.subtle,
                                borderColor: colors.border.default,
                              },
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <Text
                                style={[
                                  Typography.titleSm,
                                  { color: colors.text.primary, flex: 1 },
                                ]}
                              >
                                {relEv.title}
                              </Text>
                              <Pressable
                                onPress={() =>
                                  setRelatedEventsDraft((prev) =>
                                    prev.filter(
                                      (item) =>
                                        item.relatedEventId !==
                                        relEv.relatedEventId,
                                    ),
                                  )
                                }
                              >
                                <Ionicons
                                  name="close"
                                  size={16}
                                  color={colors.text.muted}
                                />
                              </Pressable>
                            </View>
                            {relEv.description ? (
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.text.secondary },
                                ]}
                              >
                                {relEv.description}
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    </SectionCard>
                  ) : null}

                  <SectionCard
                    title="역사 서술 · 단락"
                    rightAction={
                      <Pressable
                        onPress={() => {
                          setSections((prev) => [
                            ...prev,
                            { title: '', content: '' },
                          ])
                          setDirty(true)
                        }}
                      >
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.brand.primary },
                          ]}
                        >
                          + 전개 단락 추가
                        </Text>
                      </Pressable>
                    }
                  >
                    <View style={styles.formStack}>
                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          개요 설명
                        </Text>
                        <TextInput
                          value={description}
                          onChangeText={(nextVal) => {
                            setDescription(nextVal)
                            setDirty(true)
                          }}
                          placeholder="사건의 핵심 전말을 서술하세요…"
                          placeholderTextColor={colors.text.muted}
                          multiline
                          textAlignVertical="top"
                          style={[
                            styles.textArea,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                              marginTop: 4,
                            },
                          ]}
                        />
                      </View>

                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          배경 (선택)
                        </Text>
                        <TextInput
                          value={background}
                          onChangeText={(nextVal) => {
                            setBackground(nextVal)
                            setDirty(true)
                          }}
                          placeholder="사건이 일어나게 된 역사적 배경…"
                          placeholderTextColor={colors.text.muted}
                          multiline
                          textAlignVertical="top"
                          style={[
                            styles.textArea,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                              marginTop: 4,
                            },
                          ]}
                        />
                      </View>

                      {sections.map((secRow, idx) => (
                        <View
                          key={secRow.id ?? `evsec-${idx}`}
                          style={[
                            styles.subBox,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.brand.primary },
                              ]}
                            >
                              전개 단락 #{idx + 1}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setSections((prev) =>
                                  prev.filter((_, rowIdx) => rowIdx !== idx),
                                )
                                setDirty(true)
                              }}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color={colors.status.danger}
                              />
                            </Pressable>
                          </View>
                          <TextInput
                            value={secRow.title}
                            onChangeText={(nextVal) => {
                              const copy = [...sections]
                              copy[idx] = { ...copy[idx], title: nextVal }
                              setSections(copy)
                              setDirty(true)
                            }}
                            placeholder="단락 제목"
                            placeholderTextColor={colors.text.muted}
                            style={[
                              styles.input,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />
                          <TextInput
                            value={secRow.content}
                            onChangeText={(nextVal) => {
                              const copy = [...sections]
                              copy[idx] = { ...copy[idx], content: nextVal }
                              setSections(copy)
                              setDirty(true)
                            }}
                            placeholder="단락 내용…"
                            placeholderTextColor={colors.text.muted}
                            multiline
                            textAlignVertical="top"
                            style={[
                              styles.textArea,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />
                        </View>
                      ))}

                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          여파 및 역사적 영향 (선택)
                        </Text>
                        <TextInput
                          value={aftermath}
                          onChangeText={(nextVal) => {
                            setAftermath(nextVal)
                            setDirty(true)
                          }}
                          placeholder="사건 이후의 결과와 영향…"
                          placeholderTextColor={colors.text.muted}
                          multiline
                          textAlignVertical="top"
                          style={[
                            styles.textArea,
                            {
                              backgroundColor: colors.bg.input,
                              borderColor: colors.border.default,
                              color: colors.text.primary,
                              marginTop: 4,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  </SectionCard>

                  <SectionCard title="계층 맥락 · 키워드 · 이미지">
                    <View style={styles.formStack}>
                      <Pressable
                        onPress={() => setPickerTarget('parentEvent')}
                        style={[
                          styles.selectorRow,
                          {
                            backgroundColor: colors.bg.input,
                            borderColor: colors.border.default,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.muted },
                          ]}
                        >
                          상위 사건
                        </Text>
                        <View style={styles.selectorValueRow}>
                          <Text
                            numberOfLines={1}
                            style={[
                              Typography.caption,
                              { color: colors.text.primary, maxWidth: 190 },
                            ]}
                          >
                            {parentLabel}
                          </Text>
                          <Ionicons
                            name="chevron-down"
                            size={16}
                            color={colors.text.muted}
                          />
                        </View>
                      </Pressable>

                      <View>
                        <Text
                          style={[
                            Typography.caption,
                            { color: colors.text.secondary },
                          ]}
                        >
                          키워드 태그
                        </Text>
                        <View style={styles.kwInputRow}>
                          <TextInput
                            value={keywordDraft}
                            onChangeText={setKeywordDraft}
                            placeholder="태그 입력 후 추가"
                            placeholderTextColor={colors.text.muted}
                            returnKeyType="done"
                            onSubmitEditing={addKeyword}
                            style={[
                              styles.input,
                              styles.flex,
                              {
                                backgroundColor: colors.bg.input,
                                borderColor: colors.border.default,
                                color: colors.text.primary,
                              },
                            ]}
                          />
                          <Pressable
                            onPress={addKeyword}
                            style={[
                              styles.kwAddBtn,
                              { backgroundColor: colors.brand.primarySoft },
                            ]}
                          >
                            <Text
                              style={[
                                Typography.caption,
                                { color: colors.brand.primary },
                              ]}
                            >
                              추가
                            </Text>
                          </Pressable>
                        </View>
                        {keywords.length > 0 ? (
                          <View style={[styles.chipWrap, { marginTop: 8 }]}>
                            {keywords.map((kw) => (
                              <Pressable
                                key={kw}
                                onPress={() => {
                                  setKeywords((prev) =>
                                    prev.filter((item) => item !== kw),
                                  )
                                  setDirty(true)
                                }}
                                style={[
                                  styles.chip,
                                  {
                                    backgroundColor: colors.bg.cardHover,
                                    borderColor: colors.border.default,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    Typography.caption,
                                    { color: colors.text.secondary },
                                  ]}
                                >
                                  #{kw} ×
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </View>

                      {resolvedCover ? (
                        <View style={styles.coverPreviewWrap}>
                          <Image
                            source={{ uri: resolvedCover }}
                            style={styles.coverPreview}
                            contentFit="cover"
                          />
                          <View style={styles.coverActions}>
                            <Pressable
                              onPress={() => void handlePickCover()}
                              style={[
                                styles.smallActionPill,
                                { backgroundColor: colors.bg.subtle },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.text.primary },
                                ]}
                              >
                                변경
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => {
                                setCoverUrl(null)
                                setDirty(true)
                              }}
                              style={[
                                styles.smallActionPill,
                                { backgroundColor: colors.status.dangerSoft },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.status.danger },
                                ]}
                              >
                                삭제
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <Pressable
                          disabled={uploadingCover}
                          onPress={() => void handlePickCover()}
                          style={[
                            styles.emptyCoverBtn,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          {uploadingCover ? (
                            <ActivityIndicator color={colors.brand.primary} />
                          ) : (
                            <>
                              <Ionicons
                                name="image-outline"
                                size={20}
                                color={colors.brand.primary}
                              />
                              <Text
                                style={[
                                  Typography.caption,
                                  { color: colors.text.secondary },
                                ]}
                              >
                                대표 이미지 업로드 (선택)
                              </Text>
                            </>
                          )}
                        </Pressable>
                      )}
                    </View>
                  </SectionCard>
                </>
              ) : null}
            </ScrollView>
          </>
        )}

        <View
          style={[
            styles.stickyFooter,
            {
              backgroundColor: colors.bg.elevated,
              borderTopColor: colors.border.default,
            },
          ]}
        >
          {introStageOpen ? (
            <>
              <Pressable
                onPress={handleClose}
                style={[
                  styles.footerCancelBtn,
                  { borderColor: colors.border.default },
                ]}
              >
                <Text
                  style={[Typography.titleSm, { color: colors.text.secondary }]}
                >
                  취소
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.light()
                  setIntroStageOpen(false)
                }}
                style={[
                  styles.footerPrimaryBtn,
                  { backgroundColor: colors.brand.primary },
                ]}
              >
                <Text style={[Typography.titleSm, { color: '#FFFFFF' }]}>
                  {EVENT_DOMAINS[domain].label} 분야로 양식 열기
                </Text>
                <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.footerLeftGroup}>
                <Pressable
                  onPress={handleClose}
                  style={[
                    styles.footerCancelBtn,
                    { borderColor: colors.border.default },
                  ]}
                >
                  <Text
                    style={[Typography.titleSm, { color: colors.text.primary }]}
                  >
                    취소
                  </Text>
                </Pressable>

                {!isEdit ? (
                  <Pressable
                    onPress={handleResetForm}
                    style={[
                      styles.footerCancelBtn,
                      { borderColor: colors.border.default },
                    ]}
                  >
                    <Text
                      style={[Typography.caption, { color: colors.text.muted }]}
                    >
                      초기화
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                disabled={saveMutation.isPending || Boolean(batchProgress)}
                onPress={handleSubmitPress}
                style={({ pressed }) => [
                  styles.footerPrimaryBtn,
                  {
                    backgroundColor: colors.brand.primary,
                    opacity:
                      saveMutation.isPending || batchProgress
                        ? 0.55
                        : pressed
                          ? 0.88
                          : 1,
                  },
                ]}
              >
                {saveMutation.isPending || batchProgress ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    <Text style={[Typography.titleSm, { color: '#FFFFFF' }]}>
                      {isEdit ? '변경사항 저장' : '사건 등록'}
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      <EntityPickerModal
        visible={pickerTarget === 'modernCountry'}
        title="참여 현대 국가 추가"
        options={modernOptions}
        allowClear={false}
        onSelect={(opt) => {
          if (!opt) return
          if (
            !countryParticipants.some(
              (row) => !row.isHistorical && row.id === opt.id,
            )
          ) {
            setCountryParticipants((prev) => [
              ...prev,
              {
                uid: `c-${opt.id}`,
                isHistorical: false,
                id: opt.id,
                name: opt.label,
                emoji: opt.emoji,
                role: prev.length === 0 ? 'INITIATOR' : 'PARTICIPANT',
                roleDescription: '',
              },
            ])
            setDirty(true)
          }
        }}
        onClose={() => setPickerTarget(null)}
      />

      <EntityPickerModal
        visible={pickerTarget === 'histCountry'}
        title="참여 역사 국가 추가"
        options={histOptions}
        allowClear={false}
        onSelect={(opt) => {
          if (!opt) return
          if (
            !countryParticipants.some(
              (row) => row.isHistorical && row.id === opt.id,
            )
          ) {
            setCountryParticipants((prev) => [
              ...prev,
              {
                uid: `hc-${opt.id}`,
                isHistorical: true,
                id: opt.id,
                name: opt.label,
                role: prev.length === 0 ? 'INITIATOR' : 'PARTICIPANT',
                roleDescription: '',
              },
            ])
            setDirty(true)
          }
        }}
        onClose={() => setPickerTarget(null)}
      />

      <EntityPickerModal
        visible={pickerTarget === 'person'}
        title="참여 인물 추가"
        options={personOptions}
        allowClear={false}
        searchQuery={personSearchQ}
        onSearchQueryChange={setPersonSearchQ}
        onSelect={(opt) => {
          if (!opt) return
          if (!personParticipants.some((row) => row.personId === opt.id)) {
            setPersonParticipants((prev) => [
              ...prev,
              { personId: opt.id, name: opt.label, role: '', note: '' },
            ])
            setDirty(true)
          }
        }}
        onClose={() => setPickerTarget(null)}
      />

      <EntityPickerModal
        visible={pickerTarget === 'parentEvent'}
        title="상위 사건 선택"
        options={parentOptions}
        selectedId={parentEventId}
        onSelect={(opt) => {
          setParentEventId(opt?.id ?? null)
          setDirty(true)
        }}
        onClose={() => setPickerTarget(null)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  subNavStrip: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  subNavScroll: {
    paddingHorizontal: Space.lg,
    alignItems: 'center',
    gap: 6,
  },
  domainSwitchTrigger: {
    marginRight: 2,
  },
  subNavTab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: 28,
    gap: Space.md,
  },
  aiQuickStartBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  aiBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  batchCreateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  candidateCard: {
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: 8,
  },
  candidateTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  kindBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  singleCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  domainIntroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  domainIntroCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 13,
    gap: 6,
  },
  domainIntroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dotLg: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  coverPreviewWrap: {
    gap: Space.sm,
  },
  coverPreview: {
    width: '100%',
    height: 160,
    borderRadius: Radii.md,
  },
  coverActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Space.sm,
  },
  smallActionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  emptyCoverBtn: {
    height: 88,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  formStack: {
    gap: Space.md,
  },
  input: {
    height: 40,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginTop: 5,
  },
  noteInput: {
    minHeight: 58,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
    lineHeight: 19,
  },
  textArea: {
    minHeight: 96,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    lineHeight: 20,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  selectorValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subBox: {
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: 8,
  },
  miniRoleChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  kwInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  kwAddBtn: {
    marginTop: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  footerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerCancelBtn: {
    height: 40,
    paddingHorizontal: 15,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: Radii.sm,
  },
})
