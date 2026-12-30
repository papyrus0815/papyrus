/**
 * 인물 등록 6단계 — 학력·경력·수상. 인물을 저장한 **뒤에** 열린다(기록은 인물 id가 있어야 한다).
 *
 * 등록·수정 창은 인물 상세와 같은 것(EducationRegisterModal·CareerRegisterModal·AwardRegisterModal)을 쓴다.
 * 목록은 인물 상세 응답(personKeys.detailFull)에서 읽는다 — 세 창이 저장 뒤 그 키를 무효화해 함께 갱신된다.
 * 군 지휘 보직은 경력이 아니라 재임 기록이라, 경력 창의 '군사 보직'은 재임 패널로 넘긴다(상세와 같은 규약).
 */
import { type ReactNode, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { FiCheck, FiEdit2, FiPlus, FiTrash2 } from 'react-icons/fi'
import { LuAward, LuBriefcase, LuGraduationCap } from 'react-icons/lu'
import styled from 'styled-components'

import { invalidatePersonCaches } from '@/entities/person/api'
import { personKeys } from '@/entities/person/query-keys'
import { getApiErrorMessage } from '@/shared/lib/get-api-error-message'
import { personCareerApi } from '@/shared/api/person-career'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { LIFE_ROW_NARROW, LifeAxisHead, LifeRows, LifeTrack, lifeRowGrid } from '@/shared/ui/life-axis/life-axis'
import { buildLifeAxis, lifeBoundsOf, spanAgeText } from '@/shared/ui/life-axis/life-axis.lib'
import { TenureRegisterPanel } from '@/shared/ui/tenure-register-panel/tenure-register-panel'
import { FormGroupIcon } from '@/shared/ui/person-register-modal/person-register-view.styles'
import { AwardRegisterModal } from '@/widgets/person/award-register-modal/award-register-modal'
import { CareerRegisterModal } from '@/widgets/person/career-register-modal/career-register-modal'
import { ToneIcon } from '@/widgets/person/career-form-kit/career-form-kit'
import { EducationRegisterModal } from '@/widgets/person/education-register-modal/education-register-modal'

import {
  type CareerRecordKind,
  type CareerStepSource,
  type CareerStepRow,
  toAwardRows,
  toCareerRows,
  toEducationRows,
} from './career-step-rows'

interface PanelState {
  kind: CareerRecordKind
  row: CareerStepRow | null
}

export function PersonCareerStep({
  person,
  variant = 'created',
}: {
  person: { id: string; displayName: string }
  /** created = 신규 등록 직후, edit = 인물 수정(기록이 바로 저장된다는 안내) */
  variant?: 'created' | 'edit'
}) {
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<PanelState | null>(null)
  const [isMilitaryTenureOpen, setIsMilitaryTenureOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: personKeys.detailFull(person.id),
    queryFn: () => getPersonDetailById(person.id),
  })
  const source = (data ?? {}) as CareerStepSource

  const closePanel = () => setPanel(null)

  const removeRow = async (kind: CareerRecordKind, row: CareerStepRow) => {
    const confirmed = await confirm({
      title: '기록 삭제',
      message: `‘${row.title}’ 기록을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`,
      confirmLabel: '삭제',
      danger: true,
    })
    if (!confirmed) return
    setDeletingId(row.id)
    try {
      if (kind === 'education') await personCareerApi.deleteEducation(row.id)
      else if (kind === 'award') await personCareerApi.deleteAward(row.id)
      else await personCareerApi.deleteCareerByKind(row.careerKind ?? '', row.id)
      invalidatePersonCaches(queryClient, { personId: person.id })
      await queryClient.invalidateQueries({
        queryKey: personKeys.detailFull(person.id),
      })
      notify.success(`‘${row.title}’ 기록을 삭제했습니다.`)
    } catch (error) {
      notify.error(getApiErrorMessage(error, '기록을 삭제하지 못했습니다.'))
    } finally {
      setDeletingId(null)
    }
  }

  const sections: ReadonlyArray<{
    kind: CareerRecordKind
    label: string
    hint: string
    /** 비었을 때 자리에 적히는 물음 */
    question: string
    /** 나이 뒤에 붙는 말 — '7세에 입학' */
    verb: string
    tone: string
    icon: ReactNode
    rows: CareerStepRow[]
  }> = [
    {
      kind: 'education',
      label: '학력',
      hint: '학교·전공·사관학교 기수',
      question: '어디서 배웠나요',
      verb: '입학',
      tone: '#2563eb',
      icon: <LuGraduationCap size={15} />,
      rows: toEducationRows(source.educations),
    },
    {
      kind: 'career',
      label: '경력',
      hint: '기업·군·학계·예술 등에서 일한 기간',
      question: '어디서 일했나요',
      verb: '시작',
      tone: '#b45309',
      icon: <LuBriefcase size={15} />,
      rows: toCareerRows(source.careers),
    },
    {
      kind: 'award',
      label: '수상·훈장',
      hint: '훈장·포장·상',
      question: '무엇을 받았나요',
      verb: '받음',
      tone: '#ca8a04',
      icon: <LuAward size={15} />,
      rows: toAwardRows(source.awards),
    },
  ]
  const life = lifeBoundsOf(data)
  const spans = sections.flatMap((section) => section.rows.map((row) => row.span))
  const axis = buildLifeAxis(life, spans)

  return (
    <StepRoot
      data-testid="person-career-step"
      aria-labelledby="person-career-step-heading"
    >
      <StepTopBar>
        <FormGroupIcon $tone="#2563eb" aria-hidden="true">
          <LuGraduationCap />
        </FormGroupIcon>
        <StepHeading id="person-career-step-heading">학력 · 경력</StepHeading>
        {variant === 'created' && <OptionalPill>선택 사항</OptionalPill>}
      </StepTopBar>

      <StepNote>
        {variant === 'created' ? (
          <>
            <FiCheck size={13} aria-hidden="true" />
            <span>
              <strong>{person.displayName}</strong>의 학력·경력·수상을 이어서
              기록하세요. 왕위나 공직은 재위·재임 단계에 적습니다. 없으면 비워
              두어도 됩니다.
            </span>
          </>
        ) : (
          <span>
            학력·경력·수상은 추가하거나 고칠 때마다 <strong>바로 저장</strong>
            됩니다. 왕위나 공직은 재위·재임 단계에 적습니다.
          </span>
        )}
      </StepNote>

      {isError && (
        <ErrorNote role="alert">
          <span>기록을 불러오지 못했습니다.</span>
          <TextBtn type="button" onClick={() => void refetch()}>
            다시 시도
          </TextBtn>
        </ErrorNote>
      )}

      <Rows>
      {axis && (
        <AxisRow>
          <LifeAxisHead axis={axis} spans={spans} />
        </AxisRow>
      )}
      {sections.map((section) => (
        <RecordSection key={section.kind} aria-label={section.label}>
          <SectionHead>
            <ToneIcon $tone={section.tone} $size={28} aria-hidden="true">
              {section.icon}
            </ToneIcon>
            <SectionTitle>
              {section.label}
              {section.rows.length > 0 && (
                <SectionCount>{section.rows.length}</SectionCount>
              )}
            </SectionTitle>
            <SectionHint>{section.hint}</SectionHint>
            {section.rows.length > 0 && (
              <AddBtn
                type="button"
                aria-label={`${section.label} 추가`}
                onClick={() => setPanel({ kind: section.kind, row: null })}
              >
                <FiPlus size={13} aria-hidden="true" />
                추가
              </AddBtn>
            )}
          </SectionHead>
          {section.rows.length === 0 ? (
            !isError &&
            (
              isLoading ? (
                <EmptyText>불러오는 중…</EmptyText>
              ) : (
                /* 빈 자리가 곧 추가 단추 */
                <EmptySeat
                  type="button"
                  aria-label={`${section.label} 추가`}
                  onClick={() => setPanel({ kind: section.kind, row: null })}
                >
                  <FiPlus size={14} aria-hidden="true" />
                  {section.question}
                </EmptySeat>
              )
            )
          ) : (
            <RecordList>
              {section.rows.map((row) => (
                <RecordItem key={row.id}>
                  <RecordMain>
                    <RecordTitle>{row.title}</RecordTitle>
                    {row.meta && <RecordMeta>{row.meta}</RecordMeta>}
                  </RecordMain>
                  <TrackCell>
                    <LifeTrack axis={axis} span={row.span} marker={section.icon} />
                  </TrackCell>
                  <RecordPeriod>
                    <span>{row.period || '연도 미상'}</span>
                    <small>{spanAgeText(life, row.span, section.verb)}</small>
                  </RecordPeriod>
                  <RowActions>
                    <IconBtn
                      type="button"
                      aria-label={`${row.title} 수정`}
                      onClick={() => setPanel({ kind: section.kind, row })}
                    >
                      <FiEdit2 size={14} />
                    </IconBtn>
                    <IconBtn
                      type="button"
                      aria-label={`${row.title} 삭제`}
                      disabled={deletingId !== null}
                      onClick={() => void removeRow(section.kind, row)}
                    >
                      <FiTrash2 size={14} />
                    </IconBtn>
                  </RowActions>
                </RecordItem>
              ))}
            </RecordList>
          )}
        </RecordSection>
      ))}
      </Rows>

      <EducationRegisterModal
        open={panel?.kind === 'education'}
        personId={person.id}
        initialEducation={panel?.kind === 'education' ? panel.row?.education : null}
        onClose={closePanel}
      />
      <CareerRegisterModal
        open={panel?.kind === 'career'}
        personId={person.id}
        initialCareer={panel?.kind === 'career' ? panel.row?.career : null}
        onClose={closePanel}
        onSwitchToMilitaryTenure={() => {
          closePanel()
          setIsMilitaryTenureOpen(true)
        }}
      />
      <AwardRegisterModal
        open={panel?.kind === 'award'}
        personId={person.id}
        initialAward={panel?.kind === 'award' ? panel.row?.award : null}
        onClose={closePanel}
      />
      <TenureRegisterPanel
        personId={person.id}
        open={isMilitaryTenureOpen}
        initialPositionType="MILITARY_COMMANDER"
        onClose={() => setIsMilitaryTenureOpen(false)}
        onSuccess={() => setIsMilitaryTenureOpen(false)}
      />
    </StepRoot>
  )
}

