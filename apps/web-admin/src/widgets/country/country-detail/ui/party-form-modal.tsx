/**
 * 정당 등록·수정 모달 — 국가 상세 「정당」 탭 · 정당 카탈로그 · 사건 상세 정당 칸이 함께 쓰는 하나뿐인 정당 폼.
 * country-political-parties-block.widget.tsx(4천 줄)에서 떼어 냈다.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArrowLeft,
  FiArrowRight,
  FiBookOpen,
  FiCalendar,
  FiColumns,
  FiCompass,
  FiFlag,
  FiImage,
  FiPlus,
  FiRotateCcw,
  FiX,
} from 'react-icons/fi'
import { useQuery } from '@tanstack/react-query'
import styled from 'styled-components'
import * as EventFormS from '@/pages/events/create/event-create.styles'
import { usePoliticalSystems } from '@/entities/political-system/api'
import { findPoliticalSystemAtDate, formatPoliticalSystemContextSummary } from '@/entities/political-system/model/political-system'
import {
  type CreatePoliticalPartyInput,
  type PoliticalParty,
  type PoliticalPartyKind,
  type PoliticalPosition,
  labelPoliticalPartyKind,
  politicalPartyApi,
} from '@/shared/api/political-party'
import {
  assistPoliticalPartyForm,
  type PoliticalPartyAssistElsewhere,
  type PoliticalPartyFormAssistResponse,
} from '@/shared/api/political-party-ai-assist'
import {
  AiAssistHeaderButton,
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  AiUndoInlineStrip,
} from '@/shared/ui/ai-form-assist-bar'
import { getUploadImageUrl, uploadImage, validateImageFile } from '@/shared/api/upload'
import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import {
  EMPTY_PERIOD_DATE,
  type PeriodDateFormValue,
  formatPartialDate,
  isPeriodFormInverted,
  partialOfFormValue,
  periodDateFormError,
  periodDateFormValue,
  structuredInputOf,
} from '@/shared/lib/party-dates'
import { getAllCountries } from '@/shared/api/countries'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import { confirm } from '@/shared/ui/confirm-dialog'
import { CountryPicker, CountryPickerField } from '@/shared/ui/country-picker'
import { PeriodDateField } from '@/shared/ui/period-date-field/period-date-field'
import { notify } from '@/shared/ui/toast'
import {
  KitFormLoading,
  KitUploadActions,
  KitUploadFilled,
  KitUploadRemove,
  KitUploadStrip,
  KitUploadText,
  KitUploadThumb,
  kitC,
} from '@/shared/ui/register-form-kit/register-form-kit'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  DraftSavedBadge,
  FooterActions,
  FooterHint,
  FooterJumpArrow,
  FooterJumpButton,
  FooterKbd,
  FooterMissingCount,
  FooterReadyBadge,
  FooterReadyGroup,
  FooterShortcutItem,
  FooterStepDot,
  FooterStepDots,
  HeaderActionsBar,
  HeaderKindSwitchBtn,
  HeaderResetBtn,
  HeaderWizardStepBtn,
  HeaderWizardSwitchGroup,
  ProgressCount,
  ProgressPrimaryBtn,
  SectionJumpBadge,
  WizardFooterStepBtn,
  WizardPrimaryNextBtn,
  useModalSubmitShortcut,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { PersonRegisterModalCancelBtn, PersonRegisterModalStickyFooter } from '@/shared/ui/register-modal-shell/register-modal-shell'
import { PartyDescOutlineBtn } from './country-politics-tab.styles'
import * as FormS from './military-unit-form/styles'
import { EventHero, HeroPill } from '@/widgets/event-form/ui/event-hero'
import { type IdeologyChip, IdeologyPicker } from '@/widgets/ideology/ideology-picker'
import {
  PARTY_KIND_TONE_OPTIONS,
  POSITION_TONE_OPTIONS,
  ToneChipGroup,
  useSplitLayoutMode,
} from './politics-form/politics-form-parts'
import { RegisterKindStage, type RegisterKindCard } from './politics-form/register-kind-stage'

/**
 * 정당 등록 모달의 네 묶음 — 2단계(기본 정보 | 노선) · 3단계(표지 | 미리보기).
 * 예전엔 세 묶음을 한 화면에 늘어놓았다(사건 등록 모달처럼 종류 카드 → 두 단계로).
 */
const PARTY_FORM_SECTION_ID = {
  basic: 'party-form-group-basic',
  line: 'party-form-group-line',
  mark: 'party-form-group-mark',
  preview: 'party-form-group-preview',
} as const

type PartyFormStage = 'kind' | 'basic' | 'mark'

interface PartyFormValues {
  name: string
  shortName: string
  localName: string
  ideologies: IdeologyChip[]
  position: PoliticalPosition | ''
  kind: PoliticalPartyKind
  founded: PeriodDateFormValue
  dissolved: PeriodDateFormValue
  logoUrl: string
  brandColor: string
  colorPalette: string[]
}

const EMPTY_PARTY_FORM: PartyFormValues = {
  name: '',
  shortName: '',
  localName: '',
  ideologies: [],
  position: '',
  kind: 'PARTY',
  founded: { ...EMPTY_PERIOD_DATE },
  dissolved: { ...EMPTY_PERIOD_DATE },
  logoUrl: '',
  brandColor: '',
  colorPalette: [],
}

/** 응답 정당 행 → 창당·해산 칸 값(구조화 칸이 진실, 없으면 거울 DATETIME에서) */
function partyFoundedFormValue(row: PoliticalParty): PeriodDateFormValue {
  if (row.foundedYear != null) {
    return periodDateFormValue(row.foundedEra, row.foundedYear, row.foundedMonth, row.foundedDay)
  }
  const mirror = row.foundedDate?.slice(0, 10)
  if (!mirror) return { ...EMPTY_PERIOD_DATE }
  const [year, month, day] = mirror.split('-').map(Number)
  return { era: 'AD', year, month, day }
}

function partyDissolvedFormValue(row: PoliticalParty): PeriodDateFormValue {
  if (row.dissolvedYear != null) {
    return periodDateFormValue(row.dissolvedEra, row.dissolvedYear, row.dissolvedMonth, row.dissolvedDay)
  }
  const mirror = row.dissolvedDate?.slice(0, 10)
  if (!mirror) return { ...EMPTY_PERIOD_DATE }
  const [year, month, day] = mirror.split('-').map(Number)
  return { era: 'AD', year, month, day }
}

/** 이탈 확인용 비교값 — 같은 순서로 직렬화한다 */
const partyFormSnapshot = (values: PartyFormValues) =>
  JSON.stringify([
    values.name,
    values.shortName,
    values.localName,
    values.ideologies.map((chip) => chip.id),
    values.position,
    values.kind,
    partialOfFormValue(values.founded),
    partialOfFormValue(values.dissolved),
    values.logoUrl,
    values.brandColor,
    values.colorPalette,
  ])

const PARTY_ELSEWHERE_GUIDE: Record<PoliticalPartyAssistElsewhere, string> = {
  COMPANY: '영리 기업이라 기업 화면(/companies)에서',
  GOVERNMENT_AGENCY: '국가 기관이라 정부 화면(/government)에서',
  MILITARY_UNIT: '군부대·사령부라 군사 화면(/military)에서',
  INTERNATIONAL_ORG: '국제기구·동맹이라 기구·조직 화면(/organizations)에서',
  NGO: '민간 단체·학회라 기구·조직 화면(/organizations)에서',
}

