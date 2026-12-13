/**
 * 병기·장비 등록·수정 모달 — RegisterModal 셸 + 평평한 칸 행(헤어라인 구분, 카드 안 카드 없음).
 *
 * 종류(보병화기·화포 / 기갑·차량 / 항공기 / 함선)를 먼저 고르면 분류·제원 칸이 그 종류에 맞게 바뀐다.
 * 수정 때는 종류를 바꿀 수 없다 — 서버에서 서로 다른 표라서다.
 */
import React, { useEffect, useId, useMemo, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import styled from 'styled-components'

import { companyApi } from '@/shared/api/company'
import { militaryUnitApi } from '@/shared/api/military-unit'
import { getAllCountries } from '@/shared/api/countries'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import {
  OPERATIONAL_STATUS_LABELS,
  type OperationalStatus,
  WEAPON_CATEGORY_LABELS,
  WEAPON_KIND_LABELS,
  WEAPON_KINDS,
  WEAPON_SPEC_FIELDS,
  type WeaponDetail,
  type WeaponKind,
  type WeaponSpecs,
  type WeaponWriteInput,
  formatWeaponYear,
  weaponApi,
  weaponQueryKeys,
} from '@/shared/api/weapon'
import { CountryPicker, CountryPickerField, type CountryPickerPick } from '@/shared/ui/country-picker'
import { KitChipGroup, KitChoiceChip } from '@/shared/ui/register-form-kit/register-form-kit'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import { SearchableSelect } from '@/shared/ui/searchable-select'
import { ThumbnailUploader } from '@/shared/ui/thumbnail-uploader/thumbnail-uploader'
import { notify } from '@/shared/ui/toast'

interface WeaponFormModalProps {
  isOpen: boolean
  onClose: () => void
  /** 수정할 병기 — 없으면 등록 */
  editing?: WeaponDetail | null
  /** 등록 때 처음 고를 종류 (목록에서 보던 탭) */
  defaultKind?: WeaponKind
  onSaved?: (saved: WeaponDetail) => void
}

const STATUS_ORDER: OperationalStatus[] = ['ACTIVE', 'RETIRED', 'INACTIVE', 'PROTOTYPE', 'IN_DEVELOPMENT', 'UNKNOWN']

/** '1941', '-218', 'BC 218', '기원전 218' → 부호 연도 */
export function parseYearInput(raw: string): number | null | 'invalid' {
  const text = raw.trim()
  if (!text) return null
  const bcMatch = /^(?:BC|B\.C\.|기원전)\s*(\d{1,4})$/i.exec(text)
  if (bcMatch) return -Number(bcMatch[1])
  if (/^-?\d{1,4}$/.test(text)) return Number(text)
  return 'invalid'
}

interface FormState {
  kind: WeaponKind
  name: string
  category: string | null
  country: CountryPickerPick | null
  manufacturerCompanyId: string
  manufacturer: string
  introducedYear: string
  retiredYear: string
  status: OperationalStatus | null
  armament: string
  features: string
  description: string
  imageUrl: string
  specs: Record<string, string>
  /* 함선 전용 */
  militaryUnitId: string
  builtAtFacilityId: string
  keelLaidDate: string
  launchedDate: string
}

function initialState(editing: WeaponDetail | null | undefined, defaultKind: WeaponKind): FormState {
  if (!editing) {
    return {
      kind: defaultKind,
      name: '',
      category: null,
      country: null,
      manufacturerCompanyId: '',
      manufacturer: '',
      introducedYear: '',
      retiredYear: '',
      status: null,
      armament: '',
      features: '',
      description: '',
      imageUrl: '',
      specs: {},
      militaryUnitId: '',
      builtAtFacilityId: '',
      keelLaidDate: '',
      launchedDate: '',
    }
  }
  const countryId = editing.historicalCountryId ?? editing.countryId
  const specs: Record<string, string> = {}
  for (const [key, value] of Object.entries(editing.specs)) {
    if (value != null) specs[key] = String(value)
  }
  return {
    kind: editing.kind,
    name: editing.name,
    category: editing.category,
    country:
      countryId && editing.countryName
        ? { id: countryId, name: editing.countryName, isHistorical: Boolean(editing.historicalCountryId) }
        : null,
    manufacturerCompanyId: editing.manufacturerCompanyId ?? '',
    manufacturer: editing.manufacturer ?? '',
    introducedYear: formatWeaponYear(editing.introducedYear),
    retiredYear: formatWeaponYear(editing.retiredYear),
    status: editing.status,
    armament: editing.armament ?? '',
    features: editing.features ?? '',
    description: editing.description ?? '',
    imageUrl: editing.imageUrl ?? '',
    specs,
    militaryUnitId: editing.vessel?.militaryUnit?.id ?? '',
    builtAtFacilityId: editing.vessel?.builtAtFacility?.id ?? '',
    keelLaidDate: editing.vessel?.keelLaidDate ?? '',
    launchedDate: editing.vessel?.launchedDate ?? '',
  }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

const blankToNull = (text: string) => (text.trim() ? text.trim() : null)

export function WeaponFormModal({
  isOpen,
  onClose,
  editing = null,
  defaultKind = 'GROUND_VEHICLE',
  onSaved,
}: WeaponFormModalProps) {
  const queryClient = useQueryClient()
  const idPrefix = useId()
  const [form, setForm] = useState<FormState>(() => initialState(editing, defaultKind))
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /* 열 때마다 새로 채운다 — 닫았다 다시 열면 지난번 입력이 남지 않게 */
  useEffect(() => {
    if (isOpen) {
      setForm(initialState(editing, defaultKind))
      setError(null)
    }
  }, [isOpen, editing, defaultKind])

  const countriesQuery = useQuery({
    queryKey: ['countries-all', 'weapon-form'],
    queryFn: () => getAllCountries(),
    enabled: countryPickerOpen,
    staleTime: 5 * 60_000,
  })
  const historicalCountriesQuery = useQuery({
    queryKey: ['historical-countries-all', 'weapon-form'],
    queryFn: () => getAllHistoricalCountries(),
    enabled: countryPickerOpen,
    staleTime: 5 * 60_000,
  })
  const companiesQuery = useQuery({
    queryKey: ['companies', 'all'],
    queryFn: () => companyApi.getAll(),
    enabled: isOpen,
    staleTime: 5 * 60_000,
  })

  const companyOptions = useMemo(
    () =>
      (companiesQuery.data ?? []).map((company) => ({
        value: company.id,
        label: company.name,
        meta: company.shortName ?? undefined,
      })),
    [companiesQuery.data],
  )

  const isVessel = form.kind === 'NAVAL_VESSEL'
  /* 배속 부대 — 운용국을 골랐으면 그 나라 부대만(목록이 짧아진다) */
  const vesselCountry = form.country
  const militaryUnitsQuery = useQuery({
    queryKey: ['military-units', 'summary', 'weapon-form', vesselCountry?.id ?? 'all'],
    queryFn: () =>
      militaryUnitApi.getAll({
        summary: true,
        ...(vesselCountry
          ? vesselCountry.isHistorical
            ? { historicalCountryId: vesselCountry.id }
            : { countryId: vesselCountry.id }
          : {}),
      }),
    enabled: isOpen && isVessel,
    staleTime: 5 * 60_000,
  })
  const militaryUnitOptions = useMemo(
    () =>
      (militaryUnitsQuery.data ?? []).map((unitItem) => ({
        value: unitItem.id,
        label: unitItem.name,
        meta: unitItem.nameEn ?? undefined,
      })),
    [militaryUnitsQuery.data],
  )
  /* 건조 시설 — 고른 제조 기업의 시설(조선소)에서 */
  const manufacturerDetailQuery = useQuery({
    queryKey: ['companies', 'detail', form.manufacturerCompanyId],
    queryFn: () => companyApi.getById(form.manufacturerCompanyId),
    enabled: isOpen && isVessel && Boolean(form.manufacturerCompanyId),
    staleTime: 5 * 60_000,
  })
  const facilityOptions = useMemo(
    () =>
      (manufacturerDetailQuery.data?.facilities ?? []).map((facility) => ({
        value: facility.id,
        label: facility.name ?? '이름 없는 시설',
        meta: facility.address ?? undefined,
      })),
    [manufacturerDetailQuery.data],
  )

  const isAsset = form.kind !== 'WEAPON'
  const specFields = WEAPON_SPEC_FIELDS[form.kind]
  const categoryOptions = Object.entries(WEAPON_CATEGORY_LABELS[form.kind])

  const update = <Key extends keyof FormState>(key: Key, value: FormState[Key]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const buildPayload = (): WeaponWriteInput | string => {
    if (!form.name.trim()) return '이름을 입력해 주세요'
    const introduced = parseYearInput(form.introducedYear)
    const retired = parseYearInput(form.retiredYear)
    if (introduced === 'invalid') return '도입 연도는 1941, BC 218 같은 꼴로 적어 주세요'
    if (retired === 'invalid') return '퇴역 연도는 1945, BC 218 같은 꼴로 적어 주세요'
    if (introduced != null && retired != null && retired < introduced) {
      return '퇴역 연도가 도입 연도보다 앞섭니다'
    }

    const specs: WeaponSpecs = {}
    for (const field of specFields) {
      const raw = (form.specs[field.key] ?? '').trim()
      if (!raw) {
        specs[field.key] = null
        continue
      }
      if (field.type === 'enum') {
        specs[field.key] = raw
        continue
      }
      const num = Number(raw.replace(/,/g, ''))
      if (!Number.isFinite(num) || num < 0) return `${field.label}에는 0 이상의 숫자를 넣어 주세요`
      specs[field.key] = num
    }

    const payload: WeaponWriteInput = {
      name: form.name.trim(),
      category: form.category,
      countryId: form.country && !form.country.isHistorical ? form.country.id : null,
      historicalCountryId: form.country?.isHistorical ? form.country.id : null,
      manufacturerCompanyId: form.manufacturerCompanyId || null,
      introducedYear: introduced,
      retiredYear: retired,
      description: blankToNull(form.description),
      imageUrl: blankToNull(form.imageUrl),
      specs,
    }
    if (isAsset) {
      payload.status = form.status
      payload.manufacturer = blankToNull(form.manufacturer)
      payload.armament = blankToNull(form.armament)
      payload.features = blankToNull(form.features)
    }
    if (isVessel) {
      const keel = form.keelLaidDate.trim()
      const launched = form.launchedDate.trim()
      if (keel && !ISO_DAY.test(keel)) return '기공일은 1936-07-01 같은 꼴로 적어 주세요'
      if (launched && !ISO_DAY.test(launched)) return '진수일은 1939-02-14 같은 꼴로 적어 주세요'
      if (keel && launched && launched < keel) return '진수일이 기공일보다 앞섭니다'
      payload.militaryUnitId = form.militaryUnitId || null
      payload.builtAtFacilityId = form.builtAtFacilityId || null
      payload.keelLaidDate = keel || null
      payload.launchedDate = launched || null
    }
    return payload
  }

  const saveMutation = useMutation({
    mutationFn: async (payload: WeaponWriteInput) =>
      editing
        ? weaponApi.update(editing.kind, editing.id, payload)
        : weaponApi.create(form.kind, { ...payload, name: payload.name ?? form.name.trim() }),
    onSuccess: async (saved) => {
      /* 사건 진영 '투입 병기' 선택지도 같은 마스터(weaponQueryKeys.list)라 한 번에 갱신된다 */
      await queryClient.invalidateQueries({ queryKey: weaponQueryKeys.all })
      notify.success(editing ? '병기·장비를 수정했습니다' : `${saved.name}을(를) 등록했습니다`)
      onSaved?.(saved)
      onClose()
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : '저장하지 못했습니다')
    },
  })

  const handleSubmit = (evt: React.FormEvent) => {
    evt.preventDefault()
    const payload = buildPayload()
    if (typeof payload === 'string') {
      setError(payload)
      return
    }
    setError(null)
    saveMutation.mutate(payload)
  }

  const formId = `${idPrefix}-weapon-form`
  const isSaving = saveMutation.isPending

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? `${editing.name} 수정` : '병기·장비 등록'}
      maxWidth="min(760px, 96vw)"
      minHeight="560px"
    >
      <PersonRegisterModalFormScroll>
        <FormBody id={formId} onSubmit={handleSubmit} noValidate>
          <GroupTitle>기본</GroupTitle>

          <Row>
            <RowLabel as="span">종류</RowLabel>
            <RowField>
              <KitChipGroup role="radiogroup" aria-label="병기 종류">
                {WEAPON_KINDS.map((kind) => (
                  <KitChoiceChip
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={form.kind === kind}
                    $selected={form.kind === kind}
                    disabled={Boolean(editing) && form.kind !== kind}
                    onClick={() =>
                      setForm((prev) =>
                        prev.kind === kind ? prev : { ...prev, kind, category: null, specs: {} },
                      )
                    }
                  >
                    {WEAPON_KIND_LABELS[kind]}
                  </KitChoiceChip>
                ))}
              </KitChipGroup>
              {editing ? <Hint>종류는 등록 뒤 바꿀 수 없습니다.</Hint> : null}
            </RowField>
          </Row>

          <Row>
            <RowLabel htmlFor={`${idPrefix}-name`}>
              이름<Required>*</Required>
            </RowLabel>
            <RowField>
              <TextInput
                id={`${idPrefix}-name`}
                value={form.name}
                onChange={(evt) => update('name', evt.target.value)}
                placeholder={form.kind === 'GROUND_VEHICLE' ? '예: T-34 중형전차' : '예: Bf 109'}
                maxLength={100}
                autoFocus
              />
            </RowField>
          </Row>

          <Row>
            <RowLabel as="span">분류</RowLabel>
            <RowField>
              <KitChipGroup role="radiogroup" aria-label="분류">
                {categoryOptions.map(([value, label]) => (
                  <KitChoiceChip
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={form.category === value}
                    $selected={form.category === value}
                    onClick={() => update('category', form.category === value ? null : value)}
                  >
                    {label}
                  </KitChoiceChip>
                ))}
              </KitChipGroup>
            </RowField>
          </Row>

          <Row>
            <RowLabel htmlFor={`${idPrefix}-country`}>운용국</RowLabel>
            <RowField>
              <CountryPickerField
                id={`${idPrefix}-country`}
                value={form.country}
                placeholder="개발·운용한 나라 (역사 국가 포함)"
                onOpen={() => setCountryPickerOpen(true)}
                onClear={() => update('country', null)}
              />
            </RowField>
          </Row>

          <Row>
            <RowLabel htmlFor={`${idPrefix}-company`}>제조</RowLabel>
            <RowField>
              <SearchableSelect
                id={`${idPrefix}-company`}
                size="sm"
                clearable
                ariaLabel="제조 기업"
                value={form.manufacturerCompanyId}
                onChange={(next) =>
                  /* 기업이 바뀌면 그 기업 시설이 아니게 된 건조 시설은 비운다 */
                  setForm((prev) => ({
                    ...prev,
                    manufacturerCompanyId: next,
                    builtAtFacilityId: next === prev.manufacturerCompanyId ? prev.builtAtFacilityId : '',
                  }))
                }
                options={companyOptions}
                placeholder={
                  companiesQuery.isLoading ? '기업 목록 불러오는 중…' : `등록된 기업에서 고르기 (${companyOptions.length})`
                }
                searchPlaceholder="기업 이름 검색…"
                emptyMessage="등록된 기업이 없습니다"
              />
              {isAsset ? (
                <TextInput
                  value={form.manufacturer}
                  onChange={(evt) => update('manufacturer', evt.target.value)}
                  placeholder="기업으로 등록되지 않은 제조사·설계국 이름 (예: 일류신 설계국)"
                  maxLength={100}
                />
              ) : null}
            </RowField>
          </Row>

          <Row>
            <RowLabel htmlFor={`${idPrefix}-introduced`}>운용 기간</RowLabel>
            <RowField>
              <InlinePair>
                <TextInput
                  id={`${idPrefix}-introduced`}
                  value={form.introducedYear}
                  onChange={(evt) => update('introducedYear', evt.target.value)}
                  placeholder="도입 연도"
                  inputMode="numeric"
                />
                <PairSep>–</PairSep>
                <TextInput
                  aria-label="퇴역 연도"
                  value={form.retiredYear}
                  onChange={(evt) => update('retiredYear', evt.target.value)}
                  placeholder="퇴역 연도"
                  inputMode="numeric"
                />
              </InlinePair>
              <Hint>기원전은 BC 218처럼 적습니다. 퇴역은 위 운용국 기준입니다.</Hint>
            </RowField>
          </Row>

          {isAsset ? (
            <Row>
              <RowLabel as="span">상태</RowLabel>
              <RowField>
                <KitChipGroup role="radiogroup" aria-label="운용 상태">
                  {STATUS_ORDER.map((status) => (
                    <KitChoiceChip
                      key={status}
                      type="button"
                      role="radio"
                      aria-checked={form.status === status}
                      $selected={form.status === status}
                      onClick={() => update('status', form.status === status ? null : status)}
                    >
                      {OPERATIONAL_STATUS_LABELS[status]}
                    </KitChoiceChip>
                  ))}
                </KitChipGroup>
              </RowField>
            </Row>
          ) : null}

          {isVessel ? (
            <>
              <GroupTitle>함선</GroupTitle>
              <Row>
                <RowLabel htmlFor={`${idPrefix}-unit`}>배속 부대</RowLabel>
                <RowField>
                  <SearchableSelect
                    id={`${idPrefix}-unit`}
                    size="sm"
                    clearable
                    ariaLabel="배속 부대"
                    value={form.militaryUnitId}
                    onChange={(next) => update('militaryUnitId', next)}
                    options={militaryUnitOptions}
                    placeholder={
                      militaryUnitsQuery.isLoading
                        ? '부대 목록 불러오는 중…'
                        : `부대에서 고르기 (${militaryUnitOptions.length})`
                    }
                    searchPlaceholder="부대 이름 검색…"
                    emptyMessage={vesselCountry ? '이 운용국에 등록된 부대가 없습니다' : '등록된 부대가 없습니다'}
                  />
                  <Hint>부대 상세의 '배속 함선'에 이 배가 나옵니다.</Hint>
                </RowField>
              </Row>
              <Row>
                <RowLabel htmlFor={`${idPrefix}-facility`}>건조 시설</RowLabel>
                <RowField>
                  <SearchableSelect
                    id={`${idPrefix}-facility`}
                    size="sm"
                    clearable
                    ariaLabel="건조 시설"
                    value={form.builtAtFacilityId}
                    onChange={(next) => update('builtAtFacilityId', next)}
                    options={facilityOptions}
                    disabled={!form.manufacturerCompanyId}
                    placeholder={
                      !form.manufacturerCompanyId
                        ? '먼저 제조 기업을 고르세요'
                        : manufacturerDetailQuery.isLoading
                          ? '시설 불러오는 중…'
                          : `이 기업의 시설에서 고르기 (${facilityOptions.length})`
                    }
                    searchPlaceholder="시설 이름 검색…"
                    emptyMessage="이 기업에 등록된 시설이 없습니다"
                  />
                </RowField>
              </Row>
              <Row>
                <RowLabel htmlFor={`${idPrefix}-keel`}>기공 · 진수</RowLabel>
                <RowField>
                  <InlinePair>
                    <TextInput
                      id={`${idPrefix}-keel`}
                      value={form.keelLaidDate}
                      onChange={(evt) => update('keelLaidDate', evt.target.value)}
                      placeholder="기공일 1936-07-01"
                      inputMode="numeric"
                    />
                    <PairSep>–</PairSep>
                    <TextInput
                      aria-label="진수일"
                      value={form.launchedDate}
                      onChange={(evt) => update('launchedDate', evt.target.value)}
                      placeholder="진수일 1939-02-14"
                      inputMode="numeric"
                    />
                  </InlinePair>
                </RowField>
              </Row>
            </>
          ) : null}

          <GroupTitle>제원</GroupTitle>
          <SpecGrid>
            {specFields.map((field) => {
              const inputId = `${idPrefix}-spec-${field.key}`
              const value = form.specs[field.key] ?? ''
              const setValue = (next: string) =>
                setForm((prev) => ({ ...prev, specs: { ...prev.specs, [field.key]: next } }))
              return (
                <SpecCell key={field.key}>
                  <SpecLabel htmlFor={inputId}>{field.label}</SpecLabel>
                  {field.type === 'enum' ? (
                    <NativeSelect id={inputId} value={value} onChange={(evt) => setValue(evt.target.value)}>
                      <option value="">—</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </NativeSelect>
                  ) : (
                    <UnitInputWrap>
                      <UnitInput
                        id={inputId}
                        value={value}
                        onChange={(evt) => setValue(evt.target.value)}
                        inputMode={field.type === 'int' ? 'numeric' : 'decimal'}
                      />
                      {field.unit ? <UnitSuffix>{field.unit}</UnitSuffix> : null}
                    </UnitInputWrap>
                  )}
                </SpecCell>
              )
            })}
          </SpecGrid>

          <GroupTitle>설명</GroupTitle>

          {isAsset ? (
            <>
              <Row>
                <RowLabel htmlFor={`${idPrefix}-armament`}>무장</RowLabel>
                <RowField>
                  <TextInput
                    id={`${idPrefix}-armament`}
                    value={form.armament}
                    onChange={(evt) => update('armament', evt.target.value)}
                    placeholder="예: 76.2 mm F-34 전차포, 7.62 mm DT 기관총"
                    maxLength={255}
                  />
                </RowField>
              </Row>
              <Row>
                <RowLabel htmlFor={`${idPrefix}-features`}>특징</RowLabel>
                <RowField>
                  <TextInput
                    id={`${idPrefix}-features`}
                    value={form.features}
                    onChange={(evt) => update('features', evt.target.value)}
                    placeholder="한 줄 — 예: 급강하 폭격기"
                    maxLength={255}
                  />
                </RowField>
              </Row>
            </>
          ) : null}

          <Row>
            <RowLabel htmlFor={`${idPrefix}-description`}>개요</RowLabel>
            <RowField>
              <TextArea
                id={`${idPrefix}-description`}
                value={form.description}
                onChange={(evt) => update('description', evt.target.value)}
                placeholder="개발 배경, 실전 투입, 평가"
                rows={4}
              />
            </RowField>
          </Row>

          <Row>
            <RowLabel as="span">사진</RowLabel>
            <RowField>
              <ThumbnailUploader
                value={form.imageUrl}
                onChange={(url) => update('imageUrl', url)}
                category="attachments"
                emptyLabel="사진 추가"
                alt={form.name || '병기 사진'}
              />
            </RowField>
          </Row>

          {error ? <ErrorLine role="alert">{error}</ErrorLine> : null}
        </FormBody>
      </PersonRegisterModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <FooterActions>
          <CancelBtn type="button" onClick={onClose} disabled={isSaving}>
            취소
          </CancelBtn>
          <SaveBtn type="submit" form={formId} disabled={isSaving} aria-busy={isSaving}>
            {isSaving ? '저장 중…' : editing ? '저장' : '등록'}
          </SaveBtn>
        </FooterActions>
      </PersonRegisterModalStickyFooter>

      <CountryPicker
        isOpen={countryPickerOpen}
        onClose={() => setCountryPickerOpen(false)}
        mode="single"
        title="운용국 선택"
        modernCountries={countriesQuery.data ?? []}
        historicalCountries={historicalCountriesQuery.data ?? []}
        isLoading={countriesQuery.isLoading || historicalCountriesQuery.isLoading}
        selectedIds={form.country ? [form.country.id] : []}
        onSelect={(picked) => {
          update('country', picked)
          setCountryPickerOpen(false)
        }}
      />
    </RegisterModal>
  )
}

