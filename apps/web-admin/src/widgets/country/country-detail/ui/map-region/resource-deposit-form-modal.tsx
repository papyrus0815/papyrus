/**
 * 자원 매장지(탄전·유전·가스전·광산) 등록·수정 모달.
 *
 * - 주요 자원은 자원 사전(석탄·석유·금…)에서 고르고, 없으면 이름으로 바로 추가한다.
 * - 상위 매장지로 탄전 > 탄광 같은 계층을 잇는다 (같은 국가 안에서만).
 * - 당대 국가는 이 현대 국가에 연결된 역사 국가(예: 일본 → 일본 제국) 중에서 고른다.
 * - 「AI 초안」: 이름·사료로 빈 칸을 채운다. 사전에 없는 자원은 저장할 때 사전에 추가한다
 *   (AI 채움을 되돌려도 사전에 찌꺼기가 남지 않게).
 */
import { type KeyboardEvent, useEffect, useMemo, useState } from 'react'

import { FiStar, FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { useCountry } from '@/entities/country/api'
import {
  type ResourceDeposit,
  type ResourceDepositStatus,
  type ResourceDepositType,
  useCreateResourceDeposit,
  useEnsureResource,
  useResourceDeposits,
  useResources,
  useUpdateResourceDeposit,
} from '@/entities/country/api.resource-deposit'
import { useHistoricalCountriesByModernCountry } from '@/features/country/api/use-historical-countries-by-modern-country.hook'
import { assistResourceDepositForm } from '@/shared/api/resource-deposit'
import {
  AiAssistHeaderButton,
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  AiUndoInlineStrip,
} from '@/shared/ui/ai-form-assist-bar'
import {
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '@/shared/ui/modal'
import { notify } from '@/shared/ui/toast'

import { CoordInputSection } from './coord-input-section'
import {
  CheckboxRow,
  ErrorText,
  Field,
  FieldFull,
  FooterBtn,
  FormGrid,
  HintText,
  Input,
  Label,
  Required,
  Select,
  Textarea,
} from './form-fields'
import {
  DEPOSIT_RESOURCE_HINTS,
  DEPOSIT_STATUS_OPTIONS,
  DEPOSIT_TYPE_LABEL,
  DEPOSIT_TYPE_OPTIONS,
} from './resource-deposit-meta'
import { useRegionPalette } from './use-region-palette'

interface ResourceDepositFormModalProps {
  isOpen: boolean
  countryId: string
  /** 수정 시 채워진 데이터, 등록 시 null */
  editing: ResourceDeposit | null
  /** 등록 모드일 때 미리 선택된 유형 */
  defaultType?: ResourceDepositType
  /** 등록 모드일 때 미리 고른 상위 매장지 (예: 탄전 상세에서 "하위 탄광 추가") */
  defaultParentId?: string | null
  /** 수정 모드로 열자마자 AI로 빈 칸 채우기를 돌린다 (상세의 「AI로 빈 칸 채우기」) */
  autoRunAi?: boolean
  onClose: () => void
}

interface SelectedResource {
  /** null이면 자원 사전에 아직 없는 이름 — 저장할 때 사전에 추가한다 */
  resourceId: string | null
  name: string
  isPrimary: boolean
}

interface FormState {
  type: ResourceDepositType
  name: string
  localName: string
  region: string
  historicalCountryId: string
  parentId: string
  latitude: string
  longitude: string
  isOffshore: boolean
  areaSqKm: string
  status: '' | ResourceDepositStatus
  discoveredYear: string
  productionStartYear: string
  productionEndYear: string
  reserves: string
  production: string
  operatorName: string
  description: string
  resources: SelectedResource[]
}

const empty = (
  defaultType: ResourceDepositType,
  defaultParentId: string | null,
): FormState => ({
  type: defaultType,
  name: '',
  localName: '',
  region: '',
  historicalCountryId: '',
  parentId: defaultParentId ?? '',
  latitude: '',
  longitude: '',
  isOffshore: false,
  areaSqKm: '',
  status: '',
  discoveredYear: '',
  productionStartYear: '',
  productionEndYear: '',
  reserves: '',
  production: '',
  operatorName: '',
  description: '',
  resources: [],
})

const fromExisting = (deposit: ResourceDeposit): FormState => ({
  type: deposit.type,
  name: deposit.name,
  localName: deposit.localName ?? '',
  region: deposit.region ?? '',
  historicalCountryId: deposit.historicalCountryId ?? '',
  parentId: deposit.parentId ?? '',
  latitude: deposit.latitude == null ? '' : String(deposit.latitude),
  longitude: deposit.longitude == null ? '' : String(deposit.longitude),
  isOffshore: deposit.isOffshore,
  areaSqKm: deposit.areaSqKm == null ? '' : String(deposit.areaSqKm),
  status: deposit.status ?? '',
  discoveredYear:
    deposit.discoveredYear == null ? '' : String(deposit.discoveredYear),
  productionStartYear:
    deposit.productionStartYear == null
      ? ''
      : String(deposit.productionStartYear),
  productionEndYear:
    deposit.productionEndYear == null ? '' : String(deposit.productionEndYear),
  reserves: deposit.reserves ?? '',
  production: deposit.production ?? '',
  operatorName: deposit.operatorName ?? '',
  description: deposit.description ?? '',
  resources: deposit.resources.map((item) => ({ ...item })),
})

function parseNumber(value: string): number | null {
  const trimmed = value.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

function isValidYear(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true
  const year = Number(trimmed)
  return Number.isInteger(year) && year >= -9999 && year <= 9999
}

function validate(form: FormState): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!form.name.trim()) errors.name = '명칭은 필수입니다'

  if (form.latitude.trim() !== '') {
    const lat = Number(form.latitude)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90)
      errors.latitude = '위도는 -90 ~ 90 사이여야 합니다'
  }
  if (form.longitude.trim() !== '') {
    const lng = Number(form.longitude)
    if (!Number.isFinite(lng) || lng < -180 || lng > 180)
      errors.longitude = '경도는 -180 ~ 180 사이여야 합니다'
  }
  if (form.areaSqKm.trim() !== '') {
    const area = Number(form.areaSqKm)
    if (!Number.isFinite(area) || area < 0)
      errors.areaSqKm = '면적은 0 이상의 숫자'
  }
  if (!isValidYear(form.discoveredYear))
    errors.discoveredYear = '연도는 정수로 입력하세요'
  if (!isValidYear(form.productionStartYear))
    errors.productionStartYear = '연도는 정수로 입력하세요'
  if (!isValidYear(form.productionEndYear))
    errors.productionEndYear = '연도는 정수로 입력하세요'
  if (
    !errors.productionStartYear &&
    !errors.productionEndYear &&
    form.productionStartYear.trim() !== '' &&
    form.productionEndYear.trim() !== '' &&
    Number(form.productionEndYear) < Number(form.productionStartYear)
  ) {
    errors.productionEndYear = '종료 연도가 시작 연도보다 빠릅니다'
  }
  return errors
}