export function PartyFormModal({
  countryId,
  historicalCountryId,
  scopeSelectable = false,
  defaultName = '',
  initialAiDraft = null,
  autoRunAi = false,
  aiContextHint,
  mode,
  partyId,
  saving,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}: {
  /** 소속 국가 — 국가 상세에서 열면 그 나라로 고정. scopeSelectable이면 처음 값(기본값)일 뿐 */
  countryId?: string
  historicalCountryId?: string
  /**
   * 소속 국가를 폼에서 고른다 — 정당 카탈로그·사건 상세처럼 나라가 정해지지 않은 곳에서 열 때.
   * 수정이면 정당의 원래 소속에서 시작한다.
   */
  scopeSelectable?: boolean
  /** 처음 채워 둘 명칭(사건 등록의 '정당 새로 만들기'에서 친 이름) */
  defaultName?: string
  /** 이미 받아 둔 AI 초안(있으면 모달 진입 즉시 채움) */
  initialAiDraft?: PoliticalPartyFormAssistResponse | null
  /** 열리자마자 defaultName(+ aiContextHint)으로 AI 초안을 자동 실행할지 여부 */
  autoRunAi?: boolean
  /** 사건명 등 AI 프롬프트에 함께 실을 문맥 */
  aiContextHint?: string
  mode: 'create' | 'edit'
  partyId?: string
  saving: boolean
  onClose: () => void
  /**
   * `keepOpen`('등록 후 계속')이면 Promise를 돌려 준다 — 성공하면 모달이 폼을 비우고 이어서 받고,
   * 실패하면(거부) 입력을 그대로 둔다. 그 외에는 부모가 닫는다.
   */
  onSubmitCreate: (
    body: CreatePoliticalPartyInput,
    options?: { keepOpen?: boolean },
  ) => void | Promise<unknown>
  onSubmitEdit: (id: string, body: CreatePoliticalPartyInput) => void
}) {
  const playClickSound = useClickSound()
  const [loaded, setLoaded] = useState<PoliticalParty | null>(null)
  const [name, setName] = useState(defaultName)
  /* 소속 국가 — 고정이면 props 그대로, 고를 수 있으면 이 상태가 진실(현대·역사 중 하나) */
  const [scope, setScope] = useState<{ countryId: string | null; historicalCountryId: string | null }>(() =>
    historicalCountryId
      ? { countryId: null, historicalCountryId }
      : { countryId: countryId || null, historicalCountryId: null },
  )
  const [scopePickerOpen, setScopePickerOpen] = useState(false)
  const scopeCountriesQuery = useQuery({
    queryKey: ['countries', 'all-for-party-modal'],
    queryFn: () => getAllCountries(),
    staleTime: 5 * 60_000,
    enabled: scopeSelectable,
  })
  const scopeHistoricalCountriesQuery = useQuery({
    queryKey: ['historical-countries', 'all-for-party-modal'],
    queryFn: () => getAllHistoricalCountries(),
    staleTime: 5 * 60_000,
    enabled: scopeSelectable,
  })
  const [shortName, setShortName] = useState('')
  const [localName, setLocalName] = useState('')
  /** 이념 — 카탈로그에서 고른 칩(첫 칩 = 대표) */
  const [ideologies, setIdeologies] = useState<IdeologyChip[]>([])
  const [position, setPosition] = useState<PoliticalPosition | ''>('')
  const [kind, setKind] = useState<PoliticalPartyKind>('PARTY')
  const [founded, setFounded] = useState<PeriodDateFormValue>({ ...EMPTY_PERIOD_DATE })
  const [dissolved, setDissolved] = useState<PeriodDateFormValue>({ ...EMPTY_PERIOD_DATE })
  const [logoUrl, setLogoUrl] = useState('')
  const [brandColor, setBrandColor] = useState('')
  /** 상징색 여러 개 — 차트용 하나(brandColor)와 별개 */
  const [colorPalette, setColorPalette] = useState<string[]>([])
  const [paletteDraft, setPaletteDraft] = useState('#000000')
  const [logoUploading, setLogoUploading] = useState(false)
  const logoFileInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  const formScrollRef = useRef<HTMLDivElement | null>(null)
  const { layoutMode, toggleLayoutMode } = useSplitLayoutMode(
    'papyrus:party-register-layout',
  )
  /** 날짜 칸 오류 — 칸 값에서 바로 판정(연도 없이 월·일, 없는 날짜) */
  const foundedError = periodDateFormError(founded)
  const dissolvedError = periodDateFormError(dissolved)
  const firstDateError = foundedError
    ? `창당: ${foundedError}`
    : dissolvedError
      ? `해산: ${dissolvedError}`
      : null
  const [initialSnapshot, setInitialSnapshot] = useState(() =>
    partyFormSnapshot(EMPTY_PARTY_FORM),
  )
  /** '등록 후 계속'으로 이 창에서 등록한 정당 이름 — 위 띠에 쌓아 보여 준다 */
  const [registeredInSession, setRegisteredInSession] = useState<string[]>([])
  /** 폼을 비울 때 날짜 칸 등 내부 상태를 가진 칸을 새로 그리려는 세대 번호 */
  const [formGeneration, setFormGeneration] = useState(0)
  const [continuing, setContinuing] = useState(false)
  /* 단계 — 등록은 종류 카드부터, 수정 또는 사전 AI 초안·자동 실행 진입은 바로 2단계 */
  const skipInitialKindStage =
    mode === 'edit' || Boolean(initialAiDraft || (autoRunAi && defaultName.trim()))
  const [stage, setStage] = useState<PartyFormStage>(
    skipInitialKindStage ? 'basic' : 'kind',
  )
  const [kindChosenOnCard, setKindChosenOnCard] = useState(skipInitialKindStage)
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    values: PartyFormValues
    scope: { countryId: string | null; historicalCountryId: string | null }
  } | null>(null)

  const handleUndoPartyAi = () => {
    if (!aiUndoSnapshot) return
    const prev = aiUndoSnapshot.values
    setName(prev.name)
    setShortName(prev.shortName)
    setLocalName(prev.localName)
    setIdeologies(prev.ideologies)
    setPosition(prev.position)
    setKind(prev.kind)
    setFounded(prev.founded)
    setDissolved(prev.dissolved)
    setLogoUrl(prev.logoUrl)
    setBrandColor(prev.brandColor)
    setColorPalette(prev.colorPalette)
    if (scopeSelectable) setScope(aiUndoSnapshot.scope)
    setFormGeneration((generation) => generation + 1)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    notify.info('AI 정당 초안 적용 전 상태로 되돌렸습니다.')
  }

  const applyPartyAiDraft = (
    response: PoliticalPartyFormAssistResponse,
    options?: { keepExisting?: boolean; fromPreloaded?: boolean },
  ) => {
    setAiDiagnostics(response.diagnostics ?? [])
    if (response.errorDetail) {
      const msg = response.fallbackNotice || response.errorDetail
      setAiErrorMessage(msg)
      setAiPanelOpen(true)
      if (!options?.fromPreloaded) notify.error(msg)
      return
    }
    if (response.belongsElsewhere) {
      const msg = `‘${response.name}’은(는) ${PARTY_ELSEWHERE_GUIDE[response.belongsElsewhere]} 등록합니다.`
      setAiErrorMessage(msg)
      setAiPanelOpen(true)
      if (!options?.fromPreloaded) notify.warning(msg)
      return
    }

    const overwrite = options?.keepExisting
      ? false
      : options?.fromPreloaded
        ? true
        : aiOverwrite

    setAiUndoSnapshot({
      values: {
        name,
        shortName,
        localName,
        ideologies: [...ideologies],
        position,
        kind,
        founded: { ...founded },
        dissolved: { ...dissolved },
        logoUrl,
        brandColor,
        colorPalette: [...colorPalette],
      },
      scope: { ...scope },
    })

    let filledCount = 0
    if (response.name && (overwrite || !name.trim())) {
      setName(response.name)
      filledCount += 1
    }
    if (response.shortName && (overwrite || !shortName.trim())) {
      setShortName(response.shortName)
      filledCount += 1
    }
    if (response.localName && (overwrite || !localName.trim())) {
      setLocalName(response.localName)
      filledCount += 1
    }
    if (response.kind && (overwrite || !kindChosenOnCard || kind === 'PARTY')) {
      setKind(response.kind)
      setKindChosenOnCard(true)
      filledCount += 1
    }
    if (response.position && (overwrite || !position)) {
      setPosition(response.position)
      filledCount += 1
    }
    if (
      response.founded.year != null &&
      (overwrite || founded.year == null)
    ) {
      setFounded(
        periodDateFormValue(
          response.founded.era,
          response.founded.year,
          response.founded.month,
          response.founded.day,
        ),
      )
      filledCount += 1
    }
    if (
      !response.isOngoing &&
      response.dissolved.year != null &&
      (overwrite || dissolved.year == null)
    ) {
      setDissolved(
        periodDateFormValue(
          response.dissolved.era,
          response.dissolved.year,
          response.dissolved.month,
          response.dissolved.day,
        ),
      )
      filledCount += 1
    }
    if (response.brandColor && (overwrite || !brandColor.trim())) {
      setBrandColor(response.brandColor)
      filledCount += 1
    }
    if (
      response.colorPalette.length > 0 &&
      (overwrite || colorPalette.length === 0)
    ) {
      setColorPalette(response.colorPalette)
      filledCount += 1
    }
    if (response.ideologies.length > 0 && (overwrite || ideologies.length === 0)) {
      setIdeologies(
        response.ideologies.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
        })),
      )
      filledCount += 1
    }
    if (
      scopeSelectable &&
      response.affiliation &&
      (overwrite || (!scope.countryId && !scope.historicalCountryId))
    ) {
      setScope({
        countryId: response.affiliation.countryId,
        historicalCountryId: response.affiliation.historicalCountryId,
      })
      filledCount += 1
    }

    setFormGeneration((generation) => generation + 1)
    if (stage === 'kind') setStage('basic')
    const summaryText = options?.fromPreloaded
      ? `사전 AI 초안 ${filledCount}개 항목 반영됨`
      : `${filledCount}개 항목 채움 (${(response.latencyMs / 1000).toFixed(1)}초)`
    setAiLastSummary(summaryText)
    setAiPanelOpen(Boolean(response.duplicateOf))
    if (!options?.fromPreloaded) {
      notify.success(`AI 정당 초안 반영 완료 (${summaryText})`)
      if (response.duplicateOf) {
        notify.warning(
          `이미 등록된 정당 ‘${response.duplicateOf.name}’과(와) 같은 정당일 수 있습니다.`,
        )
      }
    }
  }

  const runPartyAiAssist = async (
    promptOrText: string,
    preferredModel?: string,
    options?: { keepExisting?: boolean },
  ) => {
    const trimmed = promptOrText.trim()
    if (!trimmed || aiLoading) return
    setAiLoading(true)
    setAiErrorMessage(null)
    try {
      const response = await assistPoliticalPartyForm({
        promptOrText: trimmed,
        currentName: name.trim() || undefined,
        editingPartyId: partyId,
        contextCountryId: scope.countryId ?? countryId,
        contextHistoricalCountryId: scope.historicalCountryId ?? historicalCountryId,
        preferredModel,
      })
      applyPartyAiDraft(response, options)
    } catch (unknownErr) {
      const msg =
        unknownErr instanceof Error
          ? unknownErr.message
          : 'AI 정당 초안 생성에 실패했습니다.'
      setAiErrorMessage(msg)
      setAiDiagnostics([msg])
      setAiPanelOpen(true)
      notify.error(msg)
    } finally {
      setAiLoading(false)
    }
  }

  const autoAiSeedKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (mode === 'edit') return
    if (initialAiDraft) {
      const draftKey = `draft:${defaultName}:${initialAiDraft.name}`
      if (autoAiSeedKeyRef.current === draftKey) return
      autoAiSeedKeyRef.current = draftKey
      applyPartyAiDraft(initialAiDraft, { fromPreloaded: true })
      return
    }
    if (autoRunAi && defaultName.trim()) {
      const seedName = defaultName.trim()
      const autoKey = `auto:${seedName}:${aiContextHint ?? ''}`
      if (autoAiSeedKeyRef.current === autoKey) return
      autoAiSeedKeyRef.current = autoKey
      const promptWithContext = aiContextHint?.trim()
        ? `${seedName} (관련 역사 사건: ${aiContextHint.trim()})`
        : seedName
      void runPartyAiAssist(promptWithContext, undefined, { keepExisting: true })
    }
  }, [mode, initialAiDraft, autoRunAi, defaultName, aiContextHint])

  const handleLogoFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      validateImageFile(file)
      setLogoUploading(true)
      const result = await uploadImage(file, 'political-parties')
      setLogoUrl(result.url)
      notify.success('이미지를 올렸습니다.')
    } catch (unknownError) {
      const message =
        unknownError instanceof Error ? unknownError.message : '업로드 실패'
      notify.error(message)
    } finally {
      setLogoUploading(false)
    }
  }

  React.useEffect(() => {
    if (mode !== 'edit' || !partyId) return
    let cancelled = false
    Promise.all([politicalPartyApi.getById(partyId), politicalPartyApi.getIdeologies(partyId)])
      .then(([row, ideologyLinks]) => {
        if (cancelled) return
        const values: PartyFormValues = {
          name: row.name,
          shortName: row.shortName ?? '',
          localName: row.localName ?? '',
          ideologies: ideologyLinks.map((link) => ({
            id: link.ideology.id,
            name: link.ideology.name,
            category: link.ideology.category,
          })),
          position: (row.position as PoliticalPosition) ?? '',
          kind: (row.kind as PoliticalPartyKind | undefined) ?? 'PARTY',
          founded: partyFoundedFormValue(row),
          dissolved: partyDissolvedFormValue(row),
          logoUrl: row.logoUrl ?? '',
          brandColor: row.brandColor ?? '',
          colorPalette: Array.isArray(row.colorPalette) ? row.colorPalette : [],
        }
        setLoaded(row)
        if (scopeSelectable) {
          setScope(
            row.historicalCountryId
              ? { countryId: null, historicalCountryId: row.historicalCountryId }
              : { countryId: row.countryId ?? null, historicalCountryId: null },
          )
        }
        setName(values.name)
        setShortName(values.shortName)
        setLocalName(values.localName)
        setIdeologies(values.ideologies)
        setPosition(values.position)
        setKind(values.kind)
        setFounded(values.founded)
        setDissolved(values.dissolved)
        setLogoUrl(values.logoUrl)
        setBrandColor(values.brandColor)
        setColorPalette(values.colorPalette)
        setInitialSnapshot(partyFormSnapshot(values))
      })
      .catch((err: Error) => notify.error(err.message))
    return () => {
      cancelled = true
    }
  }, [mode, partyId, scopeSelectable])

  const loadingEdit = Boolean(mode === 'edit' && !loaded && partyId)
  const brandColorInvalid =
    brandColor.trim() !== '' && normalizeBrandColorInput(brandColor) == null
  const dateOrderInvalid = isPeriodFormInverted(founded, dissolved)
  const missingRequired = [
    !name.trim() ? '명칭' : null,
    scopeSelectable && !scope.countryId && !scope.historicalCountryId ? '소속 국가' : null,
  ].filter((label): label is string => label !== null)
  const formProblem = firstDateError
    ? firstDateError
    : brandColorInvalid
    ? '브랜드 컬러는 #RRGGBB 형식(예: #e11d48)이거나 비워 두세요.'
    : dateOrderInvalid
      ? '해산일이 설립일보다 앞설 수 없습니다.'
      : null
  const canSubmit =
    !saving &&
    !continuing &&
    !logoUploading &&
    !loadingEdit &&
    missingRequired.length === 0 &&
    !formProblem

  const currentFormValues: PartyFormValues = {
    name,
    shortName,
    localName,
    ideologies,
    position,
    kind,
    founded,
    dissolved,
    logoUrl,
    brandColor,
    colorPalette,
  }
  /*
   * 등록은 '쓴 칸'만 작성 중으로 친다 — 종류 카드를 고르기만 해도 '자동 저장됨'·초기화가 뜨고 닫을 때 확인이
   * 떴다. 수정은 불러온 값과 비교한다.
   */
  const isDirty =
    mode === 'create'
      ? partyFormSnapshot({ ...currentFormValues, kind: 'PARTY' }) !== partyFormSnapshot(EMPTY_PARTY_FORM)
      : partyFormSnapshot(currentFormValues) !== initialSnapshot

  /* ─── 작성 중 자동 저장(등록만) — 닫아도 다음에 이어 쓴다 ─── */
  const draftStorageKey = `${PARTY_DRAFT_PREFIX}${
    scopeSelectable ? 'any' : historicalCountryId ? `h:${historicalCountryId}` : `c:${countryId ?? ''}`
  }`
  const [pendingDraft, setPendingDraft] = useState<PartyDraft | null>(() =>
    mode === 'create' ? readPartyDraft(draftStorageKey) : null,
  )
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const submittedRef = useRef(false)
  const draftSnapshot = JSON.stringify({
    name,
    shortName,
    localName,
    ideologies,
    position,
    kind,
    founded,
    dissolved,
    logoUrl,
    brandColor,
    colorPalette,
    scope,
  })
  const writeDraftNow = useCallback(() => {
    if (mode !== 'create') return
    try {
      const savedAt = Date.now()
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({ ...(JSON.parse(draftSnapshot) as object), savedAt }),
      )
      setDraftSavedAt(savedAt)
    } catch {
      // 저장소가 막혔으면 자동 저장만 쉰다
    }
  }, [mode, draftStorageKey, draftSnapshot])
  /* 이어 쓸지 묻는 동안엔 덮어쓰지 않는다 */
  useEffect(() => {
    if (mode !== 'create' || !isDirty || pendingDraft || saving || continuing) return
    const timer = window.setTimeout(writeDraftNow, 600)
    return () => window.clearTimeout(timer)
  }, [mode, isDirty, pendingDraft, saving, continuing, writeDraftNow])
  /* 저장이 끝나 창이 닫히면 초안은 끝난 일 */
  useEffect(
    () => () => {
      if (submittedRef.current) clearPartyDraft(draftStorageKey)
    },
    [draftStorageKey],
  )

  const requestClose = async () => {
    if (saving) return
    if (
      isDirty &&
      !(await confirm({
        title: '확인',
        message:
          mode === 'create'
            ? '작성 중인 내용은 임시 저장되어 다음에 이어 쓸 수 있습니다. 창을 닫으시겠습니까?'
            : '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?',
      }))
    ) {
      return
    }
    if (isDirty && !pendingDraft) writeDraftNow()
    onClose()
  }

  const focusFirstMissing = () => {
    if (stage !== 'basic') setStage('basic')
    window.requestAnimationFrame(() => {
      if (!name.trim()) {
        nameInputRef.current?.focus()
        return
      }
      document.getElementById('party-form-scope')?.focus()
    })
  }

  const resetForCreateNext = () => {
    setName('')
    setShortName('')
    setLocalName('')
    setIdeologies([])
    setPosition('')
    setFounded({ ...EMPTY_PERIOD_DATE })
    setDissolved({ ...EMPTY_PERIOD_DATE })
    setLogoUrl('')
    setBrandColor('')
    setColorPalette([])
    /* 종류는 그대로 둔다 — 같은 종류를 연달아 적는 일이 많다(붕당 여럿, 정당 여럿) */
    setInitialSnapshot(partyFormSnapshot({ ...EMPTY_PARTY_FORM, kind }))
    setFormGeneration((generation) => generation + 1)
    setStage('basic')
    formScrollRef.current?.scrollTo({ top: 0 })
    window.requestAnimationFrame(() => nameInputRef.current?.focus())
  }

  const buildBody = (): CreatePoliticalPartyInput => {
    const parsedColor = normalizeBrandColorInput(brandColor)
    const body: CreatePoliticalPartyInput = {
      name: name.trim(),
      shortName: shortName.trim() || null,
      localName: localName.trim() || null,
      ideologyIds: ideologies.map((chip) => chip.id),
      position: position === '' ? null : position,
      kind,
      founded: structuredInputOf(founded),
      dissolved: structuredInputOf(dissolved),
      logoUrl: logoUrl.trim() || null,
      brandColor: parsedColor,
      colorPalette: colorPalette.length > 0 ? colorPalette : null,
      countryId: scope.countryId,
      historicalCountryId: scope.historicalCountryId,
    }
    return body
  }

  const submit = () => {
    if (!canSubmit) return
    submittedRef.current = true
    const body = buildBody()
    if (mode === 'create') onSubmitCreate(body)
    else if (partyId) onSubmitEdit(partyId, body)
  }

  /** 등록하고 창은 그대로 — 성공하면 폼을 비우고 다음 정당을 받는다 */
  const submitAndContinue = async () => {
    if (!canSubmit || mode !== 'create') return
    const body = buildBody()
    setContinuing(true)
    try {
      await onSubmitCreate(body, { keepOpen: true })
      setRegisteredInSession((prev) => [...prev, body.shortName || body.name])
      clearPartyDraft(draftStorageKey)
      setDraftSavedAt(null)
      resetForCreateNext()
    } catch {
      /* 오류 알림은 부모가 띄운다 — 입력은 그대로 둔다 */
    } finally {
      setContinuing(false)
    }
  }

  useModalSubmitShortcut({
    enabled: canSubmit && stage !== 'kind',
    scrollContainerRef: formScrollRef,
    onSubmit: ({ continueAfterSave }) => {
      if (continueAfterSave && mode === 'create') void submitAndContinue()
      else submit()
    },
  })

  const previewColor = normalizeBrandColorInput(brandColor)
  const positionLabel = POSITION_TONE_OPTIONS.find(
    (option) => option.value === position,
  )?.label

  const scopeCountryId = scope.countryId ?? undefined
  const scopeHistoricalCountryId = scope.historicalCountryId ?? undefined
  const { data: politicalSystems = [] } = usePoliticalSystems(
    scopeCountryId || scopeHistoricalCountryId
      ? { countryId: scopeCountryId, historicalCountryId: scopeHistoricalCountryId }
      : {},
  )
  const activeSystemForParty = useMemo(
    () =>
      findPoliticalSystemAtDate(politicalSystems, {
        countryId: scope.countryId,
        historicalCountryId: scope.historicalCountryId,
        era: founded.era,
        year: founded.year ?? null,
        month: founded.month ?? null,
        day: founded.day ?? null,
        fallbackToCurrent: founded.year == null,
      }),
    [politicalSystems, scope, founded],
  )
  const suggestsFactionKind =
    mode === 'create' &&
    kind === 'PARTY' &&
    Boolean(
      activeSystemForParty &&
        (activeSystemForParty.partySystem === 'NON_PARTISAN' ||
          activeSystemForParty.legislatureType === 'NONE' ||
          activeSystemForParty.governmentForm === 'ABSOLUTE_MONARCHY'),
    )

  const selectedScopeLabel = (() => {
    if (scope.countryId) {
      const modern = scopeCountriesQuery.data?.find((country) => country.id === scope.countryId)
      return modern ? { name: modern.name, flagEmoji: modern.flagEmoji } : null
    }
    if (scope.historicalCountryId) {
      const historical = scopeHistoricalCountriesQuery.data?.find(
        (country) => country.id === scope.historicalCountryId,
      )
      return historical ? { name: historical.name, isHistorical: true } : null
    }
    return null
  })()

  /* ─── 사건 등록 모달 흐름: 1 종류 카드 → 2 기본 · 노선 → 3 표지 · 색 ─── */
  const activeKindTone = PARTY_KIND_TONE_OPTIONS.find((option) => option.value === kind) ?? null
  const ActiveKindIcon = activeKindTone?.Icon ?? null
  /** 당시 헌정 체제(창당 연도, 없으면 현재)에서 짐작되는 종류 — 전근대·무정당·비의회면 붕당·파벌 */
  const recommendedKind = activeSystemForParty
    ? activeSystemForParty.partySystem === 'NON_PARTISAN' ||
      activeSystemForParty.legislatureType === 'NONE' ||
      activeSystemForParty.governmentForm === 'ABSOLUTE_MONARCHY'
      ? 'FACTION'
      : 'PARTY'
    : null

  const goToStage = (nextStage: PartyFormStage) => {
    setStage(nextStage)
    window.requestAnimationFrame(() => {
      formScrollRef.current?.scrollTo?.({ top: 0 })
      if (nextStage === 'basic' && mode === 'create' && !nameInputRef.current?.value) {
        nameInputRef.current?.focus()
      }
    })
  }

  const pickKindFromCard = (nextKind: string) => {
    playClickSound()
    setKind(nextKind as PoliticalPartyKind)
    setKindChosenOnCard(true)
    goToStage('basic')
  }

  const restoreDraft = () => {
    if (!pendingDraft) return
    playClickSound()
    setName(pendingDraft.name)
    setShortName(pendingDraft.shortName)
    setLocalName(pendingDraft.localName)
    setIdeologies(pendingDraft.ideologies)
    setPosition(pendingDraft.position)
    setKind(pendingDraft.kind)
    setFounded(pendingDraft.founded)
    setDissolved(pendingDraft.dissolved)
    setLogoUrl(pendingDraft.logoUrl)
    setBrandColor(pendingDraft.brandColor)
    setColorPalette(pendingDraft.colorPalette)
    if (scopeSelectable && (pendingDraft.scope.countryId || pendingDraft.scope.historicalCountryId)) {
      setScope(pendingDraft.scope)
    }
    setFormGeneration((generation) => generation + 1)
    setKindChosenOnCard(true)
    setPendingDraft(null)
    goToStage('basic')
  }

  const discardDraft = () => {
    playClickSound()
    clearPartyDraft(draftStorageKey)
    setPendingDraft(null)
  }

  const resetForm = async () => {
    if (
      !(await confirm({
        title: '초기화',
        message: '입력한 내용을 모두 비우고 처음 상태로 되돌립니다. 계속할까요?',
        confirmLabel: '초기화',
      }))
    ) {
      return
    }
    resetForCreateNext()
    setKind('PARTY')
    setKindChosenOnCard(false)
    setDraftSavedAt(null)
    clearPartyDraft(draftStorageKey)
    goToStage('kind')
  }

  const requiredTotal = scopeSelectable ? 2 : 1
  const requiredDoneCount = requiredTotal - missingRequired.length
  const foundedYearLabel =
    founded.year != null
      ? formatPartialDate(partialOfFormValue({ ...founded, month: undefined, day: undefined }))
      : null
  const isFactionKind = kind === 'FACTION'
  const showSpectrum = !isFactionKind || position !== ''

  const heroPills = (
    <>
      {foundedYearLabel ? (
        <HeroPill key={`founded-${foundedYearLabel}`}>
          <FiCalendar size={12} aria-hidden />
          {foundedYearLabel} 창당
        </HeroPill>
      ) : null}
      {positionLabel ? (
        <HeroPill key={`position-${position}`}>
          <FiCompass size={12} aria-hidden />
          {positionLabel}
        </HeroPill>
      ) : null}
      {ideologies[0] ? (
        <HeroPill key={`ideology-${ideologies[0].id}`}>
          <FiBookOpen size={12} aria-hidden />
          {ideologies[0].name}
          {ideologies.length > 1 ? ` 외 ${ideologies.length - 1}` : ''}
        </HeroPill>
      ) : null}
      {scopeSelectable && selectedScopeLabel ? (
        <HeroPill key={`scope-${selectedScopeLabel.name}`}>
          <FiFlag size={12} aria-hidden />
          {selectedScopeLabel.name}
        </HeroPill>
      ) : null}
    </>
  )

  const heroProgress = (
    <HeroProgress
      $done={requiredDoneCount === requiredTotal}
      role="status"
      aria-label={`필수 항목 ${requiredDoneCount}/${requiredTotal}`}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
        <circle cx="10" cy="10" r="8" className="track" />
        <circle
          cx="10"
          cy="10"
          r="8"
          className="bar"
          strokeDasharray={`${(requiredDoneCount / requiredTotal) * 50.27} 50.27`}
        />
      </svg>
      {requiredDoneCount === requiredTotal ? '필수 입력 완료' : `필수 ${requiredDoneCount}/${requiredTotal}`}
    </HeroProgress>
  )

  /* 2단계 왼쪽 — 어떤 정당인가(명칭 → 소속 → 존속 기간) */
  const basicSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.basic}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.basic}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.basic}-title`}>
        기본 정보
      </FormS.FormGroupTitle>
      <EventHero
        src=""
        uploading={false}
        onPick={() => undefined}
        onFile={() => undefined}
        onRemove={() => undefined}
        coverEnabled={false}
        toneRgb={activeKindTone?.rgb ?? null}
        topLeft={heroProgress}
        footer={heroPills}
        footerPlaceholder="창당 연도 · 스펙트럼 · 이념을 채우면 여기에 요약 알약이 붙어요"
      >
        <HeroTitleBlock>
          <HeroEyebrow htmlFor="party-form-name">
            명칭 <EventFormS.Required>*</EventFormS.Required>
          </HeroEyebrow>
          <HeroTitleStage>
            <HeroTitleInput
              ref={nameInputRef}
              id="party-form-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              aria-required
              placeholder={isFactionKind ? '예: 서인' : '예: 독일 사회민주당'}
            />
            <HeroInkLine $active={Boolean(name.trim())} aria-hidden />
          </HeroTitleStage>
          <HeroSubGrid>
            <div>
              <HeroSubLabel htmlFor="party-form-short-name">
                약칭 <span>(선택)</span>
              </HeroSubLabel>
              <HeroSubInput
                id="party-form-short-name"
                aria-label="약칭"
                value={shortName}
                onChange={(event) => setShortName(event.target.value)}
                placeholder={isFactionKind ? '예: 서' : '예: SPD'}
                autoComplete="off"
              />
            </div>
            <div>
              <HeroSubLabel htmlFor="party-form-local-name">
                현지어·별도 표기 <span>(선택)</span>
              </HeroSubLabel>
              <HeroSubInput
                id="party-form-local-name"
                aria-label="현지어·별도 표기"
                value={localName}
                onChange={(event) => setLocalName(event.target.value)}
                placeholder="예: Sozialdemokratische Partei Deutschlands"
                autoComplete="off"
              />
            </div>
          </HeroSubGrid>
        </HeroTitleBlock>
      </EventHero>
      <AiInlineQuickFillButton
        visible={
          !aiPanelOpen &&
          name.trim().length >= 2 &&
          founded.year == null &&
          !position
        }
        loading={aiLoading}
        subjectLabel={name.trim()}
        onClick={() => {
          void runPartyAiAssist(name.trim(), undefined, { keepExisting: true })
        }}
      />
      {suggestsFactionKind && activeSystemForParty ? (
        <KindHintRow>
          <EventFormS.Hint>
            참고: 당시 헌정 체제({formatPoliticalSystemContextSummary(activeSystemForParty)})는
            전근대·무정당·비의회 시기입니다 — 근대 정당이 아니라 붕당·정파·운동 단체라면{' '}
            <InlineTextBtn type="button" onClick={() => setKind('FACTION')}>
              붕당·파벌
            </InlineTextBtn>
            {' 또는 '}
            <InlineTextBtn type="button" onClick={() => setKind('MOVEMENT')}>
              정치 운동
            </InlineTextBtn>
            으로 구분할 수 있습니다.
          </EventFormS.Hint>
        </KindHintRow>
      ) : null}
      {scopeSelectable ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel htmlFor="party-form-scope">
            소속 국가 <EventFormS.Required>*</EventFormS.Required>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            <CountryPickerField
              id="party-form-scope"
              value={selectedScopeLabel}
              placeholder="현대 국가 또는 역사 국가"
              onOpen={() => setScopePickerOpen(true)}
              onClear={() => setScope({ countryId: null, historicalCountryId: null })}
            />
            <EventFormS.Hint>
              이 정당이 활동한 나라 — 지금 나라면 현대 국가, 바이마르 공화국·독일 제국처럼 옛 체제면 역사 국가.
            </EventFormS.Hint>
            <CountryPicker
              isOpen={scopePickerOpen}
              onClose={() => setScopePickerOpen(false)}
              mode="single"
              title="정당 소속 국가 선택"
              modernCountries={scopeCountriesQuery.data ?? []}
              historicalCountries={scopeHistoricalCountriesQuery.data ?? []}
              isLoading={scopeCountriesQuery.isLoading || scopeHistoricalCountriesQuery.isLoading}
              selectedIds={[scope.countryId ?? scope.historicalCountryId ?? ''].filter(Boolean)}
              onSelect={(picked) => {
                setScope(
                  picked.isHistorical
                    ? { countryId: null, historicalCountryId: picked.id }
                    : { countryId: picked.id, historicalCountryId: null },
                )
                setScopePickerOpen(false)
              }}
            />
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          존속 기간<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.DateRangeGrid>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>{isFactionKind ? '형성' : '창당·결성'}</FormS.SubTitleLabel>
              <PeriodDateField
                {...founded}
                ariaLabel="창당일"
                pickerTitle="창당일 선택"
                error={Boolean(foundedError)}
                onChange={setFounded}
              />
              {foundedError ? <EventFormS.ErrorMessage role="alert">{foundedError}</EventFormS.ErrorMessage> : null}
            </FormS.DateColumn>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>해산 (존속 중이면 비움)</FormS.SubTitleLabel>
              <PeriodDateField
                {...dissolved}
                ariaLabel="해산일"
                pickerTitle="해산일 선택"
                error={Boolean(dissolvedError) || dateOrderInvalid}
                onChange={setDissolved}
              />
              {dissolvedError ? <EventFormS.ErrorMessage role="alert">{dissolvedError}</EventFormS.ErrorMessage> : null}
            </FormS.DateColumn>
          </FormS.DateRangeGrid>
          <EventFormS.Hint>연도만 알면 연도만 — 월·일은 비워 둡니다. 기원전은 칸 끝의 서기를 눌러 바꿉니다.</EventFormS.Hint>
          {dateOrderInvalid ? (
            <EventFormS.ErrorMessage role="alert">
              해산({formatPartialDate(partialOfFormValue(dissolved))})이 창당(
              {formatPartialDate(partialOfFormValue(founded))})보다 앞설 수 없습니다.
            </EventFormS.ErrorMessage>
          ) : null}
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  /* 2단계 오른쪽 — 노선(스펙트럼 · 이념). 붕당·파벌은 좌우 스펙트럼이 없는 시대라 이념만 */
  const lineSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.line}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.line}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.line}-title`}>
        노선
        {positionLabel ? (
          <FormS.FormGroupSummaryBadge>{positionLabel}</FormS.FormGroupSummaryBadge>
        ) : null}
      </FormS.FormGroupTitle>
      {showSpectrum ? (
        <EventFormS.FormRow>
          <EventFormS.FormLabel as="div" id="party-form-position-label">
            스펙트럼<FormS.OptionalTag>(선택)</FormS.OptionalTag>
          </EventFormS.FormLabel>
          <EventFormS.FormField>
            <ToneChipGroup
              ariaLabelledBy="party-form-position-label"
              value={position}
              onChange={(next) => setPosition(next)}
              options={POSITION_TONE_OPTIONS}
              allowDeselect
              quiet="keep-icon"
            />
            <EventFormS.Hint>하나만 고릅니다. 고른 칩을 다시 누르면 해제됩니다.</EventFormS.Hint>
          </EventFormS.FormField>
        </EventFormS.FormRow>
      ) : null}
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="party-ideology-input">
          이념·노선<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <IdeologyPicker inputId="party-ideology-input" value={ideologies} onChange={setIdeologies} />
          <EventFormS.Hint>
            이념 목록에서 고릅니다 — 첫 칩이 대표. 없으면 친 이름으로 새로 만듭니다. 시기·메모는 정당 상세에서.
          </EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  /* 3단계 왼쪽 — 표지(로고 · 브랜드 컬러 · 상징색) */
  const markSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.mark}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.mark}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.mark}-title`}>표지</FormS.FormGroupTitle>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          로고·심벌<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <input
            ref={logoFileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleLogoFileChange}
          />
          {logoUrl ? (
            <KitUploadFilled>
              <KitUploadThumb>
                <img src={getUploadImageUrl(logoUrl)} alt="" />
              </KitUploadThumb>
              <KitUploadText>
                <strong>로고가 올라갔습니다</strong>
                <span>정당 목록·득표 표에 이 그림이 붙습니다</span>
              </KitUploadText>
              <KitUploadActions>
                <EventFormS.AddButton
                  type="button"
                  disabled={logoUploading}
                  onClick={() => {
                    playClickSound()
                    logoFileInputRef.current?.click()
                  }}
                >
                  바꾸기
                </EventFormS.AddButton>
                <KitUploadRemove
                  type="button"
                  aria-label="로고 제거"
                  disabled={logoUploading}
                  onClick={() => {
                    playClickSound()
                    setLogoUrl('')
                  }}
                >
                  <FiX size={14} />
                </KitUploadRemove>
              </KitUploadActions>
            </KitUploadFilled>
          ) : (
            <KitUploadStrip
              type="button"
              disabled={logoUploading}
              onClick={() => {
                playClickSound()
                logoFileInputRef.current?.click()
              }}
            >
              <KitUploadThumb>
                <FiImage size={16} />
              </KitUploadThumb>
              <KitUploadText>
                <strong>{logoUploading ? '올리는 중…' : '로고 이미지 올리기'}</strong>
                <span>JPG · PNG · WebP 권장</span>
              </KitUploadText>
            </KitUploadStrip>
          )}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="party-brand-color">
          브랜드 컬러<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <PartyColorRow>
            <PartyColorSwatchInput
              id="party-brand-color-swatch"
              type="color"
              value={previewColor ?? '#1f1f1f'}
              onChange={(event) => setBrandColor(event.target.value)}
              aria-label="색 선택 — 선택 시 텍스트 값도 자동 갱신"
            />
            <EventFormS.Input
              id="party-brand-color"
              value={brandColor}
              onChange={(event) => setBrandColor(event.target.value)}
              placeholder="#RRGGBB (선택)"
              autoComplete="off"
              aria-invalid={brandColorInvalid || undefined}
            />
          </PartyColorRow>
          {brandColorInvalid ? (
            <EventFormS.ErrorMessage role="alert">
              올바른 #RRGGBB 형식이 아닙니다. 색 선택기로 바꾸면 자동 보정됩니다.
            </EventFormS.ErrorMessage>
          ) : (
            <EventFormS.Hint>
              정당 목록·득표 막대의 색이 됩니다. 선택기와 텍스트는 서로 실시간 반영됩니다(#RRGGBB).
            </EventFormS.Hint>
          )}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div" id="party-color-palette-label">
          상징색<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <PaletteRow role="group" aria-labelledby="party-color-palette-label">
            {colorPalette.map((hex) => (
              <PaletteChip key={hex}>
                <span className="sw" style={{ background: hex }} aria-hidden />
                {hex}
                <button
                  type="button"
                  aria-label={`${hex} 빼기`}
                  onClick={() => setColorPalette((prev) => prev.filter((item) => item !== hex))}
                >
                  <FiX size={11} />
                </button>
              </PaletteChip>
            ))}
            {colorPalette.length < 12 ? (
              <>
                <PartyColorSwatchInput
                  type="color"
                  value={paletteDraft}
                  onChange={(event) => setPaletteDraft(event.target.value)}
                  aria-label="더할 상징색"
                />
                <PartyDescOutlineBtn
                  type="button"
                  onClick={() => {
                    const hex = paletteDraft.toUpperCase()
                    setColorPalette((prev) => (prev.includes(hex) ? prev : [...prev, hex]))
                  }}
                >
                  <FiPlus size={13} />
                  색 더하기
                </PartyDescOutlineBtn>
              </>
            ) : null}
          </PaletteRow>
          <EventFormS.Hint>당이 쓰는 색 여러 개(예: 검정·빨강). 차트·목록의 색은 위 브랜드 컬러 하나입니다.</EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  /* 3단계 오른쪽 — 목록 카드에서 보일 모습(색·로고·약칭을 넣는 즉시 반영) */
  const previewSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.preview}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.preview}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.preview}-title`}>미리보기</FormS.FormGroupTitle>
      <PartyPreviewCard aria-label="정당 표지 미리보기">
        <PartyPreviewLogo $accent={logoUrl ? undefined : (previewColor ?? undefined)}>
          {logoUrl ? (
            <img src={getUploadImageUrl(logoUrl)} alt="" />
          ) : (
            <span aria-hidden>{(shortName.trim() || name.trim() || '정').slice(0, 1)}</span>
          )}
        </PartyPreviewLogo>
        <PartyPreviewText>
          <strong>{name.trim() || '정당 명칭'}</strong>
          <span>
            {[
              shortName.trim(),
              positionLabel,
              kind !== 'PARTY' ? labelPoliticalPartyKind(kind) : null,
              foundedYearLabel ? `${foundedYearLabel} 창당` : null,
              dissolved.year != null
                ? `${formatPartialDate(partialOfFormValue({ ...dissolved, month: undefined, day: undefined }))} 해산`
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || '약칭·스펙트럼·설립 연도가 여기 붙습니다'}
          </span>
        </PartyPreviewText>
      </PartyPreviewCard>
    </FormS.FormGroupSection>
  )

  const renderColumns = (left: React.ReactNode, right: React.ReactNode) =>
    layoutMode === 'split' ? (
      <FormS.SplitColumnsGrid>
        <FormS.SplitColumnLeft>{left}</FormS.SplitColumnLeft>
        <FormS.SplitColumnRight>{right}</FormS.SplitColumnRight>
      </FormS.SplitColumnsGrid>
    ) : (
      <>
        {left}
        {right}
      </>
    )

  const basicBadge = missingRequired.length === 0 ? '✓' : null
  const markFilledCount = [logoUrl, brandColor.trim(), colorPalette.length > 0].filter(Boolean).length
  const busy = saving || continuing

  return (
    <RegisterModal
      isOpen
      onClose={() => {
        void requestClose()
      }}
      closeOnEsc={!saving}
      closeOnOverlayClick={!saving}
      trapFocus={false}
      title={mode === 'edit' ? '정당 수정' : '정당 등록'}
      headerActions={
        stage === 'kind' ? (
          <HeaderActionsBar>
            <AiAssistHeaderButton
              active={aiPanelOpen}
              loading={aiLoading}
              onClick={() => {
                setStage('basic')
                setAiPanelOpen(true)
              }}
            />
          </HeaderActionsBar>
        ) : (
          <HeaderActionsBar>
            <AiAssistHeaderButton
              active={aiPanelOpen}
              loading={aiLoading}
              onClick={() => setAiPanelOpen((prev) => !prev)}
            />
            <HeaderKindSwitchBtn
              type="button"
              style={
                activeKindTone
                  ? ({
                      '--dom-rgb': activeKindTone.rgb,
                      '--dom-text': activeKindTone.text,
                      '--dom-text-dark': activeKindTone.textDark,
                    } as React.CSSProperties)
                  : undefined
              }
              aria-label={`정당 종류: ${labelPoliticalPartyKind(kind)} (클릭하여 종류 카드 다시 고르기)`}
              title="작성 중인 내용은 그대로 두고 종류 카드를 다시 엽니다"
              onClick={() => {
                playClickSound()
                goToStage('kind')
              }}
            >
              {ActiveKindIcon ? <ActiveKindIcon size={12} aria-hidden /> : null}
              <span>{labelPoliticalPartyKind(kind)} · 변경</span>
            </HeaderKindSwitchBtn>
            <HeaderWizardSwitchGroup aria-label="단계 전환">
              <HeaderWizardStepBtn
                type="button"
                $active={stage === 'basic'}
                aria-current={stage === 'basic' ? 'step' : undefined}
                onClick={() => goToStage('basic')}
              >
                <span>2 기본 · 노선</span>
                {basicBadge ? (
                  <SectionJumpBadge $done aria-hidden>
                    {basicBadge}
                  </SectionJumpBadge>
                ) : null}
              </HeaderWizardStepBtn>
              <HeaderWizardStepBtn
                type="button"
                $active={stage === 'mark'}
                aria-current={stage === 'mark' ? 'step' : undefined}
                onClick={() => goToStage('mark')}
              >
                <span>3 표지 · 색</span>
                {markFilledCount > 0 ? <SectionJumpBadge aria-hidden>{markFilledCount}</SectionJumpBadge> : null}
              </HeaderWizardStepBtn>
            </HeaderWizardSwitchGroup>
            <FormS.LayoutModeToggleBtn
              type="button"
              $active={layoutMode === 'split'}
              aria-pressed={layoutMode === 'split'}
              aria-label={layoutMode === 'split' ? '1단 세로 보기로 전환' : '2단 좌우 분할 보기로 전환'}
              onClick={toggleLayoutMode}
            >
              <FiColumns size={13} aria-hidden="true" />
              <span>{layoutMode === 'split' ? '2단 분할' : '1단 보기'}</span>
            </FormS.LayoutModeToggleBtn>
            {mode === 'create' && isDirty && !busy ? (
              <HeaderResetBtn
                type="button"
                aria-label="작성 내용 초기화"
                title="입력한 내용을 모두 비우고 처음 상태로 되돌립니다"
                onClick={() => {
                  void resetForm()
                }}
              >
                초기화
              </HeaderResetBtn>
            ) : null}
          </HeaderActionsBar>
        )
      }
      maxWidth={stage !== 'kind' && layoutMode === 'split' ? 'min(1440px, 96vw)' : 'min(1040px, 96vw)'}
      minHeight={stage === 'kind' ? 'auto' : '90vh'}
      height={stage !== 'kind' && layoutMode === 'split' ? '90vh' : undefined}
      fullBleedOnMobile
    >
      {stage === 'kind' ? (
        <KindStageScroll>
          {pendingDraft ? (
            <DraftResumeBanner draft={pendingDraft} onRestore={restoreDraft} onDiscard={discardDraft} />
          ) : null}
          <RegisterKindStage
            stepLabel={mode === 'create' ? '1 / 3' : '종류 변경'}
            heading="정당 종류"
            cards={PARTY_KIND_CARDS}
            selectedValue={kindChosenOnCard ? kind : null}
            recommendedValue={recommendedKind}
            recommendedReason={activeSystemForParty?.name ?? null}
            onSelect={pickKindFromCard}
            onSkip={() => {
              playClickSound()
              goToStage('basic')
            }}
            skipLabel={
              kindChosenOnCard
                ? `'${labelPoliticalPartyKind(kind)}' 그대로 계속`
                : `'${labelPoliticalPartyKind(kind)}'으로 바로 작성`
            }
          />
        </KindStageScroll>
      ) : (
        <>
          <FormS.MilitaryModalFormScroll ref={formScrollRef} $layoutMode={layoutMode}>
            <AiFormAssistPanel
              isOpen={aiPanelOpen}
              loading={aiLoading}
              title="AI 정당 초안 도우미"
              subtitle="정당·붕당·정파명이나 사료 설명을 넣으면 약칭·원어명·창당/해산 시점·정치 스펙트럼·이념·상징색을 채웁니다."
              placeholder="예: 독일 사회민주당, 중국 국민당, 볼셰비키, 국가파시스트당, 노론..."
              examples={[
                { label: '독일 사회민주당', value: '독일 사회민주당' },
                { label: '중국 국민당', value: '중국 국민당' },
                { label: '노론', value: '조선 숙종 시기 서인에서 분화된 노론' },
              ]}
              initialSeedText={name}
              overwriteExisting={aiOverwrite}
              onOverwriteChange={setAiOverwrite}
              onRun={(promptText, modelId) => {
                void runPartyAiAssist(promptText, modelId)
              }}
              onClose={() => setAiPanelOpen(false)}
              lastSummaryNote={aiLastSummary}
              errorMessage={aiErrorMessage}
              diagnosticNotes={aiDiagnostics}
              onUndo={aiUndoSnapshot ? handleUndoPartyAi : undefined}
            />
            {!aiPanelOpen && aiLastSummary && aiUndoSnapshot ? (
              <AiUndoInlineStrip
                summaryNote={aiLastSummary}
                onUndo={handleUndoPartyAi}
                onDismiss={() => setAiLastSummary(null)}
              />
            ) : null}
            {loadingEdit ? (
              <KitFormLoading label="정당 정보를 불러오는 중" />
            ) : (
              <>
                {busy ? (
                  <FormS.BusyBar role="status" aria-live="polite">
                    {mode === 'create' ? '정당을 등록하는 중...' : '수정 사항을 저장하는 중...'}
                  </FormS.BusyBar>
                ) : registeredInSession.length > 0 ? (
                  <RegisteredInSessionBar role="status" aria-live="polite">
                    <strong>이 창에서 {registeredInSession.length}개 등록</strong>
                    <span className="names">{registeredInSession.join(' · ')}</span>
                  </RegisteredInSessionBar>
                ) : null}
                <EventFormS.FormSection key={formGeneration}>
                  {stage === 'basic'
                    ? renderColumns(basicSectionNode, lineSectionNode)
                    : renderColumns(markSectionNode, previewSectionNode)}
                </EventFormS.FormSection>
              </>
            )}
          </FormS.MilitaryModalFormScroll>
          <PersonRegisterModalStickyFooter>
            <FooterHint $warning={!loadingEdit && (missingRequired.length > 0 || Boolean(formProblem))}>
              {mode === 'create' && draftSavedAt ? (
                <DraftSavedBadge
                  role="status"
                  aria-label="임시 자동 저장됨"
                  title="작성 중인 내용은 이 브라우저에 자동으로 임시 저장됩니다"
                >
                  자동 저장됨
                </DraftSavedBadge>
              ) : null}
              {loadingEdit ? null : missingRequired.length > 0 ? (
                <FooterJumpButton
                  type="button"
                  onClick={focusFirstMissing}
                  title="클릭하면 해당 필수 입력 칸으로 이동합니다"
                >
                  <FooterStepDots aria-hidden>
                    {Array.from({ length: requiredTotal }, (_, dotIndex) => (
                      <FooterStepDot key={dotIndex} $filled={dotIndex < requiredDoneCount} />
                    ))}
                  </FooterStepDots>
                  <span>필수 입력: {missingRequired[0]}</span>
                  {missingRequired.length > 1 ? (
                    <FooterMissingCount>외 {missingRequired.length - 1}건</FooterMissingCount>
                  ) : null}
                  <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
                </FooterJumpButton>
              ) : formProblem ? (
                <FooterProblemText role="alert">{formProblem}</FooterProblemText>
              ) : mode === 'create' && stage === 'basic' ? (
                <FooterReadyGroup>
                  <FooterReadyBadge>✓ 기본 정보 입력 완료</FooterReadyBadge>
                  <span>‘다음 단계’에서 로고·색을 넣거나 바로 등록하세요</span>
                  <FooterShortcutItem>
                    <FooterKbd>⌘↵</FooterKbd>
                    <span>등록</span>
                  </FooterShortcutItem>
                </FooterReadyGroup>
              ) : (
                <FooterReadyGroup>
                  <FooterReadyBadge>✓ {mode === 'create' ? '등록 준비 완료' : '수정 준비 완료'}</FooterReadyBadge>
                  <FooterShortcutItem>
                    <FooterKbd>⌘↵</FooterKbd>
                    <span>저장</span>
                  </FooterShortcutItem>
                  {mode === 'create' ? (
                    <FooterShortcutItem>
                      <FooterKbd>⇧⌘↵</FooterKbd>
                      <span>등록 후 계속</span>
                    </FooterShortcutItem>
                  ) : null}
                </FooterReadyGroup>
              )}
            </FooterHint>
            <FooterActions>
              <PersonRegisterModalCancelBtn
                type="button"
                onClick={() => {
                  void requestClose()
                }}
                disabled={busy}
              >
                {registeredInSession.length > 0 && !isDirty ? '닫기' : '취소'}
              </PersonRegisterModalCancelBtn>
              {stage === 'basic' && mode === 'create' ? (
                <>
                  <WizardFooterStepBtn type="button" onClick={() => goToStage('kind')} disabled={busy}>
                    <FiArrowLeft size={14} aria-hidden />
                    <span>이전 단계</span>
                  </WizardFooterStepBtn>
                  <WizardPrimaryNextBtn
                    type="button"
                    disabled={busy}
                    onClick={() => goToStage('mark')}
                    title="로고·브랜드 컬러를 넣고 등록하는 3단계로 이동합니다"
                  >
                    <span>다음 단계</span>
                    <FiArrowRight size={15} aria-hidden />
                  </WizardPrimaryNextBtn>
                </>
              ) : null}
              {stage === 'mark' ? (
                <WizardFooterStepBtn type="button" onClick={() => goToStage('basic')} disabled={busy}>
                  <FiArrowLeft size={14} aria-hidden />
                  <span>이전 단계</span>
                </WizardFooterStepBtn>
              ) : null}
              {stage === 'basic' && mode === 'edit' ? (
                <WizardFooterStepBtn type="button" onClick={() => goToStage('mark')} disabled={busy}>
                  <span>표지 · 색</span>
                  <FiArrowRight size={14} aria-hidden />
                </WizardFooterStepBtn>
              ) : null}
              {mode === 'create' && stage === 'mark' ? (
                <PersonRegisterModalCancelBtn
                  type="button"
                  disabled={!canSubmit}
                  title="이 정당을 등록하고 창을 비워 같은 종류·소속으로 다음 정당을 이어서 입력합니다 (단축키: ⌘/Ctrl + Shift + Enter)"
                  onClick={() => {
                    void submitAndContinue()
                  }}
                >
                  {continuing ? '등록 중...' : '등록 후 계속'}
                </PersonRegisterModalCancelBtn>
              ) : null}
              {stage === 'mark' || mode === 'edit' ? (
                <ProgressPrimaryBtn
                  type="button"
                  disabled={!canSubmit}
                  $progress={requiredDoneCount / requiredTotal}
                  title={
                    missingRequired.length > 0
                      ? `필수 입력: ${missingRequired.join(', ')}`
                      : (formProblem ?? '단축키: ⌘/Ctrl + Enter')
                  }
                  onClick={submit}
                >
                  {saving
                    ? mode === 'create'
                      ? '등록 중...'
                      : '수정 중...'
                    : logoUploading
                      ? '로고 올리는 중...'
                      : mode === 'create'
                        ? '정당 등록'
                        : '수정 완료'}
                  {mode === 'create' && missingRequired.length > 0 ? (
                    <ProgressCount aria-hidden>
                      {requiredDoneCount}/{requiredTotal}
                    </ProgressCount>
                  ) : null}
                </ProgressPrimaryBtn>
              ) : null}
            </FooterActions>
          </PersonRegisterModalStickyFooter>
        </>
      )}
    </RegisterModal>
  )
}

