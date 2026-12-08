/**
 * 카탈로그 키보드 상호작용
 *
 * - 페이지 단축키: ? → 도움말, / → 검색 포커스, Esc → 최상위 레이어 하나만 닫기
 * - 리스트 네비게이션: ↑/↓/Home/End → 이전/다음 선택, Enter → 상세 이동
 *
 * ## 스코프 원칙 (2026-07-28 검토 배치 2)
 *
 * 이 훅들은 `window`에 keydown을 건다. 예전에는 제외 대상이 input/textarea/
 * contentEditable뿐이어서, "리스트 네비게이션"이라는 *지역* 기능이 페이지 전체의
 * 키 입력을 가로챘다:
 *  - 사건이 하나라도 선택돼 있으면 Enter가 preventDefault돼 **어떤 버튼도 키보드로
 *    누를 수 없었고**, 대신 상세로 이탈했다(게다가 클로저가 stale이라 *직전에 보던*
 *    사건으로 갔다).
 *  - `<select>`(정렬·페이지 크기·세기)에 포커스가 있어도 ↑↓를 가로채 값이 안 바뀌었다.
 *  - 목록에 항목이 하나라도 있으면 ↑↓·Home·End의 **기본 스크롤이 페이지 전역에서
 *    사라졌다**.
 *
 * 지금 규칙:
 *  1. 리스트 네비게이션은 **포커스가 실제 목록 행(`[data-event-id]`) 안에 있을 때만**
 *     동작한다. 그 밖에서는 브라우저 기본 동작(스크롤·select 조작)을 건드리지 않는다.
 *  2. 오버레이(모달·메뉴)가 열려 있으면 훅 자체가 등록되지 않는다(`enabled`).
 *  3. Enter는 **눌린 그 행**의 id로 이동한다 — 상태 클로저를 읽지 않아 stale이 없다.
 *  4. 선택이 바뀌면 그 행으로 포커스를 옮긴다(스크롤은 페이지의 단일 지점이 담당).
 */
import { useEffect } from 'react'
import type { RefObject } from 'react'
import type { useNavigate } from 'react-router-dom'

import { pathKeys } from '@/shared/router'

/** 목록 행 하나를 식별하는 속성 — 행 렌더러(event-list-item)와 공유하는 계약 */
const ROW_SELECTOR = '[data-event-id]'
/**
 * ↑↓가 순회하는 **정지점 전체** — 행 + 세기·연도 밴드 머리글.
 *
 * 밴드 머리글도 여기 들어오는 이유: 머리글은 원래 각자 탭 정지점이었는데, 실측 결과
 * 목록 안 탭 정지점 64개 중 **62개가 머리글**이었다(행은 로빙 규약대로 1개). 목록을
 * 지나 다음 컨트롤로 가려면 Tab을 62번 눌러야 했고, 이는 '목록의 유일한 탭 정지점'
 * 이라는 이 파일의 계약과도 정면으로 어긋난다. 머리글을 tabIndex -1로 내리는 대신
 * **화살표 순회에 편입**해, 정지점은 하나로 줄이면서 접기/펼치기 도달성은 지킨다.
 */
const STOP_SELECTOR = '[data-event-id], [data-band-toggle]'

/**
 * (제거됨) `isInteractiveTarget` — `button, a, [role="button"]`까지 막던 넓은 가드.
 *
 * 세 소비처가 전부 그 넓이 때문에 회귀를 냈고, 지금은 셋 다 자기 가드를 갖는다:
 * `?`·`/`는 `isTextEntryTarget`, Esc는 `isEscapeReservedTarget`, 리스트 내비는
 * 아래 훅 안의 인라인 가드(행 안 액션에서는 ↑↓를 통과시켜야 한다 — 검토 A11Y-3).
 * 되살리지 말 것. 아래 두 주석의 '넓은 가드'는 이 함수를 가리킨다.
 */