/* ─── 스타일 — 평평한 행, 헤어라인 구분 ─────────────────────────────── */

const FormBody = styled.form`
  display: flex;
  flex-direction: column;
  padding: 4px 4px 12px;
`

const GroupTitle = styled.h3`
  margin: 22px 0 2px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &:first-child {
    margin-top: 0;
  }
`

const Row = styled.div`
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  padding: 12px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
    gap: 6px;
  }
`

const RowLabel = styled.label`
  padding-top: 7px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Required = styled.span`
  margin-left: 3px;
  color: ${({ theme }) => theme.colors.error};
`

const RowField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

const Hint = styled.p`
  margin: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const inputCss = `
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: 6px;
  font: inherit;
  font-size: 13.5px;
  outline: none;
  transition: border-color 0.15s ease;
`

const TextInput = styled.input`
  ${inputCss}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const TextArea = styled.textarea`
  ${inputCss}
  min-height: 92px;
  resize: vertical;
  line-height: 1.55;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const InlinePair = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  max-width: 320px;
`

const PairSep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SpecGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px 16px;
  padding: 12px 0 14px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const SpecCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
`

const SpecLabel = styled.label`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const UnitInputWrap = styled.div`
  display: flex;
  align-items: center;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.primary};
  transition: border-color 0.15s ease;

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const UnitInput = styled.input`
  ${inputCss}
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-variant-numeric: tabular-nums;
`

const UnitSuffix = styled.span`
  padding-right: 10px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const NativeSelect = styled.select`
  ${inputCss}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
`

const ErrorLine = styled.p`
  margin: 14px 0 0;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.error};
`

const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: auto;
`

const CancelBtn = styled.button`
  height: 30px;
  padding: 0 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`

const SaveBtn = styled.button`
  height: 30px;
  padding: 0 16px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border-radius: 6px;
  cursor: pointer;

  &:hover:not(:disabled) {
    opacity: 0.9;
  }
  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`