/* ─── 종류 카드 문구 ─── */

const PARTY_KIND_CARD_COPY: Record<string, { desc: string; examples: string }> = {
  PARTY: {
    desc: '선거에 후보를 내고 의석을 다투는 근대 정당',
    examples: '독일 사회민주당 · 영국 보수당 · 국민의힘',
  },
  MOVEMENT: {
    desc: '정당으로 조직되기 전의 정치 운동·결사',
    examples: '전투 파쇼(1919) · 차티스트 운동 · 신간회',
  },
  FACTION: {
    desc: '선거 없는 시대의 정치 집단·정파',
    examples: '동인·서인 · 옵티마테스 · 초기 휘그·토리',
  },
  PARLIAMENTARY_GROUP: {
    desc: '의회 안에서 함께 움직이는 의원 집단',
    examples: '자코뱅 클럽 · 원내 교섭단체 · 의원 연맹',
  },
  ELECTORAL_LIST: {
    desc: '여러 정당이 한 명부로 한 정당처럼 득표',
    examples: '인민전선 · 선거 연합 명부',
  },
  OTHER: {
    desc: '위 분류에 맞지 않는 정치 조직',
    examples: '망명 정파 · 군사 평의회',
  },
}

const PARTY_KIND_CARDS: RegisterKindCard[] = PARTY_KIND_TONE_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
  desc: PARTY_KIND_CARD_COPY[option.value]?.desc ?? '',
  examples: PARTY_KIND_CARD_COPY[option.value]?.examples ?? '',
  Icon: option.Icon,
  rgb: option.rgb,
  text: option.text,
  textDark: option.textDark,
  accent: option.accent,
}))

