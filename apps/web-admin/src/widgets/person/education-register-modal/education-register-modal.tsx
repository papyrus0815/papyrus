/**
 * 학력 등록 모달 — 인물 상세에서 직접 등록.
 *
 * 학력(PersonEducation)은 organizationId(학교·교육기관)가 서버 DTO 필수라
 * 학교만 먼저 보여 주고 없으면 그 자리에서 등록하는 SchoolPicker를 쓴다. 이 모달이 없던 동안
 * 사용자가 학력을 연보(EDUCATION 카테고리)에 적어 이중 정본이 생기던 공백을 메운다.
 *
 * 생성 전용 — 수정/삭제는 기존 인물 상세 카드의 삭제 버튼으로 처리(수상·경력 모달과 동일).
 */
import { useCallback, useEffect, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { LuGraduationCap } from 'react-icons/lu'

import { personKeys } from '@/entities/person/query-keys'
import { getApiConnection } from '@/shared/api/client'
import { getOrganizations } from '@/shared/api/organizations'
import { personCareerApi } from '@/shared/api/person-career'
import { Modal, ModalBody, ModalFooter } from '@/shared/ui/modal'
import { notify } from '@/shared/ui/toast'
import {
  type CareerDateValue,
  EMPTY_CAREER_DATE,
  isDateRangeReversed,
  precisionToSave,
  toCareerDate,
} from '@/widgets/person/career-form-kit/career-date'
import { CareerDateField } from '@/widgets/person/career-form-kit/career-date-field'
import {
  CancelBtn,
  ContinueBtn,
  DateHint,
  Field,
  FieldErrorText,
  Label,
  Required,
  SaveBtn,
  Spacer,
  TextArea,
  TextInput,
  ToneTitle,
  TwoCol,
} from '@/widgets/person/career-form-kit/career-form-kit'

import { SchoolPicker } from './school-picker'

export interface PersonEducationEditTarget {
  id: string
  organizationId?: string | null
  organization?: { id: string; name?: string | null } | null
  degree?: string | null
  major?: string | null
  department?: string | null
  status?: string | null
  educationType?: string | null
  classNumber?: number | null
  studentNumber?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
  notes?: string | null
}

export interface EducationRegisterModalProps {
  open: boolean
  personId: string
  /** 수정 모드일 때 전달 — 있으면 PUT 수정, 없으면 POST 등록 */
  initialEducation?: PersonEducationEditTarget | null
  onClose: () => void
  /** 저장 성공 시 호출 (모달은 onClose로 상위에서 닫음) */
  onSuccess?: () => void
}

export function EducationRegisterModal({
  open,
  personId,
  initialEducation,
  onClose,
  onSuccess,
}: EducationRegisterModalProps) {
  const queryClient = useQueryClient()
  const [organizationId, setOrganizationId] = useState('')
  const [degree, setDegree] = useState('')
  const [major, setMajor] = useState('')
  const [department, setDepartment] = useState('')
  const [status, setStatus] = useState('')
  const [educationType, setEducationType] = useState('')
  const [classNumber, setClassNumber] = useState('')
  const [studentNumber, setStudentNumber] = useState('')
  const [startDate, setStartDate] = useState<CareerDateValue>(EMPTY_CAREER_DATE)
  const [endDate, setEndDate] = useState<CareerDateValue>(EMPTY_CAREER_DATE)
  const [hasStartError, setHasStartError] = useState(false)
  const [hasEndError, setHasEndError] = useState(false)
  /** 창을 다시 채울 때 올린다 — 날짜가 못 된 채 남은 글자까지 비운다 */
  const [dateFieldKey, setDateFieldKey] = useState(0)
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const isEditMode = Boolean(initialEducation?.id)

  const { data: organizations = [], isLoading: orgsLoading, isError: orgsFailed } = useQuery({
    queryKey: ['organizations'],
    queryFn: () => getOrganizations(getApiConnection()),
    enabled: open,
  })

  const resetDateFields = useCallback(() => {
    setHasStartError(false)
    setHasEndError(false)
    setDateFieldKey((key) => key + 1)
  }, [])

  const resetFields = useCallback(() => {
    setOrganizationId('')
    setDegree('')
    setMajor('')
    setDepartment('')
    setStatus('')
    setEducationType('')
    setClassNumber('')
    setStudentNumber('')
    setStartDate(EMPTY_CAREER_DATE)
    setEndDate(EMPTY_CAREER_DATE)
    resetDateFields()
    setNotes('')
  }, [resetDateFields])

  /** 모달 열릴 때마다 초기화 또는 수정 대상 하이드레이션 */
  useEffect(() => {
    if (!open) return
    if (initialEducation) {
      setOrganizationId(
        initialEducation.organizationId ?? initialEducation.organization?.id ?? '',
      )
      setDegree(initialEducation.degree ?? '')
      setMajor(initialEducation.major ?? '')
      setDepartment(initialEducation.department ?? '')
      setStatus(initialEducation.status ?? '')
      setEducationType(initialEducation.educationType ?? '')
      setClassNumber(
        initialEducation.classNumber != null ? String(initialEducation.classNumber) : '',
      )
      setStudentNumber(initialEducation.studentNumber ?? '')
      setStartDate(
        toCareerDate(initialEducation.startDate, initialEducation.startDatePrecision),
      )
      setEndDate(
        toCareerDate(initialEducation.endDate, initialEducation.endDatePrecision),
      )
      resetDateFields()
      setNotes(initialEducation.notes ?? '')
      setSubmitting(false)
      return
    }
    resetFields()
    setSubmitting(false)
  }, [open, initialEducation, resetFields, resetDateFields])

  const dateRangeInvalid = isDateRangeReversed(startDate, endDate)
  const hasDateError = hasStartError || hasEndError || dateRangeInvalid

  const canSubmit =
    !submitting && organizationId.length > 0 && !hasDateError

  const submitEducation = async (keepOpen: boolean) => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      const classNumberValue = classNumber.trim()
      const invalidateRelatedPersonQueries = () => {
        queryClient.invalidateQueries({ queryKey: ['person-detail', personId] })
        queryClient.invalidateQueries({
          queryKey: ['person-record-event-suggestions', personId],
        })
        queryClient.invalidateQueries({ queryKey: personKeys.all })
        queryClient.invalidateQueries({ queryKey: personKeys.infographic })
        queryClient.invalidateQueries({ queryKey: ['persons', 'compare-records'] })
      }
      if (isEditMode && initialEducation?.id) {
        await personCareerApi.updateEducation(initialEducation.id, {
          organizationId,
          degree: degree.trim() || (null as unknown as undefined),
          major: major.trim() || (null as unknown as undefined),
          department: department.trim() || (null as unknown as undefined),
          status: status.trim() || (null as unknown as undefined),
          educationType: educationType.trim() || (null as unknown as undefined),
          classNumber: classNumberValue
            ? Number(classNumberValue)
            : (null as unknown as undefined),
          studentNumber: studentNumber.trim() || (null as unknown as undefined),
          startDate: startDate.iso || (null as unknown as undefined),
          startDatePrecision: precisionToSave(startDate),
          endDate: endDate.iso || (null as unknown as undefined),
          endDatePrecision: precisionToSave(endDate),
          notes: notes.trim() || (null as unknown as undefined),
        })
        invalidateRelatedPersonQueries()
        notify.success('학력이 수정되었습니다.')
        onSuccess?.()
        onClose()
        return
      }
      await personCareerApi.addEducation({
        personId,
        organizationId,
        degree: degree.trim() || undefined,
        major: major.trim() || undefined,
        department: department.trim() || undefined,
        status: status.trim() || undefined,
        educationType: educationType.trim() || undefined,
        classNumber: classNumberValue ? Number(classNumberValue) : undefined,
        studentNumber: studentNumber.trim() || undefined,
        startDate: startDate.iso || undefined,
        startDatePrecision: precisionToSave(startDate),
        endDate: endDate.iso || undefined,
        endDatePrecision: precisionToSave(endDate),
        notes: notes.trim() || undefined,
      })
      invalidateRelatedPersonQueries()
      notify.success('학력이 등록되었습니다.')
      onSuccess?.()
      if (keepOpen) {
        // 연속 등록 — 입력값만 비움
        resetFields()
      } else {
        onClose()
      }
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

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void submitEducation(false)
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={
        <ToneTitle tone="#2563eb" icon={<LuGraduationCap size={15} />}>
          {isEditMode ? '학력 수정' : '학력 등록'}
        </ToneTitle>
      }
      subtitle="학교 이름으로 찾고, 목록에 없으면 그 자리에서 등록하세요."
      maxWidth="600px"
    >
      <form onSubmit={handleSubmit} data-soft-fields="">
        <ModalBody>
          <Field>
            <Label>
              학교·교육기관 <Required>*</Required>
            </Label>
            <SchoolPicker
              value={organizationId}
              onChange={setOrganizationId}
              organizations={organizations}
              loading={orgsLoading}
              loadFailed={orgsFailed}
            />
          </Field>

          <TwoCol>
            <Field>
              <Label>학위</Label>
              <TextInput
                type="text"
                value={degree}
                onChange={(event) => setDegree(event.target.value)}
                placeholder="예: 학사, 석사, 박사"
                maxLength={50}
              />
            </Field>
            <Field>
              <Label>상태</Label>
              <TextInput
                type="text"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                placeholder="예: 졸업, 수료, 중퇴, 재학중"
                maxLength={50}
              />
            </Field>
          </TwoCol>

          <TwoCol>
            <Field>
              <Label>전공</Label>
              <TextInput
                type="text"
                value={major}
                onChange={(event) => setMajor(event.target.value)}
                placeholder="예: 물리학"
                maxLength={200}
              />
            </Field>
            <Field>
              <Label>학과</Label>
              <TextInput
                type="text"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                placeholder="예: 물리학과"
                maxLength={200}
              />
            </Field>
          </TwoCol>

          <TwoCol>
            <Field>
              <Label>교육 유형</Label>
              <TextInput
                type="text"
                value={educationType}
                onChange={(event) => setEducationType(event.target.value)}
                placeholder="예: 정규교육, 단기과정"
                maxLength={50}
              />
            </Field>
            <Field>
              <Label>기수</Label>
              <TextInput
                type="number"
                value={classNumber}
                onChange={(event) => setClassNumber(event.target.value)}
                placeholder="예: 50 (육사 50기)"
              />
            </Field>
          </TwoCol>

          <TwoCol key={dateFieldKey}>
            <CareerDateField
              label="입학일"
              value={startDate}
              onChange={setStartDate}
              onErrorChange={setHasStartError}
              hasRangeError={dateRangeInvalid}
            />
            <CareerDateField
              label="졸업일·수료일"
              value={endDate}
              onChange={setEndDate}
              onErrorChange={setHasEndError}
              hasRangeError={dateRangeInvalid}
            />
          </TwoCol>
          {dateRangeInvalid ? (
            <FieldErrorText role="alert">졸업일이 입학일보다 빠릅니다.</FieldErrorText>
          ) : (
            <DateHint>연도만 알면 연도만, 월까지 알면 월까지만 적어도 됩니다.</DateHint>
          )}

          <Field>
            <Label>학번</Label>
            <TextInput
              type="text"
              value={studentNumber}
              onChange={(event) => setStudentNumber(event.target.value)}
              placeholder="예: 2001-12345 (선택)"
              maxLength={50}
            />
          </Field>

          <Field>
            <Label>비고</Label>
            <TextArea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="학력 관련 메모 (선택)"
              rows={3}
            />
          </Field>
        </ModalBody>

        <ModalFooter>
          <Spacer />
          <CancelBtn type="button" onClick={onClose} disabled={submitting}>
            취소
          </CancelBtn>
          {!isEditMode && (
            <ContinueBtn
              type="button"
              onClick={() => void submitEducation(true)}
              disabled={!canSubmit}
            >
              등록 후 계속
            </ContinueBtn>
          )}
          <SaveBtn type="submit" disabled={!canSubmit}>
            {submitting ? '저장 중…' : isEditMode ? '저장' : '등록'}
          </SaveBtn>
        </ModalFooter>
      </form>
    </Modal>
  )
}
