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
import * as ImagePicker from 'expo-image-picker'
import { useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  aiApi,
  countriesApi,
  dynastiesApi,
  historicalCountriesApi,
  personsApi,
  qk,
  uploadApi,
} from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { CreatePersonPayload, DateInfoPayload } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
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
  AvatarThumb,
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
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const DEATH_TYPES = [
  { key: 'NATURAL', label: '자연사' },
  { key: 'ILLNESS', label: '병사' },
  { key: 'BATTLE', label: '전사' },
  { key: 'ASSASSINATION', label: '암살' },
  { key: 'EXECUTION', label: '처형' },
  { key: 'SUICIDE', label: '자결' },
  { key: 'ACCIDENT', label: '사고사' },
] as const

const NICKNAME_TYPES = [
  { key: 'TEMPLE_NAME', label: '묘호' },
  { key: 'POSTHUMOUS_NAME', label: '시호' },
  { key: 'COURTESY_NAME', label: '자(字)' },
  { key: 'ART_NAME', label: '호(號)' },
  { key: 'EPITHET', label: '이칭' },
  { key: 'PEN_NAME', label: '필명' },
] as const

function toDatePayload(field: HistoricalDateFieldValue): DateInfoPayload | null {
  if (field.isUnknown) return null
  const y = parseInt(field.year.trim(), 10)
  if (!y || Number.isNaN(y) || y < 1 || y > 9999) return null
  const m = field.month.trim() ? parseInt(field.month.trim(), 10) : undefined
  const d = field.day.trim() ? parseInt(field.day.trim(), 10) : undefined
  return {
    era: field.era,
    year: y,
    month: m && m >= 1 && m <= 12 ? m : undefined,
    day: m && d && d >= 1 && d <= 31 ? d : undefined,
  }
}

