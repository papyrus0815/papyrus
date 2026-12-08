/**
 * 가문 등록·수정 모달 — register-modal-shell 셸 + DynastyForm 본문.
 * 외부 sticky footer 의 저장 버튼은 `form` 속성으로 폼 submit 트리거.
 */
import { useState } from 'react'

import styled from 'styled-components'

import type { Dynasty } from '@/shared/api/dynasty'
import { AiAssistHeaderButton } from '@/shared/ui/ai-form-assist-bar'
import { HeaderActionsBar } from '@/shared/ui/register-modal-shell/register-modal-chrome'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
} from '@/shared/ui/register-modal-shell/register-modal-shell'

import { DynastyForm, type DynastyFormPayload } from './ui/dynasty-form'

const FORM_ID = 'dynasty-form-modal'

interface Props {
  isOpen: boolean
  editing: Dynasty | null
  isSaving: boolean
  onClose: () => void
  onSubmit: (data: DynastyFormPayload) => void | Promise<void>
}

export function DynastyFormModal({
  isOpen,
  editing,
  isSaving,
  onClose,
  onSubmit,
}: Props) {
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? '가문 수정' : '가문 등록'}
      headerActions={
        <HeaderActionsBar>
          <AiAssistHeaderButton
            active={aiPanelOpen}
            loading={aiLoading}
            onClick={() => setAiPanelOpen((prev) => !prev)}
          />
        </HeaderActionsBar>
      }
      maxWidth="min(720px, 96vw)"
      minHeight="520px"
    >
      <PersonRegisterModalFormScroll>
        <DynastyForm
          key={editing?.id ?? '__new__'}
          formId={FORM_ID}
          editing={editing}
          onSubmit={onSubmit}
          aiPanelOpen={aiPanelOpen}
          onAiPanelOpenChange={setAiPanelOpen}
          onAiLoadingChange={setAiLoading}
        />
      </PersonRegisterModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <FooterSpacer />
        <FooterActions>
          <CancelBtn type="button" onClick={onClose} disabled={isSaving}>
            취소
          </CancelBtn>
          <SaveBtn
            type="submit"
            form={FORM_ID}
            disabled={isSaving}
            aria-busy={isSaving}
          >
            {isSaving ? '저장 중…' : editing ? '저장' : '등록'}
          </SaveBtn>
        </FooterActions>
      </PersonRegisterModalStickyFooter>
    </RegisterModal>
  )
}

const FooterSpacer = styled.span``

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
  transition:
    border-color 0.12s,
    color 0.12s,
    background 0.12s;
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.border.medium};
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
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 0.12s;
  &:hover:not(:disabled) {
    opacity: 0.9;
  }
  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`
