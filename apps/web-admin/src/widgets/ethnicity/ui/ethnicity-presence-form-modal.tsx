/**
 * 기원지·거주지·이동·정착 기록 추가·수정 — register-modal-shell 셸.
 * 지도를 눌러 위치를 고른다: 이동이면 경로 점을 차례로 더하고, 나머지는 중심점을 옮긴다.
 */
import { useEffect, useMemo, useState } from 'react'

import styled from 'styled-components'

import type { EthnicityPresence, EthnicityPresenceInput, EthnicityPresenceKind } from '@/shared/api/ethnicity'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
} from '@/shared/ui/register-modal-shell/register-modal-shell'

import { type EthnicityMapFeature, PRESENCE_KIND_LABEL, presenceToFeature } from '../model/ethnicity-map-model'
import { readableErrorMessage } from '../model/readable-error'
import { EthnicityMap } from './ethnicity-map'
import {
  ErrorBanner,
  FormLabel,
  FormRow,
  GhostButton,
  HelpText,
  RequiredMark,
  SelectInput,
  SolidButton,
  TextArea,
  TextInput,
} from './ethnicity.styles'

const FORM_ID = 'ethnicity-presence-form'
const KINDS: EthnicityPresenceKind[] = ['ORIGIN', 'HOMELAND', 'MIGRATION', 'SETTLEMENT']

interface YearDraft {
  value: string
  era: 'BC' | 'AD'
}

interface PresenceFormState {
  kind: EthnicityPresenceKind
  start: YearDraft
  end: YearDraft
  regionLabel: string
  latitude: string
  longitude: string
  radiusKm: string
  path: Array<[number, number]>
  note: string
}

const yearDraftOf = (year: number | null): YearDraft =>
  year == null ? { value: '', era: 'AD' } : { value: String(Math.abs(year)), era: year < 0 ? 'BC' : 'AD' }

const signedYearOfDraft = (draft: YearDraft): number | null => {
  const parsed = Number.parseInt(draft.value, 10)
  if (!Number.isFinite(parsed)) return null
  return draft.era === 'BC' ? -Math.abs(parsed) : Math.abs(parsed)
}

const numberOrNull = (text: string): number | null => {
  const parsed = Number.parseFloat(text)
  return Number.isFinite(parsed) ? parsed : null
}

function initialState(editing: EthnicityPresence | null): PresenceFormState {
  return {
    kind: editing?.kind ?? 'HOMELAND',
    start: yearDraftOf(editing?.startYear ?? null),
    end: yearDraftOf(editing?.endYear ?? null),
    regionLabel: editing?.regionLabel ?? '',
    latitude: editing?.latitude != null ? String(editing.latitude) : '',
    longitude: editing?.longitude != null ? String(editing.longitude) : '',
    radiusKm: editing?.radiusKm != null ? String(editing.radiusKm) : '300',
    path: editing?.path ?? [],
    note: editing?.note ?? '',
  }
}

function toPresenceInput(state: PresenceFormState): EthnicityPresenceInput {
  const isMigration = state.kind === 'MIGRATION'
  return {
    kind: state.kind,
    startYear: signedYearOfDraft(state.start),
    endYear: signedYearOfDraft(state.end),
    regionLabel: state.regionLabel.trim(),
    latitude: isMigration ? null : numberOrNull(state.latitude),
    longitude: isMigration ? null : numberOrNull(state.longitude),
    radiusKm: isMigration ? null : numberOrNull(state.radiusKm),
    path: isMigration ? state.path : null,
    note: state.note.trim() || null,
  }
}

interface EthnicityPresenceFormModalProps {
  isOpen: boolean
  editing: EthnicityPresence | null
  /** 지도에 함께 보여 줄 다른 기록·나라 (옅게) */
  contextFeatures: EthnicityMapFeature[]
  isSaving: boolean
  onClose: () => void
  onSubmit: (input: EthnicityPresenceInput) => Promise<void>
}