export default function PersonFormScreen() {
  const params = useLocalSearchParams<{
    id?: string
    countryId?: string
    dynastyId?: string
  }>()
  const editId = params.id
  const isEdit = Boolean(editId)

  const { colors } = useTheme()
  const queryClient = useQueryClient()

  // 참조 목록 쿼리
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
  })
  const histCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
  })
  const dynastiesQuery = useQuery({
    queryKey: qk.dynasties.list(),
    queryFn: () => dynastiesApi.getAll(),
  })

  const detailQuery = useQuery({
    queryKey: qk.persons.detail(editId ?? ''),
    queryFn: () => personsApi.getDetail(editId!),
    enabled: isEdit,
  })

  // 폼 상태
  const [hydrated, setHydrated] = useState(!isEdit)
  const [dirty, setDirty] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)

  // AI 초안 상태
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiSummaryNote, setAiSummaryNote] = useState<string | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    surname: string
    name: string
    middleName: string
    originalName: string
    nameDisplayOrder: 'korean' | 'western' | null
    gender: string | null
    birthField: HistoricalDateFieldValue
    birthPlaceText: string
    isAlive: boolean
    deathField: HistoricalDateFieldValue
    deathType: string | null
    deathCause: string
    deathPlaceText: string
    nationKind: 'modern' | 'historical'
    countryId: string | null
    historicalCountryId: string | null
    dynastyId: string | null
    fatherRef: { id: string; label: string } | null
    motherRef: { id: string; label: string } | null
    influenceText: string
    biography: string
    nicknames: { nickname: string; type: string; reason: string }[]
    sections: { id?: string; title: string; content: string }[]
  } | null>(null)

  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null)
  const [surname, setSurname] = useState('')
  const [name, setName] = useState('')
  const [middleName, setMiddleName] = useState('')
  const [originalName, setOriginalName] = useState('')
  const [nameDisplayOrder, setNameDisplayOrder] = useState<'korean' | 'western' | null>(null)
  const [gender, setGender] = useState<string | null>(null)

  const [birthField, setBirthField] = useState<HistoricalDateFieldValue>({
    era: 'AD',
    year: '',
    month: '',
    day: '',
    isUnknown: false,
    isApproximate: false,
  })
  const [birthPlaceText, setBirthPlaceText] = useState('')

  const [isAlive, setIsAlive] = useState(false)
  const [deathField, setDeathField] = useState<HistoricalDateFieldValue>({
    era: 'AD',
    year: '',
    month: '',
    day: '',
    isUnknown: false,
    isApproximate: false,
  })
  const [deathType, setDeathType] = useState<string | null>(null)
  const [deathCause, setDeathCause] = useState('')
  const [deathPlaceText, setDeathPlaceText] = useState('')

  const [nationKind, setNationKind] = useState<'modern' | 'historical'>('modern')
  const [countryId, setCountryId] = useState<string | null>(params.countryId ?? null)
  const [historicalCountryId, setHistoricalCountryId] = useState<string | null>(null)
  const [dynastyId, setDynastyId] = useState<string | null>(params.dynastyId ?? null)
  const [fatherRef, setFatherRef] = useState<{ id: string; label: string } | null>(null)
  const [motherRef, setMotherRef] = useState<{ id: string; label: string } | null>(null)

  const [influenceText, setInfluenceText] = useState('')
  const [biography, setBiography] = useState('')
  const [nicknames, setNicknames] = useState<
    { nickname: string; type: string; reason: string }[]
  >([])
  const [sections, setSections] = useState<
    { id?: string; title: string; content: string }[]
  >([])

  // 피커 모달 상태
  const [activePicker, setActivePicker] = useState<
    null | 'country' | 'historicalCountry' | 'dynasty' | 'father' | 'mother'
  >(null)
  const [personSearchQ, setPersonSearchQ] = useState('')

  const personSearchQuery = useQuery({
    queryKey: qk.persons.search(personSearchQ),
    queryFn: () => personsApi.search(personSearchQ, 30),
    enabled: activePicker === 'father' || activePicker === 'mother',
  })

  // 수정 모드 초기값 주입
  useEffect(() => {
    if (!isEdit || hydrated || !detailQuery.data) return
    const p = detailQuery.data
    setProfileImageUrl(p.profileImageUrl ?? null)
    setSurname(p.surname ?? '')
    setName(p.name ?? '')
    setMiddleName(p.middleName ?? '')
    setOriginalName(p.originalName ?? '')
    setNameDisplayOrder(
      p.nameDisplayOrder === 'korean' || p.nameDisplayOrder === 'western'
        ? p.nameDisplayOrder
        : null,
    )
    setGender(p.gender ?? null)

    setBirthField({
      era: p.birthEra === 'BC' ? 'BC' : 'AD',
      year: p.birthYear ? String(p.birthYear) : '',
      month: p.birthMonth ? String(p.birthMonth) : '',
      day: p.birthDay ? String(p.birthDay) : '',
      isUnknown: Boolean(p.isBirthDateUnknown),
      isApproximate: Boolean(p.isBirthDateApproximate),
    })
    setBirthPlaceText(p.birthPlaceText ?? '')

    setIsAlive(Boolean(p.isAlive))
    setDeathField({
      era: p.deathEra === 'BC' ? 'BC' : 'AD',
      year: p.deathYear ? String(p.deathYear) : '',
      month: p.deathMonth ? String(p.deathMonth) : '',
      day: p.deathDay ? String(p.deathDay) : '',
      isUnknown: Boolean(p.isDeathDateUnknown),
      isApproximate: Boolean(p.isDeathDateApproximate),
    })
    setDeathType(p.deathType ?? null)
    setDeathCause(p.deathCause ?? '')
    setDeathPlaceText(p.deathPlaceText ?? '')

    if (p.historicalCountryId || p.country?.isHistorical) {
      setNationKind('historical')
      setHistoricalCountryId(p.historicalCountryId ?? p.country?.id ?? null)
      setCountryId(null)
    } else {
      setNationKind('modern')
      setCountryId(p.countryId ?? null)
      setHistoricalCountryId(null)
    }

    setDynastyId(p.dynastyId ?? null)
    if (p.father) {
      setFatherRef({ id: p.father.id, label: formatPersonDisplayName(p.father) })
    }
    if (p.mother) {
      setMotherRef({ id: p.mother.id, label: formatPersonDisplayName(p.mother) })
    }

    setInfluenceText(typeof p.influence === 'number' ? String(p.influence) : '')
    setBiography(stripHtmlToPlain(p.biography))
    setNicknames(
      (p.nicknames ?? []).map((n) => ({
        nickname: n.nickname,
        type: n.type ?? 'EPITHET',
        reason: n.reason ?? '',
      })),
    )
    setSections(
      (p.biographySections ?? []).map((s) => ({
        id: s.id,
        title: s.title,
        content: stripHtmlToPlain(s.content),
      })),
    )
    setHydrated(true)
  }, [isEdit, hydrated, detailQuery.data])

  const countryOptions: PickerOption[] = useMemo(
    () =>
      (countriesQuery.data ?? []).map((c) => ({
        id: c.id,
        label: c.name,
        subtitle: c.capital ? `수도 ${c.capital}` : c.fullName,
        emoji: c.flagEmoji,
        imageUrl: c.thumbnailUrl,
      })),
    [countriesQuery.data],
  )

  const histCountryOptions: PickerOption[] = useMemo(
    () =>
      (histCountriesQuery.data ?? []).map((hc) => ({
        id: hc.id,
        label: hc.name,
        subtitle: hc.enName,
        imageUrl: hc.thumbnailUrl,
      })),
    [histCountriesQuery.data],
  )

  const dynastyOptions: PickerOption[] = useMemo(
    () =>
      (dynastiesQuery.data ?? []).map((d) => ({
        id: d.id,
        label: d.name,
        subtitle: d.originPlace,
        badge: `${d.memberCount}명`,
      })),
    [dynastiesQuery.data],
  )

  const personOptions: PickerOption[] = useMemo(
    () =>
      (personSearchQuery.data ?? [])
        .filter((item) => item.id !== editId)
        .map((item) => ({
          id: item.id,
          label: formatPersonDisplayName(item),
          subtitle: formatPersonLifespan(item),
          imageUrl: item.profileImageUrl,
          badge: item.countryName,
        })),
    [personSearchQuery.data, editId],
  )

  const selectedCountryLabel = useMemo(() => {
    if (nationKind === 'modern' && countryId) {
      const found = countriesQuery.data?.find((c) => c.id === countryId)
      return found ? `${found.flagEmoji ? `${found.flagEmoji} ` : ''}${found.name}` : '선택됨'
    }
    if (nationKind === 'historical' && historicalCountryId) {
      return histCountriesQuery.data?.find((h) => h.id === historicalCountryId)?.name ?? '선택됨'
    }
    return '미선택'
  }, [nationKind, countryId, historicalCountryId, countriesQuery.data, histCountriesQuery.data])

  const selectedDynastyLabel = useMemo(() => {
    if (!dynastyId) return '미선택'
    return dynastiesQuery.data?.find((d) => d.id === dynastyId)?.name ?? '선택됨'
  }, [dynastyId, dynastiesQuery.data])

  const handlePickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) {
      Alert.alert('권한 필요', '사진 보관함 접근 권한을 허용해 주세요.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    })
    if (result.canceled || !result.assets[0]) return
    const asset = result.assets[0]
    setUploadingImage(true)
    try {
      const uploaded = await uploadApi.image({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        category: 'persons',
      })
      setProfileImageUrl(uploaded.url)
      setDirty(true)
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('업로드 실패', formatErrorMessage(err))
    } finally {
      setUploadingImage(false)
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        throw new Error('이름(필수)을 입력해 주세요.')
      }

      const infNum = influenceText.trim() ? parseInt(influenceText.trim(), 10) : null
      const validInf =
        infNum !== null && !Number.isNaN(infNum)
          ? Math.min(100, Math.max(0, infNum))
          : null

      const birthPayload = toDatePayload(birthField)
      const deathPayload = isAlive ? null : toDatePayload(deathField)

      const payload: CreatePersonPayload = {
        name: name.trim(),
        surname: surname.trim() || null,
        middleName: middleName.trim() || null,
        originalName: originalName.trim() || null,
        nameDisplayOrder,
        gender,
        profileImageUrl,
        birth: birthPayload,
        isBirthDateUnknown: Boolean(birthField.isUnknown),
        isBirthDateApproximate: Boolean(!birthField.isUnknown && birthField.isApproximate),
        birthPlaceText: birthPlaceText.trim() || null,
        isAlive,
        death: deathPayload,
        isDeathDateUnknown: isAlive ? false : Boolean(deathField.isUnknown),
        isDeathDateApproximate: isAlive
          ? false
          : Boolean(!deathField.isUnknown && deathField.isApproximate),
        deathType: isAlive ? null : deathType,
        deathCause: isAlive ? null : deathCause.trim() || null,
        deathPlaceText: isAlive ? null : deathPlaceText.trim() || null,
        countryId: nationKind === 'modern' ? countryId : null,
        historicalCountryId: nationKind === 'historical' ? historicalCountryId : null,
        dynastyId,
        fatherId: fatherRef?.id ?? null,
        motherId: motherRef?.id ?? null,
        influence: validInf,
        biography: isEdit
          ? preserveRichHtmlIfUnchanged(detailQuery.data?.biography, biography)
          : biography.trim() || null,
        nicknames: nicknames
          .filter((nickItem) => nickItem.nickname.trim())
          .map((nickItem, idx) => ({
            nickname: nickItem.nickname.trim(),
            type: nickItem.type,
            priority: idx,
            reason: nickItem.reason.trim() || null,
          })),
        sections: sections
          .filter((secItem) => secItem.title.trim() || secItem.content.trim())
          .map((secItem, idx) => {
            const origSection = isEdit && secItem.id
              ? detailQuery.data?.biographySections?.find(
                  (existingSec) => existingSec.id === secItem.id,
                )
              : undefined
            return {
              id: secItem.id,
              title: secItem.title.trim() || `단락 ${idx + 1}`,
              content:
                (origSection
                  ? preserveRichHtmlIfUnchanged(
                      origSection.content,
                      secItem.content,
                    )
                  : secItem.content.trim()) ?? '',
              order: idx,
            }
          }),
      }

      if (isEdit && editId) {
        return personsApi.update(editId, {
          ...payload,
          expectedUpdatedAt: detailQuery.data?.updatedAt,
        })
      }
      return personsApi.create(payload)
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
      if (isEdit) {
        nav.back()
      } else {
        nav.back()
        setTimeout(() => nav.toPersonDetail(saved.id), 80)
      }
    },
    onError: (err) => {
      haptics.error()
      Alert.alert('저장 실패', formatErrorMessage(err))
    },
  })

  const handleClose = () => {
    if (!dirty) {
      nav.back()
      return
    }
    Alert.alert('작성 중인 내용', '저장하지 않고 나가시겠습니까?', [
      { text: '계속 작성', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => nav.back() },
    ])
  }

  const handleUndoAi = () => {
    if (!aiUndoSnapshot) return
    setSurname(aiUndoSnapshot.surname)
    setName(aiUndoSnapshot.name)
    setMiddleName(aiUndoSnapshot.middleName)
    setOriginalName(aiUndoSnapshot.originalName)
    setNameDisplayOrder(aiUndoSnapshot.nameDisplayOrder)
    setGender(aiUndoSnapshot.gender)
    setBirthField(aiUndoSnapshot.birthField)
    setBirthPlaceText(aiUndoSnapshot.birthPlaceText)
    setIsAlive(aiUndoSnapshot.isAlive)
    setDeathField(aiUndoSnapshot.deathField)
    setDeathType(aiUndoSnapshot.deathType)
    setDeathCause(aiUndoSnapshot.deathCause)
    setDeathPlaceText(aiUndoSnapshot.deathPlaceText)
    setNationKind(aiUndoSnapshot.nationKind)
    setCountryId(aiUndoSnapshot.countryId)
    setHistoricalCountryId(aiUndoSnapshot.historicalCountryId)
    setDynastyId(aiUndoSnapshot.dynastyId)
    setFatherRef(aiUndoSnapshot.fatherRef)
    setMotherRef(aiUndoSnapshot.motherRef)
    setInfluenceText(aiUndoSnapshot.influenceText)
    setBiography(aiUndoSnapshot.biography)
    setNicknames(aiUndoSnapshot.nicknames)
    setSections(aiUndoSnapshot.sections)
    setAiUndoSnapshot(null)
    setAiSummaryNote('이전 값으로 복원되었습니다.')
    haptics.selection()
  }

  const runPersonAiAssist = async (
    promptOrText: string,
    modelId?: string,
    options?: { keepExisting?: boolean },
  ) => {
    const trimmed = promptOrText.trim()
    if (!trimmed || aiLoading) return
    setAiLoading(true)
    try {
      const preferredModel = modelId || (await getPreferredAiModel())
      const res = await aiApi.assistPersonForm({
        promptOrText: trimmed,
        currentName: name.trim() || undefined,
        currentSurname: surname.trim() || undefined,
        countryId: nationKind === 'modern' ? countryId : null,
        historicalCountryId:
          nationKind === 'historical' ? historicalCountryId : null,
        excludePersonId: editId ?? null,
        preferredModel,
      })

      setAiUndoSnapshot({
        surname,
        name,
        middleName,
        originalName,
        nameDisplayOrder,
        gender,
        birthField: { ...birthField },
        birthPlaceText,
        isAlive,
        deathField: { ...deathField },
        deathType,
        deathCause,
        deathPlaceText,
        nationKind,
        countryId,
        historicalCountryId,
        dynastyId,
        fatherRef,
        motherRef,
        influenceText,
        biography,
        nicknames: nicknames.map((n) => ({ ...n })),
        sections: sections.map((s) => ({ ...s })),
      })

      const shouldOverwrite = options?.keepExisting ? false : aiOverwrite
      let filledCount = 0

      const normCompact = (val: string) =>
        val.replace(/\s+/g, '').replace(/[·\-]/g, '').toLowerCase()
      const currentNameNorm = normCompact(name)
      const combinedKorNorm = normCompact(
        `${res.surname ?? ''}${res.name ?? ''}`,
      )
      const combinedWestNorm = normCompact(
        [res.name, res.middleName, res.surname].filter(Boolean).join(''),
      )
      const typedCombinedIntoNameOnly =
        !surname.trim() &&
        Boolean(res.surname && res.name) &&
        Boolean(currentNameNorm) &&
        (currentNameNorm === combinedKorNorm ||
          currentNameNorm === combinedWestNorm)

      if (
        res.surname &&
        (shouldOverwrite || !surname.trim() || typedCombinedIntoNameOnly)
      ) {
        setSurname(res.surname)
        filledCount += 1
      }
      if (
        res.name &&
        (shouldOverwrite || !name.trim() || typedCombinedIntoNameOnly)
      ) {
        setName(res.name)
        filledCount += 1
      }
      if (res.middleName && (shouldOverwrite || !middleName.trim())) {
        setMiddleName(res.middleName)
        filledCount += 1
      }
      if (res.originalName && (shouldOverwrite || !originalName.trim())) {
        setOriginalName(res.originalName)
        filledCount += 1
      }
      if (
        res.nameDisplayOrder &&
        (shouldOverwrite ||
          nameDisplayOrder === null ||
          typedCombinedIntoNameOnly)
      ) {
        setNameDisplayOrder(res.nameDisplayOrder)
      }
      if (res.gender && (shouldOverwrite || !gender)) {
        setGender(res.gender)
        filledCount += 1
      }

      if (
        (res.birth.year != null || res.birth.isUnknown) &&
        (shouldOverwrite || (!birthField.year.trim() && !birthField.isUnknown))
      ) {
        setBirthField({
          era: res.birth.era,
          year: res.birth.year != null ? String(res.birth.year) : '',
          month: res.birth.month != null ? String(res.birth.month) : '',
          day: res.birth.day != null ? String(res.birth.day) : '',
          isUnknown: Boolean(res.birth.isUnknown),
          isApproximate: Boolean(res.birth.isApproximate),
        })
        filledCount += 1
      }

      const aiBirthPlace =
        res.birthPlace?.historicalLabel || res.birthPlace?.modernName || null
      if (aiBirthPlace && (shouldOverwrite || !birthPlaceText.trim())) {
        setBirthPlaceText(aiBirthPlace)
        filledCount += 1
      }

      if (
        (res.isAlive || res.death.year != null || res.death.isUnknown) &&
        (shouldOverwrite ||
          (!deathField.year.trim() && !isAlive && !deathField.isUnknown))
      ) {
        if (res.isAlive) {
          setIsAlive(true)
          setDeathField({
            era: 'AD',
            year: '',
            month: '',
            day: '',
            isUnknown: false,
            isApproximate: false,
          })
        } else {
          setIsAlive(false)
          setDeathField({
            era: res.death.era,
            year: res.death.year != null ? String(res.death.year) : '',
            month: res.death.month != null ? String(res.death.month) : '',
            day: res.death.day != null ? String(res.death.day) : '',
            isUnknown: Boolean(res.death.isUnknown),
            isApproximate: Boolean(res.death.isApproximate),
          })
        }
        filledCount += 1
      }

      if (!res.isAlive) {
        if (res.deathType && (shouldOverwrite || !deathType)) {
          setDeathType(res.deathType)
          filledCount += 1
        }
        if (res.deathCause && (shouldOverwrite || !deathCause.trim())) {
          setDeathCause(res.deathCause)
          filledCount += 1
        }
        const aiDeathPlace =
          res.deathPlace?.historicalLabel || res.deathPlace?.modernName || null
        if (aiDeathPlace && (shouldOverwrite || !deathPlaceText.trim())) {
          setDeathPlaceText(aiDeathPlace)
          filledCount += 1
        }
      }

      if (
        (res.matchedHistoricalCountryId || res.matchedCountryId) &&
        (shouldOverwrite || (!countryId && !historicalCountryId))
      ) {
        if (res.matchedHistoricalCountryId) {
          setNationKind('historical')
          setHistoricalCountryId(res.matchedHistoricalCountryId)
          setCountryId(null)
        } else if (res.matchedCountryId) {
          setNationKind('modern')
          setCountryId(res.matchedCountryId)
          setHistoricalCountryId(null)
        }
        filledCount += 1
      }

      if (res.matchedDynastyId && (shouldOverwrite || !dynastyId)) {
        setDynastyId(res.matchedDynastyId)
        filledCount += 1
      }

      if (res.father && (shouldOverwrite || !fatherRef)) {
        setFatherRef({ id: res.father.personId, label: res.father.name })
        filledCount += 1
      }
      if (res.mother && (shouldOverwrite || !motherRef)) {
        setMotherRef({ id: res.mother.personId, label: res.mother.name })
        filledCount += 1
      }

      if (
        res.influence != null &&
        (shouldOverwrite || !influenceText.trim())
      ) {
        setInfluenceText(String(res.influence))
        filledCount += 1
      }

      if (res.nicknames.length > 0) {
        const incoming = res.nicknames.map((n) => ({
          nickname: n.nickname,
          type: n.type || 'EPITHET',
          reason: n.reason ?? '',
        }))
        if (shouldOverwrite || nicknames.length === 0) {
          setNicknames(incoming)
          filledCount += 1
        } else {
          const seen = new Set(nicknames.map((n) => normCompact(n.nickname)))
          const fresh = incoming.filter(
            (n) => !seen.has(normCompact(n.nickname)),
          )
          if (fresh.length > 0) {
            setNicknames([...nicknames, ...fresh])
            filledCount += 1
          }
        }
      }

      if (res.biography && (shouldOverwrite || !biography.trim())) {
        setBiography(res.biography)
        filledCount += 1
      }
      if (res.sections.length > 0 && (shouldOverwrite || sections.length === 0)) {
        setSections(
          res.sections.map((s) => ({
            title: s.title,
            content: s.content,
          })),
        )
        filledCount += 1
      }

      setDirty(true)
      setAiSummaryNote(
        `✓ ${filledCount}개 항목 자동 반영됨${res.nicknames.length > 0 ? ` · 별칭 ${res.nicknames.length}건` : ''}`,
      )
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('AI 초안 생성 실패', formatErrorMessage(err))
    } finally {
      setAiLoading(false)
    }
  }

  if (isEdit && detailQuery.isLoading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg.canvas }]}>
        <ScreenHeader title="인물 수정" backIcon="close" onBack={handleClose} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={isEdit ? '인물 정보 수정' : '새 인물 등록'}
        backIcon="close"
        onBack={handleClose}
        right={
          <AiAssistHeaderButton
            active={aiPanelOpen}
            loading={aiLoading}
            onPress={() => setAiPanelOpen((v) => !v)}
          />
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <AiFormAssistPanel
            visible={aiPanelOpen}
            loading={aiLoading}
            title="AI 인물 초안 도우미"
            placeholder={
              '인물 이름만 적어도 되고, 백과·사료·약력 원문을 붙여넣어도 됩니다.\n예: 충무공 이순신 (1545~1598), 나폴레옹 보나파르트'
            }
            examples={[
              {
                label: '이순신',
                value:
                  '1545년 한성부 건천동 출생, 임진왜란을 승리로 이끌고 노량해전에서 전사한 조선 무신 이순신(자 여해, 시호 충무)',
              },
              {
                label: '나폴레옹',
                value:
                  '1769년 코르시카 아작시오 출생, 프랑스 제1제국 황제 나폴레옹 보나파르트(1769~1821)',
              },
              {
                label: '세종 (이도)',
                value:
                  '조선 제4대 국왕 세종(이도, 1397~1450). 태종과 원경왕후의 셋째 아들, 훈민정음 창제',
              },
              {
                label: '마리 퀴리',
                value:
                  '1867년 바르샤바 출생 물리학자·화학자 마리 퀴리(1867~1934), 라듐·폴로늄 발견',
              },
            ]}
            seedText={[surname.trim(), name.trim()].filter(Boolean).join(' ')}
            overwriteExisting={aiOverwrite}
            onOverwriteChange={setAiOverwrite}
            onRun={(promptText, modelId) => {
              void runPersonAiAssist(promptText, modelId)
            }}
            onClose={() => setAiPanelOpen(false)}
            lastSummaryNote={aiSummaryNote}
            onUndo={aiUndoSnapshot ? handleUndoAi : undefined}
          />

          {/* 초상화 업로드 */}
          <SectionCard title="초상화 · 프로필 이미지">
            <View style={styles.avatarRow}>
              <AvatarThumb
                uri={profileImageUrl}
                name={name || '인물'}
                size={72}
              />
              <View style={styles.avatarActions}>
                <Pressable
                  disabled={uploadingImage}
                  onPress={() => void handlePickImage()}
                  style={[
                    styles.uploadBtn,
                    { backgroundColor: colors.brand.primarySoft },
                  ]}
                >
                  {uploadingImage ? (
                    <ActivityIndicator size="small" color={colors.brand.primary} />
                  ) : (
                    <>
                      <Ionicons name="image-outline" size={16} color={colors.brand.primary} />
                      <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                        앨범에서 선택
                      </Text>
                    </>
                  )}
                </Pressable>
                {profileImageUrl ? (
                  <Pressable
                    onPress={() => {
                      setProfileImageUrl(null)
                      setDirty(true)
                    }}
                  >
                    <Text style={[Typography.caption, { color: colors.status.danger }]}>
                      이미지 제거
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </SectionCard>

          {/* 기본 성명 */}
          <SectionCard title="성명 · 표기">
            <View style={styles.formStack}>
              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                    성 (선택)
                  </Text>
                  <TextInput
                    value={surname}
                    onChangeText={(t) => {
                      setSurname(t)
                      setDirty(true)
                    }}
                    placeholder="예: 이"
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

                <View style={{ flex: 1.5 }}>
                  <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                    이름 (필수) *
                  </Text>
                  <TextInput
                    value={name}
                    onChangeText={(t) => {
                      setName(t)
                      setDirty(true)
                    }}
                    placeholder="예: 순신"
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
              </View>

              <AiInlineQuickFillButton
                visible={
                  !aiPanelOpen &&
                  name.trim().length >= 2 &&
                  (!gender ||
                    (!birthField.year.trim() && !birthField.isUnknown) ||
                    (!countryId && !historicalCountryId))
                }
                loading={aiLoading}
                subjectLabel={[surname.trim(), name.trim()]
                  .filter(Boolean)
                  .join(' ')}
                actionHint="생몰·소속·별칭·약력 자동 채우기"
                onPress={() => {
                  const seed = [surname.trim(), name.trim()]
                    .filter(Boolean)
                    .join(' ')
                  void runPersonAiAssist(seed, undefined, {
                    keepExisting: true,
                  })
                }}
              />

              <View style={styles.twoCol}>
                <View style={styles.flex}>
                  <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                    중간 이름
                  </Text>
                  <TextInput
                    value={middleName}
                    onChangeText={(t) => {
                      setMiddleName(t)
                      setDirty(true)
                    }}
                    placeholder="Middle name"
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

                <View style={{ flex: 1.5 }}>
                  <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                    원어·한자 표기
                  </Text>
                  <TextInput
                    value={originalName}
                    onChangeText={(t) => {
                      setOriginalName(t)
                      setDirty(true)
                    }}
                    placeholder="예: 李舜臣"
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
              </View>

              <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                성명 순서 · 성별
              </Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    { key: null, label: '국가 기본순' },
                    { key: 'korean', label: '성+이름 (동양)' },
                    { key: 'western', label: '이름+성 (서양)' },
                  ] as const
                ).map((opt) => {
                  const active = nameDisplayOrder === opt.key
                  return (
                    <Pressable
                      key={opt.key ?? 'auto'}
                      onPress={() => {
                        setNameDisplayOrder(opt.key)
                        setDirty(true)
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? colors.brand.primarySoft
                            : colors.bg.subtle,
                          borderColor: active
                            ? colors.brand.primary
                            : colors.border.default,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.caption,
                          { color: active ? colors.brand.primary : colors.text.secondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <View style={styles.chipWrap}>
                {(
                  [
                    { key: 'MALE', label: '남성' },
                    { key: 'FEMALE', label: '여성' },
                    { key: null, label: '성별 미지정' },
                  ] as const
                ).map((g) => {
                  const active = gender === g.key
                  return (
                    <Pressable
                      key={g.key ?? 'none'}
                      onPress={() => {
                        setGender(g.key)
                        setDirty(true)
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? colors.brand.primarySoft
                            : colors.bg.subtle,
                          borderColor: active
                            ? colors.brand.primary
                            : colors.border.default,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.caption,
                          { color: active ? colors.brand.primary : colors.text.secondary },
                        ]}
                      >
                        {g.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </SectionCard>

          {/* 생몰 정보 */}
          <SectionCard title="출생 · 사망">
            <View style={styles.formStack}>
              <HistoricalDateInput
                label="출생일"
                value={birthField}
                onChange={(next) => {
                  setBirthField(next)
                  setDirty(true)
                }}
                showUnknownToggle
                showApproximateToggle
              />

              <TextInput
                value={birthPlaceText}
                onChangeText={(t) => {
                  setBirthPlaceText(t)
                  setDirty(true)
                }}
                placeholder="출생지 (예: 한성부 건천동)"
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

              <Pressable
                onPress={() => {
                  haptics.selection()
                  setIsAlive((v) => !v)
                  setDirty(true)
                }}
                style={[
                  styles.toggleBanner,
                  {
                    backgroundColor: isAlive
                      ? colors.brand.primarySoft
                      : colors.bg.subtle,
                    borderColor: isAlive
                      ? colors.brand.primaryBorder
                      : colors.border.default,
                  },
                ]}
              >
                <Ionicons
                  name={isAlive ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={isAlive ? colors.brand.primary : colors.text.muted}
                />
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  현재 생존 인물
                </Text>
              </Pressable>

              {!isAlive ? (
                <>
                  <HistoricalDateInput
                    label="사망일"
                    value={deathField}
                    onChange={(next) => {
                      setDeathField(next)
                      setDirty(true)
                    }}
                    showUnknownToggle
                    showApproximateToggle
                  />

                  <View style={styles.chipWrap}>
                    {DEATH_TYPES.map((dt) => {
                      const active = deathType === dt.key
                      return (
                        <Pressable
                          key={dt.key}
                          onPress={() => {
                            setDeathType(active ? null : dt.key)
                            setDirty(true)
                          }}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? colors.brand.primarySoft
                                : colors.bg.subtle,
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
                            {dt.label}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>

                  <TextInput
                    value={deathCause}
                    onChangeText={(t) => {
                      setDeathCause(t)
                      setDirty(true)
                    }}
                    placeholder="사망 원인 상세 (선택)"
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
                    value={deathPlaceText}
                    onChangeText={(t) => {
                      setDeathPlaceText(t)
                      setDirty(true)
                    }}
                    placeholder="사망지 (선택)"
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
                </>
              ) : null}
            </View>
          </SectionCard>

          {/* 소속 국가 · 왕조 · 부모 */}
          <SectionCard title="소속 · 가문 · 가계">
            <View style={styles.formStack}>
              <View style={styles.chipWrap}>
                {(
                  [
                    { key: 'modern', label: '현대 국가 소속' },
                    { key: 'historical', label: '역사 국가 소속' },
                  ] as const
                ).map((nk) => {
                  const active = nationKind === nk.key
                  return (
                    <Pressable
                      key={nk.key}
                      onPress={() => {
                        setNationKind(nk.key)
                        setDirty(true)
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? colors.brand.primary
                            : colors.bg.subtle,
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
                              ? colors.brand.onPrimary
                              : colors.text.secondary,
                          },
                        ]}
                      >
                        {nk.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <Pressable
                onPress={() =>
                  setActivePicker(
                    nationKind === 'modern' ? 'country' : 'historicalCountry',
                  )
                }
                style={[
                  styles.selectorField,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  주 소속국
                </Text>
                <View style={styles.selectorRight}>
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                    {selectedCountryLabel}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
                </View>
              </Pressable>

              <Pressable
                onPress={() => setActivePicker('dynasty')}
                style={[
                  styles.selectorField,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  왕조 · 가문
                </Text>
                <View style={styles.selectorRight}>
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                    {selectedDynastyLabel}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
                </View>
              </Pressable>

              <Pressable
                onPress={() => {
                  setPersonSearchQ('')
                  setActivePicker('father')
                }}
                style={[
                  styles.selectorField,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  부친
                </Text>
                <View style={styles.selectorRight}>
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                    {fatherRef?.label ?? '미선택'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
                </View>
              </Pressable>

              <Pressable
                onPress={() => {
                  setPersonSearchQ('')
                  setActivePicker('mother')
                }}
                style={[
                  styles.selectorField,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  모친
                </Text>
                <View style={styles.selectorRight}>
                  <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                    {motherRef?.label ?? '미선택'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
                </View>
              </Pressable>

              <View>
                <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                  역사적 영향력 지수 (0 ~ 100)
                </Text>
                <TextInput
                  value={influenceText}
                  onChangeText={(t) => {
                    setInfluenceText(t.replace(/[^0-9]/g, '').slice(0, 3))
                    setDirty(true)
                  }}
                  placeholder="예: 85"
                  placeholderTextColor={colors.text.muted}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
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

          {/* 별칭 · 시호 · 묘호 */}
          <SectionCard
            title="시호 · 묘호 · 별칭"
            count={nicknames.length}
            rightAction={
              <Pressable
                onPress={() => {
                  setNicknames((prev) => [
                    ...prev,
                    { nickname: '', type: 'EPITHET', reason: '' },
                  ])
                  setDirty(true)
                }}
              >
                <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                  + 호칭 추가
                </Text>
              </Pressable>
            }
          >
            <View style={styles.formStack}>
              {nicknames.map((nick, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.subItemBox,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <View style={styles.subItemTop}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.inlineChips}>
                        {NICKNAME_TYPES.map((nt) => {
                          const active = nick.type === nt.key
                          return (
                            <Pressable
                              key={nt.key}
                              onPress={() => {
                                const copy = [...nicknames]
                                copy[idx] = { ...copy[idx], type: nt.key }
                                setNicknames(copy)
                                setDirty(true)
                              }}
                              style={[
                                styles.miniChip,
                                active && { backgroundColor: colors.brand.primary },
                              ]}
                            >
                              <Text
                                style={[
                                  Typography.micro,
                                  {
                                    color: active
                                      ? colors.brand.onPrimary
                                      : colors.text.muted,
                                  },
                                ]}
                              >
                                {nt.label}
                              </Text>
                            </Pressable>
                          )
                        })}
                      </View>
                    </ScrollView>
                    <Pressable
                      onPress={() => {
                        setNicknames((prev) => prev.filter((_, i) => i !== idx))
                        setDirty(true)
                      }}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.status.danger} />
                    </Pressable>
                  </View>

                  <TextInput
                    value={nick.nickname}
                    onChangeText={(t) => {
                      const copy = [...nicknames]
                      copy[idx] = { ...copy[idx], nickname: t }
                      setNicknames(copy)
                      setDirty(true)
                    }}
                    placeholder="호칭명 (예: 충무공)"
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
              {nicknames.length === 0 ? (
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  등록된 별칭·시호가 없습니다.
                </Text>
              ) : null}
            </View>
          </SectionCard>

          {/* 생애 요약 및 열전 단락 */}
          <SectionCard
            title="생애 서술 · 열전 단락"
            rightAction={
              <Pressable
                onPress={() => {
                  setSections((prev) => [...prev, { title: '', content: '' }])
                  setDirty(true)
                }}
              >
                <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                  + 단락 추가
                </Text>
              </Pressable>
            }
          >
            <View style={styles.formStack}>
              <TextInput
                value={biography}
                onChangeText={(t) => {
                  setBiography(t)
                  setDirty(true)
                }}
                placeholder="인물의 핵심 생애와 업적을 서술하세요..."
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

              {sections.map((sec, idx) => (
                <View
                  key={sec.id ?? `sec-${idx}`}
                  style={[
                    styles.subItemBox,
                    {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.hairline,
                    },
                  ]}
                >
                  <View style={styles.subItemTop}>
                    <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                      단락 #{idx + 1}
                    </Text>
                    <Pressable
                      onPress={() => {
                        setSections((prev) => prev.filter((_, i) => i !== idx))
                        setDirty(true)
                      }}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.status.danger} />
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
                    placeholder="단락 소제목 (예: 임진왜란과 한산도 대첩)"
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
                    placeholder="단락 본문..."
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
            </View>
          </SectionCard>
        </ScrollView>

        {/* 하단 고정 액션 바 (web-admin PersonRegisterModalStickyFooter 동기화) */}
        <View
          style={[
            styles.stickyFooter,
            {
              backgroundColor: colors.bg.elevated,
              borderTopColor: colors.border.default,
            },
          ]}
        >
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
                  {isEdit ? '변경사항 저장' : '인물 등록'}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* 피커 모달들 */}
      <EntityPickerModal
        visible={activePicker === 'country'}
        title="현대 국가 선택"
        options={countryOptions}
        selectedId={countryId}
        onSelect={(opt) => {
          setCountryId(opt?.id ?? null)
          setDirty(true)
        }}
        onClose={() => setActivePicker(null)}
      />

      <EntityPickerModal
        visible={activePicker === 'historicalCountry'}
        title="역사 국가 선택"
        options={histCountryOptions}
        selectedId={historicalCountryId}
        onSelect={(opt) => {
          setHistoricalCountryId(opt?.id ?? null)
          setDirty(true)
        }}
        onClose={() => setActivePicker(null)}
      />

      <EntityPickerModal
        visible={activePicker === 'dynasty'}
        title="왕조 · 가문 선택"
        options={dynastyOptions}
        selectedId={dynastyId}
        onSelect={(opt) => {
          setDynastyId(opt?.id ?? null)
          setDirty(true)
        }}
        onClose={() => setActivePicker(null)}
      />

      <EntityPickerModal
        visible={activePicker === 'father' || activePicker === 'mother'}
        title={activePicker === 'father' ? '부친 선택' : '모친 선택'}
        options={personOptions}
        selectedId={activePicker === 'father' ? fatherRef?.id : motherRef?.id}
        searchQuery={personSearchQ}
        onSearchQueryChange={setPersonSearchQ}
        onSelect={(opt) => {
          if (activePicker === 'father') {
            setFatherRef(opt ? { id: opt.id, label: opt.label } : null)
          } else {
            setMotherRef(opt ? { id: opt.id, label: opt.label } : null)
          }
          setDirty(true)
        }}
        onClose={() => setActivePicker(null)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  saveBtn: {
    paddingHorizontal: 16,
    height: 36,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: 48,
    gap: Space.lg,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.lg,
  },
  avatarActions: {
    gap: Space.sm,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  formStack: {
    gap: Space.md,
  },
  twoCol: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  input: {
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: Space.md,
    fontSize: 14,
    marginTop: 4,
  },
  textArea: {
    minHeight: 108,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    fontSize: 14,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  toggleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Space.md,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  selectorField: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: Space.md,
  },
  selectorRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subItemBox: {
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.sm,
  },
  subItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  inlineChips: {
    flexDirection: 'row',
    gap: 5,
  },
  miniChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.pill,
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
  footerCancelBtn: {
    height: 40,
    paddingHorizontal: 16,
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
