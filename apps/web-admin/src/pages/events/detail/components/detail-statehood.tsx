/**
 * 국가 성립·소멸 — "이 사건으로 무엇에서 무엇이 되었나".
 *
 * 참여국 역할이 '건국'(FOUNDED)·'멸망'(DISSOLVED)인 나라마다 한 줄. 사건 지면은 이 나라의 이름만
 * 보여주고 있었는데, 전신·후신(계승 관계)·세운 쪽·초대/마지막 통치자는 국가 쪽에 이미 다 있다
 * (docs/event-category-features-review.md §3 건국/멸망). 그래서 이 섹션은 **새로 저장하는 것이
 * 없다** — 국가 상세의 건국·멸망 카드가 쓰는 요약 API(founding-summary)를 같은 캐시 키로 읽는다.
 *
 * 카테고리와 무관하게 역할이 있으면 보인다(정치 사건에도 '건국' 역할이 있다). 다만 건국/멸망
 * 사건인데 역할이 하나도 없으면, 그 사건의 핵심이 비어 있다는 뜻이라 지정 안내를 띄운다.
 *
 * 국가 기록의 건국·멸망 연도와 사건 연도가 어긋나면 작게 알린다 — 시드 오류를 사건을 읽다가
 * 발견하게 하려는 것이다(고치는 곳은 국가 상세).
 */
import { type DragEvent, useState } from 'react'

import { useQueries } from '@tanstack/react-query'
import { FiArrowRight, FiArrowUp } from 'react-icons/fi'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairlineStrong,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { type UpdateEventDto } from '@/shared/api/events'
import {
  type FirstRuler,
  type FoundingLinkedCountry,
  type FoundingSummary,
  type StatehoodAgent,
  getHistoricalCountryFoundingSummary,
} from '@/shared/api/historical-countries'
import { formatCountryYearShort, toSignedYear } from '@/shared/lib/country-period'
import { parseIsoDateParts } from '@/shared/lib/iso-date'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { foundingSummaryKey } from '@/widgets/country/country-detail/ui/historical-founding-cards'
import { TRANSITION_EVENT_LABELS } from '@/widgets/country/country-detail/model/linked-historical-labels'

import * as S from '../styles'
import { type EventDetail } from '../use-event-detail'
import { LaneAddMenu } from './lane-add-menu'
import { scrollToAnchor } from './scroll-to-anchor'

type StatehoodRole = 'FOUNDED' | 'DISSOLVED'

interface StatehoodEntry {
  id: string
  name: string
  role: StatehoodRole
  historical: boolean
}

interface DetailStatehoodProps {
  event: EventDetail
  /** 건국/멸망 카테고리 — 역할이 없을 때 지정 안내를 띄운다 */
  expectStatehood: boolean
  onCountryClick: (countryId: string) => void
  onPersonClick: (personId: string) => void
  onPatch?: (patch: UpdateEventDto) => void
}

const RULER_TITLE: Record<FirstRuler['kind'], string> = {
  monarch: '군주',
  headOfState: '국가원수',
  headOfGovernment: '정부수반',
}

/**
 * 가장 이른 기록이 성립에서 이만큼(년) 넘게 떨어지면 초대로 보지 않는다 — 국가 상세 건국 카드
 * (historical-founding-cards.tsx FIRST_RULER_MAX_GAP)와 같은 규칙. 청나라처럼 제1대 기록이 없고
 * 건륭제부터 기록돼 있으면 '초대 건륭제'로 읽히는 오류를 막는다.
 */
const FIRST_RULER_MAX_GAP = 10

/** 초대 칸에 둘 때의 단서 — 제1대 기록이면 없음 */
function firstRulerHint(ruler: FirstRuler, foundingYear: number | null): string | null {
  if (ruler.basis !== 'earliest') return null
  const start = toSignedYear(ruler.startEra, ruler.startYear)
  const gap = start != null && foundingYear != null ? start - foundingYear : null
  if (gap != null && gap > FIRST_RULER_MAX_GAP) return `성립 ${gap}년 뒤 · 초대 기록 없음`
  /* ↑ 문구를 바꾸면 rulerLabel 판정(includes)도 함께 바꿀 것 */
  return '가장 이른 기록'
}

