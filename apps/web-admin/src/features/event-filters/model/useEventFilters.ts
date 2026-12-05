/**
 * Event Filters Feature - Filter Logic Hook
 * FSD: features/event-filters/model
 */
import { useEffect, useMemo, useState } from 'react'

import type { CenturyFilter, FilterChip } from '@/entities/event/model'
// 값(런타임) import는 배럴이 아니라 types 모듈에서 직접 — 배럴은 useEvents → api.service를
// 끌고 오고 그 안의 `import.meta`가 jest(ts-jest CJS) 컴파일을 막는다.
import { CENTURY_UNKNOWN } from '@/entities/event/model/types'
// 값 import는 배럴이 아니라 개별 모듈에서 직접 — features/event-hierarchy 배럴은
// useEventHierarchy(react 훅)를 끌고 오고, 이 훅의 spec은 그걸 필요로 하지 않는다.
import {
  getEventDescendantCount,
  isCollectionEvent,
} from '@/features/event-hierarchy/model/event-kind'
import {
  isRenderRoot,
  isTreeRoot,
} from '@/features/event-hierarchy/model/root-event'
import {
  FILTER_ALL,
  SORT_OPTIONS,
  type SortOption,
} from '@/features/event-list/lib'
import type { ContinentResponseDto } from '@/shared/api/continents'
import type { CountryResponseDto } from '@/shared/api/countries'
import type { EventDomainOption } from '@/entities/event/model/event-domain'
import type { HistoricalCountryResponseDto } from '@/shared/api/historical-countries'
import { dateSortKey, isoYearSpan } from '@/shared/lib/iso-date'

import type { HistoricalEvent } from '../../../pages/events/create/events.types'
import { formatCenturyLabel } from '../../../pages/events/utils/events.utils'

import {
  buildKeywordHaystack,
  matchesAllFilterAxes,
  subtypeFilterLabel,
  type FilterAxisContext,
} from './axis-predicates'
import { listEventCenturies } from './century-span'
import {
  buildFilterOptionCounts,
  type FilterOptionCounts,
} from './option-facets'
import {
  READY_REFERENCE_STATE,
  resolveFilterValueLabel,
  type FilterReferenceState,
} from './reference-label'

/**
 * 마운트 시 필터 상태의 **시드**(검토 URL-5).
 *
 * URL이 이 페이지의 상태 저장소인데 이 훅의 7개 축은 항상 기본값으로 시작했다.
 * 그래서 마운트 첫 커밋에서 상태→URL effect가 *아직 반영 전인* 기본값으로 URL을
 * 덮어써 딥링크 필터를 지웠다가 다음 커밋에 복구했다. 페이지가 URL 파서로 만든
 * 값을 여기로 넘기면 첫 커밋부터 `state === URL`이 된다.
 *
 * ⚠️ `useState` initializer에만 쓰이므로 **첫 렌더 이후 변경은 무시**된다.
 * 마운트 후의 URL 변화는 `useCatalogUrlSync`의 URL→state effect가 담당한다.
 */
export interface EventFilterInitialState {
  selectedCategory?: string
  /** 세부 분야 키 · SUBTYPE_NONE */
  selectedSubtype?: string
  selectedCountry?: string
  selectedContinent?: string
  selectedCentury?: CenturyFilter
  /** 세기 범위의 끝 세기 — 시작 세기보다 늦을 때만 쓰인다 */
  selectedCenturyTo?: number | null
  keyword?: string
  sortBy?: SortOption
  sortDirection?: 'asc' | 'desc'
  showFlatView?: boolean
}

