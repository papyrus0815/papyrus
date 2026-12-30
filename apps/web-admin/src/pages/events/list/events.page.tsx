/**
 * Events Catalog Page
 * FSD: pages/events/list
 *
 * 조립(composition) 레이어. 비즈니스 로직은 features/entities, UI는 widgets/components,
 * 페이지 전용 훅은 ./hooks/* 에 위임한다.
 */
import React, {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react'

import {
  type InfiniteData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  FiAlertTriangle,
  FiCornerLeftUp,
  FiLayers,
  FiPlus,
  FiRefreshCw,
} from 'react-icons/fi'
import {
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'

import { transformEventsFromApi, useEvents } from '@/entities/event/model'
import type { FilterChip } from '@/entities/event/model'
import { EVENTS_PAGE_SIZE_ALL } from '@/entities/event/model/types'
import { EventPanelLoading } from '@/entities/event/ui/panel-loading'
import { getEventById, getEventsCount } from '@/shared/api/events'
import type { EventFetchError, EventResponseDto } from '@/shared/api/events'
import { eventKeys } from '@/shared/api/event-query-keys'
import { useEventFilters } from '@/features/event-filters/model'
import {
  combineReferenceState,
  type FilterReferenceState,
  type ReferenceLoadState,
} from '@/features/event-filters/model/reference-label'
import {
  buildYearBuckets,
  getEventDescendantCount,
  groupYearsByCentury,
  isCollectionEvent,
  isTreeRoot,
  orderRowsForRender,
  selectMatchedRows,
  selectVisibleRows,
  useEventHierarchy,
} from '@/features/event-hierarchy/model'
import {
  CATALOG_VIEW_MODES,
  type CatalogViewMode,
  FILTER_ALL,
  HIDEABLE_COLUMNS,
  type ListColumnKey,
} from '@/features/event-list/lib'
import type { SortOption } from '@/features/event-list/lib/constants'
import { pathKeys } from '@/shared/router'
import {
  CountryInlineModal,
  type CountryInlineModalTarget,
} from '@/widgets/country/country-inline-modal/country-inline-modal'
import { PersonInlineModal } from '@/widgets/person/person-inline-modal/person-inline-modal'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { useBookmarks } from '@/shared/hooks/use-bookmarks.hook'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import { useRecentEvents } from '@/shared/hooks/use-recent-events.hook'
import type { ListDensity } from '@/pages/events/styles/theme'
import { EventCompactList } from '@/widgets/event-list-compact/ui/event-compact-list'
import { EventDetailPanel } from '@/widgets/event-list/ui/event-detail-panel'

import type {
  EventHierarchyNode,
  HistoricalEvent,
} from '../create/events.types'
import * as Layout from '../styles/layout.styles'
import * as PageStyles from '../styles/list-page.styles'
import { formatDateRange } from '../utils/events.utils'

import { CatalogDetailDrawer } from './components/catalog-detail-drawer'
import { CatalogEntityFilterModals } from './components/catalog-entity-filter-modals'
import { CatalogOverlayModals } from './components/catalog-overlay-modals'
import { CatalogHeaderStats } from './components/catalog-header-stats'
import { EraStrip } from './components/era-strip'
import { EventBoardList } from './components/event-board-list'
import {
  CatalogToolbar,
  CatalogViewUtilities,
} from './components/catalog-toolbar'
import { useCatalogEventIndex } from './hooks/use-catalog-event-index'
import { DeletedEventsModal } from '@/widgets/event/deleted-events-modal/deleted-events-modal'
import { EventRegisterModal } from '@/widgets/event-form/ui/event-register-modal'
import { useEventRegisterModalUrl } from '@/widgets/event-form/model/use-event-register-modal-url'
import { useCatalogModals } from './hooks/use-catalog-modals'
import { useCatalogReferenceData } from './hooks/use-catalog-reference-data'
import {
  useCatalogListNavigation,
  useCatalogShortcuts,
} from './hooks/use-catalog-keyboard'
import { useCatalogUrlSync } from './hooks/use-catalog-url-sync'
import { useListScrollRestoration } from './hooks/use-list-scroll-restoration'
import {
  readCatalogQuery,
  readCollapsedBands,
  saveCatalogQuery,
  saveCollapsedBands,
} from './lib/catalog-memory'
import { useReignMarkers } from './hooks/use-reign-markers'
import {
  type ReignMarkerKind,
  reignAccessionYears,
} from '@/widgets/event-list-compact/lib/reign-markers'
import { exportEventsAsJson } from './lib/export-events'
import { parseCatalogSearchParams } from './lib/parse-catalog-search-params'
import {
  type PrunableEvent,
  pruneEventFromPages,
} from './lib/prune-deleted-event'

const LazyEventChronoGlobe = lazy(() => import('../globe/event-chrono-globe'))

/** 집중(넓게) 보기 선택 영속 키 — 세션 간 유지. 모듈 스코프(렌더마다 재생성 회피). */
/** 목록 밀도 선택 영속 키 — 세션 간 유지. */
const LIST_DENSITY_KEY = 'papyrus.events.listDensity'
const LIST_DENSITIES: ListDensity[] = ['compact', 'cozy', 'roomy']
/** 끈 열 목록 영속 키 — 밀도와 같은 '표시 선호' 계열이라 같은 이름 공간을 쓴다. */
const HIDDEN_COLUMNS_KEY = 'papyrus.events.hiddenColumns'
/** 상단 시대 분포 띠(EraStrip) 표시 여부 영속 키 */
const SHOW_ERA_STRIP_KEY = 'papyrus.events.showEraStrip'
const readShowEraStrip = (): boolean => {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(SHOW_ERA_STRIP_KEY) !== 'false'
  } catch {
    return true
  }
}
/** 끈 연표 표지 종류(군주 즉위·대통령 취임·총리 취임) — 열 표시와 같은 끄기 전용 축 */
const HIDDEN_LEADERS_KEY = 'papyrus.events.hiddenLeaders'
const LEADER_KINDS: readonly ReignMarkerKind[] = [
  'monarch',
  'headOfState',
  'headOfGovernment',
  'founding',
  'dissolution',
  'companyFounding',
]
function readHiddenLeaders(): ReignMarkerKind[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_LEADERS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((kind): kind is ReignMarkerKind =>
          LEADER_KINDS.includes(kind as ReignMarkerKind),
        )
      : []
  } catch {
    return []
  }
}

/** 저장된 열 설정 읽기 — 모르는 키는 버린다(열 이름이 바뀌어도 화면이 깨지지 않게). */
const readHiddenColumns = (): ListColumnKey[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((key): key is ListColumnKey =>
      HIDEABLE_COLUMNS.includes(key as ListColumnKey),
    )
  } catch {
    /* storage 비활성·깨진 JSON — 기본값(전부 표시)으로 */
    return []
  }
}
/**
 * (제거됨) EventsCatalogPageProps — `countryId`·`embed`.
 *
 * 두 prop이 useEvents 인자·쿼리키·헤더 분기·래퍼/FAB 분기까지 6곳에 흩어져 있었지만,
 * 이 컴포넌트를 쓰는 곳은 라우트 하나(`event-route.ts`: `Component: EventsCatalogPage`)뿐이고
 * react-router는 props를 넘기지 않는다 — 즉 **한 번도 실행된 적 없는 분기**였다(검토 CR-7).
 * 특히 embed 분기는 `PageScene`(fixed 높이) 대신 `EmbedWrapper`를 쓰는데 목록의 내부 스크롤이
 * PageScene 높이 체인에 의존하므로, 누군가 그 경로를 되살리면 곧바로 스크롤이 깨진다 —
 * 검증된 적 없는 레이아웃 계약이라 회귀를 사전에 알 수 없었다.
 *
 * ⚠️ 국가 상세는 이 페이지가 아니라 `useEvents`를 직접 호출하는 별도 위젯
 * (`widgets/country/country-detail/.../events-timeline-section.widget.tsx`)을 쓴다.
 * '사건 목록 구현이 둘'이라는 사실은 그대로이므로, 임베드가 다시 필요해지면
 * 죽은 분기를 되살리지 말고 두 구현의 통합부터 결정할 것.
 */