/** 자기 자신과 자손은 상위 후보에서 뺀다 (순환 방지) */
function collectDescendantIds(
  deposits: ResourceDeposit[],
  rootId: string,
): Set<string> {
  const childrenByParent = new Map<string, string[]>()
  for (const deposit of deposits) {
    if (!deposit.parentId) continue
    const list = childrenByParent.get(deposit.parentId) ?? []
    list.push(deposit.id)
    childrenByParent.set(deposit.parentId, list)
  }
  const result = new Set<string>([rootId])
  const queue = [rootId]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const childId of childrenByParent.get(current) ?? []) {
      if (result.has(childId)) continue
      result.add(childId)
      queue.push(childId)
    }
  }
  return result
}

export function ResourceDepositFormModal({
  isOpen,
  countryId,
  editing,
  defaultType = 'COALFIELD',
  defaultParentId = null,
  autoRunAi = false,
  onClose,
}: ResourceDepositFormModalProps) {
  const palette = useRegionPalette()
  const { data: countryDetail } = useCountry(countryId)
  const { data: historicalCountries = [] } =
    useHistoricalCountriesByModernCountry(countryId)
  const { data: countryDeposits = [] } = useResourceDeposits(countryId)
  const { data: resourceDictionary = [] } = useResources(isOpen)

  const [form, setForm] = useState<FormState>(() =>
    editing ? fromExisting(editing) : empty(defaultType, defaultParentId),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [resourceDraft, setResourceDraft] = useState('')

  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<FormState | null>(null)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  /** 열 때 초기화와 같은 렌더에서 돌리면 이전 폼 값을 잡으므로, 다음 렌더로 미룬다 */
  const [pendingAutoRun, setPendingAutoRun] = useState(false)
  const titleId = 'resource-deposit-form-title'

  const createMutation = useCreateResourceDeposit()
  const updateMutation = useUpdateResourceDeposit()
  const ensureResource = useEnsureResource()
  const submitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    ensureResource.isPending

  useEffect(() => {
    if (!isOpen) return
    setForm(editing ? fromExisting(editing) : empty(defaultType, defaultParentId))
    setErrors({})
    setResourceDraft('')
    setAiPanelOpen(false)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    setAiErrorMessage(null)
    setAiDiagnostics([])
    setPendingAutoRun(autoRunAi && editing != null)
  }, [isOpen, editing, defaultType, defaultParentId, autoRunAi])

  const setField = <FieldKey extends keyof FormState>(
    key: FieldKey,
    value: FormState[FieldKey],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const parentOptions = useMemo(() => {
    const excluded = editing
      ? collectDescendantIds(countryDeposits, editing.id)
      : new Set<string>()
    return countryDeposits
      .filter((deposit) => !excluded.has(deposit.id))
      .sort((left, right) => left.name.localeCompare(right.name, 'ko'))
  }, [countryDeposits, editing])

  const selectedResourceIds = useMemo(
    () =>
      new Set(
        form.resources
          .map((item) => item.resourceId)
          .filter((id): id is string => id != null),
      ),
    [form.resources],
  )
  const selectedResourceNames = useMemo(
    () => new Set(form.resources.map((item) => item.name)),
    [form.resources],
  )

  const hints = DEPOSIT_RESOURCE_HINTS[form.type]
  const suggestionNames = hints.suggestions.filter(
    (name) => !selectedResourceNames.has(name),
  )

  const addResourceByName = (rawName: string) => {
    const name = rawName.trim().slice(0, 100)
    setResourceDraft('')
    if (!name || selectedResourceNames.has(name)) return
    const known = resourceDictionary.find((item) => item.name === name)
    setForm((prev) => {
      if (prev.resources.some((item) => item.name === name)) return prev
      return {
        ...prev,
        resources: [
          ...prev.resources,
          {
            resourceId: known?.id ?? null,
            name,
            isPrimary: prev.resources.length === 0,
          },
        ],
      }
    })
  }

  const removeResource = (name: string) => {
    setForm((prev) => {
      const remaining = prev.resources.filter((item) => item.name !== name)
      if (remaining.length > 0 && !remaining.some((item) => item.isPrimary)) {
        remaining[0] = { ...remaining[0]!, isPrimary: true }
      }
      return { ...prev, resources: remaining }
    })
  }

  const markPrimary = (name: string) => {
    setForm((prev) => ({
      ...prev,
      resources: prev.resources.map((item) => ({
        ...item,
        isPrimary: item.name === name,
      })),
    }))
  }

  /** 사전에 없는 자원 이름을 사전에 추가하고 ID를 채운다 (저장 직전) */
  const resolvePendingResources = async (
    resources: SelectedResource[],
    depositType: ResourceDepositType,
  ): Promise<SelectedResource[]> => {
    const resolved: SelectedResource[] = []
    for (const item of resources) {
      if (item.resourceId) {
        resolved.push(item)
        continue
      }
      const known = resourceDictionary.find(
        (resource) => resource.name === item.name,
      )
      const resource =
        known ??
        (await ensureResource.mutateAsync({
          name: item.name,
          categoryName: DEPOSIT_RESOURCE_HINTS[depositType].categoryName,
        }))
      resolved.push({ ...item, resourceId: resource.id })
    }
    return resolved
  }

  const handleResourceKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    addResourceByName(resourceDraft)
  }

  const handleUndoAiAssist = () => {
    if (!aiUndoSnapshot) return
    setForm(aiUndoSnapshot)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    notify.info('AI 초안 적용 전 상태로 되돌렸습니다.')
  }

  const runAiAssist = async (
    promptOrText: string,
    preferredModel?: string,
    options?: { keepExisting?: boolean },
  ) => {
    const trimmed = promptOrText.trim()
    if (!trimmed || aiLoading) return
    setAiLoading(true)
    setAiErrorMessage(null)
    try {
      const response = await assistResourceDepositForm({
        promptOrText: trimmed,
        countryId,
        currentName: form.name.trim() || undefined,
        currentType: form.type,
        editingId: editing?.id,
        preferredModel,
      })
      setAiDiagnostics(response.diagnostics ?? [])

      if (response.errorDetail) {
        const message = response.fallbackNotice || response.errorDetail
        setAiErrorMessage(message)
        setAiPanelOpen(true)
        notify.error(message)
        return
      }

      const overwrite = options?.keepExisting ? false : aiOverwrite
      const snapshot = form
      let filledCount = 0
      const next: FormState = { ...snapshot }
      const fillText = (
        key:
          | 'name'
          | 'localName'
          | 'region'
          | 'reserves'
          | 'production'
          | 'operatorName'
          | 'description',
        value: string | null,
      ) => {
        if (!value) return
        if (!overwrite && snapshot[key].trim()) return
        next[key] = value
        filledCount += 1
      }
      const fillNumber = (
        key:
          | 'areaSqKm'
          | 'discoveredYear'
          | 'productionStartYear'
          | 'productionEndYear',
        value: number | null,
      ) => {
        if (value == null) return
        if (!overwrite && snapshot[key].trim()) return
        next[key] = String(value)
        filledCount += 1
      }

      // 유형: 등록 모드이거나 덮어쓰기일 때만 (수정 중인 매장지 유형은 함부로 바꾸지 않는다)
      if ((overwrite || !editing) && response.type !== snapshot.type) {
        next.type = response.type
        filledCount += 1
      }
      fillText('name', response.name)
      fillText('localName', response.localName)
      fillText('region', response.region)
      fillText('reserves', response.reserves)
      fillText('production', response.production)
      fillText('operatorName', response.operatorName)
      fillText('description', response.description)
      fillNumber('areaSqKm', response.areaSqKm)
      fillNumber('discoveredYear', response.discoveredYear)
      fillNumber('productionStartYear', response.productionStartYear)
      fillNumber('productionEndYear', response.productionEndYear)

      let coordsFilled = false
      if (
        response.latitude != null &&
        response.longitude != null &&
        (overwrite || (!snapshot.latitude.trim() && !snapshot.longitude.trim()))
      ) {
        next.latitude = String(response.latitude)
        next.longitude = String(response.longitude)
        coordsFilled = true
        filledCount += 1
      }
      if (response.status && (overwrite || !snapshot.status)) {
        next.status = response.status
        filledCount += 1
      }
      if (response.isOffshore && !snapshot.isOffshore) {
        next.isOffshore = true
        filledCount += 1
      }
      if (
        response.historicalCountryId &&
        (overwrite || !snapshot.historicalCountryId)
      ) {
        next.historicalCountryId = response.historicalCountryId
        filledCount += 1
      }
      if (response.parentId && (overwrite || !snapshot.parentId)) {
        next.parentId = response.parentId
        filledCount += 1
      }
      if (
        response.resources.length > 0 &&
        (overwrite || snapshot.resources.length === 0)
      ) {
        next.resources = response.resources.map((item) => ({
          resourceId:
            item.resourceId ??
            resourceDictionary.find((resource) => resource.name === item.name)
              ?.id ??
            null,
          name: item.name,
          isPrimary: item.isPrimary,
        }))
        filledCount += 1
      }

      setAiUndoSnapshot(snapshot)
      setForm(next)
      setErrors({})

      const summary = `${filledCount}개 항목 채움 (${(response.latencyMs / 1000).toFixed(1)}초)`
      setAiLastSummary(summary)
      setAiPanelOpen(response.unmatchedNotes.length > 0)
      notify.success(`AI 매장지 초안 반영 완료 (${summary})`)
      if (coordsFilled) {
        notify.info('좌표는 AI 추정값입니다. 지도에서 위치를 확인하세요.')
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'AI 매장지 초안 생성에 실패했습니다.'
      setAiErrorMessage(message)
      setAiDiagnostics([message])
      setAiPanelOpen(true)
      notify.error(message)
    } finally {
      setAiLoading(false)
    }
  }

  // 상세의 「AI로 빈 칸 채우기」 — 수정 모달을 열자마자 이름 기준으로 빈 칸만 채운다
  useEffect(() => {
    if (!pendingAutoRun || !isOpen || !editing) return
    setPendingAutoRun(false)
    void runAiAssist(editing.name, undefined, { keepExisting: true })
    // 열릴 때 한 번만 — runAiAssist는 매 렌더 새로 만들어지므로 의존성에 넣지 않는다
  }, [pendingAutoRun, isOpen, editing])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors = validate(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    let resolvedResources: SelectedResource[]
    try {
      resolvedResources = await resolvePendingResources(
        form.resources,
        form.type,
      )
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : '자원을 사전에 추가하지 못했습니다',
      )
      return
    }

    const payload = {
      type: form.type,
      name: form.name.trim(),
      localName: form.localName.trim() || null,
      region: form.region.trim() || null,
      historicalCountryId: form.historicalCountryId || null,
      parentId: form.parentId || null,
      latitude: parseNumber(form.latitude),
      longitude: parseNumber(form.longitude),
      isOffshore: form.isOffshore,
      areaSqKm: parseNumber(form.areaSqKm),
      status: form.status || null,
      discoveredYear: parseNumber(form.discoveredYear),
      productionStartYear: parseNumber(form.productionStartYear),
      productionEndYear: parseNumber(form.productionEndYear),
      reserves: form.reserves.trim() || null,
      production: form.production.trim() || null,
      operatorName: form.operatorName.trim() || null,
      description: form.description.trim() || null,
      resources: resolvedResources.map((item) => ({
        resourceId: item.resourceId!,
        isPrimary: item.isPrimary,
      })),
    }

    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, data: payload })
        notify.success('자원 매장지를 수정했습니다')
      } else {
        await createMutation.mutateAsync({ countryId, ...payload })
        notify.success('자원 매장지를 등록했습니다')
      }
      onClose()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '저장에 실패했습니다')
    }
  }

  const typeLabel = DEPOSIT_TYPE_LABEL[form.type]

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabelledBy={titleId}
      maxWidth="620px"
      header={
        <ModalHeader>
          <ModalTitle id={titleId}>
            {editing ? '자원 매장지 수정' : '자원 매장지 등록'}
          </ModalTitle>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AiAssistHeaderButton
              active={aiPanelOpen}
              loading={aiLoading}
              onClick={() => setAiPanelOpen((prev) => !prev)}
            />
            <ModalCloseButton type="button" onClick={onClose} aria-label="닫기">
              <FiX />
            </ModalCloseButton>
          </div>
        </ModalHeader>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
        <ModalBody>
          <AiFormAssistPanel
            isOpen={aiPanelOpen}
            loading={aiLoading}
            title="AI 자원 매장지 초안 도우미"
            subtitle="탄전·유전·가스전·광산 이름이나 사료를 넣으면 위치·기간·자원·운영 주체·해설을 채웁니다. 당대 국가와 상위 매장지는 이미 등록된 것 중에서만 맞춥니다."
            placeholder="예: 조반 탄전, 미이케 탄광, 사도 금광, 가와르 유전..."
            examples={[
              { label: '조반 탄전', value: '조반 탄전' },
              { label: '미이케 탄광', value: '미이케 탄광' },
              { label: '사도 금광', value: '사도 금광' },
            ]}
            initialSeedText={form.name}
            overwriteExisting={aiOverwrite}
            onOverwriteChange={setAiOverwrite}
            onRun={(promptText, modelId) => {
              void runAiAssist(promptText, modelId)
            }}
            onClose={() => setAiPanelOpen(false)}
            lastSummaryNote={aiLastSummary}
            errorMessage={aiErrorMessage}
            diagnosticNotes={aiDiagnostics}
            onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
          />
          {!aiPanelOpen && aiLastSummary && aiUndoSnapshot && (
            <AiUndoInlineStrip
              summaryNote={aiLastSummary}
              onUndo={handleUndoAiAssist}
              onDismiss={() => setAiLastSummary(null)}
            />
          )}
          <FormGrid>
            <Field>
              <Label htmlFor="rd-type">
                유형<Required>*</Required>
              </Label>
              <Select
                id="rd-type"
                value={form.type}
                onChange={(event) =>
                  setField('type', event.target.value as ResourceDepositType)
                }
              >
                {DEPOSIT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              <Label htmlFor="rd-name">
                명칭<Required>*</Required>
              </Label>
              <Input
                id="rd-name"
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                placeholder={`예: 조반 ${typeLabel}`}
                autoFocus
              />
              {errors.name && <ErrorText>{errors.name}</ErrorText>}
            </Field>
            <FieldFull>
              <AiInlineQuickFillButton
                visible={
                  !aiPanelOpen &&
                  form.name.trim().length >= 2 &&
                  (!form.description.trim() ||
                    !form.productionStartYear.trim() ||
                    form.resources.length === 0)
                }
                loading={aiLoading}
                subjectLabel={form.name.trim()}
                onClick={() => {
                  void runAiAssist(form.name.trim(), undefined, {
                    keepExisting: true,
                  })
                }}
              />
            </FieldFull>

            <Field>
              <Label htmlFor="rd-localName">현지어 명칭</Label>
              <Input
                id="rd-localName"
                value={form.localName}
                onChange={(event) => setField('localName', event.target.value)}
                placeholder="예: 常磐炭田"
              />
            </Field>
            <Field>
              <Label htmlFor="rd-region">지역·해역</Label>
              <Input
                id="rd-region"
                value={form.region}
                onChange={(event) => setField('region', event.target.value)}
                placeholder="예: 후쿠시마현·이바라키현"
              />
            </Field>

            <FieldFull>
              <Label htmlFor="rd-resource-input">주요 자원</Label>
              <ResourceBox>
                {form.resources.map((item) => (
                  <ResourceChip
                    key={item.name}
                    $primary={item.isPrimary}
                    title={
                      item.resourceId
                        ? undefined
                        : '사전에 없는 자원 — 저장할 때 사전에 추가됩니다'
                    }
                  >
                    <ChipIconButton
                      type="button"
                      onClick={() => markPrimary(item.name)}
                      aria-label={
                        item.isPrimary
                          ? `${item.name} (주 자원)`
                          : `${item.name}을 주 자원으로 지정`
                      }
                      title={item.isPrimary ? '주 자원' : '주 자원으로 지정'}
                    >
                      <FiStar size={11} />
                    </ChipIconButton>
                    <span>
                      {item.name}
                      {item.resourceId ? '' : ' +'}
                    </span>
                    <ChipIconButton
                      type="button"
                      onClick={() => removeResource(item.name)}
                      aria-label={`${item.name} 빼기`}
                    >
                      <FiX size={12} />
                    </ChipIconButton>
                  </ResourceChip>
                ))}
                <ResourceInput
                  id="rd-resource-input"
                  list="rd-resource-dictionary"
                  value={resourceDraft}
                  onChange={(event) => setResourceDraft(event.target.value)}
                  onKeyDown={handleResourceKeyDown}
                  placeholder={
                    form.resources.length === 0
                      ? '자원 이름 입력 후 Enter (예: 석탄)'
                      : '추가'
                  }
                />
                <datalist id="rd-resource-dictionary">
                  {resourceDictionary
                    .filter((item) => !selectedResourceIds.has(item.id))
                    .map((item) => (
                      <option key={item.id} value={item.name}>
                        {item.categoryName}
                      </option>
                    ))}
                </datalist>
              </ResourceBox>
              {suggestionNames.length > 0 && (
                <SuggestionRow>
                  <span>추천</span>
                  {suggestionNames.map((name) => (
                    <SuggestionButton
                      key={name}
                      type="button"
                      onClick={() => addResourceByName(name)}
                    >
                      + {name}
                    </SuggestionButton>
                  ))}
                </SuggestionRow>
              )}
              <HintText>
                별표가 주 자원입니다. 이름 끝에 +가 붙은 자원은 사전에 없어서 저장할 때 새로 추가됩니다.
              </HintText>
            </FieldFull>

            <Field>
              <Label htmlFor="rd-historical">당대 국가</Label>
              <Select
                id="rd-historical"
                value={form.historicalCountryId}
                onChange={(event) =>
                  setField('historicalCountryId', event.target.value)
                }
              >
                <option value="">선택 안 함</option>
                {historicalCountries.map((historical) => (
                  <option key={historical.id} value={historical.id}>
                    {historical.name}
                  </option>
                ))}
              </Select>
              {historicalCountries.length === 0 && (
                <HintText>이 국가에 연결된 역사 국가가 없습니다</HintText>
              )}
            </Field>
            <Field>
              <Label htmlFor="rd-parent">상위 매장지</Label>
              <Select
                id="rd-parent"
                value={form.parentId}
                onChange={(event) => setField('parentId', event.target.value)}
              >
                <option value="">없음 (최상위)</option>
                {parentOptions.map((deposit) => (
                  <option key={deposit.id} value={deposit.id}>
                    {deposit.name} · {DEPOSIT_TYPE_LABEL[deposit.type]}
                  </option>
                ))}
              </Select>
              <HintText>예: ○○ 탄광 → 조반 탄전</HintText>
            </Field>

            <CoordInputSection
              palette={palette}
              lat={form.latitude}
              lng={form.longitude}
              onChangeLat={(value) => setField('latitude', value)}
              onChangeLng={(value) => setField('longitude', value)}
              onPickCoords={(pickedLat, pickedLng) => {
                setForm((prev) => ({
                  ...prev,
                  latitude: pickedLat,
                  longitude: pickedLng,
                }))
                setErrors((prev) => ({ ...prev, latitude: '', longitude: '' }))
              }}
              latError={errors.latitude}
              lngError={errors.longitude}
              searchQuery={form.name}
              countryIsoCode={
                (countryDetail as { isoCode?: string } | undefined)?.isoCode
              }
              fallbackLat={
                (countryDetail as { latitude?: number | null } | undefined)
                  ?.latitude ?? null
              }
              fallbackLng={
                (countryDetail as { longitude?: number | null } | undefined)
                  ?.longitude ?? null
              }
              latInputId="rd-lat"
              lngInputId="rd-lng"
            />

            <Field>
              <Label htmlFor="rd-area">면적 (km²)</Label>
              <Input
                id="rd-area"
                type="number"
                step="0.01"
                min="0"
                value={form.areaSqKm}
                onChange={(event) => setField('areaSqKm', event.target.value)}
                placeholder="예: 1300"
              />
              {errors.areaSqKm && <ErrorText>{errors.areaSqKm}</ErrorText>}
            </Field>
            <Field>
              <Label htmlFor="rd-status">운영 상태</Label>
              <Select
                id="rd-status"
                value={form.status}
                onChange={(event) =>
                  setField(
                    'status',
                    event.target.value as '' | ResourceDepositStatus,
                  )
                }
              >
                <option value="">미상</option>
                {DEPOSIT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>

            <CheckboxRow>
              <input
                type="checkbox"
                checked={form.isOffshore}
                onChange={(event) =>
                  setField('isOffshore', event.target.checked)
                }
              />
              <span>해상 매장지 (해저 유전·가스전 등)</span>
            </CheckboxRow>

            <Field>
              <Label htmlFor="rd-discovered">발견 연도</Label>
              <Input
                id="rd-discovered"
                inputMode="numeric"
                value={form.discoveredYear}
                onChange={(event) =>
                  setField('discoveredYear', event.target.value)
                }
                placeholder="예: 1855"
              />
              {errors.discoveredYear && (
                <ErrorText>{errors.discoveredYear}</ErrorText>
              )}
            </Field>
            <Field>
              <Label htmlFor="rd-operator">운영 주체</Label>
              <Input
                id="rd-operator"
                value={form.operatorName}
                onChange={(event) =>
                  setField('operatorName', event.target.value)
                }
                placeholder="예: 조반탄광 주식회사"
              />
            </Field>
            <Field>
              <Label htmlFor="rd-start">생산 시작 연도</Label>
              <Input
                id="rd-start"
                inputMode="numeric"
                value={form.productionStartYear}
                onChange={(event) =>
                  setField('productionStartYear', event.target.value)
                }
                placeholder="예: 1883"
              />
              {errors.productionStartYear && (
                <ErrorText>{errors.productionStartYear}</ErrorText>
              )}
            </Field>
            <Field>
              <Label htmlFor="rd-end">폐광·생산 종료 연도</Label>
              <Input
                id="rd-end"
                inputMode="numeric"
                value={form.productionEndYear}
                onChange={(event) =>
                  setField('productionEndYear', event.target.value)
                }
                placeholder="예: 1976"
              />
              {errors.productionEndYear && (
                <ErrorText>{errors.productionEndYear}</ErrorText>
              )}
            </Field>

            <Field>
              <Label htmlFor="rd-reserves">매장량</Label>
              <Input
                id="rd-reserves"
                value={form.reserves}
                onChange={(event) => setField('reserves', event.target.value)}
                placeholder="예: 추정 10억 t"
              />
            </Field>
            <Field>
              <Label htmlFor="rd-production">생산량</Label>
              <Input
                id="rd-production"
                value={form.production}
                onChange={(event) => setField('production', event.target.value)}
                placeholder="예: 최대 연 400만 t (1950년대)"
              />
            </Field>

            <FieldFull>
              <Label htmlFor="rd-description">해설</Label>
              <Textarea
                id="rd-description"
                value={form.description}
                onChange={(event) =>
                  setField('description', event.target.value)
                }
                placeholder="개발 배경, 역사적 의미, 관련 사건 등"
              />
            </FieldFull>
          </FormGrid>
        </ModalBody>
        <ModalFooter>
          <FooterBtn type="button" onClick={onClose} disabled={submitting}>
            취소
          </FooterBtn>
          <FooterBtn type="submit" $primary disabled={submitting}>
            {submitting ? '저장 중…' : editing ? '수정' : '등록'}
          </FooterBtn>
        </ModalFooter>
      </form>
    </Modal>
  )
}

const ResourceBox = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 5px 8px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#ffffff'};

  &:focus-within {
    border-color: #1f1f1f;
    box-shadow: 0 0 0 3px rgba(115, 115, 115, 0.15);
  }
`

const ResourceChip = styled.span<{ $primary: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 4px 0 6px;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'};

  ${({ $primary }) =>
    $primary &&
    css`
      background: rgba(115, 115, 115, 0.14);
      color: #1f1f1f;

      svg:first-child {
        fill: currentColor;
      }
    `}
`

const ChipIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  opacity: 0.75;
  cursor: pointer;

  &:hover {
    opacity: 1;
  }
`

const ResourceInput = styled.input`
  flex: 1;
  min-width: 140px;
  height: 28px;
  padding: 0 4px;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SuggestionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SuggestionButton = styled.button`
  height: 24px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: #1f1f1f;
    color: #1f1f1f;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`
