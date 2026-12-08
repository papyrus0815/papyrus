/**
 * Detail Panel Styled Components
 * 상세 패널 관련 스타일 — ledger polish 적용 (transform/lift 제거, 토큰 사용).
 *
 * 표시 책임 분리:
 *   - desktop (>=1200px): CatalogSplit grid의 두 번째 컬럼이 호스트
 *   - mobile (<1200px): CatalogDetailDrawer가 호스트 (PageStyles.DetailPanelHost)
 *   → DetailPanel 자체는 *어디에 있든 항상 표시*. 이전 `display:none` 분기는 drawer 안에서도
 *      숨기는 버그였음 — 제거.
 */
import styled, { css } from 'styled-components'

import { BRAND, DANGER, MOTION, SHADOW } from './theme'

/**
 * Detail panel root — `<section>` (이전 `<aside>`는 drawer dialog 안에 들어가면 SR semantics 충돌).
 * mobile drawer 안에서도 표시되어야 하므로 `display:none` 분기 제거.
 */
export const DetailPanel = styled.section`
  height: 100%;
  border-radius: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  position: relative;
  background: ${({ theme }) => theme.colors.background.primary};
  border: none;
  border-left: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#e5e5e5')};

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(0, 0, 0, 0.14)'};
    border-radius: 3px;
  }
  &::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.24)'
        : 'rgba(0, 0, 0, 0.24)'};
  }

  /* drawer 안에서는 자체 border-left 제거 (DetailPanelHost가 border-left 가짐) */
  [data-catalog-drawer] & {
    border-left: none;
  }

  @media (max-width: 1200px) {
    border-left: none;
    border-radius: 0;
  }
`

/**
 * 상세 패널 본문.
 *
 * ⚠️ **측정(measure) 보호가 필요하다.** 전폭 전환에서 패널 폭이 440px 고정 →
 * `clamp(400px, 22vw, 620px)`로 유동이 됐다(layout.styles의 CatalogSplit). 상한이 없으면
 * 3440에서 본문 한 줄이 과하게 길어져, "목록은 105자/줄인데 패널은 30자/줄"이라는 예전
 * 역전이 **반대 방향으로** 재발한다.
 *
 * ch 단위는 폰트 크기를 따라가므로 한글에서도 대략 맞는다(72ch ≈ 한글 36자 안팎).
 * 히어로 이미지·메타 그리드는 패널 폭 전체를 쓰고, **텍스트 블록만** 이 상한을 받는다 —
 * 그래서 여기가 아니라 문단·서술 컴포넌트에 거는 것이 아니라, 컨테이너에서 중앙정렬로
 * 처리한다(자식이 stretch면 이미지도 같이 좁아진다).
 */
export const DetailPanelContent = styled.div`
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;

  /* 읽기 지면 상한 — 패널이 넓어질 때만 실제로 걸린다(좁을 땐 no-op). */
  > * {
    max-width: 72ch;
    margin-inline: auto;
    width: 100%;
  }

  /* 히어로는 지면 전체를 쓴다 — 상한을 받으면 좌우에 흰 띠가 생긴다.
   *
   * ⚠️ width: auto 가 **필수**다(styled 리터럴 안이라 백틱을 쓸 수 없다).
   * 바로 위 규칙의 width: 100% 가 figure에도 걸리면 '부모 폭 100% + 자기 좌우 마진 32px'이
   * 돼 패널 밖으로 16px 삐져나간다 — 실측 패널 1182~1580인데 figure 1198~1596으로,
   * 히어로 이미지 오른쪽이 카드 경계에서 잘렸다. auto면 flex stretch가 마진을 뺀 폭을 준다. */
  > figure {
    max-width: none;
    width: auto;
  }
`

/**
 * Hero image / category chip은 새 `HeroFigure` + `CategoryChip`으로 대체됨 (위젯에서 사용).
 * 이전 컴포넌트는 사용처 0이라 제거.
 */

export const DetailPanelEmpty = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 400px;
  padding: 40px 24px;
  position: relative;
  @media (max-width: 768px) { min-height: 320px; padding: 32px 20px; }
