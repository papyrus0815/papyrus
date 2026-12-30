/**
 * 인물 등록 5단계 — 재위·재임. 1~4단계에서 인물을 저장한 **뒤에** 열린다.
 *
 * 재위와 재임은 한 기록(직위 보유, GovernmentPositionTenure)이라 등록 폼도 하나(`TenureRegisterPanel`)다.
 * 여기서는 '재위로 열기'(군주 칭호 우선·왕호 칸)와 '재임으로 열기'만 나누고, 방금 만든 인물의
 * 기록을 목록으로 보여 준다. 패널이 저장하면 `person-tenures` 캐시를 무효화하므로 목록은 저절로 갱신된다.
 *
 * 국가는 인물의 주 국적으로 미리 채운다 — 재위는 대개 역사 국가(포르투갈 왕국)라 역사 국적이 있으면 그것을.
 *
 * 인물을 AI 초안으로 채웠다면 초안의 재위·재임 후보를 'AI 제안'으로 먼저 보여 준다. 직위·국가·시작 연도가
 * 다 맞춰진 후보는 [추가]로 바로 저장하고, 모자라거나 고치고 싶으면 재임 패널을 후보 값으로 채워 연다.
 */
import { useMemo, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { FiBriefcase, FiCheck, FiEdit2, FiPlus, FiZap } from 'react-icons/fi'
import { LuCrown } from 'react-icons/lu'
import styled from 'styled-components'

import type {
  PersonFormAssistTenure,
  TenureFormAssistResponse,
} from '@/shared/api/ai-copilot'
import { personKeys } from '@/entities/person/query-keys'
import { personCareerApi } from '@/shared/api/person-career'
import { getPersonDetailById } from '@/shared/api/persons-detail'
import { getApiErrorMessage } from '@/shared/lib/get-api-error-message'
import {
  aiTenureBlockerText,
  aiTenureBlockers,
  aiTenureMatchesRow,
  aiTenurePolityLabel,
  aiTenurePositionTitle,
  aiTenureTitle,
  buildTenureCreateFromAiSuggestion,
  formatAiTenurePeriod,
  toTenureAssistResponse,
} from '@/shared/lib/person-ai-tenure'
import { LIFE_ROW_NARROW, LifeAxisHead, LifeRows, LifeTrack, lifeRowGrid } from '@/shared/ui/life-axis/life-axis'
import {
  type LifeSpan,
  buildLifeAxis,
  lifeBoundsOf,
  spanAgeText,
  toLifePoint,
} from '@/shared/ui/life-axis/life-axis.lib'
import { TenureRegisterPanel } from '@/shared/ui/tenure-register-panel/tenure-register-panel'
import { notify } from '@/shared/ui/toast'

import type { PersonRegisterCreatedSummary } from './person-register-view'
import { FormGroupIcon } from './person-register-view.styles'

/** `/persons/:id/tenures` 행 중 이 화면이 읽는 칸 */
export interface PersonTenureRow {
  id: string
  title?: string | null
  regnalName?: string | null
  isMonarchical?: boolean | null
  ordinal?: number | null
  startEra?: 'BC' | 'AD' | null
  startYear?: number | null
  startMonth?: number | null
  startDay?: number | null
  endEra?: 'BC' | 'AD' | null
  endYear?: number | null
  endMonth?: number | null
  endDay?: number | null
  positionDefinition?: {
    title?: string | null
    isMonarchical?: boolean | null
  } | null
  country?: { name?: string | null; flagEmoji?: string | null } | null
  historicalCountry?: { name?: string | null } | null
}

type TenureKind = 'reign' | 'tenure'

function formatDatePart(
  era: 'BC' | 'AD' | null | undefined,
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
): string | null {
  if (year == null) return null
  const base = `${era === 'BC' ? '기원전 ' : ''}${year}`
  if (month == null) return base
  return day == null ? `${base}.${month}` : `${base}.${month}.${day}`
}

/** '1578.8.28 – 1580.1.31' · '1945 – ' · 시작을 모르면 '? – 1580' */
export function formatTenurePeriod(row: PersonTenureRow): string {
  const start = formatDatePart(
    row.startEra,
    row.startYear,
    row.startMonth,
    row.startDay,
  )
  const end = formatDatePart(row.endEra, row.endYear, row.endMonth, row.endDay)
  if (!start && !end) return '기간 미상'
  return `${start ?? '?'} – ${end ?? ''}`.trimEnd()
}

export function isReignRow(row: PersonTenureRow): boolean {
  return Boolean(row.isMonarchical ?? row.positionDefinition?.isMonarchical)
}

/** 표시 제목 — 재위면 왕호(루이 14세), 없으면 직함(국왕·대통령) */
export function tenureRowTitle(row: PersonTenureRow): string {
  const positionTitle =
    row.title?.trim() || row.positionDefinition?.title?.trim() || '직위'
  if (row.regnalName?.trim()) return row.regnalName.trim()
  return row.ordinal ? `제${row.ordinal}대 ${positionTitle}` : positionTitle
}

const rowSpan = (row: PersonTenureRow): LifeSpan => ({
  start: toLifePoint(row.startEra, row.startYear, row.startMonth, row.startDay),
  end: toLifePoint(row.endEra, row.endYear, row.endMonth, row.endDay),
})

/** 생애 순 — 이른 것부터, 시작을 모르면 끝으로, 아무것도 모르면 맨 뒤 */
export function sortTenuresByLife(rows: ReadonlyArray<PersonTenureRow>): PersonTenureRow[] {
  const keyOf = (row: PersonTenureRow) => {
    const { start, end } = rowSpan(row)
    return start?.value ?? end?.value ?? Number.MAX_SAFE_INTEGER
  }
  return [...rows].sort((left, right) => keyOf(left) - keyOf(right))
}

export function PersonTenureStep({
  person,
  variant = 'created',
}: {
  person: PersonRegisterCreatedSummary
  /**
   * created = 신규 등록 직후(등록 완료 안내), edit = 인물 수정 모달(기록이 바로 저장된다는 안내).
   * 수정 모달은 폼의 주 국적을 모르므로 국가는 비워 두고, 재임 패널의 '인물 소속 국가' 빠른 선택에 맡긴다.
   */
  variant?: 'created' | 'edit'
}) {
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<{
    kind: TenureKind
    tenureId: string | null
    /** AI 후보로 채워 열 때 — 국가도 후보 값으로 */
    aiDraft?: {
      prompt: string
      suggestion: PersonFormAssistTenure
      response: TenureFormAssistResponse
    }
  } | null>(null)
  const [addingIndex, setAddingIndex] = useState<number | null>(null)
  // 수정 모달에서도 1단계에 AI 초안을 적용했으면 그 후보를 보여 준다(이미 있는 기록은 '추가됨')
  const aiSuggestions = person.aiTenures ?? []

  const { data: tenures = [], isLoading } = useQuery({
    queryKey: ['person-tenures', person.id],
    queryFn: () =>
      personCareerApi.getTenuresByPersonId(person.id) as Promise<
        PersonTenureRow[]
      >,
  })

  // 생애 축의 양 끝 — 6단계(학력·경력)와 같은 상세 캐시를 읽는다
  const { data: detail } = useQuery({
    queryKey: personKeys.detailFull(person.id),
    queryFn: () => getPersonDetailById(person.id),
  })
  const life = useMemo(() => lifeBoundsOf(detail), [detail])
  const rows = useMemo(() => sortTenuresByLife(tenures), [tenures])
  const spans = useMemo(() => rows.map(rowSpan), [rows])
  const axis = useMemo(() => buildLifeAxis(life, spans), [life, spans])

  const openPanel = (kind: TenureKind, tenureId: string | null = null) =>
    setPanel({ kind, tenureId })

  const openPanelWithSuggestion = (suggestion: PersonFormAssistTenure) => {
    const response = toTenureAssistResponse(suggestion)
    setPanel({
      kind: response.isMonarchical ? 'reign' : 'tenure',
      tenureId: null,
      aiDraft: {
        prompt: `${person.displayName} ${aiTenureTitle(suggestion)}`,
        suggestion,
        response,
      },
    })
  }

  const addSuggestion = async (
    suggestion: PersonFormAssistTenure,
    index: number,
  ) => {
    const payload = buildTenureCreateFromAiSuggestion(person.id, suggestion)
    if (!payload || addingIndex !== null) return
    setAddingIndex(index)
    try {
      await personCareerApi.addGovernmentPositionTenure(payload)
      await queryClient.invalidateQueries({
        queryKey: ['person-tenures', person.id],
      })
      notify.success(`‘${aiTenureTitle(suggestion)}’ 기록을 추가했습니다.`)
    } catch (error) {
      notify.error(
        getApiErrorMessage(error, '재위·재임 기록을 추가하지 못했습니다.'),
      )
    } finally {
      setAddingIndex(null)
    }
  }

  /** 패널을 AI 후보로 열면 국가도 후보 값 — 후보가 국가를 못 맞췄으면 비워 두고 고르게 한다 */
  const panelDraft = panel?.aiDraft ?? null
  const panelInitialCountryId = panel?.tenureId
    ? undefined
    : panelDraft
      ? (panelDraft.response.matchedCountryId ?? undefined)
      : person.countryId || undefined
  const panelInitialHistoricalCountryId = panel?.tenureId
    ? undefined
    : panelDraft
      ? (panelDraft.response.matchedHistoricalCountryId ?? undefined)
      : person.historicalCountryId || undefined

  return (
    <StepRoot
      data-testid="person-tenure-step"
      aria-labelledby="person-tenure-step-heading"
    >
      <StepTopBar>
        <StepTitleRow>
          <FormGroupIcon $tone="#ca8a04" aria-hidden="true">
            <LuCrown />
          </FormGroupIcon>
          <StepHeading id="person-tenure-step-heading">재위 · 재임</StepHeading>
          {variant === 'created' && <OptionalPill>선택 사항</OptionalPill>}
        </StepTitleRow>
      </StepTopBar>

      {variant === 'created' ? (
        <CreatedBanner role="status">
          <CreatedCheck aria-hidden="true">
            <FiCheck size={13} />
          </CreatedCheck>
          <span>
            <strong>{person.displayName}</strong>을(를) 등록했습니다. 군주로
            다스렸거나 공직을 맡았다면 이어서 기록하세요. 없으면 건너뛰어도
            됩니다.
          </span>
        </CreatedBanner>
      ) : (
        <EditNote>
          재위·재임은 추가하거나 고칠 때마다 <strong>바로 저장</strong>됩니다.
          앞 단계에서 고친 인물 정보는 <strong>수정 완료</strong>로 따로
          저장하세요.
        </EditNote>
      )}

      {aiSuggestions.length > 0 && (
        <ListSection aria-label="AI가 찾은 재위·재임 후보">
          <ListHeading>
            <AiMark aria-hidden="true">
              <FiZap size={13} />
            </AiMark>
            AI가 찾은 후보
            <ListCount>{aiSuggestions.length}</ListCount>
          </ListHeading>
          <AiHint>
            인물 초안에서 나온 기록입니다. 직위·국가·시작 연도가 맞춰진 후보는
            바로 추가하고, 나머지는 확인 창에서 고쳐서 추가하세요.
          </AiHint>
          <TenureList>
            {aiSuggestions.map((suggestion, index) => {
              const reign = suggestion.isMonarchical
              const title = aiTenureTitle(suggestion)
              const positionTitle = aiTenurePositionTitle(suggestion)
              const blockers = aiTenureBlockers(suggestion)
              const added = tenures.some((row) =>
                aiTenureMatchesRow(suggestion, row),
              )
              const adding = addingIndex === index
              return (
                <TenureItem
                  key={`${positionTitle}-${suggestion.start.year ?? 'x'}-${index}`}
                >
                  <KindTag $reign={reign}>{reign ? '재위' : '재임'}</KindTag>
                  <TenureMain>
                    <TenureTitle>{title}</TenureTitle>
                    <TenureMeta>
                      {[
                        aiTenurePolityLabel(suggestion),
                        positionTitle !== title ? positionTitle : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {blockers.length > 0 && !added && (
                        <BlockerText>
                          {' '}
                          · {aiTenureBlockerText(blockers)}
                        </BlockerText>
                      )}
                    </TenureMeta>
                  </TenureMain>
                  <TenurePeriod>
                    {formatAiTenurePeriod(suggestion)}
                  </TenurePeriod>
                  {added ? (
                    <AddedMark>
                      <FiCheck size={13} aria-hidden="true" />
                      추가됨
                    </AddedMark>
                  ) : (
                    <SuggestionActions>
                      <TextActionBtn
                        type="button"
                        onClick={() => openPanelWithSuggestion(suggestion)}
                        disabled={adding}
                      >
                        {blockers.length > 0 ? '확인 후 추가' : '고쳐서'}
                      </TextActionBtn>
                      {blockers.length === 0 && (
                        <AddSuggestionBtn
                          type="button"
                          onClick={() => void addSuggestion(suggestion, index)}
                          disabled={addingIndex !== null}
                          aria-label={`${title} 추가`}
                        >
                          <FiPlus size={13} aria-hidden="true" />
                          {adding ? '추가 중…' : '추가'}
                        </AddSuggestionBtn>
                      )}
                    </SuggestionActions>
                  )}
                </TenureItem>
              )
            })}
          </TenureList>
        </ListSection>
      )}

      <ListSection aria-label="등록한 재위·재임">
        <ListHeading>
          생애 위의 재위·재임
          {tenures.length > 0 && <ListCount>{tenures.length}</ListCount>}
          {/* 기록이 많으면 아래 추가 카드가 화면 밖으로 밀린다 */}
          {tenures.length >= 5 && (
            <HeadActions>
              <TextActionBtn type="button" onClick={() => openPanel('reign')}>
                + 재위
              </TextActionBtn>
              <TextActionBtn type="button" onClick={() => openPanel('tenure')}>
                + 재임
              </TextActionBtn>
            </HeadActions>
          )}
        </ListHeading>
        {isLoading ? (
          <EmptyText>불러오는 중…</EmptyText>
        ) : (
          <LifeRows>
            {axis && (
              <AxisRow>
                <LifeAxisHead axis={axis} spans={spans} />
              </AxisRow>
            )}
            {rows.length === 0 && (
              <AxisHint>재위나 재임을 더하면 이 생애 위에 구간으로 놓입니다.</AxisHint>
            )}
            <TenureList>
            {rows.map((row, index) => {
              const reign = isReignRow(row)
              const polity =
                row.historicalCountry?.name ?? row.country?.name ?? null
              const positionTitle =
                row.title?.trim() || row.positionDefinition?.title?.trim()
              const title = tenureRowTitle(row)
              const ageText = spanAgeText(life, spans[index], reign ? '즉위' : '취임')
              return (
                <LifeItem key={row.id}>
                  <TenureMain>
                    <TenureTitle>{title}</TenureTitle>
                    <TenureMeta>
                      {[
                        reign ? '재위' : '재임',
                        polity,
                        positionTitle && positionTitle !== title
                          ? positionTitle
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </TenureMeta>
                  </TenureMain>
                  <TrackCell>
                    <LifeTrack axis={axis} span={spans[index]} strong={reign} />
                  </TrackCell>
                  <PeriodCell>
                    <span>{formatTenurePeriod(row)}</span>
                    {ageText && <small>{ageText}</small>}
                  </PeriodCell>
                  <EditBtn
                    type="button"
                    aria-label={`${title} 수정`}
                    title="수정"
                    onClick={() =>
                      openPanel(reign ? 'reign' : 'tenure', row.id)
                    }
                  >
                    <FiEdit2 size={14} />
                  </EditBtn>
                </LifeItem>
              )
            })}
            </TenureList>
          </LifeRows>
        )}
      </ListSection>

      <KindGrid>
        <KindCard
          type="button"
          style={
            {
              '--cat-rgb': '180, 83, 9',
              '--cat-text': '#92400e',
              '--cat-text-dark': '#fcd34d',
            } as React.CSSProperties
          }
          onClick={() => openPanel('reign')}
        >
          <span className="card-top">
            <span className="icon-wrap">
              <LuCrown size={18} />
            </span>
            <strong>재위 추가</strong>
            <span className="add-mark" aria-hidden="true">
              <FiPlus size={16} />
            </span>
          </span>
          <span className="card-sub">
            국왕·황제·술탄·교황처럼 군주로 다스린 기간
          </span>
          <span className="card-example">
            왕호(루이 14세) · 왕조 내 대수 · 즉위 경위
          </span>
        </KindCard>
        <KindCard
          type="button"
          style={
            {
              '--cat-rgb': '37, 99, 235',
              '--cat-text': '#1d4ed8',
              '--cat-text-dark': '#93c5fd',
            } as React.CSSProperties
          }
          onClick={() => openPanel('tenure')}
        >
          <span className="card-top">
            <span className="icon-wrap">
              <FiBriefcase size={17} />
            </span>
            <strong>재임 추가</strong>
            <span className="add-mark" aria-hidden="true">
              <FiPlus size={16} />
            </span>
          </span>
          <span className="card-sub">
            대통령·총리·장관·의원·지휘관처럼 공직을 맡은 기간
          </span>
          <span className="card-example">
            대수 · 소속 행정부·부처 · 정당 · 취임 방식
          </span>
        </KindCard>
      </KindGrid>

      <TenureRegisterPanel
        personId={person.id}
        open={panel !== null}
        tenureId={panel?.tenureId ?? null}
        defaultMonarchical={panel?.kind === 'reign'}
        initialCountryId={panelInitialCountryId}
        initialHistoricalCountryId={panelInitialHistoricalCountryId}
        initialAiDraft={
          panelDraft
            ? { prompt: panelDraft.prompt, response: panelDraft.response }
            : null
        }
        onClose={() => setPanel(null)}
        onSuccess={() => setPanel(null)}
      />
    </StepRoot>
  )
}

const StepRoot = styled.section`
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 910px;
  margin: 0 auto;
  padding: 0 0 24px;
`

const StepTopBar = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
`

const StepTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
  min-width: 0;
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

const CreatedBanner = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 16px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.28)'
        : 'rgba(16, 185, 129, 0.24)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(16, 185, 129, 0.1)'
      : 'rgba(16, 185, 129, 0.06)'};
  font-size: 13.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

/** 수정 모달 안내 — 완료 배너(초록)와 달리 무채색 */
const EditNote = styled.p`
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  margin: 0;
  padding: 11px 14px;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const CreatedCheck = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  flex-shrink: 0;
  background: #10b981;
  color: #ffffff;
`

const KindGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`

/** 사건 등록 분야 카드(ScenarioDomainCard)와 같은 문법 — 색은 `--cat-rgb`·`--cat-text` */
const KindCard = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  outline: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background 140ms ease;

  .card-top {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;

    strong {
      flex: 1;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: -0.015em;
      color: ${({ theme }) => theme.colors.text.primary};
    }
  }

  .icon-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    flex-shrink: 0;
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.24 : 0.11})`};
    color: ${({ theme }) =>
      theme.mode === 'dark' ? 'var(--cat-text-dark, var(--cat-text))' : 'var(--cat-text)'};
  }

  .add-mark {
    display: inline-flex;
    color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'var(--cat-text-dark, rgb(var(--cat-rgb)))'
        : 'rgb(var(--cat-rgb))'};
    opacity: 0.6;
    transition: opacity 140ms ease, transform 140ms ease;
  }

  .card-sub {
    font-size: 13px;
    line-height: 1.5;
    color: ${({ theme }) => theme.colors.text.secondary};
    word-break: keep-all;
  }

  .card-example {
    width: 100%;
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    word-break: keep-all;
  }

  &:hover,
  &:focus-visible {
    border-color: rgba(var(--cat-rgb), 0.62);
    background: ${({ theme }) =>
      `rgba(var(--cat-rgb), ${theme.mode === 'dark' ? 0.1 : 0.038})`};

    .add-mark {
      opacity: 1;
      transform: scale(1.08);
    }
  }
`

const ListSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const ListHeading = styled.h3`
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 14px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeadActions = styled.span`
  display: inline-flex;
  margin-left: auto;
`

const ListCount = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.24)'
      : 'rgba(128, 128, 128, 0.12)'};
`

const EmptyText = styled.p`
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
  margin: 0;
  padding: 18px 16px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-align: center;
`

const TenureList = styled.ul`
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

const TenureItem = styled.li`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const KindTag = styled.span<{ $reign: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ $reign, theme }) =>
    $reign
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#92400e'
      : theme.mode === 'dark'
        ? '#e8e8e8' : '#171717'};
  background: ${({ $reign, theme }) =>
    $reign
      ? `rgba(180, 83, 9, ${theme.mode === 'dark' ? 0.22 : 0.1})`
      : `rgba(37, 99, 235, ${theme.mode === 'dark' ? 0.22 : 0.1})`};
`

const AxisRow = styled.div`
  ${lifeRowGrid}
  padding: 4px 14px 12px;
`

const AxisHint = styled.p`
  margin: 0;
  padding: 0 14px 4px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LifeItem = styled.li`
  ${lifeRowGrid}
  padding: 11px 14px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }
  ${LIFE_ROW_NARROW} {
    & > button {
      grid-area: 1 / 2;
    }
  }
`

const TrackCell = styled.div`
  min-width: 0;

  ${LIFE_ROW_NARROW} {
    grid-column: 1 / -1;
  }
`

const PeriodCell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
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

const TenureMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
`

const TenureTitle = styled.span`
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const TenureMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const TenurePeriod = styled.span`
  flex-shrink: 0;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const EditBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.default};
    outline: none;
  }
`

const AiMark = styled.span`
  display: inline-flex;
  color: ${({ theme }) => theme.colors.text.primary};
`

const AiHint = styled.p`
  margin: -4px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
  word-break: keep-all;
`

const BlockerText = styled.span`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

const SuggestionActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const TextActionBtn = styled.button`
  height: 30px;
  padding: 0 8px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    outline: none;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const AddSuggestionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const AddedMark = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
`
