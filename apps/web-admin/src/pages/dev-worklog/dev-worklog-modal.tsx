import { useEffect, useState } from 'react'

import styled from 'styled-components'

import {
  type CreateDevWorklogInput,
  DEV_WORKLOG_CATEGORIES,
  DEV_WORKLOG_STATUSES,
  type DevWorklogCategory,
  type DevWorklogEntry,
  type DevWorklogStatus,
} from '@/shared/api/dev-worklog'
import { Modal, ModalBody, ModalFooter } from '@/shared/ui/modal'

export interface DevWorklogModalProps {
  isOpen: boolean
  initial: DevWorklogEntry | null
  saving: boolean
  onClose: () => void
  onSave: (payload: CreateDevWorklogInput) => void
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function DevWorklogModal({
  isOpen,
  initial,
  saving,
  onClose,
  onSave,
}: DevWorklogModalProps) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayIsoDate)
  const [category, setCategory] = useState<DevWorklogCategory>('EVENT')
  const [status, setStatus] = useState<DevWorklogStatus>('DONE')
  const [summary, setSummary] = useState('')
  const [detailsText, setDetailsText] = useState('')
  const [filesText, setFilesText] = useState('')
  const [commitHash, setCommitHash] = useState('')
  const [authorName, setAuthorName] = useState('')

  useEffect(() => {
    if (!isOpen) return
    if (initial) {
      setTitle(initial.title)
      setDate(initial.date)
      setCategory(initial.category)
      setStatus(initial.status)
      setSummary(initial.summary)
      setDetailsText((initial.details ?? []).join('\n'))
      setFilesText((initial.files ?? []).join('\n'))
      setCommitHash(initial.commit ?? '')
      setAuthorName(initial.author ?? '')
    } else {
      setTitle('')
      setDate(todayIsoDate())
      setCategory('EVENT')
      setStatus('DONE')
      setSummary('')
      setDetailsText('')
      setFilesText('')
      setCommitHash('')
      setAuthorName('Developer')
    }
  }, [isOpen, initial])

  const canSubmit =
    title.trim().length > 0 && summary.trim().length > 0 && !saving

  const handleSubmit = () => {
    if (!canSubmit) return
    const details = detailsText
      .split('\n')
      .map((line) => line.replace(/^[\s\-•*]+/, '').trim())
      .filter(Boolean)
    const files = filesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    onSave({
      date: date.trim() || todayIsoDate(),
      title: title.trim(),
      category,
      status,
      summary: summary.trim(),
      details,
      files,
      commit: commitHash.trim() || null,
      author: authorName.trim() || null,
    })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initial ? '작업 내역 수정' : '새 작업 내역 등록'}
      subtitle="완료한 작업이나 진행 중·예정 백로그를 게시판 정본(dev-worklog.json)에 기록합니다"
      maxWidth="660px"
    >
      <ModalBody>
        <Form
          onSubmit={(submitEvt) => {
            submitEvt.preventDefault()
            handleSubmit()
          }}
        >
          <Field>
            <Label htmlFor="worklog-title">작업 제목</Label>
            <Input
              id="worklog-title"
              value={title}
              maxLength={160}
              placeholder="예: 사건 상세 영토 이전 다각형 지도 및 AI 제안 구현"
              onChange={(changeEvt) => setTitle(changeEvt.target.value)}
            />
          </Field>

          <Row>
            <Field>
              <Label htmlFor="worklog-date">날짜</Label>
              <Input
                id="worklog-date"
                type="date"
                value={date}
                onChange={(changeEvt) => setDate(changeEvt.target.value)}
              />
            </Field>
            <Field>
              <Label htmlFor="worklog-author">작성자 · 에이전트</Label>
              <Input
                id="worklog-author"
                value={authorName}
                maxLength={50}
                placeholder="Antigravity / Claude / Taeyoung"
                onChange={(changeEvt) => setAuthorName(changeEvt.target.value)}
              />
            </Field>
            <Field>
              <Label htmlFor="worklog-commit">커밋 해시 (선택)</Label>
              <Input
                id="worklog-commit"
                value={commitHash}
                maxLength={40}
                placeholder="576a14fb6"
                onChange={(changeEvt) => setCommitHash(changeEvt.target.value)}
              />
            </Field>
          </Row>

          <Field>
            <Label>상태</Label>
            <ChipRow role="radiogroup" aria-label="작업 상태">
              {DEV_WORKLOG_STATUSES.map((statusOption) => (
                <Chip
                  key={statusOption.value}
                  type="button"
                  role="radio"
                  aria-checked={status === statusOption.value}
                  $active={status === statusOption.value}
                  onClick={() => setStatus(statusOption.value)}
                >
                  {statusOption.label}
                </Chip>
              ))}
            </ChipRow>
          </Field>

          <Field>
            <Label>분류 도메인</Label>
            <ChipRow role="radiogroup" aria-label="분류 도메인">
              {DEV_WORKLOG_CATEGORIES.map((catOption) => (
                <Chip
                  key={catOption.value}
                  type="button"
                  role="radio"
                  aria-checked={category === catOption.value}
                  $active={category === catOption.value}
                  onClick={() => setCategory(catOption.value)}
                >
                  {catOption.label}
                </Chip>
              ))}
            </ChipRow>
          </Field>

          <Field>
            <Label htmlFor="worklog-summary">핵심 요약</Label>
            <TextArea
              id="worklog-summary"
              rows={2}
              value={summary}
              maxLength={600}
              placeholder="무엇을 왜 변경·구현했는지 한두 문장으로 요약"
              onChange={(changeEvt) => setSummary(changeEvt.target.value)}
            />
          </Field>

          <Field>
            <Label htmlFor="worklog-details">세부 항목 (줄바꿈으로 구분)</Label>
            <TextArea
              id="worklog-details"
              rows={4}
              value={detailsText}
              placeholder={
                '줄마다 한 항목씩 입력\n예: 모든 사건 유형에 + 영토 이전 진입점 노출\n예: 다각형 자석 스냅 및 구면 면적 자동 계산 추가'
              }
              onChange={(changeEvt) => setDetailsText(changeEvt.target.value)}
            />
          </Field>

          <Field>
            <Label htmlFor="worklog-files">관련 파일 · 모듈 경로 (선택, 줄바꿈 구분)</Label>
            <TextArea
              id="worklog-files"
              rows={2}
              $mono
              value={filesText}
              placeholder="apps/web-admin/src/pages/events/detail/components/detail-territory.tsx"
              onChange={(changeEvt) => setFilesText(changeEvt.target.value)}
            />
          </Field>
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </Form>
      </ModalBody>
      <ModalFooter>
        <FooterBtn type="button" onClick={onClose}>
          취소
        </FooterBtn>
        <FooterBtn
          type="button"
          $primary
          disabled={!canSubmit}
          onClick={handleSubmit}
        >
          {saving ? '저장 중…' : initial ? '수정 저장' : '게시판에 등록'}
        </FooterBtn>
      </ModalFooter>
    </Modal>
  )
}

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 13px;
`

const Row = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
`

const Label = styled.label`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Input = styled.input`
  height: 34px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
`

const TextArea = styled.textarea<{ $mono?: boolean }>`
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-family: ${({ $mono }) =>
    $mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : 'inherit'};
  font-size: ${({ $mono }) => ($mono ? '12px' : '13px')};
  line-height: 1.5;
  resize: vertical;
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.button<{ $active: boolean }>`
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.08)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
`

const FooterBtn = styled.button<{ $primary?: boolean }>`
  height: 34px;
  padding: 0 15px;
  border-radius: 7px;
  border: 1px solid
    ${({ $primary, theme }) =>
      $primary ? theme.colors.text.primary : theme.colors.border.default};
  background: ${({ $primary, theme }) =>
    $primary ? theme.colors.text.primary : 'transparent'};
  color: ${({ $primary, theme }) =>
    $primary ? theme.colors.background : theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