`

/* EmptyResults(40px+18px)와 비례 통일 */
export const DetailPanelEmptyIcon = styled.div`
  position: relative;
  z-index: 1;
  width: 40px;
  height: 40px;
  margin-bottom: 12px;
  border-radius: 50%;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? BRAND.primarySoftDark : BRAND.primarySoft};
  display: flex;
  align-items: center;
  justify-content: center;

  svg {
    width: 18px;
    height: 18px;
    color: ${({ theme }) =>
      theme.mode === 'dark' ? BRAND.primaryTextOnDark : BRAND.primary};
  }
`

export const DetailPanelEmptyContent = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
`

export const DetailPanelEmptyTitle = styled.h3`
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  @media (max-width: 768px) { font-size: 14px; }
`

export const DetailPanelEmptyDescription = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};

  @media (max-width: 768px) {
    font-size: 12px;
  }
`

/**
 * 헤더 — sticky top. 본문 길어져도 제목/액션 항상 보임.
 * 배경색은 panel surface와 동일 (불투명) — 스크롤 시 본문이 비치지 않게.
 */
export const DetailPanelHeader = styled.div<{ $expanded?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 20px;
  /*
   * sticky는 **접힌 요약일 때만**. 요약을 펼치면 이 헤더가 실측 500px(패널 819px의 61%)이
   * 되는데, 그대로 붙어 있으면 스크롤을 아무리 내려도 본문에 남는 자리가 300px뿐이다 —
   * 화면 대부분을 차지한 채 따라다니는 '고정 머리글'이 된다. 펼친 요약은 크롬이 아니라
   * 사용자가 방금 요청한 **본문**이므로 함께 흘러가는 게 맞다. 선택이 바뀌면 접힘으로
   * 되돌아가므로(위젯의 useEffect) sticky도 자동으로 복귀한다.
   */
  position: ${({ $expanded }) => ($expanded ? 'static' : 'sticky')};
  top: 0;
  z-index: 2;
  background: ${({ theme }) => theme.colors.background.primary};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};

  @media (max-width: 768px) {
    padding: 14px 16px;
  }
`

export const DetailTitleRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
`

export const DetailTitle = styled.h2`
  margin: 0;
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.32;
  color: ${({ theme }) => theme.colors.text.primary};
  flex: 1;
  min-width: 0;
`

export const DetailCloseButton = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-top: -2px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)'};
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5'};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }
`

export const DetailDescription = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const DetailSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 20px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#efefef')};

  @media (max-width: 768px) {
    padding: 14px 16px;
  }
`

/**
 * 구역 머리글(하위 사건 · 배경 · 여파).
 *
 * brand blue(#2563eb)였다. 이 패널에서 파랑이 맡고 있던 일이 이미 다섯 가지였다 —
 * '더 보기' 토글 · '상세 보기' CTA · '상위 사건' 링크 · 관련국 칩 글자 · 그리고 이 머리글.
 * 그중 넷은 누를 수 있고 머리글만 누를 수 없는데 옷이 같아서, 읽는 쪽에서는 '하위 사건 (4개)'이
 * 링크로 보였다. 파랑은 **누를 수 있는 것**에만 남기고 머리글은 중립색 + 굵기로 선다.
 *
 * text-transform: uppercase도 걷어낸다 — 이 지면의 머리글은 전부 한글이라 no-op이었다.
 */
export const DetailSectionTitle = styled.h3`
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  letter-spacing: 0.04em;
`

export const DetailStatsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
`

export const DetailStatCard = styled.div`
  border-radius: 8px;
  padding: 12px;
  display: flex;
  gap: 8px;
  align-items: flex-start;
  ${({ theme }) => theme.mode === 'dark' ? css`
    background: #202020;
    border: 1px solid #2c2c2c;
  ` : css`
    background: #fafafa;
    border: 1px solid #e5e5e5;
  `}

  svg { color: ${({ theme }) => theme.colors.text.secondary}; flex-shrink: 0; margin-top: 2px; width: 16px; height: 16px; }
  div { display: flex; flex-direction: column; gap: 3px; }
  small { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: ${({ theme }) => theme.colors.text.tertiary}; }
  strong { font-size: 13px; font-weight: 600; color: ${({ theme }) => theme.colors.text.primary}; }
`

