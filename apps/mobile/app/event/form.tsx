import React, { useEffect, useMemo, useRef, useState } from 'react'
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
  parseEventIsoDate,
  toSignedYear,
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
import type { HistoricalDateFieldValue } from '@/src/shared/ui/historical-date-input'
import { LoadingState, ScreenHeader } from '@/src/shared/ui/primitives'
import { EventDomainMark } from '@/src/entities/event/event-card'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { EventSection } from '@/src/widgets/event-detail/event-section'
import { DomainStep } from '@/src/widgets/event-form/domain-step'
import {
  type AiFillResult,
  EventAiSheet,
} from '@/src/widgets/event-form/event-ai-sheet'
import {
  type CountryParticipantDraft,
  type DeployedUnitDraft,
  OUTCOME_OPTIONS,
  type PersonParticipantDraft,
  type SectionDraft,
  SIDE_COLORS,
  SIDE_SLOTS,
  type SideSlotDraft,
} from '@/src/widgets/event-form/form-draft.types'
import {
  AddMoreButton,
  ChoiceChip,
  DashedSlot,
  FieldLabel,
  GrowingInput,
  LineField,
  SheetButton,
  TextAddButton,
} from '@/src/widgets/event-form/form-fields'
import {
  FORM_STEPS,
  type FormStep,
  FormStepHeader,
} from '@/src/widgets/event-form/form-step-header'
import { FoundCandidate } from '@/src/widgets/event-form/found-candidate'
import { NationPicker } from '@/src/widgets/event-form/nation-picker'
import {
  CountryDraftList,
  PersonDraftList,
  UnitDraftList,
} from '@/src/widgets/event-form/participant-rows'
import { PeriodField } from '@/src/widgets/event-form/period-field'
import { PersonPicker } from '@/src/widgets/event-form/person-picker'
import { SidesBoard } from '@/src/widgets/event-form/sides-board'
import {
  DOMAIN_RECOMMENDED_TYPES,
  EVENT_DOMAINS,
  EVENT_TYPE_LABELS,
  type EventDomainKey,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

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

export default function EventFormScreen() {
  const params = useLocalSearchParams<{
    id?: string
    countryId?: string
    parentId?: string
  }>()
  const editId = params.id
  const isEdit = Boolean(editId)

  const { colors } = useTheme()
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

  const [step, setStep] = useState<FormStep>(isEdit ? 'basic' : 'domain')
  const scrollRef = useRef<ScrollView>(null)
  const goToStep = (next: FormStep) => {
    setStep(next)
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  // AI 초안 및 미등록 후보 상태
  const [aiSheetOpen, setAiSheetOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiResult, setAiResult] = useState<AiFillResult | null>(null)
  const [aiFilled, setAiFilled] = useState<ReadonlySet<string>>(new Set())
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

  const [sections, setSections] = useState<SectionDraft[]>([])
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
    null | 'nation' | 'person' | 'parentEvent'
  >(null)
  const [personSearchQ, setPersonSearchQ] = useState('')
  const [leaderCandidates, setLeaderCandidates] = useState<
    ContemporaryLeaderCandidate[]
  >([])
  const [loadingLeaders, setLoadingLeaders] = useState(false)

  const handleFetchContemporaryLeaders = async () => {
    const builtStart = buildEventIsoString({
      era: startField.era,
      yearText: startField.year,
      monthText: startField.month,
      dayText: startField.day,
    })
    if (!builtStart.iso) {
      setLeaderCandidates([])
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
    } catch {
      // 지도자를 못 찾아도 이름으로 찾아 고를 수 있다
      setLeaderCandidates([])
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
        sectionType: secItem.sectionType,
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
            id: sideRow.id,
            color: sideRow.color,
            savedOutcome: sideRow.outcome,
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
        keptSideId:
          countryRow.sideId && !sideIdToSlot.has(countryRow.sideId)
            ? countryRow.sideId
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
        keptSideId:
          histRow.sideId && !sideIdToSlot.has(histRow.sideId)
            ? histRow.sideId
            : null,
      })),
    ])

    setPersonParticipants(
      (ev.relatedPersons ?? []).map((personRow) => ({
        personId: personRow.personId,
        name: personRow.person
          ? formatPersonDisplayName(personRow.person)
          : '인물',
        imageUrl: personRow.person?.profileImageUrl,
        role: personRow.role ?? '',
        note: personRow.note ?? '',
        countryId: personRow.countryId ?? null,
        historicalCountryId: personRow.historicalCountryId ?? null,
        sideSlot: personRow.sideId
          ? (sideIdToSlot.get(personRow.sideId) ?? null)
          : null,
        keptSideId:
          personRow.sideId && !sideIdToSlot.has(personRow.sideId)
            ? personRow.sideId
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
      const filledLabels = new Set<string>()

      if (res.title && (shouldOverwrite || !title.trim())) {
        setTitle(res.title)
        filledLabels.add('사건 이름')
      }
      if (res.subtitle && (shouldOverwrite || !subtitle.trim())) {
        setSubtitle(res.subtitle)
        filledLabels.add('한 줄 설명')
      }
      if (res.originalTitle && (shouldOverwrite || !originalTitle.trim())) {
        setOriginalTitle(res.originalTitle)
        filledLabels.add('원어 이름')
      }
      if (res.description && (shouldOverwrite || !description.trim())) {
        // AI가 굵게 표시한 별표는 입력칸에서 글자로 보여 걷어 낸다
        setDescription(
          stripHtmlToPlain(res.description).replace(/\*\*(.+?)\*\*/g, '$1'),
        )
        filledLabels.add('개요')
      }
      if (res.startDate && (shouldOverwrite || !startField.year.trim())) {
        setStartField(isoToFieldValue(res.startDate, res.startDatePrecision))
        filledLabels.add('시작한 때')
      }
      if (res.endDate && (shouldOverwrite || !endField.year.trim())) {
        setEndField(isoToFieldValue(res.endDate, res.endDatePrecision))
        filledLabels.add('끝난 때')
      }
      if (res.location && (shouldOverwrite || !location.trim())) {
        setLocation(res.location)
        filledLabels.add('곳')
      }
      if (res.locationNote && (shouldOverwrite || !locationNote.trim())) {
        setLocationNote(res.locationNote)
        filledLabels.add('지금 지명')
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
        filledLabels.add('키워드')
      }
      if (
        res.domain &&
        res.domain in EVENT_DOMAINS &&
        (!isEdit || shouldOverwrite)
      ) {
        setDomain(res.domain as EventDomainKey)
        filledLabels.add('분야')
      }
      if (res.eventType && res.eventType in EVENT_TYPE_LABELS) {
        if (shouldOverwrite || !eventType) {
          setEventType(res.eventType)
          filledLabels.add('종류')
        }
      }
      if (!isEdit && res.kind) {
        setKind(res.kind)
      }
      if (!isEdit && res.parentEvent && (shouldOverwrite || !parentEventId)) {
        setParentEventId(res.parentEvent.id)
        filledLabels.add('상위 사건')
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
            name: res.sides?.sideAName?.trim() || '1번째 편',
            outcome: res.sides?.sideAOutcome ?? null,
          },
          {
            slot: 'B',
            name: res.sides?.sideBName?.trim() || '2번째 편',
            outcome: res.sides?.sideBOutcome ?? null,
          },
        ]
        if (
          res.sides?.sideCName?.trim() ||
          (res.participants ?? []).some((part) => part.side === 'C')
        ) {
          nextSides.push({
            slot: 'C',
            name: res.sides?.sideCName?.trim() || '3번째 편',
            outcome: res.sides?.sideCOutcome ?? null,
          })
        }
        if (
          res.sides?.sideDName?.trim() ||
          (res.participants ?? []).some((part) => part.side === 'D')
        ) {
          nextSides.push({
            slot: 'D',
            name: res.sides?.sideDName?.trim() || '4번째 편',
            outcome: res.sides?.sideDOutcome ?? null,
          })
        }
        // 저장돼 있던 편은 번호·색을 물려받아야 딸린 부대·목표가 지워지지 않는다
        setSidesDraft([
          ...nextSides.map((side) => {
            const saved = sidesDraft.find((row) => row.slot === side.slot)
            return saved
              ? {
                  ...side,
                  id: saved.id,
                  color: saved.color,
                  savedOutcome: saved.savedOutcome,
                }
              : side
          }),
          ...sidesDraft.slice(nextSides.length),
        ])
        filledLabels.add('맞선 편')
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
          filledLabels.add('나라')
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
            filledLabels.add('나라')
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
            filledLabels.add('인물')
          } else {
            const existingIds = new Set(
              personParticipants.map((row) => row.personId),
            )
            const freshPersons = mappedPersons.filter(
              (row) => !existingIds.has(row.personId),
            )
            if (freshPersons.length > 0) {
              setPersonParticipants([...personParticipants, ...freshPersons])
              filledLabels.add('인물')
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

      const unmatchedTotal =
        pendingUnmatchedCountries.length +
        (res.unmatchedPersons?.length ?? 0) +
        (res.unmatchedMilitaryUnits?.length ?? 0)
      if (res.militaryUnits && res.militaryUnits.length > 0) {
        filledLabels.add('부대')
      }
      setAiFilled(new Set(filledLabels))
      setAiResult({
        filledLabels: [...filledLabels],
        foundCount: unmatchedTotal,
      })
      if (step === 'domain') goToStep('basic')
      setAiSheetOpen(true)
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
    setAiFilled(new Set())
    setAiResult(null)
    setAiSheetOpen(false)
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
          setDomain('POLITICS')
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
          setAiFilled(new Set())
          setAiResult(null)
          setAiUndoSnapshot(null)
          setDirty(false)
          goToStep('domain')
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

  const parentOptions: PickerOption[] = useMemo(
    () =>
      (parentCandidatesQuery.data ?? [])
        // 하위를 둘 수 있는 건 묶음 사건뿐이다
        .filter((evRow) => evRow.id !== editId && evRow.kind === 'COLLECTION')
        .map((evRow) => ({
          id: evRow.id,
          label: evRow.title,
          subtitle: evRow.subtitle,
          badge: EVENT_DOMAINS[evRow.domain]?.label,
        })),
    [parentCandidatesQuery.data, editId],
  )

  const parentLabel = useMemo(() => {
    if (!parentEventId) return null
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

  const isDevelopment = (section: SectionDraft) =>
    section.sectionType !== 'background' && section.sectionType !== 'aftermath'
  const writtenDevelopments = sections.filter(
    (section) =>
      isDevelopment(section) &&
      Boolean(section.title.trim() || section.content.trim()),
  )

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) {
        throw new Error('사건 이름을 적어 주세요.')
      }
      if (kind === 'COLLECTION' && writtenDevelopments.length > 0) {
        throw new Error(
          '묶음 사건의 전개는 하위 사건으로 등록합니다. 이야기에 적은 전개 단락을 빼거나, 한 사건으로 바꿔 주세요.',
        )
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
        ? (preserveRichHtmlIfUnchanged(origEv?.description, description) ?? '')
        : description.trim() || undefined
      const resolvedBackground = isEdit
        ? (preserveRichHtmlIfUnchanged(origEv?.background, background) ?? '')
        : background.trim() || undefined
      const resolvedAftermath = isEdit
        ? (preserveRichHtmlIfUnchanged(origEv?.aftermath, aftermath) ?? '')
        : aftermath.trim() || undefined

      const preservedImages = (() => {
        if (!coverUrl) {
          if (!isEdit || !origEv?.eventImages?.length) return undefined
          // 대표 사진을 뺐으면 나머지 사진만 남긴다
          const removed =
            origEv.eventImages.find((img) => img.isPrimary) ??
            origEv.eventImages[0]
          return origEv.eventImages
            .filter((img) => img.id !== removed.id)
            .map((img, idx) => ({
              imageUrl: img.imageUrl,
              caption: img.caption ?? undefined,
              source: img.source ?? undefined,
              isPrimary: idx === 0,
              order: idx,
            }))
        }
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
        location: isEdit ? location.trim() : location.trim() || undefined,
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
              sectionType: secRow.sectionType,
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

      const failedParts: string[] = []

      // 진영 — 저장돼 있던 진영은 번호(id)를 실어야 서버가 지우지 않고 고친다
      const isSideUsed = (side: SideSlotDraft) =>
        Boolean(side.id || side.name.trim() || side.outcome) ||
        countryParticipants.some((cp) => cp.sideSlot === side.slot) ||
        personParticipants.some((pp) => pp.sideSlot === side.slot)
      const savedSides = origEv?.sides ?? []
      const keptSides = savedSides.slice(SIDE_SLOTS.length)
      const sidesToSync: SideSlotDraft[] =
        // 한쪽만 적었어도 맞은편까지 함께 저장한다
        sidesDraft.some(isSideUsed)
          ? sidesDraft
          : deployedUnits.length > 0
            ? [
                { slot: 'A', name: '', outcome: null },
                { slot: 'B', name: '', outcome: null },
              ]
            : []
      if (sidesToSync.length > 0 || savedSides.length > 0) {
        try {
          const syncedSides = await eventsApi.syncSides(saved.id, [
            ...sidesToSync.map((side, idx) => ({
              id: side.id,
              name: side.name.trim() || `${idx + 1}번째 편`,
              ...(side.id
                ? {}
                : { level: 'COALITION' as const, color: SIDE_COLORS[idx] }),
              // 화면에 없는 결과값(결론 없음 등)은 건드리지 않았다면 그대로 둔다
              outcome:
                side.outcome ??
                (OUTCOME_OPTIONS.some((option) => option.key === side.savedOutcome)
                  ? null
                  : undefined),
            })),
            ...keptSides.map((side) => ({ id: side.id, name: side.name })),
          ])
          const slotToSideId = new Map<EventAssistSideSlot, string>()
          sidesToSync.forEach((side, idx) => {
            const sideId = syncedSides[idx]?.id
            if (sideId) slotToSideId.set(side.slot, sideId)
          })
          const resolveSideId = (row: {
            sideSlot?: EventAssistSideSlot | null
            keptSideId?: string | null
          }) =>
            (row.sideSlot ? slotToSideId.get(row.sideSlot) : row.keptSideId) ??
            null

          await eventsApi.update(saved.id, {
            relatedCountries: countryParticipants.map((cp) => ({
              countryId: cp.isHistorical ? undefined : cp.id,
              historicalCountryId: cp.isHistorical ? cp.id : undefined,
              role: cp.role,
              roleDescription: cp.roleDescription.trim() || null,
              sideId: resolveSideId(cp),
            })),
            relatedPersons: personParticipants.map((pp) => ({
              personId: pp.personId,
              role: pp.role.trim() || undefined,
              note: pp.note.trim() || undefined,
              countryId: pp.countryId ?? undefined,
              historicalCountryId: pp.historicalCountryId ?? undefined,
              sideId: resolveSideId(pp),
            })),
          })

          if (deployedUnits.length > 0) {
            const existingUnits = isEdit
              ? await eventsApi.getSideUnits(saved.id)
              : []
            for (const [unitIdx, unitDraft] of deployedUnits.entries()) {
              const targetSideId =
                slotToSideId.get(unitDraft.sideSlot) ?? syncedSides[0]?.id
              if (
                !targetSideId ||
                existingUnits.some(
                  (row) => row.unit.id === unitDraft.militaryUnitId,
                )
              ) {
                continue
              }
              await eventsApi
                .addSideUnit(saved.id, targetSideId, {
                  militaryUnitId: unitDraft.militaryUnitId,
                  role: unitDraft.role ?? undefined,
                  note: unitDraft.note ?? undefined,
                  order: unitIdx,
                })
                .catch(() => failedParts.push(`부대 ${unitDraft.name}`))
            }
          }
        } catch (err) {
          failedParts.push(`맞선 편(${formatErrorMessage(err)})`)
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
              .catch(() => failedParts.push(`이어진 사건 ${relItem.title}`))
          }
        }

        if (treatyDraft.mode === 'link') {
          await treatiesApi
            .linkEvent(treatyDraft.treatyId, {
              eventId: saved.id,
              linkType: 'SIGNING',
            })
            .catch(() => failedParts.push('조약'))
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
            .catch(() => failedParts.push('조약'))
        }
      }

      return { saved, failedParts }
    },
    onSuccess: async ({ saved, failedParts }) => {
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      nav.back()
      if (!isEdit) {
        // 새 묶음 사건은 하위 사건을 채울 자리부터 보여 준다
        const landingTab = kind === 'COLLECTION' ? 'timeline' : undefined
        setTimeout(() => nav.toEventDetail(saved.id, landingTab), 80)
      }
      if (failedParts.length > 0) {
        Alert.alert(
          '사건은 저장했어요',
          `다만 이것은 저장하지 못했습니다: ${failedParts.join(', ')}`,
        )
      }
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('사건 저장 실패', formatErrorMessage(err))
    },
  })

  const handleSubmitPress = () => {
    if (!title.trim()) {
      goToStep('basic')
      Alert.alert('사건 이름이 비어 있어요', '이름만 적으면 등록할 수 있습니다.')
      return
    }
    const pendingCount =
      unmatchedCountries.length +
      unmatchedPersons.length +
      unmatchedUnits.length
    if (!isEdit && pendingCount > 0) {
      Alert.alert(
        `AI가 찾은 기록 ${pendingCount}건이 남았어요`,
        '아직 등록되지 않은 나라·인물·부대입니다. 함께 등록해 사건에 넣을까요?',
        [
          { text: '취소', style: 'cancel' },
          {
            text: '사건만 등록',
            onPress: () => saveMutation.mutate(),
          },
          {
            text: '함께 등록',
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
        <ScreenHeader title="사건 고치기" backIcon="close" onBack={handleClose} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  const resolvedCover = resolveImageUrl(coverUrl)
  const totalUnmatchedCount =
    unmatchedCountries.length + unmatchedPersons.length + unmatchedUnits.length
  const candidateBusy = Boolean(batchProgress || creatingCandidateKey)
  const saving = saveMutation.isPending || Boolean(batchProgress)
  const stepIndex = FORM_STEPS.findIndex((item) => item.key === step)
  const previousStep = FORM_STEPS[stepIndex - 1]
  const nextStep = FORM_STEPS[stepIndex + 1]
  const eventYear = toSignedYear(
    startField.era,
    Number.parseInt(startField.year, 10) || null,
  )
  const openPersonPicker = () => {
    setPersonSearchQ('')
    setPickerTarget('person')
    void handleFetchContemporaryLeaders()
  }

  const memberCounts = Object.fromEntries(
    sidesDraft.map(({ slot }) => [
      slot,
      {
        countries: countryParticipants.filter((row) => row.sideSlot === slot)
          .length,
        persons: personParticipants.filter((row) => row.sideSlot === slot)
          .length,
      },
    ]),
  )
  const change =
    <Value,>(setter: (next: Value) => void) =>
    (next: Value) => {
      setter(next)
      setDirty(true)
    }
  const patchSection = (sectionIndex: number, patch: Partial<SectionDraft>) => {
    setSections((prev) =>
      prev.map((section, index) =>
        index === sectionIndex ? { ...section, ...patch } : section,
      ),
    )
    setDirty(true)
  }

  const toggleNation = (nation: {
    id: string
    isHistorical: boolean
    name: string
    emoji?: string | null
  }) => {
    const uid = `${nation.isHistorical ? 'hc' : 'c'}-${nation.id}`
    setCountryParticipants((prev) =>
      prev.some((row) => row.uid === uid)
        ? prev.filter((row) => row.uid !== uid)
        : [
            ...prev,
            {
              ...nation,
              uid,
              role: prev.length === 0 ? 'INITIATOR' : 'PARTICIPANT',
              roleDescription: '',
            },
          ],
    )
    setDirty(true)
  }

  const linkExistingCountry = (
    candidate: EventFormAssistParticipant,
    match: { id: string; name: string; isHistorical: boolean },
  ) => {
    const uid = `${match.isHistorical ? 'hc' : 'c'}-${match.id}`
    setCountryParticipants((prev) =>
      prev.some((row) => row.uid === uid)
        ? prev
        : [
            ...prev,
            {
              uid,
              isHistorical: match.isHistorical,
              id: match.id,
              name: match.name,
              role: candidate.role || 'PARTICIPANT',
              roleDescription: candidate.roleDescription ?? '',
              sideSlot: isValidSideSlot(candidate.side) ? candidate.side : null,
            },
          ],
    )
    setUnmatchedCountries((prev) =>
      prev.filter((item) => item.name !== candidate.name),
    )
    setDirty(true)
    haptics.selection()
  }

  const togglePerson = (draft: PersonParticipantDraft) => {
    setPersonParticipants((prev) =>
      prev.some((row) => row.personId === draft.personId)
        ? prev.filter((row) => row.personId !== draft.personId)
        : [...prev, draft],
    )
    setDirty(true)
  }

  const openAiSheet = () => {
    setAiResult(null)
    setAiSheetOpen(true)
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <FormStepHeader
        step={step}
        aiLoading={aiLoading}
        onStep={goToStep}
        onClose={handleClose}
        onOpenAi={openAiSheet}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'domain' ? (
            <DomainStep
              domain={domain}
              eventType={eventType}
              typeKeys={displayedTypeKeys}
              showAllTypes={showAllTypes}
              onDomain={(nextDomain) => {
                if (nextDomain !== domain) setEventType(null)
                setDomain(nextDomain)
                setDirty(true)
              }}
              onType={change(setEventType)}
              onToggleAllTypes={() => setShowAllTypes((prev) => !prev)}
            />
          ) : null}

          {step === 'basic' ? (
            <>
              <View
                style={[
                  styles.titleCard,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="분야 바꾸기"
                  onPress={() => goToStep('domain')}
                  style={styles.domainLine}
                >
                  <EventDomainMark domain={domain} size={28} />
                  <Text
                    style={[
                      Typography.titleSm,
                      { color: colors.text.secondary },
                    ]}
                  >
                    {EVENT_DOMAINS[domain].label}
                    {eventType
                      ? ` · ${EVENT_TYPE_LABELS[eventType] ?? eventType}`
                      : ''}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={colors.text.muted}
                  />
                </Pressable>
                <GrowingInput
                  accessibilityLabel="사건 이름"
                  value={title}
                  onChangeText={change(setTitle)}
                  placeholder="사건 이름"
                  minHeight={32}
                  style={styles.titleInput}
                />
                <LineField
                  label="한 줄 설명"
                  aiFilled={aiFilled.has('한 줄 설명')}
                  value={subtitle}
                  onChangeText={change(setSubtitle)}
                  placeholder="다른 이름이나 핵심 의의"
                />
                <LineField
                  label="원어 이름"
                  aiFilled={aiFilled.has('원어 이름')}
                  value={originalTitle}
                  onChangeText={change(setOriginalTitle)}
                  placeholder="예: 壬辰倭亂"
                />
                {!isEdit && title.trim().length >= 2 && aiFilled.size === 0 ? (
                  <SheetButton
                    tone="quiet"
                    loading={aiLoading}
                    label={aiLoading ? '찾아보는 중' : 'AI로 나머지 채우기'}
                    onPress={() =>
                      void runEventAiAssist(title.trim(), undefined, {
                        keepExisting: true,
                      })
                    }
                  />
                ) : null}
              </View>

              <View style={styles.kindRow}>
                {(
                  [
                    {
                      key: 'SINGLE',
                      icon: 'ellipse',
                      label: '한 사건',
                      hint: '전투 하나, 조약 하나',
                    },
                    {
                      key: 'COLLECTION',
                      icon: 'git-branch',
                      label: '묶음 사건',
                      hint: '전쟁·혁명처럼 여럿',
                    },
                  ] as const
                ).map((option) => {
                  const selected = kind === option.key
                  return (
                    <Pressable
                      key={option.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        haptics.selection()
                        setKind(option.key)
                        setDirty(true)
                      }}
                      style={[
                        styles.kindCard,
                        {
                          backgroundColor: colors.bg.elevated,
                          borderColor: selected
                            ? colors.brand.primary
                            : colors.border.default,
                        },
                      ]}
                    >
                      <Ionicons
                        name={option.icon}
                        size={option.key === 'SINGLE' ? 14 : 20}
                        color={selected ? colors.brand.primary : colors.text.muted}
                        style={styles.kindIcon}
                      />
                      <Text
                        style={[
                          Typography.titleMd,
                          { color: colors.text.primary, fontWeight: '700' },
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text
                        style={[Typography.bodySm, { color: colors.text.muted }]}
                      >
                        {option.hint}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <EventSection icon="calendar-outline" title="언제">
                <PeriodField
                  start={startField}
                  end={endField}
                  onStart={change(setStartField)}
                  onEnd={change(setEndField)}
                />
                <LineField
                  label="그때 쓰던 날짜"
                  value={startDateOriginal}
                  onChangeText={change(setStartDateOriginal)}
                  placeholder="예: 선조 25년 4월 13일"
                />
              </EventSection>

              <EventSection icon="location-outline" title="어디서">
                <View>
                  <LineField
                    first
                    label="곳"
                    aiFilled={aiFilled.has('곳')}
                    value={location}
                    onChangeText={change(setLocation)}
                    placeholder="예: 한산도 앞바다"
                  />
                  <LineField
                    label="지금 지명"
                    aiFilled={aiFilled.has('지금 지명')}
                    value={locationNote}
                    onChangeText={change(setLocationNote)}
                    placeholder="예: 경상남도 통영시 한산면"
                  />
                </View>
              </EventSection>

              {parentLabel ? (
                <EventSection icon="git-merge-outline" title="상위 사건">
                    <View style={styles.pickedParent}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="상위 사건 바꾸기"
                        onPress={() => setPickerTarget('parentEvent')}
                        style={styles.flex}
                      >
                        <Text
                          style={[Typography.titleMd, { color: colors.text.primary }]}
                        >
                          {parentLabel}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="상위 사건 빼기"
                        hitSlop={10}
                        onPress={() => {
                          setParentEventId(null)
                          setDirty(true)
                        }}
                      >
                        <Ionicons name="close" size={18} color={colors.text.muted} />
                      </Pressable>
                    </View>
                </EventSection>
              ) : (
                <DashedSlot
                  card
                  icon="git-merge-outline"
                  label="상위 사건"
                  hint="한산도 대첩이라면 임진왜란처럼, 더 큰 사건이 있을 때만"
                  accessibilityLabel="더 큰 사건 고르기"
                  onPress={() => setPickerTarget('parentEvent')}
                />
              )}
            </>
          ) : null}

          {step === 'participants' ? (
            <>
              {totalUnmatchedCount > 0 ? (
                <View
                  style={[
                    styles.foundBar,
                    { backgroundColor: colors.brand.primarySoft },
                  ]}
                >
                  <Ionicons
                    name="sparkles"
                    size={16}
                    color={colors.brand.primary}
                  />
                  <Text
                    style={[
                      Typography.titleSm,
                      styles.flex,
                      { color: colors.text.primary },
                    ]}
                  >
                    {batchProgress
                      ? `${batchProgress.done}/${batchProgress.total} 등록하는 중`
                      : `AI가 찾은 기록 ${totalUnmatchedCount}건`}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={candidateBusy}
                    hitSlop={8}
                    onPress={() => void handleBatchCreateAllUnmatched()}
                  >
                    {batchProgress ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.brand.primary}
                      />
                    ) : (
                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.brand.primary, fontWeight: '700' },
                        ]}
                      >
                        모두 등록
                      </Text>
                    )}
                  </Pressable>
                </View>
              ) : null}

              {sidesDraft.length === 0 ? (
                <DashedSlot
                  card
                  icon="flag-outline"
                  label="맞선 편"
                  hint="전쟁·협상처럼 편이 갈렸을 때만"
                  accessibilityLabel="맞선 편 나누기"
                  onPress={() => {
                    setSidesDraft([
                      { slot: SIDE_SLOTS[0], name: '', outcome: null },
                      { slot: SIDE_SLOTS[1], name: '', outcome: null },
                    ])
                    setDirty(true)
                  }}
                />
              ) : (
                <EventSection icon="flag-outline" title="맞선 편">
                  <SidesBoard
                    sides={sidesDraft}
                    memberCounts={memberCounts}
                    onChange={(nextSides) => {
                      // 없어진 편에 있던 나라·인물은 편만 비운다
                      const liveSlots = new Set(nextSides.map((side) => side.slot))
                      if (nextSides.length < sidesDraft.length) {
                        const release = <Row extends { sideSlot?: EventAssistSideSlot | null }>(
                          row: Row,
                        ): Row =>
                          row.sideSlot && !liveSlots.has(row.sideSlot)
                            ? { ...row, sideSlot: null }
                            : row
                        setCountryParticipants((prev) => prev.map(release))
                        setPersonParticipants((prev) => prev.map(release))
                      }
                      setSidesDraft(nextSides)
                      setDirty(true)
                    }}
                  />
                </EventSection>
              )}

              {countryParticipants.length + unmatchedCountries.length === 0 ? (
                <DashedSlot
                  card
                  icon="earth-outline"
                  label="나라"
                  hint="어느 나라가 함께했나요"
                  accessibilityLabel="나라 고르기"
                  onPress={() => setPickerTarget('nation')}
                />
              ) : (
                <EventSection
                  icon="earth-outline"
                  title="나라"
                  count={countryParticipants.length}
                  rightAction={
                    <AddMoreButton
                      label="더 고르기"
                      accessibilityLabel="나라 고르기"
                      onPress={() => setPickerTarget('nation')}
                    />
                  }
                >
                  <CountryDraftList
                    countries={countryParticipants}
                    sides={sidesDraft}
                    onChange={change(setCountryParticipants)}
                  />
                  {unmatchedCountries.map((candidate) => (
                    <FoundCandidate
                      key={candidate.name}
                      icon="flag-outline"
                      name={candidate.name}
                      lines={[candidate.roleDescription]}
                      matches={candidate.possibleMatches}
                      busy={creatingCandidateKey === `country:${candidate.name}`}
                      disabled={candidateBusy}
                      onMatch={(matchId) => {
                        const match = candidate.possibleMatches?.find(
                          (item) => item.id === matchId,
                        )
                        if (match) linkExistingCountry(candidate, match)
                      }}
                      onAdd={() => void handleSingleCreateCountry(candidate)}
                      onDismiss={() =>
                        setUnmatchedCountries((prev) =>
                          prev.filter((item) => item.name !== candidate.name),
                        )
                      }
                    />
                  ))}
                </EventSection>
              )}

              {personParticipants.length + unmatchedPersons.length === 0 ? (
                <DashedSlot
                  card
                  icon="people-outline"
                  label="인물"
                  hint="누가 그 자리에 있었나요"
                  accessibilityLabel="인물 고르기"
                  onPress={openPersonPicker}
                />
              ) : (
                <EventSection
                  icon="people-outline"
                  title="인물"
                  count={personParticipants.length}
                  rightAction={
                    <AddMoreButton
                      label="더 고르기"
                      accessibilityLabel="인물 고르기"
                      onPress={openPersonPicker}
                    />
                  }
                >
                  <PersonDraftList
                    persons={personParticipants}
                    sides={sidesDraft}
                    onChange={change(setPersonParticipants)}
                  />
                  {unmatchedPersons.map((candidate) => (
                    <FoundCandidate
                      key={candidate.name}
                      icon="person-outline"
                      name={candidate.name}
                      tag={candidate.originalName}
                      lines={[candidate.role, candidate.note]}
                      busy={creatingCandidateKey === `person:${candidate.name}`}
                      disabled={candidateBusy}
                      onAdd={() => void handleSingleCreatePerson(candidate)}
                      onDismiss={() =>
                        setUnmatchedPersons((prev) =>
                          prev.filter((item) => item.name !== candidate.name),
                        )
                      }
                    />
                  ))}
                </EventSection>
              )}

              {deployedUnits.length + unmatchedUnits.length > 0 ? (
                <EventSection
                  icon="shield-outline"
                  title="부대"
                  count={deployedUnits.length}
                >
                  <UnitDraftList
                    units={deployedUnits}
                    sides={sidesDraft}
                    onChange={change(setDeployedUnits)}
                  />
                  {unmatchedUnits.map((candidate) => (
                    <FoundCandidate
                      key={candidate.name}
                      icon="shield-outline"
                      name={candidate.name}
                      tag={candidate.countryName}
                      lines={[candidate.note]}
                      busy={creatingCandidateKey === `unit:${candidate.name}`}
                      disabled={candidateBusy}
                      onAdd={() => void handleSingleCreateUnit(candidate)}
                      onDismiss={() =>
                        setUnmatchedUnits((prev) =>
                          prev.filter((item) => item.name !== candidate.name),
                        )
                      }
                    />
                  ))}
                </EventSection>
              ) : null}
            </>
          ) : null}

          {step === 'story' ? (
            <>
              <EventSection icon="book-outline" title="이야기">
                <StoryBlock
                  first
                  label="개요"
                  aiFilled={aiFilled.has('개요')}
                  value={description}
                  onChangeText={change(setDescription)}
                  placeholder="무슨 일이 있었나요"
                />
                <StoryBlock
                  label="배경"
                  value={background}
                  onChangeText={change(setBackground)}
                  placeholder="왜 일어났나요"
                />
                {sections.map((section, sectionIndex) => (
                  <View
                    key={section.id ?? `new-${sectionIndex}`}
                    style={[
                      styles.story,
                      styles.storyDivider,
                      { borderTopColor: colors.border.hairline },
                    ]}
                  >
                    <View style={styles.sectionHead}>
                      <View style={styles.flex}>
                        <GrowingInput
                          accessibilityLabel={`${sectionIndex + 1}번째 단락 제목`}
                          value={section.title}
                          onChangeText={(nextTitle) =>
                            patchSection(sectionIndex, { title: nextTitle })
                          }
                          placeholder="단락 제목"
                          style={styles.sectionTitle}
                        />
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${section.title || '이 단락'} 빼기`}
                        hitSlop={10}
                        onPress={() => {
                          setSections((prev) =>
                            prev.filter((_, index) => index !== sectionIndex),
                          )
                          setDirty(true)
                        }}
                      >
                        <Ionicons
                          name="close"
                          size={18}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    </View>
                    <GrowingInput
                      accessibilityLabel={`${sectionIndex + 1}번째 단락 내용`}
                      value={section.content}
                      onChangeText={(nextContent) =>
                        patchSection(sectionIndex, { content: nextContent })
                      }
                      placeholder="어떻게 흘러갔나요"
                      minHeight={72}
                      style={styles.storyText}
                    />
                  </View>
                ))}
                {kind === 'COLLECTION' ? (
                  <Text
                    style={[
                      Typography.bodySm,
                      {
                        color:
                          writtenDevelopments.length > 0
                            ? colors.text.danger
                            : colors.text.muted,
                      },
                    ]}
                  >
                    {writtenDevelopments.length > 0
                      ? '묶음 사건에는 전개 단락을 둘 수 없어요. 하위 사건으로 옮기고 여기서는 빼 주세요.'
                      : '묶음 사건의 전개는 등록한 뒤 하위 사건으로 채워요. AI가 찾아 줄 수도 있습니다.'}
                  </Text>
                ) : (
                  <TextAddButton
                    label="전개 단락 더하기"
                    onPress={() => {
                      setSections((prev) => [...prev, { title: '', content: '' }])
                      setDirty(true)
                    }}
                  />
                )}
                <StoryBlock
                  label="그 뒤"
                  value={aftermath}
                  onChangeText={change(setAftermath)}
                  placeholder="무엇이 달라졌나요"
                />
              </EventSection>

              {!isEdit &&
              (relatedEventsDraft.length > 0 || treatyDraft.mode !== 'none') ? (
                <EventSection icon="link-outline" title="함께 이어질 기록">
                  {treatyDraft.mode !== 'none' ? (
                    <LinkedRow
                      name={
                        treatyDraft.mode === 'link'
                          ? treatyDraft.treatyName
                          : treatyDraft.name
                      }
                      note={
                        treatyDraft.mode === 'link'
                          ? '이미 있는 조약'
                          : '조약도 새로 등록'
                      }
                      onRemove={() => setTreatyDraft({ mode: 'none' })}
                    />
                  ) : null}
                  {relatedEventsDraft.map((related) => (
                    <LinkedRow
                      key={related.relatedEventId}
                      name={related.title}
                      note={related.description}
                      onRemove={() =>
                        setRelatedEventsDraft((prev) =>
                          prev.filter(
                            (item) =>
                              item.relatedEventId !== related.relatedEventId,
                          ),
                        )
                      }
                    />
                  ))}
                </EventSection>
              ) : null}

              {resolvedCover ? (
                <EventSection icon="image-outline" title="대표 사진">
                      <Image
                        source={{ uri: resolvedCover }}
                        style={styles.cover}
                        contentFit="cover"
                      />
                      <View style={styles.chipWrap}>
                        <ChoiceChip
                          label={uploadingCover ? '올리는 중' : '바꾸기'}
                          selected={false}
                          onPress={() => void handlePickCover()}
                        />
                        <ChoiceChip
                          label="빼기"
                          selected={false}
                          onPress={() => {
                            setCoverUrl(null)
                            setDirty(true)
                          }}
                        />
                      </View>
                </EventSection>
              ) : (
                <DashedSlot
                  card
                  icon="image-outline"
                  label="대표 사진"
                  hint="그림이나 사진 한 장"
                  accessibilityLabel="사진 고르기"
                  loading={uploadingCover}
                  onPress={() => void handlePickCover()}
                />
              )}

              <EventSection
                icon="pricetag-outline"
                title="키워드"
                count={keywords.length}
              >
                {keywords.length > 0 ? (
                  <View style={styles.chipWrap}>
                    {keywords.map((keyword) => (
                      <Pressable
                        key={keyword}
                        accessibilityRole="button"
                        accessibilityLabel={`${keyword} 빼기`}
                        onPress={() => {
                          setKeywords((prev) =>
                            prev.filter((item) => item !== keyword),
                          )
                          setDirty(true)
                        }}
                        style={[
                          styles.keyword,
                          { backgroundColor: colors.bg.subtle },
                        ]}
                      >
                        <Text
                          style={[
                            Typography.titleSm,
                            { color: colors.text.secondary },
                          ]}
                        >
                          {keyword}
                        </Text>
                        <Ionicons
                          name="close"
                          size={13}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                <View
                  style={[
                    styles.keywordInputRow,
                    { backgroundColor: colors.bg.subtle },
                  ]}
                >
                  <TextInput
                    accessibilityLabel="키워드"
                    value={keywordDraft}
                    onChangeText={setKeywordDraft}
                    placeholder="키워드 적기"
                    placeholderTextColor={colors.text.muted}
                    returnKeyType="done"
                    onSubmitEditing={addKeyword}
                    style={[styles.keywordInput, { color: colors.text.primary }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="키워드 넣기"
                    onPress={addKeyword}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="add-circle"
                      size={26}
                      color={
                        keywordDraft.trim()
                          ? colors.brand.primary
                          : colors.border.strong
                      }
                    />
                  </Pressable>
                </View>
              </EventSection>
            </>
          ) : null}

          {!isEdit && dirty ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleResetForm}
              hitSlop={6}
              style={styles.reset}
            >
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                모두 지우고 처음부터
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.bg.elevated,
              borderTopColor: colors.border.default,
            },
          ]}
        >
          {previousStep ? (
            <View style={styles.flex}>
              <SheetButton
                tone="quiet"
                label="이전"
                onPress={() => goToStep(previousStep.key)}
              />
            </View>
          ) : null}
          {nextStep && isEdit ? (
            <View style={styles.flex}>
              <SheetButton
                tone="quiet"
                label="다음"
                onPress={() => goToStep(nextStep.key)}
              />
            </View>
          ) : null}
          <View style={styles.footerMain}>
            {nextStep && !isEdit ? (
              <SheetButton label="다음" onPress={() => goToStep(nextStep.key)} />
            ) : (
              <SheetButton
                label={isEdit ? '저장' : '사건 등록'}
                loading={saving}
                onPress={handleSubmitPress}
              />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      <EventAiSheet
        visible={aiSheetOpen}
        loading={aiLoading}
        seedText={title}
        overwrite={aiOverwrite}
        result={aiResult}
        onOverwrite={setAiOverwrite}
        onRun={(promptText, modelId) =>
          void runEventAiAssist(promptText, modelId)
        }
        onUndo={aiUndoSnapshot ? handleUndoAi : undefined}
        onShowFound={() => {
          setAiSheetOpen(false)
          goToStep('participants')
        }}
        onClose={() => setAiSheetOpen(false)}
      />

      <NationPicker
        visible={pickerTarget === 'nation'}
        modernCountries={countriesQuery.data ?? []}
        historicalCountries={histCountriesQuery.data ?? []}
        pickedUids={new Set(countryParticipants.map((row) => row.uid))}
        eventYear={eventYear}
        onToggle={toggleNation}
        onClose={() => setPickerTarget(null)}
      />

      <PersonPicker
        visible={pickerTarget === 'person'}
        query={personSearchQ}
        onQuery={setPersonSearchQ}
        persons={personSearchQuery.data ?? []}
        leaders={leaderCandidates}
        loading={loadingLeaders || personSearchQuery.isFetching}
        hasEventYear={eventYear !== null}
        pickedIds={new Set(personParticipants.map((row) => row.personId))}
        onToggle={togglePerson}
        onClose={() => setPickerTarget(null)}
      />

      <EntityPickerModal
        visible={pickerTarget === 'parentEvent'}
        title="더 큰 사건 고르기"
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

function StoryBlock({
  label,
  aiFilled,
  first = false,
  value,
  onChangeText,
  placeholder,
}: {
  label: string
  aiFilled?: boolean
  first?: boolean
  value: string
  onChangeText: (next: string) => void
  placeholder: string
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.story,
        !first && [
          styles.storyDivider,
          { borderTopColor: colors.border.hairline },
        ],
      ]}
    >
      <FieldLabel label={label} aiFilled={aiFilled} />
      <GrowingInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        minHeight={48}
        style={styles.storyText}
      />
    </View>
  )
}

function LinkedRow({
  name,
  note,
  onRemove,
}: {
  name: string
  note?: string | null
  onRemove: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.linkedRow}>
      <View style={styles.flex}>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {name}
        </Text>
        {note ? (
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {note}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name} 잇지 않기`}
        onPress={onRemove}
        hitSlop={10}
      >
        <Ionicons name="close" size={18} color={colors.text.muted} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    padding: Space.lg,
    paddingTop: Space.sm,
    paddingBottom: 32,
    gap: Space.md,
  },
  titleCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg,
    gap: 8,
  },
  domainLine: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
  },
  titleInput: { fontSize: 23, lineHeight: 32, fontWeight: '800' },
  kindRow: { flexDirection: 'row', gap: 10 },
  kindCard: {
    flex: 1,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
    padding: 14,
    gap: 3,
  },
  kindIcon: { height: 22, lineHeight: 22 },
  pickedParent: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foundBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 46,
    paddingHorizontal: Space.lg,
    borderRadius: Radii.md,
  },
  story: { gap: 6 },
  storyDivider: { borderTopWidth: 1, paddingTop: 14 },
  storyText: { fontSize: 15, lineHeight: 25 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  sectionTitle: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  linkedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cover: { width: '100%', height: 170, borderRadius: Radii.md },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  keyword: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: Radii.pill,
  },
  keywordInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.md,
    paddingLeft: 14,
    paddingRight: 10,
    height: 46,
  },
  keywordInput: { flex: 1, height: 46, fontSize: 15, outlineWidth: 0 },
  reset: { alignSelf: 'center', paddingVertical: 10 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: Space.lg,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerMain: { flex: 2 },
})
