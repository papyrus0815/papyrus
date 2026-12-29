/**
 * Event Detail — page-level layout & shared frames.
 *
 * 디자인 의도
 * - 본문은 단일 칼럼(가독폭 720~760px)으로 narrative-first.
 * - 섹션 헤더는 *eyebrow + 큰 타이틀* — 밑줄 X, 공백이 리듬을 결정.
 * - 카드/모듈은 hairline border 위주 — 하위 사건은 flat rows, fill 카드 사용처 없음.
 * - ledger 페이지의 토큰 체계(ledger-tokens.ts)를 그대로 차용해 다크/라이트 일관 유지.
 */
import { Link } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { metaText } from '@/pages/events/styles/theme'

import {
  DIGIT_DISPLAY,
  MOTION,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineHover,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'

/* ───────────────────────── Width system ───────────────────────── */

/**
 * 전체 화면 폭 체계 — 사건 상세는 방대한 역사 기록·주체·관계·수치를 한눈에 다루는 작업 지면이므로
 * 본문 열(`Main`)과 우측 사실 장부(`Aside`)가 뷰포트 전체 폭을 빈틈없이 쓴다.
 */
export const PROSE_WIDTH = 880
export const EDITOR_WIDTH = PROSE_WIDTH
export const BREAKOUT_MAX = 160
const ASIDE_WIDTH = 'clamp(308px, 22cqi, 364px)'
const COLUMN_GAP = 'clamp(28px, 2.8cqi, 44px)'
/** 지면 최대 폭 — 여백 40 + 본문 열(가독폭 840 + 머리 단추 자리) + 간격 44 + 장부 364 */
const BODY_MAX_WIDTH = '1360px'
/** 장부를 접었을 때 — 본문 한 열이라 더 좁게 모은다(가독폭 840 + 양옆 여백) */
const BODY_MAX_WIDTH_COLLAPSED = '1120px'

export const breakoutGutter = '0px'

/** 전체 폭 지면에서 블록이 열 전체를 그대로 채운다. */
export const breakout = css`
  width: 100%;
  max-width: none;
  margin-inline: 0;
`

/**
 * 전체 화면 지면 — 다단 보드·표·타임라인은 열 전체 폭을 쓰고,
 * 순수 줄글(문단·목록·인용)만 와이드 모니터에서 눈이 다음 줄을 놓치지 않도록 적정 가독폭을 유지한다.
 */
export const PROSE_MAX_WIDTH = '840px'

export const proseMeasure = css`
  [role='region'] p,
  [role='region'] ul,
  [role='region'] ol,
  [role='region'] blockquote,
  [role='region'] h2,
  [role='region'] h3,
  [role='region'] h4 {
    max-width: ${PROSE_MAX_WIDTH};
  }

  [role='region'] table p,
  [role='region'] table ul,
  [role='region'] table ol {
    max-width: none;
  }

  /*
   * 문단 태그 없이 글이 바로 든 본문(예전 형식의 '개괄') — p 규칙이 닿지 않아 와이드 모니터에서 한 줄이
   * 1,800px(190자)까지 늘었다. 표가 없는 본문은 상자째 가독폭으로 묶는다.
   */
  [role='region']:not(:has(table)) {
    max-width: ${PROSE_MAX_WIDTH};
  }
`

/**
 * 넓은 트랙이 인물 2열을 받을 만큼 열리는 지면 폭 — 트랙 880px(여백 80×2) 이상.
 * 100cqi − 360 − 720 ≥ 160  ⇔  100cqi ≥ 1240.
 */
export const WIDE_TRACK_QUERY = '(min-width: 1240px)'

/* ───────────────────────── Page Shell ───────────────────────── */

/**
 * 전역 `body { overflow: hidden }` + `#root { height: 100vh }` 때문에 윈도우
 * 스크롤이 잠겨 있다. 페이지 자체를 *내부 스크롤 컨테이너*로 만들어야 sticky·hash
 * scroll이 정상 동작한다 (ledger 페이지 동일 패턴).
 */
export const Page = styled.div`
  --detail-topbar-h: 43px;
  height: var(--canvas-height, calc(100vh - var(--header-height, 0px)));
  margin-top: var(--header-height, 0px);
  overflow-y: auto;
  overflow-x: hidden;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family:
    -apple-system, BlinkMacSystemFont, 'Inter', 'Pretendard', 'Noto Sans KR',
    sans-serif;

  scrollbar-width: thin;
  scrollbar-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)} transparent;
`

/**
 * AI Studio 규격 상단 고정 워크스페이스 바(42px) — 목록 복귀 · 분야/세부 분류 · 상위 계보 ·
 * 스크롤 시 사건 제목/현재 섹션 · 우측 사건 동작 및 인스펙터(Aside) 접기 토글을 한 줄에 고정한다.
 */
export const WorkspaceTopBar = styled.header`
  container-type: inline-size;
  container-name: eventdetail;
  position: sticky;
  top: 0;
  z-index: 12;
  width: 100%;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

export const WorkspaceTopBarInner = styled.div`
  min-height: calc(var(--detail-topbar-h, 43px) - 1px);
  padding: 5px 16px 5px clamp(16px, 2.5vw, 32px);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;
  font-size: 12px;
  color: ${metaText};

  > * {
    flex-shrink: 0;
  }

  > [data-shrink] {
    flex-shrink: 1;
    min-width: 0;
  }

  > [data-shrink]:not(nav) {
    flex-shrink: 0.2;
  }

  @container eventdetail (max-width: 639px) {
    padding-inline: 12px;
    gap: 7px;
  }
`

/**
 * 지면 셸 — **컨테이너 쿼리의 기준**이다(container-name: eventdetail).
 *
 * 이 지면은 전역 좌측 사이드바(목록) 안에 놓인다. 실측하면 사이드바가 **396px**를 먹어서,
 * 뷰포트 기준 미디어 쿼리는 실제 가용 폭보다 그만큼 낙관적이다 — 임계를 1100px로 두었더니
 * 뷰포트 1150에서 2열이 유지되며 **문서 열 366px / 장부 312px**가 됐다(실측). 읽는 글이
 * 색인보다 54px 넓을 뿐인 배치다. 게다가 사이드바는 접을 수 있어서 뷰포트로는 맞출 수 없다.
 *
 * 그래서 임계를 **자기 폭**에 건다. 레포가 목록 툴바에서 같은 함정을 같은 방법으로 고쳤다
 * (`@container catalogtoolbar`).
 *
 * ⚠️ container-type은 contain: layout을 함의해 **fixed 자손의 컨테이닝 블록**이 된다.
 *    전체화면 오버레이(이미지 라이트박스)는 그래서 body로 포털한다.
 */
export const PageInner = styled.div`
  container-type: inline-size;
  container-name: eventdetail;
  width: 100%;
  min-height: calc(var(--canvas-height, 100vh) - var(--detail-topbar-h, 43px));
  margin: 0;
  /* 고정 탭 줄 바탕이 화면 끝까지 늘어나도(TabsArea ::before/::after) 가로 스크롤이 생기지 않게 — clip은 sticky를 깨지 않는다 */
  overflow-x: clip;
  /*
   * ⚠️ CSS 컨테이너 쿼리는 컨테이너 요소 자기 자신에는 매칭되지 않는다.
   *    PageInner 자체에 padding + @container 오버라이드를 두면 넓은 화면에서도 기본 하단 패딩(116px)이
   *    남아 우측 사이드바(Aside)의 세로 구분선이 페이지 하단에서 끊기므로, 여백은 자식인 Body가 맡는다.
   */
  padding: 0;
`

/**
 * Body grid — **문서(좌) + 사실 장부(우)**.
 *
 * 예전에는 좌측 200px가 목차 글자 목록뿐이었고, 날짜·위치·참여국·하위 사건 수 같은
 * **사실**은 12개 섹션에 흩어져 있었다. 그래서 "조약이 걸려 있나?", "사진은 있나?"를
 * 알려면 끝까지 스크롤해야 했고, 비어 있는 섹션조차 스크롤해 봐야 비었음을 알았다.
 *
 * 축을 뒤집는다 — 왼쪽은 처음부터 끝까지 **읽는 글**, 오른쪽은 **한눈에 보는 장부**
 * (사실 색인 + 목차). 역사 사건 기록이 원래 갖는 두 축이고, 둘을 한 줄에 쌓아 둔 것이
 * 이 지면의 근본 문제였다.
 *
 * Wide(≥920 컨테이너): 1fr 문서 + 312px 장부, gap 48
 * Narrow: 한 열 — 히어로 → 장부 → 문서. 좁은 화면일수록 "무엇이 있는 사건인가"를
 *         먼저 알아야 스크롤을 결정할 수 있다.
 *
 * 히어로도 이 격자 안에 산다(grid-area: hero). 예전엔 히어로가 격자 **위**에 따로 있어서
 * 장부가 히어로 높이만큼 내려와 시작했다 — 첫 화면의 오른쪽 위 370px가 통째로 비었다
 * (실측 h1 top 73 / 장부 top 444). 장부를 hero·main 두 행에 걸쳐 세우면 제목과 같은
 * 높이에서 시작하고, sticky는 그대로 문서 끝까지 따라온다.
 */
export const Body = styled.div`
  /* 휴지통에 있는 사건 — 본문은 inert(잠김)이고 흐리게 */
  &[data-trashed] {
    opacity: 0.55;
  }

  /* 읽기 모드 — 섹션 머리의 편집 단추('AI 초안'·'소주제 단락' 등 data-edit-action)는 아예 세우지 않는다 */
  &[data-reading] [data-edit-action],
  &[data-reading] [data-edit-only] {
    display: none !important;
  }

  display: grid;
  /* 기본은 한 열 — 컨테이너 쿼리 미지원 환경의 폴백이기도 하다. */
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'hero'
    'aside'
    'tabs'
    'main';
  gap: 24px;
  align-items: start;
  padding: 20px 16px 116px;

  /**
   * 2열은 **문서 열이 560px 이상 확보될 때만**. 312(장부) + 48(gap) + 560 = 920.
   * 이 아래에서는 장부를 문서 위로 올린다(Aside의 order) — 좁을수록 "무엇이 있는
   * 사건인가"를 먼저 알아야 스크롤을 결정할 수 있다.
   */
  @container eventdetail (min-width: 920px) {
    grid-template-columns: minmax(0, 1fr) ${ASIDE_WIDTH};
    grid-template-rows: auto auto 1fr;
    grid-template-areas:
      'hero aside'
      'tabs aside'
      'main aside';
    gap: 0 ${COLUMN_GAP};
    width: 100%;
    /*
     * 와이드 모니터에서 지면을 가운데로 모은다 — 글은 840px에서 멈추는데 '줄여 보기'·장부(목차)는 화면 끝에
     * 붙어, 2560 화면에선 본문과 장부가 1,000px 떨어졌다. 제목·탭·본문이 한 시작선에 서고(제목만 왼쪽 끝에 두니
     * 시작선이 둘로 갈라져 어색했다), 고정 탭 줄의 바탕만 화면 끝까지 늘린다(TabsArea).
     */
    max-width: ${BODY_MAX_WIDTH};
    margin-inline: auto;
    padding: 0 0 0 clamp(24px, 3vw, 40px);
    min-height: calc(var(--canvas-height, 100vh) - var(--detail-topbar-h, 43px));
  }

  /*
   * 넓은 탭(조망) — 장부는 히어로 옆에 두고 그 아래 탭·본문이 두 칸을 다 쓴다.
   */
  &[data-wide] {
    @container eventdetail (min-width: 920px) {
      grid-template-areas:
        'hero aside'
        'tabs tabs'
        'main main';
    }
  }

  /*
   * 우측 인스펙터(Aside) 접힘 — 넓은 지면(≥920)에서만 장부 열을 접고 본문을 정돈된 여백으로 펼친다.
   * 좁은 지면(<920)은 원래 한 열 인라인 요약이라 접힘 상태와 무관하게 그대로 유지한다.
   */
  &[data-inspector-collapsed] {
    @container eventdetail (min-width: 920px) {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'hero'
        'tabs'
        'main';
      max-width: ${BODY_MAX_WIDTH_COLLAPSED};
      padding-right: clamp(24px, 3vw, 40px);
    }
  }
`

export const Aside = styled.aside`
  display: flex;
  flex-direction: column;
  grid-area: aside;
  min-width: 0;

  @container eventdetail (min-width: 920px) {
    align-self: stretch;
    border-left: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc'};

    [data-wide] > & {
      border-bottom: 1px solid
        ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
    }

    /*
     * 넓은 탭에서 장부는 히어로 옆 한 칸에 앉는데, 장부가 히어로보다 길면 그 행이 장부 높이로 늘어
     * 탭 줄이 다른 탭보다 260px쯤 아래로 튀고 그 위에 빈 공간이 생겼다. 장부는 행 높이를 정하지 않고
     * (height 0 + overflow hidden → 내용 최소 크기 0) 히어로가 정한 높이만큼 채운 뒤, 넘치면 칸 안에서 스크롤한다.
     */
    [data-wide]:not([data-inspector-collapsed]) > & {
      height: 0;
      min-height: 100%;
      overflow: hidden;
    }

    [data-inspector-collapsed] > & {
      display: none;
    }
  }

  /* 지면이 가운데로 모이는 폭 — 장부 바탕이 화면 중간에서 끊겨 띠처럼 보이지 않게 바탕은 지면과 같게(경계선만) */
  @container eventdetail (min-width: 1361px) {
    background: transparent;
  }
`

export const AsideSticky = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;

  @container eventdetail (min-width: 920px) {
    position: sticky;
    top: var(--detail-topbar-h, 43px);
    max-height: calc(var(--canvas-height, 100vh) - var(--detail-topbar-h, 43px));
    padding: 24px 22px 48px;
    gap: 18px;
    overflow-y: auto;
    scrollbar-width: thin;

    [data-wide] ${Aside} > & {
      position: static;
      flex: 1 1 auto;
      min-height: 0;
      max-height: none;
      overflow-y: auto;
      padding: 24px 22px 20px;
    }
  }
`

export const TabsArea = styled.div`
  grid-area: tabs;
  position: sticky;
  top: var(--detail-topbar-h, 43px);
  z-index: 8;
  min-width: 0;
  padding: 2px 0 0;
  margin-bottom: 24px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  /* 전체 폭 밑줄 대신 — 평소엔 선 없이 활성 탭 밑줄(TabGlider)만, 위에 붙어 본문이 밑으로 흐를 때만 옅은 그림자로 띄운다 */
  transition: box-shadow 0.2s ease;

  &[data-stuck='true'] {
    background: ${({ theme }) => ledgerBackground(theme.mode)};
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark' ? '0 10px 14px -12px rgba(0, 0, 0, 0.9)' : '0 10px 14px -12px rgba(0, 0, 0, 0.18)'};
  }

  /*
   * 지면이 가운데로 모여도 고정된 탭 줄은 화면 왼쪽 끝부터 이어진다 — 가운데 1360px만 떠 그림자가 중간에서
   * 끊겼다. 오른쪽은 장부 경계선까지(장부는 따로 스크롤되는 목차라 덮지 않는다). 넓은 탭은 장부가 히어로 옆에만
   * 있어 오른쪽 끝까지 잇는다. 바탕·그림자는 탭 줄과 같다.
   */
  /* 이음매에서 그림자가 끊기지 않게 16px 겹치고, 탭 글자 밑(z-index -1)에 깐다 */
  &::before,
  &::after {
    content: '';
    position: absolute;
    z-index: -1;
    top: 0;
    bottom: 0;
    background: inherit;
    box-shadow: inherit;
    pointer-events: none;
  }
  &::before {
    right: calc(100% - 16px);
    width: 100vmax;
  }
  &::after {
    left: calc(100% - 16px);
    /* 보통 탭 — 장부 경계선까지(열 간격만큼) */
    width: calc(${COLUMN_GAP} + 16px);
  }
  [data-wide]:not([data-inspector-collapsed]) > &::after,
  [data-inspector-collapsed] > &::after {
    width: 100vmax;
  }

  @container eventdetail (min-width: 920px) {
    [data-wide]:not([data-inspector-collapsed]) > & {
      margin-right: 0;
      padding-right: clamp(24px, 3vw, 40px);
    }
  }
`

export const StickyEventRibbon = styled.div<{ $visible: boolean }>`
  display: grid;
  grid-template-rows: ${({ $visible }) => ($visible ? '1fr' : '0fr')};
  opacity: ${({ $visible }) => ($visible ? 1 : 0)};
  transition:
    grid-template-rows 0.24s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const StickyEventRibbonInner = styled.div`
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 2px 4px;
  font-size: 12px;
  color: ${metaText};

  strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const StickyRibbonTitleBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
  cursor: pointer;

  &:hover strong {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

export const StickyRibbonCrumb = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};

  &::before {
    content: '›';
    opacity: 0.55;
  }

  @media (prefers-reduced-motion: no-preference) {
    animation: ribbonCrumbFade 0.2s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes ribbonCrumbFade {
    from {
      opacity: 0;
      transform: translateY(3px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @container eventdetail (max-width: 639px) {
    display: none;
  }
`

export const TabBar = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 20px;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  /* 넘친 쪽 페이드 — 페이지가 data-fade-start/end를 단다(가로로 넘칠 때만) */
  &[data-fade-end] {
    mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent);
  }
  &[data-fade-start] {
    mask-image: linear-gradient(to right, transparent, #000 28px);
  }
  &[data-fade-start][data-fade-end] {
    mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent);
  }
`

export const TabGlider = styled.span<{ $color?: string; $colorDark?: string }>`
  position: absolute;
  bottom: 0;
  left: 0;
  height: 2px;
  border-radius: 2px;
  background: ${({ theme, $color, $colorDark }) =>
    $color
      ? theme.mode === 'dark'
        ? ($colorDark ?? $color)
        : $color
      : ledgerAccent(theme.mode)};
  pointer-events: none;
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    width 0.28s cubic-bezier(0.22, 1, 0.36, 1);

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const Tab = styled.button<{ $active: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 2px 9px;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13.5px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  white-space: nowrap;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;
  transition: color 0.16s ease;

  &::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    border-radius: 2px;
    background: ${({ theme, $active }) => ($active ? ledgerAccent(theme.mode) : 'transparent')};
  }

  ${TabBar}[data-has-glider='true'] &::after {
    display: none;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 3px;
    border-radius: 4px;
  }

  /* 아직 기록이 없는 탭 — 고를 수는 있되 '여기 뭔가 있다'로 읽히지 않게. 선택되면 보통 탭처럼 */
  /* (예전엔 metaText = 보통 탭 글자색과 같아 흐려지지 않았다 — 실측 163/163) */
  &[data-empty]:not([aria-selected='true']) {
    font-weight: 400;
    opacity: 0.5;
  }
  &[data-empty]:not([aria-selected='true']):hover {
    opacity: 0.85;
  }
`

export const TabCount = styled.span<{ $active?: boolean }>`
  min-width: 18px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#2e2e2e'
        : '#e8e8e8'
      : theme.mode === 'dark'
        ? '#222222'
        : '#f2f2f2'};
  transition: background-color 0.16s ease, color 0.16s ease;
`

export const TabStage = styled.div`
  display: flex;
  flex-direction: column;
  /* 섹션 사이 — 80px이면 배경→전개→여파가 한 글로 이어 읽히지 않고 끊겨 보였다 */
  gap: 56px;
  width: 100%;

  @media (max-width: 768px) {
    gap: 40px;
  }

  @media (prefers-reduced-motion: no-preference) {
    animation: tabStageEnter 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;

    > section:nth-child(2) {
      animation: tabSectionStagger 0.32s cubic-bezier(0.22, 1, 0.36, 1) 0.04s both;
    }
    > section:nth-child(3) {
      animation: tabSectionStagger 0.34s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;
    }
    > section:nth-child(4) {
      animation: tabSectionStagger 0.36s cubic-bezier(0.22, 1, 0.36, 1) 0.11s both;
    }
  }

  @keyframes tabStageEnter {
    from {
      opacity: 0;
      transform: translateY(7px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes tabSectionStagger {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
`

export const Main = styled.main`
  /**
   * narrative-first 가독폭. 이전에는 760이었으나 내부 SectionBody·HeroSummary·
   * SummaryHost가 모두 720으로 막혀 있어 narrative(배경·전개·여파)와 그 외
   * 섹션(actors·network·modules·appendix) 사이에 40px 가로 차이가 발생했음.
   * Main을 720으로 통일해 모든 섹션이 동일 폭으로 정렬되도록 한다.
   *
   * 축을 뒤집은 뒤로는 **좌측 기준선**에 고정한다 — 히어로 제목과 본문의 첫 글자가
   * 같은 x에서 시작해야 한 문서로 읽힌다(가운데 정렬이면 둘이 어긋난다).
   */
  grid-area: main;
  min-width: 0;
  width: 100%;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 72px;

  @container eventdetail (min-width: 920px) {
    padding-bottom: 104px;

    [data-wide]:not([data-inspector-collapsed]) > & {
      padding-right: clamp(24px, 3vw, 40px);
    }
  }

  > * {
    width: 100%;
    max-width: 100%;
    margin-inline: 0;
  }

  [data-edit-host],
  [role='region'],
  [data-inline-editing] {
    max-width: none;
  }

  /*
   * 붙여 넣은 글이 끌고 온 '검정' 지정 — 일본 최초 철도의 소제목이 font color="#000000"라 다크 모드에선 지면색에
   * 묻혔다. 검정·흰색 지정만 지면 글자색으로 돌린다(일부러 칠한 다른 색은 그대로).
   */
  [role='region'] font[color='#000000'],
  [role='region'] font[color='#000'],
  [role='region'] font[color='black'],
  [role='region'] font[color='#ffffff'],
  [role='region'] font[color='#fff'] {
    color: inherit;
  }

  @media (max-width: 768px) {
    gap: 56px;
  }
`

/* ───────────────────────── Hero ───────────────────────── */

export const Hero = styled.section`
  grid-area: hero;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'top'
    'text';
  gap: 14px;
  padding-bottom: 8px;
  width: 100%;

  @container eventdetail (min-width: 920px) {
    padding-top: 24px;
    padding-bottom: 18px;
  }

  &[data-has-thumb] {
    grid-template-areas:
      'top'
      'thumb'
      'text';

    @container eventdetail (min-width: 1180px) {
      grid-template-columns: minmax(0, 1fr) clamp(280px, 24cqi, 360px);
      grid-template-areas:
        'top top'
        'text thumb';
      gap: 16px 32px;
      align-items: start;
    }
  }

  &[data-no-top] {
    grid-template-areas: 'text';

    &[data-has-thumb] {
      grid-template-areas:
        'thumb'
        'text';

      @container eventdetail (min-width: 1180px) {
        grid-template-columns: minmax(0, 1fr) clamp(280px, 24cqi, 360px);
        grid-template-areas: 'text thumb';
        gap: 16px 32px;
        align-items: start;
      }
    }
  }

  /**
   * 진입 페이드업 — 사건 진입(또는 다른 사건으로 이동 시 ErrorBoundary key 리셋으로
   * 리마운트)마다 1회. 인라인 patch refetch에는 DOM이 유지돼 재생되지 않는다.
   */
  @media (prefers-reduced-motion: no-preference) {
    animation: heroRise 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes heroRise {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  /**
   * 히어로는 문서 열과 **같은 격자 칸**(1fr)에 산다 — 상한도 Main과 같은 720이면
   * 제목·요약·본문이 늘 같은 좌측 기준선·같은 폭에서 끝난다(예전의 calc 보정 불필요).
   */
  /* 문서 열과 같은 칸·같은 좌측 기준선 — 요약 같은 긴 글은 안쪽에서 720으로 묶인다 */
  max-width: 100%;
  width: 100%;
  margin-inline: 0;
`

/** 히어로의 제목 묶음(제목·밑줄·행위자·요약) — 예전 Hero의 flex 열을 그대로 옮긴 것 */
export const HeroText = styled.div`
  grid-area: text;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
`

/**
 * 히어로 상단 줄(목록 링크 · 분류 · 상위 체인) — **보조 데이텀**이라 metaText를 쓴다.
 *
 * text.tertiary는 소형 텍스트 기준 WCAG AA(4.5:1)에 미달한다(실측 라이트 2.54:1 ·
 * 다크 3.82:1). 목록이 날짜·건수·누락 고지를 이 토큰에서 metaText로 옮긴 것과 같은
 * 이유다 — 이 줄이 담은 '어느 사건 아래인가'는 화면에서 가장 안 읽히면 안 되는 축이다.
 */
export const HeroTopRow = styled.div`
  grid-area: top;
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: ${metaText};

  /* 좁은 화면엔 우상단에 전역 아바타(48px)가 떠 있다 — 윗줄 끝의 '단일 사건 ?' 칩이 그 밑에 깔렸다 */
  @media (max-width: 768px) {
    padding-right: 56px;
  }

  /*
   * 휴대폰 폭은 한 줄 고정 — 줄바꿈을 허락하면 '⋯'(사건 메뉴)가 혼자 둘째 줄로 떨어져 윗줄이 두 줄이 됐다
   * (일본 최초 철도 390px 실측). 분류·상위 체인이 줄어 말줄임으로 물러나고, 안내·메뉴 버튼은 제 폭을 지킨다.
   */
  @container eventdetail (max-width: 639px) {
    flex-wrap: nowrap;
    gap: 8px;

    > * {
      flex-shrink: 0;
    }
    > [data-shrink] {
      flex-shrink: 1;
      min-width: 0;
    }
    /* 분류는 짧고 늘 있는 축이라 덜 줄인다 — 같이 줄면 '전투·직…'처럼 분류가 먼저 잘렸다(발미 390px) */
    > [data-shrink]:not(nav) {
      flex-shrink: 0.15;
    }
  }
`

export const Breadcrumb = styled.nav`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  /* 상위 사건 체인 — 링크다. 읽히지 않으면 위계가 통째로 사라진다(metaText 근거는 HeroTopRow). */
  color: ${metaText};

  /*
   * 휴대폰 폭 — 한 줄. 바로 위 상위 하나만 남기고(가장 중요한 축) 먼 조상은 '…'으로 접는다.
   * 남은 제목도 길면 말줄임. 전체 체인은 오른쪽 장부의 '상위 사건'과 연관 탭이 든다.
   */
  @container eventdetail (max-width: 639px) {
    flex-wrap: nowrap;
    white-space: nowrap;
    gap: 6px;

    > span {
      display: none;
    }
    a:not([data-extra-parents]):not(:last-of-type):not(:has(+ [data-extra-parents])) {
      display: none;
    }
    &:has(a:not([data-extra-parents]) + a:not([data-extra-parents]))::before,
    &:has(> span + a)::before {
      content: '…';
      flex-shrink: 0;
    }
    a:not([data-extra-parents]) {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    [data-extra-parents] {
      flex-shrink: 0;
    }
  }

  a {
    color: inherit;
    text-decoration: none;

    &:hover {
      color: ${({ theme }) => theme.colors.text.primary};
    }

    &:focus-visible {
      outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
      outline-offset: 2px;
      border-radius: ${RADIUS.FOCUS};
    }

    &:not(:last-child)::after {
      content: '›';
      margin-left: 8px;
      opacity: 0.5;
    }

    /* '+N' 추가 상위 배지 앞은 체인 하강이 아니라 병렬 소속 — '›' 구분자를 지운다. */
    &:has(+ [data-extra-parents])::after {
      content: none;
    }
  }
`

/**
 * 카테고리 색 dual 적용 — 다크에서는 $colorDark(전달 시)로 스왑, 미전달이면
 * $color 폴백. module-*.tsx의 MODULE_COLOR(라이트 베이크) 소비처는 $colorDark를
 * 안 넘기므로 현상 유지 — 모듈 지면 다크 보정은 후속 배치(known-gap).
 */
const dualColor = (
  mode: 'light' | 'dark',
  color: string,
  colorDark?: string,
) => (mode === 'dark' ? colorDark ?? color : color)

/**
 * 분류 표지 — **색 면(fill) 없음. hue는 글자와 글리프에만 싣는다.**
 *
 * 목록이 2026-08-02에 같은 판단을 실측으로 내렸다(event-list-item CategoryLabel):
 *  ⑴ 칩 배경과 표면의 대비가 10색 전부 1.06~1.25:1 — '배지'로 읽히지도 않으면서 화면
 *     색 면적의 대부분을 차지한다.
 *  ⑵ 원색 텍스트는 소형에서 AA 미달이라, 목록은 hue별 **AA 대비 shade**
 *     (CATEGORY_SOFT_COLORS.text / .textDark)로 글자를 칠한다.
 *
 * 이 칩은 그 폐기된 조합(반투명 fill + 30% border + pill + 원색 텍스트)을 그대로 갖고
 * 있었다. 게다가 히어로 상단의 조용한 12px 줄에서 혼자 가장 큰 색 면이라, 바로 아래
 * h1이 가져야 할 시선을 앞에서 가로챘다.
 *
 * ⚠️ $color/$colorDark에는 원색이 아니라 **AA shade**를 넘길 것(소비처가 CATEGORY_SOFT_COLORS
 *    에서 꺼내 전달한다). 원색을 넘기면 ⑵의 대비 미달로 되돌아간다.
 */
export const CategoryChip = styled.span<{ $color: string; $colorDark?: string }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 650;
  letter-spacing: 0;
  color: ${({ theme, $color, $colorDark }) =>
    dualColor(theme.mode, $color, $colorDark)};

  > [aria-hidden] {
    line-height: 1;
  }

  /* 휴대폰 폭 한 줄(HeroTopRow) — 세부 분야부터 말줄임 */
  @container eventdetail (max-width: 639px) {
    white-space: nowrap;
    overflow: hidden;

    > :last-child {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
`

export const HeroActions = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 4px;
  flex-wrap: wrap;
`

/* ───────────────────────── Rail (sticky 좌측) ───────────────────────── */

/**
 * 목차 블록 — 이제 우측 장부 칼럼(Aside) 안에 산다.
 * sticky·스크롤은 Aside가 소유하므로 여기서는 흐름만 잡는다.
 *
 * ⚠️ 1100px 아래에서 한 열로 떨어질 때 세로 목록을 그대로 끌고 내려오면 642px 폭에
 *    33px짜리 줄이 8개 쌓여 289px — 첫 섹션이 화면 밖으로 밀린다. 아래
 *    RailNavList/RailNavItem이 같은 중단점에서 **가로 한 줄**로 바꾼다(실측 289 → 40px).
 */
export const Rail = styled.nav`
  display: none;
  flex-direction: column;
  gap: 0;
  padding: 0 0 14px;

  @container eventdetail (min-width: 920px) {
    display: flex;
    gap: 18px;
    /* 사실 칸과 목차 사이 가로선 대신 여백 */
    padding: 22px 0 0;
  }
`

export const RailGroup = styled.div`
  /* 한 열로 떨어졌을 때는 라벨과 목록을 한 줄에 — '목차'가 제 줄을 차지할 이유가 없다. */
  display: flex;
  flex-direction: row;
  align-items: baseline;
  gap: 12px;

  @container eventdetail (min-width: 920px) {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
`

/**
 * '목차' — 한글 두 글자다. uppercase는 아무 일도 하지 않고, 0.14em은 라틴 스몰캡스용
 * 트래킹이라 한글에서는 글자가 흩어진다(DefLabel과 같은 규약). 목록의 라벨 트래킹
 * (연 머리글 0.04em)에 맞추고, 크기는 FONT_SCALE의 META(10.5/600)로.
 */
export const RailGroupHead = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
`

export const RailReadingMeta = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 10.5px;
  font-weight: 500;
  color: ${metaText};
  opacity: 0.85;
`

export const RailGroupLabel = styled.div`
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${metaText};

  flex-shrink: 0;
  /* 가로 줄에서는 칩들의 글자선에 맞춰 내려앉는다 */
  transform: translateY(-1px);

  @container eventdetail (min-width: 920px) {
    transform: none;
  }
`

export const RailNavList = styled.ul`
  position: relative;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  row-gap: 2px;

  @container eventdetail (min-width: 920px) {
    flex-direction: column;
    flex-wrap: nowrap;
  }
`

export const RailGlider = styled.span`
  display: none;

  @container eventdetail (min-width: 920px) {
    display: block;
    position: absolute;
    left: -1.5px;
    top: 0;
    width: 2.5px;
    border-radius: 2px;
    background: ${({ theme }) => ledgerAccent(theme.mode)};
    pointer-events: none;
    z-index: 1;
    transition:
      transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
      height 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/**
 * RailNavItem — 이전엔 styled.li + onClick(키보드 미접근).
 * 이제 styled.button으로 바꿔 Tab/Enter/Space로 자연 활성화. 부모 ul 안에서는
 * 사용 측이 `<li>`로 감싸 list semantics를 유지한다(ul > li > button 구조).
 */
export const RailNavItem = styled.button<{ $active: boolean }>`
  position: relative;
  /* 기본은 가로 줄(한 열 배치) — 현재 위치 표시도 눕는다(왼쪽 막대 → 밑줄). */
  width: auto;
  margin-left: 0;
  margin-bottom: -1px;
  padding: 6px 11px;
  font: inherit;
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 600 : 400)};
  /* 비활성 항목도 '지금 어디쯤인가'를 읽어야 하는 내비다 — metaText(AA)로. */
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : metaText({ theme })};
  background: transparent;
  border: 0;
  border-bottom: 2px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : 'transparent'};
  text-align: left;
  cursor: pointer;
  transition:
    color ${MOTION.normal},
    border-color ${MOTION.normal},
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }

  /* 세로 목록(2열 배치)에서는 축이 서고, 현재 위치 표시도 왼쪽 막대로 선다. */
  @container eventdetail (min-width: 920px) {
    width: 100%;
    margin-left: -1px;
    margin-bottom: 0;
    padding: 7px 0 7px 14px;
    border-bottom: 0;
    border-left: 2px solid
      ${({ theme, $active }) =>
        $active ? ledgerAccent(theme.mode) : 'transparent'};

    ${RailNavList}[data-has-glider='true'] & {
      border-left-color: transparent;
    }
  }
`

/**
 * 번호 단락 목차 — 읽고 있는 섹션(배경·전개) 아래에만 펼쳐진다.
 *
 * 한 열 배치(가로 칩 줄)에서는 그리지 않는다 — 칩 사이에 세로 목록이 끼면 줄이 깨지고,
 * 그 폭에서는 목차가 문서 위에 한 번 지나가는 안내일 뿐 따라오지 않는다.
 * 부모 항목의 왼쪽 축(1px 괘선) 안쪽으로 한 단 들여, 글자는 한 단 작게.
 */
export const RailSubList = styled.ol`
  display: none;
  list-style: none;
  margin: 2px 0 6px;
  padding: 0;

  @container eventdetail (min-width: 920px) {
    display: flex;
    flex-direction: column;
    @media (prefers-reduced-motion: no-preference) {
      animation: railSubEnter 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
  }

  @keyframes railSubEnter {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
`

export const RailSubItem = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: baseline;
  gap: 7px;
  width: 100%;
  min-width: 0;
  margin-left: -1px;
  padding: 4px 0 4px 26px;
  border: 0;
  border-left: 2px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : 'transparent'};

  @container eventdetail (min-width: 920px) {
    ${RailNavList}[data-has-glider='true'] & {
      border-left-color: transparent;
    }
  }
  background: transparent;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  font-weight: ${({ $active }) => ($active ? 600 : 400)};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : metaText({ theme })};
  text-align: left;
  cursor: pointer;
  transition:
    color ${MOTION.normal},
    border-color ${MOTION.normal},
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: -2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

/* 단락 번호 — 본문의 단락 번호와 같은 mono 숫자라 '본문의 3'과 '목차의 3'이 한 눈에 짝이 된다. */
/** 목차의 장(국면) 소제목 — 단락 줄 위에 작게, 강조색 */
/** 목차 단락 '전체 N건 보기' — 단락 줄과 같은 들여쓰기, 한 단 흐린 링크 */
export const RailMoreButton = styled.button`
  margin: 4px 0 0 26px;
  padding: 2px 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

export const RailChapterLabel = styled.span`
  display: block;
  margin: 8px 0 2px;
  padding-left: 2px;
  overflow: hidden;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.4;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-overflow: ellipsis;
  white-space: nowrap;

  li:first-child > & {
    margin-top: 2px;
  }
`

export const RailSubIndex = styled.span`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  min-width: 1.2em;
  font-size: 11px;
  color: ${metaText};
`

/* 단락 제목은 길다('발발과 초기 남진 — 6.25 ~ 9.15 부산교두보의 11주') — 두 줄까지. */
/** 단락 안 소제목 — 단락 줄보다 한 단 더 들이고 작게 */
export const RailHeadingItem = styled(RailSubItem)`
  padding-left: 44px;
  font-size: 11.5px;
`

export const RailSubLabel = styled.span`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-width: 0;
`

/* ───────────────────────── Section frame ───────────────────────── */

export const Section = styled.section`
  display: flex;
  flex-direction: column;
  /* 제목과 본문 — 28px이면 제목이 본문과 떨어져 떠 보였다 */
  gap: 18px;
  scroll-margin-top: 108px;

  &[data-arrival-flash='true'] h2,
  & [data-arrival-flash='true'] {
    border-radius: ${RADIUS.SM};
    @media (prefers-reduced-motion: no-preference) {
      animation: arrivalInkFlash 1.1s cubic-bezier(0.22, 1, 0.36, 1);
    }
  }

  @keyframes arrivalInkFlash {
    0% {
      background-color: transparent;
      box-shadow: 0 0 0 0 transparent;
    }
    22% {
      background-color: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)'};
      box-shadow: -6px 0 0 0
        ${({ theme }) =>
          theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)'},
        6px 0 0 0
        ${({ theme }) =>
          theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)'};
    }
    100% {
      background-color: transparent;
      box-shadow: 0 0 0 0 transparent;
    }
  }
`

/**
 * 섹션 머리글 묶음 — 제목 행(SectionHeader)과 1줄 설명(SectionHintText)을 한 덩어리로 묶고
 * 하단 헤어라인으로 본문과 경계를 분명하게 나눈다.
 */
export const SectionHeaderGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 4px;
`

/**
 * SectionHeader — 큰 타이틀 + 부제 + 우측 액션.
 * 밑줄/구분선 없이 스페이싱이 리듬을 결정.
 * baseline 정렬로 타이틀과 부제 글꼴 크기 차이를 자연스럽게.
 */
export const SectionHeader = styled.header`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-bottom: 0;
`

/**
 * 섹션 제목 — 제목 36 : 섹션 20 : 본문 15.5의 가운데 단.
 * 24px이던 시절엔 본문의 1.55배로 목록의 단조(1.29배)보다 층이 넓었다.
 * 자간도 한글 규약대로 -0.012 → -0.01em.
 */
export const SectionTitle = styled.h2<{ $sub?: boolean }>`
  font-size: ${({ $sub }) => ($sub ? '16px' : '20px')};
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.012em;
  margin: 0;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;

  @media (max-width: 640px) {
    font-size: ${({ $sub }) => ($sub ? '15.5px' : '18px')};
  }
`

/**
 * 모듈 SectionTitle 좌측 카테고리 점 — 페이지 안에서 카테고리 색이 여러 톤으로
 * 흩뿌려지는 노이즈를 줄이기 위해 작고 옅게. 히어로가 이미 분류를 한 번 말했으므로
 * (제목 아래 액센트 막대 + 상단 줄의 분류 글자) 여기서는 섹션 그루핑만 한다.
 * $colorDark는 optional — module-*.tsx 소비처는 미전달($color 폴백, known-gap).
 */
export const SectionTitleDot = styled.span<{
  $color: string
  $colorDark?: string
}>`
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: ${({ theme, $color, $colorDark }) =>
    dualColor(theme.mode, $color, $colorDark)};
  margin-right: 10px;
  margin-bottom: 4px;
  opacity: 0.7;
  flex-shrink: 0;
`

export const SectionSubtitle = styled.span`
  font-size: 12.5px;
  font-weight: 500;
  /* 건수·단락 수 = 목록이 metaText로 옮긴 바로 그 '보조 데이텀'이다. */
  color: ${metaText};
  ${DIGIT_DISPLAY}
`

export const SectionActions = styled.div`
  margin-left: auto;
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
  min-width: 0;

  /*
   * 읽는 중엔 편집 버튼을 감춘다 — 내용이 있는 섹션의 'AI 초안'·'단락 추가'(data-edit-action)는
   * 섹션에 마우스를 올리거나 키보드 포커스가 들어올 때만 보인다. 자리는 그대로 두어(opacity) 헤더가 흔들리지 않고,
   * 탭 이동으로도 닿는다. 마우스가 없는 터치 기기는 hover가 없으니 늘 보인다.
   */
  @media (hover: hover) and (pointer: fine) {
    > [data-edit-action] {
      opacity: 0;
      transition: opacity 0.15s ease;
      /* 숨은 편집 단추가 오른쪽 끝 자리를 차지하면 보이는 '줄여 보기'가 머리 가운데 떠 보였다 —
         숨은 것들을 앞(왼쪽)으로 돌려 보이는 단추가 오른쪽 끝에 붙게 한다 */
      order: -1;
    }

    ${Section}:hover & > [data-edit-action],
    ${Section}:focus-within & > [data-edit-action] {
      opacity: 1;
    }
  }
`

/**
 * 페이지 공용 경량 뷰 전환 스위치 — 전개·참여·수치·연관 탭이 모두 같은 조판 문법을 쓴다.
 * 테두리 상자 없이 활성 항목만 강조색 옅은 면으로 표시한다.
 */
export const InlineViewSwitch = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

export const InlineViewSwitchBtn = styled.button<{ $active: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: none;
  border-radius: 6px;
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : metaText({ theme })};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;

  &:hover {
    color: ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

export const EditIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color ${MOTION.fast}, border-color ${MOTION.fast};

  &:hover {
    border-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  svg {
    width: 12px;
    height: 12px;
  }
`

/**
 * 긴 본문의 편집 어포던스 — **점선은 hover/focus에서만**.
 *
 * 인라인 편집 키트는 읽기 모드 값에 상시 dashed underline을 깔아 "여기는 고칠 수 있다"를
 * 알린다. 날짜·위치처럼 한 줄짜리 필드에서는 맞는 처방이지만, 문단이 이어지는 본문에서는
 * 화면이 통째로 밑줄로 덮인다 — 실측: 이 지면의 편집 호스트 43개가 전부 점선을 달고 있었고,
 * 요약 3문단과 배경·전개·여파 본문이 전부 거기 포함됐다. 긴 글에 깔린 점선은 어포던스가
 * 아니라 **맞춤법 오류나 깨진 링크**로 읽히고, 본문 안 엔티티 링크(진짜 밑줄)와도 다툰다.
 *
 * 같은 판단이 이미 h1에 있었다(detail-hero TitleHost: "44px 굵은 제목 밑의 상시 점선은
 * 맞춤법 오류/깨진 링크처럼 보인다"). 그 규칙을 긴 본문 전체로 넓힌다 — 어포던스는
 * hover 시의 점선과 ✎ 버튼이 충분히 진다. 키보드 사용자를 위해 focus-within도 함께.
 */
export const longFormEditAffordance = css`
  [data-edit-host] > span:first-child {
    text-decoration-line: none;
  }

  [data-edit-host]:hover > span:first-child,
  [data-edit-host]:focus-within > span:first-child {
    text-decoration-line: underline;
  }
`

/**
 * 본문 속 표는 넓은 트랙으로 편다 — 720 안에서 4열 표의 칸이 130px 남짓이라 '영토 —
 * 독도'가 세 줄로 꺾였다. 편집 중(textarea·에디터)엔 건드리지 않도록 읽기 뷰의 표만.
 */
export const proseTableBreakout = css`
  [role='region'] table {
    ${breakout}
    /* 전체 폭에서는 표가 문서 열을 그대로 채운다(breakoutGutter 0) */
    width: 100%;
  }

  /*
   * ⚠️ 공용 읽기 뷰(RichTextReadView)는 16MB 대용량 전기용으로 content-visibility: auto가
   *    걸려 있어, 사건 상세에서 키가 큰 AI 초안 패널이 닫히며 여러 단락이 한 프레임에 마운트될 때
   *    스크롤 이동과 겹치면 브라우저 paint containment가 새 단락 페인트를 건너뛰거나 표를 자른다.
   *    사건 단락 본문에서는 항상 즉시 레이아웃·페인트를 수행하도록 풀어 둔다.
   */
  [role='region'] {
    content-visibility: visible;
    contain-intrinsic-size: none;
  }
`

/**
 * 본문 속 소제목(h2~h4) 리듬 — 본문 단락 228개가 h3/h4 소제목을 쓴다(실측). 읽기 뷰의
 * 기본값(위 12px·아래 6px, 앞 문단 margin 8px에 겹침)이면 소제목이 **앞 문단의 끝줄처럼**
 * 붙어 읽히고, 바로 아래 본문과는 거의 붙는다. 위를 넓혀 새 덩어리의 시작으로, 아래는
 * 좁혀 딸린 본문과 한 묶음으로 — 근접성으로 위계를 만든다.
 */
export const proseHeadingRhythm = css`
  [role='region'] :is(h2, h3, h4) {
    margin: 1.6em 0 0.35em;
    line-height: 1.45;
  }

  [role='region'] > :is(h2, h3, h4):first-child {
    margin-top: 0;
  }
`

/**
 * 본문 문단 간격 — 공용 읽기 뷰 기본값(8px)은 이 본문의 줄 높이(15.5px × 1.78 ≈ 28px)에 비해 너무 좁아
 * Enter로 나눈 문단이 한 덩어리처럼 붙어 보였다. 글자 크기에 비례한 간격으로 문단을 갈라 보이게 한다.
 * `&&`로 공용 ReadBody 규칙(`[role='region'] p`)보다 우선한다.
 */
export const proseParagraphRhythm = css`
  && [role='region'] p:not(:last-child) {
    margin-bottom: 0.8em;
  }
`

/**
 * SectionBody — 읽기 본문(배경·전개·여파). 좁은 가독폭과 넉넉한 line-height.
 */
export const SectionBody = styled.div`
  ${longFormEditAffordance}
  ${proseTableBreakout}
  ${proseHeadingRhythm}
  ${proseParagraphRhythm}
  font-size: 15.5px;
  line-height: 1.78;
  color: ${({ theme }) => theme.colors.text.primary};
  ${proseMeasure}

  &:has(table) {
    max-width: none;
  }
`

/* ───────────────────────── Module data card ──────────────────────────── */

/**
 * 모듈의 데이터 묶음(작전 정보·교전 진영 등)을 감싸는 hairline 카드.
 * 사상자 stat 카드와 동일한 톤 — 좌측 3px 모듈색 액센트 + hover border.
 * 본문 narrative엔 카드를 쓰지 않는 원칙을 지키되, "수치/표" 성격의 모듈 데이터는
 * 이 카드로 묶어 본문과 시각적으로 분리한다($accent로 모듈색 주입).
 */
export const ModuleDataCard = styled.div<{ $accent: string }>`
  position: relative;
  padding: 14px 16px 14px 18px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  /* 12px은 이 지면에서 가장 둥근 값이었다 — 목록이 flat rows로 간 뒤의 톤에 맞춘다. */
  border-radius: ${RADIUS.MD};
  /**
   * 면(fill) 없음. 이 파일 머리말이 "카드/모듈은 hairline border 위주 — fill 카드 사용처
   * 없음"이라 적어 두고 정작 여기서 1.5~2% tint를 깔고 있었다. 목록도 그룹 머리글의
   * 회색 밴드(GROUP_BAND)를 폐기하고 지면색으로 갔다 — 경계는 선이 긋고, 면은 비운다.
   */
  background: transparent;
  transition: border-color ${MOTION.normal};

  &::before {
    content: '';
    position: absolute;
    top: 16px;
    left: 0;
    width: 3px;
    height: 16px;
    border-radius: 0 2px 2px 0;
    background: ${({ $accent }) => $accent};
    opacity: 0.55;
  }

  &:hover {
    border-color: ${({ theme }) => ledgerHairlineHover(theme.mode)};
  }
`

/* ───────────────────────── Definition list (모듈 데이터 표) ──────────── */

/**
 * 모듈에서 라벨-값 쌍을 sk할 때 사용. 카드 surface보다 가벼움.
 * 좌측 좁은 라벨 · 우측 값. 작은 화면에선 한 줄로 떨어진다.
 */
export const Definitions = styled.dl`
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 10px 18px;
  margin: 0;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
    gap: 4px 0;
  }
`

export const DefRow = styled.div`
  display: contents;
`

/**
 * 라벨 — 받는 값이 전부 한글이다('지휘관'·'병력'·'분쟁 유형'·'전쟁 비용').
 * uppercase는 한글에 아무 일도 하지 않고, 0.06em 라틴 트래킹은 자간만 벌려 읽기를
 * 해친다(목록이 한글 큰 제목에서 되돌린 것과 같은 규약). 색은 metaText — 11px은
 * text.tertiary가 AA에 가장 크게 미달하는 크기대다.
 */
export const DefLabel = styled.dt`
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: ${metaText};
  padding-top: 3px;

  @media (max-width: 640px) {
    margin-top: 8px;
  }
`

export const DefValue = styled.dd`
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  /* 병력·사상자·전쟁 비용이 들어오는 자리 — 목록의 모든 수치가 그렇듯 자릿수를 세운다. */
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* ───────────────────────── Tag/Chip primitives ───────────────────────── */

export const Tag = styled.span<{ $color?: string }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  font-size: 12.5px;
  font-weight: 500;
  background: transparent;
  color: ${({ theme, $color }) => $color ?? metaText({ theme })};
  border: none;
  white-space: nowrap;
`

export const TagRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

/* ───────────────────────── States ───────────────────────── */

export const StateBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 320px;
  padding: 40px;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ErrorText = styled.p`
  font-size: 14px;
  margin: 0;
  color: ${({ theme }) => theme.colors.error ?? '#dc2626'};
`

export const HelperText = styled.p`
  font-size: 12.5px;
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  line-height: 1.6;
`

/* 로딩/에러 상태 박스의 행동 링크(예: 목록으로 돌아가기). */
export const StateBackLink = styled(Link)`
  margin-top: 8px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/* ───────────────────────── Empty state & Self-Explanatory Guide ───────────────────────── */

/**
 * 개별 섹션이 비어 있을 때의 빈 상태(Section Empty State) —
 * 탭 전체가 비었을 때는 EventTabEmptyState가 단독으로 서고, 탭 안 일부 데이터가 채워진 뒤
 * 개별 하위 섹션만 비어 있을 때 고요한 중앙 정렬 빈 상태로 안내한다.
 */
export const EmptyGuide = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  gap: 12px;
  padding: 8px 0 16px;
  width: 100%;
  background: transparent;
`

export const EmptyGuideBody = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  max-width: 520px;
`

export const EmptyGuideTitle = styled.p`
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  line-height: 1.45;
  letter-spacing: -0.01em;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const EmptyGuideDesc = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const EmptyGuideActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  margin-top: 2px;
`

export const EmptyPrimaryAction = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 15px;
  /* 보조 단추(알약)와 같은 모양 — 네모·알약이 나란히 서면 서로 다른 부품처럼 보였다 */
  border-radius: 999px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? ledgerBackground('dark') : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: opacity ${MOTION.fast} ease;

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    opacity: 0.9;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

/**
 * 한 줄 빈 상태 — 섹션 제목 바로 아래 [아이콘 · 짧은 말 · 단추]. 긴 설명은 단추 hover 툴팁(data-tip)으로.
 * 섹션 제목을 되풀이하던 굵은 문장과 두 줄 설명을 걷어 낸 형태.
 */
export const EmptyInline = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 14px;
  padding: 2px 0 12px;
`

export const EmptyInlineLead = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`

export const EmptyInlineIcon = styled.span<{ $tone?: string }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  flex-shrink: 0;
  color: ${({ $tone, theme }) => $tone ?? theme.colors.text.secondary};
  background: ${({ $tone, theme }) =>
    $tone
      ? `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 20 : 12}%, transparent)`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.045)'};

  svg {
    width: 16px;
    height: 16px;
  }
`

export const EmptyInlineText = styled.span`
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

export const EmptyInlineActions = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

export const EmptySecondaryAction = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  svg {
    width: 13px;
    height: 13px;
    color: ${({ theme }) => theme.colors.text.secondary};
    flex-shrink: 0;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)')};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};

    svg {
      color: ${({ theme }) => ledgerAccent(theme.mode)};
    }
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

/**
 * 섹션 비어 있을 때 통일 placeholder. text + 옵션 CTA가 한 묶음으로 보이도록.
 * 회색 italic 한 줄 + 좌측 dashed 강조선. HelperText는 보조 텍스트(에러·hint)
 * 용도로 둠.
 */
export const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 0 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 13.5px;
  line-height: 1.6;
`

/**
 * 빈 상태 헤더 — 맥락 아이콘 + 한 줄 안내. 아이콘은 emoji/노드로 전달.
 * italic은 보조 메타용으로 예약하고, 빈 상태는 또렷한 secondary 텍스트로 발견성 ↑.
 */
export const EmptyStateHead = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

export const EmptyStateIcon = styled.span`
  display: inline-flex;
  font-size: 16px;
  line-height: 1;
  opacity: 0.65;
`

export const EmptyStateLine = styled.span`
  color: ${({ theme }) => theme.colors.text.secondary};
`

/* ───────────────────────── 빈 탭 ───────────────────────── */

/**
 * 탭에 아직 아무 기록이 없을 때 — 탭 아래 하얀 지면에 버튼 하나(또는 구분선 하나)만 남던 것을
 * '무엇을 둘 수 있는 자리인가'를 말하는 머리로 바꾼다.
 */
export const TabEmpty = styled.section`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 4px;
`

export const TabEmptyHead = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

export const TabEmptyTitle = styled.h2`
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const TabEmptyText = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: ${metaText};
`

/** 빈 탭의 채우기 버튼 줄 — 둘 이상이면 가로로 잇고 좁으면 접힌다 */
export const TabEmptyActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`

export const TabEmptyAction = styled.button`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`