export const DetailText = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const DetailFiguresList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const DetailFigureCard = styled.div`
  border-radius: 8px;
  padding: 10px;
  display: flex;
  gap: 10px;
  align-items: center;
  div { display: flex; flex-direction: column; gap: 2px; }
  ${({ theme }) => theme.mode === 'dark' ? css`
    background: #202020;
    border: 1px solid #2c2c2c;
    strong { font-size: 12px; color: ${theme.colors.text.primary}; }
    span { font-size: 11px; color: ${theme.colors.text.secondary}; }
    small { font-size: 10px; color: ${theme.colors.text.tertiary}; }
  ` : css`
    background: #fafafa;
    border: 1px solid #e5e5e5;
    strong { font-size: 12px; color: ${theme.colors.text.primary}; }
    span { font-size: 11px; color: ${theme.colors.text.secondary}; }
    small { font-size: 10px; color: ${theme.colors.text.tertiary}; }
  `}
`

export const DetailFigureAvatar = styled.span`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2a2a2a' : '#efefef'};
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 11px;
  flex-shrink: 0;
`

export const DetailCountriesGrid = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

export const DetailCountryTag = styled.span`
  padding: 4px 8px;
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242424' : '#f2f2f2'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11px;
  font-weight: 600;
`

export const DetailChildrenList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

/**
 * 하위 사건 항목의 날짜 — 제목 바로 아래 한 줄.
 * 예전엔 드로어의 하위 목록에 날짜가 아예 없어, 목록에서 보던 시간 순서와 대조할 수
 * 없었다(검토 DISC-7). `span` 규칙(요약)과 색·크기를 나눠 두 줄이 구별되게 한다.
 */
export const DetailChildDate = styled.time`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 하위 사건 목록 하단 액션 줄 — '더 보기'와 '전체 계층 구조 보기'. */
export const DetailChildrenMoreRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
`

/** '나머지 N개 더 보기' — 텍스트 버튼. */
export const DetailChildrenMoreButton = styled.button`
  border: none;
  background: transparent;
  padding: 4px 0;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
  text-decoration: underline dotted;
  text-underline-offset: 2px;

  &:hover {
    text-decoration: underline solid;
  }
`

export const DetailChildItem = styled.button`
  border-radius: 8px;
  padding: 10px 12px;
  text-align: left;
  cursor: pointer;
  transition: background ${MOTION.fast}, border-color ${MOTION.fast};
  display: flex;
  flex-direction: column;
  gap: 4px;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: #202020;
          border: 1px solid #2c2c2c;
          strong { font-size: 12px; font-weight: 600; color: #f0f0f0; }
          span { font-size: 11px; line-height: 1.4; color: #a3a3a3; }
          &:hover {
            border-color: #3d3d3d;
            background: #262626;
          }
        `
      : css`
          background: #fafafa;
          border: 1px solid #e5e5e5;
          strong { font-size: 12px; font-weight: 600; color: #171717; }
          span { font-size: 11px; line-height: 1.4; color: #666666; }
          &:hover {
            border-color: #cccccc;
            background: #f2f2f2;
          }
        `}

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const DetailActions = styled.div`
  padding: 12px 16px;
  ${({ theme }) => theme.mode === 'dark' ? css`
    border-top: 1px solid #262626;
    background: #1c1c1c;
  ` : css`
    border-top: 1px solid #e5e5e5;
    background: #fafafa;
  `}
`

export const SecondaryActionsRow = styled.div`
  display: flex;
  gap: 8px;
`