/** 사건 쪽 역할 → 이 나라의 '성립'·'소멸' 라벨. 정권·시대도 섞여 있어 '건국'보다 넓은 말을 쓴다. */
const ROLE_LABEL: Record<StatehoodRole, string> = {
  FOUNDED: '성립',
  DISSOLVED: '소멸',
}

export function statehoodEntries(event: EventDetail): StatehoodEntry[] {
  const pick = (role: unknown): StatehoodRole | null =>
    role === 'FOUNDED' || role === 'DISSOLVED' ? role : null
  const entries: StatehoodEntry[] = []
  for (const country of event.relatedHistoricalCountries ?? []) {
    const role = pick(country.role)
    if (role) entries.push({ id: country.id, name: country.name, role, historical: true })
  }
  for (const country of event.relatedCountries ?? []) {
    const role = pick(country.role)
    if (role) entries.push({ id: country.id, name: country.name, role, historical: false })
  }
  /* 성립을 먼저 — "무엇이 사라지고 무엇이 섰나"보다 이 사건의 결과(선 나라)를 앞에 둔다 */
  return entries.sort((left, right) => (left.role === right.role ? 0 : left.role === 'FOUNDED' ? -1 : 1))
}

export function DetailStatehood({
  event,
  expectStatehood,
  onCountryClick,
  onPersonClick,
  onPatch,
}: DetailStatehoodProps) {
  const entries = statehoodEntries(event)
  const dissolvedEntries = entries.filter((entry) => entry.role === 'DISSOLVED')
  const foundedEntries = entries.filter((entry) => entry.role === 'FOUNDED')
  const otherParticipants = [
    ...(event.relatedHistoricalCountries ?? [])
      .filter((country) => country.role !== 'FOUNDED' && country.role !== 'DISSOLVED')
      .map((country) => ({ id: country.id, name: country.name, historical: true })),
    ...(event.relatedCountries ?? [])
      .filter((country) => country.role !== 'FOUNDED' && country.role !== 'DISSOLVED')
      .map((country) => ({ id: country.id, name: country.name, historical: false })),
  ]

  const [dragCountry, setDragCountry] = useState<{ id: string; historical: boolean } | null>(null)
  const [dragOverRole, setDragOverRole] = useState<StatehoodRole | null>(null)

  const assignStatehoodRole = (
    target: { id: string; historical: boolean },
    nextRole: StatehoodRole | 'PARTICIPANT',
  ) => {
    if (!onPatch) return
    onPatch({
      relatedCountriesPatch: [
        {
          ...(target.historical ? { historicalCountryId: target.id } : { countryId: target.id }),
          role: nextRole,
        },
      ],
    })
  }

  const encodeDragPayload = (item: { id: string; historical: boolean }) =>
    `${item.historical ? 'h' : 'c'}:${item.id}`
  const decodeDragPayload = (raw: string): { id: string; historical: boolean } | null => {
    if (raw.startsWith('h:')) return { id: raw.slice(2), historical: true }
    if (raw.startsWith('c:')) return { id: raw.slice(2), historical: false }
    return null
  }

  const handleDropToRole = (dragEvent: DragEvent<HTMLElement>, targetRole: StatehoodRole) => {
    dragEvent.preventDefault()
    const payload = dragCountry ?? decodeDragPayload(dragEvent.dataTransfer.getData('text/plain'))
    setDragCountry(null)
    setDragOverRole(null)
    if (!payload) return
    assignStatehoodRole(payload, targetRole)
  }

  const historicalEntries = entries.filter((entry) => entry.historical)
  const summaries = useQueries({
    queries: historicalEntries.map((entry) => ({
      queryKey: foundingSummaryKey(entry.id),
      queryFn: () => getHistoricalCountryFoundingSummary(entry.id),
      staleTime: 60_000,
    })),
  })
  const summaryById = new Map<string, FoundingSummary | undefined>(
    historicalEntries.map((entry, index) => [entry.id, summaries[index]?.data]),
  )

  if (entries.length === 0 && !expectStatehood) return null

  const eventYear = parseIsoDateParts(event.startDate ?? null)?.year ?? null

  return (
    <S.Section id="statehood">
      <S.SectionHeaderGroup>
        <S.SectionHeader>
          <S.SectionTitle $sub>국가 성립·소멸</S.SectionTitle>
          {entries.length > 1 && <S.SectionSubtitle>{entries.length}곳</S.SectionSubtitle>}
        </S.SectionHeader>
      </S.SectionHeaderGroup>

      {(entries.length > 0 || otherParticipants.length > 0) && (
        <TransitionBoard role="region" aria-label="체제 전환 흐름 인포그래픽">
          <TransitionGrid>
            <TransitionLane
              $dragOver={dragOverRole === 'DISSOLVED'}
              data-statehood-lane="DISSOLVED"
              onDragOver={(dragEvent) => {
                if (!onPatch) return
                dragEvent.preventDefault()
                if (dragOverRole !== 'DISSOLVED') setDragOverRole('DISSOLVED')
              }}
              onDragLeave={(dragEvent) => {
                if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget as globalThis.Node | null)) {
                  setDragOverRole((current) => (current === 'DISSOLVED' ? null : current))
                }
              }}
              onDrop={(dragEvent) => handleDropToRole(dragEvent, 'DISSOLVED')}
            >
              <TransitionLaneHead $founded={false}>
                <span>소멸 · 구체제</span>
                {dissolvedEntries.length > 0 && <span>{dissolvedEntries.length}곳</span>}
              </TransitionLaneHead>
              {dissolvedEntries.length > 0 || onPatch ? (
                <TransitionPillList>
                  {dissolvedEntries.map((entry) => (
                    <TransitionPill
                      key={entry.id}
                      $founded={false}
                      draggable={Boolean(onPatch)}
                      onDragStart={(dragEvent) => {
                        const item = { id: entry.id, historical: entry.historical }
                        setDragCountry(item)
                        dragEvent.dataTransfer.effectAllowed = 'move'
                        dragEvent.dataTransfer.setData('text/plain', encodeDragPayload(item))
                      }}
                      onDragEnd={() => {
                        setDragCountry(null)
                        setDragOverRole(null)
                      }}
                    >
                      <TransitionPillName type="button" onClick={() => onCountryClick(entry.id)}>
                        {entry.name}
                      </TransitionPillName>
                      {onPatch && (
                        <>
                          <TransitionPillFlip
                            type="button"
                            onClick={() => assignStatehoodRole(entry, 'FOUNDED')}
                            data-tip="성립(신생국)으로 바꾸기"
                            aria-label={`${entry.name} 성립으로 역할 전환`}
                          >
                            ⇄
                          </TransitionPillFlip>
                          <TransitionPillClear
                            type="button"
                            onClick={() => assignStatehoodRole(entry, 'PARTICIPANT')}
                            data-tip="소멸에서 빼기"
                            aria-label={`${entry.name} 소멸 역할 해제`}
                          >
                            ×
                          </TransitionPillClear>
                        </>
                      )}
                    </TransitionPill>
                  ))}
                  {onPatch && (
                    <LaneAddMenu
                      laneLabel="소멸"
                      candidates={otherParticipants}
                      onPick={(candidate) => assignStatehoodRole(candidate, 'DISSOLVED')}
                      tip="참여국을 골라 소멸(멸망)로 지정 — 나라 알약을 이 칸으로 끌어 놓아도 돼요"
                    />
                  )}
                </TransitionPillList>
              ) : (
                <TransitionEmpty>소멸 국가 없음</TransitionEmpty>
              )}
            </TransitionLane>

            <TransitionArrow aria-hidden>
              <FiArrowRight size={16} />
            </TransitionArrow>

            <TransitionCenterNode>
              <TransitionCenterKicker>
                {eventYear != null ? formatCountryYearShort(eventYear) : '체제 전환'}
              </TransitionCenterKicker>
              <TransitionCenterTitle>{event.title}</TransitionCenterTitle>
            </TransitionCenterNode>

            <TransitionArrow aria-hidden>
              <FiArrowRight size={16} />
            </TransitionArrow>

            <TransitionLane
              $dragOver={dragOverRole === 'FOUNDED'}
              data-statehood-lane="FOUNDED"
              onDragOver={(dragEvent) => {
                if (!onPatch) return
                dragEvent.preventDefault()
                if (dragOverRole !== 'FOUNDED') setDragOverRole('FOUNDED')
              }}
              onDragLeave={(dragEvent) => {
                if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget as globalThis.Node | null)) {
                  setDragOverRole((current) => (current === 'FOUNDED' ? null : current))
                }
              }}
              onDrop={(dragEvent) => handleDropToRole(dragEvent, 'FOUNDED')}
            >
              <TransitionLaneHead $founded>
                <span>성립 · 신생국</span>
                {foundedEntries.length > 0 && <span>{foundedEntries.length}곳</span>}
              </TransitionLaneHead>
              {foundedEntries.length > 0 || onPatch ? (
                <TransitionPillList>
                  {foundedEntries.map((entry) => (
                    <TransitionPill
                      key={entry.id}
                      $founded
                      draggable={Boolean(onPatch)}
                      onDragStart={(dragEvent) => {
                        const item = { id: entry.id, historical: entry.historical }
                        setDragCountry(item)
                        dragEvent.dataTransfer.effectAllowed = 'move'
                        dragEvent.dataTransfer.setData('text/plain', encodeDragPayload(item))
                      }}
                      onDragEnd={() => {
                        setDragCountry(null)
                        setDragOverRole(null)
                      }}
                    >
                      <TransitionPillName type="button" onClick={() => onCountryClick(entry.id)}>
                        {entry.name}
                      </TransitionPillName>
                      {onPatch && (
                        <>
                          <TransitionPillFlip
                            type="button"
                            onClick={() => assignStatehoodRole(entry, 'DISSOLVED')}
                            data-tip="소멸(구체제)로 바꾸기"
                            aria-label={`${entry.name} 소멸로 역할 전환`}
                          >
                            ⇄
                          </TransitionPillFlip>
                          <TransitionPillClear
                            type="button"
                            onClick={() => assignStatehoodRole(entry, 'PARTICIPANT')}
                            data-tip="성립에서 빼기"
                            aria-label={`${entry.name} 성립 역할 해제`}
                          >
                            ×
                          </TransitionPillClear>
                        </>
                      )}
                    </TransitionPill>
                  ))}
                  {onPatch && (
                    <LaneAddMenu
                      laneLabel="성립"
                      candidates={otherParticipants}
                      onPick={(candidate) => assignStatehoodRole(candidate, 'FOUNDED')}
                      tip="참여국을 골라 성립(건국)으로 지정 — 나라 알약을 이 칸으로 끌어 놓아도 돼요"
                    />
                  )}
                </TransitionPillList>
              ) : (
                <TransitionEmpty>성립 국가 없음</TransitionEmpty>
              )}
            </TransitionLane>
          </TransitionGrid>

        </TransitionBoard>
      )}

      {entries.length === 0 && otherParticipants.length === 0 ? (
        /* 한 줄 빈 상태 — 지정 방법은 단추 툴팁 */
        <S.EmptyInline>
          <S.EmptyInlineLead>
            {/* 아이콘은 섹션 제목이 이미 달고 있어 빈 줄에선 뺐다 */}
            <S.EmptyInlineText>아직 지정된 나라가 없어요</S.EmptyInlineText>
          </S.EmptyInlineLead>
          {onPatch && (
            <S.EmptyInlineActions>
              <S.EmptyPrimaryAction
                type="button"
                data-tip="참여 국가의 역할을 ‘건국(성립)’·‘멸망(소멸)’으로 지정하면 전신·후신 계승 관계가 이어져요"
                onClick={() => scrollToAnchor('actors')}
              >
                <FiArrowUp aria-hidden />
                참여 국가에서 지정
              </S.EmptyPrimaryAction>
            </S.EmptyInlineActions>
          )}
        </S.EmptyInline>
      ) : entries.length > 0 ? (
        <Rows>
          {entries.map((entry) => (
            <StatehoodRow
              key={`${entry.role}:${entry.id}`}
              entry={entry}
              summary={summaryById.get(entry.id)}
              eventYear={eventYear}
              onCountryClick={onCountryClick}
              onPersonClick={onPersonClick}
            />
          ))}
        </Rows>
      ) : null}
    </S.Section>
  )
}

