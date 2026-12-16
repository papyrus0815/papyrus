/**
 * 이벤트 목록 관련 상수
 * FSD: features/event-list/lib
 */

/**
 * 정렬 옵션
 */
export const SORT_OPTIONS = {
  RECENT: 'recent',
  DURATION: 'duration',
  /**
   * 등록순 — `createdAt` 내림차순.
   *
   * 'recent'는 이름과 달리 **startDate**(사건이 일어난 시점) 기준이라 방금 입력한 사건이
   * 목록 어디에 떨어질지 알 수 없다. 20건을 연달아 입력한 뒤 그것만 모아 보려면 등록 시각
   * 축이 필요한데 목록 뷰에는 그 축이 없었다(검토 CR-4).
   * 응답 DTO가 createdAt을 이미 싣고 있어 클라이언트 정렬로 충분하다.
   */
  CREATED: 'created',
  /**
   * 하위 많은 순 — 서브트리 자손 수 내림차순(`getEventDescendantCount`).
   *
   * 생존 루트 167건 중 147건(88%)이 자식 0인 단독 사건이라, 시간축 정렬만 있으면
   * '1차세계대전' 같은 앵커가 단발 사건들 사이에 그대로 파묻힌다. 모드(앵커만 칩)에
   * 들어가지 않고도 앵커가 스스로 떠오르게 하는 **수동적 발견성** 축이다
   * (docs/event-root-designation-review.md 근인 1).
   */
  DESCENDANTS: 'descendants',
} as const

export type SortOption = (typeof SORT_OPTIONS)[keyof typeof SORT_OPTIONS]

/**
 * 사건 카탈로그 보기 방식
 * - `board`: 세기·연도 디바이더와 즉위·건국 표지가 없는 평면 게시판(표) (기본값)
 * - `timeline`: 세기›연도 그룹 + 타임라인 레일 + 연표 표지가 결합된 연대표
 */
export const CATALOG_VIEW_MODES = {
  BOARD: 'board',
  TIMELINE: 'timeline',
  GLOBE: 'globe',
} as const

export type CatalogViewMode =
  (typeof CATALOG_VIEW_MODES)[keyof typeof CATALOG_VIEW_MODES]

export const DEFAULT_CATALOG_VIEW: CatalogViewMode = CATALOG_VIEW_MODES.BOARD

/**
 * 사용자가 끌 수 있는 목록 열 — 키는 행 격자의 **트랙 이름**과 같다(`--track-<key>`,
 * `grid-column: <key>`, 셀의 `data-col`). 셋이 같은 문자열이라야 설정 하나가 트랙·셀·
 * 머리글을 동시에 움직인다.
 *
 * 여기 없는 열(시작·사건·액션)은 목록의 정체성이라 끄는 축을 주지 않는다 —
 * 날짜 없는 연표와 제목 없는 목록은 다른 화면이지 '설정이 다른 같은 화면'이 아니다.
 *
 * ⚠️ 이 설정은 **끄기 전용**이다. 켜 두어도 카드 폭이 모자라면 열 사다리가 알아서
 * 접는다(LIST_STEPS) — 사용자가 없는 폭을 만들어 낼 수는 없기 때문이다.
 */
export const LIST_COLUMNS = {
  end: '종료',
  cat: '분야',
  kw: '키워드',
  dur: '기간',
  flags: '관련국',
  reg: '등록',
} as const

export type ListColumnKey = keyof typeof LIST_COLUMNS

export const HIDEABLE_COLUMNS = Object.keys(
  LIST_COLUMNS,
) as ListColumnKey[]

/**
 * 요약 뷰 모드
 */
export const SUMMARY_VIEW_MODES = {
  TREE: 'tree',
} as const

export type SummaryViewMode =
  (typeof SUMMARY_VIEW_MODES)[keyof typeof SUMMARY_VIEW_MODES]

/*
 * (제거) 타임라인 뷰 전용 URL 축 — 레인(`lane`, v4에서 폐지)에 이어 시간 창(`tlw`)과
 * 카테고리 숨김(`hide`)도 사라졌다. 타임라인 뷰 자체가 목록에 흡수됐기 때문이다.
 * 셋 다 use-catalog-url-sync가 첫 write에서 구 URL에서 걷어낸다.
 * docs/event-timeline-merged-into-list.md 참고.
 */

/**
 * 특수 필터 값
 */
export const FILTER_ALL = 'all' as const

/**
 * 전역 표시 직책 ID (교황 등 — 모든 국가 화면에서 표시되며 토글로 켜고 끌 수 있음)
 */
export const GLOBAL_POSITION_DEFINITION_IDS = ['gov-pos-pope'] as const
