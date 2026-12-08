/**
 * Layout Styled Components
 * 페이지 레이아웃 관련 스타일
 */
import styled, { css } from 'styled-components'

import { BRAND, MOTION, toolbarControlHeight } from './theme'

export const PageScene = styled.div`
  position: fixed;
  top: 0;
  left: var(--content-left-inset, 0px);
  right: 0;
  bottom: 0;
  height: 100vh;
  border-radius: 0;
  border: none;
  padding-top: 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.background.primary};

  @media (max-width: 768px) {
    height: 100dvh;
  }
`

/**
 * 페이지 셸 — **폭 상한의 단일 소유자**(목록 뷰 한정).
 *
 * 툴바·본문·오류 배너를 한 캡 안에 담아 우측 끝을 1종으로 만들고 `margin: 0 auto`로
 * 중앙정렬한다. 앱 전역에서 페이지 레벨 캡은 예외 없이 `margin: 0 auto`와 짝이며
 * (administration-departments-list:1124 / collection:258 / person-groups-list:191 …),
 * 좌측정렬 캡을 쓰던 페이지는 여기 하나뿐이었다.
 *
 * ⚠️ concept-C의 "중앙 정렬 금지 — 좌측 스캔선이 폭에 따라 흔들린다"를 **의도적으로
 * 번복한 것**이다(2026-08-02 승인). 그 금지는 카드가 뷰포트를 따라 늘어나던 캡 이전
 * 세계의 판단이었다. 지금은 카드 폭이 상한에 고정돼 스캔선이 창 크기마다 한 번 정해져
 * 고정되고, 무엇보다 셸을 통째로 중앙정렬하므로 **카드 좌측 끝과 툴바 좌측 끝이 영구히
 * 같은 x에 선다** — 오히려 좌측정렬 시절이 그 규약을 깨고 있었다(카드 x=20, hairline 1900).
 *
 * 상한이 **선택 상태를 보지 않는다**는 것이 두 번째 계약이다. 요약 열 도입 전에는
 * `$hasSelection`으로 캡을 1160↔1620으로 넓혀야 목록과 패널 사이 구멍(1920:300px /
 * 2560:940px)이 안 생겼고, 그 대가로 선택할 때마다 페이지가 230px 미끄러졌다. 캡이
 * `pageWide`로 올라간 지금은 패널이 이미 캡 안에 들어오므로 **셸 폭이 상수**이고,
 * 선택 시 수평 이동이 0이다. 변하는 것은 카드 폭뿐이다(1840 → 1380).
 *
 * ⚠️ `transition`을 넣지 말 것 — max-width는 실제로 보간되므로 252행 목록 전체가
 * 12프레임 동안 리레이아웃된다. 즉시 스냅이 싸다.
 *
 * ⚠️⚠️ 2026-08-02 **재번복**: 위 캡과 중앙정렬은 사용자 지시로 전면 폐지됐다
 *   ("사건 리스트 페이지 목록 전체 화면을 써야 하는데 가운데로 되어 있다").
 *   캡의 실효 대역은 뷰포트 > 1880뿐이었고, 그 위에서 좌우로 죽는 폭이 2560에서 각 360px,
 *   3440에서 각 780px였다. 캡을 정당화하던 원래 사유("남는 폭 전부를 제목 트랙이 흡수해
 *   행 안에 빈 밴드가 생긴다")는 요약 열(7트랙) 도입으로 이미 절반이 무효였고, 이번
 *   열 사다리(`theme.ts` LIST_STEPS — 키워드·등록 시각까지 9트랙)가 나머지를 무효화한다.
 *
 *   **폭 상한은 이제 레포 어디에도 없다.** 가로 픽셀 흡수는 행 격자의 열 사다리가 하고,
 *   좌우 여백의 유일한 소유자는 아래 `padding` clamp다. 여기든 `CatalogSection`이든
 *   `ActiveContent`든 캡을 다시 심지 말 것 — 하나만 심어도 우측 끝이 즉시 2종이 된다.
 */
export const PageWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
  width: 100%;
  padding: 0;
  flex: 1;
  min-height: 0;
  overflow: hidden;