function StatehoodRow({
  entry,
  summary,
  eventYear,
  onCountryClick,
  onPersonClick,
}: {
  entry: StatehoodEntry
  summary: FoundingSummary | undefined
  eventYear: number | null
  onCountryClick: (countryId: string) => void
  onPersonClick: (personId: string) => void
}) {
  const founded = entry.role === 'FOUNDED'
  const period = summary?.period
  const startYear = period ? toSignedYear(period.startEra ?? 'AD', period.startYear) : null
  const endYear = period ? toSignedYear(period.endEra ?? 'AD', period.endYear) : null
  const periodLabel =
    startYear != null || endYear != null
      ? `${formatCountryYearShort(startYear) ?? '?'} – ${formatCountryYearShort(endYear) ?? ''}`
      : null

  const agents = (founded ? summary?.founders : summary?.dissolvers) ?? []
  const rulers = (founded ? summary?.firstRulers : summary?.lastRulers) ?? []
  const predecessors = summary?.predecessors ?? []
  const successors = summary?.successors ?? []
  const mismatch = yearMismatch(eventYear, founded ? startYear : endYear)
  /* 판에 이미 이름이 있으니, 이 줄은 기간·계승·세운 쪽·통치자 같은 더할 말이 있을 때만 */
  if (
    !periodLabel &&
    predecessors.length === 0 &&
    successors.length === 0 &&
    agents.length === 0 &&
    rulers.length === 0 &&
    !mismatch
  ) {
    return null
  }
  /* 모두 '성립 한참 뒤' 기록이면 '초대'라 부르지 않는다 */
  const rulerLabel = founded
    ? rulers.every((ruler) => firstRulerHint(ruler, startYear)?.includes('초대 기록 없음'))
      ? '기록상 첫 통치자'
      : '초대'
    : '마지막'

  return (
    <Row>
      <Head>
        <RoleTag $founded={founded}>{ROLE_LABEL[entry.role]}</RoleTag>
        <CountryButton type="button" onClick={() => onCountryClick(entry.id)}>
          {entry.name}
        </CountryButton>
        {periodLabel && <Period>{periodLabel}</Period>}
      </Head>

      {(predecessors.length > 0 || successors.length > 0) && (
        <Lineage aria-label="계승 관계">
          {predecessors.length > 0 && (
            <>
              <LinkedList items={predecessors} onCountryClick={onCountryClick} />
              <Arrow aria-hidden>→</Arrow>
            </>
          )}
          <LineageSelf>{entry.name}</LineageSelf>
          {successors.length > 0 && (
            <>
              <Arrow aria-hidden>→</Arrow>
              <LinkedList items={successors} onCountryClick={onCountryClick} />
            </>
          )}
        </Lineage>
      )}

      {agents.length > 0 && (
        <Facet>
          <FacetLabel>{founded ? '세운 쪽' : '무너뜨린 쪽'}</FacetLabel>
          <Names>
            {agents.map((agent) => (
              <AgentName key={agent.id} agent={agent} onCountryClick={onCountryClick} onPersonClick={onPersonClick} />
            ))}
          </Names>
        </Facet>
      )}

      {rulers.length > 0 && (
        <Facet>
          <FacetLabel>{rulerLabel}</FacetLabel>
          <Names>
            {rulers.map((ruler) => (
              <li key={ruler.recordId}>
                <NameButton type="button" onClick={() => onPersonClick(ruler.person.id)}>
                  {ruler.regnalName ?? getPersonDisplayName(ruler.person)}
                </NameButton>
                <Sub>{ruler.title ?? RULER_TITLE[ruler.kind]}</Sub>
                {founded && firstRulerHint(ruler, startYear) && (
                  <Hint>{firstRulerHint(ruler, startYear)}</Hint>
                )}
              </li>
            ))}
          </Names>
        </Facet>
      )}

      {mismatch && (
        <MismatchNote>
          국가 기록의 {founded ? '성립' : '소멸'} 연도는 {formatCountryYearShort(mismatch.countryYear)}년 —
          이 사건과 {mismatch.diff}년 차이가 납니다.
        </MismatchNote>
      )}
    </Row>
  )
}