const StepRoot = styled.section`
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 910px;
  margin: 0 auto;
  padding: 0 0 24px;
`

const StepTopBar = styled.header`
  display: flex;
  align-items: center;
  gap: 9px;
`

const StepHeading = styled.h2`
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

const OptionalPill = styled.span`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(0, 0, 0, 0.05)'};
`

const StepNote = styled.p`
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 11px 14px;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;

  svg {
    flex-shrink: 0;
    margin-top: 4px;
  }

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const ErrorNote = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.alert.danger.fg};
`

const Rows = styled(LifeRows)`
  --life-actions: 60px;
  display: flex;
  flex-direction: column;
  gap: 20px;
`

const AxisRow = styled.div`
  ${lifeRowGrid}
  padding: 4px 8px 0 14px;
`

const RecordSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const SectionHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

const SectionTitle = styled.h3`
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
  margin: 0;
  font-size: 14px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SectionCount = styled.span`
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SectionHint = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  flex-shrink: 0;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.055)'};

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(15, 23, 42, 0.09)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const AddBtn = styled(TextBtn)``

const EmptyText = styled.p`
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  margin: 0;
  padding: 14px 16px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-align: center;
`

/** 비어 있는 자리 — 점선 칸 전체가 추가 단추다 */
const EmptySeat = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 48px;
  border: 1px dashed ${({ theme }) => theme.colors.border.dark};
  border-radius: 14px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 13px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

const RecordList = styled.ul`
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: hidden;
`

const RecordItem = styled.li`
  ${lifeRowGrid}
  padding: 10px 8px 10px 14px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const TrackCell = styled.div`
  min-width: 0;

  ${LIFE_ROW_NARROW} {
    grid-column: 1 / -1;
  }
`

const RecordMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
`

const RecordTitle = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const RecordMeta = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RecordPeriod = styled.span`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 12.5px;
  text-align: right;
  word-break: keep-all;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};

  small {
    font-size: 11.5px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  ${LIFE_ROW_NARROW} {
    grid-column: 1 / -1;
    flex-direction: row;
    justify-content: space-between;
    align-items: baseline;
  }
`

const RowActions = styled.span`
  display: inline-flex;
  flex-shrink: 0;

  ${LIFE_ROW_NARROW} {
    grid-area: 1 / 2;
  }
`

const IconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: -2px;
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
`
