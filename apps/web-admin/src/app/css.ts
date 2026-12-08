import { createGlobalStyle } from 'styled-components'

export const GlobalStyle = createGlobalStyle`
  :root {
    --color-primary: #1f1f1f;
    --color-primary-100: #f2f2f2;
    --color-primary-200: #e5e5e5;
    --color-primary-300: #d4d4d4;
    /* Google AI Studio는 상단 글로벌 헤더가 없음 (0px) */
    --header-height: 0px;
    /* Google AI Studio 좌측 사이드바 기본 펼침 폭 (접힘 시 JS에서 64px로 전환) */
    --nav-rail-width: 236px;
    /* AI Studio는 컨텐츠 영역 바깥 여백·둥근 모서리 없는 완전 평면(Flush) 분할 */
    --canvas-inset: 0px;
    --canvas-radius: 0px;
    --canvas-height: 100vh;
    --app-chrome-bg: #ffffff;
    --canvas-border: #e5e5e5;
    /* 좌측 목록 사이드바(국가 목록·정부 목록 등) 펼침 폭 */
    --list-sidebar-full: 300px;
    /* 우측 콘텐츠 안에서 position:fixed로 뷰포트를 쓰는 지면(사건 카탈로그 등)이 참조 */
    --content-left-inset: var(--nav-rail-width);
    /* 계정·유틸은 좌측 사이드바 하단 독에 내장되므로 플로팅 오버랩 여백 불필요 */
    --user-panel-height: 0px;
    --sidebar-width: 236px;
    --focus-ring: 0 0 0 2px rgba(31, 31, 31, 0.18);
    --shadow-soft: 0 1px 2px rgba(0, 0, 0, 0.05);
    --shadow-lg: 0 8px 24px rgba(0, 0, 0, 0.1);
    --radius-8: 8px;
    --radius-10: 10px;
    --radius-12: 12px;
    --surface: #ffffff;
    --surface-elevated: rgba(255, 255, 255, 0.96);
    --border-color: #e5e5e5;
    --border-color-light: #efefef;
    --border-color-hover: #d4d4d4;
    --glass-blur: 12px;
    --gradient-subtle: none;
  }

  body[data-theme='dark'] {
    --color-primary: #e8e8e8;
    --color-primary-100: rgba(255, 255, 255, 0.06);
    --color-primary-200: rgba(255, 255, 255, 0.12);
    --color-primary-300: #a3a3a3;
    --app-chrome-bg: #181818;
    --canvas-border: #2c2c2c;
    --focus-ring: 0 0 0 2px rgba(255, 255, 255, 0.24);
    --surface: #181818;
    --surface-elevated: #202020;
    --border-color: #2c2c2c;
    --border-color-light: #242424;
    --border-color-hover: #3d3d3d;
  }

  body[data-theme='light'] {
    --app-chrome-bg: #ffffff;
    --canvas-border: #e5e5e5;
  }

  /* 좁은 화면에서는 목록 사이드바 폭을 줄여 본문 폭 확보 */
  @media (max-width: 1280px) {
    :root {
      --list-sidebar-full: 276px;
    }
  }

  /* 모바일 — 사이드바는 서랍(Drawer)으로 전환되고 풀뷰포트 캔버스를 쓴다 */
  @media (max-width: 640px) {
    :root {
      --nav-rail-width: 0px !important;
      --canvas-inset: 0px;
      --canvas-radius: 0px;
      --canvas-height: 100vh;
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

  /* selection 컬러 — 다크/라이트 양쪽에서 본문 가독성 보장 */
  ::selection {
    background: rgba(0, 0, 0, 0.14);
    color: #111111;
  }

  body[data-theme='dark'] ::selection {
    background: rgba(255, 255, 255, 0.22);
    color: #ffffff;
  }

  /* 기본 컨트롤 공통 호버/활성화 상태 예쁘게 */
  :where(button, input, select, textarea) {
    transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease;
  }
`
