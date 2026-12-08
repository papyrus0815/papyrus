/**
 * 카드 그리드(세기별·왕조·고정)에서 쓰는 인물 카드.
 *
 *   ┌──────────────────────┐
 *   │ 군주            [고정] │
 *   │      초상 1 : 1       │   ← 사진은 사진만. hover 시 살짝 확대
 *   ├──────────────────────┤
 *   │ 나폴레옹 보나파르트      │   ← 글은 지면 위 — 사건 목록 행과 같은 잉크
 *   │ 프랑스 황제            │
 *   │ 1769 – 1821  향년 52세 │
 *   │ ● 정치 · 프랑스    ◔ 95 │   ← 색은 분야 점 하나에만
 *   └──────────────────────┘
 *
 * 예전엔 이름·직함을 사진 위 흰 글자로 얹느라 모든 카드에 검은 스크림을 깔았고, 사진 없는
 * 인물(다수)은 짙은 회색 판이라 격자 절반이 검은 벽이었다. 사건 목록처럼 밝은 지면 + 절제된
 * 색으로 바꾼다. 사진이 없거나 깨지면 공통 빈 초상(EmptyPortrait — 옅은 실루엣)으로 대체.
 * 이름·직함·국가·가문에 검색어 하이라이트 적용.
 */
import type React from 'react'
import { memo, useMemo, useState } from 'react'

import { FiArrowDown, FiArrowUp, FiBookmark } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { getUploadImageUrl } from '@/shared/api/upload'

import { describePersonLifespan } from '../../model/century'
import { colorForField } from '../../model/constants'
import type { EraGroupOrder, PersonSortKey } from '../../model/filter.store'
import type { AdaptedPerson } from '../../model/types'

import { BRAND, hairline, metaText, MOTION_FAST, surface } from './catalog.styles'
import { highlight } from './highlight'

interface PersonCardProps {
  person: AdaptedPerson
  query: string
  pinned: boolean
  selected?: boolean
  onTogglePin: (id: string, event: React.MouseEvent) => void
  onOpen: (id: string) => void
  onFilterCountry?: (countryName: string) => void
  onFilterField?: (fieldName: string) => void
  onFilterFaction?: (factionName: string) => void
}

