import { useMemo } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiFileText, FiMap } from 'react-icons/fi'
import { LuFlower2 } from 'react-icons/lu'
import styled, { css } from 'styled-components'

import { formatObservationValue } from '@/entities/evidence/lib/format-observation'
import { listEventMapFeatures } from '@/shared/api/event-map-features'
import { eventKeys } from '@/shared/api/event-query-keys'
import {
  getEventTerritoryTransfers,
  territoryTransferKeys,
} from '@/shared/api/territory-transfers'
import { getUploadImageUrl } from '@/shared/api/upload'

import {
  type EventDetail,
  eventObservationsQueryOptions,
} from '../use-event-detail'
import { type EventPersonEntry, personNameOf } from './actors/actors.lib'
import { CASUALTY_CATEGORY_BUCKETS, TOTAL_CASUALTY_KEYS } from './event-facts.lib'
import { nameHueStyle, nameToneCss } from './name-tone'
import { withSideColors } from './side-colors'
import { representativeOf } from './side-metrics.lib'
import { isPlaceholderSideName, SIDE_OUTCOME_LABEL } from './side-outcome'

interface WarLedgerStripProps {
  event: EventDetail
  onPersonClick?: (personId: string) => void
  onCountryClick?: (countryId: string) => void
  onJumpToSection?: (anchorId: string) => void
}

type SideView = NonNullable<EventDetail['sides']>[number]

interface SideFigure {
  label: string
  text: string
}

const FACES_LIMIT = 4
const COUNTRIES_LIMIT = 4

const STRENGTH_KEYS = [
  'military.personnel',
  'military.unit.combat_personnel',
  'military.unit.actual_strength',
] as const

function namedSidesOf(event: EventDetail): SideView[] {
  return (event.sides ?? []).filter((side) => !isPlaceholderSideName(side.name))
}

/** 이름 있는 진영이 둘 이상이라 대진표가 서는 사건인가 — 오른쪽 칸이 같은 사실을 빼는 기준도 이것이다 */
export function hasVersusBoard(event: EventDetail): boolean {
  return namedSidesOf(event).length >= 2
}

/** '동맹국 측 (오스만·프랑스·영국)' — 바로 아래에 나라가 서니 이름 끝 괄호는 뗀다(전체 이름은 title로) */
export function shortSideName(name: string, hasCountries: boolean): string {
  if (!hasCountries) return name
  return name.replace(/\s*[(（][^()（）]*[)）]\s*$/, '').trim() || name
}

/** 인물의 진영 — 직접 정한 진영이 먼저, 없으면 참여 자격 나라가 선 진영 */
export function peopleBySide(
  sides: ReadonlyArray<SideView>,
  persons: ReadonlyArray<EventPersonEntry>,
): Map<string, EventPersonEntry[]> {
  const sideByCountry = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const side of sides) {
    for (const member of side.participants ?? []) {
      const countryId = member.historicalCountryId ?? member.countryId
      if (!countryId) continue
      /* 도중에 편을 바꾼 나라 — 그 나라 사람이 어느 편이었는지는 여기서 알 수 없다 */
      if (sideByCountry.has(countryId) && sideByCountry.get(countryId) !== side.id) ambiguous.add(countryId)
      sideByCountry.set(countryId, side.id)
    }
  }
  const result = new Map<string, EventPersonEntry[]>()
  for (const entry of persons) {
    const countryId = entry.historicalCountryId ?? entry.countryId
    const sideId =
      entry.sideId ?? (countryId && !ambiguous.has(countryId) ? sideByCountry.get(countryId) : undefined)
    if (!sideId) continue
    result.set(sideId, [...(result.get(sideId) ?? []), entry])
  }
  return result
}

/** 참여 인물이 한 사람도 빠짐없이 어느 진영엔가 서 있나 */
export function isEveryoneOnBoard(event: EventDetail): boolean {
  const persons = (event.relatedPersons ?? []) as EventPersonEntry[]
  if (!hasVersusBoard(event) || persons.length === 0) return false
  const placed = [...peopleBySide(namedSidesOf(event), persons).values()].flat()
  return placed.length === persons.length
}

