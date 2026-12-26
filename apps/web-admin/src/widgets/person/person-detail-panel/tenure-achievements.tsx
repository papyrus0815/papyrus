/**
 * 재임·재위 카드 안에서 업적·한일을 열람/추가/수정/삭제하는 인라인 타임라인 섹션.
 *
 * - 백엔드는 인물 상세(`GET /persons/:id/detail`)의 각 재임·재위에 achievements를 함께 내려줌.
 * - 등록·수정·삭제는 재임(tenure) / 재위(reign)에 따라 다른 엔드포인트를 호출 (personCareerApi).
 * - 변경 후에는 onChanged()로 부모가 상세 쿼리를 무효화해 최신 목록을 다시 받게 함.
 * - accent 색은 부모 카드(재임=인디고 / 재위=틸)와 연동.
 */
import { useState } from 'react'

import { AnimatePresence, motion } from 'framer-motion'
import styled from 'styled-components'
import {
  FiAward,
  FiCalendar,
  FiChevronRight,
  FiEdit2,
  FiEyeOff,
  FiLink,
  FiPlus,
  FiTrash2,
  FiX,
} from 'react-icons/fi'

import { personCareerApi } from '@/shared/api/person-career'
import type { RecordEventSuggestion } from '@/shared/api/person-event-links'
import { confirm } from '@/shared/ui/confirm-dialog'
import { EventPickerModal } from '@/shared/ui/event-picker-modal/event-picker-modal'
import { notify } from '@/shared/ui/toast'

import {
  compareTenureAchievementsByOrder,
  formatIsoDateKo,
  isoDateSortKey,
} from './helpers'
import {
  AchievementAddBtn,
  AchievementCancelBtn,
  AchievementCheckboxRow,
  AchievementChevron,
  AchievementCount,
  AchievementDateChip,
  AchievementDateField,
  AchievementEmpty,
  AchievementEmptyAdd,
  AchievementEventBadge,
  AchievementForm,
  AchievementFormActions,
  AchievementFormRow,
  AchievementHeaderRow,
  AchievementHiddenBadge,
  AchievementIconBtn,
  AchievementLinkBtn,
  AchievementLinkClearBtn,
  AchievementLinkLabel,
  AchievementLinkedChip,
  AchievementNode,
  AchievementRowActions,
  AchievementRowDesc,
  AchievementRowMain,
  AchievementRowMeta,
  AchievementRowTitle,
  AchievementSaveBtn,
  AchievementSection,
  AchievementTextarea,
  AchievementTimeline,
  AchievementTitleInput,
  AchievementToggle,
} from './person-detail-panel.styles'

export interface TenureAchievementItem {
  id: string
  title?: string | null
  description?: string | null
  startDate?: string | null
  endDate?: string | null
  orderNum?: number | null
  showOnEventsPage?: boolean | null
  eventId?: string | null
  event?: { id: string; title?: string | null; deletedAt?: string | null } | null
}

/** 폼에서 선택된 연결 사건 (id + 표시용 제목) */
interface LinkedEventRef {
  id: string
  title: string
}

interface TenureAchievementsProps {
  hostId: string
  hostKind: 'tenure' | 'reign'
  achievements: TenureAchievementItem[]
  /**
   * '이 기간의 사건' 제안 — 기간이 겹치고 그 나라(또는 이 인물)가 참여한 사건. 누르면 그 사건에
   * 연결된 업적으로 바로 추가된다. 업적·즉위 사건으로 이미 이은 것은 서버가 뺀다.
   */
  suggestions?: RecordEventSuggestion[]
  /** 읽기 전용 모드(모달 임베드) — 추가·수정·삭제 컨트롤 숨김 */
  readOnly?: boolean
  /** 연결 사건 배지 클릭 → 사건 미리보기 모달 */
  onEventClick?: (eventId: string) => void
  /** 변경 후 부모가 상세 쿼리를 무효화하도록 알림 */
  onChanged: () => void
  onPlayClick?: () => void
}

/** ISO → input[type=date] 값(YYYY-MM-DD, BC는 -YYYY-MM-DD 11자 보존) */
const toDateInput = (iso: string | null | undefined): string => {
  if (!iso) return ''
  return iso.startsWith('-') ? iso.slice(0, 11) : iso.slice(0, 10)
}

