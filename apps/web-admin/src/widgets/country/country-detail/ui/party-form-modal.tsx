/**
 * 정당 등록·수정 모달 — 국가 상세 「정당」 탭 · 정당 카탈로그 · 사건 상세 정당 칸이 함께 쓰는 하나뿐인 정당 폼.
 * country-political-parties-block.widget.tsx(4천 줄)에서 떼어 냈다.
 */
import React, { useMemo, useRef, useState } from 'react'
import {
  FiColumns,
  FiImage,
  FiPlus,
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
  POLITICAL_PARTY_KIND_OPTIONS,
  labelPoliticalPartyKind,
  politicalPartyApi,
} from '@/shared/api/political-party'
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
  FooterActions,
  HeaderActionsBar,
  RegisterFooterStatus,
  useModalSubmitShortcut,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { PersonRegisterModalCancelBtn, PersonRegisterModalStickyFooter } from '@/shared/ui/register-modal-shell/register-modal-shell'
import { PartyDescOutlineBtn } from './country-politics-tab.styles'
import * as FormS from './military-unit-form/styles'
import { type IdeologyChip, IdeologyPicker } from '@/widgets/ideology/ideology-picker'
import {
  PARTY_KIND_TONE_OPTIONS,
  POSITION_TONE_OPTIONS,
  ToneChipGroup,
  useSplitLayoutMode,
} from './politics-form/politics-form-parts'

/** 정당 등록 모달의 세 묶음 — 사건 등록 모달처럼 점+선 머리로 구획 */
const PARTY_FORM_SECTION_ID = {
  basic: 'party-form-group-basic',
  line: 'party-form-group-line',
  mark: 'party-form-group-mark',
} as const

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