function PersonCardItemBase({
  person,
  query,
  pinned,
  selected = false,
  onTogglePin,
  onOpen,
  onFilterCountry,
  onFilterField,
  onFilterFaction,
}: PersonCardProps) {
  // 깨진 이미지 URL은 공통 빈 초상으로 대체 — 빈 상자가 격자 한가운데 남지 않게.
  const [imageFailed, setImageFailed] = useState(false)
  const resolvedImageUrl = person.profileImageUrl
    ? getUploadImageUrl(person.profileImageUrl) || person.profileImageUrl
    : null
  const showImage = !!resolvedImageUrl && !imageFailed

  // bio 정규식 2회는 biography가 안 바뀌면 재실행 불필요 (카드 다수 + 부모 재정렬 리렌더 누적)
  const bioTooltip = useMemo(
    () =>
      person.biography
        ? person.biography
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 240)
        : undefined,
    [person.biography],
  )
  const role = person.isMonarch ? '군주' : person.isHeadOfState ? '국가원수' : null
  const lifespan = describePersonLifespan(person)
  const hasCountry = !!person.country && person.country !== '미상'
  /**
   * 영향력 0 = 아직 평가하지 않음(실데이터 470명 중 139명, 30%). 예전엔 빈 링 + '0'으로 그려
   * '영향력 없음'으로 읽혔다 — 고대 군주들이 줄줄이 0이었다. 값이 아니라 상태로 보인다.
   */
  const influenceRated = person.influence > 0
  /**
   * 둘째 줄 — 직함이 없으면 가문(소속)을 올린다. 직함 없는 카드는 이름과 생몰 사이가 한 줄
   * 비어 '정보가 빠진 카드'처럼 보였고, 가문은 정작 맨 아랫줄 꼬리에서 말줄임으로 잘리고 있었다
   * ('정치 · 프랑크 왕국 · 카롤…'). 올린 가문은 아랫줄에서 뺀다.
   */
  const subtitle = person.primaryTitle ?? (person.faction || null)
  const factionInSubtitle = !person.primaryTitle && !!person.faction

  // 카드 핵심 정보를 스크린리더 이름에 포함 (배지·생몰·영향력이 시각에만 의존하던 문제 보강)
  const ariaLabel = [
    person.name,
    role,
    hasCountry ? person.country : null,
    person.field,
    lifespan.ariaText,
    influenceRated ? `영향력 ${person.influence}` : '영향력 미평가',
    '상세 보기',
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Card
      $pinned={pinned}
      $selected={selected}
      data-person-id={person.id}
      aria-current={selected ? 'true' : undefined}
      title={bioTooltip}
      onClick={() => onOpen(person.id)}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      style={{ ['--field' as string]: colorForField(person.field) }}
      onKeyDown={(event) => {
        // 카드 전체가 클릭 대상 — 키보드(Enter/Space)로도 열기. Space의 스크롤 기본동작 차단.
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen(person.id)
        }
      }}
    >
      <Visual>
        {showImage ? (
          <Photo
            src={resolvedImageUrl ?? undefined}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <EmptyPortrait />
        )}
        {/* 위쪽 칩(역할·고정) 대비용 옅은 그늘 — 글자를 얹지 않으니 아래쪽 어둠은 없다 */}
        {(role || pinned) && <Scrim aria-hidden />}

        {role && <RoleTag $monarch={person.isMonarch}>{role}</RoleTag>}
        <PinBtn
          $active={pinned}
          onClick={(event) => onTogglePin(person.id, event)}
          title={pinned ? '고정 해제' : '상단에 고정'}
          aria-label={pinned ? '핀 해제' : '핀 고정'}
          aria-pressed={pinned}
          type="button"
        >
          <FiBookmark size={15} fill={pinned ? 'currentColor' : 'none'} />
        </PinBtn>
      </Visual>

      <Body>
        <NameRow>
          <Name title={person.name}>{highlight(person.name, query)}</Name>
          {influenceRated && (
            <Influence title={`영향력 ${person.influence}`}>
              {person.influence}
            </Influence>
          )}
        </NameRow>
        {subtitle &&
          (factionInSubtitle && person.faction && onFilterFaction ? (
            <Title title={`${subtitle} 가문·소속으로 검색`} $muted>
              <InlineMetaFilterBtn
                type="button"
                onClick={(clickEvent) => {
                  clickEvent.stopPropagation()
                  onFilterFaction(person.faction!)
                }}
              >
                {highlight(subtitle, query)}
              </InlineMetaFilterBtn>
            </Title>
          ) : (
            <Title title={subtitle} $muted={factionInSubtitle}>
              {highlight(subtitle, query)}
            </Title>
          ))}
        {/* 직함 유무와 무관하게 하단 메타 한 줄은 카드 바닥에 고정 */}
        <Row $pushDown>
          <Years>
            {lifespan.kind === 'lifespan' ? (
              <>
                <YearPart $unknown={lifespan.bornUnknown}>
                  {lifespan.bornText}
                </YearPart>
                <Dash>–</Dash>
                <YearPart $unknown={lifespan.diedUnknown}>
                  {lifespan.diedText}
                </YearPart>
              </>
            ) : lifespan.kind === 'unknown' ? (
              <YearPart $unknown>{lifespan.fallbackLabel}</YearPart>
            ) : (
              <ActivitySpan>{lifespan.fallbackLabel}</ActivitySpan>
            )}
          </Years>
          <Place>
            {person.field !== '기타' &&
              (onFilterField ? (
                <FieldDotBtn
                  type="button"
                  aria-label={`${person.field} 분야로 필터링`}
                  title={`${person.field} 분야로 필터링`}
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation()
                    onFilterField(person.field)
                  }}
                />
              ) : (
                <FieldDot aria-hidden title={person.field} />
              ))}
            {hasCountry ? (
              onFilterCountry ? (
                <InlineMetaFilterBtn
                  type="button"
                  title={`${person.country} 국가로 필터링`}
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation()
                    onFilterCountry(person.country)
                  }}
                >
                  {highlight(person.country, query)}
                </InlineMetaFilterBtn>
              ) : (
                highlight(person.country, query)
              )
            ) : person.field !== '기타' ? (
              onFilterField ? (
                <InlineMetaFilterBtn
                  type="button"
                  title={`${person.field} 분야로 필터링`}
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation()
                    onFilterField(person.field)
                  }}
                >
                  {person.field}
                </InlineMetaFilterBtn>
              ) : (
                person.field
              )
            ) : (
              '국가 미상'
            )}
          </Place>
        </Row>
      </Body>
    </Card>
  )
}

