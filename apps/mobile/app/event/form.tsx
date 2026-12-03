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
  aiApi,
  countriesApi,
  eventsApi,
  historicalCountriesApi,
  personsApi,
  qk,
  uploadApi,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import type { CreateEventPayload } from '@/src/shared/api/types'
import {
  buildEventIsoString,
  formatPersonLifespan,
  parseEventIsoDate,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, stripHtmlToPlain } from '@/src/shared/lib/text'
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

interface CountryParticipantDraft {
  uid: string
  isHistorical: boolean
  id: string
  name: string
  emoji?: string | null
  role: string
  roleDescription: string
}

interface PersonParticipantDraft {
  personId: string
  name: string
  role: string
  note: string
}

interface AiUndoSnapshot {
  title: string
  subtitle: string
  kind: 'SINGLE' | 'COLLECTION'
  domain: EventDomainKey
  eventType: string | null
  parentEventId: string | null
  startField: HistoricalDateFieldValue
  endField: HistoricalDateFieldValue
  location: string
  locationNote: string
  description: string
  keywords: string[]
  countryParticipants: CountryParticipantDraft[]
  personParticipants: PersonParticipantDraft[]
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

  // Step 1 분야 선택 인트로 (웹 EventRegisterModal의 DomainEntryStage 동일 개념)
  const [introStageOpen, setIntroStageOpen] = useState(
    !isEdit && !hasInitialPreset,
  )
  const [sectionTab, setSectionTab] = useState<FormSectionFilter>('all')