/**
 * 사건 연도 ↔ 국가 기록 연도 대조.
 * BC가 끼면 1년 차는 무시한다 — 사건 날짜(ISO, 0년 있음)와 국가 연도(BC 1 = -1, 0년 없음)의
 * 셈법이 달라 경계에서 1년이 저절로 생긴다.
 */
function yearMismatch(
  eventYear: number | null,
  countryYear: number | null,
): { countryYear: number; diff: number } | null {
  if (eventYear == null || countryYear == null) return null
  const diff = Math.abs(eventYear - countryYear)
  const tolerance = eventYear <= 0 || countryYear < 0 ? 1 : 0
  return diff > tolerance ? { countryYear, diff } : null
}

function LinkedList({
  items,
  onCountryClick,
}: {
  items: FoundingLinkedCountry[]
  onCountryClick: (countryId: string) => void
}) {
  return (
    <LinkedGroup>
      {items.map((item) => (
        <span key={item.id}>
          <NameButton type="button" onClick={() => onCountryClick(item.id)}>
            {item.name}
          </NameButton>
          {TRANSITION_EVENT_LABELS[item.eventType] && <Sub>{TRANSITION_EVENT_LABELS[item.eventType]}</Sub>}
        </span>
      ))}
    </LinkedGroup>
  )
}