export const SecondaryActionButton = styled.button`
  flex: 1;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background ${MOTION.fast}, border-color ${MOTION.fast};
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  white-space: nowrap;
  svg { width: 13px; height: 13px; }
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          color: #e8e8e8;
          background: #222222;
          border: 1px solid #303030;
          &:hover {
            border-color: #404040;
            background: #2a2a2a;
            color: #ffffff;
          }
        `
      : css`
          color: #1f1f1f;
          background: #ffffff;
          border: 1px solid #e5e5e5;
          &:hover {
            border-color: #cccccc;
            background: #f5f5f5;
            color: #111111;
          }
        `}
`

export const ViewAllHierarchyButton = styled.button`
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          color: #e8e8e8;
          background: #222222;
          border: 1px solid #303030;
          &:hover {
            border-color: #404040;
            background: #2a2a2a;
          }
        `
      : css`
          color: #1f1f1f;
          background: #fafafa;
          border: 1px solid #e5e5e5;
          &:hover {
            border-color: #cccccc;
            background: #f0f0f0;
          }
        `}
`

/* Timeline View styled 6종(TimelineContainer·EventCard·EventDate·EventTitle·
   EventSummary·Importance)은 v3 이전부터 사용처 0의 죽은 코드 — 삭제(검토 R42).
   타임라인 뷰는 이후 목록에 흡수돼 위젯째 사라졌다(docs/event-timeline-merged-into-list.md) —
   시간 비례 막대는 목록 기간 열이 그린다(widgets/event-list-compact/lib/year-span.ts). */

// Tree View
export const TreeContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const TreeNodeWrapper = styled.div<{ $depth: number }>`
  margin-left: ${({ $depth }) => $depth * 32}px;
  position: relative;

  ${({ $depth }) => $depth > 0 && `
    &::before {
      content: '';
      position: absolute;
      left: -16px;
      top: 20px;
      width: 12px;
      height: 2px;
      background: rgba(128, 128, 128, 0.35);
    }

    &::after {
      content: '';
      position: absolute;
      left: -16px;
      top: 0;
      bottom: 50%;
      width: 2px;
      background: rgba(128, 128, 128, 0.22);
    }
  `}
`

export const TreeNodeCard = styled.div<{
  $depth: number
  $importance: 'critical' | 'major' | 'notable'
}>`
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 10px;
  transition: border-color 0.15s, background 0.15s;
  border: 1px solid ${({ theme }) => theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5'};
  border-left: 3px solid ${({ $importance, theme }) => {
    switch ($importance) {
      case 'critical': return 'rgba(239, 68, 68, 0.55)'
      case 'major': return 'rgba(251, 191, 36, 0.55)'
      default: return theme.mode === 'dark' ? '#525252' : '#a3a3a3'
    }
  }};
  ${({ theme, $depth }) => theme.mode === 'dark' ? css`
    background: ${$depth === 0 ? '#222222' : '#1d1d1d'};
    &:hover { background: #262626; }
  ` : css`
    background: ${$depth === 0 ? '#fafafa' : '#ffffff'};
    &:hover { background: #f4f4f4; }
  `}
`

export const TreeNodeHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
`

export const TreeNodeTitle = styled.h4`
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  flex: 1;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TreeImportanceBadge = styled.span<{
  $importance: 'critical' | 'major' | 'notable'
}>`
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: ${({ $importance, theme }) => {
    switch ($importance) {
      case 'critical': return 'rgba(239, 68, 68, 0.15)'
      case 'major': return 'rgba(251, 191, 36, 0.15)'
      default: return theme.mode === 'dark' ? '#2a2a2a' : '#efefef'
    }
  }};
  color: ${({ $importance, theme }) => {
    switch ($importance) {
      case 'critical': return '#dc2626'
      case 'major': return '#d97706'
      default: return theme.colors.text.secondary
    }
  }};
`

export const TreeNodeDate = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 600;
  margin-bottom: 6px;
`

export const TreeNodeSummary = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const TreeNodeChildren = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const SummaryIconButton = styled.button`
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)'};
  padding: 4px 6px;
  border-radius: 6px;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background ${MOTION.fast}, color ${MOTION.fast};
  flex-shrink: 0;
  margin-left: 6px;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.11)'};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