/** 북마크 축 — 다른 필터와 같은 레인에 합류시키기 위한 입력(검토 IA-7/DATA-10) */
export interface EventFilterOptions {
  /** '북마크만' 모드 */
  bookmarksOnly?: boolean
  /**
   * '최상위(앵커) 사건만' 모드 — 자손이 있는 루트만 남긴다.
   *
   * ⚠️ 북마크와 달리 **축 술어(`matchesEvent`)에 넣지 않는다.** 술어에 넣으면 평탄화가
   * 자식에도 같은 판정을 적용해, 앵커를 펼쳤을 때 정작 하위 사건이 전부 사라진다
   * (자식은 대부분 자손 0이라 앵커가 아니다). 루트 선별 단계에서만 거른다.
   */
  anchorsOnly?: boolean
  /**
   * 앵커 스코프 — 이 사건과 그 자손으로 **모수 자체를 좁힌다**.
   *
   * ⚠️ 자동 펼침이 아니라 모수 축소여야 한다. 펼침으로 구현하면 useEventHierarchy의
   * 펼침 래치와 싸우고(사용자가 접으면 다시 열리거나 그 반대), 화면 밖 165건이 여전히
   * 모수에 남아 헤더 숫자·필터 옵션 건수가 앵커 밖을 센다.
   *
   * 앵커 자신이 상위를 가진 사건이어도 이 화면에서는 최상위로 그려진다 —
   * `isTreeRoot`로 걸러 버리면 비루트 앵커 진입 시 **화면이 통째로 빈다**(검토 K4).
   */
  scopeAnchorId?: string | null
  /** 북마크된 사건 id 집합(브라우저 로컬) */
  bookmarks?: ReadonlySet<string>
  /**
   * 기간 축 — 즉위 말풍선의 '이 기간의 사건만 보기'. 상태는 페이지(URL)가 소유하고
   * 여기서는 술어·칩에만 합류시킨다(북마크와 같은 방식).
   */
  period?: { from: number; to: number; label: string } | null
  onClearPeriod?: () => void
  /** 정기 시리즈 축 — 목록의 시리즈 배지 클릭 시 해당 시리즈 전 회차만 보기 */
  series?: { id: string; label: string } | null
  onClearSeries?: () => void
  /**
   * 검색어 입력창이 디바운스로 분리된 호출부(카탈로그 페이지)에서
   * 검색어 칩·필터 초기화 시 입력창 상태도 함께 비우기 위한 콜백.
   */
  onClearKeyword?: () => void
  /** URL에서 읽어 온 초기 필터 값 — 첫 렌더에만 적용 */
  initial?: EventFilterInitialState
  /**
   * 참조 데이터(카테고리·국가·대륙) 로드 상태 — 칩 라벨의 폴백 문구를 원인별로
   * 가르는 데 쓴다(검토 GAP-5). 미전달 시 전부 'ready'로 본다.
   */
  referenceState?: FilterReferenceState
}

/**
 * countries / historicalCountries는 `filterSummaryChips`의 국가명 lookup에 사용.
 * 미전달 시 events에서 fallback으로 찾으나 비용이 N(events) — 가능하면 전달 권장.
 * historicalCountries는 추가로 **국가 브리지 역인덱스**(현대 → 연결 역사국가)의 원천이다.
 *
 * continents는 (1) 칩 라벨 lookup (2) 대륙 필터 시 country.id → continentId 조인용.
 * 역사적 국가는 continentId가 없어 v1에서는 대륙 필터 활성 시 제외된다.
 */