/* ─── 자동 저장 초안 ─── */

const PARTY_DRAFT_PREFIX = 'papyrus.draft.party:'

interface PartyDraft extends PartyFormValues {
  scope: { countryId: string | null; historicalCountryId: string | null }
  savedAt: number
}

function readPartyDraft(storageKey: string): PartyDraft | null {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PartyDraft>
    if (typeof parsed.savedAt !== 'number' || typeof parsed.name !== 'string') return null
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    const period = (value: unknown): PeriodDateFormValue =>
      value && typeof value === 'object' ? (value as PeriodDateFormValue) : { ...EMPTY_PERIOD_DATE }
    return {
      name: parsed.name,
      shortName: text(parsed.shortName),
      localName: text(parsed.localName),
      ideologies: Array.isArray(parsed.ideologies) ? parsed.ideologies : [],
      position: (text(parsed.position) as PoliticalPosition | '') || '',
      kind: (text(parsed.kind) as PoliticalPartyKind) || 'PARTY',
      founded: period(parsed.founded),
      dissolved: period(parsed.dissolved),
      logoUrl: text(parsed.logoUrl),
      brandColor: text(parsed.brandColor),
      colorPalette: Array.isArray(parsed.colorPalette) ? parsed.colorPalette : [],
      scope: {
        countryId: parsed.scope?.countryId ?? null,
        historicalCountryId: parsed.scope?.historicalCountryId ?? null,
      },
      savedAt: parsed.savedAt,
    }
  } catch {
    return null
  }
}

