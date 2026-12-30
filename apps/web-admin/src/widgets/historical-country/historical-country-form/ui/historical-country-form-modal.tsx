/**
 * 역사적 국가 등록/수정 모달 — 공용 CountryFormShell 사용 (현대 국가 모달과 외곽 통일).
 */
import React, { useState } from 'react'

import type { HistoricalCountry } from '@/entities/historical-country/api'
import type {
  HistoricalCountryFormAssistResponse,
  SuzerainMembershipRole,
} from '@/shared/api/ai-copilot'
import type { TransitionEventType } from '@/shared/api/historical-countries'
import { AiAssistHeaderButton } from '@/shared/ui/ai-form-assist-bar'
import { CountryFormShell } from '@/widgets/country/country-form/ui/country-form-shell'
import { HistoricalCountryForm } from './historical-country-form'

export interface HistoricalCountryFormModalProps {
  isOpen: boolean
  onClose: () => void
  /** 수정 시에는 해당 국가, 등록 시에는 빈 객체 {} 등 */
  editing: HistoricalCountry | Record<string, never> | null
  /** 신규 생성 시 미리 채울 국가명 */
  initialName?: string
  /** 사건 미등록 후보 등에서 이미 받아 둔 AI 초안(있으면 재호출 없이 즉시 채움) */
  initialAiDraft?: HistoricalCountryFormAssistResponse | null
  /** 열리자마자 initialName(+ aiContextHint)으로 AI 초안을 자동 실행할지 여부 */
  autoRunAi?: boolean
  /** 사건명 등 AI 프롬프트에 함께 실을 문맥 */
  aiContextHint?: string
  /** 등록 모달에서 "막부" 선택 시 폼에 미리 채울 값 */
  initialPreset?: { stateType: 'SHOGUNATE'; entityKind: 'REGIME' }
  modernCountries: Array<{ id: string; name: string }>
  historicalCountries?: Array<{
    id: string
    name: string
    startEra?: 'BC' | 'AD' | null
    startYear?: number | null
    endEra?: 'BC' | 'AD' | null
    endYear?: number | null
  }>
  onSave: (
    // 건국·멸망 배경은 개요 카드 소유 — 폼 저장이 싣지 않는다(undefined=그대로)
    data: Omit<
      HistoricalCountry,
      'id' | 'createdAt' | 'updatedAt' | 'foundingNote' | 'dissolutionNote'
    > & {
      id?: string
      parentModernCountryIds?: string[]
      parentHistoricalCountryIds?: string[]
      transitionEventType?: TransitionEventType
      transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
      /** 상위국(종주국) — 신규 등록 때만. 저장 뒤 소속 관계로 잇는다(후임이 아니다) */
      suzerain?: { historicalCountryId: string; role: SuzerainMembershipRole } | null
    },
  ) => Promise<void>
  onSuccess?: () => void
}

export function HistoricalCountryFormModal({
  isOpen,
  onClose,
  editing,
  initialName,
  initialAiDraft = null,
  autoRunAi = false,
  aiContextHint,
  initialPreset,
  modernCountries,
  historicalCountries = [],
  onSave,
  onSuccess,
}: HistoricalCountryFormModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [filled, setFilled] = useState<{
    name?: boolean
    stateType?: boolean
    parentModernCountryIds?: boolean
    description?: boolean
  }>({})

  const handleSave = async (
    data: Parameters<HistoricalCountryFormModalProps['onSave']>[0],
  ) => {
    setSubmitting(true)
    try {
      await onSave(data)
      onSuccess?.()
      onClose()
    } catch (error) {
      // 외부에서 토스트 처리 — 하위 폼이 reset/clearDraft/onClose를 실행하지 않도록 재전파
      throw error
    } finally {
      setSubmitting(false)
    }
  }

  // 신규 등록의 빈 편집 대상은 **한 번 만든 객체를 계속** 넘긴다. 렌더마다 `{}`를 새로
  // 만들면 폼의 초기화 effect가 그 참조 변화에 매번 반응해 reset() — 한 글자 칠 때마다
  // 부모가 다시 그려지며(filled·isDirty 갱신) 입력이 지워져 "아무것도 안 적히던" 원인이었다.
  const blankEditingRef = React.useRef<HistoricalCountry>({} as HistoricalCountry)
  const effectiveEditing =
    editing && typeof editing === 'object' && 'id' in editing
      ? (editing as HistoricalCountry)
      : editing && Object.keys(editing).length === 0
        ? blankEditingRef.current
        : null

  React.useEffect(() => {
    if (!isOpen) {
      setIsDirty(false)
      setFilled({})
    }
  }, [isOpen])

  const active = isOpen && effectiveEditing !== null
  const isEdit = !!effectiveEditing?.id

  return (
    <CountryFormShell
      isOpen={active}
      onClose={onClose}
      title={isEdit ? '역사적 국가 수정' : '역사적 국가 등록'}
      subtitle={
        isEdit && effectiveEditing?.name ? effectiveEditing.name : undefined
      }
      titleId="historical-country-form-modal-title"
      formId="historical-country-form"
      submitting={submitting}
      isDirty={isDirty}
      submitLabel={isEdit ? '수정 완료' : '국가 등록'}
      mode={isEdit ? 'edit' : 'create'}
      draftEnabled={!isEdit}
      headerActions={
        <AiAssistHeaderButton
          active={aiPanelOpen}
          loading={aiLoading}
          onClick={() => setAiPanelOpen((prev) => !prev)}
        />
      }
      requiredFields={[
        { label: '국가명', done: !!filled.name, jumpTarget: 'name' },
        {
          label: '국가 형태',
          done: !!filled.stateType,
          jumpTarget: 'stateType',
        },
      ]}
    >
      {effectiveEditing && (
        <HistoricalCountryForm
          editing={effectiveEditing}
          initialName={initialName}
          initialAiDraft={initialAiDraft}
          autoRunAi={autoRunAi}
          aiContextHint={aiContextHint}
          initialPreset={initialPreset}
          modernCountries={modernCountries}
          historicalCountries={historicalCountries}
          onClose={onClose}
          onSave={handleSave}
          onDirtyChange={setIsDirty}
          aiPanelOpen={aiPanelOpen}
          onAiPanelOpenChange={setAiPanelOpen}
          onAiLoadingChange={setAiLoading}
          onValuesChange={(values) =>
            setFilled({
              name: !!values.name?.trim(),
              stateType: !!values.stateType,
              parentModernCountryIds:
                Array.isArray(values.parentModernCountryIds) &&
                values.parentModernCountryIds.length > 0,
              description: !!values.description?.trim(),
            })
          }
        />
      )}
    </CountryFormShell>
  )
}