/**
 * 공통 빈 초상 — 사진이 없거나 깨진 모든 인물에 같은 모양(사람 실루엣만, 글자 없음).
 * 인물마다 다른 글자·색을 만들지 않아 '사진 없음'이 데이터 상태로 한눈에 읽힌다.
 * 하단 캡션(흰 글자)이 얹히므로 양 테마 모두 중간 톤 이상 어두운 중립 바탕을 쓴다.
 */
export function EmptyPortrait() {
  return (
    <Empty aria-hidden>
      <svg viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="23" r="11" fill="currentColor" />
        <path d="M9 60c0-13 10.3-21.5 23-21.5S55 47 55 60z" fill="currentColor" />
      </svg>
    </Empty>
  )
}

/**
 * 부모(시대/왕조 뷰)의 재정렬·핀 토글 시 동일 props 카드의 리렌더 차단.
 * person(어댑트 캐시)·콜백 모두 참조 안정적이라 기본 shallow 비교로 충분.
 */
export const PersonCardItem = memo(PersonCardItemBase)

export const EraCardGrid = styled.div`
  display: grid;
  /* 172px — 본문 920px에서 한 줄 5장. 220px일 땐 3장이라 한 화면에 3명만 보였다. */
  grid-template-columns: repeat(auto-fill, minmax(172px, 1fr));
  gap: 16px 14px;

  @media (max-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
`

const Card = styled.div<{ $pinned?: boolean; $selected?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-radius: 6px;
  overflow: hidden;
  background: ${surface};
  border: 1px solid ${hairline};
  cursor: pointer;
  transition:
    border-color ${MOTION_FAST},
    background ${MOTION_FAST};

  &:hover {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#3f3f3f' : '#c7c7c7')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1e1e1e' : '#fafafa')};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    outline-offset: 1px;
  }
  ${({ $pinned, $selected, theme }) =>
    $pinned &&
    !$selected &&
    css`
      border-color: ${theme.mode === 'dark' ? '#525252' : '#a3a3a3'};
    `}
  ${({ $selected, theme }) =>
    $selected &&
    css`
      border-color: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
      box-shadow: inset 0 0 0 1px ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
      background: ${theme.mode === 'dark' ? '#222222' : '#f7f7f7'};
    `}

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Visual = styled.div`
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-bottom: 1px solid ${hairline};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1f1f1f' : '#f5f5f5')};
`

const zoomOnHover = css`
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
  ${Card}:hover & {
    transform: scale(1.04);
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    ${Card}:hover & {
      transform: none;
    }
  }
`

const Photo = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  display: block;
  ${zoomOnHover}
`

const Empty = styled.div`
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  /* 사진 없음은 데이터 상태 — 분야 색(--field)을 은은하게 섞어 회색 벽 현상을 완화 */
  color: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'color-mix(in srgb, var(--field, #666666) 16%, #24262b)'
      : 'color-mix(in srgb, var(--field, #666666) 14%, #e5e8ef)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'radial-gradient(circle at 75% 20%, color-mix(in srgb, var(--field, #666666) 8%, #1a1b1f), #1a1b1f 75%)'
      : 'radial-gradient(circle at 75% 20%, color-mix(in srgb, var(--field, #666666) 6%, #f4f5f7), #f4f5f7 75%)'};
  ${zoomOnHover}

  /*
   * 실루엣은 판의 28%로 — 사진 없는 카드마다 큰 회색 사람이 서서 시선을 빼앗지 않도록 자리만 암시.
   */
  svg {
    display: block;
    width: 28%;
    height: auto;
  }
`

/** 위쪽 칩 뒤 옅은 그늘 — 밝은 사진 위에서도 칩 테두리가 읽히게 */
const Scrim = styled.div`
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.26) 0%, rgba(0, 0, 0, 0) 28%);
  pointer-events: none;
`

const glassChip = css`
  background: rgba(15, 15, 20, 0.45);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.18);