function clearPartyDraft(storageKey: string) {
  try {
    localStorage.removeItem(storageKey)
  } catch {
    // 무시
  }
}

function formatDraftAge(savedAt: number): string {
  const minutes = Math.round((Date.now() - savedAt) / 60000)
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}시간 전`
  return `${Math.round(hours / 24)}일 전`
}

/** 지난번 쓰다 닫은 정당 — 이어 쓸지 지울지(사건·선거 등록 모달의 초안 띠와 같은 꼴) */
function DraftResumeBanner({
  draft,
  onRestore,
  onDiscard,
}: {
  draft: PartyDraft
  onRestore: () => void
  onDiscard: () => void
}) {
  const headline = draft.name.trim() || `${labelPoliticalPartyKind(draft.kind)} 초안`
  const meta = [draft.name.trim() ? labelPoliticalPartyKind(draft.kind) : null, formatDraftAge(draft.savedAt)]
    .filter(Boolean)
    .join(' · ')
  return (
    <DraftBanner role="status" aria-label="임시 저장된 정당 초안 안내">
      <DraftBannerLeft>
        <FiRotateCcw size={14} aria-hidden />
        <span className="label">임시 저장됨</span>
        <span className="headline">{headline}</span>
        <span className="meta">{meta}</span>
      </DraftBannerLeft>
      <DraftBannerActions>
        <DraftDiscardBtn type="button" aria-label="임시 저장본 버리기" onClick={onDiscard}>
          삭제
        </DraftDiscardBtn>
        <DraftRestoreBtn type="button" aria-label="임시 저장본 이어쓰기" onClick={onRestore}>
          <span>이어쓰기</span>
          <FiArrowRight size={13} aria-hidden />
        </DraftRestoreBtn>
      </DraftBannerActions>
    </DraftBanner>
  )
}

/* ─── 조판 — 선거 등록 모달과 같은 값 ─── */

const KindStageScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 32px 28px;

  @media (max-width: 640px) {
    padding: 18px 16px 22px;
  }
`