/**
 * **텍스트 입력** 요소인가 — `?`·`/` 전용 가드.
 *
 * 예전의 넓은 가드는 버튼·링크·다이얼로그까지 막았다. 그것을 `?`에 쓰면
 * 도움말 모달이 열린 순간(포커스 트랩이 첫 focusable인 닫기 **버튼**으로 포커스를 옮긴다)
 * `?`가 삼켜져 **모달 안에서는 같은 키로 닫을 수 없다** — 정작 모달 본문은 '이 도움말
 * 열기/닫기'라고 안내한다. 포털 수정으로 모달이 실제로 렌더되면서 드러난 어긋남이다.
 * 글자 입력을 가로채면 안 되는 것은 텍스트 입력 요소뿐이므로 그것만 막는다.
 */
const isTextEntryTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null
  if (!element) return false
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return true
  }
  return Boolean(element.isContentEditable)
}

/**
 * Esc를 삼켜야 하는 대상인가 — **Escape 전용** 가드.
 *
 * 예전에는 위의 넓은 가드를 재사용했는데, 그건 `button, a, [role="button"]`까지
 * `closest`로 막는다. 그래서 상세 패널 안 **아무 버튼에 포커스가 있으면 Esc가 죽었다** —
 * 하필 그 버튼 중 하나가 `title="닫기 (Esc)"`인 ✕였다(1920px 실측: ✕에 포커스 → Esc →
 * 패널 그대로, 목록 행에 포커스 → Esc → 정상 닫힘). 데스크톱 패널은 `role="region"`이라
 * 자체 Esc 핸들러도 없어(그건 모바일 dialog 분기 전용) 이 훅이 유일한 경로였다.
 *
 * 그렇다고 텍스트 입력만 막으면 반대편 회귀가 열린다. 그래서 **Esc에 자기 계약이 있는
 * 것만** 막는다:
 *  - 텍스트 입력 — 브라우저가 입력값을 지우는 네이티브 동작. 검색어를 다듬을 때마다
 *    보던 사건의 드로어가 함께 닫히면 안 된다.
 *  - 네이티브 select — 열린 드롭다운을 Esc로 취소하는 계약(실측으로 확인).
 *  - dialog·menu·listbox 컨테이너 — 자기 Esc를 스스로 처리한다. 여기를 통과시키면
 *    "모달은 남고 뒤의 상세 선택만 조용히 풀리는" 과거 결함이 되살아난다. 특히 사건 등록
 *    모달은 dirty 확인이 비동기라 `closeTopOverlay`에 **일부러 빠져 있어**(use-catalog-modals
 *    주석) 이 가드가 유일한 방어선이다.
 *
 * 빠진 것은 `button, a, [role="button"], [role="option"]` — 버그를 만들던 바로 그 집합이다.
 */
const isEscapeReservedTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null
  if (!element) return false
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    return true
  }
  if (element.isContentEditable) return true
  return Boolean(
    element.closest?.(
      '[role="dialog"]:not([data-catalog-drawer]), [role="menu"], [role="listbox"], [contenteditable="true"]',
    ),
  )
}

/**
 * 모달 다이얼로그가 열려 있는가 — `/` 전용 가드.
 *
 * `isTextEntryTarget`은 input/textarea/contenteditable만 막는다. 그래서 폼 모달이 열려
 * 있고 포커스가 날짜·국가처럼 **버튼**에 있으면 `/`가 통과해, 모달 뒤 카탈로그 검색창으로
 * 포커스를 옮겨 버렸다. `aria-modal` 다이얼로그 밖으로 포커스가 탈출하는 것이라
 * `?`가 삼켜지는 것보다 심각하다.
 *
 * 포커스가 body에 있어도(모달 열림 직후 등) 막아야 하므로 대상이 아니라 **문서 전체**를
 * 본다.
 */
const isModalDialogOpen = (): boolean => {
  if (typeof document === 'undefined') return false
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))
}