`

const RoleTag = styled.span<{ $monarch: boolean }>`
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: ${({ $monarch }) => ($monarch ? '#fde68a' : '#f0f0f0')};
  ${glassChip}
`

const PinBtn = styled.button<{ $active: boolean }>`
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  cursor: pointer;
  color: #ffffff;
  ${glassChip}
  opacity: ${({ $active }) => ($active ? 1 : 0)};
  transition: opacity ${MOTION_FAST}, background ${MOTION_FAST};

  ${({ $active }) =>
    $active &&
    css`
      background: #171717;
      border-color: rgba(255, 255, 255, 0.35);
    `}

  ${Card}:hover &,
  ${Card}:focus-within &,
  &:focus-visible {
    opacity: 1;
  }
  &:hover {
    background: ${({ $active }) => ($active ? BRAND.primaryHover : 'rgba(15, 15, 20, 0.7)')};
  }
  &:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  }
  /* 터치 기기는 hover가 없다 — 항상 보이게 */
  @media (hover: none) {
    opacity: 1;
  }
`

const NameRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
`

const Name = styled.div`
  min-width: 0;
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

/* $muted — 직함 대신 올린 가문. 직함보다 한 단 흐리게(직함인 척하지 않게) */
const Title = styled.div<{ $muted?: boolean }>`
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  color: ${({ theme, $muted }) =>
    $muted ? metaText({ theme }) : theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const Body = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px 11px;

  @media (max-width: 640px) {
    padding: 10px 10px 11px;
  }
`

const Row = styled.div<{ $pushDown?: boolean }>`
  ${({ $pushDown }) =>
    $pushDown &&
    css`
      margin-top: auto;
      padding-top: 6px;
    `}
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

const Years = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const YearPart = styled.span<{ $unknown?: boolean }>`
  ${({ $unknown, theme }) =>
    $unknown &&
    css`
      font-size: 11px;
      font-weight: 400;
      color: ${metaText({ theme })};
    `}
`

const ActivitySpan = styled.span`
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Dash = styled.span`
  margin: 0 3px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Age = styled.span`
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 500;
  color: ${metaText};
  white-space: nowrap;

  @media (max-width: 640px) {
    display: none;
  }
`

const Place = styled.span`
  min-width: 0;
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const FieldDot = styled.span`
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 5px 1px 0;
  border-radius: 50%;
  vertical-align: middle;
  background: var(--field);
`

const FieldDotBtn = styled.button`
  appearance: none;
  display: inline-block;
  width: 8px;
  height: 8px;
  margin: 0 5px 1px 0;
  padding: 0;
  border: none;
  border-radius: 50%;
  vertical-align: middle;
  background: var(--field);
  cursor: pointer;
  transition: transform ${MOTION_FAST};

  &:hover {
    transform: scale(1.3);
  }
`

const InlineMetaFilterBtn = styled.button`
  appearance: none;
  display: inline;
  padding: 0;
  margin: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
    border-radius: 3px;
  }
`

const FieldName = styled.span`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PlaceSub = styled.span`
  font-weight: 400;
  color: ${metaText};
`

const Influence = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const UnratedDash = styled.span`
  font-size: 12px;
  color: ${metaText};
`

/* ─── 컴팩트 행(리스트) 뷰 ────────────────────────────────────────────── */

export interface PersonRowListHeaderProps {
  sort: PersonSortKey
  order: EraGroupOrder
  onSortSelect: (key: PersonSortKey) => void
}