const KindHintRow = styled.div`
  margin: -6px 0 14px;
`

const InlineTextBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 700;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
`

const FooterProblemText = styled.span`
  color: ${({ theme }) => theme.colors.error};
`

const HeroTitleBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`

const HeroEyebrow = styled.label`
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HeroTitleStage = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
`

const HeroTitleInput = styled.input`
  height: 48px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  caret-color: rgb(var(--hero-rgb, 99, 102, 241));
  font: inherit;
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.028em;
  outline: none;

  &:focus,
  &:focus-visible {
    border: none;
    outline: none;
    box-shadow: none;
  }
  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.26)' : 'rgba(15, 23, 42, 0.25)'};
    font-weight: 700;
  }

  @media (max-width: 560px) {
    height: 44px;
    font-size: 22px;
  }
`

const HeroInkLine = styled.span<{ $active: boolean }>`
  position: relative;
  display: block;
  width: 100%;
  height: 2.5px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)'};
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: rgb(var(--hero-rgb, 99, 102, 241));
    transform: scaleX(${({ $active }) => ($active ? 1 : 0.14)});
    opacity: ${({ $active }) => ($active ? 1 : 0.45)};
    transform-origin: left center;
    transition:
      transform 0.42s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.25s ease;
  }

  ${HeroTitleStage}:focus-within &::after {
    transform: scaleX(1);
    opacity: 1;
  }
`

const HeroSubGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 4px 20px;
  margin-top: 8px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const HeroSubLabel = styled.label`
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};

  span {
    font-size: 11.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const HeroSubInput = styled.input`
  width: 100%;
  height: 34px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  caret-color: rgb(var(--hero-rgb, 99, 102, 241));
  font: inherit;
  font-size: 15px;
  outline: none;

  &:focus,
  &:focus-visible {
    border: none;
    outline: none;
    box-shadow: none;
  }
  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(15, 23, 42, 0.32)'};
  }
`

const HeroProgress = styled.span<{ $done: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 11px 0 7px;
  border-radius: 999px;
  background: ${({ $done, theme }) =>
    $done ? '#10b981' : theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)'};
  color: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.text.secondary)};
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;

  svg {
    transform: rotate(-90deg);
  }
  .track {
    fill: none;
    stroke: ${({ $done, theme }) =>
      $done
        ? 'rgba(255, 255, 255, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.18)'
          : 'rgba(15, 23, 42, 0.14)'};
    stroke-width: 3;
  }
  .bar {
    fill: none;
    stroke: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.primary)};
    stroke-width: 3;
    stroke-linecap: round;
    transition: stroke-dasharray 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
`

const DraftBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  max-width: 910px;
  min-height: 46px;
  margin: 0 auto 12px;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.secondary};
