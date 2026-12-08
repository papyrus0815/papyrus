import { createGlobalStyle } from 'styled-components'

export const GlobalStyle = createGlobalStyle`
  :root {
    --color-primary: #0b57d0;
    --color-primary-100: #e8f0fe;
    --color-primary-200: #d3e3fd;
    --color-primary-300: #a8c7fa;
    /* ContentArea 자체가 상단 바 아래에서 시작하므로 내부 지면의 추가 오프셋(--header-height)은 0 유지 */
    --header-height: 0px;
    /* Google AI Studio 상단 글로벌 헤더 바 높이 (52px) */
    --app-top-bar-height: 52px;
    /* Google AI Studio 좌측 사이드바 기본 펼침 폭 (접힘 시 JS에서 64px로 전환) */
    --nav-rail-width: 232px;
    /* AI Studio 우·하단 프레임 인셋 및 둥근 메인 캔버스 반경 */
    --canvas-inset: 12px;
    --canvas-radius: 16px;
    --canvas-height: calc(100vh - var(--app-top-bar-height) - var(--canvas-inset));
    --app-chrome-bg: #f0f4f9;
    --canvas-border: #dde3ea;
    /* 좌측 목록 사이드바(국가 목록·정부 목록 등) 펼침 폭 */
    --list-sidebar-full: 300px;
    /* 우측 콘텐츠 안에서 position:fixed로 뷰포트를 쓰는 지면(사건 카탈로그 등)이 참조 */
    --content-left-inset: var(--nav-rail-width);
    /* 계정·유틸은 좌측 사이드바 하단 독에 내장되므로 플로팅 오버랩 여백 불필요 */
    --user-panel-height: 0px;
    --sidebar-width: 236px;
    --focus-ring: 0 0 0 2px rgba(11, 87, 208, 0.32);
    --shadow-soft: 0 1px 2px rgba(0, 0, 0, 0.06);
    --shadow-lg: 0 8px 24px rgba(0, 0, 0, 0.12);
    --radius-8: 8px;
    --radius-10: 12px;
    --radius-12: 16px;
    --surface: #ffffff;
    --surface-elevated: rgba(255, 255, 255, 0.92);
    --border-color: #dde3ea;
    --border-color-light: #edf2f7;
    --border-color-hover: #c4c7c5;
    --glass-blur: 12px;
    --gradient-subtle: none;
  }

  body[data-theme='dark'] {
    --color-primary: #a8c7fa;
    --color-primary-100: rgba(168, 199, 250, 0.12);
    --color-primary-200: rgba(168, 199, 250, 0.22);
    --color-primary-300: #8ab4f8;
    --app-chrome-bg: #131314;
    --canvas-border: #2c2e30;
    --focus-ring: 0 0 0 2px rgba(168, 199, 250, 0.36);
    --surface: #1b1c1d;
    --surface-elevated: #242628;
    --border-color: #333537;
    --border-color-light: #282a2c;
    --border-color-hover: #444746;
  }

  body[data-theme='light'] {
    --app-chrome-bg: #f0f4f9;
    --canvas-border: #dde3ea;
  }

  /* 좁은 화면에서는 목록 사이드바 폭을 줄여 본문 폭 확보 */
  @media (max-width: 1280px) {
    :root {
      --list-sidebar-full: 276px;
    }
  }

  /* 모바일 — 사이드바는 서랍(Drawer)으로 전환되고 상단 바(52px) 아래 풀폭 캔버스를 쓴다 */
  @media (max-width: 640px) {
    :root {
      --nav-rail-width: 0px !important;
      --canvas-inset: 0px;
      --canvas-radius: 0px;
      --canvas-height: calc(100vh - var(--app-top-bar-height));
    }
  }

  /* ✍️ 전역 폰트 설정 — Pretendard Variable 기본 + 시스템 한글 fallback */
body {
    font-family:
      'Pretendard Variable', Pretendard,
      -apple-system, BlinkMacSystemFont,
      'Apple SD Gothic Neo', 'Noto Sans KR',
      'Inter', 'Segoe UI', Roboto,
      sans-serif;
    font-feature-settings: 'ss06', 'ss07';
    letter-spacing: -0.01em;
    margin: 0;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    accent-color: var(--color-primary);
  }
  /* 🏛️ 'CIVILIZATION' 타이틀처럼 특정 요소에만 Cinzel 폰트 적용 */
  h1, h2, h3 {}

  /* 📜 기타 기본 스타일 리셋 */
  *, *::before, *::after {
    box-sizing: border-box;
  }

  a {
    text-decoration: none;
    color: inherit;
  }

  /* color-scheme: app.tsx에서 document.documentElement와 테마 동기화 (다크에서 네이티브 select 배경 등) */
  html {
    scroll-behavior: smooth;
  }



  /*
   * 폼 컨트롤은 브라우저 기본 글꼴을 쓴다(상속하지 않음) — textarea만 고정폭 계열로 떨어져
   * placeholder가 '수상 배경·공적 등（선택）'처럼 전각 괄호·넓은 자간으로 벌어졌다(등록 모달 여러 곳).
   * 글꼴 가족만 앱 글꼴로 물려받게 한다(크기·굵기는 각 컴포넌트가 정한다).
   */
  :where(input, select, textarea, button) {
    font-family: inherit;
  }

  /* 포커스 링(접근성) */
  :where(button, [role="button"], a, input, select, textarea) {
    &:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
      border-color: var(--color-primary);
    }
  }

  /* selection 컬러 */
  ::selection {
    background: var(--color-primary);
    color: #fff;
  }

  /* 기본 컨트롤 공통 호버/활성화 상태 예쁘게 */
  :where(button, input, select, textarea) {
    transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease;
  }
`