/**
 * 대진표 — 전쟁 개요의 첫 화면. 두 진영을 마주 보는 카드로 세우고, 얼굴 → 이름 → 나라 → 숫자 순으로 읽힌다.
 */
export function WarLedgerStrip({
  event,
  onPersonClick,
  onCountryClick,
  onJumpToSection,
}: WarLedgerStripProps) {
  const namedSides = useMemo(() => namedSidesOf(event), [event])

  const { data: observations = [] } = useQuery({
    ...eventObservationsQueryOptions(event.id),
    enabled: namedSides.length >= 2,
  })

  const { data: territoryTransfers = [] } = useQuery({
    queryKey: territoryTransferKeys.event(event.id),
    queryFn: () => getEventTerritoryTransfers(event.id),
    enabled: namedSides.length >= 2,
    staleTime: 60_000,
  })

  // mapFeatures 캐시 워밍 (우측 장부 중복 미니맵 억제와 동일한 키 공유)
  useQuery({
    queryKey: eventKeys.mapFeatures(event.id),
    queryFn: () => listEventMapFeatures(event.id),
    enabled: namedSides.length >= 2,
    staleTime: 30_000,
  })

  const figuresBySideId = useMemo(() => {
    const result = new Map<string, SideFigure[]>()
    for (const side of namedSides) {
      const own = observations.filter(
        (observation) =>
          observation.subjectType === 'EVENT_SIDE' && observation.subjectId === side.id,
      )
      const pick = (keys: ReadonlyArray<string>, label?: string): SideFigure | null => {
        for (const key of keys) {
          const matching = own.filter((observation) => observation.metric.key === key)
          const chosen = representativeOf(matching) ?? matching[0]
          if (chosen) return { label: label ?? chosen.metric.name, text: formatObservationValue(chosen) }
        }
        return null
      }
      const losses = CASUALTY_CATEGORY_BUCKETS.map((bucket) => pick(bucket.keys)).filter(
        (figure): figure is SideFigure => figure !== null,
      )
      const total = losses.length === 0 ? pick(TOTAL_CASUALTY_KEYS) : null
      result.set(
        side.id,
        [pick(STRENGTH_KEYS, '병력'), ...losses, total].filter(
          (figure): figure is SideFigure => figure !== null,
        ),
      )
    }
    return result
  }, [namedSides, observations])

  const sideColors = useMemo(() => withSideColors(namedSides).map((side) => side.color), [namedSides])

  const peopleBySideId = useMemo(
    () => peopleBySide(namedSides, (event.relatedPersons ?? []) as EventPersonEntry[]),
    [namedSides, event.relatedPersons],
  )

  if (namedSides.length < 2) return null

  const treaties = event.treaties ?? []
  const hasFooterItems = treaties.length > 0 || territoryTransfers.length > 0

  const renderSide = (side: SideView, sideIndex: number) => {
    const people = peopleBySideId.get(side.id) ?? []
    const shownPeople = people.slice(0, FACES_LIMIT)
    const countries = side.participants ?? []
    const shownCountries = countries.slice(0, COUNTRIES_LIMIT)
    const figures = figuresBySideId.get(side.id) ?? []
    const shortName = shortSideName(side.name, countries.length > 0)
    /* 나라 하나뿐이고 진영 이름이 곧 그 나라면('러시아 제국 측') 같은 말을 두 번 하지 않는다 */
    const repeatsName =
      countries.length === 1 && shortName.replace(/\s*(측|진영|편)$/, '') === countries[0].name

    return (
      <SideCard key={side.id}>
        <SideHead>
          <SideDot style={{ background: sideColors[sideIndex] }} />
          <SideName
            type="button"
            onClick={() => onJumpToSection?.('actors')}
            data-tip={shortName === side.name ? '참여 · 진영에서 자세히' : side.name}
          >
            {shortName}
          </SideName>
          {side.outcome && (
            <Outcome data-outcome={side.outcome} title={side.outcomeNote ?? undefined}>
              {SIDE_OUTCOME_LABEL[side.outcome]}
            </Outcome>
          )}
        </SideHead>

        {countries.length > 0 && !repeatsName && (
          <Countries>
            {shownCountries.map((member) => {
              const countryId = member.historicalCountryId ?? member.countryId
              return (
                <button
                  key={member.participantId}
                  type="button"
                  disabled={!countryId || !onCountryClick}
                  onClick={() => countryId && onCountryClick?.(countryId)}
                >
                  {member.name}
                </button>
              )
            })}
            {countries.length > COUNTRIES_LIMIT && (
              <button type="button" onClick={() => onJumpToSection?.('actors')}>
                외 {countries.length - COUNTRIES_LIMIT}곳
              </button>
            )}
          </Countries>
        )}

        {shownPeople.length > 0 && (
          <People>
            {shownPeople.map((entry) => {
              const name = personNameOf(entry)
              const rawImage = entry.person?.profileImageUrl
              const image = rawImage ? getUploadImageUrl(rawImage) || rawImage : null
              const killed = entry.deathAtEvent?.violent !== false && Boolean(entry.deathAtEvent)
              const deathSummary = killed
                ? [
                    entry.deathAtEvent?.label,
                    entry.deathAtEvent?.dateLabel,
                    entry.deathAtEvent?.cause ? `(${entry.deathAtEvent.cause})` : null,
                  ]
                    .filter(Boolean)
                    .join(' ')
                : null
              const caption = [name, entry.role, deathSummary]
                .filter(Boolean)
                .join(' · ')
              return (
                <Person
                  key={entry.id}
                  type="button"
                  disabled={!onPersonClick}
                  onClick={() => onPersonClick?.(entry.personId)}
                  data-tip={caption}
                  aria-label={caption}
                >
                  <FaceWrap>
                    <Face $memorial={killed} style={image ? undefined : nameHueStyle(name)}>
                      {image ? (
                        <img src={image} alt="" loading="lazy" decoding="async" />
                      ) : (
                        name.trim().slice(0, 1)
                      )}
                    </Face>
                    {killed && (
                      <MemorialCornerMark aria-hidden>
                        <LuFlower2 size={9.5} />
                      </MemorialCornerMark>
                    )}
                  </FaceWrap>
                  <PersonName>{name}</PersonName>
                </Person>
              )
            })}
            {people.length > FACES_LIMIT && (
              <MorePeople type="button" onClick={() => onJumpToSection?.('actors')}>
                +{people.length - FACES_LIMIT}
              </MorePeople>
            )}
          </People>
        )}

        {figures.length > 0 && (
          <Figures
            type="button"
            onClick={() => onJumpToSection?.('module-metrics')}
            data-tip="수치 자세히 보기"
          >
            {figures.map((figure) => (
              <span key={figure.label}>
                <small>{figure.label}</small>
                <b>{figure.text}</b>
              </span>
            ))}
          </Figures>
        )}
      </SideCard>
    )
  }

  return (
    <Board aria-label="맞선 진영">
      <Cards data-pair={namedSides.length % 2 === 0 ? 'true' : undefined}>
        {namedSides.map(renderSide)}
        {namedSides.length === 2 && <Versus aria-hidden>대</Versus>}
      </Cards>

      {hasFooterItems && (
        <OutcomeFooter>
          {treaties.length > 0 && (
            <FooterLinkBtn
              type="button"
              onClick={() => onJumpToSection?.('treaties')}
            >
              <FiFileText size={12} aria-hidden />
              <span>
                끝맺은 조약{' '}
                <strong>
                  {treaties.map((treaty) => treaty.name).join(', ')}
                </strong>
              </span>
            </FooterLinkBtn>
          )}
          {territoryTransfers.length > 0 && (
            <FooterLinkBtn
              type="button"
              onClick={() => onJumpToSection?.('territory')}
            >
              <FiMap size={12} aria-hidden />
              <span>
                바뀐 땅{' '}
                <strong>
                  {territoryTransfers
                    .slice(0, 3)
                    .map((transfer) => transfer.regionName)
                    .join(', ')}
                  {territoryTransfers.length > 3
                    ? ` 외 ${territoryTransfers.length - 3}곳`
                    : ''}
                </strong>
              </span>
            </FooterLinkBtn>
          )}
        </OutcomeFooter>
      )}
    </Board>
  )
}