interface CatalogShortcutsArgs {
  searchInputRef: RefObject<HTMLInputElement | null>
  setShortcutHelpOpen: (updater: (value: boolean) => boolean) => void
  /** 가장 위 오버레이 하나만 닫고 닫았는지 반환 — Escape 우선순위의 단일 출처 */
  closeTopOverlay: () => boolean
  /** closeTopOverlay 밖에서 자체 Esc를 처리하는 상위 모달(인물·국가·등록·휴지통 모달)이 열려 있는가 */
  hasBlockingOverlay?: boolean
  selectedEventId: string | null
  clearSelectedEvent: () => void
}

/** ? · / · Esc 단축키 */
export function useCatalogShortcuts(args: CatalogShortcutsArgs) {
  const {
    searchInputRef,
    setShortcutHelpOpen,
    closeTopOverlay,
    hasBlockingOverlay = false,
    selectedEventId,
    clearSelectedEvent,
  } = args

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const escapeReserved = isEscapeReservedTarget(event.target)
      const inTextEntry = isTextEntryTarget(event.target)
      if (event.key === '?' && !inTextEntry) {
        event.preventDefault()
        setShortcutHelpOpen((open) => !open)
      } else if (event.key === '/' && !inTextEntry && !isModalDialogOpen()) {
        event.preventDefault()
        searchInputRef.current?.focus()
      } else if (event.key === 'Escape') {
        // 열린 레이어가 있으면 그것 *하나만* 닫는다. 예전에는 도움말만 특별 취급하고
        // 그 외에는 무조건 선택을 해제해, 요약 모달을 띄운 채 Esc를 누르면 모달은
        // 남고 뒤의 상세 선택이 조용히 풀렸다.
        if (closeTopOverlay()) return
        if (hasBlockingOverlay) return
        // Esc에 자기 계약이 있는 대상만 비켜준다 — 상세 패널의 ✕·이전/다음 같은
        // **버튼은 더 이상 막지 않는다**(isEscapeReservedTarget 주석 참고).
        if (escapeReserved) return
        if (selectedEventId) clearSelectedEvent()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [
    selectedEventId,
    searchInputRef,
    setShortcutHelpOpen,
    closeTopOverlay,
    hasBlockingOverlay,
    clearSelectedEvent,
  ])
}

interface CatalogListNavigationArgs {
  setSelectedEventId: (id: string | null) => void
  navigate: ReturnType<typeof useNavigate>
  /** 오버레이가 닫혀 있을 때만 true — false면 리스너를 아예 안 건다 */
  enabled: boolean
  /** ←/→ 트리 키가 부르는 하위 사건 펼치기/접기 토글 */
  toggleEventExpansion: (eventId: string) => void
}

/**
 * ↑ ↓ Home End Enter — 리스트 네비게이션 (포커스가 목록 행 안에 있을 때만)
 *
 * 이동 대상은 **실제로 렌더된 행**(스크롤 컨테이너 `[data-list-scroller]` 안의
 * `[data-event-id]`)에서 뽑는다. 평탄화 모델 배열을 쓰면 접힌 세기·연도 밴드에 숨은
 * 항목까지 후보가 되어, 화살표가 화면에 없는 사건을 선택하고 포커스는 아무 데도 가지 않는다.
 */
