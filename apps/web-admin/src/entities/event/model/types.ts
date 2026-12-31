/**
 * Event Entity Types
 * FSD: entities/event/model
 */

/**
 * 세기 필터 값 — '전체' | '연도 미상' | 세기(BC는 음수, 0세기는 존재하지 않음).
 *
 * `'unknown'` sentinel이 없던 시절, '연도 미상'은 목록의 1급 섹션인데 세기 축에는
 * 그 값이 없어서 세기를 아무거나 고르면 미상 사건이 **전량 조용히 탈락**했다
 * (검토 IA-5). 리더보드(`entities/gamification`)가 이미 같은 sentinel 문자열을
 * 쓰고 있어 표기를 맞춘다.
 */
export type CenturyFilter = 'all' | typeof CENTURY_UNKNOWN | number

/** 세기 축의 '연도 미상' sentinel. URL(`century=unknown`)에도 이 문자열 그대로 실린다. */
export const CENTURY_UNKNOWN = 'unknown' as const

/**
 * 페이지 크기의 '모두 가져오기' sentinel — 쪼개지 말고 한 번에 전부 받으라는 뜻.
 *
 * 0인 이유: '개수'로 읽으면 0은 애초에 의미가 없는 값이라 정상 크기(20·50·100)와
 * 절대 충돌하지 않는다. 실제 요청은 `limit=all`로 나가 서버의 100건 상한을 풀고,
 * 서버 안전 상한(1,000건)을 넘는 나머지는 평소처럼 offset으로 이어 받는다 —
 * '모두'는 **왕복 수를 줄이는 축**이지 모수를 바꾸는 축이 아니다.
 *
 * ⚠️ 이 상수는 `types`에 산다(배럴 아님). URL 파서가 런타임 값으로 쓰는데,
 * 배럴을 거치면 `useEvents → api.service`의 `import.meta`가 딸려와 ts-jest가 깨진다.
 */
export const EVENTS_PAGE_SIZE_ALL = 0

export interface FilterChip {
  key: string
  label: string
  onClear: () => void
}

export interface EventHierarchyNode {
  id: string
  title: string
  summary: string
  period: {
    start: string
    end?: string
    /**
     * 날짜 정밀도('year' | 'month' | 'day') — 노드만 받는 소비처(요약 모달 트리,
     * 트리 뷰, 상세 드로어)가 formatDateRange/formatDateWithPrecision에 넘겨
     * 없는 월·일을 지어내지 않게 한다(2026-07-28 검토 DATA-3).
     */
    startPrecision?: string | null
    endPrecision?: string | null
  }
  importance: 'critical' | 'major' | 'notable'
  children?: EventHierarchyNode[]
}

export interface EventTimelinePoint {
  id: string
  occurredAt: string
  title: string
  description: string
  locationName?: string
  coordinates?: {
    lat: number
    lng: number
  }
  involvedPersons?: {
    id: string
    name: string
    role?: string
    nation?: string
  }[]
  involvedCountries?: {
    id: string
    name: string
    role: 'allies' | 'axis' | 'neutral'
  }[]
}

export interface EventTheater {
  id: string
  name: string
  description: string
  strategicFocus: string
  operations: {
    id: string
    name: string
    summary: string
    outcome: string
    location: string
  }[]
}

export interface EventKeyFigure {
  /** PersonEvent 행 ID (목록 key) */
  id: string
  /** 인물 ID — 카드 클릭 시 인물 상세 이동 */
  personId?: string
  name: string
  role: string
  nation: string
  portraitUrl?: string
  /** 인물 시점의 사건 서술 (PersonEvent.note, 장문 가능) */
  contribution: string
}

export interface EventCountryRelation {
  id: string
  name: string
  role: 'offensive' | 'defensive' | 'support' | 'occupied'
  classification: 'Axis' | 'Allies' | 'Neutral' | 'Colony'
  note?: string
}

export interface EventInfluenceMetric {
  label: string
  value: number
  description: string
}

export interface EventMapMarker {
  id: string
  label: string
  coordinates: {
    lat: number
    lng: number
  }
  category: 'battle' | 'occupation' | 'turning-point'
  detail: string
}


export interface EventVisualAsset {
  id: string
  title: string
  url: string
  caption?: string
  source?: string
}

export interface EventSection {
  id: string
  title: string
  content: string
  order: number
  sectionType: string
}

export interface EventImage {
  id: string
  imageUrl: string
  caption?: string
  source?: string
  order: number
  isPrimary: boolean
}

