import { useEffect, useState } from 'react'

import styled, { css } from 'styled-components'

import { CATEGORY_TOKENS } from '@/entities/government-position/model/category-tokens'
import type { PositionCategory } from '@/entities/government-position/model/types'
import { getUploadImageUrl } from '@/shared/api/upload'
import type {
  AdjacencyNeighbor,
  ReignAdjacencyEntry,
} from '@/shared/api/person-reign-adjacency'

import {
  neighborCategory,
  neighborLabel,
  neighborPolity,
  neighborSpan,
  successionVocabulary,
} from './succession-box.lib'
import { subSectionSeam } from './sub-section-seam'

interface SuccessionBoxProps {
  entry: ReignAdjacencyEntry
  /** 앵커(이 재위) 라벨 — aria용 */
  anchorLabel: string
  /** 앵커가 속한 정체명 — 이웃 정체가 다르면(왕→공화국) 칩에 정체 태그 노출 */
  anchorPolity: string | null
  /** 칩 클릭 → 인물 모달 스택 (페이지 이탈 없음) */
  onPersonClick: (personId: string) => void
}

/**
 * 「같은 국가 전/후 재위(승계)」 박스 — 각 수장급 카드 안에 좌우(← 선대 · 후대 →)
 * 선형으로 붙는다(동시대 수장의 가로 병렬 스트립과 시각언어 분리). 발견은 배치
 * 엔드포인트(GET /persons/:id/reign-adjacency) 응답을 recordId로 조인해 렌더만 한다
 * (검토서 docs/person-reign-neighbors-review.md §3.3).
 *
 * 이웃은 서버가 앵커의 승계 축(국가원수 ⊥ 정부수반)으로 이미 좁혀서 준다 — 총리 카드에
 * 군주가 섞이지 않으므로, 여기 어휘도 앵커 종류(재위/재임)를 따른다.
 */
export function SuccessionBox({
  entry,
  anchorLabel,
  anchorPolity,
  onPersonClick,
}: SuccessionBoxProps) {
  const hasAny =
    entry.predecessors.length > 0 || entry.successors.length > 0
  if (!hasAny) return null
  const vocabulary = successionVocabulary(entry.subjectIsMonarchical)

  return (
    <Box aria-label={`${anchorLabel} 승계`}>
      <Column>
        <ColumnHead aria-hidden>← {vocabulary.predecessor}</ColumnHead>
        <NeighborGroups
          neighbors={entry.predecessors}
          directionLabel={vocabulary.predecessor}
          anchorPolity={anchorPolity}
          onPersonClick={onPersonClick}
          emptyText={`이전 ${vocabulary.recordNoun} 기록 없음`}
        />
      </Column>
      <Divider aria-hidden />
      <Column>
        <ColumnHead aria-hidden>{vocabulary.successor} →</ColumnHead>
        <NeighborGroups
          neighbors={entry.successors}
          directionLabel={vocabulary.successor}
          anchorPolity={anchorPolity}
          onPersonClick={onPersonClick}
          emptyText={`다음 ${vocabulary.recordNoun} 기록 없음`}
        />
      </Column>
    </Box>
  )
}

/** 이웃 정체가 앵커와 다르면 그 정체명(왕정→공화정 전환 등), 같으면 null */
function crossPolityOf(
  neighbor: AdjacencyNeighbor,
  anchorPolity: string | null,
): string | null {
  const polity = neighborPolity(neighbor.record)
  return polity && polity !== anchorPolity ? polity : null
}

/**
 * 한 칼럼의 이웃 — 같은 국가 이웃을 먼저, 다른 국가(정체 전환)로 이어지는 이웃은 그 아래
 * '다른 국가로 이어짐' 구분선 뒤에 따로 모은다. 같은 국가 승계선이 본선이고, 국경을 넘는
 * 연결은 맥락이라 한눈에 갈라 보이게.
 */
function NeighborGroups({
  neighbors,
  directionLabel,
  anchorPolity,
  onPersonClick,
  emptyText,
}: {
  neighbors: AdjacencyNeighbor[]
  directionLabel: string
  anchorPolity: string | null
  onPersonClick: (personId: string) => void
  emptyText: string
}) {
  if (neighbors.length === 0) return <EmptyNote>{emptyText}</EmptyNote>
  const sameCountry = neighbors.filter(
    (neighbor) => crossPolityOf(neighbor, anchorPolity) == null,
  )
  const otherCountry = neighbors.filter(
    (neighbor) => crossPolityOf(neighbor, anchorPolity) != null,
  )
  const renderChip = (neighbor: AdjacencyNeighbor) => (
    <NeighborChip
      key={neighbor.record.recordId}
      neighbor={neighbor}
      directionLabel={directionLabel}
      anchorPolity={anchorPolity}
      onPersonClick={onPersonClick}
    />
  )
  return (
    <>
      {sameCountry.map(renderChip)}
      {otherCountry.length > 0 && (
        <>
          <CrossCountryLabel $leading={sameCountry.length > 0}>
            <span aria-hidden>⇄</span> 다른 국가로 이어짐
          </CrossCountryLabel>
          {otherCountry.map(renderChip)}
        </>
      )}
    </>
  )
}