export function PersonRowListHeader({
  sort,
  order,
  onSortSelect,
}: PersonRowListHeaderProps) {
  const renderSortIndicator = (key: PersonSortKey) => {
    if (sort !== key) return null
    // 이름의 기본 방향(desc='정방향')은 가나다 오름차순, 연도·수명·영향력의 기본 방향은 내림차순
    const isAsc = key === 'name' ? order === 'desc' : order === 'asc'
    return isAsc ? (
      <FiArrowUp size={11} aria-hidden />
    ) : (
      <FiArrowDown size={11} aria-hidden />
    )
  }

  return (
    <RowHeaderBar role="row" aria-label="목록 열 머리글">
      <RowHeaderPinCol aria-hidden>
        <FiBookmark size={11} />
      </RowHeaderPinCol>
      <RowHeaderSortBtn
        type="button"
        $active={sort === 'name'}
        onClick={() => onSortSelect('name')}
        title="이름순 정렬"
      >
        인물 · 직함
        {renderSortIndicator('name')}
      </RowHeaderSortBtn>
      <RowHeaderScopeCol>분야 · 소속</RowHeaderScopeCol>
      <RowHeaderLifespanCol>
        <RowHeaderSortBtn
          type="button"
          $active={sort === 'year' || sort === 'deathYear' || sort === 'lifespan'}
          onClick={() => onSortSelect('year')}
          title="생몰(출생연도)순 정렬"
        >
          생몰
          {renderSortIndicator(
            sort === 'deathYear' || sort === 'lifespan' ? sort : 'year',
          )}
        </RowHeaderSortBtn>
      </RowHeaderLifespanCol>
      <RowHeaderScoreCol>
        <RowHeaderSortBtn
          type="button"
          $active={sort === 'influence'}
          onClick={() => onSortSelect('influence')}
          title="영향력순 정렬"
        >
          영향력
          {renderSortIndicator('influence')}
        </RowHeaderSortBtn>
      </RowHeaderScoreCol>
    </RowHeaderBar>
  )
}

function PersonRowItemBase({
  person,
  query,
  pinned,
  selected = false,
  onTogglePin,
  onOpen,
  onFilterCountry,
  onFilterField,
  onFilterFaction,
}: PersonCardProps) {
  const [imageFailed, setImageFailed] = useState(false)
  const resolvedImageUrl = person.profileImageUrl
    ? getUploadImageUrl(person.profileImageUrl) || person.profileImageUrl
    : null
  const showImage = !!resolvedImageUrl && !imageFailed
  const bioTooltip = useMemo(
    () =>
      person.biography
        ? person.biography
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 240)
        : undefined,
    [person.biography],
  )
  const role = person.isMonarch ? '군주' : person.isHeadOfState ? '국가원수' : null
  const lifespan = describePersonLifespan(person)
  const hasCountry = !!person.country && person.country !== '미상'
  const influenceRated = person.influence > 0
  const subtitle = person.primaryTitle ?? (person.faction || null)
  const factionInSubtitle = !person.primaryTitle && !!person.faction

  const ariaLabel = [
    person.name,
    role,
    hasCountry ? person.country : null,
    person.field,
    lifespan.ariaText,
    influenceRated ? `영향력 ${person.influence}` : '영향력 미평가',
    '상세 보기',
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <RowCard
      $pinned={pinned}
      $selected={selected}
      data-person-id={person.id}
      aria-current={selected ? 'true' : undefined}
      title={bioTooltip}
      onClick={() => onOpen(person.id)}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      style={{ ['--field' as string]: colorForField(person.field) }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen(person.id)
        }
      }}
    >
      <RowPinBtn
        $active={pinned}
        onClick={(event) => onTogglePin(person.id, event)}
        title={pinned ? '고정 해제' : '상단에 고정'}
        aria-label={pinned ? '핀 해제' : '핀 고정'}
        aria-pressed={pinned}
        type="button"
      >
        <FiBookmark size={14} fill={pinned ? 'currentColor' : 'none'} />
      </RowPinBtn>

      <RowAvatar>
        {showImage ? (
          <img
            src={resolvedImageUrl ?? undefined}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <EmptyPortrait />
        )}
      </RowAvatar>

      <RowIdentity>
        <RowNameLine>
          <RowName title={person.name}>{highlight(person.name, query)}</RowName>
          {role && <RowRoleBadge $monarch={person.isMonarch}>{role}</RowRoleBadge>}
        </RowNameLine>
        {subtitle && (
          <RowSubtitle title={subtitle} $muted={factionInSubtitle}>
            {highlight(subtitle, query)}
          </RowSubtitle>
        )}
      </RowIdentity>

      <RowScope>
        {person.field !== '기타' &&
          (onFilterField ? (
            <RowFieldFilterBtn
              type="button"
              title={`${person.field} 분야로 필터링`}
              onClick={(clickEvent) => {
                clickEvent.stopPropagation()
                onFilterField(person.field)
              }}
            >
              <FieldDot aria-hidden />
              <FieldName>{person.field}</FieldName>
            </RowFieldFilterBtn>
          ) : (
            <RowFieldTag>
              <FieldDot aria-hidden />
              <FieldName>{person.field}</FieldName>
            </RowFieldTag>
          ))}
        <RowCountryText>
          {hasCountry ? (
            onFilterCountry ? (
              <InlineMetaFilterBtn
                type="button"
                title={`${person.country} 국가로 필터링`}
                onClick={(clickEvent) => {
                  clickEvent.stopPropagation()
                  onFilterCountry(person.country)
                }}
              >
                {highlight(person.country, query)}
              </InlineMetaFilterBtn>
            ) : (
              highlight(person.country, query)
            )
          ) : (
            '국가 미상'
          )}
          {person.faction && !factionInSubtitle && (
            <PlaceSub>
              {' · '}
              {onFilterFaction ? (
                <InlineMetaFilterBtn
                  type="button"
                  title={`${person.faction} 가문·소속으로 검색`}
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation()
                    onFilterFaction(person.faction!)
                  }}
                >
                  {highlight(person.faction, query)}
                </InlineMetaFilterBtn>
              ) : (
                highlight(person.faction, query)
              )}
            </PlaceSub>
          )}
        </RowCountryText>
      </RowScope>

      <RowLifespan>
        <Years>
          {lifespan.kind === 'lifespan' ? (
            <>
              <YearPart $unknown={lifespan.bornUnknown}>
                {lifespan.bornText}
              </YearPart>
              <Dash>–</Dash>
              <YearPart $unknown={lifespan.diedUnknown}>
                {lifespan.diedText}
              </YearPart>
            </>
          ) : lifespan.kind === 'unknown' ? (
            <YearPart $unknown>{lifespan.fallbackLabel}</YearPart>
          ) : (
            <ActivitySpan>{lifespan.fallbackLabel}</ActivitySpan>
          )}
        </Years>
      </RowLifespan>

      <RowScore>
        {influenceRated ? (
          <Influence title={`영향력 ${person.influence}`}>
            {person.influence}
          </Influence>
        ) : (
          <UnratedDash aria-hidden>—</UnratedDash>
        )}
      </RowScore>
    </RowCard>
  )
}