const collapseVariants = {
  hidden: { opacity: 0, height: 0 },
  visible: { opacity: 1, height: 'auto' },
}

export function TenureAchievements({
  hostId,
  hostKind,
  achievements,
  suggestions = [],
  readOnly = false,
  onEventClick,
  onChanged,
  onPlayClick,
}: TenureAchievementsProps) {
  const list = [...(achievements ?? [])].sort(compareTenureAchievementsByOrder)

  const [expanded, setExpanded] = useState(
    () => list.length > 0 && list.length <= 3,
  )
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [showOnEventsPage, setShowOnEventsPage] = useState(true)
  const [linkedEvent, setLinkedEvent] = useState<LinkedEventRef | null>(null)
  const [eventPickerOpen, setEventPickerOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const [addingSuggestionId, setAddingSuggestionId] = useState<string | null>(null)

  /**
   * 제안 사건 → 업적 한 번에 추가(제목·연결 사건·시작일). 업적 날짜는 DATETIME이라 서기
   * 1000년 이후만 채운다(그 전·기원전은 저장 시 연도가 뒤틀린다).
   */
  const addFromSuggestion = async (suggestion: RecordEventSuggestion) => {
    onPlayClick?.()
    setAddingSuggestionId(suggestion.id)
    const pad = (value: number, width: number) => String(value).padStart(width, '0')
    const startDate =
      suggestion.year != null && suggestion.year >= 1000
        ? suggestion.startYear != null
          ? `${pad(suggestion.startYear, 4)}-${pad(suggestion.startMonth ?? 1, 2)}-${pad(suggestion.startDay ?? 1, 2)}`
          : suggestion.startDate?.slice(0, 10)
        : undefined
    const dto = {
      title: suggestion.title,
      eventId: suggestion.id,
      startDate,
      showOnEventsPage: true,
    }
    try {
      // 재위·재임 업적 모두 재임 업적 — 엔드포인트 하나
      await personCareerApi.createTenureAchievement(hostId, dto)
      notify.success(`'${suggestion.title}'을(를) 업적으로 추가했습니다.`)
      setExpanded(true)
      onChanged()
    } catch (error) {
      notify.error(error instanceof Error ? error.message : '추가하지 못했습니다.')
    } finally {
      setAddingSuggestionId(null)
    }
  }

  /**
   * 사건 제안은 **접어 둔다**. 예전엔 재임 카드마다 펼쳐진 채로 서서, 재임 15건인 인물
   * (조제프 조프르)의 개요가 같은 '이 기간의 사건 — 누르면 업적으로 추가' 목록을 15번
   * 반복했다 — 읽는 지면에 편집 도구가 섞여 카드 하나가 1/3씩 길어졌다. 이제 한 줄
   * ('이 기간의 사건 N건')만 두고, 누르면 그 자리에서 펼친다.
   */
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const suggestionBlock =
    !readOnly && suggestions.length > 0 ? (
      <AchievementSuggestions>
        <AchievementSuggestionsToggle
          type="button"
          aria-expanded={suggestionsOpen}
          onClick={() => setSuggestionsOpen((open) => !open)}
        >
          <FiChevronRight
            size={12}
            aria-hidden="true"
            style={{ transform: suggestionsOpen ? 'rotate(90deg)' : 'none' }}
          />
          이 기간의 사건 {suggestions.length}건
          <AchievementSuggestionsHint>
            {suggestionsOpen ? '누르면 업적으로 추가' : '업적으로 추가할 수 있음'}
          </AchievementSuggestionsHint>
        </AchievementSuggestionsToggle>
        {suggestionsOpen && suggestions.map((suggestion) => (
          <AchievementSuggestionRow
            key={suggestion.id}
            type="button"
            disabled={addingSuggestionId === suggestion.id}
            onClick={() => addFromSuggestion(suggestion)}
            aria-label={`'${suggestion.title}' 업적으로 추가`}
          >
            <FiPlus size={11} aria-hidden="true" />
            <AchievementSuggestionYear>
              {suggestion.year == null
                ? '연도 미상'
                : suggestion.year < 0
                  ? `기원전 ${-suggestion.year}`
                  : suggestion.year}
            </AchievementSuggestionYear>
            <AchievementSuggestionTitle>{suggestion.title}</AchievementSuggestionTitle>
            {suggestion.participated && (
              <AchievementSuggestionBadge title="이 인물이 참여 인물로 연결된 사건">
                참여
              </AchievementSuggestionBadge>
            )}
          </AchievementSuggestionRow>
        ))}
      </AchievementSuggestions>
    ) : null

  const resetForm = () => {
    setFormOpen(false)
    setEditingId(null)
    setTitle('')
    setDescription('')
    setStartDate('')
    setEndDate('')
    setShowOnEventsPage(true)
    setLinkedEvent(null)
    setEventPickerOpen(false)
  }

  const openAddForm = () => {
    onPlayClick?.()
    setEditingId(null)
    setTitle('')
    setDescription('')
    setStartDate('')
    setEndDate('')
    setShowOnEventsPage(true)
    setLinkedEvent(null)
    setExpanded(true)
    setFormOpen(true)
  }

  const openEditForm = (a: TenureAchievementItem) => {
    onPlayClick?.()
    setEditingId(a.id)
    setTitle(a.title ?? '')
    setDescription(a.description ?? '')
    setStartDate(toDateInput(a.startDate))
    setEndDate(toDateInput(a.endDate))
    setShowOnEventsPage(a.showOnEventsPage ?? true)
    // 삭제된 사건은 배지 표시와 동일하게 무시 — 그대로 저장하면 연결 해제(null)로 내려감
    setLinkedEvent(
      a.eventId && a.event && a.event.deletedAt == null
        ? { id: a.eventId, title: a.event.title ?? '연결된 사건' }
        : null,
    )
    setExpanded(true)
    setFormOpen(true)
  }

  const dateRangeInvalid =
    Boolean(startDate && endDate) &&
    isoDateSortKey(startDate) > isoDateSortKey(endDate)

  const handleSubmit = async () => {
    if (!title.trim()) {
      notify.error('제목을 입력하세요.')
      return
    }
    if (dateRangeInvalid) {
      notify.error('종료일이 시작일보다 빠를 수 없습니다.')
      return
    }
    const baseDto = { title: title.trim(), showOnEventsPage }
    const trimmedDescription = description.trim()
    setSubmitting(true)
    try {
      if (editingId) {
        // 수정은 eventId를 항상 실어 보냄 — 선택 없음(null)이 연결 해제 계약(키 없음=유지)
        // 빈 칸은 null로 보내 기존 값을 비운다(키 없음=유지)
        const dto = {
          ...baseDto,
          description: trimmedDescription || null,
          startDate: startDate || null,
          endDate: endDate || null,
          eventId: linkedEvent?.id ?? null,
        }
        await personCareerApi.updateTenureAchievement(hostId, editingId, dto)
        notify.success('업적이 수정되었습니다.')
      } else {
        const dto = {
          ...baseDto,
          description: trimmedDescription || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          eventId: linkedEvent?.id,
        }
        await personCareerApi.createTenureAchievement(hostId, dto)
        notify.success('업적·한일이 등록되었습니다.')
      }
      resetForm()
      onChanged()
    } catch (err: any) {
      notify.error(
        err?.message ??
          (editingId ? '수정에 실패했습니다.' : '등록에 실패했습니다.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (achievementId: string) => {
    if (deletingId) return // in-flight 삭제 중 재클릭 무시(이중 삭제 방지)
    if (
      !(await confirm({
        title: '삭제 확인',
        message: '이 업적을 삭제하시겠습니까?',
        danger: true,
      }))
    )
      return
    onPlayClick?.()
    setDeletingId(achievementId)
    try {
      await personCareerApi.deleteTenureAchievement(hostId, achievementId)
      if (editingId === achievementId) resetForm()
      notify.success('업적이 삭제되었습니다.')
      onChanged()
    } catch (err: any) {
      notify.error(err?.message ?? '삭제에 실패했습니다.')
    } finally {
      setDeletingId(null)
    }
  }

  // 읽기 전용이며 업적이 하나도 없으면 섹션 자체를 렌더링하지 않음
  if (readOnly && list.length === 0) return null

  /**
   * 0건인데 폼도 안 열렸으면 seam + 헤더(약 34px)를 그리지 않고 한 줄 어포던스만 남긴다.
   * 재임 15행이 전부 0건인 인물에서는 이 빈 헤더가 리스트 세로의 상당량을 먹는다.
   * (openAddForm이 expanded·formOpen을 함께 켜므로 클릭하면 정식 섹션+폼이 열린다)
   */
  if (list.length === 0 && !formOpen) {
    return (
      <>
        {suggestionBlock}
        <AchievementEmptyAdd type="button" onClick={openAddForm} data-hover-reveal>
          <FiPlus size={11} />
          {suggestionBlock ? '업적·한일 직접 추가' : '업적·한일 추가'}
        </AchievementEmptyAdd>
      </>
    )
  }

  return (
    <AchievementSection $kind={hostKind}>
      <AchievementHeaderRow>
        <AchievementToggle
          type="button"
          onClick={() => {
            onPlayClick?.()
            setExpanded((v) => !v)
          }}
          aria-expanded={expanded}
        >
          <AchievementChevron $open={expanded}>
            <FiChevronRight size={13} />
          </AchievementChevron>
          <FiAward className="ach-trophy" size={12} />
          <span>업적·한일</span>
          {list.length > 0 && <AchievementCount>{list.length}</AchievementCount>}
        </AchievementToggle>
        {!readOnly && (
          <AchievementAddBtn type="button" onClick={openAddForm}>
            <FiPlus size={11} />
            추가
          </AchievementAddBtn>
        )}
      </AchievementHeaderRow>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="ach-body"
            variants={collapseVariants}
            initial="hidden"
            animate="visible"
            exit="hidden"
            transition={{ duration: 0.22, ease: 'easeInOut' }}
            style={{ overflow: 'hidden' }}
          >
            {list.length === 0 && !formOpen ? (
              <AchievementEmpty>등록된 업적·한일이 없습니다.</AchievementEmpty>
            ) : (
              <AchievementTimeline>
                {list.map((a) => {
                  const startStr = formatIsoDateKo(a.startDate)
                  const endStr = a.endDate ? formatIsoDateKo(a.endDate) : null
                  const period =
                    startStr || endStr
                      ? `${startStr || '?'}${endStr ? ` – ${endStr}` : ''}`
                      : null
                  const eventDeleted = a.event?.deletedAt != null
                  const hasMeta =
                    !!period ||
                    (!!a.event && !eventDeleted) ||
                    a.showOnEventsPage === false
                  return (
                    <AchievementNode key={a.id}>
                      <AchievementRowMain>
                        <AchievementRowTitle>{a.title}</AchievementRowTitle>
                        {hasMeta && (
                          <AchievementRowMeta>
                            {period && (
                              <AchievementDateChip>
                                <FiCalendar size={9} />
                                {period}
                              </AchievementDateChip>
                            )}
                            {a.event && !eventDeleted && (
                              <AchievementEventBadge
                                as={onEventClick && a.event.id ? 'button' : 'span'}
                                {...(onEventClick && a.event.id
                                  ? {
                                      type: 'button' as const,
                                      onClick: () => {
                                        onPlayClick?.()
                                        onEventClick(a.event!.id)
                                      },
                                    }
                                  : {})}
                                title={a.event.title ?? ''}
                              >
                                <FiLink size={9} />
                                <span>{a.event.title ?? '연결된 사건'}</span>
                              </AchievementEventBadge>
                            )}
                            {a.showOnEventsPage === false && (
                              <AchievementHiddenBadge>
                                <FiEyeOff size={9} />
                                연대표 비표시
                              </AchievementHiddenBadge>
                            )}
                          </AchievementRowMeta>
                        )}
                        {a.description && (
                          <AchievementRowDesc>
                            {a.description}
                          </AchievementRowDesc>
                        )}
                      </AchievementRowMain>
                      {!readOnly && (
                        <AchievementRowActions>
                          <AchievementIconBtn
                            type="button"
                            aria-label={`${a.title} 업적 수정`}
                            onClick={() => openEditForm(a)}
                          >
                            <FiEdit2 size={11} />
                          </AchievementIconBtn>
                          <AchievementIconBtn
                            type="button"
                            aria-label={`${a.title} 업적 삭제`}
                            $danger
                            disabled={deletingId === a.id}
                            onClick={() => handleDelete(a.id)}
                          >
                            <FiTrash2 size={11} />
                          </AchievementIconBtn>
                        </AchievementRowActions>
                      )}
                    </AchievementNode>
                  )
                })}
              </AchievementTimeline>
            )}

            {!formOpen && suggestionBlock}

            {!readOnly && formOpen && (
              <AchievementForm
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && !eventPickerOpen) {
                    e.stopPropagation()
                    resetForm()
                  }
                }}
              >
                <AchievementTitleInput
                  type="text"
                  placeholder="업적 제목 (예: 대동법 시행)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void handleSubmit()
                    }
                  }}
                  maxLength={200}
                  autoFocus
                />
                <AchievementTextarea
                  placeholder="설명 (선택)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <AchievementFormRow>
                  <AchievementDateField>
                    시작
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </AchievementDateField>
                  <AchievementDateField>
                    종료
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </AchievementDateField>
                </AchievementFormRow>
                {dateRangeInvalid && (
                  <AchievementDateError role="alert">
                    종료일이 시작일보다 빠릅니다.
                  </AchievementDateError>
                )}
                <AchievementFormRow>
                  <AchievementLinkLabel>연결 사건</AchievementLinkLabel>
                  {linkedEvent ? (
                    <AchievementLinkedChip title={linkedEvent.title}>
                      <FiLink size={10} />
                      <span>{linkedEvent.title}</span>
                      <AchievementLinkClearBtn
                        type="button"
                        aria-label="사건 연결 해제"
                        onClick={() => setLinkedEvent(null)}
                      >
                        <FiX size={11} />
                      </AchievementLinkClearBtn>
                    </AchievementLinkedChip>
                  ) : (
                    <AchievementLinkBtn
                      type="button"
                      onClick={() => setEventPickerOpen(true)}
                    >
                      <FiLink size={10} />
                      사건 연결
                    </AchievementLinkBtn>
                  )}
                </AchievementFormRow>
                <AchievementCheckboxRow>
                  <input
                    type="checkbox"
                    checked={showOnEventsPage}
                    onChange={(e) => setShowOnEventsPage(e.target.checked)}
                  />
                  연대표(사건 페이지)에 표시
                </AchievementCheckboxRow>
                <AchievementFormActions>
                  <AchievementCancelBtn type="button" onClick={resetForm}>
                    취소
                  </AchievementCancelBtn>
                  <AchievementSaveBtn
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting || dateRangeInvalid}
                  >
                    {submitting ? '저장 중…' : editingId ? '수정' : '등록'}
                  </AchievementSaveBtn>
                </AchievementFormActions>
              </AchievementForm>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {!readOnly && (
        <EventPickerModal
          isOpen={eventPickerOpen}
          onClose={() => setEventPickerOpen(false)}
          onSelect={(picked) => {
            setLinkedEvent(picked)
            setEventPickerOpen(false)
          }}
        />
      )}
    </AchievementSection>
  )
}

// ─── '이 기간의 사건' 제안 ──────────────────────────────────────────────────

const AchievementSuggestions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 6px 0 4px;
`

const AchievementSuggestionsToggle = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  margin-bottom: 2px;
  padding: 2px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  > svg {
    transition: transform 0.15s ease;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
    border-radius: 4px;
  }
`

const AchievementSuggestionsHint = styled.span`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.8;

  &::before {
    content: '· ';
  }
`

const AchievementSuggestionRow = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 5px 8px;
  text-align: left;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  /* 점선 사각형 대신 옅은 바탕 둥근 줄 */
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition:
    background 0.12s ease,
    border-color 0.12s ease,
    color 0.12s ease;

  > svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.primary};
  }

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }
  &:disabled {
    opacity: 0.5;
    cursor: progress;
  }
`

const AchievementSuggestionYear = styled.span`
  flex-shrink: 0;
  min-width: 36px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const AchievementSuggestionTitle = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const AchievementSuggestionBadge = styled.span`
  flex-shrink: 0;
  padding: 1px 6px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.alert.success.fg};
  background: transparent;
  border: 1px solid currentColor;
  border-radius: 999px;
`

const AchievementDateError = styled.p`
  margin: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: #dc2626;
`