export function PartyFormModal({
  countryId,
  historicalCountryId,
  scopeSelectable = false,
  defaultName = '',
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

  const isDirty =
    partyFormSnapshot({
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
    }) !== initialSnapshot

  const requestClose = async () => {
    if (saving) return
    if (
      isDirty &&
      !(await confirm({
        title: '확인',
        message:
          mode === 'create'
            ? '작성 중인 정당 정보가 사라집니다. 창을 닫으시겠습니까?'
            : '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?',
      }))
    ) {
      return
    }
    onClose()
  }

  const resetForCreateNext = () => {
    setName('')
    setShortName('')
    setLocalName('')
    setIdeologies([])
    setPosition('')
    setKind('PARTY')
    setFounded({ ...EMPTY_PERIOD_DATE })
    setDissolved({ ...EMPTY_PERIOD_DATE })
    setLogoUrl('')
    setBrandColor('')
    setColorPalette([])
    setInitialSnapshot(partyFormSnapshot(EMPTY_PARTY_FORM))
    setFormGeneration((generation) => generation + 1)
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
      resetForCreateNext()
    } catch {
      /* 오류 알림은 부모가 띄운다 — 입력은 그대로 둔다 */
    } finally {
      setContinuing(false)
    }
  }

  useModalSubmitShortcut({
    enabled: canSubmit,
    scrollContainerRef: formScrollRef,
    onSubmit: submit,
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

  const basicSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.basic}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.basic}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.basic}-title`}>
        기본 정보
      </FormS.FormGroupTitle>
      <EventFormS.FormRow>
        <EventFormS.FormLabel htmlFor="party-form-name">
          명칭 <EventFormS.Required>*</EventFormS.Required>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.TitleInput
            ref={nameInputRef}
            id="party-form-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            aria-required
            placeholder="예: 독일 사회민주당"
          />
          <FormS.SubTitleGrid>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>약칭 (선택)</FormS.SubTitleLabel>
              <FormS.AbbrInput
                id="party-form-short-name"
                aria-label="약칭"
                value={shortName}
                onChange={(event) => setShortName(event.target.value)}
                placeholder="예: SPD"
                autoComplete="off"
              />
            </FormS.SubTitleField>
            <FormS.SubTitleField>
              <FormS.SubTitleLabel>현지어·별도 표기 (선택)</FormS.SubTitleLabel>
              <FormS.AbbrInput
                id="party-form-local-name"
                aria-label="현지어·별도 표기"
                value={localName}
                onChange={(event) => setLocalName(event.target.value)}
                placeholder="예: Sozialdemokratische Partei Deutschlands"
                autoComplete="off"
              />
            </FormS.SubTitleField>
          </FormS.SubTitleGrid>
        </EventFormS.FormField>
      </EventFormS.FormRow>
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
        <EventFormS.FormLabel as="div" id="party-form-kind-label">
          종류
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <ToneChipGroup
            ariaLabelledBy="party-form-kind-label"
            value={kind}
            onChange={(next) => {
              if (next) setKind(next)
            }}
            options={PARTY_KIND_TONE_OPTIONS}
          />
          <EventFormS.Hint>
            {POLITICAL_PARTY_KIND_OPTIONS.find((option) => option.value === kind)?.hint ?? ''}
          </EventFormS.Hint>
          {suggestsFactionKind && activeSystemForParty ? (
            <EventFormS.Hint>
              참고: 당시 헌정 체제({formatPoliticalSystemContextSummary(activeSystemForParty)})는 전근대·무정당·비의회 시기입니다 — 근대 정당이 아니라 붕당·정파·운동 단체라면{' '}
              <button
                type="button"
                onClick={() => setKind('FACTION')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'inherit',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                붕당·파벌
              </button>
              {' 또는 '}
              <button
                type="button"
                onClick={() => setKind('MOVEMENT')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'inherit',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                정치 운동
              </button>
              으로 구분할 수 있습니다.
            </EventFormS.Hint>
          ) : null}
        </EventFormS.FormField>
      </EventFormS.FormRow>
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">
          존속 기간<FormS.OptionalTag>(선택)</FormS.OptionalTag>
        </EventFormS.FormLabel>
        <EventFormS.FormField>
          <FormS.DateRangeGrid>
            <FormS.DateColumn>
              <FormS.SubTitleLabel>창당·결성</FormS.SubTitleLabel>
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
          />
          <EventFormS.Hint>
            하나만 고릅니다. 고른 칩을 다시 누르면 해제됩니다.
          </EventFormS.Hint>
        </EventFormS.FormField>
      </EventFormS.FormRow>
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

  const markSectionNode = (
    <FormS.FormGroupSection
      id={PARTY_FORM_SECTION_ID.mark}
      aria-labelledby={`${PARTY_FORM_SECTION_ID.mark}-title`}
    >
      <FormS.FormGroupTitle id={`${PARTY_FORM_SECTION_ID.mark}-title`}>
        표지
      </FormS.FormGroupTitle>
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
              value={previewColor ?? '#6366f1'}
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
              정당 목록·득표 막대의 색이 됩니다. 선택기와 텍스트는 서로 실시간
              반영됩니다(#RRGGBB).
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
                <button type="button" aria-label={`${hex} 빼기`} onClick={() => setColorPalette((prev) => prev.filter((item) => item !== hex))}>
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
      <EventFormS.FormRow>
        <EventFormS.FormLabel as="div">미리보기</EventFormS.FormLabel>
        <EventFormS.FormField>
          {/* 목록 카드에서 보일 모습 — 색·로고·약칭을 넣는 즉시 반영 */}
          <PartyPreviewCard
            $accent={previewColor ?? undefined}
            aria-label="정당 표지 미리보기"
          >
            <PartyPreviewLogo>
              {logoUrl ? (
                <img src={getUploadImageUrl(logoUrl)} alt="" />
              ) : (
                <span aria-hidden>
                  {(shortName.trim() || name.trim() || '정').slice(0, 1)}
                </span>
              )}
            </PartyPreviewLogo>
            <PartyPreviewText>
              <strong>{name.trim() || '정당 명칭'}</strong>
              <span>
                {[
                  shortName.trim(),
                  positionLabel,
                  kind !== 'PARTY' ? labelPoliticalPartyKind(kind) : null,
                  founded.year != null
                    ? `${formatPartialDate(partialOfFormValue({ ...founded, month: undefined, day: undefined }))} 창당`
                    : null,
                  dissolved.year != null
                    ? `${formatPartialDate(partialOfFormValue({ ...dissolved, month: undefined, day: undefined }))} 해산`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || '약칭·스펙트럼·설립 연도가 여기 붙습니다'}
              </span>
            </PartyPreviewText>
          </PartyPreviewCard>
        </EventFormS.FormField>
      </EventFormS.FormRow>
    </FormS.FormGroupSection>
  )

  return (
    <RegisterModal
      isOpen
      onClose={() => {
        void requestClose()
      }}
      closeOnEsc={!saving}
      closeOnOverlayClick={!saving}
      trapFocus={false}
      initialFocusRef={mode === 'create' ? nameInputRef : undefined}
      title={mode === 'edit' ? '정당 수정' : '정당 등록'}
      headerActions={
        <HeaderActionsBar>
          <FormS.LayoutModeToggleBtn
            type="button"
            $active={layoutMode === 'split'}
            aria-pressed={layoutMode === 'split'}
            aria-label={
              layoutMode === 'split'
                ? '1단 세로 보기로 전환'
                : '2단 좌우 분할 보기로 전환'
            }
            onClick={toggleLayoutMode}
          >
            <FiColumns size={13} aria-hidden="true" />
            <span>{layoutMode === 'split' ? '2단 분할' : '1단 보기'}</span>
          </FormS.LayoutModeToggleBtn>
        </HeaderActionsBar>
      }
      maxWidth={
        layoutMode === 'split' ? 'min(1440px, 96vw)' : 'min(1040px, 96vw)'
      }
      minHeight="90vh"
      height={layoutMode === 'split' ? '90vh' : undefined}
      fullBleedOnMobile
    >
      <FormS.MilitaryModalFormScroll ref={formScrollRef} $layoutMode={layoutMode}>
        {loadingEdit ? (
          <KitFormLoading label="정당 정보를 불러오는 중" />
        ) : (
          <>
            {saving || continuing ? (
              <FormS.BusyBar role="status" aria-live="polite">
                {mode === 'create'
                  ? '정당을 등록하는 중...'
                  : '수정 사항을 저장하는 중...'}
              </FormS.BusyBar>
            ) : registeredInSession.length > 0 ? (
              <RegisteredInSessionBar role="status" aria-live="polite">
                <strong>이 창에서 {registeredInSession.length}개 등록</strong>
                <span className="names">{registeredInSession.join(' · ')}</span>
              </RegisteredInSessionBar>
            ) : null}
            <EventFormS.FormSection key={formGeneration}>
              {layoutMode === 'split' ? (
                <FormS.SplitColumnsGrid>
                  <FormS.SplitColumnLeft>
                    {basicSectionNode}
                    {lineSectionNode}
                  </FormS.SplitColumnLeft>
                  <FormS.SplitColumnRight>{markSectionNode}</FormS.SplitColumnRight>
                </FormS.SplitColumnsGrid>
              ) : (
                <>
                  {basicSectionNode}
                  {lineSectionNode}
                  {markSectionNode}
                </>
              )}
            </EventFormS.FormSection>
          </>
        )}
      </FormS.MilitaryModalFormScroll>
      <PersonRegisterModalStickyFooter>
        <RegisterFooterStatus
          missing={loadingEdit ? [] : missingRequired}
          onJumpToMissing={() => {
            if (!name.trim()) {
              nameInputRef.current?.focus()
              return
            }
            document.getElementById('party-form-scope')?.focus()
          }}
          problem={formProblem}
          readyLabel={mode === 'create' ? '등록 준비 완료' : '수정 준비 완료'}
          shortcuts={[{ keys: '⌘↵', label: '저장' }]}
        />
        <FooterActions>
          <PersonRegisterModalCancelBtn
            type="button"
            onClick={() => {
              void requestClose()
            }}
            disabled={saving || continuing}
          >
            {registeredInSession.length > 0 && !isDirty ? '닫기' : '취소'}
          </PersonRegisterModalCancelBtn>
          {mode === 'create' ? (
            <ContinueRegisterBtn
              type="button"
              disabled={!canSubmit}
              title="이 정당을 등록하고 창을 비워 다음 정당을 이어서 입력합니다"
              onClick={() => {
                void submitAndContinue()
              }}
            >
              {continuing ? '등록 중...' : '등록 후 계속'}
            </ContinueRegisterBtn>
          ) : null}
          <FormS.ModalPrimarySubmitBtn
            type="button"
            disabled={!canSubmit}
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
          </FormS.ModalPrimarySubmitBtn>
        </FooterActions>
      </PersonRegisterModalStickyFooter>
    </RegisterModal>
  )
}

export function normalizeBrandColorInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  if (!/^#[0-9A-Fa-f]{6}$/.test(withHash)) return null
  return withHash.toLowerCase()
}

/** '등록 후 계속' — 취소와 같은 테두리 버튼, 글자만 주색 */
const ContinueRegisterBtn = styled(PersonRegisterModalCancelBtn)`
  color: ${({ theme }) => theme.colors.primary};
  font-weight: 600;
`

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

const PartyPreviewCard = styled.div<{ $accent?: string }>`
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 420px;
  padding: 12px 14px;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  border-left: 4px solid
    ${({ $accent, theme }) => $accent ?? kitC(theme).borderHover};
  border-radius: 10px;
  background: ${({ theme }) => kitC(theme).content};
`

const PartyPreviewLogo = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid ${({ theme }) => kitC(theme).border};
  background: ${({ theme }) => kitC(theme).section};
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => kitC(theme).textSecondary};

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