export const PersonRowItem = memo(PersonRowItemBase)

export const PersonRowList = styled.div`
  container: personrowlist / inline-size;
  display: flex;
  flex-direction: column;
  border-top: 1px solid ${hairline};
  border-bottom: 1px solid ${hairline};
  background: ${surface};
`

const rowGridColumns = css`
  display: grid;
  grid-template-columns: 28px 34px minmax(180px, 1.4fr) minmax(160px, 1.3fr) minmax(130px, 0.9fr) 64px;
  align-items: center;
  gap: 10px;

  @container personrowlist (max-width: 760px) {
    grid-template-columns: 26px 32px minmax(140px, 1fr) auto 56px;
  }
  @container personrowlist (max-width: 520px) {
    grid-template-columns: 24px 30px minmax(0, 1fr) auto;
    gap: 8px;
  }
  @media (max-width: 900px) {
    grid-template-columns: 26px 32px minmax(140px, 1fr) auto 56px;
  }
  @media (max-width: 640px) {
    grid-template-columns: 24px 30px minmax(0, 1fr) auto;
    gap: 8px;
  }
`

const RowHeaderBar = styled.div`
  ${rowGridColumns}
  padding: 6px 14px 6px 10px;
  min-height: 32px;
  border-bottom: 1px solid ${hairline};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#fafafa'};
  font-size: 11px;
  font-weight: 600;
  color: ${metaText};
  user-select: none;

  @container personrowlist (max-width: 520px) {
    padding: 6px 10px;
  }
  @media (max-width: 640px) {
    padding: 6px 10px;
  }
`