function AgentName({
  agent,
  onCountryClick,
  onPersonClick,
}: {
  agent: StatehoodAgent
  onCountryClick: (countryId: string) => void
  onPersonClick: (personId: string) => void
}) {
  const label = agent.person ? getPersonDisplayName(agent.person) : agent.name
  const open =
    agent.kind === 'person' && agent.refId
      ? () => onPersonClick(agent.refId as string)
      : (agent.kind === 'historicalCountry' || agent.kind === 'country') && agent.refId
        ? () => onCountryClick(agent.refId as string)
        : null
  return (
    <li>
      {open ? (
        <NameButton type="button" onClick={open}>
          {label}
        </NameButton>
      ) : (
        <span>{label}</span>
      )}
      {agent.note && <Sub>{agent.note}</Sub>}
    </li>
  )
}

/* ───────────────────────── styles ───────────────────────── */

const Rows = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;

  &:empty {
    display: none;
  }
`

const Row = styled.li`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 0;
`

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
`

/* 성립은 본문 잉크, 소멸은 흐린 잉크 — 색을 새로 들이지 않고 굵기·명도로만 가른다. */
const RoleTag = styled.span<{ $founded: boolean }>`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme, $founded }) => ($founded ? theme.colors.text.primary : theme.colors.text.tertiary)};
`