export const useEventFilters = (
  events: HistoricalEvent[],
  dbCategories: EventDomainOption[],
  countries: CountryResponseDto[] = [],
  historicalCountries: HistoricalCountryResponseDto[] = [],
  continents: ContinentResponseDto[] = [],
  options: EventFilterOptions = {},
) => {
  /**
   * 북마크는 **다른 축과 같은 술어 레인**에 있다(검토 IA-7/DATA-10).
   *
   * 예전엔 평탄화가 끝난 뒤 행 단위로 걸렀다. 그래서 '하위 접기' + '북마크만'을
   * 겹치면 북마크한 자식은 접힘으로 잘리는데 그 자식을 펼칠 부모 행은 북마크 필터에
   * 이미 사라져 **되살릴 셰브론이 화면에 없었고**, 부모 없이 남은 자식은 depth만 남은
   * 고아 행이 됐다. 술어에 넣으면 평탄화가 '매칭 자손을 가진 부모'를 문맥 행으로
   * 남겨 두 증상이 함께 사라진다.
   */
  const {
    bookmarksOnly = false,
    anchorsOnly = false,
    scopeAnchorId = null,
    bookmarks,
    initial,
    referenceState = READY_REFERENCE_STATE,
    period = null,
    onClearPeriod,
    series = null,
    onClearSeries,
    onClearKeyword,
  } = options
  const periodFrom = period?.from ?? null
  const periodTo = period?.to ?? null
  const activeSeriesId = series?.id ?? null
  /**
   * 북마크만 모드가 아닐 때는 `bookmarks` 참조 변화를 술어 deps에서 끊는다 —
   * 아니면 북마크 토글 한 번이 `matchesEvent` → 트리 전체 재평탄화를 유발한다.
   */
  const bookmarkGate = bookmarksOnly ? (bookmarks ?? null) : null
  // ===== 필터 상태 =====
  // 초기값은 URL 시드(`initial`) → 없으면 기본값. lazy initializer라 첫 렌더에만 읽는다.
  const [selectedCategory, setSelectedCategory] = useState<
    typeof FILTER_ALL | string
  >(() => initial?.selectedCategory ?? FILTER_ALL)
  /** 세부 분야 — 분야와 독립 축(군사 › 조약도 걸린다). 값은 세부 키 · SUBTYPE_NONE · FILTER_ALL */
  const [selectedSubtype, setSelectedSubtype] = useState<
    typeof FILTER_ALL | string
  >(() => initial?.selectedSubtype ?? FILTER_ALL)
  const [keyword, setKeyword] = useState(() => initial?.keyword ?? '')
  const [sortBy, setSortBy] = useState<SortOption>(
    () => initial?.sortBy ?? SORT_OPTIONS.RECENT,
  )
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(
    () => initial?.sortDirection ?? 'desc',
  )
  const [selectedCentury, setSelectedCentury] = useState<CenturyFilter>(
    () => initial?.selectedCentury ?? FILTER_ALL,
  )
  const [rawCenturyTo, setSelectedCenturyTo] = useState<number | null>(
    () => initial?.selectedCenturyTo ?? null,
  )
  /**
   * 세기 범위의 끝 — 시작이 숫자 세기이고 끝이 그보다 늦을 때만 유효하다.
   * 시작을 '전체'·'연도 미상'으로 바꾸거나 끝보다 늦은 세기로 바꾸면 범위는 저절로 풀린다
   * (끝 값을 따로 지우지 않아도 술어·칩·URL이 모두 이 파생값만 보므로 어긋날 수 없다).
   */
  const selectedCenturyTo =
    typeof selectedCentury === 'number' &&
    rawCenturyTo != null &&
    rawCenturyTo > selectedCentury
      ? rawCenturyTo
      : null
  // 무효가 된 끝 값은 바로 비운다 — 남겨 두면 시작을 다시 이른 세기로 돌렸을 때 옛 범위가 되살아난다
  useEffect(() => {
    if (rawCenturyTo != null && selectedCenturyTo == null) setSelectedCenturyTo(null)
  }, [rawCenturyTo, selectedCenturyTo])
  const [selectedCountry, setSelectedCountry] = useState<
    typeof FILTER_ALL | string
  >(() => initial?.selectedCountry ?? FILTER_ALL)
  const [selectedContinent, setSelectedContinent] = useState<
    typeof FILTER_ALL | string
  >(() => initial?.selectedContinent ?? FILTER_ALL)
  const [showFlatView, setShowFlatView] = useState(
    () => initial?.showFlatView ?? false,
  )

  /**
   * country.id → continentId lookup. 대륙 필터를 cheap하게 적용하기 위해
   * countries 참조 데이터에서 한 번만 빌드. 미해결(대륙 없음/null) 국가는 키 부재.
   */
  const countryContinentMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const country of countries) {
      if (country.continentId) map.set(country.id, country.continentId)
    }
    return map
  }, [countries])

  /**
   * 현대 국가 id → 브리지로 연결된 역사국가 id 집합 (검토 DATA-4/IA-3).
   *
   * 서버 `GET /events`는 국가 필터에 브리지 계보를 합류시키는데(대한민국 → 조선,
   * `country-scope.util.ts`) 카탈로그 술어는 id 정확 일치라, 같은 '대한민국'을 골라도
   * 국가 상세와 카탈로그가 다른 집합을 냈다(실측 델타: 독일 76·러시아 65·오스트리아 48건).
   * 사용자는 그걸 항상 "카탈로그가 사건을 누락한다"로 읽는다.
   *
   * 즉시안은 이 역인덱스다 — `GET /historical-countries`가 이미
   * `parentModernCountryIds`를 실어 보내므로(controller가 `modernConnections`를 매핑)
   * 추가 왕복도 페이로드 증가도 0이다. 정본은 서버 위임(보류 `PERF-1`).
   *
   * ⚠️ 방향은 **현대 → 역사** 한쪽뿐이다. 서버도 역사국가 id로 필터할 땐 확장하지
   * 않으므로(브리지 조회가 빈 배열) 여기서도 역방향을 만들지 않는다.
   */
  const linkedHistoricalIdsByModernId = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const historical of historicalCountries) {
      for (const modernId of historical.parentModernCountryIds ?? []) {
        const linked = map.get(modernId)
        if (linked) linked.add(historical.id)
        else map.set(modernId, new Set([historical.id]))
      }
    }
    return map
  }, [historicalCountries])

  // ===== 사용 가능한 필터 옵션 =====
  /**
   * 세기 옵션 — 술어와 **같은 헬퍼**로 파생한다. 시작·끝 두 점만 넣던 시절엔
   * 3~7세기 사건이 4·5·6세기 옵션을 만들지 않아, 그 세기를 고를 방법 자체가 없었다.
   */
  const availableCenturies = useMemo(() => {
    const centuries = new Set<number>()
    events.forEach((event) => {
      for (const century of listEventCenturies(event)) centuries.add(century)
    })
    return Array.from(centuries).sort(
      (centuryA, centuryB) => centuryA - centuryB,
    )
  }, [events])

  // ===== 필터링된 이벤트 =====
  const trimmedKeyword = keyword.trim()
  const normalizedKeyword = trimmedKeyword.toLowerCase()

  /**
   * 사건 id → **소문자 검색 건초더미**(검토 PERF-5).
   *
   * 예전엔 술어가 호출될 때마다 `title.toLowerCase()`·`description.toLowerCase()` …로
   * 새 문자열을 4벌씩 만들었다. 술어는 한 사건에 대해 여러 번 불리므로(루트 선별 →
   * 평탄화 → 숨김 자식 카운트) 검색어가 걸린 상태의 조작 한 번이 수천~수만 회의
   * 문자열 복사를 유발했다. 소문자화는 **events에만 의존**하니 여기서 한 번만 한다.
   *
   * ⚠️ 필드 경계는 `\n`으로 구분한다. 그냥 이어 붙이면 제목 끝 + 설명 시작을 가로지르는
   * 가짜 매치가 난다(텍스트 입력엔 개행을 넣을 수 없으므로 구분자로 안전하다).
   */
  const searchHaystackById = useMemo(() => {
    const map = new Map<string, string>()
    for (const event of events) {
      map.set(event.id, buildKeywordHaystack(event))
    }
    return map
  }, [events])

  /**
   * parentEventId → 직계 자식 맵. events에만 의존하므로 필터(카테고리·키워드·세기)
   * 변경 시 재구축되지 않도록 filteredEvents에서 분리한다.
   */
  const childrenByParent = useMemo(() => {
    const map = new Map<string, HistoricalEvent[]>()
    for (const event of events) {
      if (!event.parentEventId) continue
      const siblings = map.get(event.parentEventId)
      if (siblings) siblings.push(event)
      else map.set(event.parentEventId, [event])
    }
    return map
  }, [events])

  /**
   * 앵커 스코프 id 집합 — 앵커 자신 + 모든 자손.
   *
   * `childrenByParent`(평면 배열 기반)로 걷는다 — `hierarchy` 노드는 응답 깊이 캡에
   * 묶여 있지만 평면 배열에는 로드된 사건이 전부 들어 있어 더 깊이 간다.
   * `seen`은 순환 방어 — 데이터에 순환이 없다는 감사 결과와 무관하게, 여기서 무한
   * 루프가 나면 탭이 죽는다.
   */
  const scopeIds = useMemo(() => {
    if (!scopeAnchorId) return null
    const ids = new Set<string>()
    const stack = [scopeAnchorId]
    while (stack.length > 0) {
      const currentId = stack.pop() as string
      if (ids.has(currentId)) continue
      ids.add(currentId)
      for (const child of childrenByParent.get(currentId) ?? []) {
        stack.push(child.id)
      }
    }
    return ids
  }, [scopeAnchorId, childrenByParent])

  /**
   * 내용을 좁히는 필터가 하나라도 걸려 있는가.
   * (정렬·계층 토글은 '표시 옵션'이라 여기 포함하지 않는다.)
   *
   * 이 플래그가 false면 평탄화 단계는 자식 필터링을 건너뛴다 — 불필요한 술어
   * 호출을 없애고, "필터가 없는데 자식이 사라지는" 상황도 원천 차단한다.
   *
   * 북마크도 여기 포함된다 — 내용을 좁히는 축이므로 다른 5축과 같은 취급을 받아야
   * 평탄화가 문맥 부모를 남긴다(검토 IA-7/DATA-10).
   */
  const hasNarrowingFilters =
    selectedCategory !== FILTER_ALL ||
    selectedSubtype !== FILTER_ALL ||
    selectedCountry !== FILTER_ALL ||
    selectedContinent !== FILTER_ALL ||
    selectedCentury !== FILTER_ALL ||
    normalizedKeyword.length > 0 ||
    bookmarksOnly ||
    periodFrom !== null ||
    activeSeriesId !== null

  /**
   * 축 술어가 읽는 값 묶음 — `matchesEvent`와 옵션 건수(facet)가 **같은 객체**를 본다.
   *
   * 이 한 겹이 없으면 "옵션 우측 숫자"와 "실제 결과"가 서로 다른 술어에서 나오게 되고,
   * 그건 사용자에게 거짓말하는 카운트다(검토 IA-13).
   */
  const axisContext = useMemo<FilterAxisContext>(
    () => ({
      selectedCategory,
      selectedSubtype,
      selectedCountry,
      selectedContinent,
      selectedCentury,
      selectedCenturyTo,
      normalizedKeyword,
      bookmarkGate,
      countryContinentMap,
      linkedHistoricalIdsByModernId,
      searchHaystackById,
      periodRange:
        periodFrom !== null && periodTo !== null
          ? { from: periodFrom, to: periodTo }
          : null,
      seriesId: activeSeriesId,
    }),
    [
      periodFrom,
      periodTo,
      activeSeriesId,
      selectedCategory,
      selectedSubtype,
      selectedCountry,
      selectedContinent,
      selectedCentury,
      selectedCenturyTo,
      normalizedKeyword,
      bookmarkGate,
      countryContinentMap,
      linkedHistoricalIdsByModernId,
      searchHaystackById,
    ],
  )

  /**
   * 단일 사건이 현재 필터를 모두 만족하는가 — 루트·자식 공통 술어.
   *
   * 평탄화 단계(useEventHierarchy)에도 넘겨 **자식에까지 필터를 적용**한다.
   * 예전엔 이 술어가 루트 선별에만 쓰이고 자식은 무필터로 전개돼, '전쟁'으로
   * 필터해도 매칭된 부모 밑의 '외교' 자식이 그대로 섞여 나왔다(검토 TF-8/DATA-6).
   */
  const matchesEvent = useMemo(() => {
    /**
     * 술어 결과 캐시 — **소비처 전체가 공유한다**(검토 PERF-5).
     *
     * 한 사건은 ⑴ 루트 선별(`filteredEvents`) ⑵ 평탄화의 노드 판정 ⑶ 부모의 '숨긴 자식'
     * 카운트에서 각각 평가된다. 예전엔 캐시가 평탄화 훅 안에만 있어 ⑴과 ⑵·⑶이 서로의
     * 결과를 못 봤고, 같은 사건을 두 벌로 계산했다.
     *
     * ⚠️ 캐시 수명 = 이 memo의 수명이다. dep인 `axisContext`가 **모든 필터 축 +
     * 북마크 게이트 + 건초더미(=events)**를 덮으므로, 축이 하나라도 바뀌면 캐시째
     * 버려진다. 새 축을 술어에 추가하면 반드시 `axisContext`에도 넣을 것.
     */
    const cache = new Map<string, boolean>()

    /**
     * 판정 자체는 `axis-predicates.ts`가 한다 — 옵션 건수(facet)·drop-one-out이
     * **같은 함수**를 쓰기 위해서다. 여기 남는 건 캐시 한 겹뿐이다.
     */
    const matches = (event: HistoricalEvent): boolean => {
      const cached = cache.get(event.id)
      if (cached !== undefined) return cached
      const result = matchesAllFilterAxes(event, axisContext)
      cache.set(event.id, result)
      return result
    }
    return matches
  }, [axisContext])

  const filteredEvents = useMemo(() => {
    /**
     * 자식 사건도 검색·필터 대상에 포함 — 자식만 매칭돼도 그 *루트*를 결과에 남긴다.
     * (이전엔 부모만 평가해, 자식 제목으로 검색하면 그 사건이 통째로 사라졌다. 자식은
     *  루트 펼침으로 도달하므로 루트를 살리면 계층에서 자연히 노출됨.)
     * 출력은 여전히 루트만 — downstream(hierarchy/flatten)이 의존하는 계약을 유지.
     */
    const matchesSelfOrDescendant = (event: HistoricalEvent): boolean => {
      if (matchesEvent(event)) return true
      const kids = childrenByParent.get(event.id)
      return kids ? kids.some(matchesSelfOrDescendant) : false
    }

    /**
     * 루트 판정은 두 술어로 갈린다(검토 K4):
     *  · 전역 모수  — `isTreeRoot`(서버 ROOT_EVENT_WHERE의 미러)
     *  · 앵커 스코프 — `isRenderRoot`(부모가 모수 밖이면 이 화면의 최상위)
     * 앵커 스코프에서 `isTreeRoot`를 쓰면 비루트 앵커 진입 시 0행이 된다.
     */
    const roots = scopeIds
      ? events.filter(
          (event) => scopeIds.has(event.id) && isRenderRoot(event, scopeIds),
        )
      : events.filter(isTreeRoot)
    // 앵커 축은 루트 선별 단계 전용 — 자식엔 적용되지 않는다(적용하면 펼쳐도 자식이 없다).
    // 스코프 안에서는 의미가 없으므로(모수가 이미 한 앵커) 적용하지 않는다.
    const scoped = anchorsOnly && !scopeIds ? roots.filter(isCollectionEvent) : roots
    return scoped.filter(matchesSelfOrDescendant)
  }, [events, childrenByParent, matchesEvent, anchorsOnly, scopeIds])

  /**
   * ===== 옵션 건수 + drop-one-out (검토 IA-13 · IA-12 · IA-2) =====
   *
   * "이 옵션을 고르면 몇 건" / "이 축을 풀면 몇 건". 필터 바의 **옵션 모집단 규약을
   * 통일**하는 값이다 — 예전엔 세기만 로드된 사건에서 파생되고 나머지 3축은 참조 DB를
   * 통째로 뱉어, 한 필터 바 안에서 축마다 다른 규약이 돌고 있었다.
   *
   * `scopeIds`(`?anchor=`) 또는 `anchorsOnly`(`?anchors=1`)가 켜져 있으면,
   * 실제 목록 모수와 동일하게 범위 내 사건(또는 최상위 묶음 사건과 그 자손)으로 먼저 제한한 뒤
   * 옵션 건수를 집계한다.
   */
  const scopedEventsForCounts = useMemo(() => {
    if (scopeIds) {
      return events.filter((event) => scopeIds.has(event.id))
    }
    if (!anchorsOnly) {
      return events
    }
    const anchorSubtreeIds = new Set<string>()
    const stack: string[] = []
    for (const event of events) {
      if (isTreeRoot(event) && isCollectionEvent(event)) {
        stack.push(event.id)
      }
    }
    while (stack.length > 0) {
      const currentId = stack.pop() as string
      if (anchorSubtreeIds.has(currentId)) continue
      anchorSubtreeIds.add(currentId)
      for (const child of childrenByParent.get(currentId) ?? []) {
        stack.push(child.id)
      }
    }
    return events.filter((event) => anchorSubtreeIds.has(event.id))
  }, [events, scopeIds, anchorsOnly, childrenByParent])

  const optionCounts = useMemo<FilterOptionCounts>(
    () => buildFilterOptionCounts(scopedEventsForCounts, axisContext),
    [scopedEventsForCounts, axisContext],
  )

  // ===== 이벤트 정렬 =====
  const sortedEvents = useMemo(() => {
    const eventsCopy = [...filteredEvents]

    // BC(음수 연도)·미상 날짜를 안정 정렬하기 위해 네이티브 Date 대신 정수 키를 쓴다.
    // 미상(키 null)은 항상 맨 끝(NEGATIVE_INFINITY)로 보내 NaN 비교의 무작위성을 제거.
    const startKey = (e: HistoricalEvent) =>
      dateSortKey(e.startDate) ?? Number.NEGATIVE_INFINITY

    const sorted = eventsCopy.sort((eventA, eventB) => {
      let comparison = 0

      switch (sortBy) {
        case 'duration':
          // stats.durationInYears는 transformer가 항상 0으로 채워 무의미 →
          // start~end 연 단위 기간으로 직접 계산(BC 지원).
          comparison =
            isoYearSpan(eventA.startDate, eventA.endDate) -
            isoYearSpan(eventB.startDate, eventB.endDate)
          break
        case 'created': {
          // 등록 시각 — 값이 없으면 가장 오래된 것으로 취급해 뒤로 민다.
          const createdKey = (event: HistoricalEvent) => {
            const raw = (event as { createdAt?: string | null }).createdAt
            const time = raw ? Date.parse(raw) : NaN
            return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time
          }
          comparison = createdKey(eventA) - createdKey(eventB)
          break
        }
        case 'descendants': {
          /**
           * 하위 많은 순 — 자손 수가 같으면 시간축으로 내려가 안정 정렬을 만든다.
           * (같은 값끼리 `sort`가 순서를 흔들면 목록이 렌더마다 미세하게 뒤바뀐다.)
           */
          comparison =
            getEventDescendantCount(eventA) - getEventDescendantCount(eventB)
          if (comparison === 0) comparison = startKey(eventA) - startKey(eventB)
          break
        }
        case 'recent':
        default:
          comparison = startKey(eventA) - startKey(eventB)
          break
      }

      return sortDirection === 'asc' ? comparison : -comparison
    })

    return sorted
  }, [filteredEvents, sortBy, sortDirection])

  // ===== 필터 칩 생성 =====
  /**
   * 칩 라벨 — 국가명 lookup은 reference data(countries / historicalCountries)에서
   * O(N_country)로 한 번. 이전엔 events 풀스캔(N_events × M_relatedCountries)이라
   * 사건이 늘면 비례해서 무거워졌고, useMemo도 안 걸려 매 렌더 반복됨.
   */
  const filterSummaryChips = useMemo<FilterChip[]>(() => {
    const chips: FilterChip[] = []

    if (selectedCategory !== FILTER_ALL) {
      /**
       * 폴백 문구는 **트리거와 같은 함수**가 만든다(검토 URL-1/IA-16/DATA-17).
       * 로딩 중('불러오는 중')·조회 실패('이름 조회 실패')·미해결('알 수 없음')을
       * 구분하지 않으면, 정상 딥링크의 로딩 구간이 '깨진 필터'처럼 보인다(GAP-5).
       */
      const name = resolveFilterValueLabel(
        dbCategories.find((cat) => cat.id === selectedCategory)?.name,
        referenceState.category,
      )
      chips.push({
        key: 'category',
        label: `분야 · ${name}`,
        onClear: () => setSelectedCategory(FILTER_ALL),
      })
    }

    if (selectedSubtype !== FILTER_ALL) {
      chips.push({
        key: 'subtype',
        label: `세부 · ${subtypeFilterLabel(selectedSubtype)}`,
        onClear: () => setSelectedSubtype(FILTER_ALL),
      })
    }

    if (selectedCountry !== FILTER_ALL) {
      const modern = countries.find(
        (country) => country.id === selectedCountry,
      )
      const historical = !modern
        ? historicalCountries.find((country) => country.id === selectedCountry)
        : undefined
      const name = resolveFilterValueLabel(
        modern?.name ?? historical?.name,
        referenceState.country,
      )
      /**
       * 브리지가 실제로 결과를 넓히고 있으면 칩이 그 사실을 말한다 —
       * '대한민국'만 적어 두면 조선 시대 사건이 왜 나오는지 설명이 없다(검토 DATA-4/IA-3).
       */
      const linkedCount =
        linkedHistoricalIdsByModernId.get(selectedCountry)?.size ?? 0
      chips.push({
        key: 'country',
        label:
          linkedCount > 0
            ? `국가 · ${name}(연결 역사국가 포함)`
            : `국가 · ${name}`,
        onClear: () => setSelectedCountry(FILTER_ALL),
      })
    }

    if (selectedContinent !== FILTER_ALL) {
      const name = resolveFilterValueLabel(
        continents.find((continent) => continent.id === selectedContinent)
          ?.name,
        referenceState.continent,
      )
      chips.push({
        key: 'continent',
        label: `대륙 · ${name}`,
        onClear: () => setSelectedContinent(FILTER_ALL),
      })
    }

    if (selectedCentury !== FILTER_ALL) {
      chips.push({
        key: 'century',
        label: `세기 · ${
          selectedCentury === CENTURY_UNKNOWN
            ? '연도 미상'
            : selectedCenturyTo != null
              ? `${formatCenturyLabel(selectedCentury)} ~ ${formatCenturyLabel(selectedCenturyTo)}`
              : formatCenturyLabel(selectedCentury)
        }`,
        onClear: () => {
          setSelectedCentury(FILTER_ALL)
          setSelectedCenturyTo(null)
        },
      })
    }

    if (trimmedKeyword.length > 0) {
      chips.push({
        key: 'keyword',
        label: `검색어 · ${trimmedKeyword}`,
        onClear: () => {
          setKeyword('')
          onClearKeyword?.()
        },
      })
    }

    if (period && onClearPeriod) {
      chips.push({
        key: 'period',
        label: `기간 · ${period.label}`,
        onClear: onClearPeriod,
      })
    }

    if (series && onClearSeries) {
      chips.push({
        key: 'series',
        label: `시리즈 · ${series.label}`,
        onClear: onClearSeries,
      })
    }

    return chips
  }, [
    period,
    onClearPeriod,
    series,
    onClearSeries,
    onClearKeyword,
    selectedCategory,
    selectedSubtype,
    selectedCountry,
    selectedContinent,
    selectedCentury,
    selectedCenturyTo,
    trimmedKeyword,
    dbCategories,
    countries,
    historicalCountries,
    continents,
    linkedHistoricalIdsByModernId,
    referenceState,
  ])

  const hasActiveFilters = filterSummaryChips.length > 0

  /**
   * ===== 필터 초기화 — **좁히는 축만** (검토 URL-7) =====
   *
   * 예전엔 여기서 정렬(`sortBy`·`sortDirection`)까지 되돌렸다. 같은 파일의
   * `hasNarrowingFilters`가 "정렬·계층 토글은 '표시 옵션'이라 포함하지 않는다"고
   * 선언해 놓고, 초기화만 그 선언을 어겼다 — 사용자는 '기간순 오름차순'으로 훑던
   * 중에 필터 하나를 풀려다 정렬까지 잃었고, 그 사실은 어디에도 고지되지 않았다.
   *
   * 이 함수의 범위는 `hasNarrowingFilters`의 정의와 **정확히 같다**(북마크·타임라인
   * 축·밴드 접힘은 이 훅 밖의 상태라 페이지의 `handleResetAll`이 잇는다).
   * 새 축을 추가하면 두 곳을 함께 고칠 것.
   */
  const handleResetFilters = () => {
    setSelectedCategory(FILTER_ALL)
    setSelectedSubtype(FILTER_ALL)
    setKeyword('')
    onClearKeyword?.()
    setSelectedCentury(FILTER_ALL)
    setSelectedCenturyTo(null)
    setSelectedCountry(FILTER_ALL)
    setSelectedContinent(FILTER_ALL)
  }

  return {
    // 상태
    selectedCategory,
    selectedSubtype,
    keyword,
    sortBy,
    sortDirection,
    selectedCentury,
    /** 세기 범위의 끝(유효할 때만, 아니면 null) */
    selectedCenturyTo,
    selectedCountry,
    selectedContinent,
    showFlatView,

    // 세터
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

    // 계산된 값
    availableCenturies,
    /** 옵션 우측 건수·정렬 키·빈 상태 drop-one-out의 단일 출처(검토 IA-13/IA-12) */
    optionCounts,
    filteredEvents,
    sortedEvents,
    filterSummaryChips,
    hasActiveFilters,
    /** 평탄화 단계가 자식에도 필터를 적용하도록 노출하는 술어 */
    matchesEvent,
    hasNarrowingFilters,

    // 액션
    handleResetFilters,
  }
}