function NeighborChip({
  neighbor,
  directionLabel,
  anchorPolity,
  onPersonClick,
}: {
  neighbor: AdjacencyNeighbor
  directionLabel: string
  anchorPolity: string | null
  onPersonClick: (personId: string) => void
}) {
  const category = neighborCategory(neighbor.record)
  const label = neighborLabel(neighbor)
  const span = neighborSpan(neighbor)
  // 이웃 정체가 앵커와 다르면(왕정→공화정 전환 등) 정체 태그로 명시하고 칩 전체를 '다른 국가' 톤으로
  const crossPolity = crossPolityOf(neighbor, anchorPolity)
  const isCross = crossPolity != null

  const ariaBase = `${label} — ${directionLabel} ${CATEGORY_TOKENS[category].label} ${span}${
    isCross ? ` (다른 국가: ${crossPolity})` : ''
  }`
  const body = (
    <>
      <ChipAvatarOrGlyph
        profileImageUrl={neighbor.person.profileImageUrl}
        category={category}
        isCross={isCross}
      />
      <ChipText>
        <ChipNameRow>
          <ChipName $cross={isCross}>{label}</ChipName>
          {neighbor.isSelf && <SelfTag>본인</SelfTag>}
          {neighbor.overlapsAnchor && <OverlapTag>공동·중첩</OverlapTag>}
        </ChipNameRow>
        <ChipMetaRow>
          {crossPolity && (
            <PolityTag>
              <span aria-hidden>⇄ </span>
              {crossPolity}
            </PolityTag>
          )}
          <ChipSpan>{span}</ChipSpan>
        </ChipMetaRow>
      </ChipText>
    </>
  )

  // isSelf: 본인의 다른 재위 단계(복위·공동→단독) — 같은 페이지에 이미 카드로 있으므로
  //   딥링크 비활성(same-route 재클릭 no-op 회피). isOwned=false: 타계정 상세 진입 불가.
  const clickable = !neighbor.isSelf && neighbor.person.isOwned
  if (!clickable) {
    return (
      <ChipStatic
        title={
          neighbor.isSelf
            ? '본인의 다른 재위 — 위 재임·재위 카드를 참조하세요'
            : '다른 계정 소유 인물 — 상세를 열 수 없습니다'
        }
        aria-label={`${ariaBase}${neighbor.isSelf ? ' (본인)' : ' (다른 계정 소유)'}`}
      >
        {body}
      </ChipStatic>
    )
  }
  return (
    <ChipButton
      type="button"
      aria-label={ariaBase}
      onClick={() => onPersonClick(neighbor.person.id)}
    >
      {body}
    </ChipButton>
  )
}

/**
 * 칩 아바타 — 업로드 상대경로를 절대화(분리 오리진 안전)하고, 로드 실패 시 카테고리
 * 글리프로 강등해 깨진 이미지가 정본 UI로 남지 않게 한다 (contemporaries-strip 규약).
 */
function ChipAvatarOrGlyph({
  profileImageUrl,
  category,
  isCross,
}: {
  profileImageUrl: string | null
  category: PositionCategory
  /** 다른 국가 이웃 — 아바타 고리를 점선으로 */
  isCross: boolean
}) {
  const resolvedSrc = profileImageUrl
    ? getUploadImageUrl(profileImageUrl) || profileImageUrl
    : null
  const [imageBroken, setImageBroken] = useState(false)
  useEffect(() => {
    setImageBroken(false)
  }, [resolvedSrc])

  if (!resolvedSrc || imageBroken) {
    return (
      <ChipGlyph $category={category} $cross={isCross} aria-hidden>
        {CATEGORY_TOKENS[category].glyph}
      </ChipGlyph>
    )
  }
  return (
    <ChipAvatar
      src={resolvedSrc}
      alt=""
      $cross={isCross}
      aria-hidden
      onError={() => setImageBroken(true)}
    />
  )
}

/* 인셋 박스가 아니라 점선 seam — 항목 행 안의 소섹션(승계)을 AchievementSection과
   동일한 방언으로 구분한다(컨테이너 배경·보더 중첩 금지). 양쪽 열은 모두 좌측 정렬로 맞춘다. */
const Box = styled.nav`
  ${({ theme }) => subSectionSeam(theme)}
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: start;
  gap: 16px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
    gap: 10px;
  }
`

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  align-items: flex-start;
  background: transparent;
  border: none;
  padding: 0;