export interface EventVisuals {
  heroImageUrl: string
  thumbnailUrl: string
  gallery: EventVisualAsset[]
}

export interface HistoricalEvent {
  id: string
  title: string
  /** 부제 · 이칭·작전명 (선택 단문) */
  subtitle?: string | null
  /** 등록 시각(ISO) — '등록순' 정렬(SORT_OPTIONS.CREATED)의 유일한 근거. transformer가 매핑한다. */
  createdAt?: string | null
  /**
   * 세부 분야(선택) — 분야의 2단계이자 붙는 기록을 정한다(전투·조약·법령…). 없으면 null.
   * 분야(domain)와 독립된 축이라 어떤 분야와도 짝지을 수 있다. 정의는 entities/event/model/event-type-registry.ts.
   */
  type: import('@/entities/event/model/event-type-registry').EventTypeKey | null
  /** 분야(필수) — 무엇에 관한 일인가. 라벨·색은 entities/event/model/event-domain.ts */
  domain: import('@/entities/event/model/event-domain').EventDomainKey
  description: string
  startDate: string
  /** year | month | day. 표시 시 년만/년·월/년·월·일 구분 */
  startDatePrecision?: string | null
  endDate?: string
  endDatePrecision?: string | null
  location?: string
  locationLatitude?: number | null
  locationLongitude?: number | null
  tags: string[]
  background: string
  aftermath: string
  stats: {
    casualties: {
      total: number
      civilians: number
      military: number
    }
    participatingNations: number
    theaters: number
    durationInYears: number
  }
  hierarchy: EventHierarchyNode
  timeline: EventTimelinePoint[]
  theaters: EventTheater[]
  keyFigures: EventKeyFigure[]
  countries: EventCountryRelation[]
  influence: EventInfluenceMetric[]
  visuals: EventVisuals
  sources?: {
    label: string
    url: string
  }[]
  map: {
    summary: string
    markers: EventMapMarker[]
  }
  quickFacts: {
    commandStructure: string
    decisiveTechnology: string
    intelligenceNotes: string
    logisticalScale: string
  }
  parentEventId?: string
  /** 사건 종류 — 단일/묶음. 규칙은 features/event-hierarchy/model/event-kind.ts */
  kind?: 'SINGLE' | 'COLLECTION'
  /**
   * 추가 상위(EventParentLink) 개수 — 목록 응답의 `_count`에서 온다.
   * 서버는 이미 싣고 있는데 transformer 매핑이 없어 런타임엔 늘 undefined였다(FE-4).
   * 미로드 응답에서는 undefined로 남는다('없음(0)'과 '미로드'를 구분하는 계약).
   */
  extraParentCount?: number
  /** 관련 사건(EventRelation) 개수 — 목록 `_count` 양방향 합. 미로드면 undefined */
  relatedCount?: number
  /** 소속 정기 시리즈 ID · 시리즈명 · 회차 배지 */
  seriesId?: string | null
  seriesTitle?: string | null
  editionBadge?: string | null
  /** 손으로 넣은 상위 사건의 국면 — 비면 날짜로 자동(목록 '2국면' 표지) */
  phaseId?: string | null
  /** 이 묶음의 국면(구획) — 목록이 하위 줄에 '2국면' 표지를 단다. 미로드면 undefined */
  phases?: Array<{
    id: string
    title: string
    order: number
    startEra?: 'BC' | 'AD' | null
    startYear?: number | null
    startMonth?: number | null
    startDay?: number | null
    endEra?: 'BC' | 'AD' | null
    endYear?: number | null
    endMonth?: number | null
    endDay?: number | null
  }>
  sectionTitles?: string[] // 작성된 섹션 제목 리스트 (deprecated)
  eventSections?: EventSection[] // 사건 섹션 목록 (새 구조)
  eventImages?: EventImage[] // 사건 이미지 목록 (새 구조)
  relatedCountries?: Array<{ id: string; name: string; flagEmoji?: string; role?: string | null }> // 관련 현대 국가
  relatedHistoricalCountries?: Array<{ id: string; name: string; role?: string | null }> // 관련 역사적 국가
  /** 키워드 (동일 사건 매핑/검색용) */
  keywords?: string[] | null
  /** 사건 중 숨진 참여 인물(전사·처형·피살·자결 등) — 목록 응답에서 서버가 파생, 없으면 생략 */
  deathsAtEvent?: Array<{ personId: string; name: string; label: string; dateLabel: string | null }>
}