// ─────────────────────────────────────────────────────────────────────────────
// EventDetailPanel 위젯 전용 스타일 — 이전엔 위젯 안 inline. detail.styles로 hoist.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Hero image — 패널 폭 fit. 16px 좌우 여백만. CLS 방지를 위해 height는 skeleton과 일치.
 *
 * `$empty`(대표 이미지 없음)일 때는 **높이를 예약하지 않는다**. 실측 293건 중 대표 이미지를
 * 가진 사건은 **19건(6.5%)** — 나머지 274건에서는 헤더 바로 아래 200px짜리 점선 빈 상자가
 * 지면의 첫 화면을 차지하고, 분류·기간·관련국 같은 실제 내용은 그만큼 접힌 아래로 밀렸다.
 * 추가 동선은 남기되(발견성) 높이는 한 줄짜리 띠로 줄인다.
 */
export const HeroFigure = styled.figure<{ $empty?: boolean }>`
  margin: 14px 20px 0;
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  height: ${({ $empty }) => ($empty ? '40px' : '200px')};
  background-color: ${({ theme, $empty }) =>
    $empty
      ? 'transparent'
      : theme.mode === 'dark'
        ? '#202020'
        : '#f4f4f4'};

  @media (max-width: 768px) {
    margin: 12px 16px 0;
  }
`

export const HeroImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
`

export const HeroPlaceholder = styled.button`
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: row;
  gap: 6px;
  background: transparent;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark' ? '#333333' : '#d8d8d8'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color ${MOTION.fast}, background ${MOTION.fast},
    color ${MOTION.fast};
  font-family: inherit;

  svg {
    opacity: 0.55;
  }

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#4a4a4a' : '#b5b5b5'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)'};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/**
 * Action toolbar — icon ghost group + 우측 filled primary CTA.
 * primary는 페이지 단 CreateEventButton과 동일 톤 (filled indigo).
 */
export const ActionButtonRow = styled.div`
  display: flex;
  align-items: center;
  /*
   * 묶음 사이 간격(10) > 묶음 안 간격(2). 예전에는 여섯 버튼이 전부 같은 6px 간격이라
   * '이전/다음'(목록 이동) · '공유/수정/삭제'(이 사건에 대한 조작) · '상세 보기'(이동)가
   * 한 줄에 균질하게 늘어서 있었다 — 되돌릴 수 없는 삭제가 수정 바로 옆에, 같은 무게로.
   */
  gap: 10px;
  margin-top: 4px;

  & > [data-cta='primary'] {
    margin-left: auto;
  }
`

/** 액션 묶음 — 한 가지 일을 하는 버튼들만 담는다. */
export const ActionGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
`

/** 묶음 경계 — 간격만으로는 약한 자리(파괴적 동작 앞)에 세우는 얇은 세로선. */
export const ActionDivider = styled.span`
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5'};
`

type ActionVariant = 'ghost' | 'ghost-danger' | 'primary'

export const ActionButton = styled.button<{
  $variant: ActionVariant
  $active?: boolean
}>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  font-family: inherit;
  letter-spacing: -0.005em;
  border-radius: 8px;
  transition: background ${MOTION.fast}, color ${MOTION.fast},
    border-color ${MOTION.fast};

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  &:disabled {
    cursor: default;
    opacity: 0.35;
    pointer-events: none;
  }

  ${({ $variant, $active, theme }) => {
    if ($variant === 'primary') {
      return css`
        height: 32px;
        padding: 0 12px;
        font-size: 12.5px;
        font-weight: 600;
        background: ${theme.colors.button.primary};
        border: 1px solid
          ${theme.mode === 'dark' ? '#3a3a3a' : theme.colors.button.primary};
        color: ${theme.colors.button.text};
        &:hover {
          background: ${theme.colors.button.hover};
          border-color: ${theme.mode === 'dark'
            ? '#484848'
            : theme.colors.button.hover};
        }
      `
    }
    if ($variant === 'ghost-danger') {
      return css`
        width: 32px;
        height: 32px;
        padding: 0;
        background: transparent;
        border: 1px solid transparent;
        /* 평소에도 약한 빨강 단서 — 위험 동작 인지 */
        color: ${theme.mode === 'dark' ? '#fca5a5' : DANGER.base};
        opacity: 0.7;
        &:hover {
          background: ${theme.mode === 'dark'
            ? 'rgba(239, 68, 68, 0.12)'
            : DANGER.fill};
          color: ${theme.mode === 'dark' ? '#f87171' : DANGER.base};
          border-color: ${DANGER.border};
          opacity: 1;
        }
      `
    }
    return css`
      width: 32px;
      height: 32px;
      padding: 0;
      background: ${$active
        ? theme.mode === 'dark'
          ? '#282828'
          : '#efefef'
        : 'transparent'};
      border: 1px solid
        ${$active
          ? theme.mode === 'dark'
            ? '#3d3d3d'
            : '#d4d4d4'
          : 'transparent'};
      color: ${$active
        ? theme.colors.text.primary
        : theme.colors.text.secondary};
      &:hover {
        background: ${$active
          ? theme.mode === 'dark'
            ? '#303030'
            : '#e6e6e6'
          : theme.mode === 'dark'
            ? 'rgba(255, 255, 255, 0.06)'
            : 'rgba(0, 0, 0, 0.045)'};
        color: ${theme.colors.text.primary};
      }
    `
  }}

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/* 본문 컨텐츠 영역 — sticky 헤더·요약과 헤어라인으로 분리 */
export const InfoBlock = styled.div`
  padding: 14px 20px 16px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#efefef')};

  ${DetailPanelHeader} + & {
    border-top: none;
  }

  @media (max-width: 768px) {
    padding: 12px 16px 14px;
  }