export const EventsCatalogPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  /**
   * ===== URL 시드 — **모든 상태의 초기값은 여기 하나에서 온다**(검토 URL-5) =====
   *
   * 예전엔 12개 파라미터 중 4개(`bookmarks`·`view`·`event`·`q`)만 initializer로 읽고
   * 나머지는 기본값으로 시작해 effect가 뒤늦게 반영했다. 그 결과 마운트 첫 커밋에서
   * 상태→URL effect가 *아직 갱신 전인* 기본값으로 URL을 다시 써 딥링크 필터 5개를
   * 지웠다가 다음 커밋에 복구했다(뒤로가기 히스토리에 그 중간 상태가 남았다).
   *
   * 파싱·검증은 `parseCatalogSearchParams` 하나에 있고, URL→state effect도 같은 함수를
   * 쓴다. 이 스냅샷은 **마운트 시점 고정**이다 — 이후 URL 변화는 effect가 담당한다.
   */
  const [initialUrlState] = useState(() =>
    parseCatalogSearchParams(searchParams),
  )

  /**
   * 설정 기억 — URL이 곧 설정이므로 바뀔 때마다 통째로 적어 둔다. 다음에 맨 `/events`로
   * 들어오면 라우트 loader가 이 값으로 되돌린다(catalog-memory 참고).
   */
  useEffect(() => {
    saveCatalogQuery(searchParams)
  }, [searchParams])

  /**
   * 기간 축 — `?period=1888_1918&periodOf=Wilhelm 재위`. 즉위·취임 말풍선의 기간을 누르면
   * 선다. 다른 필터처럼 상태를 두지 않고 **URL에서 바로 읽는다**(설정 기억·딥링크가
   * 그대로 따라온다). 부호 연도라 BC는 음수('-27_14').
   */
  const periodParam = searchParams.get('period')
  const periodOfParam = searchParams.get('periodOf')
  const period = useMemo(() => {
    const match = periodParam?.match(/^(-?\d+)_(-?\d+)$/)
    if (!match) return null
    const from = Number(match[1])
    const to = Number(match[2])
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return null
    const fmt = (year: number) => (year < 0 ? `BC ${-year}` : String(year))
    const span = from === to ? fmt(from) : `${fmt(from)}–${fmt(to)}`
    return {
      from,
      to,
      label: periodOfParam ? `${periodOfParam} (${span})` : span,
    }
  }, [periodParam, periodOfParam])
  const setPeriodParams = useCallback(
    (value: { period: string; periodOf: string | null } | null) => {
      if (!value && !periodParam && !periodOfParam) return
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) {
            next.set('period', value.period)
            if (value.periodOf) next.set('periodOf', value.periodOf)
            else next.delete('periodOf')
          } else {
            next.delete('period')
            next.delete('periodOf')
          }
          return next
        },
        { replace: true },
      )
    },
    [periodParam, periodOfParam, setSearchParams],
  )
  const clearPeriod = useCallback(() => setPeriodParams(null), [setPeriodParams])

  const seriesParam = searchParams.get('series')?.trim() || null
  const seriesOfParam = searchParams.get('seriesOf')?.trim() || null
  const setSeriesParams = useCallback(
    (value: { series: string; seriesOf?: string | null } | null) => {
      if (!value && !seriesParam && !seriesOfParam) return
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) {
            next.set('series', value.series)
            if (value.seriesOf) next.set('seriesOf', value.seriesOf)
            else next.delete('seriesOf')
          } else {
            next.delete('series')
            next.delete('seriesOf')
          }
          return next
        },
        { replace: true },
      )
    },
    [seriesParam, seriesOfParam, setSearchParams],
  )
  const clearSeries = useCallback(() => setSeriesParams(null), [setSeriesParams])

  // ===== 검색 / 페이지 상태 =====
  const [keywordInput, setKeywordInput] = useState(initialUrlState.keyword)
  const clearKeywordInput = useCallback(() => setKeywordInput(''), [])
  const [bookmarksOnly, setBookmarksOnly] = useState(
    initialUrlState.bookmarksOnly,
  )
  /**
   * '최상위(앵커) 사건만' — 자손이 있는 루트만 남긴다(모수 167 → 20).
   * 생존 루트의 88%가 자식 0인 단독 사건이라, 이 축이 없으면 앵커가 파묻힌다
   * (docs/event-root-designation-review.md).
   */
  const [anchorsOnly, setAnchorsOnly] = useState(initialUrlState.anchorsOnly)
  /**
   * 앵커 스코프 — 이 사건과 자손만 본다(`?anchor=<id>`). '한눈에 조망'의 실체.
   * 신규 지면이 아니라 **같은 카탈로그의 모수 축소**다 — 계층 지면이 이미 6개라
   * 일곱 번째를 만드는 것이 곧 근인 4의 악화이기 때문(검토 K2).
   */
  const [anchorId, setAnchorId] = useState<string | null>(
    initialUrlState.anchorId,
  )
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  // 기본 page size 100 — 타임라인 뷰가 한 번에 더 많은 사건을 보여주도록.
  // 사용자는 toolbar의 page size 컨트롤로 변경 가능.
  const [pageSize, setPageSize] = useState(initialUrlState.pageSize)

  /**
   * 즉위 표지의 군주 이름을 눌렀을 때 띄우는 인물 모달 — 사건 상세·행정부와 같은
   * 공용 `PersonInlineModal`. 페이지를 떠나지 않아 접힘·스크롤 위치가 그대로 남는다.
   */
  const [modalPersonId, setModalPersonId] = useState<string | null>(null)
  const closePersonModal = useCallback(() => setModalPersonId(null), [])

  /**
   * 건국·멸망 표지의 나라 이름을 눌렀을 때 띄우는 국가 모달 — 사건 상세 관련국과 같은
   * 공용 `CountryInlineModal`(역사 국가 조회). 모달 안의 전신·후신 칩으로 옮겨 다닐 수 있다.
   */
  const [modalCountry, setModalCountry] =
    useState<CountryInlineModalTarget | null>(null)
  const closeCountryModal = useCallback(() => setModalCountry(null), [])

  // ===== 목록 밀도 =====
  // 세로 픽셀의 소유권을 사용자에게 넘긴다. 행 높이의 60%가 데이터가 아니라 여백과
  // 아이콘인데(45px 중 28px이 액션 버튼), 사용자가 '더 많이 보기'로 쓸 수 있는 레버가
  // '넓게'(세로 79px 회수) 하나뿐이었다.
  //
  // ⚠️ 뷰포트로 **자동 추정하지 않는다**. 밀도는 과업 의존적이라
  // (찾을 땐 조밀, 읽을 땐 편안) 사용자 선택이 우선이고, 자동 추정은 "왜 어제와 다르지"를 만든다.
  const [listDensity, setListDensity] = useState<ListDensity>(() => {
    if (typeof window === 'undefined') return 'cozy'
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('density')
      if (fromUrl && LIST_DENSITIES.includes(fromUrl as ListDensity)) {
        return fromUrl as ListDensity
      }
      const saved = window.localStorage.getItem(LIST_DENSITY_KEY)
      if (saved && LIST_DENSITIES.includes(saved as ListDensity)) {
        return saved as ListDensity
      }
    } catch {
      /* storage 비활성 — 기본값으로 */
    }
    return 'cozy'
  })
  const changeListDensity = useCallback((next: ListDensity) => {
    // 밀도 변경은 전 행의 높이를 바꾸므로 보고 있던 위치가 튄다.
    // 변경 **전** 뷰포트 상단에 걸친 첫 행을 기억해 두었다가 다시 그 자리로 돌린다.
    const scroller = document.querySelector('[data-list-scroller]')
    let anchorId: string | null = null
    if (scroller) {
      const top = scroller.getBoundingClientRect().top
      const rows = Array.from(scroller.querySelectorAll('[data-event-id]'))
      const firstVisible = rows.find(
        (row) => row.getBoundingClientRect().bottom > top,
      )
      anchorId = firstVisible?.getAttribute('data-event-id') ?? null
    }
    setListDensity(next)
    try {
      window.localStorage.setItem(LIST_DENSITY_KEY, next)
    } catch {
      /* storage 비활성 — 세션 내 변경만 동작 */
    }
    if (anchorId) {
      // 레이아웃이 새 밀도로 반영된 다음 프레임에 복귀. 높이 transition은 두지 않는다
      // (전 행이 동시에 움직이면 스크롤 앵커가 다시 어긋난다).
      requestAnimationFrame(() => {
        document
          .querySelector(`[data-event-id="${anchorId}"]`)
          ?.scrollIntoView({ block: 'start', behavior: 'instant' })
      })
    }
  }, [])

  /**
   * ===== 열 표시 =====
   *
   * 밀도가 세로 픽셀의 소유권을 사용자에게 넘긴 것과 같은 이유로, 가로 픽셀도 넘긴다.
   * 이 목록은 최대 9트랙까지 벌어지는데 어떤 열이 필요한지는 과업마다 다르다 —
   * 키워드로 찾는 사람과 연표를 훑는 사람이 같은 열을 쓰지 않는다.
   *
   * ⚠️ **끄기 전용** 축이다. 켜 두어도 카드 폭이 모자라면 열 사다리(LIST_STEPS)가
   * 알아서 접는다. 없는 폭을 설정으로 만들어 낼 수는 없고, 그 사실을 메뉴가 적는다.
   */
  const [hiddenColumns, setHiddenColumns] =
    useState<ListColumnKey[]>(readHiddenColumns)
  const toggleColumn = useCallback((column: ListColumnKey) => {
    setHiddenColumns((prev) => {
      const next = prev.includes(column)
        ? prev.filter((key) => key !== column)
        : [...prev, column]
      try {
        window.localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify(next))
      } catch {
        /* storage 비활성 — 세션 내 변경만 동작 */
      }
      return next
    })
  }, [])
  /** 전부 표시로 되돌리기 — 열을 하나씩 켜지 않고 한 번에 원상복구하는 탈출로. */
  const resetColumns = useCallback(() => {
    setHiddenColumns([])
    try {
      window.localStorage.removeItem(HIDDEN_COLUMNS_KEY)
    } catch {
      /* storage 비활성 — 세션 내 변경만 동작 */
    }
  }, [])

  /**
   * 연표 표지 끄기 — 대통령·총리까지 실리며 표지가 164개가 됐다. 사건만 훑고 싶을 때
   * 종류별로 걷어낸다(끄면 그 즉위만으로 세운 연 그룹도 함께 사라진다).
   */
  const [hiddenLeaderKinds, setHiddenLeaderKinds] =
    useState<ReignMarkerKind[]>(readHiddenLeaders)
  const toggleLeaderKind = useCallback((kind: ReignMarkerKind) => {
    setHiddenLeaderKinds((prev) => {
      const next = prev.includes(kind)
        ? prev.filter((key) => key !== kind)
        : [...prev, kind]
      try {
        if (next.length) window.localStorage.setItem(HIDDEN_LEADERS_KEY, JSON.stringify(next))
        else window.localStorage.removeItem(HIDDEN_LEADERS_KEY)
      } catch {
        /* storage 비활성 — 세션 내 변경만 동작 */
      }
      return next
    })
  }, [])
  const showReignMarkers = hiddenLeaderKinds.length < LEADER_KINDS.length
  const toggleAllReignMarkers = useCallback(() => {
    setHiddenLeaderKinds((prev) => {
      const next = prev.length < LEADER_KINDS.length ? [...LEADER_KINDS] : []
      try {
        if (next.length) window.localStorage.setItem(HIDDEN_LEADERS_KEY, JSON.stringify(next))
        else window.localStorage.removeItem(HIDDEN_LEADERS_KEY)
      } catch {
        /* storage 비활성 — 세션 내 변경만 동작 */
      }
      return next
    })
  }, [])

  const [showEraStrip, setShowEraStrip] = useState<boolean>(readShowEraStrip)
  const updateShowEraStrip = useCallback((next: boolean) => {
    setShowEraStrip(next)
    try {
      if (next) window.localStorage.removeItem(SHOW_ERA_STRIP_KEY)
      else window.localStorage.setItem(SHOW_ERA_STRIP_KEY, 'false')
    } catch {
      /* storage 비활성 — 세션 내 변경만 동작 */
    }
  }, [])
  const toggleEraStrip = useCallback(() => {
    setShowEraStrip((prev) => {
      const next = !prev
      try {
        if (next) window.localStorage.removeItem(SHOW_ERA_STRIP_KEY)
        else window.localStorage.setItem(SHOW_ERA_STRIP_KEY, 'false')
      } catch {
        /* storage 비활성 */
      }
      return next
    })
  }, [])
  const handleHideEraStripFromBar = useCallback(() => {
    updateShowEraStrip(false)
    notify.action(
      '시대 분포 띠를 접었습니다 (⋯ 표시 설정에서 다시 켤 수 있습니다)',
      { label: '실행 취소', onClick: () => updateShowEraStrip(true) },
      { type: 'info' },
    )
  }, [updateShowEraStrip])

  // ===== 북마크 / 최근 본 =====
  const { bookmarks, toggleBookmark, removeBookmark } = useBookmarks()

  /**
   * 북마크 토글에 피드백 + 되돌리기를 붙인다(검토 INT-5).
   *
   * 훅은 Set 갱신과 localStorage 저장이 전부였다. 북마크는 서버에 없고 localStorage에만
   * 있어 다른 화면에 단서가 없는데, 특히 '북마크만' 모드에서는 해제 즉시 그 행이 배열에서
   * 빠져 **무엇을 지웠는지 알 방법이 없이 사라졌다**. 같은 저장소에 표준 notify가 이미 있고
   * 드로어 삭제는 확인·토스트를 모두 쓰므로 규약을 맞춘다.
   */
  const handleToggleBookmark = useCallback(
    (eventId: string) => {
      const wasBookmarked = bookmarks.has(eventId)
      toggleBookmark(eventId)
      notify.action(
        wasBookmarked ? '북마크를 해제했습니다' : '북마크에 추가했습니다',
        { label: '실행 취소', onClick: () => toggleBookmark(eventId) },
        { type: 'info' },
      )
    },
    [bookmarks, toggleBookmark],
  )
  const { recentEvents, addRecentEvent, removeRecentEvent } = useRecentEvents()

  // ===== Entity: 사건 데이터 =====
  // useEvents는 React Query 무한 스크롤로 전환됨(a1b5b6f85).
  const {
    events,
    isLoading,
    isFetchingNextPage,
    isError,
    loadMoreFailed,
    hasMore,
    fetchMoreEvents,
    refetch: refetchEvents,
  } = useEvents({
    pageSize,
    // 정렬·세기 필터·계층 평탄화가 전부 클라이언트 전역이라, 일부 페이지만 로드된 채로
    // 정렬을 바꾸면 로드된 창 안에서만 재정렬된다(안 받은 페이지의 사건은 영영 안 나옴).
    // 특히 1000년 이전 사건은 start_date NULL → 서버 정렬상 맨 뒤로 밀려 마지막 페이지에
    // 몰리므로, 전체 페이지를 자동 소진해 전역 정렬/필터가 완전한 데이터를 보게 한다.
    autoLoadAll: true,
  })

  // ===== 상세 → 뒤로가기 시 목록 스크롤 위치 복원 =====
  const scrollRestoration = useListScrollRestoration({
    rowCount: events.length,
    settled:
      isError ||
      loadMoreFailed ||
      (!isLoading && !isFetchingNextPage && !hasMore),
  })

  // ===== 권위 총개수 — 헤더 "전체 N건"이 *로드된 수*가 아닌 진짜 총량을 표시하도록 =====
  // 페이징 응답엔 total이 없어 별도 count 엔드포인트 조회(가벼운 count 쿼리). 실패 시 undefined.
  const { data: serverTotal } = useQuery({
    queryKey: eventKeys.count(),
    queryFn: () => getEventsCount(),
    staleTime: 30_000,
  })

  /**
   * ===== 참조 데이터 (카테고리·국가·대륙) =====
   *
   * 훅이 축별로 `{data, isLoading, isError, isSuccess, refetch}`를 돌려준다(검토 GAP-5).
   * 배열만 쓰던 시절엔 '잘못된 링크'·'아직 안 옴'·'영영 실패'가 화면상 완전히 같았다.
   */
  const reference = useCatalogReferenceData()
  const dbCategories = reference.categories.data
  const countries = reference.countries.data
  const historicalCountries = reference.historicalCountries.data
  const continents = reference.continents.data

  const toLoadState = (channel: {
    isLoading: boolean
    isError: boolean
  }): ReferenceLoadState =>
    channel.isLoading ? 'loading' : channel.isError ? 'error' : 'ready'

  /**
   * 축별 라벨 폴백 상태. 국가 축은 현대·역사 두 소스에서 이름을 찾으므로 둘을 합친다 —
   * 하나라도 로딩 중이면 '아직 모른다'가 정직하다.
   */
  const referenceState = useMemo<FilterReferenceState>(
    () => ({
      category: toLoadState(reference.categories),
      country: combineReferenceState(
        toLoadState(reference.countries),
        toLoadState(reference.historicalCountries),
      ),
      continent: toLoadState(reference.continents),
    }),
    // 원시 플래그만 보면 충분 — 채널 객체는 매 렌더 새로 만들어진다.
    [
      reference.categories.isLoading,
      reference.categories.isError,
      reference.countries.isLoading,
      reference.countries.isError,
      reference.historicalCountries.isLoading,
      reference.historicalCountries.isError,
      reference.continents.isLoading,
      reference.continents.isError,
    ],
  )

  const handleRetryReference = useCallback(
    (axis: keyof FilterReferenceState) => {
      if (axis === 'category') reference.categories.refetch()
      else if (axis === 'continent') reference.continents.refetch()
      else {
        // 국가 축은 두 소스를 함께 쓴다 — 실패한 쪽만 다시 부른다.
        if (reference.countries.isError) reference.countries.refetch()
        if (reference.historicalCountries.isError)
          reference.historicalCountries.refetch()
      }
    },
    [reference],
  )

  // ===== Feature: 필터 =====
  const {
    selectedCategory,
    selectedSubtype,
    sortBy,
    sortDirection,
    selectedCentury,
    selectedCenturyTo,
    selectedCountry,
    selectedContinent,
    showFlatView,
    setSelectedCategory,
    setSelectedSubtype,
    setKeyword,
    setSortBy,
    setSortDirection,
    setSelectedCentury,
    setSelectedCenturyTo,
    setSelectedCountry,
    setSelectedContinent,
    setShowFlatView,
    availableCenturies,
    optionCounts,
    sortedEvents,
    filterSummaryChips,
    hasActiveFilters,
    matchesEvent,
    hasNarrowingFilters,
    handleResetFilters,
  } = useEventFilters(
    events,
    dbCategories,
    countries,
    historicalCountries,
    continents,
    {
      // 북마크는 사후 filter가 아니라 **다른 축과 같은 술어 레인**에 있다(검토 IA-7/DATA-10).
      bookmarksOnly,
      // 앵커 축은 반대로 **루트 선별 단계 전용**이다 — 술어에 넣으면 앵커를 펼쳤을 때
      // 자손이 0인 자식 행이 전부 사라진다(useEventFilters의 anchorsOnly 주석 참고).
      anchorsOnly,
      scopeAnchorId: anchorId,
      bookmarks,
      // 필터 7축의 초기값도 URL에서 온다 — 첫 커밋부터 state === URL(검토 URL-5).
      initial: {
        selectedCategory: initialUrlState.selectedCategory,
        selectedSubtype: initialUrlState.selectedSubtype,
        selectedCountry: initialUrlState.selectedCountry,
        selectedContinent: initialUrlState.selectedContinent,
        selectedCentury: initialUrlState.selectedCentury,
        selectedCenturyTo: initialUrlState.selectedCenturyTo,
        keyword: initialUrlState.keyword,
        sortBy: initialUrlState.sortBy,
        sortDirection: initialUrlState.sortDirection,
        showFlatView: initialUrlState.showFlatView,
      },
      // 칩 라벨의 폴백 문구를 원인별로 가른다(검토 GAP-5).
      referenceState,
      period,
      onClearPeriod: clearPeriod,
      series: seriesParam
        ? {
            id: seriesParam,
            label:
              seriesOfParam ||
              events.find((e) => e.seriesId === seriesParam)?.seriesTitle ||
              '선택 시리즈',
          }
        : null,
      onClearSeries: clearSeries,
      onClearKeyword: clearKeywordInput,
    },
  )

  const [viewMode, setViewMode] = useState<CatalogViewMode>(
    initialUrlState.viewMode,
  )

  // ===== Feature: 계층 / 직책 =====
  const {
    expandedEventIds,
    setExpandedEventIds,
    toggleEventExpansion,
    collapseAllChildren,
    expandAllChildren,
    flattenedHierarchy,
    // 훅의 matchedCount는 쓰지 않는다 — 아래에서 `matchedOnlyHierarchy.length`로
    // 같은 값을 얻고, 그 배열을 뷰·내보내기가 그대로 공유한다(모수 규약 ① 단일 출처).
  } = useEventHierarchy(
    sortedEvents,
    events,
    showFlatView,
    sortBy,
    sortDirection,
    // 자식에도 같은 필터를 적용 — 매칭된 부모 밑에 조건 밖 자식이 섞이던 문제 수정
    // 게시판·연대표 모두 거시적 스캔 밀도를 위해 기본은 최상위 사건 중심으로 접어 시작한다(필터 매칭 자식은 자동 노출).
    {
      matchesEvent,
      hasNarrowingFilters,
      defaultCollapsed: true,
    },
  )

  const handleChangeViewMode = useCallback(
    (nextMode: CatalogViewMode) => {
      if (nextMode === viewMode) return
      setViewMode(nextMode)
    },
    [viewMode],
  )

  // ===== UI 상태 =====
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    initialUrlState.selectedEventId,
  )
  /**
   * 직전 선택 id — 상세를 닫을 때 그 행으로 포커스를 되돌리기 위한 참조.
   * clearSelectedEvent를 안정 참조(deps 없음)로 유지하려고 ref를 쓴다.
   */
  const selectedEventIdRef = useRef<string | null>(selectedEventId)
  useEffect(() => {
    selectedEventIdRef.current = selectedEventId
  }, [selectedEventId])

  /** 키워드 디바운스 — 입력 자체는 즉시 반영(체감)하되 useEventFilters에 흘려보내는 값만 250ms로 묶음.
   * 단, 검색어를 비울 때(✕ 버튼·백스페이스 전체 삭제·초기화)는 디바운스 대기 없이 즉시 비워
   * URL(`q`)과 필터 상태가 어긋나지 않게 한다.
   * `isSearchPending`은 디바운스 idle 구간을 toolbar의 spinner로 노출 (UX: 적용됐는지 인지) */
  const debouncedKeyword = useDebouncedValue(
    keywordInput,
    250,
    keywordInput.trim() === '',
  )
  /*
   * 검색 결과를 그리는 일은 **저우선**으로 — 거르기 자체는 2ms인데 결과 행을 새로 그리는 데
   * 수백 ms가 들어, 디바운스가 끝난 순간 그 렌더가 이어지는 키 입력을 막았다. transition은
   * 도중에 입력이 오면 양보하고, 강조(searchQuery)와 거르기가 한 번의 렌더로 합쳐진다.
   */
  const [isFilterTransitionPending, startFilterTransition] = useTransition()
  const deferredSearchQuery = useDeferredValue(debouncedKeyword)
  const isSearchPending =
    debouncedKeyword !== keywordInput ||
    isFilterTransitionPending ||
    deferredSearchQuery !== debouncedKeyword
  useEffect(() => {
    startFilterTransition(() => setKeyword(debouncedKeyword))
  }, [debouncedKeyword, setKeyword])

  /**
   * 사건 등록 모달 — 이 페이지가 소유한다(useCatalogModals는 anyOverlayOpen에만 반영).
   * 열림은 `?eventForm=new`로 URL에 동기화 → 뒤로가기로 닫히고 새로고침에도 복원된다.
   */
  const {
    isOpen: createModalOpen,
    open: openCreateModal,
    close: closeCreateModal,
    onDirtyChange: onCreateFormDirtyChange,
  } = useEventRegisterModalUrl()

  /** 삭제한 사건(휴지통) — ⋯ 메뉴에서 연다 */
  const [deletedEventsOpen, setDeletedEventsOpen] = useState(false)

  /** 드로어·조망 배너의 '+ 하위 사건 추가' 진입 시 등록 모달에 주입할 상위 사건 프리셋 */
  const [createParentPreset, setCreateParentPreset] = useState<{
    id: string
    title: string
    domain?: HistoricalEvent['domain']
  } | null>(null)

  useEffect(() => {
    if (!createModalOpen) {
      setCreateParentPreset(null)
    }
  }, [createModalOpen])

  // ===== 모달 상태 묶음 (스크롤 잠금 effect 포함) =====
  const {
    shortcutHelpOpen,
    setShortcutHelpOpen,
    closeShortcutHelp,
    openShortcutHelp,
    showCategoryModal,
    setShowCategoryModal,
    showCountryModal,
    setShowCountryModal,
    showSummaryModal,
    setShowSummaryModal,
    summaryEventId,
    openSummary,
    anyOverlayOpen,
    closeTopOverlay,
  } = useCatalogModals(
    createModalOpen ||
      deletedEventsOpen ||
      modalPersonId !== null ||
      modalCountry !== null,
  )

  // ===== 사건 선택 시 최근 본 목록에 추가 =====
  useEffect(() => {
    if (selectedEventId) {
      addRecentEvent(selectedEventId)
    }
  }, [selectedEventId, addRecentEvent])

  // ===== id 기반 lookup map =====
  const { eventByIdMap, nodeIndexMap } = useCatalogEventIndex(events)

  /**
   * ===== lazy 사건 레지스트리 =====
   *
   * 목록 API는 루트만 페이징하므로 TREE 뷰 LazyBranch(GET /events/parent/:id)로
   * 불러온 손자 이하 사건은 eventByIdMap·nodeIndexMap에 없다. 레지스트리가 없으면
   * 그 행 클릭이 미발견 판정('사건을 찾을 수 없습니다')으로 오발동하고 선택까지
   * 해제된다. 트리 위젯이 byParent 응답을 올려보내면 **기존 목록과 같은 어댑터**
   * (transformEventsFromApi)로 변환해 id 기준 dedupe 병합한다 — 같은 데이터로
   * 다시 불려도 같은 키를 덮어쓸 뿐이라 무해하다.
   */
  const [lazyEventById, setLazyEventById] = useState<
    ReadonlyMap<string, HistoricalEvent>
  >(new Map())
  const handleLazyEventsLoaded = useCallback(
    (loadedEvents: EventResponseDto[]) => {
      if (loadedEvents.length === 0) return
      const transformed = transformEventsFromApi(
        loadedEvents as Parameters<typeof transformEventsFromApi>[0],
      )
      setLazyEventById((prev) => {
        const next = new Map(prev)
        for (const event of transformed) next.set(event.id, event)
        return next
      })
    },
    [],
  )

  // ===== URL ↔ 상태 동기화 =====
  useCatalogUrlSync({
    searchParams,
    setSearchParams,
    keywordInput,
    // URL에 실리는 검색어는 **디바운스를 통과한 값**이다(검토 PERF-11) — 키 입력마다
    // setSearchParams가 도는 것을 막고, `q`가 실제 적용된 검색어와 어긋나지 않게 한다.
    debouncedKeyword,
    selectedEventId,
    bookmarksOnly,
    anchorsOnly,
    anchorId,
    selectedCategory,
    selectedSubtype,
    selectedCountry,
    selectedContinent,
    selectedCentury,
    selectedCenturyTo,
    sortBy,
    sortDirection,
    showFlatView,
    viewMode,
    pageSize,
    setKeywordInput,
    setSelectedEventId,
    setBookmarksOnly,
    setAnchorsOnly,
    setAnchorId,
    setSelectedCategory,
    setSelectedSubtype,
    setSelectedCountry,
    setSelectedContinent,
    setSelectedCentury,
    setSelectedCenturyTo,
    setSortBy,
    setSortDirection,
    setShowFlatView,
    setViewMode,
    setPageSize,
  })

  /**
   * ===== 미해결 참조 id 낙하 (검토 URL-1/IA-16/DATA-17) =====
   *
   * `?country=<삭제된 id>`는 지금까지 그대로 상태가 됐다. 트리거 라벨은 '국가'(= 필터
   * 없음과 같은 문자열)로 되돌아가고 결과는 0건이라, 사용자에게는 "필터를 안 걸었는데
   * 아무 것도 없는 화면"이었다. 이제 폴백 문구가 원인을 밝히고(위 referenceState),
   * 참조 로드가 **성공으로 끝난 뒤에도** 못 찾은 id는 조용히 남기지 않고 해제한다.
   *
   * ⚠️ 게이트는 반드시 `isSuccess`다. 로딩 중(빈 배열)에 돌면 정상 필터를 지운다.
   * 실패(`isError`)일 때도 지우지 않는다 — 그건 '없는 id'가 아니라 '모르는 상태'다.
   */
  useEffect(() => {
    if (
      reference.categories.isSuccess &&
      selectedCategory !== FILTER_ALL &&
      !dbCategories.some((category) => category.id === selectedCategory)
    ) {
      setSelectedCategory(FILTER_ALL)
      notify.warning('링크의 분야 필터를 찾을 수 없어 해제했습니다')
    }
  }, [
    reference.categories.isSuccess,
    dbCategories,
    selectedCategory,
    setSelectedCategory,
  ])

  useEffect(() => {
    // 국가는 현대·역사 두 목록 **모두** 도착한 뒤에 판정해야 한다(한쪽만 보고 지우면 오판).
    if (
      reference.countries.isSuccess &&
      reference.historicalCountries.isSuccess &&
      selectedCountry !== FILTER_ALL &&
      !countries.some((country) => country.id === selectedCountry) &&
      !historicalCountries.some((country) => country.id === selectedCountry)
    ) {
      setSelectedCountry(FILTER_ALL)
      notify.warning('링크의 국가 필터를 찾을 수 없어 해제했습니다')
    }
  }, [
    reference.countries.isSuccess,
    reference.historicalCountries.isSuccess,
    countries,
    historicalCountries,
    selectedCountry,
    setSelectedCountry,
  ])

  useEffect(() => {
    if (
      reference.continents.isSuccess &&
      selectedContinent !== FILTER_ALL &&
      !continents.some((continent) => continent.id === selectedContinent)
    ) {
      setSelectedContinent(FILTER_ALL)
      notify.warning('링크의 대륙 필터를 찾을 수 없어 해제했습니다')
    }
  }, [
    reference.continents.isSuccess,
    continents,
    selectedContinent,
    setSelectedContinent,
  ])

  /**
   * ===== `?event=<삭제된 id>` — 미발견 상태 (검토 URL-4) =====
   *
   * 예전엔 이 링크가 '사건 상세' 랜드마크를 점유한 채 '사건을 선택해주세요'를 띄웠고,
   * 그 분기에는 **닫기 어포던스가 하나도 없었다** — 데스크톱(≥1200px)은 백드롭도 없어
   * Esc 말고는 탈출로가 없다. 게다가 새로고침하면 같은 상태가 그대로 돌아왔다.
   *
   * 판정은 **자동 로드가 소진된 뒤에만** 한다(`autoLoadAll`이 페이지를 순차 소진하는
   * 동안에는 아직 안 온 것뿐일 수 있다). 확정되면 선택 state를 비워 URL `event` 키를
   * 떨어뜨리고, 패널은 `missingEventId`로 전용 상태를 렌더한다.
   */
  const [missingEventId, setMissingEventId] = useState<string | null>(null)
  /**
   * 사건 로드가 **정상적으로 끝났는가**. 실패(`isError`·`loadMoreFailed`)는 '없다'가
   * 아니라 '모른다'이므로 미발견으로 단정하지 않는다 — 재시도로 나타날 수 있다.
   */
  const eventsSettled =
    !isLoading &&
    !isFetchingNextPage &&
    !hasMore &&
    !isError &&
    !loadMoreFailed

  useEffect(() => {
    if (
      eventsSettled &&
      anchorId !== null &&
      !eventByIdMap.has(anchorId) &&
      !nodeIndexMap.has(anchorId)
    ) {
      setAnchorId(null)
      notify.warning('링크의 상위 사건 조망 대상을 찾을 수 없어 해제했습니다')
    }
  }, [eventsSettled, anchorId, eventByIdMap, nodeIndexMap, setAnchorId])
  /**
   * 딥링크/새로고침 복원 — lazy 레지스트리는 세션 state라 리로드 후 비어 있다.
   * TREE에서 lazy 사건을 선택한 URL(?event=)을 새로고침·공유하면 목록 인덱스
   * 어디에도 없는 id가 들어오는데, 이를 곧장 미발견으로 확정하면 실재하는 사건이
   * '찾을 수 없습니다'로 둔갑하고 URL 키까지 떨어진다. 확정 전에 단건 조회로
   * 1회 확인하고, 성공하면 레지스트리에 등록해 기존 폴백 경로로 살린다.
   * 404만 '없음'으로 확정 — 그 외 실패는 '모른다'이므로 단정하지 않는다
   * (eventsSettled가 로드 실패를 미발견으로 안 치는 것과 같은 규약).
   */
  const lazyResolveTriedRef = useRef<Set<string>>(new Set())
  const lazyResolvePendingRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!selectedEventId) return
    // 새 선택이 들어오면 직전 미발견 상태는 즉시 걷는다 — 안 그러면 멀쩡한 사건을
    // 골랐는데 '찾을 수 없습니다'가 계속 덮고 있게 된다.
    if (missingEventId) setMissingEventId(null)
    if (!eventsSettled) return
    // lazy 레지스트리도 존재 근거다 — 트리에서 서버로 불러온 손자 이하는
    // 목록 인덱스에 없어도 실재하는 사건이다(미발견 오발동 방지).
    if (
      eventByIdMap.has(selectedEventId) ||
      nodeIndexMap.has(selectedEventId) ||
      lazyEventById.has(selectedEventId)
    ) {
      return
    }
    // 단건 확인이 진행 중이면 판정을 미룬다 — 여기서 확정하면 확인이 무의미해진다.
    if (lazyResolvePendingRef.current.has(selectedEventId)) return
    if (!lazyResolveTriedRef.current.has(selectedEventId)) {
      lazyResolveTriedRef.current.add(selectedEventId)
      lazyResolvePendingRef.current.add(selectedEventId)
      const requestedId = selectedEventId
      getEventById(requestedId)
        .then((dto) => {
          handleLazyEventsLoaded([dto])
        })
        .catch((error: EventFetchError) => {
          if (error.status !== 404) {
            // 일시 실패는 '없음'이 아니다 — 다음 판정 기회에 다시 확인한다.
            lazyResolveTriedRef.current.delete(requestedId)
            return
          }
          // 확인 중 선택이 바뀌었으면 낡은 결과로 현재 선택을 지우지 않는다.
          if (selectedEventIdRef.current !== requestedId) return
          setMissingEventId(requestedId)
          setSelectedEventId(null)
        })
        .finally(() => {
          lazyResolvePendingRef.current.delete(requestedId)
        })
      return
    }
    setMissingEventId(selectedEventId)
    setSelectedEventId(null)
  }, [
    selectedEventId,
    missingEventId,
    eventsSettled,
    eventByIdMap,
    nodeIndexMap,
    lazyEventById,
    handleLazyEventsLoaded,
  ])
  /** 미발견 전용 상태를 실제로 보여줄 것인가 — 선택이 다시 생겼으면 아니다 */
  const showMissingEvent = Boolean(missingEventId) && !selectedEventId

  /**
   * 상세 패널 마운트 수명 — 닫힘 전환(0.24s)을 재생하도록 **닫힌 뒤 잠깐 더** 마운트한다.
   * 그동안 CatalogSplit도 두 열을 유지해야 패널이 목록 아래 줄로 떨어지지 않는다.
   */
  const drawerOpen = Boolean(selectedEventId || showMissingEvent)
  const [drawerMounted, setDrawerMounted] = useState(drawerOpen)
  useEffect(() => {
    if (drawerOpen) {
      setDrawerMounted(true)
      return
    }
    const timer = window.setTimeout(() => setDrawerMounted(false), 240)
    return () => window.clearTimeout(timer)
  }, [drawerOpen])

  // ===== 페이지네이션 핸들러 =====
  // pageSize state 변경만으로 react-query queryKey가 바뀌어 새 페이지로 자동 fetch됨
  const handlePageSizeChange = useCallback((newSize: number) => {
    setPageSize(newSize)
  }, [])

  /**
   * ════════ 모수 규약 (검토 배치 3) ════════
   *
   * 파이프라인은 네 단계다.
   *   ① 5축 술어(matchesEvent) → 평탄화가 계보 인지로 적용
   *   ② (없음 — 북마크는 ①에 합류했다)
   *   ③ 계층 접힘(isCollapsedAway)
   *   ④ 연·세기 밴드 접힘(selectVisibleRows)
   *
   * > `matchedCount`는 **①술어 직후**를 센다. `displayedCount`는 **④밴드 접힘 이후**를
   * > 센다. 그 사이 단계(②·③)는 **어느 카운트에도 영향을 주지 않는다.**
   * > 내보내기·6개 뷰는 ①의 `isMatch`를 존중한다.
   *
   * 두 숫자는 서로 다른 질문에 답한다 — 전자는 "조건에 맞는 사건이 몇 건인가",
   * 후자는 "지금 화면에 몇 행이 있는가". 예전엔 전자가 ③ 이후를 세어
   * 데이터도 조건도 그대로인데 '하위 접기'만으로 233 → 146으로 떨어졌다(검토 DATA-6).
   * ════════════════════════════════════════
   */

  /**
   * 필터를 통과한 **완전한 모집단**(접힘 무관) = 단계 ① 직후.
   *
   * 예전엔 여기서 북마크를 행 단위로 한 번 더 걸렀다. 그 사후 filter가
   * ⑴ 접기와 곱해져 '북마크한 자식은 접혀 있는데 펼칠 부모 행이 없는' 복구 불가 상태와
   * ⑵ 부모 없이 depth만 남은 고아 행을 만들었다(검토 IA-7/DATA-10).
   * 이제 북마크는 `matchesEvent`가 다른 축과 함께 판정하므로 이 지점에 단계가 없다.
   *
   * 이 배열은 목록·트리·JSON 내보내기가 공유한다 — 목록의 접기 조작이 다른 화면의
   * 데이터를 지우지 않으려면 모집단은 완전해야 한다(검토 CR-1).
   */
  const visibleFlattenedHierarchy = flattenedHierarchy

  /**
   * **①의 `isMatch`만 남긴 배열** — 집계·시각화 뷰가 받는 모집단(검토 GAP-1).
   *
   * 평탄화는 '매칭된 자손을 가진 부모'를 문맥 행으로 남긴다. 목록은 그 행을 흐리게
   * 강등해 구분하지만, 타임라인·지도·격자·통계·갤러리는 `isMatch`를 아예 읽지 않고
   * 데이터로 집계했다 — '전쟁'으로 좁힌 통계 뷰에 정치 막대가 그려졌다.
   *
   * ⚠️ 접힘으로 빼는 것과 **필터 불일치로 빼는 것은 다른 축**이다. CR-1이 지키려던
   * 계약(접기가 다른 화면의 데이터를 지우면 안 된다)은 그대로다 — 여기서 빠지는 것은
   * 접힌 행이 아니라 '조건을 만족하지 않는 행'이고, 필터를 풀면 즉시 돌아온다.
   * 트리 뷰만 예외로 완전한 배열을 받는다(구조 뷰라 문맥 부모를 빼면 매칭된 자식이
   * 통째로 사라진다 — 그 위젯이 자체적으로 강등·가지치기를 한다).
   *
   * ⚠️ 단순 `filter(isMatch)`가 아니라 `selectMatchedRows`를 쓴다 — 문맥 부모를 걷어내면
   * 남은 자식의 `depth`가 거짓이 되고, 이 뷰들은 전부 `depth !== 0`이면 건너뛰므로
   * '자식만 매칭'인 검색에서 화면이 통째로 비었다(그 함수 주석 참고).
   */
  const matchedOnlyHierarchy = useMemo(
    () =>
      hasNarrowingFilters
        ? selectMatchedRows(visibleFlattenedHierarchy, {
            flatView: showFlatView,
          })
        : visibleFlattenedHierarchy,
    [visibleFlattenedHierarchy, hasNarrowingFilters, showFlatView],
  )

  /**
   * **목록이 실제로 그리는 행**만 남긴 배열 — 접힌 조상 아래 행을 뺀다.
   * 목록 렌더·표시 카운트·드로어 이전/다음은 이 걸러진 배열을 쓴다.
   */
  const listRenderedHierarchy = useMemo(
    () => visibleFlattenedHierarchy.filter((item) => !item.isCollapsedAway),
    [visibleFlattenedHierarchy],
  )

  /** 군주 즉위 구분선 — 목록에 나온 사건들의 관련국 군주만(국가 필터가 있으면 그 나라만) */
  const hasScopeNarrowing =
    selectedCategory !== FILTER_ALL ||
    selectedSubtype !== FILTER_ALL ||
    selectedContinent !== FILTER_ALL ||
    bookmarksOnly ||
    anchorsOnly ||
    Boolean(anchorId) ||
    Boolean(seriesParam)
  const allReignMarkers = useReignMarkers(
    viewMode === CATALOG_VIEW_MODES.TIMELINE ? listRenderedHierarchy : [],
    eventByIdMap,
    selectedCountry,
    historicalCountries,
    hasScopeNarrowing,
  )
  /**
   * 검색 중에는 연표 표지를 싣지 않는다(2026-10-15). 표지는 연대 흐름의 **맥락**인데, 검색은
   * '찾은 것만 보기'라 맥락이 결과를 묽힌다 — '전쟁' 135건 사이에 '트럼프 취임'·'2002~2006
   * 건국 3 · 멸망 2 · 기업 설립 1' 줄이 끼어 결과 행과 같은 무게로 읽혔다.
   * 국가·세기·카테고리 필터는 여전히 표지를 싣는다(국가 필터는 표지 범위 자체를 좁힌다).
   */
  const searching = debouncedKeyword.trim().length > 0
  const reignMarkers = useMemo(
    () =>
      searching
        ? []
        : hiddenLeaderKinds.length === 0
          ? allReignMarkers
          : allReignMarkers.filter(
              (marker) => !hiddenLeaderKinds.includes(marker.kind),
            ),
    [allReignMarkers, hiddenLeaderKinds, searching],
  )

  /**
   * 하위 사건이 지금 접혀 있는가 — **파생 추론이 아니라 실측**이다(검토 CTRL-8).
   *
   * 예전엔 툴바가 `expandedEventIds.size === 0`으로 판정했다. 그 집합은
   * ⑴ 첫 페이지가 도착하기 전에도 ⑵ 자식 보유 사건이 0건인 결과에서도 비어 있어,
   * 접을 것이 없는데도 버튼이 '하위 펼치기 · 눌림'으로 그려졌다가 목록이 채워지면
   * 뒤집혔다. 두 배열의 길이 차이는 '접혀서 화면에서 빠진 행이 실제로 있다'는
   * 관측값이고, 같은 식을 '전체 초기화'의 토스트 판정(:1254-1256)이 이미 쓰고 있다.
   */
  const childrenCollapsed =
    visibleFlattenedHierarchy.length !== listRenderedHierarchy.length
  const hasCollapsibleChildren = useMemo(
    () => visibleFlattenedHierarchy.some((item) => item.canExpand),
    [visibleFlattenedHierarchy],
  )

  /**
   * 헤더 '조건 일치 N건'의 모수 — **단계 ①(술어) 직후**(검토 DATA-6).
   *
   * `matchedOnlyHierarchy`는 필터가 없으면 원본과 같은 배열이므로 이 값은
   * "조건을 만족한 사건 수"를 정확히 말한다. 접기(③·④)는 이 숫자를 건드리지 않는다 —
   * 화면 행 수는 `displayedCount`(navigableItems.length)가 따로 말한다.
   */
  const matchedCount = matchedOnlyHierarchy.length

  /**
   * 세기·연도 밴드 접힘 — **페이지가 소유한다**.
   *
   * 예전엔 EventCompactList의 로컬 state였다. 그래서 ⑴ 뷰를 잠깐 바꿨다 돌아오면 위젯이
   * 언마운트돼 접기 작업이 통째로 사라졌고(이 페이지의 다른 상태는 URL·localStorage·
   * 페이지 훅에 전부 보존되는데 접힘만 예외였다), ⑵ 드로어의 이전/다음은 접힘을 몰라
   * 화면에 없는 사건으로 이동했다(검토 INT-4/INT-6).
   */
  /* 접힘도 기억한다 — 페이지를 떠나면 언마운트돼 매번 전부 펼쳐졌다(catalog-memory). */
  const [collapsedYears, setCollapsedYears] = useState<Set<number>>(
    () => new Set(readCollapsedBands().years),
  )
  const [collapsedCenturies, setCollapsedCenturies] = useState<Set<number>>(
    () => new Set(readCollapsedBands().centuries),
  )
  useEffect(() => {
    saveCollapsedBands({ years: collapsedYears, centuries: collapsedCenturies })
  }, [collapsedYears, collapsedCenturies])
  const toggleYearCollapse = useCallback((year: number) => {
    setCollapsedYears((prev) => {
      const next = new Set(prev)
      if (next.has(year)) next.delete(year)
      else next.add(year)
      return next
    })
  }, [])
  const toggleCenturyCollapse = useCallback((century: number) => {
    setCollapsedCenturies((prev) => {
      const next = new Set(prev)
      if (next.has(century)) next.delete(century)
      else next.add(century)
      return next
    })
  }, [])

  /**
   * 목록이 세기›연도 그룹으로 묶이는가 — **페이지의 단일 변수**(검토 GAP-2).
   *
   * 이 값은 두 곳이 읽는다. ⑴ `EventCompactList`의 `grouped` prop(렌더)과
   * ⑵ 아래 `navigableItems`의 밴드 접힘 적용 여부(내비 모수)다. 예전엔 둘이 서로
   * 다른 판정을 해서, '등록순' 정렬로 그룹이 꺼지면 위젯은 접힘을 무시하고 전량
   * 렌더하는데 페이지는 접힘을 계속 적용했다 — 화면에 보이는 행을
   * ↓키·드로어 '다음'이 건너뛰고, 그 행을 클릭하면 '조건 밖' 배너가 떴다.
   * (연/세기를 접어 둔 상태에서만 발현한다 — 접힘 집합이 비면 selectVisibleRows가
   *  원본을 그대로 돌려주기 때문이다.)
   *
   * ⚠️ 새 분기를 추가할 땐 반드시 이 변수를 읽을 것. 두 곳이 각자 판정하는 순간
   * 같은 회귀가 재발한다.
   */
  const listGrouped =
    viewMode === CATALOG_VIEW_MODES.TIMELINE &&
    // '등록순'은 전역 순서 자체가 목적이라 연도 그룹이 켜져 있으면 화면이 전혀 안 바뀐다.
    sortBy !== 'created' &&
    // '하위 많은 순'도 마찬가지다 — 연도 그룹이 켜지면 정렬이 그룹 **내부**로 갇혀,
    // 자손 18건짜리 앵커가 1914년 밴드 안에서만 위로 가고 목록 전체에서는 그대로
    // 파묻힌다. 이 축의 목적 자체가 전역 순서이므로 그룹을 끈다.
    sortBy !== 'descendants'

  /**
   * 목록 그룹핑 — **이 페이지가 유일한 계산 지점**이다(검토 PERF-4).
   *
   * 결과는 `EventCompactList`에 `yearBuckets` prop으로 그대로 내려간다. 예전엔 위젯도
   * 같은 함수를 자기 입력으로 한 번 더 불렀고, 세 인자(행 배열·정렬 방향·`filteringActive`)를
   * 손으로 맞춰야 두 판정이 일치하는 구조였다 — 하나만 어긋나도 페이지의 navigableItems와
   * DOM 행이 다른 집합이 된다(검토 DATA-9). 이제 같은 객체를 공유하므로 어긋날 수 없다.
   */
  const yearBuckets = useMemo(
    () =>
      buildYearBuckets(listRenderedHierarchy, sortDirection, hasNarrowingFilters, {
        // 평면 보기에는 계층이 없다 — 부모 귀속을 끄지 않으면 정렬 방향 토글 한 번에
        // 67행이 다른 밴드로 옮겨 간다(검토 IDX-8).
        hierarchy: !showFlatView,
        // 군주 즉위 연도는 사건이 없어도 연 그룹을 세운다 — 표지가 그 해 머리글 아래에 선다.
        // 연 그룹이 꺼지는 비그룹 정렬('등록순'·'하위 많은 순')에서는 싣지 않는다.
        extraYears: listGrouped
          ? (range) => reignAccessionYears(reignMarkers, range)
          : undefined,
      }),
    [
      listRenderedHierarchy,
      sortDirection,
      hasNarrowingFilters,
      showFlatView,
      listGrouped,
      reignMarkers,
    ],
  )

  /**
   * 세기만 보기 — 지금 목록에 있는 세기(위젯이 세우는 세기 밴드와 **같은 계산**)를 전부 접었나.
   * 연 그룹 목록(allYears)에는 즉위 표지만 있는 해도 들어 있어 centuryCount보다 이쪽이 정확하다.
   */
  const presentCenturies = useMemo(
    () => groupYearsByCentury(yearBuckets.allYears).map((group) => group.century),
    [yearBuckets.allYears],
  )

  /** 시대 분포 띠 입력 — 필터·검색이 걸려 있으면 매칭된 사건만 분포에 반영해 목록과 일치시킨다 */
  const eraStripEvents = useMemo(() => {
    if (!hasNarrowingFilters) return events
    const matched: HistoricalEvent[] = []
    const seen = new Set<string>()
    for (const item of matchedOnlyHierarchy) {
      if (seen.has(item.node.id)) continue
      const resolved = eventByIdMap.get(item.node.id)
      if (resolved) {
        seen.add(resolved.id)
        matched.push(resolved)
      }
    }
    return matched
  }, [hasNarrowingFilters, events, matchedOnlyHierarchy, eventByIdMap])

  const handleEraJumpToCentury = useCallback((century: number) => {
    setCollapsedCenturies((prev) => {
      if (!prev.has(century)) return prev
      const next = new Set(prev)
      next.delete(century)
      return next
    })
    window.requestAnimationFrame(() => {
      const heading = document.getElementById(`events-century-${century}`)
      const target = heading?.parentElement ?? heading
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }, [])

  const handleEraJumpToYear = useCallback(
    (targetYear: number, century: number) => {
      let nearestYear: number | null = null
      let bestDistance = Number.POSITIVE_INFINITY
      for (const candidateYear of yearBuckets.allYears) {
        const distance = Math.abs(candidateYear - targetYear)
        if (distance < bestDistance) {
          bestDistance = distance
          nearestYear = candidateYear
        }
      }
      setCollapsedCenturies((prev) => {
        if (!prev.has(century)) return prev
        const next = new Set(prev)
        next.delete(century)
        return next
      })
      if (nearestYear !== null) {
        const yearToReveal = nearestYear
        setCollapsedYears((prev) => {
          if (!prev.has(yearToReveal)) return prev
          const next = new Set(prev)
          next.delete(yearToReveal)
          return next
        })
      }
      window.requestAnimationFrame(() => {
        const yearEl =
          nearestYear !== null
            ? document.getElementById(`events-year-${nearestYear}`)
            : null
        const fallbackEl = document.getElementById(`events-century-${century}`)
        const target = yearEl ?? fallbackEl?.parentElement ?? fallbackEl
        target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      })
    },
    [yearBuckets.allYears],
  )
  const centuriesOnly =
    listGrouped &&
    !showFlatView &&
    presentCenturies.length > 0 &&
    presentCenturies.every((century) => collapsedCenturies.has(century))
  const toggleCenturiesOnly = useCallback(() => {
    setCollapsedCenturies((previous) => {
      const allCollapsed =
        presentCenturies.length > 0 &&
        presentCenturies.every((century) => previous.has(century))
      if (allCollapsed) return new Set()
      return new Set([...previous, ...presentCenturies])
    })
  }, [presentCenturies])

  /**
   * 화면에 실제로 렌더되는 행 — 계층 접힘 + 세기/연도 밴드 접힘을 모두 반영(단계 ④).
   * ↑↓ 키(DOM 렌더 행 기준)와 드로어 이전/다음, '조건 밖' 배너가 이 하나의 집합을 공유한다.
   */
  const navigableItems = useMemo(
    () => {
      return listGrouped
        ? selectVisibleRows(
            /**
             * ⚠️ 그룹 목록의 DOM 순서는 배열 순서가 아니라 **연도 버킷 순서**다.
             * 드로어 '이전/다음'은 이 배열의 인덱스로 움직이므로, 재배열하지 않으면
             * ↑↓(DOM 순서)와 서로 다른 방향으로 이동한다. 필터 중 매칭 행이 자기 연도로
             * 옮겨 가면서(DATA-9) 두 순서가 실제로 갈리기 시작했다.
             */
            orderRowsForRender(listRenderedHierarchy, yearBuckets),
            yearBuckets,
            collapsedYears,
            collapsedCenturies,
          )
        : listRenderedHierarchy
    },
    [
      listGrouped,
      listRenderedHierarchy,
      yearBuckets,
      collapsedYears,
      collapsedCenturies,
    ],
  )

  /**
   * 목록의 **유일한 탭 정지점** — 위젯이 아니라 여기서 판정한다(검토 A11Y-1·A11Y-6).
   *
   * 후보 집합은 `navigableItems`, 즉 ↑↓·드로어 이전/다음과 **완전히 같은 집합**이다.
   * 위젯이 자체 판정하던 시절엔 그쪽이 계층 접힘만 아는 배열을 봐서, 행을 고른 뒤 그
   * 행이 든 밴드를 접으면 정지점이 0개가 됐다(Tab으로 목록 진입 자체가 불가).
   *
   * 선택 행이 접힘으로 사라졌을 때 **첫 행으로 되돌리지 않고 가장 가까운 조상**으로
   * 물러난다 — 1914년 자식 행을 보다 '하위 접기'를 누르면 진입점이 목록 맨 위로
   * 순간이동해, 보던 자리로 돌아가는 데 ↓를 70번 눌러야 했다(그때마다 드로어가 바뀐다).
   */
  const rovingTargetId = useMemo(() => {
    if (navigableItems.length === 0) return null
    const navigable = new Set(navigableItems.map((item) => item.node.id))
    if (selectedEventId && navigable.has(selectedEventId)) return selectedEventId
    if (selectedEventId) {
      const parentById = new Map(
        visibleFlattenedHierarchy.map((item) => [
          item.node.id,
          item.parentNodeId,
        ]),
      )
      let cursor = parentById.get(selectedEventId) ?? null
      // 계보는 유한하지만, 데이터가 순환이면 무한 루프가 되므로 방문 집합으로 막는다.
      const seen = new Set<string>()
      while (cursor && !seen.has(cursor)) {
        if (navigable.has(cursor)) return cursor
        seen.add(cursor)
        cursor = parentById.get(cursor) ?? null
      }
    }
    return navigableItems[0].node.id
  }, [navigableItems, selectedEventId, visibleFlattenedHierarchy])

  // ===== 키보드 단축키 + 리스트 네비게이션 =====
  /**
   * 상세 닫기 — **직전에 보던 행으로 포커스를 되돌린다**.
   *
   * 포커스 트랩·복귀는 모바일 drawer에서만 활성이라, 데스크톱에서 닫기를 누르면 드로어가
   * 언마운트되며 포커스가 document 최상단으로 떨어졌다. 그 상태에서 방금 보던 행으로
   * 돌아가려면 툴바·필터·정렬을 전부 Tab으로 통과해야 했다(검토 INT-8).
   * 행이 이미 사라졌으면(필터·삭제) 목록 컨테이너로 폴백한다.
   */
  const clearSelectedEvent = useCallback(() => {
    const previousId = selectedEventIdRef.current
    setSelectedEventId(null)
    // 미발견 상태(URL-4)도 같은 닫기 경로로 사라진다 — 탈출로를 두 개로 나누지 않는다.
    setMissingEventId(null)
    if (typeof window === 'undefined') return
    // 언마운트가 끝난 뒤에 옮겨야 포커스가 사라지는 노드로 가지 않는다.
    window.requestAnimationFrame(() => {
      const row = previousId
        ? document.querySelector<HTMLElement>(`[data-event-id="${previousId}"]`)
        : null
      const fallback = document.querySelector<HTMLElement>('[data-event-id]')
      ;(row ?? fallback)?.focus({ preventScroll: true })
    })
  }, [])
  useCatalogShortcuts({
    searchInputRef,
    setShortcutHelpOpen,
    closeTopOverlay,
    hasBlockingOverlay: anyOverlayOpen,
    // 미발견 패널도 Esc로 닫힌다(URL-4).
    selectedEventId: selectedEventId ?? (showMissingEvent ? missingEventId : null),
    clearSelectedEvent,
  })
  useCatalogListNavigation({
    setSelectedEventId,
    navigate,
    // 오버레이가 닫혀 있을 때만. 모달 위에서는 리스너를 아예 걸지 않아
    // 브라우저 기본 키 동작(스크롤·select 조작)을 되돌려준다.
    enabled: !anyOverlayOpen,
    // ←/→ 트리 키가 부른다. 안정 참조(useCallback)라 리스너를 다시 걸지 않는다.
    toggleEventExpansion,
  })

  /**
   * 선택 → 스크롤의 **단일 지점**.
   *
   * 예전엔 키보드 ↑↓ 경로에만 scrollIntoView가 있어서, 드로어의 이전/다음·
   * `?event=` 딥링크·뷰 복귀로 선택이 바뀌면 화면 밖 행이 그대로 남았다(목록은
   * 가상화가 없어 전량 렌더되므로 선택 행이 뷰포트 밖일 확률이 높다).
   *
   * id마다 한 번만 스크롤한다. 딥링크 진입 시점엔 아직 그 행이 렌더 전일 수 있어
   * (autoLoadAll이 페이지를 소진하는 중) 목록 길이가 늘 때마다 다시 시도하고,
   * 찾은 순간에만 처리 완료로 표시한다.
   */
  // 뒤로가기 복원이 예정돼 있으면 선택 행 스크롤은 '이미 처리됨'으로 시작한다 —
  // 안 그러면 행이 렌더되는 순간 nearest 스크롤이 복원 위치를 덮는다.
  const scrolledForIdRef = useRef<string | null>(
    scrollRestoration.willRestore ? selectedEventId : null,
  )
  useEffect(() => {
    if (!selectedEventId) {
      scrolledForIdRef.current = null
      return
    }
    if (scrolledForIdRef.current === selectedEventId) return
    const frame = requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>(
        `[data-event-id="${CSS.escape(selectedEventId)}"]`,
      )
      if (!element) return // 아직 렌더 전 — 목록이 더 로드되면 재시도
      scrolledForIdRef.current = selectedEventId
      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      element.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        // 'nearest' — 이미 보이는 행을 클릭했을 때는 아무 것도 하지 않는다.
        block: 'nearest',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [selectedEventId, visibleFlattenedHierarchy.length])

  // ===== Pagination: 스크롤 감지 =====
  // 임계값을 고정 300px → viewport 비율로. 모바일 600px 화면에서 300px 임계는 한 화면의 절반 →
  // 너무 일찍/자주 트리거됨. clientHeight의 40%(또는 최소 200)면 데스크톱·모바일 모두 자연스러움.
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    scrollRestoration.saveScrollPosition(e.currentTarget.scrollTop)
    /*
     * 더 받을 게 없으면 기하를 읽지 않는다. scrollHeight를 읽으면 그 자리에서 레이아웃이
     * 강제되는데, 전량을 받은 뒤에도 스크롤 이벤트마다 읽어 스크롤 중 300ms를 먹었다
     * (화면 밖 연 그룹이 content-visibility로 막 그려지는 순간과 겹치면 더 컸다).
     */
    if (!hasMore || isLoading) return
    const target = e.currentTarget
    const scrollBottom =
      target.scrollHeight - target.scrollTop - target.clientHeight
    const threshold = Math.max(200, target.clientHeight * 0.4)
    if (scrollBottom < threshold && hasMore && !isLoading) {
      fetchMoreEvents()
    }
  }

  // ===== 선택된 이벤트/노드 — lookup map으로 O(1) 조회 =====
  const selectedEvent = useMemo<HistoricalEvent | null>(() => {
    if (!selectedEventId) return null
    return (
      eventByIdMap.get(selectedEventId) ??
      nodeIndexMap.get(selectedEventId)?.rootEvent ??
      // 트리 lazy 서브트리에서 불러온 사건 — 목록 인덱스 미스 시 레지스트리 폴백.
      // byParent 응답엔 background 등 상세 전용 필드가 빌 수 있으나 어댑터가
      // 안전 기본값('')으로 채워 드로어는 해당 섹션만 조용히 생략한다.
      lazyEventById.get(selectedEventId) ??
      null
    )
  }, [selectedEventId, eventByIdMap, nodeIndexMap, lazyEventById])

  const selectedNode = useMemo<EventHierarchyNode | null>(() => {
    if (!selectedEventId) return null
    return (
      nodeIndexMap.get(selectedEventId)?.node ??
      // lazy 사건은 어댑터가 만든 자기 자신의 hierarchy 노드를 그대로 쓴다.
      lazyEventById.get(selectedEventId)?.hierarchy ??
      null
    )
  }, [selectedEventId, nodeIndexMap, lazyEventById])

  /**
   * 드로어 '상위 사건' 링크의 데이터 — 평탄화의 `parentNodeId`가 정본.
   *
   * - 평면(계층 OFF) 모드는 같은 노드가 루트 행(parentNodeId=null)과 자식 행으로
   *   중복 등장한다 — parentNodeId가 **있는** 행을 우선 채택해야 평면 모드에서도
   *   상위 링크가 살아 있다.
   * - 제목은 전체 평탄화 배열에서 부모 노드 행(node.id 일치)으로 해석하고, 없으면
   *   `parentEvent` 폴백 — 단 평면 모드의 parentEvent는 다른 값이 들어갈 수 있어
   *   `parentEvent.id === parentNodeId`일 때만 신뢰한다.
   * - 상위가 없으면 null → 드로어는 행을 그리지 않는다.
   */
  const selectedParentRef = useMemo<{ id: string; title: string } | null>(() => {
    if (!selectedEventId) return null
    let parentNodeId: string | null = null
    let parentEventFallback: HistoricalEvent | null = null
    for (const row of visibleFlattenedHierarchy) {
      if (row.node.id !== selectedEventId || row.parentNodeId === null) continue
      parentNodeId = row.parentNodeId
      parentEventFallback = row.parentEvent
      break
    }
    if (!parentNodeId) {
      // lazy 사건 폴백 — 평탄화 행에 없으므로 레지스트리의 parentEventId로 해석.
      // 부모 제목은 목록 인덱스 → lazy 레지스트리 순으로 찾고, 못 찾으면 행 미표시.
      const lazySelected = lazyEventById.get(selectedEventId)
      const lazyParentId = lazySelected?.parentEventId
      if (!lazyParentId) return null
      const lazyParentTitle =
        nodeIndexMap.get(lazyParentId)?.node.title ??
        eventByIdMap.get(lazyParentId)?.title ??
        lazyEventById.get(lazyParentId)?.title
      return lazyParentTitle
        ? { id: lazyParentId, title: lazyParentTitle }
        : null
    }
    for (const row of visibleFlattenedHierarchy) {
      if (row.node.id === parentNodeId) {
        return { id: parentNodeId, title: row.node.title }
      }
    }
    if (parentEventFallback && parentEventFallback.id === parentNodeId) {
      return { id: parentNodeId, title: parentEventFallback.title }
    }
    return null
  }, [
    selectedEventId,
    visibleFlattenedHierarchy,
    lazyEventById,
    nodeIndexMap,
    eventByIdMap,
  ])

  const summaryNode = useMemo<EventHierarchyNode | null>(() => {
    if (!summaryEventId) return null
    return nodeIndexMap.get(summaryEventId)?.node ?? null
  }, [summaryEventId, nodeIndexMap])

  const filtersOrSearchActive =
    hasActiveFilters ||
    bookmarksOnly ||
    anchorsOnly ||
    anchorId !== null ||
    keywordInput.trim().length > 0

  /** 로드된 사건과 실제로 매칭되는 북마크 수 — 툴바 배지의 모수(검토 CR-6) */
  const resolvableBookmarkCount = useMemo(() => {
    if (bookmarks.size === 0) return 0
    let count = 0
    for (const event of events) if (bookmarks.has(event.id)) count += 1
    return count
  }, [bookmarks, events])

  /**
   * 헤더 통계('… · 정치 47')가 쓸 사건 집합 — **총계와 같은 모수**.
   *
   * 필터가 걸리면 단계 ①(술어)을 통과한 사건만 센다 — 접힘(③·④)은 모수를 바꾸지 않는다.
   * 미필터일 때는 **최상위만** 센다(검토 DATA-7): 옆에 붙는 총계(`serverTotal`)가
   * 최상위 기준이라, 자식까지 포함한 카테고리 수를 나란히 두면 같은 줄에서 두 숫자가
   * 서로 다른 모수를 말했다('정치 47 / 등록 전체 110건' 같은 모순).
   */
  const statsEvents = useMemo(() => {
    if (!filtersOrSearchActive) {
      return events.filter(isTreeRoot)
    }
    const matchedIds = new Set(
      matchedOnlyHierarchy.map((item) => item.node.id),
    )
    return events.filter((event) => matchedIds.has(event.id))
  }, [filtersOrSearchActive, events, matchedOnlyHierarchy])

  /** 로드된 최상위 사건 수 — serverTotal과 같은 모수(최상위 기준) */
  const rootLoadedCount = useMemo(() => events.filter(isTreeRoot).length, [events])

  /**
   * 로드된 최상위 중 앵커(자손 ≥ 1) 수 — '앵커만' 칩의 배지 모수.
   * 나머지(rootLoadedCount − anchorRootCount)가 곧 '단독' 사건 수다.
   */
  const anchorRootCount = useMemo(
    () => events.filter((event) => isTreeRoot(event) && isCollectionEvent(event)).length,
    [events],
  )

  /**
   * 칩 바에 **실제로 렌더되는** 필터 집합(검토 IA-17).
   *
   * 예전엔 'N개 적용 중'을 `filterSummaryChips.length + 북마크`로 셌는데, 툴바는
   * 검색어 칩을 렌더하지 않는다(검색창이 이미 그 값을 보여주므로). 그래서 검색어만
   * 있으면 **칩 0개짜리 '1개 적용 중' 바**가 떴고, 다른 조합에서도 숫자와 칩 수가
   * 어긋났다. 숫자와 칩이 같은 배열에서 나오게 해 구조적으로 어긋날 수 없게 한다.
   *
   * 타임라인 전용 축(레인·카테고리 숨김)도 여기 합류한다(검토 GAP-4).
   */
  /**
   * 앵커 스코프 칩 — 지금 무엇 아래를 보고 있는지와 **나가는 길**을 한 자리에 둔다.
   * 모수를 통째로 바꾸는 축이라 다른 칩보다 앞에 세운다.
   */
  const anchorScopeChip = useMemo<FilterChip | null>(() => {
    if (!anchorId) return null
    const scoped = events.find((event) => event.id === anchorId)
    return {
      key: 'anchor',
      // 아직 로드 전이면 제목 대신 중립 문구 — id를 화면에 노출하지 않는다.
      label: `최상위 · ${scoped?.title ?? '불러오는 중'}`,
      onClear: () => setAnchorId(null),
    }
  }, [anchorId, events])

  const barFilterChips = useMemo<FilterChip[]>(
    () => filterSummaryChips.filter((chip) => chip.key !== 'keyword'),
    [filterSummaryChips],
  )

  /** 상위 사건 조망(?anchor=<id>) 전용 컨텍스트 배너 데이터 */
  const scopedAnchorInfo = useMemo(() => {
    if (!anchorId) return null
    const anchorEvent =
      eventByIdMap.get(anchorId) ?? lazyEventById.get(anchorId) ?? null
    const anchorNode =
      nodeIndexMap.get(anchorId)?.node ?? anchorEvent?.hierarchy ?? null
    const periodLabel = anchorNode
      ? formatDateRange(
          anchorNode.period.start,
          anchorNode.period.end,
          anchorNode.period.startPrecision,
          anchorNode.period.endPrecision,
        )
      : ''
    const descendantCount = anchorEvent
      ? getEventDescendantCount(anchorEvent)
      : (anchorNode?.children?.length ?? 0)
    return {
      id: anchorId,
      title: anchorEvent?.title ?? anchorNode?.title ?? null,
      domain: anchorEvent?.domain,
      periodLabel,
      descendantCount,
    }
  }, [anchorId, eventByIdMap, lazyEventById, nodeIndexMap])

  /**
   * ===== 빈 상태 칩 + drop-one-out 카운트 (검토 IA-12) =====
   *
   * 0건 화면에서 회복하려면 "어느 축이 범인인가"를 알아야 하는데, 예전 빈 상태는
   * 걸린 조건을 나열만 하고 **추측을 요구**했다. 축이 셋 걸려 있으면 사용자는
   * 하나씩 껐다 켜며 이진 탐색을 해야 했고, 그 사이 스크롤·선택이 초기화된다.
   * 각 칩에 '그 축만 풀면 몇 건'을 붙이면 한 번에 지목된다.
   *
   * 검색어 칩도 포함한다 — 툴바 칩 바에서는 검색창이 이미 값을 보여주므로 빼지만,
   * 0건의 범인일 때는 여기서 반드시 지목돼야 한다.
   */
  const emptyStateFilterChips = useMemo(() => {
    const releaseCountByChipKey: Record<string, number> = {
      category: optionCounts.dropOneOut.category,
      subtype: optionCounts.dropOneOut.subtype,
      country: optionCounts.dropOneOut.country,
      continent: optionCounts.dropOneOut.continent,
      century: optionCounts.dropOneOut.century,
      keyword: optionCounts.dropOneOut.keyword,
      bookmarks: optionCounts.dropOneOut.bookmark,
      period: optionCounts.dropOneOut.period,
      series: optionCounts.dropOneOut.series,
    }
    if (anchorId || anchorsOnly) {
      const globalMatchCount = events.filter(matchesEvent).length
      if (anchorId) releaseCountByChipKey.anchor = globalMatchCount
      if (anchorsOnly) releaseCountByChipKey.anchors = globalMatchCount
    }
    const chips: FilterChip[] = [
      ...(anchorScopeChip ? [anchorScopeChip] : []),
      ...filterSummaryChips,
    ]
    if (bookmarksOnly) {
      chips.push({
        key: 'bookmarks',
        label: '북마크만',
        onClear: () => setBookmarksOnly(false),
      })
    }
    if (anchorsOnly) {
      chips.push({
        key: 'anchors',
        label: '최상위 사건만',
        onClear: () => setAnchorsOnly(false),
      })
    }
    return chips.map((chip) => ({
      ...chip,
      releaseCount: releaseCountByChipKey[chip.key],
    }))
  }, [
    anchorId,
    anchorScopeChip,
    anchorsOnly,
    bookmarksOnly,
    events,
    filterSummaryChips,
    matchesEvent,
    optionCounts,
    setAnchorsOnly,
    setBookmarksOnly,
  ])
  /**
   * 'N개 적용 중' 숫자는 **툴바가 이 배열에서 직접 센다**(북마크 칩만 +1).
   * 페이지가 따로 세어 내려보내던 시절엔 두 값이 갈릴 여지가 남아 있었다.
   */

  /**
   * ════════ 초기화 범위 규약 (검토 URL-6 · URL-7 · URL-8/INT-11) ════════
   *
   * 기준 한 문장: **'행을 감추는 것'은 전부 되돌리고, '어떻게 보여줄까'는 남긴다.**
   *
   * | 대상 | 초기화 | 근거 |
   * |---|---|---|
   * | 카테고리·국가·대륙·세기 | **O** | 좁히는 축 (`hasNarrowingFilters`) |
   * | 검색어 | **O** | 좁히는 축 |
   * | 북마크만 | **O** | 술어 레인에 합류한 좁히는 축(IA-7) |
   * | 타임라인 레인·카테고리 숨김 | **O** | 두 번째 필터 체계(GAP-4). 뷰와 무관하게 되돌린다 |
   * | 연·세기 밴드 접힘 | **O** | 행을 감춘다(URL-6) |
   * | 하위 사건 접힘(expandedEventIds) | **O** | 행을 감춘다 — 같은 이유 |
   * | 정렬(sortBy·sortDirection) | **X** | `hasNarrowingFilters`가 '표시 옵션'이라 선언(URL-7) |
   * | 계층 토글(showFlatView) | **X** | 표시 옵션 |
   * | 뷰·페이지 크기·밀도·집중 모드 | **X** | 표시 옵션 |
   * | 선택된 사건(selectedEventId) | **X** | 필터가 아니라 '지금 보고 있는 것' |
   *
   * 접힘이 왜 포함인가 — 드로어의 '조건 밖' 배너가 권하는 버튼이 바로 이것인데,
   * 행을 감춘 원인이 접힘일 때 필터만 풀면 화면이 그대로다. 즉 **완전한 먹통 버튼**이었다.
   *
   * 되돌리기 — 초기화 직전 스냅샷을 잡아 `notify.action`으로 복구를 제공한다. 모든 URL
   * write가 `replace: true`라 뒤로가기로 못 돌아오는데, 훨씬 가벼운 북마크 1건 토글에는
   * 이미 '실행 취소'가 붙어 있었다(비용 비대칭, URL-8/INT-11).
   * ════════════════════════════════════════════════════════════════════
   */
  const handleResetAll = useCallback(() => {
    const snapshot = {
      period: periodParam,
      periodOf: periodOfParam,
      selectedCategory,
      selectedSubtype,
      selectedCountry,
      selectedContinent,
      selectedCentury,
      selectedCenturyTo,
      keywordInput,
      bookmarksOnly,
      anchorsOnly,
      anchorId,
      collapsedYears,
      collapsedCenturies,
      expandedEventIds,
    }
    /** 해제되는 '좁히는 조건' 수 — 칩과 같은 모수(검색어 칩 포함). */
    const releasedFilters =
      filterSummaryChips.length +
      (bookmarksOnly ? 1 : 0) +
      (anchorsOnly ? 1 : 0) +
      (anchorId !== null ? 1 : 0)
    /**
     * 실제로 감춰진 행이 있었는가 — 밴드 접힘(④)이거나 계층 접힘(③).
     * ⚠️ `expandedEventIds.size === 0`으로 판정하면 안 된다. 자식이 있는 사건이 하나도
     * 없는 데이터에서도 그 집합은 비어 있어 '펼쳤다'고 거짓말하게 된다.
     */
    const isTimelineMode = viewMode === CATALOG_VIEW_MODES.TIMELINE
    const releasedCollapse =
      isTimelineMode &&
      (collapsedYears.size + collapsedCenturies.size > 0 ||
        visibleFlattenedHierarchy.length !== listRenderedHierarchy.length)

    handleResetFilters()
    clearPeriod()
    clearSeries()
    setKeywordInput('')
    setBookmarksOnly(false)
    setAnchorsOnly(false)
    setAnchorId(null)
    setCollapsedYears(new Set())
    setCollapsedCenturies(new Set())
    if (isTimelineMode) {
      expandAllChildren()
    } else {
      collapseAllChildren()
      if (selectedEventId) {
        const parentById = new Map(
          events.map((ev) => [ev.id, ev.parentEventId ?? null]),
        )
        const ancestors = new Set<string>()
        let cursor = parentById.get(selectedEventId) ?? null
        while (cursor && !ancestors.has(cursor)) {
          ancestors.add(cursor)
          cursor = parentById.get(cursor) ?? null
        }
        if (ancestors.size > 0) {
          setExpandedEventIds(ancestors)
        }
      }
    }

    if (releasedFilters === 0 && !releasedCollapse) return
    notify.action(
      releasedFilters > 0
        ? `필터 ${releasedFilters}개 해제${releasedCollapse ? ' · 접힘 펼침' : ''}`
        : '접어 둔 항목을 모두 펼쳤습니다',
      {
        label: '되돌리기',
        onClick: () => {
          setSelectedCategory(snapshot.selectedCategory)
          setSelectedSubtype(snapshot.selectedSubtype)
          setSelectedCountry(snapshot.selectedCountry)
          setSelectedContinent(snapshot.selectedContinent)
          setSelectedCentury(snapshot.selectedCentury)
          setSelectedCenturyTo(snapshot.selectedCenturyTo)
          if (snapshot.period)
            setPeriodParams({
              period: snapshot.period,
              periodOf: snapshot.periodOf,
            })
          // 검색어는 입력값만 되돌리면 디바운스 effect가 술어까지 잇는다.
          setKeywordInput(snapshot.keywordInput)
          setBookmarksOnly(snapshot.bookmarksOnly)
          setAnchorsOnly(snapshot.anchorsOnly)
          setAnchorId(snapshot.anchorId)
          setCollapsedYears(snapshot.collapsedYears)
          setCollapsedCenturies(snapshot.collapsedCenturies)
          setExpandedEventIds(snapshot.expandedEventIds)
        },
      },
      { type: 'info' },
    )
  }, [
    handleResetFilters,
    clearPeriod,
    clearSeries,
    setPeriodParams,
    periodParam,
    periodOfParam,
    filterSummaryChips,
    selectedCategory,
    selectedSubtype,
    selectedCountry,
    selectedContinent,
    selectedCentury,
    selectedCenturyTo,
    keywordInput,
    bookmarksOnly,
    anchorsOnly,
    anchorId,
    collapsedYears,
    collapsedCenturies,
    expandedEventIds,
    expandAllChildren,
    collapseAllChildren,
    viewMode,
    selectedEventId,
    events,
    visibleFlattenedHierarchy,
    listRenderedHierarchy,
    setSelectedCategory,
    setSelectedSubtype,
    setSelectedCountry,
    setSelectedContinent,
    setSelectedCentury,
    setSelectedCenturyTo,
    setExpandedEventIds,
  ])

  // ===== 자식으로 전달되는 핸들러 — useCallback으로 ref 안정화 =====
  const handleExpandEvent = useCallback((eventId: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev)
      next.add(eventId)
      return next
    })
  }, [setExpandedEventIds])
  /**
   * 계층 모달(트리)에서 노드를 고르면 그 사건을 연다 — 모달이 막다른 골목이던 것을
   * 목록으로 되돌리는 경로다(검토 CTRL-7).
   *
   * 고른 노드가 접힌 조상 아래일 수 있으므로 **조상 체인을 함께 펼친다**. 그러지 않으면
   * 선택은 되는데 그 행이 목록에 없어 드로어의 '목록 조건 밖' 배너가 뜬다.
   */
  /**
   * 접힌 조상 아래의 하위 사건을 선택할 때(예: 피드 카드의 하위 미리보기 링크·드로어 하위 목록·트리 모달)
   * 조상 체인을 함께 펼쳐 목록에 드러나게 하고 '목록 조건 밖' 오발동을 막는다.
   */
  const selectAndRevealEvent = useCallback(
    (eventId: string) => {
      const parentById = new Map(
        visibleFlattenedHierarchy.map((item) => [
          item.node.id,
          item.parentNodeId,
        ]),
      )
      const ancestors: string[] = []
      const seen = new Set<string>()
      let cursor = parentById.get(eventId) ?? null
      while (cursor && !seen.has(cursor)) {
        ancestors.push(cursor)
        seen.add(cursor)
        cursor = parentById.get(cursor) ?? null
      }
      if (ancestors.length > 0) {
        setExpandedEventIds((prev) => {
          const next = new Set(prev)
          ancestors.forEach((id) => next.add(id))
          return next
        })
      }
      setSelectedEventId(eventId)
    },
    [visibleFlattenedHierarchy, setExpandedEventIds, setSelectedEventId],
  )

  const handleSelectFromTree = useCallback(
    (eventId: string) => {
      selectAndRevealEvent(eventId)
      setShowSummaryModal(false)
    },
    [selectAndRevealEvent, setShowSummaryModal],
  )
  /**
   * 접어 둔 연·세기 밴드만 편다 — 필터·검색어·하위 접힘은 그대로 둔다(검토 CTRL-3).
   * '전체 초기화'는 조건까지 날리므로, 조건은 유지한 채 감춰진 행만 되살릴 길이 필요했다.
   */
  const handleExpandAllBands = useCallback(() => {
    setCollapsedYears(new Set())
    setCollapsedCenturies(new Set())
  }, [setCollapsedYears, setCollapsedCenturies])
  const toggleShowFlatView = useCallback(
    () => setShowFlatView((previous) => !previous),
    [setShowFlatView],
  )
  const toggleBookmarksOnly = useCallback(
    () => setBookmarksOnly((previous) => !previous),
    [],
  )
  const toggleAnchorsOnly = useCallback(
    () => setAnchorsOnly((previous) => !previous),
    [],
  )
  /**
   * 앵커 조망 진입 — 모수를 그 사건과 자손으로 좁힌다.
   * '앵커만' 칩은 스코프 안에서 의미가 없으므로(모수가 이미 한 앵커) 함께 끈다.
   */
  const enterAnchorScope = useCallback((eventId: string) => {
    setAnchorId(eventId)
    setAnchorsOnly(false)
  }, [])
  /**
   * 메인 '+ 새 사건 등록'은 전용 2단 AI 스튜디오 페이지(`/events/create`)로 진입한다.
   * 현재 보고 있던 필터·정렬 URL(`from`)과 활성 분야·국가 필터 프리필을 함께 넘겨 복귀 충실도를 지키며,
   * 드로어·트리 행의 '+ 하위 사건 추가'(`handleCreateChildEvent`)는 제자리 빠른 모달을 그대로 유지한다.
   */
  const handleCreateEvent = useCallback(() => {
    setCreateParentPreset(null)
    const currentSearch = searchParams.toString()
    const fromPath = `${pathKeys.events.root()}${currentSearch ? `?${currentSearch}` : ''}`
    const anchorEvent = anchorId ? eventByIdMap.get(anchorId) : undefined
    const prefillCountries =
      selectedCountry !== FILTER_ALL
        ? countries.some((country) => country.id === selectedCountry)
          ? [{ countryId: selectedCountry, role: 'PARTICIPANT' as const }]
          : historicalCountries.some((country) => country.id === selectedCountry)
            ? [
                {
                  historicalCountryId: selectedCountry,
                  role: 'PARTICIPANT' as const,
                },
              ]
            : undefined
        : undefined

    navigate(pathKeys.events.create(), {
      state: {
        from: fromPath,
        ...(anchorEvent
          ? {
              initialParent: {
                id: anchorEvent.id,
                title: anchorEvent.title,
                domain: anchorEvent.domain,
              },
            }
          : {}),
        ...(selectedCategory !== FILTER_ALL
          ? { initialDomain: selectedCategory }
          : {}),
        ...(selectedSubtype !== FILTER_ALL
          ? { initialEventType: selectedSubtype }
          : {}),
        ...(prefillCountries ? { initialCountries: prefillCountries } : {}),
      },
    })
  }, [
    anchorId,
    countries,
    eventByIdMap,
    historicalCountries,
    navigate,
    searchParams,
    selectedCategory,
    selectedCountry,
    selectedSubtype,
  ])

  const handleCreateChildEvent = useCallback(
    (parent: {
      id: string
      title: string
      domain: HistoricalEvent['domain']
    }) => {
      setCreateParentPreset(parent)
      openCreateModal()
    },
    [openCreateModal],
  )

  const handleFilterCategory = useCallback(
    (
      domain: HistoricalEvent['domain'],
      subtype?: HistoricalEvent['type'],
    ) => {
      setSelectedCategory(domain)
      setSelectedSubtype(subtype ?? FILTER_ALL)
    },
    [setSelectedCategory, setSelectedSubtype],
  )

  const handleFilterKeyword = useCallback(
    (nextKeyword: string) => {
      const trimmedKeyword = nextKeyword.trim()
      setKeywordInput(trimmedKeyword)
      setKeyword(trimmedKeyword)
    },
    [setKeyword],
  )
  const handleExportJson = useCallback(async () => {
    /**
     * 행마다 `matchesFilter`를 함께 싣는다(검토 GAP-1) — 모집단에는 '매칭된 자손 때문에
     * 문맥으로 남은 부모'가 섞여 있는데, 파일에는 그 구분이 없어 '전쟁'으로 좁혀 받은
     * 파일에 정치 사건이 같은 자격으로 들어앉았다. 조건 요약은 파일 머리에 기록한다.
     */
    const exported = visibleFlattenedHierarchy.map((it) => ({
      event:
        eventByIdMap.get(it.node.id) ??
        nodeIndexMap.get(it.node.id)?.rootEvent ??
        null,
      matchesFilter: it.isMatch,
    }))
    // 현재 화면은 로드·필터된 일부만 → 전체보다 적으면 부분 내보내기임을 확인.
    // serverTotal은 *최상위(parentEventId=null)* 개수이므로, 부분 여부 판정은
    // 평면 보기(showFlatView)에서도 왜곡되지 않게 isTreeRoot 기준으로 비교한다.
    const exportedCount = exported.filter((entry) => entry.event).length
    const loadedRootCount = exported.filter(
      (entry) => entry.event && isTreeRoot(entry.event),
    ).length
    if (
      typeof serverTotal === 'number' &&
      loadedRootCount < serverTotal &&
      !(await confirm({
        title: '확인',
        message: hasMore
          ? `등록된 최상위 사건 ${serverTotal.toLocaleString()}건 중 아직 다 불러오지 않아 현재 로드·필터된 ${loadedRootCount.toLocaleString()}건(하위 사건 포함 ${exportedCount.toLocaleString()}건)만 내보냅니다. 계속할까요?`
          : `전체 최상위 사건 ${serverTotal.toLocaleString()}건 중 현재 필터 조건에 맞는 ${loadedRootCount.toLocaleString()}건(하위 사건 포함 ${exportedCount.toLocaleString()}건)만 내보냅니다. 계속할까요?`,
      }))
    ) {
      return
    }
    exportEventsAsJson(exported, {
      appliedFilters: (anchorScopeChip ? [anchorScopeChip.label] : [])
        .concat(barFilterChips.map((chip) => chip.label))
        .concat(bookmarksOnly ? ['북마크된 항목만'] : [])
        .concat(anchorsOnly ? ['최상위(앵커) 사건만'] : []),
      keyword: debouncedKeyword.trim() || undefined,
      serverTotal,
    })
  }, [
    visibleFlattenedHierarchy,
    eventByIdMap,
    nodeIndexMap,
    serverTotal,
    hasMore,
    anchorScopeChip,
    barFilterChips,
    bookmarksOnly,
    anchorsOnly,
    debouncedKeyword,
  ])

  // ===== 정렬 핸들러 — ⋯ 표시 설정 메뉴와 열 머리글 클릭이 **같은 함수**를 부른다 =====
  const handleSortChange = useCallback(
    (newSortBy: SortOption) => {
      setSortBy(newSortBy)
      if (newSortBy === 'recent' || newSortBy === 'duration') {
        setSortDirection('desc')
      }
    },
    [setSortBy, setSortDirection],
  )

  const handleSortDirectionToggle = useCallback(() => {
    setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))
  }, [setSortDirection])

  const displayedRootCount = useMemo(
    () =>
      navigableItems.filter((item) => {
        const event = eventByIdMap.get(item.node.id) ?? item.parentEvent
        return event ? isTreeRoot(event) : item.depth === 0
      }).length,
    [navigableItems, eventByIdMap],
  )

  const headerStatsNode = (
    <CatalogHeaderStats
      events={statsEvents}
      visibleCount={filtersOrSearchActive ? matchedCount : undefined}
      serverTotal={serverTotal}
      authoritativeTotal={serverTotal ?? rootLoadedCount}
    />
  )

  const globeEvents = useMemo(() => {
    if (viewMode !== CATALOG_VIEW_MODES.GLOBE) return []
    const seenIds = new Set<string>()
    const resolved: Array<HistoricalEvent & { descendantCount: number }> = []
    for (const rowItem of matchedOnlyHierarchy) {
      const nodeId = rowItem.node.id
      if (seenIds.has(nodeId)) continue
      const sourceEvent = eventByIdMap.get(nodeId)
      if (!sourceEvent) continue
      seenIds.add(nodeId)
      resolved.push({
        ...sourceEvent,
        descendantCount: getEventDescendantCount(sourceEvent),
      })
    }
    return resolved
  }, [viewMode, matchedOnlyHierarchy, eventByIdMap])

  const activeSlot =
    viewMode === CATALOG_VIEW_MODES.GLOBE ? (
      <Suspense fallback={<EventPanelLoading label="4D 시공 지구본을 불러오는 중…" />}>
        <LazyEventChronoGlobe
          events={globeEvents}
          countries={countries}
          historicalCountries={historicalCountries}
          selectedEventId={selectedEventId}
          onSelectEvent={selectAndRevealEvent}
          hasMoreData={hasMore}
          onLoadAllEvents={() => handlePageSizeChange(EVENTS_PAGE_SIZE_ALL)}
        />
      </Suspense>
    ) : viewMode === CATALOG_VIEW_MODES.BOARD ? (
      <EventBoardList
        density={listDensity}
        hiddenColumns={hiddenColumns}
        onCreateEvent={handleCreateEvent}
        isLoading={isLoading && events.length === 0}
        flattenedHierarchy={listRenderedHierarchy}
        events={events}
        expandedEventIds={expandedEventIds}
        selectedEventId={selectedEventId}
        hasActiveFilters={filtersOrSearchActive}
        activeFilterChips={emptyStateFilterChips}
        showBookmarkStorageHint={bookmarksOnly && bookmarks.size === 0}
        isLoadingMore={isFetchingNextPage}
        loadMoreFailed={loadMoreFailed}
        onRetryLoadMore={fetchMoreEvents}
        displayedCount={navigableItems.length}
        displayedRootCount={displayedRootCount}
        hasMoreData={hasMore}
        bookmarks={bookmarks}
        searchQuery={deferredSearchQuery}
        recentEventIds={recentEvents}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        onSortDirectionToggle={handleSortDirectionToggle}
        headerStats={headerStatsNode}
        showFlatView={showFlatView}
        childrenCollapsed={childrenCollapsed}
        hasCollapsibleChildren={hasCollapsibleChildren}
        onCollapseAllChildren={collapseAllChildren}
        onExpandAllChildren={expandAllChildren}
        onToggleExpansion={toggleEventExpansion}
        onSelectEvent={selectAndRevealEvent}
        onEnterAnchorScope={enterAnchorScope}
        onFilterSeries={(seriesId, seriesTitle) =>
          setSeriesParams({ series: seriesId, seriesOf: seriesTitle ?? null })
        }
        onFilterCategory={handleFilterCategory}
        onFilterKeyword={handleFilterKeyword}
        onOpenPerson={setModalPersonId}
        onOpenCountryModal={setModalCountry}
        onResetFilters={handleResetAll}
        onToggleBookmark={handleToggleBookmark}
        onScroll={handleScroll}
        rovingTargetId={rovingTargetId}
      />
    ) : (
      <EventCompactList
        density={listDensity}
        hiddenColumns={hiddenColumns}
        onCreateEvent={handleCreateEvent}
        isLoading={isLoading && events.length === 0}
        // 목록은 접힘으로 숨긴 행을 뺀 배열만 받는다. 완전한 모집단은 내보내기(JSON) 몫.
        flattenedHierarchy={listRenderedHierarchy}
        // 연도 버킷은 페이지가 계산한 **바로 그 객체**를 내려준다(검토 PERF-4).
        // 위젯이 다시 계산하면 입력 한 톨 차이로 DOM과 내비 모수가 갈린다.
        yearBuckets={yearBuckets}
        reignMarkers={reignMarkers}
        onOpenPerson={setModalPersonId}
        onOpenHistoricalCountry={(country) =>
          setModalCountry({
            id: country.id,
            name: country.name,
            kind: 'historical',
            focus: country.focus,
          })
        }
        onOpenCountryModal={setModalCountry}
        showReignMarkers={showReignMarkers && !searching}
        canToggleReignMarkers={!searching && allReignMarkers.length > 0}
        onToggleReignMarkers={toggleAllReignMarkers}
        showFlatView={showFlatView}
        childrenCollapsed={childrenCollapsed}
        hasCollapsibleChildren={hasCollapsibleChildren}
        onCollapseAllChildren={collapseAllChildren}
        onExpandAllChildren={expandAllChildren}
        collapsedBandCount={
          listGrouped ? collapsedYears.size + collapsedCenturies.size : 0
        }
        onExpandAllBands={handleExpandAllBands}
        onOpenCompany={(companyId) =>
          navigate(pathKeys.companies.detail(companyId))
        }
        onFilterSeries={(seriesId, seriesTitle) =>
          setSeriesParams({ series: seriesId, seriesOf: seriesTitle ?? null })
        }
        onFilterPeriod={(marker) => {
          // 건국·멸망·기업 설립 표지 — 나라·기업의 존속 기간으로 거른다
          const lifespan = marker.statehood ?? marker.company
          if (lifespan) {
            setPeriodParams({
              period: `${lifespan.startYear}_${lifespan.endYear ?? new Date().getFullYear()}`,
              periodOf: `${marker.name} 존속`,
            })
            return
          }
          const role = marker.roleTitle ? `${marker.roleTitle} ` : ''
          const noun = marker.kind === 'monarch' ? '재위' : '재임'
          setPeriodParams({
            period: `${marker.startYear}_${marker.endYear ?? new Date().getFullYear()}`,
            periodOf: `${role}${marker.name} ${noun}`,
          })
        }}
        events={events}
        expandedEventIds={expandedEventIds}
        selectedEventId={selectedEventId}
        hasActiveFilters={filtersOrSearchActive}
        // 칩마다 '이 축만 풀면 몇 건'이 붙어 있다 — 0건에서 범인을 지목한다(검토 IA-12).
        activeFilterChips={emptyStateFilterChips}
        // 북마크는 브라우저 로컬이라 공유 링크의 `bookmarks=1`은 받는 쪽에서 항상
        // 0건이 된다 — 그 사실을 빈 상태에서 밝힌다(검토 URL-11).
        showBookmarkStorageHint={bookmarksOnly && bookmarks.size === 0}
        isLoadingMore={isFetchingNextPage}
        loadMoreFailed={loadMoreFailed}
        onRetryLoadMore={fetchMoreEvents}
        // 세기·연도 밴드 접힘까지 반영한 '실제 표시 행' — 접어도 값이 안 변하면
        // 라이브 영역 고지(A11Y-12)와 하단 '표시 N행'이 화면과 어긋난다.
        displayedCount={navigableItems.length}
        displayedRootCount={displayedRootCount}
        hasMoreData={hasMore}
        bookmarks={bookmarks}
        searchQuery={deferredSearchQuery}
        recentEventIds={recentEvents}
        // 열 머리글이 '지금 어느 열이 순서를 만드는가'를 표시한다 — 도구줄의
        // 정렬 컨트롤과 표를 잇는 유일한 시각 고리다.
        sortBy={sortBy}
        sortDirection={sortDirection}
        // 열 머리글 클릭 = 정렬의 **1차 진입점**(마우스). ⋯ 표시 설정 메뉴가 같은 핸들러를
        // 받아 네 축 전부와 키보드 경로를 책임진다 — 머리글은 aria-hidden 시각 보조다.
        onSortChange={handleSortChange}
        onSortDirectionToggle={handleSortDirectionToggle}
        // 건수 스트립은 표의 머리글이 싣는다 — 숫자가 설명하는 대상이 바로 아래 표다.
        // 모수 규약(검토 IA-13): statsEvents = 총계와 같은 모수.
        headerStats={headerStatsNode}
        collapsedYears={collapsedYears}
        collapsedCenturies={collapsedCenturies}
        onToggleYearCollapse={toggleYearCollapse}
        onToggleCenturyCollapse={toggleCenturyCollapse}
        onToggleExpansion={toggleEventExpansion}
        onSelectEvent={selectAndRevealEvent}
        onShowSummary={openSummary}
        // 목록 행의 ⚑ 배지 = 조망 진입점. 신규 지면 없이 모수만 좁힌다.
        onEnterAnchorScope={enterAnchorScope}
        onResetFilters={handleResetAll}
        onToggleBookmark={handleToggleBookmark}
        onScroll={handleScroll}
        // 접힌 밴드가 반영된 첫 '보이는 행' — 위젯이 접힘을 재계산하지 않게 페이지가 내린다.
        rovingTargetId={rovingTargetId}
        // ⚠️ 위젯의 렌더 분기와 페이지의 navigableItems가 **같은 변수**를 읽는다(검토 GAP-2).
        grouped={listGrouped}
      />
    )

  const handleAfterDelete = useCallback(
    (deletedId: string) => {
      if (selectedEventId === deletedId) setSelectedEventId(null)
      if (anchorId === deletedId) setAnchorId(null)
      // 지운 사건의 북마크·최근 본 사건도 함께 정리 — 안 하면 배지 숫자와 '북마크만' 결과,
      // 또는 사이드바/빈 상태 추천의 최근 본 사건 목록이 어긋난다.
      removeBookmark(deletedId)
      removeRecentEvent(deletedId)
      // lazy 레지스트리에서도 제거 — 남겨두면 존재 판정·드로어 폴백이 삭제된 사건의
      // stale 스냅샷을 계속 '실재'로 신뢰한다(뒤로가기로 ?event가 복원되는 경로).
      // 세션 내 수정 stale은 byParent refetch가 같은 키를 덮어써 해소되므로 별도 조치 불요.
      setLazyEventById((prev) => {
        if (!prev.has(deletedId)) return prev
        const next = new Map(prev)
        next.delete(deletedId)
        return next
      })

      /**
       * 낙관적 제거 — 무효화만으로는 지운 행이 화면에 남는다(검토 DATA-6).
       *
       * 목록은 useInfiniteQuery이고 maxPages를 안 걸어 v5 재검증이 **저장된 모든 페이지를
       * 처음부터 순차 재요청**한다. autoLoadAll이라 페이지 수는 항상 '전체/pageSize'이므로
       * 228건·pageSize 100이면 3회, 2,000건이면 20회 순차 요청 + 전량 페이로드 재수신이다.
       * 그 사이 토스트는 떴는데 방금 지운 행이 그대로 보인다.
       * 캐시에서 먼저 걷어내고 무효화는 배경 정합용으로만 남긴다.
       */
      queryClient.setQueriesData<InfiniteData<PrunableEvent[]>>(
        { queryKey: eventKeys.lists() },
        (cached) => {
          if (!cached?.pages) return cached
          const pages = pruneEventFromPages(cached.pages, deletedId)
          return pages === cached.pages ? cached : { ...cached, pages }
        },
      )

      // 목록과 헤더 총개수 모두 무효화(총개수도 lists() 아래지만 의도를 드러내려 명시) — 안 하면
      // 삭제 후 헤더 "전체 N건"이 staleTime 동안 옛 값을 유지.
      queryClient.invalidateQueries({ queryKey: eventKeys.lists() })
      queryClient.invalidateQueries({ queryKey: eventKeys.count() })
    },
    [
      selectedEventId,
      anchorId,
      setAnchorId,
      queryClient,
      removeBookmark,
      removeRecentEvent,
    ],
  )

  /**
   * drawer 안 prev/next — **화면에 실제로 보이는 행** 기준. 끝에서는 undefined.
   *
   * 이전엔 접힘을 모르는 배열을 썼다. 그래서 19세기를 접어 둔 채 '다음 사건'을 누르면
   * 목록에 없는 사건이 상세에 뜨고 목록엔 활성 하이라이트가 없었다 — 같은 '다음'인데
   * ↓ 키(렌더된 행에서만 이동)와 버튼이 서로 다른 사건으로 갔다(버튼 title은 '(↓)'라고
   * 둘이 같다고 안내한다). navigableItems는 ↑↓와 동일한 후보 집합이다.
   */
  const selectedIndex = useMemo(() => {
    if (!selectedEventId) return -1
    return navigableItems.findIndex((it) => it.node.id === selectedEventId)
  }, [selectedEventId, navigableItems])

  const onDrawerPrev = useMemo(() => {
    if (selectedIndex <= 0) return undefined
    return () => {
      const prev = navigableItems[selectedIndex - 1]
      if (prev) setSelectedEventId(prev.node.id)
    }
  }, [selectedIndex, navigableItems])

  const onDrawerNext = useMemo(() => {
    if (selectedIndex < 0 || selectedIndex >= navigableItems.length - 1)
      return undefined
    return () => {
      const next = navigableItems[selectedIndex + 1]
      if (next) setSelectedEventId(next.node.id)
    }
  }, [selectedIndex, navigableItems])

  /**
   * 드로어 열림 고지 — **항상 마운트**된 라이브 영역이 페이지에 하나 있고, 문구는
   * '닫힘 → 열림' 전이에서만 세팅한다(검토 A11Y-18).
   *
   * ⚠️ 두 가지를 동시에 지켜야 한다.
   * ⑴ 드로어 컴포넌트 안에 두면 안 된다 — 그 컴포넌트가 `selectedEventId && (...)`로
   *    조건부 렌더라 라이브 영역이 텍스트를 품은 채 삽입돼 첫 열림이 낭독되지 않는다.
   * ⑵ 선택이 바뀔 때마다 문구를 갱신하면 안 된다 — ↑/↓ 내비게이션이 선택을 연속으로
   *    옮기므로 행 포커스 낭독 위에 '…상세를 열었습니다'가 매번 겹쳐 큐잉된다.
   */
  const [drawerAnnouncement, setDrawerAnnouncement] = useState('')
  const hadSelectionRef = useRef(false)
  useEffect(() => {
    const hasSelection = Boolean(selectedEventId)
    if (hasSelection && !hadSelectionRef.current) {
      const title = selectedEvent?.title ?? selectedNode?.title
      setDrawerAnnouncement(
        title ? `${title} 상세를 열었습니다` : '사건 상세를 열었습니다',
      )
    } else if (!hasSelection) {
      setDrawerAnnouncement('')
    }
    hadSelectionRef.current = hasSelection
  }, [selectedEventId, selectedEvent, selectedNode])

  const detailPanelSlot = (
    <EventDetailPanel
      /**
       * ⚠️ 하드코딩 false 금지(검토 INT-11).
       *
       * selectedEventId는 URL `event` 파라미터로 초기화되므로 드로어는 즉시 열리지만,
       * 그 사건이 담긴 페이지가 아직 안 왔으면 selectedEvent는 null이다. false로 못 박혀
       * 있던 탓에 `?event=<id>` 딥링크나 상세에서 뒤로가기로 들어오면 헤더는 '사건 상세'인데
       * 본문은 '사건을 선택해주세요'라고 말했고, 스켈레톤 분기는 영구 사문화였다.
       * 아직 받아올 페이지가 남아 있는 동안만 로딩으로 본다.
       */
      isLoading={
        !selectedEvent && (isLoading || isFetchingNextPage || hasMore)
      }
      // 로드 소진 후에도 못 찾은 선택 — 전용 상태로 렌더하고 URL 키는 이미 떨어졌다(URL-4).
      notFound={showMissingEvent}
      missingEventId={missingEventId}
      selectedEvent={selectedEvent}
      selectedNode={selectedNode}
      // 상위 사건 링크 — 평탄화 parentNodeId 기반, 없으면 행 미표시(위 memo 주석 참고).
      parentEventRef={selectedParentRef}
      onSelectEvent={selectAndRevealEvent}
      onExpandEvent={handleExpandEvent}
      onShowSummary={openSummary}
      onAfterDelete={handleAfterDelete}
      onPrev={onDrawerPrev}
      onNext={onDrawerNext}
      currentPosition={selectedIndex >= 0 ? selectedIndex + 1 : undefined}
      totalNavigableCount={navigableItems.length}
      onCreateChildEvent={handleCreateChildEvent}
      onFilterCategory={handleFilterCategory}
      onFilterKeyword={handleFilterKeyword}
      // 선택은 살아 있는데 화면에 보이는 행 목록에 없다 = 필터·검색·북마크로 잘려나갔거나
      // (딥링크로 해석된 손자처럼) 애초에 목록이 싣지 않는 사건이다. 트리 뷰가 있던 시절엔
      // 그 뷰에서만 행이 실제로 보여 예외가 하나 있었지만, 지면이 목록 하나가 되며 사라졌다.
      isOutOfScope={selectedEventId !== null && selectedIndex === -1}
      onResetFilters={handleResetAll}
      onClose={clearSelectedEvent}
      isBookmarked={selectedEventId ? bookmarks.has(selectedEventId) : false}
      onToggleBookmark={handleToggleBookmark}
      onEnterAnchorScope={enterAnchorScope}
      onOpenCountryModal={setModalCountry}
      onOpenPersonModal={setModalPersonId}
    />
  )


  // ===== 묶음 props (toolbar/modals) =====
  const toolbarProps = {
    searchInputRef,
    keywordInput,
    setKeywordInput,
    isSearchPending,
    selectedCategory,
    selectedSubtype,
    selectedCountry,
    selectedContinent,
    selectedCentury,
    selectedCenturyTo,
    showFlatView,
    dbCategories,
    availableCenturies,
    countries,
    historicalCountries,
    continents,
    // 트리거 라벨이 '알 수 없음'인 이유를 구분해 보여준다(검토 GAP-5).
    referenceState,
    onRetryReference: handleRetryReference,
    /**
     * 옵션 모집단을 참조 DB가 아니라 '내 데이터'로 만드는 건수(검토 IA-13 · IA-2).
     * 국가 축은 이 값으로 정렬까지 한다 — 첫 화면이 곧 이 카탈로그에 실재하는 국가다.
     */
    optionCounts,
    setShowCategoryModal,
    setShowCountryModal,
    setSelectedCentury,
    setSelectedCenturyTo,
    onSelectCategory: setSelectedCategory,
    onSelectSubtype: setSelectedSubtype,
    onSelectCountry: setSelectedCountry,
    onSelectContinent: setSelectedContinent,
    bookmarksOnly,
    toggleBookmarksOnly,
    /**
     * '최상위 사건만' 칩 — 배지는 앵커 수(자손 ≥ 1인 루트). 나머지가 '단독' 사건이다.
     * autoLoadAll이라 소진 후에는 정확하고, 소진 중에는 과소 표기될 수 있다.
     */
    anchorsOnly,
    toggleAnchorsOnly,
    anchorsCount: anchorRootCount,
    /**
     * 배지 수 — 저장된 id 수가 아니라 **로드된 사건과의 교집합**.
     * 저장값을 그대로 쓰면 삭제·이관된 사건이나 다른 계정의 북마크까지 세어
     * 목록(교집합만 렌더)과 숫자가 어긋난다(검토 CR-6).
     * autoLoadAll이라 소진 후에는 정확하고, 소진 중에는 과소 표기될 수 있다.
     */
    bookmarksCount: resolvableBookmarkCount,
    // 하위 사건 일괄 접기/펼치기(검토 CR-5) — 판정은 위 실측값이 한다.
    childrenCollapsed,
    hasCollapsibleChildren,
    collapsedBandCount: listGrouped
      ? collapsedYears.size + collapsedCenturies.size
      : 0,
    onExpandAllBands: handleExpandAllBands,
    onCollapseAllChildren: collapseAllChildren,
    onExpandAllChildren: expandAllChildren,
    onExportJson: handleExportJson,
    onOpenShortcutHelp: openShortcutHelp,
    viewMode,
    onChangeViewMode: handleChangeViewMode,
    onCreateEvent: handleCreateEvent,
    /**
     * ⚠️ 툴바가 렌더할 칩 **그 자체**를 넘긴다(검토 IA-17). 검색어 칩은 이미 제외돼
     * 있고 타임라인 축 칩은 합류돼 있다 — 툴바가 다시 걸러내면 숫자와 칩이 갈린다.
     */
    filterSummaryChips: barFilterChips,
    handleResetAll,
    /* 표시 설정(⋯) — **이제 한 벌뿐이다**. 예전엔 같은 노드를 보기 행(넓은 폭)과
       필터 바(≤900px)가 각각 만들고 미디어쿼리로 한쪽을 껐다. 보기 행이 사라졌다. */
    viewUtilities: (
      <CatalogViewUtilities
        showFlatView={showFlatView}
        onToggleFlatView={toggleShowFlatView}
        childrenCollapsed={childrenCollapsed}
        hasCollapsibleChildren={hasCollapsibleChildren}
        onCollapseAllChildren={collapseAllChildren}
        onExpandAllChildren={expandAllChildren}
        centuriesOnly={centuriesOnly}
        canToggleCenturiesOnly={
          listGrouped && !showFlatView && presentCenturies.length > 0
        }
        onToggleCenturiesOnly={toggleCenturiesOnly}
        onExportJson={handleExportJson}
        onOpenShortcutHelp={openShortcutHelp}
        onOpenDeletedEvents={() => setDeletedEventsOpen(true)}
        pageSize={pageSize}
        onPageSizeChange={handlePageSizeChange}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        onSortDirectionToggle={handleSortDirectionToggle}
        listDensity={listDensity}
        onChangeListDensity={changeListDensity}
        hiddenColumns={hiddenColumns}
        onToggleColumn={toggleColumn}
        onResetColumns={resetColumns}
        hiddenLeaderKinds={hiddenLeaderKinds}
        onToggleLeaderKind={toggleLeaderKind}
        showEraStrip={showEraStrip}
        onToggleEraStrip={toggleEraStrip}
        isTimelineView={viewMode === CATALOG_VIEW_MODES.TIMELINE}
      />
    ),
  }

  const entityFilterModalProps = {
    showCategoryModal,
    setShowCategoryModal,
    dbCategories,
    selectedCategory,
    setSelectedCategory,
    showCountryModal,
    setShowCountryModal,
    countries,
    historicalCountries,
    selectedCountry,
    setSelectedCountry,
    // 모달 대륙 사이드바를 페이지 대륙 필터와 같은 값으로 연다(검토 IA-9)
    selectedContinent,
    continents,
  }

  const overlayModalProps = {
    shortcutHelpOpen,
    closeShortcutHelp,
    showSummaryModal,
    setShowSummaryModal,
    summaryNode,
    onSelectNode: handleSelectFromTree,
  }

  const content = (
    <>
      {/* 집중(넓게) 보기에선 페이지 헤더를 접어 본문에 높이 양보 */}
      {/* 제목은 시각 층에서 제거하고 접근성 트리에만 남긴다 — 좌측 nav의 활성 탭
          '사건'이 같은 말을 이미 하고 있고, 이 27px는 스크롤해도 회수되지 않았다. */}
      <PageStyles.VisuallyHiddenPageTitle>
        {viewMode === CATALOG_VIEW_MODES.BOARD
          ? '사건 게시판'
          : viewMode === CATALOG_VIEW_MODES.GLOBE
            ? '사건 3D 지구본'
            : '사건 연대표'}
      </PageStyles.VisuallyHiddenPageTitle>

      <CatalogToolbar {...toolbarProps} />

      {scopedAnchorInfo && (
        <PageStyles.AnchorScopeBanner
          role="region"
          aria-label="상위 사건 조망 범위"
        >
          <PageStyles.AnchorScopeMain>
            <PageStyles.AnchorScopeBadge>
              <FiLayers size={11.5} aria-hidden="true" />
              <span>조망 중</span>
            </PageStyles.AnchorScopeBadge>
            <PageStyles.AnchorScopeTitle>
              {scopedAnchorInfo.title ?? '상위 사건 불러오는 중…'}
            </PageStyles.AnchorScopeTitle>
            {(scopedAnchorInfo.periodLabel ||
              scopedAnchorInfo.descendantCount > 0) && (
              <PageStyles.AnchorScopeMeta>
                {[
                  scopedAnchorInfo.periodLabel,
                  scopedAnchorInfo.descendantCount > 0
                    ? `하위 ${scopedAnchorInfo.descendantCount.toLocaleString()}건`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </PageStyles.AnchorScopeMeta>
            )}
          </PageStyles.AnchorScopeMain>
          <PageStyles.AnchorScopeActions>
            <PageStyles.AnchorScopeBtn
              type="button"
              onClick={() => selectAndRevealEvent(scopedAnchorInfo.id)}
            >
              상위 상세
            </PageStyles.AnchorScopeBtn>
            {scopedAnchorInfo.title && scopedAnchorInfo.domain && (
              <PageStyles.AnchorScopeBtn
                type="button"
                onClick={() =>
                  handleCreateChildEvent({
                    id: scopedAnchorInfo.id,
                    title: scopedAnchorInfo.title!,
                    domain: scopedAnchorInfo.domain!,
                  })
                }
              >
                <FiPlus size={12} aria-hidden="true" />
                <span>하위 사건 등록</span>
              </PageStyles.AnchorScopeBtn>
            )}
            <PageStyles.AnchorScopeExitBtn
              type="button"
              onClick={() => setAnchorId(null)}
            >
              <FiCornerLeftUp size={12} aria-hidden="true" />
              <span>전체 목록으로</span>
            </PageStyles.AnchorScopeExitBtn>
          </PageStyles.AnchorScopeActions>
        </PageStyles.AnchorScopeBanner>
      )}

      {/* 시대 띠 — 연대표 모드에서만 노출(현재 필터 결과와 동기화, 세기·연도 클릭 시 접힘 자동 해제) */}
      {viewMode === CATALOG_VIEW_MODES.TIMELINE &&
        showEraStrip &&
        eraStripEvents.length > 0 && (
          <EraStrip
            events={eraStripEvents}
            onHide={handleHideEraStripFromBar}
            collapsedCenturies={collapsedCenturies}
            onJumpToCentury={handleEraJumpToCentury}
            onJumpToYear={handleEraJumpToYear}
          />
        )}

      {isError && events.length === 0 ? (
        <PageStyles.ErrorBanner role="alert">
          <FiAlertTriangle size={32} aria-hidden="true" />
          <PageStyles.ErrorBannerTitle>
            사건을 불러오지 못했습니다
          </PageStyles.ErrorBannerTitle>
          <PageStyles.ErrorBannerDesc>
            네트워크 또는 서버 오류일 수 있습니다. 잠시 후 다시 시도해 주세요.
          </PageStyles.ErrorBannerDesc>
          <PageStyles.ErrorRetryButton
            type="button"
            onClick={() => refetchEvents()}
          >
            <FiRefreshCw size={14} aria-hidden="true" />
            다시 시도
          </PageStyles.ErrorRetryButton>
        </PageStyles.ErrorBanner>
      ) : (
        <Layout.CatalogSplit $hasSelection={drawerMounted}>
          <PageStyles.ActiveContent>{activeSlot}</PageStyles.ActiveContent>
          <PageStyles.DrawerAnnouncer role="status" aria-live="polite">
            {drawerAnnouncement}
          </PageStyles.DrawerAnnouncer>
          {drawerMounted && (
            <CatalogDetailDrawer
              open={drawerOpen}
              contentKey={selectedEventId}
              onClose={clearSelectedEvent}
              suspendFocusTrap={anyOverlayOpen}
              onPrev={onDrawerPrev}
              onNext={onDrawerNext}
              title={
                showMissingEvent
                  ? '사건을 찾을 수 없습니다'
                  : (selectedEvent?.title ?? selectedNode?.title ?? null)
              }
            >
              {detailPanelSlot}
            </CatalogDetailDrawer>
          )}
        </Layout.CatalogSplit>
      )}
    </>
  )

  return (
    <>
      <Layout.PageScene>
        {/* 폭 상한 없음 — 앱 전체가 화면 전체 폭(2026-09-26 사용자 결정). 좌우 거터의 유일한
            소유자는 PageWrapper의 padding clamp이고, 늘어난 가로 픽셀 흡수는 행 격자의 열
            사다리가 한다(theme.ts LIST_STEPS). 여기에 캡을 되살리지 말 것. */}
        <Layout.PageWrapper>{content}</Layout.PageWrapper>
      </Layout.PageScene>

      {/* 모바일 우하단 FAB */}
      <Layout.CreateEventFab
        type="button"
        aria-label="새 사건 등록"
        onClick={handleCreateEvent}
      >
        <FiPlus size={24} aria-hidden="true" />
      </Layout.CreateEventFab>

      <CatalogEntityFilterModals {...entityFilterModalProps} />
      <CatalogOverlayModals {...overlayModalProps} />

      <PersonInlineModal
        personId={modalPersonId}
        onClose={closePersonModal}
        onEdit={(personId) => {
          closePersonModal()
          navigate(pathKeys.personsTimelineDetail(personId))
        }}
      />

      <CountryInlineModal
        target={modalCountry}
        onClose={closeCountryModal}
        onSwitch={setModalCountry}
      />

      <EventRegisterModal
        isOpen={createModalOpen}
        onClose={() => {
          setCreateParentPreset(null)
          closeCreateModal()
        }}
        onDirtyChange={onCreateFormDirtyChange}
        initialParent={
          createParentPreset ??
          (anchorId && eventByIdMap.get(anchorId)
            ? {
                id: anchorId,
                title: eventByIdMap.get(anchorId)!.title,
                domain: eventByIdMap.get(anchorId)!.domain,
              }
            : undefined)
        }
        initialDomain={selectedCategory !== FILTER_ALL ? selectedCategory : undefined}
        initialEventType={selectedSubtype !== FILTER_ALL ? selectedSubtype : undefined}
        initialCountries={
          selectedCountry !== FILTER_ALL
            ? countries.some((country) => country.id === selectedCountry)
              ? [{ countryId: selectedCountry, role: 'PARTICIPANT' }]
              : historicalCountries.some((country) => country.id === selectedCountry)
                ? [{ historicalCountryId: selectedCountry, role: 'PARTICIPANT' }]
                : undefined
            : undefined
        }
      />

      <DeletedEventsModal
        isOpen={deletedEventsOpen}
        onClose={() => setDeletedEventsOpen(false)}
        onPermanentDelete={(deletedId) => {
          removeBookmark(deletedId)
          removeRecentEvent(deletedId)
        }}
      />
    </>
  )
}

/**
 * 라우트 진입점 — 맨 `/events`로 **들어올 때만** 마지막 설정으로 되돌린다.
 *
 * ⚠️ 라우트 loader에서 하면 안 된다(처음엔 그렇게 했다). loader는 **같은 페이지 안의 URL
 * 변경마다** 다시 돌아서, 마지막 남은 필터 하나를 풀어 쿼리가 비는 순간 '방금 들어왔다'로
 * 오판해 저장된 쿼리(= 방금 푼 그 필터)로 되돌렸다 — 마지막 필터를 절대 못 푸는 상태.
 * 또한 `restoreTo`를 마운트 후에도 계속 들고 있으면, 복원 뒤 사용자가 검색어나 마지막
 * 필터를 지워 `location.search`가 다시 빈 문자열이 되는 순간 `<Navigate>`가 재발동해
 * 지운 검색어가 그대로 되살아난다. 첫 복원(또는 페이지 본문 진입) 즉시 소진한다.
 */
export const EventsCatalogRoute: React.FC = () => {
  const location = useLocation()
  const [restoreTo, setRestoreTo] = useState(() =>
    location.search ? null : readCatalogQuery(),
  )
  const hasEnteredPageRef = useRef(false)
  useEffect(() => {
    if (restoreTo && location.search) {
      setRestoreTo(null)
    }
  }, [restoreTo, location.search])
  if (restoreTo && !hasEnteredPageRef.current && !location.search) {
    return (
      <Navigate
        to={{ pathname: location.pathname, search: `?${restoreTo}` }}
        replace
      />
    )
  }
  hasEnteredPageRef.current = true
  return <EventsCatalogPage />
}

export default EventsCatalogPage