const buttonReset = `
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
`

const CountryButton = styled.button`
  ${buttonReset}
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const Period = styled.span`
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: ${metaText};
`

const Lineage = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const LinkedGroup = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 12px;
`

const LineageSelf = styled.span`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Arrow = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Facet = styled.div`
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  column-gap: 12px;
  row-gap: 6px;
  align-items: baseline;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const FacetLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
`

const Names = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const NameButton = styled.button`
  ${buttonReset}
  color: inherit;
  text-decoration: underline;
  text-decoration-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  text-underline-offset: 3px;

  &:hover,
  &:focus-visible {
    text-decoration-color: currentColor;
  }
`

const Sub = styled.span`
  margin-left: 5px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};
`

const Hint = styled.span`
  margin-left: 6px;
  font-size: 11.5px;
  color: ${metaText};
`

const MismatchNote = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${metaText};
`

const TransitionBoard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 8px;
  background: transparent;
`

const TransitionGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(140px, 0.8fr) auto minmax(0, 1fr);
  align-items: stretch;
  gap: 18px;

  @media (max-width: 680px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
`

const TransitionLane = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 14px;
  background: ${({ theme, $dragOver }) =>
    $dragOver ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  transition: background 0.14s;
`

const TransitionLaneHead = styled.div<{ $founded: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;

  /* 개수는 이름 바로 옆에 옅게 — 오른쪽 끝에 혼자 떨어져 있었다 */
  > span + span {
    font-weight: 600;
    opacity: 0.6;
  }
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme, $founded }) =>
    $founded ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
`

const TransitionPillList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const TransitionPill = styled.span<{ $founded: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 0;
  height: 26px;
  padding: 0 11px;
  border-radius: ${RADIUS.PILL};
  /* 테두리 대신 옅은 면 — 성립은 강조색, 소멸은 회청 */
  background: ${({ theme, $founded }) =>
    $founded
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: grab;

  /* ⇄ · × 는 올렸을 때만 — 알약이 부드럽게 늘어나며 나타난다(빈 자리를 남기지 않게) */
  > button:not(:first-child) {
    max-width: 0;
    margin-left: 0;
    overflow: hidden;
    opacity: 0;
    transition:
      max-width 0.16s,
      margin-left 0.16s,
      opacity 0.16s;
  }
  &:hover > button:not(:first-child),
  &:focus-within > button:not(:first-child) {
    max-width: 20px;
    margin-left: 6px;
    opacity: 0.75;
  }
  > button:not(:first-child):hover {
    opacity: 1;
  }
  @media (hover: none) {
    > button:not(:first-child) {
      max-width: 20px;
      margin-left: 6px;
      opacity: 0.75;
    }
  }
`

const TransitionPillName = styled.button`
  ${buttonReset}
  font-weight: 600;
  color: inherit;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const TransitionPillFlip = styled.button`
  ${buttonReset}
  font-size: 11.5px;
  line-height: 1;
  color: ${metaText};
  opacity: 0.75;

  &:hover {
    opacity: 1;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const TransitionPillClear = styled.button`
  ${buttonReset}
  font-size: 13px;
  line-height: 1;
  color: ${metaText};
  opacity: 0.75;

  &:hover {
    opacity: 1;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const TransitionEmpty = styled.span`
  font-size: 12px;
  color: ${metaText};
`

const TransitionArrow = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  color: ${metaText};
  opacity: 0.7;

  @media (max-width: 680px) {
    display: none;
  }
`

const TransitionCenterNode = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 4px 12px;
  background: transparent;
  text-align: center;

  @media (max-width: 680px) {
    padding: 4px 8px;
    align-items: flex-start;
    text-align: left;
  }
`

const TransitionCenterKicker = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const TransitionCenterTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.3;
`

