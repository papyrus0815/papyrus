/**
 * 민족 등록·수정 모달 — register-modal-shell 셸 + AI 초안 도우미.
 *
 * AI는 이름(또는 설명 글)을 받아 원어명·설명·상위 민족을 채운다. 상위 민족은 등록된 민족과 맞을 때만
 * 고르고, 맞지 않으면 이름만 알려 준다(없는 민족을 만들지 않는다). 같은 이름이 이미 있으면 경고한다.
 */
import { useEffect, useMemo, useState } from 'react'

import { notify } from '@/shared/ui/toast'
import type { CreateEthnicityInput, Ethnicity } from '@/shared/api/ethnicity'
import { assistEthnicityForm } from '@/shared/api/ethnicity-ai-assist'
import { getUploadImageUrl } from '@/shared/api/upload'
import {
  AiAssistHeaderButton,
  AiFormAssistPanel,
  AiInlineQuickFillButton,
  AiUndoInlineStrip,
} from '@/shared/ui/ai-form-assist-bar'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { HeaderActionsBar } from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import styled from 'styled-components'

import { buildEthnicityTree, selfAndDescendantIds } from '../model/ethnicity-tree'
import { readableErrorMessage } from '../model/readable-error'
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
  WarnText,
} from './ethnicity.styles'

const FORM_ID = 'ethnicity-form-modal'

interface EthnicityFormState {
  name: string
  nameLocal: string
  description: string
  thumbnailUrl: string
  parentId: string
  languageFamily: string
  legacyNote: string
}

const EMPTY_FORM: EthnicityFormState = {
  name: '',
  nameLocal: '',
  description: '',
  thumbnailUrl: '',
  parentId: '',
  languageFamily: '',
  legacyNote: '',
}

interface EthnicityFormModalProps {
  isOpen: boolean
  /** 수정할 민족 — null이면 등록 */
  editing: Ethnicity | null
  /** 등록일 때 미리 고를 상위 민족(상세의 '하위 민족 추가') */
  presetParentId?: string | null
  ethnicities: Ethnicity[]
  isSaving: boolean
  onClose: () => void
  onSubmit: (payload: CreateEthnicityInput) => Promise<void>
}