const RowHeaderPinCol = styled.span`
  grid-column: 1 / 3;
  display: inline-flex;
  align-items: center;
  padding-left: 7px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RowHeaderSortBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 4px;
  margin: -2px -4px;
  border: none;
  border-radius: 4px;
  background: transparent;
  font: inherit;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  color: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? '#f0f0f0' : '#171717') : theme.colors.text.tertiary};
  cursor: pointer;
  white-space: nowrap;
  transition: color ${MOTION_FAST}, background ${MOTION_FAST};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)'};
  }
  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }
`

const RowHeaderScopeCol = styled.span`
  @container personrowlist (max-width: 760px) {
    display: none;
  }
  @media (max-width: 900px) {
    display: none;
  }
`

const RowHeaderLifespanCol = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;

  @container personrowlist (max-width: 520px) {
    display: none;
  }
  @media (max-width: 640px) {
    display: none;
  }
`

const RowHeaderDivider = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.6;
`

const RowHeaderScoreCol = styled.span`
  display: flex;
  justify-content: flex-end;
`

const RowCard = styled.div<{ $pinned?: boolean; $selected?: boolean }>`
  ${rowGridColumns}
  padding: 7px 14px 7px 10px;
  min-height: 46px;
  background: ${surface};
  cursor: pointer;
  transition: background ${MOTION_FAST};

  & + & {
    border-top: 1px solid ${hairline};
  }
  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1e' : '#fafafa')};
    box-shadow: inset 3px 0 0 var(--field, ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')});
  }
  &:focus-visible {
    outline: none;
    box-shadow: inset ${BRAND.focusRing};
  }
  ${({ $pinned, $selected, theme }) =>
    $pinned &&
    !$selected &&
    css`
      background: ${theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.06)'
        : 'rgba(245, 158, 11, 0.04)'};
    `}
  ${({ $selected, theme }) =>
    $selected &&
    css`
      background: ${theme.mode === 'dark' ? BRAND.primarySoftDark : BRAND.primarySoft};
      box-shadow: inset 3px 0 0 ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    `}

  @container personrowlist (max-width: 520px) {
    padding: 8px 10px;
  }
  @media (max-width: 640px) {
    padding: 8px 10px;
  }
`

const RowPinBtn = styled.button<{ $active: boolean }>`
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  color: ${({ $active, theme }) =>
    $active ? '#f59e0b' : theme.colors.text.tertiary};
  opacity: ${({ $active }) => ($active ? 1 : 0.45)};
  transition: opacity ${MOTION_FAST}, color ${MOTION_FAST}, background ${MOTION_FAST};

  ${RowCard}:hover &,
  &:focus-visible {
    opacity: 1;
  }
  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ $active, theme }) =>
      $active ? '#d97706' : theme.colors.text.primary};
  }
`

const RowAvatar = styled.div`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid ${hairline};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1b1f' : '#f4f5f7')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    display: block;
  }
`

const RowIdentity = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
`

const RowNameLine = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

const RowName = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const RowRoleBadge = styled.span<{ $monarch: boolean }>`
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ $monarch, theme }) =>
    $monarch
      ? theme.mode === 'dark'
        ? '#fcd34d'
        : '#b45309'
      : theme.mode === 'dark'
        ? '#e8e8e8' : '#171717'};
  background: ${({ $monarch, theme }) =>
    $monarch
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.16)'
        : 'rgba(245, 158, 11, 0.12)'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.1)'};
`

const RowSubtitle = styled.span<{ $muted?: boolean }>`
  font-size: 11.5px;
  color: ${({ theme, $muted }) =>
    $muted ? metaText({ theme }) : theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const RowScope = styled.div`
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  @container personrowlist (max-width: 760px) {
    display: none;
  }
  @media (max-width: 900px) {
    display: none;
  }
`

const RowFieldTag = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
`

const RowFieldFilterBtn = styled.button`
  appearance: none;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 1px 4px;
  margin: -1px -4px;
  border: none;
  border-radius: 4px;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }
`

const RowCountryText = styled.span`
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const RowLifespan = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  white-space: nowrap;

  @container personrowlist (max-width: 520px) {
    display: none;
  }
  @media (max-width: 640px) {
    display: none;
  }
`

const RowScore = styled.div`
  display: flex;
  justify-content: flex-end;
`