`

const ColumnHead = styled.div`
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Divider = styled.div`
  align-self: stretch;
  width: 1px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(15, 23, 42, 0.08)'};

  @media (max-width: 520px) {
    display: none;
  }
`

/* 보더·배경을 걷어낸 무박스 칩 — 항목 서피스 → (박스 없음) → 아바타+텍스트 행.
   hover 배경 워시 + focus 아웃라인만 어포던스로 남긴다. */
const chipSurfaceCss = css`
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
  padding: 4px 7px 4px 4px;
  border-radius: 8px;
  text-align: left;
  border: none;
  background: transparent;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e2e8f0' : theme.colors.text.primary};
`

const ChipButton = styled.button`
  ${chipSurfaceCss}
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.05)'
        : 'rgba(15, 23, 42, 0.04)'};
  }
  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: 2px;
  }
`

/** 본인 다른 재위 / 타계정 소유 — 상세 진입 불가라 비클릭. 시각적으로도 살짝 가라앉힘 */
const ChipStatic = styled.span`
  ${chipSurfaceCss}
  cursor: default;
  opacity: 0.72;
`

/**
 * 아바타 고리 — 같은 국가는 실선(본선 승계), 다른 국가는 점선 인디고(국경을 넘는 연결).
 * outline이라 크기가 변하지 않아 두 종류가 한 칼럼에 섞여도 행 높이가 같다.
 */
const avatarRingCss = css<{ $cross: boolean }>`
  outline: ${({ theme, $cross }) =>
    $cross
      ? `1.5px dashed ${theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.75)' : 'rgba(26, 115, 232, 0.6)'}`
      : `1.5px solid ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 23, 42, 0.18)'}`};
  outline-offset: 1.5px;
`

const ChipAvatar = styled.img<{ $cross: boolean }>`
  width: 26px;
  height: 26px;
  border-radius: 50%;
  object-fit: cover;
  flex: 0 0 auto;
  ${avatarRingCss}
`

const ChipGlyph = styled.span<{ $category: PositionCategory; $cross: boolean }>`
  ${avatarRingCss}
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  font-size: 12px;
  line-height: 1;
  background: ${({ theme, $category }) =>
    theme.mode === 'dark'
      ? CATEGORY_TOKENS[$category].chip.dark.background
      : CATEGORY_TOKENS[$category].chip.light.background};
  color: ${({ theme, $category }) =>
    theme.mode === 'dark'
      ? CATEGORY_TOKENS[$category].chip.dark.color
      : CATEGORY_TOKENS[$category].chip.light.color};
`

const ChipText = styled.span`
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
`

const ChipNameRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

/** 다른 국가 이웃은 이름을 한 단계 가라앉혀 같은 국가 승계선이 먼저 읽히게 */
const ChipName = styled.span<{ $cross: boolean }>`
  font-size: 12px;
  font-weight: ${({ $cross }) => ($cross ? 500 : 600)};
  ${({ theme, $cross }) => ($cross ? `color: ${theme.colors.text.secondary};` : '')}
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ChipMetaRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const ChipSpan = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const tagCss = css`
  flex: 0 0 auto;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
`

/** 정체 전환 태그 — 왕정→공화정 등 이웃 정체가 앵커와 다를 때 */
const PolityTag = styled.span`
  ${tagCss}
  ${({ theme }) =>
    theme.mode === 'dark'
      ? 'background: rgba(26, 115, 232, 0.18); color: #a8c7fa;'
      : 'background: rgba(26, 115, 232, 0.1); color: #0b57d0;'}
`

/** 공동·중첩 재위 — 순수 승계가 아님(공동군주·대립왕) */
const OverlapTag = styled.span`
  ${tagCss}
  ${({ theme }) =>
    theme.mode === 'dark'
      ? 'background: rgba(245, 158, 11, 0.18); color: #fbbf24;'
      : 'background: rgba(245, 158, 11, 0.12); color: #b45309;'}
`

/** 대상 본인의 다른 재위 단계(복위·공동→단독) */
const SelfTag = styled.span`
  ${tagCss}
  ${({ theme }) =>
    theme.mode === 'dark'
      ? 'background: rgba(255, 255, 255, 0.1); color: #d1d5db;'
      : 'background: rgba(0, 0, 0, 0.06); color: #4b5563;'}
`

/** 같은 국가 이웃과 다른 국가 이웃 사이의 구분 라벨 — 점선 위쪽 경계 + 인디고 소문자 라벨 */
const CrossCountryLabel = styled.div<{ $leading: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: stretch;
  margin-top: ${({ $leading }) => ($leading ? '4px' : '0')};
  padding-top: ${({ $leading }) => ($leading ? '6px' : '0')};
  border-top: ${({ theme, $leading }) =>
    $leading
      ? `1px dashed ${theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.28)' : 'rgba(26, 115, 232, 0.22)'}`
      : 'none'};
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
`

const EmptyNote = styled.p`
  margin: 0;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