`

/*
 * (제거됨) `PageTopBar` · `PageTopTitle` — 참조 0인 죽은 export.
 * 페이지 h1은 상시 제거됐고(집중 보기 논의), 그 뒤로 이 둘을 렌더하는 곳이 없었다.
 * 32px 제목 스타일이 살아 있으면 다음 검토가 '현행 헤더'로 오독한다.
 */

/* primary action 버튼 — 페이지 내 *유일한 primary CTA*. ledger polish 평면 톤 안에서도
 * 채워진 indigo로 시인성 확보. hover는 한 톤 진하게(`primaryHover`)로만 변경.
 *
 * 모바일(<=640px)에서는 toolbar에서 숨기고 우하단 `CreateEventFab`를 별도 렌더 — 좁은 폭에서
 * toolbar가 5-6줄로 흩어지는 문제와, 사용자가 +CTA를 즉시 찾기 어려운 문제 동시 해결. */
export const CreateEventButton = styled.button`
  border-radius: 8px;
  padding: 8px 14px;
  ${toolbarControlHeight}
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.005em;
  cursor: pointer;
  transition: background ${MOTION.fast}, border-color ${MOTION.fast},
    box-shadow ${MOTION.fast};
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: ${({ theme }) => theme.colors.button.primary};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#3a3a3a' : theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};

  &:hover {
    background: ${({ theme }) => theme.colors.button.hover};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#484848' : theme.colors.button.hover};
  }

  &:focus-visible {
    outline: none;
    box-shadow: ${BRAND.focusRing};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  @media (max-width: 640px) {
    /* toolbar에서 hide — 우하단 FAB가 같은 액션을 제공 */
    display: none;
  }
`

export const CreateEventFab = styled.button`
  display: none;

  @media (max-width: 640px) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    right: 16px;
    bottom: max(16px, calc(env(safe-area-inset-bottom) + 12px));
    width: 56px;
    height: 56px;
    border-radius: 50%;
    border: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#3a3a3a' : 'transparent')};
    background: ${({ theme }) => theme.colors.button.primary};
    color: ${({ theme }) => theme.colors.button.text};
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
    cursor: pointer;
    z-index: 1050;
    transition: background ${MOTION.fast}, transform ${MOTION.fast};

    &:hover {
      background: ${({ theme }) => theme.colors.button.hover};
    }

    &:active {
      transform: scale(0.96);
    }

    &:focus-visible {
      outline: none;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28), ${BRAND.focusRing};
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/* toolbar — *카드 아닌 단순 flex row*. border / bg 모두 제거.
 * (이전: card-in-card 인상 → 14개 bordered children 위에 또 카드 1개) */
/**
 * 툴바의 **기준면** — 3존 격자를 유지할지 wrap으로 풀지는 뷰포트가 아니라 이 폭이 정한다.
 *
 * 임계를 미디어 쿼리로 두던 시절, 좌측 사건 목록 사이드바(약 360px)가 계산에서 빠져
 * 있었다. 뷰포트 1100이면 분기는 '넓은 폭'인데 툴바가 실제로 쓸 수 있는 폭은 700px이라,
 * 액션 트랙이 0px로 눌리고 그 안의 버튼 넷이 카드 밖으로 밀려 나갔다(실측 1100:
 * 필요 835 / 가용 700). 사이드바는 접을 수 있어 같은 뷰포트에서 폭이 두 가지다 —
 * 미디어 쿼리로는 원리상 맞출 수 없다.
 *
 * ⚠️ `container-type: inline-size`는 layout 봉쇄를 동반해 이 요소를 fixed 자손의
 * 컨테이닝 블록으로 만든다. 툴바의 드롭다운·메뉴는 전부 body 포털(useAnchoredPosition)
 * 이라 자손에 fixed가 0건이라는 전제 위에서만 안전하다 — 여기에 fixed를 들이지 말 것.
 */
export const TopFilterBarShell = styled.div`
  width: 100%;
  padding: 0 clamp(16px, 1.4vw, 24px);
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => theme.colors.background.primary};
  container-type: inline-size;
  container-name: catalogtoolbar;
`

export const TopFilterBar = styled.div.attrs(
  () => ({ 'data-catalog-toolbar': '' }) as Record<string, string>,
)`
  display: grid;
  grid-template-columns: clamp(240px, 20cqw, 520px) auto minmax(0, 1fr);
  column-gap: 10px;
  align-items: center;
  padding: 10px 0;

  @container catalogtoolbar (max-width: 1080px) {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
`

export const ActiveFiltersRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 32px;
  padding: 6px clamp(16px, 1.4vw, 24px);
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => theme.colors.background.primary};
`

export const CatalogSplit = styled.div<{ $hasSelection?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $hasSelection }) =>
    $hasSelection ? 'minmax(0, 1fr) clamp(400px, 24vw, 600px)' : 'minmax(0, 1fr)'};
  gap: 0;
  flex: 1;
  min-height: 0;
  overflow: hidden;

  @media (max-width: 1400px) {
    grid-template-columns: ${({ $hasSelection }) =>
      $hasSelection ? 'minmax(0, 1fr) clamp(350px, 27vw, 420px)' : 'minmax(0, 1fr)'};
    gap: 0;
  }

  @media (max-width: 1200px) {
    grid-template-columns: 1fr;
    gap: 0;
  }

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    gap: 0;
  }
`

/*
 * (제거됨) CatalogSection — 소비처 0인 죽은 export.
 *
 * 같은 이름이 `list.styles.ts`에도 있고 목록 카드가 쓰는 건 **그쪽**이다
 * (`event-compact-list.tsx`의 `List.CatalogSection`). 파일명이 layout이라 폭·레이아웃을
 * 고치러 온 사람이 여기를 먼저 열고 고친 뒤 "아무 일도 안 일어난다"에 빠지는 함정이었다.
 */