`

/* InfoGrid — line-height 1.8 → 1.6 (정보 밀도 ↑) */
export const InfoGrid = styled.div`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 14px;
  font-size: 13px;
  line-height: 1.6;
  /*
   * 라벨은 값의 **첫 줄 옆**에 선다.
   *
   * stretch(기본)로 두면 라벨 박스가 값 높이만큼 늘어나고 그 안에서 세로 중앙정렬이라,
   * 값이 길수록 라벨이 아래로 흘러내렸다 — 실측 '위치'는 평균 58자(최장 237자)라 3~4줄,
   * '본문 구성'은 사건당 최대 14개라 라벨이 블록 한가운데 떠 있었다. 무엇의 라벨인지
   * 알려면 눈이 다시 위로 올라가야 한다.
   */
  align-items: start;
`

export const InfoLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`

export const InfoValue = styled.div`
  color: ${({ theme }) => theme.colors.text.primary};
  font-weight: 500;
`

export const InfoMutedHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-left: 8px;
  white-space: nowrap;
`

export const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
`

/**
 * Country chip — 평면 톤 통일 (이전 gradient 제거).
 * filter.styles.FilterChip / list-toolbar.ActiveFilterChip와 family.
 */
export const CountryChip = styled.span<{ $interactive?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: inherit;
  font-size: 12px;
  padding: 2px 7px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5')};
  border-radius: 6px;
  font-weight: 500;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#fafafa'};
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: ${({ $interactive }) => ($interactive ? 'pointer' : 'default')};
  transition: background 0.15s ease, border-color 0.15s ease;

  ${({ $interactive, theme }) =>
    $interactive &&
    css`
      &:hover {
        background: ${theme.mode === 'dark' ? '#2a2a2a' : '#f0f0f0'};
        border-color: ${theme.mode === 'dark' ? '#3d3d3d' : '#d4d4d4'};
      }
      &:focus-visible {
        outline: none;
        box-shadow: ${BRAND.focusRing};
      }
    `}
`

/* 역사적 국가 —🏛️ 글리프 + 점선 모노크롬 테두리로 현존 국가(실선)와 형태 분리 */
export const HistoricalCountryChip = styled.span<{ $interactive?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: inherit;
  font-size: 12px;
  padding: 2px 7px;
  border: 1px dashed
    ${({ theme }) => (theme.mode === 'dark' ? '#3a3a3a' : '#d4d4d4')};
  border-radius: 6px;
  font-weight: 500;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1e1e1e' : '#f7f7f7'};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: ${({ $interactive }) => ($interactive ? 'pointer' : 'default')};
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;

  ${({ $interactive, theme }) =>
    $interactive &&
    css`
      &:hover {
        background: ${theme.mode === 'dark' ? '#282828' : '#efefef'};
        border-color: ${theme.mode === 'dark' ? '#4a4a4a' : '#bdbdbd'};
        color: ${theme.colors.text.primary};
      }
      &:focus-visible {
        outline: none;
        box-shadow: ${BRAND.focusRing};
      }
    `}
`

/**
 * 본문 구성 = **목차**다. 칩이 아니라 목록으로 그린다.
 *
 * 이전엔 `SectionChip`(회색 알약)을 ChipRow에 흘렸다. 칩은 짧은 꼬리표를 담는 그릇인데
 * 여기 들어가는 값은 실측 평균 **22자**(최장 45자)짜리 제목 문장이라("개전 — 라이징 라이언
 * 작전 (2025-06-13)"), 알약 하나가 값 열을 거의 다 차지하고 여러 개가 세로로 쌓여
 * 길이가 제각각인 회색 덩어리 더미가 됐다(사건당 최대 14개). 번호를 매긴 한 줄짜리 목록은
 * 같은 폭에서 더 많이, 더 읽히게 담고 '이 글이 어떤 순서로 쓰였는가'를 그대로 말한다.
 */
export const SectionList = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 2px;
  counter-reset: section-index;
`

export const SectionItem = styled.li`
  counter-increment: section-index;
  display: grid;
  grid-template-columns: 1.4em 1fr;
  gap: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};

  &::before {
    content: counter(section-index) '.';
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
`

/** 미리보기 상한을 넘은 나머지 — 숫자만 조용히 남긴다. */
export const SectionMore = styled.li`
  grid-column: 1 / -1;
  padding-left: calc(1.4em + 6px);
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/**
 * 카테고리 chip — InfoGrid 안에서 항상 표시 (이전엔 hero image 위 absolute라 이미지 없으면 사라짐).
 * 카테고리 색을 좌측 dot으로 표현 + 텍스트.
 */
/** 분야 칩 — $color는 분야 레지스트리의 badge 색(흰 지면 위 비텍스트 3:1) */
export const CategoryChip = styled.span<{
  $color: string
  $interactive?: boolean
}>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: inherit;
  font-size: 12px;
  padding: 3px 10px 3px 8px;
  border-radius: 6px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#fafafa'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5'};
  cursor: ${({ $interactive }) => ($interactive ? 'pointer' : 'default')};
  transition: background 0.15s ease, border-color 0.15s ease;

  &::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: ${({ $color }) => $color};
    flex-shrink: 0;
  }

  ${({ $interactive, theme }) =>
    $interactive &&
    css`
      &:hover {
        background: ${theme.mode === 'dark' ? '#2a2a2a' : '#f0f0f0'};
        border-color: ${theme.mode === 'dark' ? '#3d3d3d' : '#d4d4d4'};
      }
      &:focus-visible {
        outline: none;
        box-shadow: ${BRAND.focusRing};
      }
    `}
`

/**
 * 길이 긴 description — line-clamp + "더 보기"/"접기" 토글.
 * `$expanded` prop으로 외부에서 제어.
 */
export const DescriptionWrap = styled.div`
  position: relative;
  padding: 14px 20px 2px;

  @media (max-width: 768px) {
    padding: 12px 16px 2px;
  }
`

export const DescriptionText = styled.p<{ $expanded: boolean }>`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};

  ${({ $expanded }) =>
    !$expanded &&
    css`
      display: -webkit-box;
      -webkit-line-clamp: 4;
      -webkit-box-orient: vertical;
      overflow: hidden;
    `}
`

export const DescriptionToggle = styled.button`
  margin-top: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  text-decoration: underline dotted;
  text-underline-offset: 2px;
  transition: color ${MOTION.fast};

  &:hover {
    text-decoration: underline solid;
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
    border-radius: 4px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`