export function EthnicityPresenceFormModal({
  isOpen,
  editing,
  contextFeatures,
  isSaving,
  onClose,
  onSubmit,
}: EthnicityPresenceFormModalProps) {
  const [form, setForm] = useState<PresenceFormState>(() => initialState(editing))
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setForm(initialState(editing))
    setFormError(null)
  }, [isOpen, editing])

  const isMigration = form.kind === 'MIGRATION'
  const draftFeature = useMemo(
    () => presenceToFeature({ ...toPresenceInput(form), regionLabel: form.regionLabel || '이 기록' }, 'editing'),
    [form],
  )
  const mapFeatures = useMemo(() => {
    const others = contextFeatures
      .filter((feature) => feature.id !== editing?.id)
      .map((feature) => ({ ...feature, draft: true }))
    return draftFeature ? [...others, draftFeature] : others
  }, [contextFeatures, draftFeature, editing?.id])

  const handleMapClick = (latitude: number, longitude: number) => {
    setForm((previous) =>
      previous.kind === 'MIGRATION'
        ? { ...previous, path: [...previous.path, [latitude, longitude] as [number, number]].slice(0, 12) }
        : { ...previous, latitude: String(latitude), longitude: String(longitude) },
    )
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    const input = toPresenceInput(form)
    if (!input.regionLabel) {
      setFormError('지역 이름을 넣어 주세요.')
      return
    }
    if (isMigration ? (input.path?.length ?? 0) < 2 : input.latitude == null || input.longitude == null) {
      setFormError(isMigration ? '지도를 눌러 이동 경로 점을 2개 이상 찍어 주세요.' : '지도를 눌러 중심점을 골라 주세요.')
      return
    }
    try {
      await onSubmit(input)
    } catch (error) {
      setFormError(readableErrorMessage(error, '저장하지 못했습니다.'))
    }
  }

  const fieldId = (key: string) => `${FORM_ID}-${key}`

  const yearField = (key: 'start' | 'end', label: string) => (
    <YearGroup>
      <TextInput
        id={fieldId(key)}
        inputMode="numeric"
        value={form[key].value}
        onChange={(event) =>
          setForm((previous) => ({ ...previous, [key]: { ...previous[key], value: event.target.value.replace(/[^0-9]/g, '') } }))
        }
        placeholder={label}
        aria-label={`${label} 연도`}
      />
      <SelectInput
        value={form[key].era}
        onChange={(event) =>
          setForm((previous) => ({ ...previous, [key]: { ...previous[key], era: event.target.value as 'BC' | 'AD' } }))
        }
        aria-label={`${label} 기원전·기원후`}
      >
        <option value="AD">기원후</option>
        <option value="BC">기원전</option>
      </SelectInput>
    </YearGroup>
  )

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? '기원·이동 기록 고치기' : '기원·이동 기록 추가'}
      maxWidth="min(860px, 96vw)"
      minHeight="520px"
    >
      <PersonRegisterModalFormScroll>
        <form id={FORM_ID} onSubmit={(event) => void handleSubmit(event)} noValidate>
          {formError && <ErrorBanner role="alert">{formError}</ErrorBanner>}

          <FormRow>
            <FormLabel as="span">
              종류 <RequiredMark>*</RequiredMark>
            </FormLabel>
            <KindGroup role="radiogroup" aria-label="기록 종류">
              {KINDS.map((kind) => (
                <KindOption key={kind} $active={form.kind === kind}>
                  <input
                    type="radio"
                    name={fieldId('kind')}
                    checked={form.kind === kind}
                    onChange={() => setForm((previous) => ({ ...previous, kind }))}
                  />
                  {PRESENCE_KIND_LABEL[kind]}
                </KindOption>
              ))}
            </KindGroup>
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('region')}>
              지역 이름 <RequiredMark>*</RequiredMark>
            </FormLabel>
            <TextInput
              id={fieldId('region')}
              value={form.regionLabel}
              onChange={(event) => setForm((previous) => ({ ...previous, regionLabel: event.target.value }))}
              placeholder={isMigration ? '예: 도나우강 도하 → 발칸' : '예: 흑해 북안'}
              autoComplete="off"
            />
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('start')}>시기</FormLabel>
            <div>
              <YearRow>
                {yearField('start', '시작')}
                <span aria-hidden>–</span>
                {yearField('end', '끝')}
              </YearRow>
              <HelpText>모르면 비워 두세요. 이동은 이동한 해(또는 기간).</HelpText>
            </div>
          </FormRow>

          <FormRow>
            <FormLabel as="span">
              위치 <RequiredMark>*</RequiredMark>
            </FormLabel>
            <div>
              <EthnicityMap features={mapFeatures} year={null} selectedId="editing" onMapClick={handleMapClick} height={300} />
              {isMigration ? (
                <PathEditor>
                  <HelpText>지도를 출발지부터 도착지까지 차례로 누르세요 (점 {form.path.length}/12).</HelpText>
                  {form.path.length > 0 && (
                    <PathActions>
                      <GhostButton
                        type="button"
                        onClick={() => setForm((previous) => ({ ...previous, path: previous.path.slice(0, -1) }))}
                      >
                        마지막 점 지우기
                      </GhostButton>
                      <GhostButton type="button" onClick={() => setForm((previous) => ({ ...previous, path: [] }))}>
                        경로 비우기
                      </GhostButton>
                    </PathActions>
                  )}
                </PathEditor>
              ) : (
                <CenterRow>
                  <TextInput
                    aria-label="위도"
                    inputMode="decimal"
                    value={form.latitude}
                    onChange={(event) => setForm((previous) => ({ ...previous, latitude: event.target.value }))}
                    placeholder="위도"
                  />
                  <TextInput
                    aria-label="경도"
                    inputMode="decimal"
                    value={form.longitude}
                    onChange={(event) => setForm((previous) => ({ ...previous, longitude: event.target.value }))}
                    placeholder="경도"
                  />
                  <RadiusLabel>
                    반경
                    <TextInput
                      aria-label="반경 km"
                      inputMode="numeric"
                      value={form.radiusKm}
                      onChange={(event) =>
                        setForm((previous) => ({ ...previous, radiusKm: event.target.value.replace(/[^0-9]/g, '') }))
                      }
                    />
                    km
                  </RadiusLabel>
                </CenterRow>
              )}
              {!isMigration && <HelpText>지도를 누르면 중심점이 옮겨집니다. 반경은 그 지역을 대략 덮는 정도로.</HelpText>}
            </div>
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('note')}>근거</FormLabel>
            <TextArea
              id={fieldId('note')}
              value={form.note}
              onChange={(event) => setForm((previous) => ({ ...previous, note: event.target.value }))}
              placeholder="예: 375년 훈족에 밀려 도나우강을 건넜다."
              rows={2}
            />
          </FormRow>
        </form>
      </PersonRegisterModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <FooterActions>
          <GhostButton type="button" onClick={onClose} disabled={isSaving}>
            취소
          </GhostButton>
          <SolidButton type="submit" form={FORM_ID} disabled={isSaving} aria-busy={isSaving}>
            {isSaving ? '저장 중…' : editing ? '저장' : '추가'}
          </SolidButton>
        </FooterActions>
      </PersonRegisterModalStickyFooter>
    </RegisterModal>
  )
}

const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  margin-left: auto;
`

const KindGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const KindOption = styled.label<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border: 1px solid
    ${({ theme, $active }) => ($active ? theme.colors.text.primary : theme.colors.border.light)};
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme, $active }) => ($active ? theme.colors.text.primary : theme.colors.text.secondary)};
  cursor: pointer;

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  &:focus-within {
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`

const YearRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const YearGroup = styled.div`
  display: inline-flex;
  gap: 4px;

  input {
    width: 90px;
  }
  select {
    width: 90px;
  }
`

const CenterRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
  flex-wrap: wrap;

  input {
    width: 110px;
  }
`

const RadiusLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};

  input {
    width: 80px;
  }
`

const PathEditor = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
`

const PathActions = styled.div`
  display: flex;
  gap: 6px;
`