`

const DraftBannerLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 240px;
  min-width: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};

  > svg {
    flex-shrink: 0;
  }
  .label {
    flex-shrink: 0;
    font-size: 12.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  .label::after {
    content: '·';
    margin-left: 8px;
    color: ${({ theme }) => theme.colors.border.default};
  }
  .headline {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  .meta {
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
`

const DraftBannerActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
`

const DraftDiscardBtn = styled.button`
  height: 30px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: rgba(239, 68, 68, 0.08);
  }
`

const DraftRestoreBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 7px;
  background: ${({ theme }) => theme.colors.background.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

export function normalizeBrandColorInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  if (!/^#[0-9A-Fa-f]{6}$/.test(withHash)) return null
  return withHash.toLowerCase()
}


/** 이 창에서 이어서 등록한 정당들 */
const RegisteredInSessionBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.08)'};

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  .names {
    min-width: 0;
  }
`

const PaletteRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
`

/** 상징색 칩 */
const PaletteChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 4px 3px 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};

  .sw {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    border: 1px solid ${({ theme }) => theme.colors.border.light};
  }
  button {
    display: inline-flex;
    padding: 2px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: pointer;
  }
`

const PartyColorRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 320px;
`

const PartyColorSwatchInput = styled.input`
  flex-shrink: 0;
  width: 44px;
  height: 41px;
  padding: 3px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  border-radius: 8px;
  background: ${({ theme }) => kitC(theme).content};
  cursor: pointer;
`

/* 목록 카드 미리보기 — 왼쪽 색 띠 대신 머리글자 칸이 브랜드 컬러를 입는다 */
const PartyPreviewCard = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 420px;
  padding: 12px 14px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  border-radius: 10px;
  background: ${({ theme }) => kitC(theme).content};
`

const PartyPreviewLogo = styled.span<{ $accent?: string }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid ${({ theme, $accent }) => $accent ?? kitC(theme).border};
  background: ${({ theme, $accent }) => $accent ?? kitC(theme).section};
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme, $accent }) => ($accent ? '#ffffff' : kitC(theme).textSecondary)};

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
`

const PartyPreviewText = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 700;
    color: ${({ theme }) => kitC(theme).textPrimary};
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: ${({ theme }) => kitC(theme).textSecondary};
  }
`
