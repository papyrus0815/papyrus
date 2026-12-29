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

import { LuAward } from 'react-icons/lu'

import { personKeys } from '@/entities/person/query-keys'
import { personCareerApi } from '@/shared/api/person-career'
import { Modal, ModalBody, ModalFooter } from '@/shared/ui/modal'
import { notify } from '@/shared/ui/toast'
import {
  type CareerDateValue,
  EMPTY_CAREER_DATE,
  precisionToSave,
  toCareerDate,
} from '@/widgets/person/career-form-kit/career-date'
import { CareerDateField } from '@/widgets/person/career-form-kit/career-date-field'
import {
  CancelBtn,
  DateHint,
  Field,
  Label,
  Required,
  SaveBtn,
  Spacer,
  TextArea,
  TextInput,
  ToneTitle,
  TwoCol,
} from '@/widgets/person/career-form-kit/career-form-kit'

export interface PersonAwardEditTarget {
  id: string
  awardName?: string | null
  category?: string | null
  awardingBody?: string | null
  awardDate?: string | null
  awardDatePrecision?: string | null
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
  const [awardDate, setAwardDate] = useState<CareerDateValue>(EMPTY_CAREER_DATE)
  const [hasDateError, setHasDateError] = useState(false)
  /** 창을 다시 채울 때 올린다 — 날짜가 못 된 채 남은 글자까지 비운다 */
  const [dateFieldKey, setDateFieldKey] = useState(0)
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
        toCareerDate(initialAward.awardDate, initialAward.awardDatePrecision),
      )
      setDescription(initialAward.description ?? '')
    } else {
      setAwardName('')
      setCategory('')
      setAwardingBody('')
      setAwardDate(EMPTY_CAREER_DATE)
      setDescription('')
    }
    setHasDateError(false)
    setDateFieldKey((key) => key + 1)
    setSubmitting(false)
  }, [open, initialAward])

  const canSubmit = awardName.trim().length > 0 && !hasDateError && !submitting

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
          awardDate: awardDate.iso || (null as unknown as undefined),
          awardDatePrecision: precisionToSave(awardDate),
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
        awardDate: awardDate.iso || undefined,
        awardDatePrecision: precisionToSave(awardDate),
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
      title={
        <ToneTitle tone="#ca8a04" icon={<LuAward size={15} />}>
          {isEditMode ? '수상·훈장 수정' : '수상·훈장 등록'}
        </ToneTitle>
      }
      subtitle="받은 상·훈장을 기록하세요."
    >
      <form onSubmit={handleSubmit} data-soft-fields="">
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
            <CareerDateField
              key={dateFieldKey}
              label="수상일"
              value={awardDate}
              onChange={setAwardDate}
              onErrorChange={setHasDateError}
            />
          </TwoCol>
          <DateHint>수상일은 연도만 알면 연도만 적어도 됩니다.</DateHint>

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