export function useCatalogListNavigation(args: CatalogListNavigationArgs) {
  const { setSelectedEventId, navigate, enabled, toggleEventExpansion } = args

  useEffect(() => {
    if (!enabled) return

    const handleKeyDown = (event: KeyboardEvent) => {
      // 포커스가 목록 행 안에 있을 때만 반응한다. 이 게이트 하나가 툴바 버튼·
      // select·드로어·타임라인에서의 오작동과 페이지 스크롤 차단을 함께 없앤다.
      const focusedStop = (event.target as HTMLElement | null)?.closest?.(
        STOP_SELECTOR,
      ) as HTMLElement | null
      if (!focusedStop) return
      /** 행 위인가 밴드 머리글 위인가 — 행에서만 성립하는 키(←/→ 트리, ⌘+Enter)를 가른다 */
      const focusedRow = focusedStop.matches(ROW_SELECTOR) ? focusedStop : null
      /**
       * ⚠️ 인터랙티브 가드는 **행 밖**에만 건다(검토 A11Y-3).
       *
       * 예전엔 행 안의 셰브론·북마크 버튼에 포커스가 가도 이 가드에 걸려 ↑↓가 통째로
       * 죽었다 — 브라우저 기본 스크롤만 일어나 포커스한 셰브론이 화면 밖으로 밀렸고,
       * 부모 하나를 여닫는 데 Tab→Enter→Shift+Tab→↓ 네 키가 필요했다. 로빙 규약에서
       * 행내 액션은 '행 안'이지 '목록 밖'이 아니므로, 거기서도 ↑↓는 행을 옮겨야 한다.
       * 행 밖(툴바·드로어·모달)은 종전대로 막는다.
       */
      const inTextOrOverlay = (event.target as HTMLElement | null)?.closest?.(
        'input, textarea, select, [contenteditable="true"], [role="listbox"], [role="menu"], [role="dialog"], [role="option"]',
      )
      if (inTextOrOverlay) return

      /**
       * ←/→ — 트리 위젯 표준(WAI-ARIA APG). 목록이 계층을 그리면서도 계층을 **조작하는**
       * 키 계약은 없었다: 화살표는 상하 이동뿐이고 펼치기는 마우스나 Tab→Enter뿐이었다.
       *   → : 접혀 있으면 펼치고, 이미 펼쳐져 있으면 첫 자식으로 내려간다
       *   ← : 펼쳐져 있으면 접고, 아니면 부모 행으로 올라간다
       * 자식이 없는 행에서는 preventDefault를 하지 않는다 — 가로 스크롤을 뺏지 않기 위해.
       */
      /**
       * 밴드 머리글 위의 ←/→ — 행의 트리 키와 **같은 의미**로 맞춘다.
       * → 펼치기 / ← 접기. 이미 그 상태면 아무 일도 하지 않는다(가로 스크롤을 뺏지 않기 위해).
       * Enter·Space는 button 기본 동작이 이미 토글이라 따로 가로채지 않는다.
       */
      if (!focusedRow) {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          const expanded = focusedStop.getAttribute('aria-expanded') === 'true'
          const wantExpand = event.key === 'ArrowRight'
          if (expanded !== wantExpand) {
            event.preventDefault()
            focusedStop.click()
          }
          return
        }
      }

      if (
        focusedRow &&
        (event.key === 'ArrowRight' || event.key === 'ArrowLeft')
      ) {
        const rowId = focusedRow.dataset.eventId
        if (!rowId) return
        const canExpand = focusedRow.dataset.canExpand === 'true'
        const isExpanded = focusedRow.dataset.expanded === 'true'
        const listRoot = focusedRow.closest('[data-list-scroller]') ?? document
        const treeRows = Array.from(
          listRoot.querySelectorAll<HTMLElement>(ROW_SELECTOR),
        )
        const focusRow = (targetId: string | null | undefined) => {
          if (!targetId) return
          const target = treeRows.find(
            (candidate) => candidate.dataset.eventId === targetId,
          )
          if (!target) return
          event.preventDefault()
          setSelectedEventId(targetId)
          target.focus({ preventScroll: true })
        }

        if (event.key === 'ArrowRight') {
          if (canExpand && !isExpanded) {
            event.preventDefault()
            toggleEventExpansion(rowId)
            return
          }
          if (canExpand && isExpanded) {
            // 첫 자식 = DOM에서 바로 다음 행이면서 부모가 나인 행.
            const next = treeRows[treeRows.indexOf(focusedRow) + 1]
            if (next?.dataset.parentId === rowId) focusRow(next.dataset.eventId)
          }
          return
        }

        if (canExpand && isExpanded) {
          event.preventDefault()
          toggleEventExpansion(rowId)
          return
        }
        focusRow(focusedRow.dataset.parentId)
        return
      }

      /**
       * 상세 **페이지로 이동**은 수식키를 요구한다(Ctrl/⌘+Enter).
       *
       * 이전엔 맨 Enter가 이동이었다. 그런데 같은 행에서 클릭과 Space는 드로어를 열고
       * Enter만 페이지를 떠나, 같은 요소의 활성화 결과가 셋으로 갈렸다(실측 확인:
       * click/Space → `?event=` 추가, Enter → `/events/{id}/`). 화살표로 목록을 훑다가
       * Enter를 누르면 목록·스크롤·접힘 상태를 통째로 잃는다.
       * 이제 Enter/Space는 둘 다 '선택(드로어)'이고(행 자체 onKeyDown이 담당),
       * 여기서는 수식키가 있을 때만 이동한다 — 링크의 관례(⌘+클릭)와도 맞는다.
       */
      if (focusedRow && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        // 눌린 *그 행*으로 이동 — 상태 클로저를 읽지 않으므로 stale이 없다.
        const rowId = focusedRow.dataset.eventId
        if (!rowId) return
        event.preventDefault()
        navigate(pathKeys.events.detail(rowId))
        return
      }

      /**
       * ⚠️ 스코프는 **스크롤 컨테이너**지 `role="list"`가 아니다.
       *
       * `role="list"`는 목록 전체가 아니라 **연도 그룹마다 하나씩** 있다
       * (event-compact-list의 `List.RowList`). 그래서 그룹의 마지막 행에서 ArrowDown이
       * 무동작이었고, 1행짜리 연도 그룹에서는 ↑↓가 아예 아무 일도 하지 않았다.
       * 드로어의 '이전/다음'(페이지의 navigableItems 전역)과 이동 집합이 갈리던
       * 계약 위반도 함께 해소된다.
       *
       * 접힌 밴드의 행은 애초에 DOM에 없으므로 '보이는 행만 순회'라는 계약은 그대로다.
       */
      const listRoot = focusedStop.closest('[data-list-scroller]') ?? document
      const stops = Array.from(
        listRoot.querySelectorAll<HTMLElement>(STOP_SELECTOR),
      )
      if (stops.length === 0) return

      const currentIndex = stops.indexOf(focusedStop)
      let newIndex = currentIndex

      if (event.key === 'ArrowDown') {
        event.preventDefault()
        newIndex = Math.min(currentIndex + 1, stops.length - 1)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        newIndex = Math.max(currentIndex - 1, 0)
      } else if (event.key === 'Home') {
        event.preventDefault()
        newIndex = 0
      } else if (event.key === 'End') {
        event.preventDefault()
        newIndex = stops.length - 1
      } else {
        return
      }

      if (newIndex === currentIndex) return
      const nextStop = stops[newIndex]
      if (!nextStop) return

      /* 밴드 머리글로 옮길 때는 **선택을 건드리지 않는다** — 머리글은 사건이 아니라
         구간이라, 지나간다고 상세가 바뀌면 드로어가 엉뚱한 사건을 계속 갈아 끼운다. */
      const nextId = nextStop.dataset.eventId
      if (nextId) setSelectedEventId(nextId)
      // 포커스를 새 정지점으로 옮긴다 — 다음 화살표 입력이 같은 게이트를 통과하고,
      // 스크린리더도 이동을 따라온다. 스크롤은 여기서 하지 않는다:
      // 선택 변경 시 스크롤은 events.page의 단일 effect가 담당한다(중복 방지).
      nextStop.focus({ preventScroll: true })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, navigate, setSelectedEventId, toggleEventExpansion])
}