const Board = styled.section`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0 0 12px;
`

const Cards = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;

  &[data-pair] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @container eventdetail (max-width: 639px) {
    &,
    &[data-pair] {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`

/* 테두리 없이 옅은 면 — 색은 진영 점과 얼굴 사진에서만 */
const SideCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 18px 20px;
  border-radius: 16px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.028)'};
`

const SideHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

const SideDot = styled.span`
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
`

const plainButton = `
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`

const SideName = styled.button`
  ${plainButton}
  min-width: 0;
  font-size: 16.5px;
  line-height: 1.4;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const Outcome = styled.span`
  flex: none;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.055)'};

  &[data-outcome='VICTORY'] {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#1f1f1f' : '#ffffff')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#f1f1f1' : '#1f1f1f')};
  }
`

const Countries = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 1px 12px;
  margin-top: -6px;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};

  button {
    ${plainButton}
  }

  button:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const People = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
`

const Person = styled.button`
  ${plainButton}
  display: flex;
  flex: 0 1 80px;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;

  &:hover:not(:disabled) > span:last-child {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
    border-radius: 10px;
  }
`

const FaceWrap = styled.span`
  position: relative;
  display: inline-flex;
`

const Face = styled.span<{ $memorial?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  overflow: hidden;
  border-radius: 50%;
  font-size: 17px;
  font-weight: 700;
  ${({ theme }) => nameToneCss(theme.mode)}
  transition:
    filter 0.18s ease,
    box-shadow 0.18s ease;

  ${({ $memorial, theme }) =>
    $memorial &&
    css`
      filter: grayscale(82%) contrast(0.95);
      box-shadow: 0 0 0 1px
        ${theme.mode === 'dark' ? 'rgba(244, 244, 245, 0.3)' : 'rgba(24, 24, 27, 0.24)'};

      ${Person}:hover:not(:disabled) &,
      ${Person}:focus-visible & {
        filter: grayscale(0%) contrast(1);
      }
    `}

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
  }
`

const MemorialCornerMark = styled.span`
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#3f3f46' : '#27272a')};
  color: #fafafa;
  border: 1px solid ${({ theme }) => theme.colors.background.primary};
  pointer-events: none;
`

const PersonName = styled.span`
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 11.5px;
  line-height: 1.35;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const MorePeople = styled.button`
  ${plainButton}
  align-self: flex-start;
  height: 46px;
  padding: 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Figures = styled.button`
  ${plainButton}
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin-top: auto;
  padding-top: 2px;

  > span {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  small {
    font-size: 11.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  b {
    font-size: 15.5px;
    font-weight: 700;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:hover b {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/* 두 카드 사이에 걸치는 작은 동그라미 */
const Versus = styled.span`
  position: absolute;
  top: 50%;
  left: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.primary};

  /* 카드가 위아래로 쌓이는 폭에선 가운데가 카드 속이라 숫자를 가린다 */
  @container eventdetail (max-width: 639px) {
    display: none;
  }
`

const OutcomeFooter = styled.div`
  display: flex;
  align-items: center;
  gap: 6px 18px;
  flex-wrap: wrap;
  padding: 0 4px;
`

const FooterLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  border: 0;
  background: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  cursor: pointer;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 600;
  }

  &:hover strong {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`