export function EthnicityFormModal({
  isOpen,
  editing,
  presetParentId,
  ethnicities,
  isSaving,
  onClose,
  onSubmit,
}: EthnicityFormModalProps) {
  const [form, setForm] = useState<EthnicityFormState>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<EthnicityFormState | null>(null)
  /** AI가 본 상위 민족이 등록돼 있지 않을 때의 이름 */
  const [unmatchedParentName, setUnmatchedParentName] = useState<string | null>(null)
  const [duplicateOf, setDuplicateOf] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setForm(
      editing
        ? {
            name: editing.name ?? '',
            nameLocal: editing.nameLocal ?? '',
            description: editing.description ?? '',
            thumbnailUrl: editing.thumbnailUrl ?? '',
            parentId: editing.parentId ?? '',
            languageFamily: editing.languageFamily ?? '',
            legacyNote: editing.legacyNote ?? '',
          }
        : { ...EMPTY_FORM, parentId: presetParentId ?? '' },
    )
    setFormError(null)
    setAiPanelOpen(false)
    setAiErrorMessage(null)
    setAiLastSummary(null)
    setAiUndoSnapshot(null)
    setUnmatchedParentName(null)
    setDuplicateOf(null)
  }, [isOpen, editing, presetParentId])

  /** 상위 민족 고르기 — 계보 순서로, 자기와 그 하위는 뺀다 */
  const parentOptions = useMemo(() => {
    const excluded = selfAndDescendantIds(ethnicities, editing?.id)
    return buildEthnicityTree(ethnicities).filter((row) => !excluded.has(row.ethnicity.id))
  }, [ethnicities, editing?.id])

  const runAiAssist = async (promptOrText: string, preferredModel?: string) => {
    const trimmed = promptOrText.trim()
    if (!trimmed || aiLoading) return
    setAiLoading(true)
    setAiErrorMessage(null)
    try {
      const response = await assistEthnicityForm({
        promptOrText: trimmed,
        currentName: form.name.trim() || undefined,
        editingEthnicityId: editing?.id,
        preferredModel: preferredModel ?? getSavedPreferredAiModel(),
      })
      if (response.errorDetail) {
        setAiErrorMessage(response.fallbackNotice || response.errorDetail)
        setAiPanelOpen(true)
        notify.error(response.errorDetail)
        return
      }
      setAiUndoSnapshot({ ...form })
      const canWrite = (current: string) => aiOverwrite || !current.trim()
      let filled = 0
      const next = { ...form }
      if (response.name && canWrite(next.name)) {
        next.name = response.name
        filled += 1
      }
      if (response.nameLocal && canWrite(next.nameLocal)) {
        next.nameLocal = response.nameLocal
        filled += 1
      }
      if (response.description && canWrite(next.description)) {
        next.description = response.description
        filled += 1
      }
      if (response.matchedParent && canWrite(next.parentId)) {
        next.parentId = response.matchedParent.id
        filled += 1
      }
      setForm(next)
      setUnmatchedParentName(response.parentName && !response.matchedParent ? response.parentName : null)
      setDuplicateOf(response.duplicateOf)
      const summary = `${filled}개 항목 채움 (${(response.latencyMs / 1000).toFixed(1)}초)`
      setAiLastSummary(summary)
      setAiPanelOpen(false)
      notify.success(`AI 민족 초안 반영 — ${summary}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 민족 초안을 만들지 못했습니다.'
      setAiErrorMessage(message)
      setAiPanelOpen(true)
      notify.error(message)
    } finally {
      setAiLoading(false)
    }
  }

  const undoAiAssist = () => {
    if (!aiUndoSnapshot) return
    setForm(aiUndoSnapshot)
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    setUnmatchedParentName(null)
    setDuplicateOf(null)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)
    if (!form.name.trim()) {
      setFormError('민족 이름을 넣어 주세요.')
      return
    }
    try {
      await onSubmit({
        name: form.name.trim(),
        nameLocal: form.nameLocal.trim() || null,
        description: form.description.trim() || null,
        thumbnailUrl: form.thumbnailUrl.trim() || null,
        parentId: form.parentId || null,
        languageFamily: form.languageFamily.trim() || null,
        legacyNote: form.legacyNote.trim() || null,
      })
    } catch (error) {
      const message = readableErrorMessage(error, '')
      setFormError(
        message.includes('Unique constraint')
          ? '같은 이름의 민족이 이미 있습니다.'
          : message || '저장하지 못했습니다.',
      )
    }
  }

  const fieldId = (key: string) => `${FORM_ID}-${key}`

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? '민족 수정' : '민족 등록'}
      headerActions={
        <HeaderActionsBar>
          <AiAssistHeaderButton
            active={aiPanelOpen}
            loading={aiLoading}
            onClick={() => setAiPanelOpen((open) => !open)}
          />
        </HeaderActionsBar>
      }
      maxWidth="min(680px, 96vw)"
      minHeight="460px"
    >
      <PersonRegisterModalFormScroll>
        <form id={FORM_ID} onSubmit={(event) => void handleSubmit(event)} noValidate>
          {formError && <ErrorBanner role="alert">{formError}</ErrorBanner>}

          <AiFormAssistPanel
            isOpen={aiPanelOpen}
            loading={aiLoading}
            title="AI 민족 초안 도우미"
            subtitle="민족 이름이나 설명 글을 넣으면 원어명·설명·상위 민족을 채웁니다. 상위 민족은 등록된 민족에서만 고릅니다."
            placeholder="예: 고트족, 동슬라브족, 마자르족…"
            examples={[
              { label: '고트족', value: '고트족' },
              { label: '동슬라브족', value: '동슬라브족' },
              { label: '마자르족', value: '마자르족' },
            ]}
            initialSeedText={form.name}
            overwriteExisting={aiOverwrite}
            onOverwriteChange={setAiOverwrite}
            onRun={(promptText, modelId) => void runAiAssist(promptText, modelId)}
            onClose={() => setAiPanelOpen(false)}
            lastSummaryNote={aiLastSummary}
            errorMessage={aiErrorMessage}
            onUndo={aiUndoSnapshot ? undoAiAssist : undefined}
          />
          {!aiPanelOpen && aiLastSummary && aiUndoSnapshot && (
            <AiUndoInlineStrip
              summaryNote={aiLastSummary}
              onUndo={undoAiAssist}
              onDismiss={() => setAiLastSummary(null)}
            />
          )}

          <FormRow>
            <FormLabel htmlFor={fieldId('name')}>
              민족 이름 <RequiredMark>*</RequiredMark>
            </FormLabel>
            <div>
              <TextInput
                id={fieldId('name')}
                value={form.name}
                onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
                placeholder="예: 고트족"
                autoComplete="off"
              />
              {duplicateOf && (
                <WarnText role="status">
                  &lsquo;{duplicateOf.name}&rsquo;이(가) 이미 등록돼 있어요 — 같은 민족이면 등록하지 말고 그 민족을
                  고쳐 주세요.
                </WarnText>
              )}
              <AiInlineQuickFillButton
                visible={!aiPanelOpen && form.name.trim().length >= 2 && !form.description.trim()}
                loading={aiLoading}
                subjectLabel={form.name.trim()}
                onClick={() => void runAiAssist(form.name)}
              />
            </div>
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('local')}>원어·영어 이름</FormLabel>
            <TextInput
              id={fieldId('local')}
              value={form.nameLocal}
              onChange={(event) => setForm((previous) => ({ ...previous, nameLocal: event.target.value }))}
              placeholder="예: Goths"
              autoComplete="off"
            />
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('parent')}>상위 민족</FormLabel>
            <div>
              <SelectInput
                id={fieldId('parent')}
                value={form.parentId}
                onChange={(event) => setForm((previous) => ({ ...previous, parentId: event.target.value }))}
              >
                <option value="">없음 (가장 큰 갈래)</option>
                {parentOptions.map((row) => (
                  <option key={row.ethnicity.id} value={row.ethnicity.id}>
                    {`${'　'.repeat(row.depth)}${row.ethnicity.name}`}
                  </option>
                ))}
              </SelectInput>
              {unmatchedParentName ? (
                <WarnText role="status">
                  AI가 본 상위 민족 &lsquo;{unmatchedParentName}&rsquo;은(는) 아직 등록되지 않았어요 — 먼저 등록한 뒤
                  고르세요.
                </WarnText>
              ) : (
                <HelpText>이 민족을 포함하는 바로 위 갈래 — 고트족이면 동게르만족.</HelpText>
              )}
            </div>
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('description')}>설명</FormLabel>
            <TextArea
              id={fieldId('description')}
              value={form.description}
              onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
              placeholder="언어 계통, 주된 거주지·이동, 세운 나라를 연도와 함께"
              rows={4}
            />
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('language')}>언어 계통</FormLabel>
            <div>
              <TextInput
                id={fieldId('language')}
                value={form.languageFamily}
                onChange={(event) => setForm((previous) => ({ ...previous, languageFamily: event.target.value }))}
                placeholder="예: 인도유럽어족 › 게르만어파 › 동게르만어군"
                autoComplete="off"
              />
              <HelpText>큰 갈래부터 › 로 이어 씁니다. 상세의 &lsquo;AI로 기원·이동 채우기&rsquo;로도 채울 수 있어요.</HelpText>
            </div>
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('legacy')}>이후</FormLabel>
            <TextArea
              id={fieldId('legacy')}
              value={form.legacyNote}
              onChange={(event) => setForm((previous) => ({ ...previous, legacyNote: event.target.value }))}
              placeholder="동화·소멸했는지, 후손이 된 민족은 누구인지"
              rows={2}
            />
          </FormRow>

          <FormRow>
            <FormLabel htmlFor={fieldId('thumbnail')}>대표 이미지 주소</FormLabel>
            <div>
              <TextInput
                id={fieldId('thumbnail')}
                value={form.thumbnailUrl}
                onChange={(event) => setForm((previous) => ({ ...previous, thumbnailUrl: event.target.value }))}
                placeholder="이미지 주소"
                autoComplete="off"
              />
              {form.thumbnailUrl.trim() && (
                <ThumbnailPreview
                  src={getUploadImageUrl(form.thumbnailUrl.trim())}
                  alt=""
                  onError={(event) => {
                    event.currentTarget.style.display = 'none'
                  }}
                />
              )}
            </div>
          </FormRow>
        </form>
      </PersonRegisterModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <FooterActions>
          <GhostButton type="button" onClick={onClose} disabled={isSaving}>
            취소
          </GhostButton>
          <SolidButton type="submit" form={FORM_ID} disabled={isSaving} aria-busy={isSaving}>
            {isSaving ? '저장 중…' : editing ? '저장' : '등록'}
          </SolidButton>
        </FooterActions>
      </PersonRegisterModalStickyFooter>
    </RegisterModal>
  )
}

const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: auto;
`

const ThumbnailPreview = styled.img`
  display: block;
  width: 72px;
  height: 72px;
  margin-top: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  object-fit: cover;
`