  // AI 상태
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiSummaryNote, setAiSummaryNote] = useState<string | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<AiUndoSnapshot | null>(
    null,
  )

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

  // 피커 모달 상태
  const [pickerTarget, setPickerTarget] = useState<
    null | 'modernCountry' | 'histCountry' | 'person' | 'parentEvent'
  >(null)
  const [personSearchQ, setPersonSearchQ] = useState('')

  const personSearchQuery = useQuery({
    queryKey: qk.persons.search(personSearchQ),
    queryFn: () => personsApi.search(personSearchQ, 30),
    enabled: pickerTarget === 'person',
  })

  // 초기 국가 프리셋 적용 (신규 등록 시)
  useEffect(() => {
    if (isEdit || !params.countryId || !countriesQuery.data) return
    const found = countriesQuery.data.find((c) => c.id === params.countryId)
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
  }, [isEdit, params.countryId, countriesQuery.data, countryParticipants.length])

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
    setDescription(stripHtmlToPlain(ev.description))
    setBackground(stripHtmlToPlain(ev.background))
    setAftermath(stripHtmlToPlain(ev.aftermath))

    setSections(
      (ev.eventSections ?? []).map((s) => ({
        id: s.id,
        title: s.title,
        content: stripHtmlToPlain(s.content),
      })),
    )
    setKeywords(ev.keywords ?? [])

    setCountryParticipants([
      ...(ev.relatedCountries ?? []).map((c) => ({
        uid: `c-${c.id}`,
        isHistorical: false,
        id: c.id,
        name: c.name,
        emoji: c.flagEmoji,
        role: c.role ?? 'PARTICIPANT',
        roleDescription: c.roleDescription ?? '',
      })),
      ...(ev.relatedHistoricalCountries ?? []).map((hc) => ({
        uid: `hc-${hc.id}`,
        isHistorical: true,
        id: hc.id,
        name: hc.name,
        emoji: null,
        role: hc.role ?? 'PARTICIPANT',
        roleDescription: hc.roleDescription ?? '',
      })),
    ])

    setPersonParticipants(
      (ev.relatedPersons ?? []).map((rp) => ({
        personId: rp.personId,
        name: rp.person ? formatPersonDisplayName(rp.person) : '인물',
        role: rp.role ?? '',
        note: rp.note ?? '',
      })),
    )

    setHydrated(true)
  }, [isEdit, hydrated, detailQuery.data])

  /**
   * AI 사건 초안 실행 (POST /ai/assist/event-form — web-admin runEventAiAssist 동기화)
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
      const res = await aiApi.assistEventForm({
        promptOrText: trimmed,
        currentTitle: title.trim() || undefined,
        currentDomain: domain || undefined,
        preferredModel: modelToUse,
      })

      setAiUndoSnapshot({
        title,
        subtitle,
        kind,
        domain,
        eventType,
        parentEventId,
        startField: { ...startField },
        endField: { ...endField },
        location,
        locationNote,
        description,
        keywords: [...keywords],
        countryParticipants: [...countryParticipants],
        personParticipants: [...personParticipants],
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

      // 참여국 매칭 (ID 우선 → 이름 매칭 폴백)
      const modList = countriesQuery.data ?? []
      const histList = histCountriesQuery.data ?? []
      const mappedCountries: CountryParticipantDraft[] = []
      const seenUids = new Set<string>()

      for (const part of res.participants ?? []) {
        let histId = part.matchedHistoricalCountryId
        let modId = part.matchedCountryId
        let resolvedName = part.name
        let emoji: string | null | undefined = null

        if (histId) {
          const hFound = histList.find((h) => h.id === histId)
          if (hFound) resolvedName = hFound.name
        } else if (modId) {
          const mFound = modList.find((m) => m.id === modId)
          if (mFound) {
            resolvedName = mFound.name
            emoji = mFound.flagEmoji
          }
        } else if (part.name) {
          const hByName = histList.find((h) => h.name === part.name)
          if (hByName) {
            histId = hByName.id
            resolvedName = hByName.name
          } else {
            const mByName = modList.find((m) => m.name === part.name)
            if (mByName) {
              modId = mByName.id
              resolvedName = mByName.name
              emoji = mByName.flagEmoji
            }
          }
        }

        if (!histId && !modId) continue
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
        })
      }

      if (mappedCountries.length > 0) {
        if (shouldOverwrite || countryParticipants.length === 0) {
          setCountryParticipants(mappedCountries)
          filledCount += 1
        } else {
          const existingSet = new Set(countryParticipants.map((x) => x.uid))
          const additions = mappedCountries.filter((x) => !existingSet.has(x.uid))
          if (additions.length > 0) {
            setCountryParticipants([...countryParticipants, ...additions])
            filledCount += 1
          }
        }
      }

      // 참여 인물 매칭
      if (res.persons && res.persons.length > 0) {
        const mappedPersons: PersonParticipantDraft[] = res.persons
          .filter((p) => Boolean(p.personId))
          .map((p) => ({
            personId: p.personId,
            name: p.name,
            role: p.role ?? '',
            note: '',
          }))
        if (mappedPersons.length > 0) {
          if (shouldOverwrite || personParticipants.length === 0) {
            setPersonParticipants(mappedPersons)
            filledCount += 1
          }
        }
      }

      // 분야 선택 인트로가 열려 있었다면 본 폼으로 즉시 전환
      if (introStageOpen) {
        setIntroStageOpen(false)
      }

      const sec = (res.latencyMs / 1000).toFixed(1)
      setAiSummaryNote(
        `${filledCount}개 항목 자동 채움 완료 (${res.modelName} · ${sec}초)`,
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
    setKind(aiUndoSnapshot.kind)
    setDomain(aiUndoSnapshot.domain)
    setEventType(aiUndoSnapshot.eventType)
    setParentEventId(aiUndoSnapshot.parentEventId)
    setStartField(aiUndoSnapshot.startField)
    setEndField(aiUndoSnapshot.endField)
    setLocation(aiUndoSnapshot.location)
    setLocationNote(aiUndoSnapshot.locationNote)
    setDescription(aiUndoSnapshot.description)
    setKeywords(aiUndoSnapshot.keywords)
    setCountryParticipants(aiUndoSnapshot.countryParticipants)
    setPersonParticipants(aiUndoSnapshot.personParticipants)
    setAiUndoSnapshot(null)
    setAiSummaryNote('이전 값으로 복원되었습니다.')
    haptics.selection()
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
          setDescription('')
          setBackground('')
          setAftermath('')
          setSections([])
          setKeywords([])
          setCountryParticipants([])
          setPersonParticipants([])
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
      (countriesQuery.data ?? []).map((c) => ({
        id: c.id,
        label: c.name,
        subtitle: c.capital ? `수도 ${c.capital}` : c.fullName,
        emoji: c.flagEmoji,
      })),
    [countriesQuery.data],
  )

  const histOptions: PickerOption[] = useMemo(
    () =>
      (histCountriesQuery.data ?? []).map((hc) => ({
        id: hc.id,
        label: hc.name,
        subtitle: hc.enName,
      })),
    [histCountriesQuery.data],
  )

  const personOptions: PickerOption[] = useMemo(
    () =>
      (personSearchQuery.data ?? []).map((p) => ({
        id: p.id,
        label: formatPersonDisplayName(p),
        subtitle: formatPersonLifespan(p),
        imageUrl: p.profileImageUrl,
      })),
    [personSearchQuery.data],
  )

  const parentOptions: PickerOption[] = useMemo(
    () =>
      (parentCandidatesQuery.data ?? [])
        .filter((e) => e.id !== editId)
        .map((e) => ({
          id: e.id,
          label: e.title,
          subtitle: e.subtitle,
          badge: EVENT_DOMAINS[e.domain]?.label,
        })),
    [parentCandidatesQuery.data, editId],
  )

  const parentLabel = useMemo(() => {
    if (!parentEventId) return '최상위 사건 (없음)'
    const found =
      parentCandidatesQuery.data?.find((e) => e.id === parentEventId)?.title ||
      detailQuery.data?.parentEvent?.title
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
        description: description.trim() || undefined,
        background: background.trim() || undefined,
        aftermath: aftermath.trim() || undefined,
        keywords,
        eventImages: coverUrl
          ? [{ imageUrl: coverUrl, isPrimary: true, order: 0 }]
          : undefined,
        eventSections: sections
          .filter((s) => s.title.trim() || s.content.trim())
          .map((s, idx) => ({
            id: s.id,
            title: s.title.trim() || `단락 ${idx + 1}`,
            content: s.content.trim(),
            order: idx,
          })),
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
        })),
      }

      if (isEdit && editId) {
        return eventsApi.update(editId, payload)
      }
      return eventsApi.create(payload)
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
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="사건 수정" backIcon="close" onBack={handleClose} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  const resolvedCover = resolveImageUrl(coverUrl)
  const showBasic = sectionTab === 'all' || sectionTab === 'basic'
  const showParticipants = sectionTab === 'all' || sectionTab === 'participants'
  const showContext = sectionTab === 'all' || sectionTab === 'context'

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      {/* 헤더: 제목 + ⚡ AI 초안 버튼 */}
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
              setAiPanelOpen((v) => !v)
            }}
          />
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* === STEP 1: web-admin DomainEntryStage (분야 & 세부 선택 인트로) === */}
        {introStageOpen ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* AI로 한 번에 시작하기 배너 */}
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
                <Text style={[Typography.caption, { color: colors.text.secondary, marginTop: 2 }]}>
                  사건명이나 원문을 넣으면 분야·연대·참여국·개요를 자동 작성합니다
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
              {EVENT_DOMAIN_ORDER.map((dk) => {
                const def = EVENT_DOMAINS[dk]
                const barColor = getDomainBarColor(dk, scheme)
                const selected = domain === dk
                return (
                  <Pressable
                    key={dk}
                    onPress={() => {
                      haptics.selection()
                      setDomain(dk)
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
                          { color: colors.text.primary },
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

            {/* 선택된 분야의 추천 세부 유형 빠른 진입 */}
            <SectionCard title={`${EVENT_DOMAINS[domain].label} › 세부 유형 선택 (선택)`}>
              <View style={styles.chipWrap}>
                {(DOMAIN_RECOMMENDED_TYPES[domain] ?? []).map((tk) => (
                  <Pressable
                    key={tk}
                    onPress={() => {
                      haptics.light()
                      setEventType(tk)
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
                    <Text style={[Typography.caption, { color: colors.text.primary }]}>
                      {EVENT_TYPE_LABELS[tk] ?? tk}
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
          /* === STEP 2: 본 양식 + AI 초안 패널 + 구획 네비게이션 === */
          <>
            {/* 상단 선택된 분야 요약 + 구획 필터 바 */}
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
                    { key: 'participants', label: `참여 주체 (${countryParticipants.length + personParticipants.length})` },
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
              {/* AI 사건 초안 도우미 패널 */}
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

              {showBasic ? (
                <>
                  {/* 기본 정보 · 분류 */}
                  <SectionCard title="기본 정보 · 분류">
                    <View style={styles.formStack}>
                      <View>
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          사건명 (필수) *
                        </Text>
                        <TextInput
                          value={title}
                          onChangeText={(t) => {
                            setTitle(t)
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

                        {/* 사건명 기반 원클릭 AI 자동 채우기 (web-admin AiInlineQuickFillButton) */}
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
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          부제 · 이칭 · 핵심 의의
                        </Text>
                        <TextInput
                          value={subtitle}
                          onChangeText={(t) => {
                            setSubtitle(t)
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
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          원어·한자 사건명
                        </Text>
                        <TextInput
                          value={originalTitle}
                          onChangeText={(t) => {
                            setOriginalTitle(t)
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

                      {/* 사건 형태 */}
                      <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                        사건 구조
                      </Text>
                      <View style={styles.chipWrap}>
                        {(
                          [
                            { key: 'SINGLE', label: '단일 사건' },
                            { key: 'COLLECTION', label: '묶음 사건 (전쟁·연속사건)' },
                          ] as const
                        ).map((k) => {
                          const active = kind === k.key
                          return (
                            <Pressable
                              key={k.key}
                              onPress={() => {
                                setKind(k.key)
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
                                {k.label}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>

                      {/* 분야 */}
                      <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                        분야 (1단계)
                      </Text>
                      <View style={styles.chipWrap}>
                        {EVENT_DOMAIN_ORDER.map((dk) => {
                          const def = EVENT_DOMAINS[dk]
                          const barColor = getDomainBarColor(dk, scheme)
                          const active = domain === dk
                          return (
                            <Pressable
                              key={dk}
                              onPress={() => {
                                haptics.selection()
                                setDomain(dk)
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

                      {/* 세부 분야 */}
                      <View style={styles.rowBetween}>
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          세부 유형 (2단계 · 선택)
                        </Text>
                        <Pressable onPress={() => setShowAllTypes((v) => !v)}>
                          <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                            {showAllTypes ? '추천만 보기' : '전체 39종 보기'}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={styles.chipWrap}>
                        {displayedTypeKeys.map((tk) => {
                          const active = eventType === tk
                          return (
                            <Pressable
                              key={tk}
                              onPress={() => {
                                haptics.selection()
                                setEventType(active ? null : tk)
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
                                {EVENT_TYPE_LABELS[tk] ?? tk}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>
                    </View>
                  </SectionCard>

                  {/* 시점 · 장소 */}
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
                        onChangeText={(t) => {
                          setStartDateOriginal(t)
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
                        onChangeText={(t) => {
                          setLocation(t)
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
                        onChangeText={(t) => {
                          setLocationNote(t)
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
                  {/* 참여 국가 */}
                  <SectionCard
                    title="참여 국가 · 정치체"
                    count={countryParticipants.length}
                    rightAction={
                      <View style={styles.inlineBtns}>
                        <Pressable onPress={() => setPickerTarget('modernCountry')}>
                          <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                            + 현대국
                          </Text>
                        </Pressable>
                        <Pressable onPress={() => setPickerTarget('histCountry')}>
                          <Text style={[Typography.caption, { color: colors.brand.primary }]}>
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
                            <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                              {cp.emoji ? `${cp.emoji} ` : ''}
                              {cp.name}
                              {cp.isHistorical ? ' (역사)' : ''}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setCountryParticipants((prev) =>
                                  prev.filter((_, i) => i !== idx),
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

                          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View style={styles.inlineBtns}>
                              {COUNTRY_ROLES.map((r) => {
                                const active = cp.role === r.key
                                return (
                                  <Pressable
                                    key={r.key}
                                    onPress={() => {
                                      const copy = [...countryParticipants]
                                      copy[idx] = { ...copy[idx], role: r.key }
                                      setCountryParticipants(copy)
                                      setDirty(true)
                                    }}
                                    style={[
                                      styles.miniRoleChip,
                                      active
                                        ? { backgroundColor: colors.brand.primary }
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
                                      {r.label}
                                    </Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          </ScrollView>

                          <TextInput
                            value={cp.roleDescription}
                            onChangeText={(t) => {
                              const copy = [...countryParticipants]
                              copy[idx] = { ...copy[idx], roleDescription: t }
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
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
                          상단 + 현대국 / + 역사국 버튼 또는 ⚡ AI 초안으로 자동 연결할 수 있습니다.
                        </Text>
                      ) : null}
                    </View>
                  </SectionCard>

                  {/* 참여 인물 */}
                  <SectionCard
                    title="참여 인물"
                    count={personParticipants.length}
                    rightAction={
                      <Pressable
                        onPress={() => {
                          setPersonSearchQ('')
                          setPickerTarget('person')
                        }}
                      >
                        <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                          + 인물 연결
                        </Text>
                      </Pressable>
                    }
                  >
                    <View style={styles.formStack}>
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
                            <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                              {pp.name}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setPersonParticipants((prev) =>
                                  prev.filter((_, i) => i !== idx),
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
                            value={pp.role}
                            onChangeText={(t) => {
                              const copy = [...personParticipants]
                              copy[idx] = { ...copy[idx], role: t }
                              setPersonParticipants(copy)
                              setDirty(true)
                            }}
                            placeholder="역할 (예: 삼도수군통제사, 협상 대표)"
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
                            onChangeText={(t) => {
                              const copy = [...personParticipants]
                              copy[idx] = { ...copy[idx], note: t }
                              setPersonParticipants(copy)
                              setDirty(true)
                            }}
                            placeholder="인물 시점 서술 메모 (선택)"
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
                      {personParticipants.length === 0 ? (
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
                          연결된 인물이 없습니다.
                        </Text>
                      ) : null}
                    </View>
                  </SectionCard>
                </>
              ) : null}

              {showContext ? (
                <>
                  {/* 서사 본문 · 단락 · 키워드 */}
                  <SectionCard
                    title="역사 서술 · 단락"
                    rightAction={
                      <Pressable
                        onPress={() => {
                          setSections((prev) => [...prev, { title: '', content: '' }])
                          setDirty(true)
                        }}
                      >
                        <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                          + 전개 단락 추가
                        </Text>
                      </Pressable>
                    }
                  >
                    <View style={styles.formStack}>
                      <View>
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          개요 설명
                        </Text>
                        <TextInput
                          value={description}
                          onChangeText={(t) => {
                            setDescription(t)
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
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          배경 (선택)
                        </Text>
                        <TextInput
                          value={background}
                          onChangeText={(t) => {
                            setBackground(t)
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

                      {sections.map((sec, idx) => (
                        <View
                          key={sec.id ?? `evsec-${idx}`}
                          style={[
                            styles.subBox,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.rowBetween}>
                            <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                              전개 단락 #{idx + 1}
                            </Text>
                            <Pressable
                              onPress={() => {
                                setSections((prev) => prev.filter((_, i) => i !== idx))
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
                            value={sec.title}
                            onChangeText={(t) => {
                              const copy = [...sections]
                              copy[idx] = { ...copy[idx], title: t }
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
                            value={sec.content}
                            onChangeText={(t) => {
                              const copy = [...sections]
                              copy[idx] = { ...copy[idx], content: t }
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
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                          여파 및 역사적 영향 (선택)
                        </Text>
                        <TextInput
                          value={aftermath}
                          onChangeText={(t) => {
                            setAftermath(t)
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

                  {/* 상위 사건 · 키워드 · 대표 이미지 */}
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
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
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
                          <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
                        </View>
                      </Pressable>

                      {/* 키워드 */}
                      <View>
                        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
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
                            <Text style={[Typography.caption, { color: colors.brand.primary }]}>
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
                                  setKeywords((prev) => prev.filter((x) => x !== kw))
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
                                  style={[Typography.caption, { color: colors.text.secondary }]}
                                >
                                  #{kw} ×
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </View>

                      {/* 대표 이미지 */}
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
                              <Text style={[Typography.caption, { color: colors.text.primary }]}>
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
                              <Text style={[Typography.caption, { color: colors.status.danger }]}>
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
                              <Text style={[Typography.caption, { color: colors.text.secondary }]}>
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

        {/* === web-admin PersonRegisterModalStickyFooter 동기화 (하단 고정 액션 바) === */}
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
                <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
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
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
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
                    <Text style={[Typography.caption, { color: colors.text.muted }]}>
                      초기화
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                disabled={saveMutation.isPending}
                onPress={() => saveMutation.mutate()}
                style={({ pressed }) => [
                  styles.footerPrimaryBtn,
                  {
                    backgroundColor: colors.brand.primary,
                    opacity: saveMutation.isPending ? 0.55 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                {saveMutation.isPending ? (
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

      {/* 피커 모달 */}
      <EntityPickerModal
        visible={pickerTarget === 'modernCountry'}
        title="참여 현대 국가 추가"
        options={modernOptions}
        allowClear={false}
        onSelect={(opt) => {
          if (!opt) return
          if (!countryParticipants.some((x) => !x.isHistorical && x.id === opt.id)) {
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
          if (!countryParticipants.some((x) => x.isHistorical && x.id === opt.id)) {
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
          if (!personParticipants.some((x) => x.personId === opt.id)) {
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
