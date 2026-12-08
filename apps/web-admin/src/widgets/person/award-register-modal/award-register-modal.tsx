/**
 * 수상·훈장 등록 모달 — 인물 상세에서 직접 등록.
 *
 * 수상(PersonAward)은 FK 선택기가 필요 없는(awardName 외 전부 자유 텍스트) 유일한
 * 경력성 레코드라, 조직·직급 선택기 인프라 없이 자기완결적으로 등록할 수 있다.
 * (학력·분야별 경력은 organizationId/positionId 선택기가 필요해 별도 작업으로 분리)
 *
 * 생성 전용 — personCareerApi 에 수상 수정 엔드포인트가 없어 수정/삭제는 기존
 * 인물 상세 카드의 삭제 버튼으로 처리.
 */
import { useEffect, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import styled from 'styled-components'

import { personKeys } from '@/entities/person/query-keys'
import { personCareerApi } from '@/shared/api/person-career'
import { Modal, ModalBody, ModalFooter } from '@/shared/ui/modal'
import { notify } from '@/shared/ui/toast'

export interface PersonAwardEditTarget {
  id: string
  awardName?: string | null
  category?: string | null
  awardingBody?: string | null
  awardDate?: string | null
  description?: string | null
}

export interface AwardRegisterModalProps {
  open: boolean
  personId: string
  /** 수정 모드일 때 전달 — 있으면 PUT 수정, 없으면 POST 등록 */
  initialAward?: PersonAwardEditTarget | null
  onClose: () => void
  /** 저장 성공 시 호출 (모달은 자체적으로 닫지 않음 — 상위에서 onClose 처리) */
  onSuccess?: () => void
}

export function AwardRegisterModal({
  open,
  personId,
  initialAward,
  onClose,
  onSuccess,
}: AwardRegisterModalProps) {
  const queryClient = useQueryClient()
  const [awardName, setAwardName] = useState('')
  const [category, setCategory] = useState('')
  const [awardingBody, setAwardingBody] = useState('')
  const [awardDate, setAwardDate] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const isEditMode = Boolean(initialAward?.id)

  /** 모달 열릴 때마다 초기화 또는 수정 대상 하이드레이션 */
  useEffect(() => {
    if (!open) return
    if (initialAward) {
      setAwardName(initialAward.awardName ?? '')
      setCategory(initialAward.category ?? '')
      setAwardingBody(initialAward.awardingBody ?? '')
      setAwardDate(
        initialAward.awardDate
          ? String(initialAward.awardDate).startsWith('-')
            ? String(initialAward.awardDate).slice(0, 11)
            : String(initialAward.awardDate).slice(0, 10)
          : '',
      )
      setDescription(initialAward.description ?? '')
    } else {
      setAwardName('')
      setCategory('')
      setAwardingBody('')
      setAwardDate('')
      setDescription('')
    }
    setSubmitting(false)
  }, [open, initialAward])

  const canSubmit = awardName.trim().length > 0 && !submitting

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    try {
      const invalidateRelatedPersonQueries = () => {
        queryClient.invalidateQueries({ queryKey: ['person-detail', personId] })
        queryClient.invalidateQueries({ queryKey: personKeys.all })
        queryClient.invalidateQueries({ queryKey: personKeys.infographic })
        queryClient.invalidateQueries({ queryKey: ['persons', 'compare-records'] })
      }
      if (isEditMode && initialAward?.id) {
        await personCareerApi.updateAward(initialAward.id, {
          awardName: awardName.trim(),
          category: category.trim() || (null as unknown as undefined),
          awardingBody: awardingBody.trim() || (null as unknown as undefined),
          awardDate: awardDate || (null as unknown as undefined),
          description: description.trim() || (null as unknown as undefined),
        })
        invalidateRelatedPersonQueries()
        notify.success('수상·훈장이 수정되었습니다.')
        onSuccess?.()
        onClose()
        return
      }
      await personCareerApi.addAward({
        personId,
        awardName: awardName.trim(),
        category: category.trim() || undefined,
        awardingBody: awardingBody.trim() || undefined,
        awardDate: awardDate || undefined,
        description: description.trim() || undefined,
      })
      invalidateRelatedPersonQueries()
      notify.success('수상·훈장이 등록되었습니다.')
      onSuccess?.()
      onClose()
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : '저장에 실패했습니다.'
      notify.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={isEditMode ? '수상·훈장 수정' : '수상·훈장 등록'}
      subtitle="받은 상·훈장을 기록하세요."
    >
      <form onSubmit={handleSubmit}>
        <ModalBody>
          <Field>
            <Label>
              수상명 <Required>*</Required>
            </Label>
            <TextInput
              type="text"
              value={awardName}
              onChange={(e) => setAwardName(e.target.value)}
              placeholder="예: 노벨 물리학상, 무공훈장, 올림픽 금메달"
              maxLength={200}
              autoFocus
            />
          </Field>

          <TwoCol>
            <Field>
              <Label>분야</Label>
              <TextInput
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="예: 물리학상, 100m"
                maxLength={120}
              />
            </Field>
            <Field>
              <Label>수상일</Label>
              <TextInput
                type="date"
                value={awardDate}
                onChange={(e) => setAwardDate(e.target.value)}
              />
            </Field>
          </TwoCol>

          <Field>
            <Label>수여 기관</Label>
            <TextInput
              type="text"
              value={awardingBody}
              onChange={(e) => setAwardingBody(e.target.value)}
              placeholder="예: 스웨덴 왕립과학원, 국방부"
              maxLength={200}
            />
          </Field>

          <Field>
            <Label>설명</Label>
            <TextArea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="수상 배경·공적 등 (선택)"
              rows={4}
            />
          </Field>
        </ModalBody>

        <ModalFooter>
          <Spacer />
          <CancelBtn type="button" onClick={onClose} disabled={submitting}>
            취소
          </CancelBtn>
          <SaveBtn type="submit" disabled={!canSubmit}>
            {submitting ? '저장 중…' : isEditMode ? '저장' : '등록'}
          </SaveBtn>
        </ModalFooter>
      </form>
    </Modal>
  )
}

// ────── styled ──────
const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`

const TwoCol = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`

const Label = styled.label`
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
  text-transform: uppercase;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#666666'};
`

const Required = styled.span`
  color: #ef4444;
  text-transform: none;
`

const fieldBase = `
  width: 100%;
  border-radius: 12px;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 500;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
`

const TextInput = styled.input`
  ${fieldBase}
  border: 1px solid
    ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#171717'};
  &:focus {
    border-color: #525252;
    box-shadow: 0 0 0 3px rgba(128, 128, 128, 0.14);
  }
  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.35)' : '#8c8c8c'};
  }
`

const TextArea = styled.textarea`
  ${fieldBase}
  resize: vertical;
  line-height: 1.6;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fff'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#171717'};
  &:focus {
    border-color: #525252;
    box-shadow: 0 0 0 3px rgba(128, 128, 128, 0.14);
  }
  &::placeholder {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.35)' : '#8c8c8c'};
  }
`

const Spacer = styled.div`
  flex: 1;
`

const baseBtn = `
  padding: 11px 20px;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  border-radius: 12px;
  border: none;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, transform 0.1s;
`

const SaveBtn = styled.button`
  ${baseBtn}
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
  }
`

const CancelBtn = styled.button`
  ${baseBtn}
  background: transparent;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.secondary : '#525252'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e5e5e5'};
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0, 0, 0, 0.04)'};
  }
`
