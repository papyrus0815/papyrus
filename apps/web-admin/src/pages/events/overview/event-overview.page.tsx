/**
 * 묶음 사건 조망 — 묶음 사건 상세의 '조망' 탭.
 *
 * 일반 사건 상세는 한 사건을 읽고 고치는 문서다. 최상위 사건(1차세계대전처럼 하위 18건)은
 * 그 문서로는 하위 사건을 '전부' 볼 수 없었다 — 하위 목록은 제목·날짜뿐이었고, 누가 어디에
 * 끼었는지·무엇이 비었는지는 하위 사건을 하나씩 열어야 알았다. 이 지면은 하위 전부를
 * 한 화면에 펼친다: 전개 간트 · 참여국 매트릭스 · 갈래/시기 분포 · 인물·진영·수치 · 기록 점검.
 *
 * 예전엔 별도 지면(`/events/:id`가 판정해 조망/문서로 갈라 보냄)이었다. 묶음 사건이 명시 종류가
 * 되면서 상세 한 지면으로 합쳤다 — 개요 탭은 배경·전개(=하위 사건)·여파, 이 탭은 하위 전부의 집계.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FiCheckSquare,
  FiCompass,
  FiLayers,
  FiLink2,
  FiMapPin,
  FiPlus,
  FiUsers,
  FiX,
} from 'react-icons/fi'
import {
  LuBox,
  LuChartGantt,
  LuChartPie,
  LuClipboardCheck,
  LuFlag,
  LuLayers,
  LuMapPin,
  LuNetwork,
  LuUsers,
} from 'react-icons/lu'
import { useSearchParams } from 'react-router-dom'
import { useTheme } from 'styled-components'

import { type EventDomainKey } from '@/entities/event/model/event-domain'
import { eventTypeDef } from '@/entities/event/model/event-type-registry'
import { EventPanelLoading } from '@/entities/event/ui/panel-loading'
import { EventTabEmptyState } from '../detail/components/event-tab-empty-state'
import { getEventOverview } from '@/shared/api/event-overview'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import { getOfficeHoldingTimeline, officeHoldingTimelineKey } from '@/shared/api/sovereign-reigns'
import { updateEvent } from '@/shared/api/events'
import { invalidateEventQueries } from '@/shared/api/invalidate-events'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import { eventKeys } from '@/shared/api/event-query-keys'

import {
  aggregateContextLinks,
  aggregateDeployedWeapons,
  aggregateMilitaryUnits,
  aggregatePersons,
  buildCountryMatrix,
  buildGantt,
  buildWarDeclarationFlow,
  collectionGroups,
  inGroupFilter,
  SINGLES_GROUP_KEY,
  subtypeKeyOf,
  typeBreakdown,
  type GanttFit,
  coverageGaps,
  coverageRatio,
  missingRootCountries,
  rootCountriesPayload,
  metricRows,
  orderedDescendants,
  outlineNumbers,
  overlapsPeriod,
  parsePeriodParam,
  periodParam,
  timeHistogram,
  type PeriodFilter,
  farOffIds,
} from './event-overview.lib'
import {
  ChecklistPanel,
  ContextAndWeaponsPanel,
  CountryMatrixPanel,
  DistributionPanel,
  GanttPanel,
  MilitaryUnitsPanel,
  PersonsPanel,
  SidesMetricsPanel,
  WarDeclarationFlowPanel,
} from './overview-sections'
import { OverviewEventModal } from './overview-event-modal'
import { MapPanel } from './overview-map-panel'
import { RelationsPanel } from './overview-relations-panel'
import {
  type AccessionMarker,
  type BridgeCountry,
  type HeadsTarget,
  type OfficeHoldingRow,
  accessionMarkers,
  eventWindow,
} from '../detail/components/contemporary-heads.lib'
import { type EventPhase } from '../detail/components/event-phase.lib'
import * as S from './overview.styles'

/**
 * 조망 탭 — 데이터를 성격별로 묶는다. 예전엔 패널 여섯 개를 한 지면에 이어 붙여 화면 몇 장을 내려야 했고,
 * 시기 분포(시간)와 세부 분야(구성)가 '분포' 한 패널에 섞여 있었다.
 * - 전개: 언제 — 간트 + 시기 분포
 * - 참여: 누가 — 참여국 × 하위 + 인물
 * - 구성: 무엇 — 세부 분야 + 진영·수치
 * - 기록: 얼마나 채웠나 — 기록 점검
 */
/*
 * 보기 탭 — 두 줄(성격 낱말 + 이름 + 숫자)이던 것을 아이콘 + 짧은 이름 한 줄로. 성격·설명은 툴팁으로.
 */
const SURVEY_VIEWS = [
  { id: 'timeline', label: '연표', hint: '하위 사건이 언제 일어났는지 — 간트 연표와 시기 분포', Icon: LuChartGantt },
  { id: 'participants', label: '참여국', hint: '어느 나라·인물이 몇 건에 나오는지', Icon: LuFlag },
  { id: 'composition', label: '집계', hint: '유형·분야별 건수와 진영·수치', Icon: LuChartPie, more: true },
  /* 어디서·왜 — 하위 전부의 핀과 하위끼리의 연결. 루트 상세의 지도·연관은 루트 자신만 봐서 안 보였다 */
  { id: 'map', label: '지도', hint: '하위 사건이 일어난 곳', Icon: LuMapPin },
  { id: 'spacetime', label: '3D', hint: '시간 × 장소를 입체로', Icon: LuBox, more: true },
  { id: 'links', label: '관계망', hint: '하위 사건끼리의 원인·결과 연결', Icon: LuNetwork, more: true },
  { id: 'records', label: '점검', hint: '하위 사건마다 빠진 기록 — 채운 비율', Icon: LuClipboardCheck },
] as const
type SurveyView = (typeof SURVEY_VIEWS)[number]['id']
/** 자주 안 보는 보기(집계·3D·관계망) — '더 보기'를 눌러야 탭 줄에 선다(고른 상태면 늘 보인다) */
const isMoreView = (view: (typeof SURVEY_VIEWS)[number]) => 'more' in view && view.more
const isSurveyView = (value: string | null): value is SurveyView =>
  SURVEY_VIEWS.some((view) => view.id === value)

const LazySpaceTimePanel = lazy(() => import('./overview-spacetime-panel'))

const LazyEventRegisterModal = lazy(() =>
  import('@/widgets/event-form/ui/event-register-modal').then((module) => ({
    default: module.EventRegisterModal,
  })),
)

interface EventOverviewPanelProps {
  eventId: string
  readOnly?: boolean
  /** 하위 사건이 없을 때 '기존 사건 모으기'로 갈 길 — 상세가 연관 탭을 연다 */
  onGatherExisting?: () => void
  /** 인물 이름 → 상세의 인물 모달(?person=) — 참여 탭과 같은 길 */
  onPersonClick?: (personId: string) => void
  /** 상위 사건의 참여국 — 주면 간트에 참여국 국가원수의 즉위·취임 선을 긋는다(개요 › 전개의 즉위 표지와 같은 계산) */
  accessionTargets?: HeadsTarget[]
}

export function EventOverviewPanel({
  eventId,
  readOnly = false,
  onGatherExisting,
  onPersonClick,
  accessionTargets = [],
}: EventOverviewPanelProps) {

  const { data, isLoading, isError } = useQuery({
    queryKey: eventKeys.overview(eventId),
    queryFn: () => getEventOverview(eventId),
    // 하위 사건을 고치면 그 하위의 키만 무효화된다 — 조망은 들어올 때마다 다시 받는다
    staleTime: 0,
  })

  /* 즉위·취임 — 사건 목록·개요 전개와 같은 직위 보유 피드(캐시 공유). 현대 국가 참여국이 있을 때만 역사 국가 목록 */
  const { data: officeHoldings } = useQuery({
    queryKey: officeHoldingTimelineKey,
    queryFn: getOfficeHoldingTimeline,
    staleTime: 5 * 60 * 1000,
    enabled: accessionTargets.length > 0,
  })
  const { data: historicalCountryList } = useQuery({
    queryKey: ['historical-countries'],
    queryFn: getAllHistoricalCountries,
    staleTime: 5 * 60 * 1000,
    enabled: accessionTargets.some((target) => target.kind === 'C'),
  })
  const accessionKey = accessionTargets.map((target) => `${target.kind}:${target.id}`).join(',')
  const accessions = useMemo<AccessionMarker[]>(() => {
    if (!data || !officeHoldings || accessionTargets.length === 0) return []
    /* 상위 기간과 동떨어진 하위(연도 오타)는 구간에서 뺀다 — 간트가 축에서 빼는 것과 같은 기준 */
    const farIds = farOffIds(data.root, data.descendants)
    const windows = [data.root, ...data.descendants.filter((node) => !farIds.has(node.id))]
      .map((node) => eventWindow(node))
      .filter((window): window is NonNullable<typeof window> => window !== null)
    if (windows.length === 0) return []
    return accessionMarkers({
      rows: officeHoldings as OfficeHoldingRow[],
      targets: accessionTargets,
      window: {
        fromKey: Math.min(...windows.map((window) => window.startKey)),
        toKey: Math.max(...windows.map((window) => window.endKey)),
        year: Math.min(...windows.map((window) => window.startYear)),
      },
      historicalCountries: (historicalCountryList ?? []) as unknown as BridgeCountry[],
      skipHistoricalIds: new Set(accessionTargets.filter((target) => target.kind === 'H').map((target) => target.id)),
      existingEvents: data.descendants.map((node) => ({
        title: node.title,
        startDate: node.startDate,
        startDatePrecision: node.startDatePrecision,
      })),
    })
    // accessionTargets는 매 렌더 새 배열이라 의존성은 내용 키(accessionKey)로 견준다
  }, [data, officeHoldings, historicalCountryList, accessionKey])

  /**
   * 보기 상태는 URL이 정본 — 열린 사건(`?event=`)만 공유되고 거르기·축·정렬은 새로고침에 사라졌다.
   * `?country=` 나라 키 · `?type=` 세부 분야 · `?fit=parent` 축 · `?order=gaps` 점검표 순서.
   * 값을 바꿀 땐 기록을 쌓지 않는다(뒤로 가기는 모달 닫기·지면 이동에 남겨 둔다).
   */
  const [searchParams, setSearchParams] = useSearchParams()
  const setParam = useCallback(
    (key: string, value: string | null) =>
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace: true },
      ),
    [setSearchParams],
  )
  const selectedCountryKey = searchParams.get('country')
  const setSelectedCountryKey = (key: string | null) => setParam('country', key)
  /** 거르기 — 하위 사건 세부 분야(?type=BATTLE, 세부 없음은 NONE). 분포 막대를 누르면 건다 */
  const selectedType = searchParams.get('type')
  const setSelectedType = (key: string | null) => setParam('type', key)
  /** 거르기 — 시기(?when=<from>_<to>, 축 값). 시기 막대를 누르면 건다 */
  const whenParam = searchParams.get('when')
  const selectedPeriod = parsePeriodParam(whenParam)
  const setSelectedPeriod = (period: PeriodFilter | null) =>
    setParam('when', period ? periodParam(period) : null)
  /** 거르기 — 묶음(?group=<묶음 id> · 개별은 singles). 묶음 줄의 칩을 누르면 건다 */
  const selectedGroup = searchParams.get('group')
  const setSelectedGroup = (key: string | null) => setParam('group', key)
  /** 거르기 — 참전 군사 부대(?unit=<militaryUnitId>) */
  const selectedUnitId = searchParams.get('unit')
  const setSelectedUnitId = (unitId: string | null) => setParam('unit', unitId)
  const ganttFit: GanttFit = searchParams.get('fit') === 'parent' ? 'parent' : 'children'
  const setGanttFit = (fit: GanttFit) => setParam('fit', fit === 'parent' ? 'parent' : null)
  const checklistOrder = searchParams.get('order') === 'gaps' ? 'gaps' : 'number'
  const setChecklistOrder = (order: 'number' | 'gaps') =>
    setParam('order', order === 'gaps' ? 'gaps' : null)
  const theme = useTheme()
  /** 거르기 전부 풀기 — 나라·세부·시기·묶음·부대 */
  const clearFilters = () =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const key of ['country', 'type', 'when', 'group', 'unit']) next.delete(key)
        return next
      },
      { replace: true },
    )
  /** 간트에서 접은 묶음 — 탭을 오가도 남게 지면이 든다 */
  const [foldedGroups, setFoldedGroups] = useState<Set<string>>(() => new Set())
  const toggleGroup = (groupId: string) =>
    setFoldedGroups((previous) => {
      const next = new Set(previous)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  const [hotId, setHotId] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const [attaching, setAttaching] = useState(false)
  const [createChildOpen, setCreateChildOpen] = useState(false)
  /** 조망 안 탭 — URL `?sv=`(기본 전개, 단 `?unit=` 단독 진입 시 참여·부대 탭 우선). 상세의 `?tab=survey`와 겹치지 않는 이름 */
  const viewParam = searchParams.get('sv')
  const activeView: SurveyView = isSurveyView(viewParam)
    ? viewParam
    : selectedUnitId
      ? 'participants'
      : 'timeline'
  const setActiveView = (view: SurveyView) =>
    setParam('sv', view === 'timeline' && !selectedUnitId ? null : view)
  /**
   * 탭 줄 높이 — 간트 축이 그 아래에 붙는다(--survey-tabs-height). 탭을 바꿀 때 돌아갈 자리(contentTopRef)도
   * 이 높이만큼 비켜 선다.
   */
  const tabBarRef = useRef<HTMLDivElement>(null)
  const contentTopRef = useRef<HTMLDivElement>(null)
  const [tabBarHeight, setTabBarHeight] = useState(62)
  const hasData = Boolean(data)
  useEffect(() => {
    const element = tabBarRef.current
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => setTabBarHeight(Math.round(element.getBoundingClientRect().height)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasData])
  /**
   * 탭 바꾸기 — 탭 줄이 위에 붙어 있을 만큼 내려와 있었으면 새 탭의 맨 위로 올린다.
   * 예전엔 스크롤 자리가 그대로라 긴 탭(기록 점검)은 중간부터 보였다.
   */
  const [moreViewsOpen, setMoreViewsOpen] = useState(false)
  const switchView = (view: SurveyView) => {
    const bar = tabBarRef.current
    const stuck = bar
      ? bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top || '0') + 1
      : false
    setActiveView(view)
    if (stuck) requestAnimationFrame(() => contentTopRef.current?.scrollIntoView({ block: 'start' }))
  }
  /**
   * 열린 사건 — URL(`?event=`)이 정본. 링크로 공유되고, 뒤로 가기가 모달을 닫는다.
   * 처음 열 때만 기록을 쌓고, 이전·다음으로 넘길 때는 바꿔치기한다(뒤로 가기 한 번에 닫히게).
   */
  const openEventId = searchParams.get('event')
  const setOpenEvent = useCallback(
    (id: string | null, mode: 'push' | 'replace' = 'push') =>
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          if (id) next.set('event', id)
          else next.delete('event')
          return next
        },
        { replace: mode === 'replace' },
      ),
    [setSearchParams],
  )

  const derived = useMemo(() => {
    if (!data) return null
    const { root, descendants } = data
    /* 시기를 고르면(?when=) 축이 그 시기로 확대된다 — 거르기 칩의 ×가 축도 되돌린다 */
    const zoom = parsePeriodParam(whenParam)
    const gantt = buildGantt(root, descendants, ganttFit, zoom)
    /* 시기 분포는 확대와 무관하게 전체 축 — 다른 시기를 골라 옮겨 가는 개관 자리다 */
    const fullGantt = zoom ? buildGantt(root, descendants, ganttFit) : gantt
    const ordered = orderedDescendants(gantt)
    const numberById = outlineNumbers(ordered, root.id)
    const matrix = buildCountryMatrix(root, descendants)
    return {
      grouping: collectionGroups(ordered, gantt),
      gantt,
      fullGantt,
      ordered,
      numberById,
      matrix,
      warDeclarationFlow: buildWarDeclarationFlow(
        root,
        descendants,
        data.warDeclarations ?? [],
      ),
      types: typeBreakdown(descendants),
      persons: aggregatePersons([root, ...descendants]),
      units: aggregateMilitaryUnits([root, ...descendants]),
      contextLinks: aggregateContextLinks([root, ...descendants]),
      weapons: aggregateDeployedWeapons([root, ...descendants]),
      metrics: metricRows([root, ...descendants]),
      coverage: coverageRatio(descendants),
      gaps: coverageGaps(root, descendants),
      missingCountries: missingRootCountries(root, descendants),
      directCount: descendants.filter((node) => node.depth === 1).length,
      sideCount: [root, ...descendants].reduce((sum, node) => sum + node.sides.length, 0),
      dateLabelById: new Map(gantt.rows.map((row) => [row.node.id, row.dateLabel])),
      nodeById: new Map([root, ...descendants].map((node) => [node.id, node])),
      pinCount: [root, ...descendants].filter((node) => node.locationLatitude != null && node.locationLongitude != null)
        .length,
      innerRelations: (data.relations ?? []).filter((relation) => !relation.external),
    }
    // 시기는 URL 문자열로 견준다(파싱한 객체는 매 렌더 새것)
  }, [data, ganttFit, whenParam])
  /** 전개 간트의 연결 화살표 — `?links=1` */
  const showLinks = searchParams.get('links') === '1'
  const setShowLinks = (next: boolean) => setParam('links', next ? '1' : null)

  /** 거르기 — 나라·세부·시기·묶음·부대가 여럿 걸리면 교집합. 없으면 null(아무것도 흐리지 않음) */
  const periodKey = searchParams.get('when')
  const visibleIds = useMemo(() => {
    const period = parsePeriodParam(periodKey)
    const groupKey =
      selectedGroup &&
      (selectedGroup === SINGLES_GROUP_KEY ||
        derived?.grouping.groups.some((group) => group.id === selectedGroup))
        ? selectedGroup
        : null
    if (!data || !derived || (!selectedCountryKey && !selectedType && !period && !groupKey && !selectedUnitId)) return null
    const rootHasSelectedUnit =
      Boolean(selectedUnitId) &&
      data.root.sides.some((side) =>
        (side.deployedUnits ?? []).some(
          (deployedUnit) => deployedUnit.militaryUnitId === selectedUnitId,
        ),
      )
    const descendantMatchesUnit =
      Boolean(selectedUnitId) &&
      data.descendants.some((node) =>
        node.sides.some((side) =>
          (side.deployedUnits ?? []).some(
            (deployedUnit) => deployedUnit.militaryUnitId === selectedUnitId,
          ),
        ),
      )
    // 루트(전쟁 전체)에만 배치되고 하위 사건에는 직접 배치되지 않은 최상위 사령부를 선택한 경우,
    // 단독 필터면 하위 사건 전체를 0건으로 지우지 않는다.
    const filterDescendantsByUnit =
      Boolean(selectedUnitId) && (!rootHasSelectedUnit || descendantMatchesUnit)
    if (
      !selectedCountryKey &&
      !selectedType &&
      !period &&
      !groupKey &&
      !filterDescendantsByUnit
    ) {
      return null
    }
    const rowById = new Map(derived.gantt.rows.map((row) => [row.node.id, row]))
    return new Set(
      data.descendants
        .filter((node) => {
          const row = rowById.get(node.id)
          return (
            (!selectedCountryKey ||
              node.countries.some((country) => country.key === selectedCountryKey)) &&
            (!selectedType || subtypeKeyOf(node) === selectedType) &&
            (!groupKey || inGroupFilter(derived.grouping, node.id, groupKey)) &&
            (!filterDescendantsByUnit ||
              node.sides.some((side) =>
                (side.deployedUnits ?? []).some(
                  (deployedUnit) => deployedUnit.militaryUnitId === selectedUnitId,
                ),
              )) &&
            // 날짜 없는 사건은 어느 시기에도 걸리지 않는다
            (!period || (row !== undefined && overlapsPeriod(row, period)))
          )
        })
        .map((node) => node.id),
    )
  }, [data, derived, selectedCountryKey, selectedType, periodKey, selectedGroup, selectedUnitId])

  /**
   * 거르기를 따르는 숫자 — 숫자 줄(KPI)·세부 분야. 예전엔 묶음을 골라 12/20건만 남겨도 숫자 줄과
   * 세부 막대는 20건 전체를 말했다. 거르기가 없으면 null(전체 값을 그대로 쓴다).
   */
  const filteredStats = useMemo(() => {
    if (!data || !visibleIds) return null
    const nodes = data.descendants.filter((node) => visibleIds.has(node.id))
    const matchedTypes = new Map<string, number>()
    for (const node of nodes) matchedTypes.set(subtypeKeyOf(node), (matchedTypes.get(subtypeKeyOf(node)) ?? 0) + 1)
    return {
      count: nodes.length,
      countries: new Set(nodes.flatMap((node) => node.countries.map((country) => country.key))).size,
      persons: aggregatePersons(nodes).length,
      sides: nodes.reduce((sum, node) => sum + node.sides.length, 0),
      metrics: metricRows(nodes).length,
      coverage: coverageRatio(nodes),
      matchedTypes,
    }
  }, [data, visibleIds])

  /** 시기 분포 — 거르기를 따른다(걸린 사건만 채우고 전체는 윤곽으로) */
  const histogram = useMemo(
    () => (derived ? timeHistogram(derived.fullGantt, visibleIds) : []),
    [derived, visibleIds],
  )

  if (isLoading) {
    return (
      <S.Page>
        <EventPanelLoading label="하위 사건을 모으는 중…" />
      </S.Page>
    )
  }
  if (isError || !data || !derived) {
    return (
      <S.Page>
        <S.Empty>하위 사건 종합 데이터를 불러오지 못했습니다.</S.Empty>
      </S.Page>
    )
  }

  const { root, descendants } = data
  /**
   * 하위가 없으면 패널 다섯 개가 각자 '없습니다'를 말하는 대신 탭 하나가 한 번 말한다 —
   * 조망은 하위 전부를 모으는 탭이라 하위가 없으면 볼 것이 없다.
   */
  if (descendants.length === 0) {
    return (
      <S.Page>
        <EventTabEmptyState
          Icon={FiCompass}
          ariaLabel="하위 사건 종합 빈 상태"
          title="아직 등록된 하위 사건이 없습니다"
          description={
            readOnly
              ? '이 연속·대형 사건에 속한 하위 사건이 없어 종합 데이터를 표시할 수 없습니다.'
              : '하위 사건을 등록하거나 기존 사건을 모으면 간트 연표, 참여국 분포표, 발생 위치 지도, 누락 점검표를 한 화면에서 분석합니다.'
          }
          primaryAction={
            !readOnly
              ? {
                  label: '첫 하위 사건 등록',
                  Icon: FiPlus,
                  onClick: () => setCreateChildOpen(true),
                }
              : undefined
          }
          secondaryAction={
            !readOnly && onGatherExisting
              ? {
                  label: '기존 사건 모으기',
                  Icon: FiLink2,
                  onClick: onGatherExisting,
                }
              : undefined
          }
          features={
            readOnly
              ? undefined
              : [
                  {
                    Icon: FiLayers,
                    title: '전개 간트 · 시기 분포',
                    description: '모든 하위 사건의 기간과 국면 배치를 시간축 위에서 한눈에 비교합니다.',
                  },
                  {
                    Icon: FiUsers,
                    title: '참여국 × 하위 매트릭스',
                    description: '어느 국가와 인물이 어떤 세부 국면에 개입했는지 교차표로 집계합니다.',
                  },
                  {
                    Icon: FiMapPin,
                    title: '발생 위치 지도 · 인과망',
                    description: '하위 사건들의 지리적 분포와 사건끼리의 원인·결과 연결을 지도로 봅니다.',
                  },
                  {
                    Icon: FiCheckSquare,
                    title: '하위 사건 기록 점검표',
                    description: '요약·날짜·위치·참여국 중 비어 있는 항목을 찾아 바로 보완합니다.',
                  },
                ]
          }
        />
        {createChildOpen && (
          <Suspense fallback={null}>
            <LazyEventRegisterModal
              isOpen
              onClose={() => setCreateChildOpen(false)}
              initialParent={{
                id: root.id,
                title: root.title,
                domain: (root.domain as EventDomainKey | null) ?? 'POLITICS',
              }}
              onSaved={() => invalidateEventQueries(queryClient, { eventId: root.id })}
            />
          </Suspense>
        )}
      </S.Page>
    )
  }
  const selectedCountry = derived.matrix.find((country) => country.key === selectedCountryKey)
  const selectedUnit = derived.units.find((unit) => unit.militaryUnitId === selectedUnitId)
  const { groups, singleIds } = derived.grouping
  const selectedGroupLabel =
    selectedGroup === SINGLES_GROUP_KEY
      ? '개별 사건'
      : (groups.find((group) => group.id === selectedGroup)?.title ?? null)

  // 모달 순서 — 거르기가 걸려 있으면 걸린 사건들 안에서 넘긴다(열린 사건이 그 밖이면 전체 순서)
  const visibleOrder = visibleIds
    ? derived.ordered.filter((node) => visibleIds.has(node.id))
    : derived.ordered
  const navOrder = visibleOrder.some((node) => node.id === openEventId)
    ? visibleOrder
    : derived.ordered
  const openIndex = navOrder.findIndex((node) => node.id === openEventId)
  const openEvent = openIndex >= 0 ? navOrder[openIndex] : null
  const titleById = new Map([root, ...descendants].map((node) => [node.id, node.title]))
  const openChildren = openEvent
    ? derived.ordered.filter((node) => node.parentEventId === openEvent.id)
    : []
  /** 패널 강조 — 마우스가 없으면 열린 사건을 칠해 둔다(모달을 닫아도 어디 있었는지 남게) */
  const highlightId = hotId ?? openEventId
  /**
   * 하위에만 나오는 나라를 상위에도 건다 — 서버는 자연키 병합이라 기존 줄은 키만 보내 손대지 않는다
   * (rootCountriesPayload). 한 번에 여러 나라가 바뀌니 확인을 받는다.
   */
  const attachMissingCountries = async () => {
    const adding = derived.missingCountries
    if (adding.length === 0) return
    const ok = await confirm({
      title: '상위 사건에 참여국 걸기',
      message: `'${root.title}'에 ${adding.map((country) => country.name).join(', ')}을(를) '참여국'으로 겁니다. 기존 참여국의 배역·설명은 그대로 둡니다.`,
      confirmLabel: `${adding.length}개국 걸기`,
    })
    if (!ok) return
    setAttaching(true)
    try {
      await updateEvent(root.id, { relatedCountries: rootCountriesPayload(root, adding) })
      invalidateEventQueries(queryClient, { eventId: root.id })
      notify.success(`상위 사건에 ${adding.length}개국을 걸었습니다`)
    } catch {
      notify.error('참여국을 걸지 못했습니다')
    } finally {
      setAttaching(false)
    }
  }

  /** 모달의 개요 저장 — 하위 사건 상세·목록·조망이 함께 갱신된다 */
  const saveDescription = async (id: string, next: string) => {
    try {
      await updateEvent(id, { description: next })
      invalidateEventQueries(queryClient, { eventId: id })
      // 모달 안 인라인 편집이라 저장됐는지 알 길이 없었다(실패만 알렸다)
      notify.success('개요를 저장했습니다')
    } catch {
      notify.error('개요를 저장하지 못했습니다')
    }
  }

  const shownViews = SURVEY_VIEWS.filter((view) => !isMoreView(view) || moreViewsOpen || view.id === activeView)
  const hiddenMoreCount = SURVEY_VIEWS.length - shownViews.length
  /** 숫자 칸 → 그 숫자를 펼친 탭. 칸 전체가 단추(Enter·Space) */
  const statLink = (view: SurveyView, label: string) => ({
    role: 'button' as const,
    tabIndex: 0,
    $link: true,
    title: `'${label}' 탭에서 보기`,
    onClick: () => switchView(view),
    onKeyDown: (keyEvent: React.KeyboardEvent<HTMLDivElement>) => {
      if (keyEvent.key !== 'Enter' && keyEvent.key !== ' ') return
      keyEvent.preventDefault()
      switchView(view)
    },
  })
  const openEventById = (id: string) => setOpenEvent(id, openEventId ? 'replace' : 'push')
  const hasPersons = derived.persons.length > 0
  const hasSidesOrMetrics = derived.sideCount > 0 || derived.metrics.length > 0
  /** 구성 탭에서 비어 있는 기록 — 인물은 참여 탭이 따로 말한다 */
  const emptyComposition = [
    derived.sideCount === 0 && '진영',
    derived.metrics.length === 0 && '사상자·병력 같은 수치',
  ].filter((label): label is string => Boolean(label))

  return (
    <S.Page style={{ '--survey-tabs-height': `${tabBarHeight}px` } as React.CSSProperties}>
      {/* 거르기가 걸리면 숫자 줄도 걸린 사건 기준 — 하위 사건은 '12 / 20'으로 전체를 함께 */}
      <S.StatRow data-filtered={filteredStats ? '' : undefined}>
        {/*
         * 숫자 다섯 칸(보조 설명·세로선 포함)이 지면 첫머리를 무겁게 덮었다 — 넷으로 줄이고 아이콘 + 숫자 + 이름만.
         * 직계·묶음 수, 최다 나라 같은 보조 말은 툴팁으로. 진영·수치는 '집계' 탭이 맡는다.
         */}
        <S.Stat
          {...statLink('timeline', '연표')}
          title={
            filteredStats
              ? '거른 사건 기준'
              : `직계 ${derived.directCount}${groups.length > 0 ? ` · 묶음 ${groups.length} · 개별 ${singleIds.length}` : descendants.length > derived.directCount ? ` · 그 아래 ${descendants.length - derived.directCount}` : ''} — 누르면 연표`
          }
        >
          <S.StatLabel>
            <LuLayers aria-hidden="true" />
            하위 사건
          </S.StatLabel>
          <S.StatValue>
            {filteredStats ? filteredStats.count : descendants.length}
            {filteredStats && <S.StatOf> / {descendants.length}</S.StatOf>}
          </S.StatValue>
        </S.Stat>
        <S.Stat
          {...statLink('participants', '참여국')}
          title={
            filteredStats
              ? '거른 사건에 나오는 나라'
              : derived.matrix[0]
                ? `하위까지 센 나라 — 최다 ${derived.matrix[0].name} ${derived.matrix[0].eventCount}건`
                : '하위까지 센 나라'
          }
        >
          <S.StatLabel>
            <LuFlag aria-hidden="true" />
            참여국
          </S.StatLabel>
          <S.StatValue>{filteredStats ? filteredStats.countries : derived.matrix.length}</S.StatValue>
        </S.Stat>
        <S.Stat
          $muted={(filteredStats ? filteredStats.persons : derived.persons.length) === 0}
          {...statLink('participants', '참여국')}
          title={filteredStats ? '거른 사건 기준' : '하위·상위 사건에 나온 인물 합산'}
        >
          <S.StatLabel>
            <LuUsers aria-hidden="true" />
            인물
          </S.StatLabel>
          <S.StatValue>{filteredStats ? filteredStats.persons : derived.persons.length}</S.StatValue>
        </S.Stat>
        <S.Stat
          {...statLink('records', '점검')}
          title={filteredStats ? '거른 사건의 점검표 칸 중 채운 비율' : '하위 사건 점검표 칸 중 채운 비율 — 누르면 빠진 곳'}
        >
          <S.StatLabel>
            <LuClipboardCheck aria-hidden="true" />
            기록 채움
          </S.StatLabel>
          <S.StatValue>{Math.round((filteredStats ? filteredStats.coverage : derived.coverage) * 100)}%</S.StatValue>
          <S.Meter aria-hidden="true">
            <S.MeterFill $pct={Math.round((filteredStats ? filteredStats.coverage : derived.coverage) * 100)} />
          </S.Meter>
        </S.Stat>
      </S.StatRow>

      {/* 성격별 탭 — 머리 아래 따라온다. 거르기(묶음·나라·세부·시기)는 탭을 건너도 그대로 */}
      <S.SectionNav ref={tabBarRef}>
        <S.SectionTabs role="tablist" aria-label="하위 사건 보기 방식">
        {shownViews.map((view) => {
          const selected = activeView === view.id
          const count =
            view.id === 'timeline'
              ? String(derived.gantt.rows.length)
              : view.id === 'participants'
                ? String(derived.matrix.length)
                : view.id === 'composition'
                  ? null // 세부 분야 '종류 수'는 읽을 값이 아니었다 — 숫자를 달지 않는다
                  : view.id === 'map'
                    ? String(derived.pinCount)
                    : view.id === 'spacetime'
                      ? String(derived.ordered.length)
                      : view.id === 'links'
                        ? String(data.relations?.length ?? 0)
                        : `${Math.round(derived.coverage * 100)}%`
          return (
            <S.SectionNavLink
              key={view.id}
              type="button"
              role="tab"
              id={`survey-tab-${view.id}`}
              aria-selected={selected}
              aria-controls={`survey-view-${view.id}`}
              $active={selected}
              onClick={() => switchView(view.id)}
              onKeyDown={(keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
                if (keyEvent.key !== 'ArrowRight' && keyEvent.key !== 'ArrowLeft') return
                const index = shownViews.findIndex((item) => item.id === view.id)
                const step = keyEvent.key === 'ArrowRight' ? 1 : -1
                const next = shownViews[(index + step + shownViews.length) % shownViews.length]
                switchView(next.id)
                document.getElementById(`survey-tab-${next.id}`)?.focus()
              }}
              tabIndex={selected ? 0 : -1}
              title={view.hint}
            >
              <view.Icon aria-hidden="true" />
              {view.label}
              {count !== null && <S.SectionNavCount>{count}</S.SectionNavCount>}
            </S.SectionNavLink>
          )
        })}
        </S.SectionTabs>
        {hiddenMoreCount > 0 || moreViewsOpen ? (
          <S.SectionNavMore
            type="button"
            aria-expanded={moreViewsOpen}
            onClick={() => setMoreViewsOpen((open) => !open)}
            title={moreViewsOpen ? '집계 · 3D · 관계망 접기' : '집계 · 3D · 관계망'}
          >
            {moreViewsOpen ? '접기' : `더 보기 ${hiddenMoreCount}`}
          </S.SectionNavMore>
        ) : null}
        {/* 내려가 있어도 거르기가 걸린 줄 알게 — 탭 줄(따라옴) 오른쪽 끝에 요약 + 한 번에 풀기.
            탭 목록(tablist) 밖에 둔다 — 탭 목록 안에는 탭만 */}
        {visibleIds && (
          <S.SectionNavFilter>
            <span>
              {visibleIds.size}/{descendants.length}건만
            </span>
            <button type="button" onClick={clearFilters}>
              거르기 풀기
              <FiX size={12} aria-hidden="true" />
            </button>
          </S.SectionNavFilter>
        )}
      </S.SectionNav>
      <div
        ref={contentTopRef}
        aria-hidden="true"
        // 빈 표지라 지면 틈(gap 28px)을 하나 더 만들지 않게 되돌린다
        style={{ marginTop: -28, scrollMarginTop: `calc(var(--event-tabs-height, 45px) + ${tabBarHeight}px)` }}
      />

      {/*
        묶음 거르기 — 탭 아래, 내용 위. 거르기라서 탭(무엇을 볼까) 다음에 둔다: 위에 두면 숫자 줄과 탭 사이를
        갈라 탭이 화면 아래로 밀렸고, 묶음 칩이 탭보다 먼저 눈에 걸려 '이것도 메뉴인가'로 읽혔다.
        누르면 그 묶음만 남고 네 탭이 함께 그 묶음만 그린다(다시 누르면 전체).
      */}
      {groups.length > 0 && (
        <S.GroupStrip
          role="radiogroup"
          aria-label="묶음으로 거르기"
          onKeyDown={(keyEvent) => {
            // 라디오 묶음 규약 — ←/→로 옮기면 바로 고른다
            if (keyEvent.key !== 'ArrowRight' && keyEvent.key !== 'ArrowLeft') return
            const radios = [...keyEvent.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')]
            const index = radios.indexOf(document.activeElement as HTMLButtonElement)
            if (index < 0) return
            keyEvent.preventDefault()
            const next = radios[(index + (keyEvent.key === 'ArrowRight' ? 1 : -1) + radios.length) % radios.length]
            next.focus()
            next.click()
          }}
        >
          <S.GroupStripLabel>묶음</S.GroupStripLabel>
          <S.GroupCard
            type="button"
            role="radio"
            aria-checked={!selectedGroupLabel}
            tabIndex={!selectedGroupLabel ? 0 : -1}
            $active={!selectedGroupLabel}
            onClick={() => setSelectedGroup(null)}
          >
            <S.GroupCardTitle>전체</S.GroupCardTitle>
            <S.GroupCardCount>{descendants.length}</S.GroupCardCount>
          </S.GroupCard>
          {groups.map((group) => {
            const active = selectedGroup === group.id
            return (
              <S.GroupCard
                key={group.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                $active={active}
                // 라디오라 다시 눌러도 그대로(풀기는 '전체') — ←/→ 이동이 눌림으로 고르기 때문
                onClick={() => setSelectedGroup(group.id)}
                title={`${group.title} — ${group.spanLabel ?? '날짜 없음'} · 눌러서 이 묶음만 보기`}
              >
                <S.GroupDot $color={S.groupColor(group.index, theme.mode)} aria-hidden="true" />
                <S.GroupCardTitle>{group.title}</S.GroupCardTitle>
                <S.GroupCardCount>{group.memberIds.length}</S.GroupCardCount>
                {group.spanLabel && <S.GroupCardMeta>{group.spanLabel}</S.GroupCardMeta>}
              </S.GroupCard>
            )
          })}
          {singleIds.length > 0 && (
            <S.GroupCard
              type="button"
              role="radio"
              aria-checked={selectedGroup === SINGLES_GROUP_KEY}
              tabIndex={selectedGroup === SINGLES_GROUP_KEY ? 0 : -1}
              $active={selectedGroup === SINGLES_GROUP_KEY}
              onClick={() => setSelectedGroup(SINGLES_GROUP_KEY)}
              title="묶음에 들지 않은 직계 사건만 보기"
            >
              <S.GroupCardTitle>개별 사건</S.GroupCardTitle>
              <S.GroupCardCount>{singleIds.length}</S.GroupCardCount>
            </S.GroupCard>
          )}
        </S.GroupStrip>
      )}

      {(selectedCountry || selectedType || selectedPeriod || selectedGroupLabel || selectedUnit) && (
        <S.FilterBar role="status">
          {/* 'N/M건만'은 탭 줄 오른쪽 끝이 늘 말한다 — 여기선 무엇으로 걸렀는지만 */}
          <span>거르는 중</span>
          {selectedGroupLabel && (
            <S.FilterChip type="button" onClick={() => setSelectedGroup(null)}>
              묶음: {selectedGroupLabel}
              <FiX size={12} aria-label="거르기 풀기" />
            </S.FilterChip>
          )}
          {selectedCountry && (
            <S.FilterChip type="button" onClick={() => setSelectedCountryKey(null)}>
              나라: {selectedCountry.name}
              <FiX size={12} aria-label="거르기 풀기" />
            </S.FilterChip>
          )}
          {selectedUnit && (
            <S.FilterChip type="button" onClick={() => setSelectedUnitId(null)}>
              부대: {selectedUnit.name}
              <FiX size={12} aria-label="거르기 풀기" />
            </S.FilterChip>
          )}
          {selectedType && (
            <S.FilterChip type="button" onClick={() => setSelectedType(null)}>
              세부: {eventTypeDef(selectedType)?.label ?? '세부 없음'}
              <FiX size={12} aria-label="거르기 풀기" />
            </S.FilterChip>
          )}
          {selectedPeriod && (
            <S.FilterChip type="button" onClick={() => setSelectedPeriod(null)}>
              시기:{' '}
              {histogram.find((bin) => Math.abs(bin.from - selectedPeriod.from) < 1e-3)?.label ??
                '고른 시기'}
              <FiX size={12} aria-label="거르기 풀기" />
            </S.FilterChip>
          )}
        </S.FilterBar>
      )}

      {data.truncated && (
        <S.Empty role="alert">하위 사건이 너무 많아 일부만 모았습니다.</S.Empty>
      )}

      <S.Grid
        role="tabpanel"
        id={`survey-view-${activeView}`}
        aria-labelledby={`survey-tab-${activeView}`}
      >
        {activeView === 'timeline' && (
          <>
            {/* '묶음별 흐름' 줄은 걷었다 — 바로 아래 간트가 같은 축·같은 사건을 다시 그렸다(묶음 거르기 칩이 묶음 구분을 맡는다) */}
            {/* 시기 분포는 연표 위 — 시기를 골라 아래 연표를 그 시기로 확대하는 길잡이라, 48줄 간트 밑에선 닿지 않았다 */}
            <DistributionPanel
              part="period"
              axis={derived.fullGantt}
              domain={root.domain}
              types={derived.types}
              bins={histogram}
              filtered={visibleIds !== null}
              selectedPeriod={selectedPeriod}
              onSelectPeriod={setSelectedPeriod}
              selectedType={selectedType}
              onSelectType={setSelectedType}
            />
            <GanttPanel
              root={{ id: root.id, domain: root.domain }}
              hideFiltered={selectedGroup !== null}
              grouping={derived.grouping}
              foldedGroups={foldedGroups}
              onToggleGroup={toggleGroup}
              gantt={derived.gantt}
              gaps={derived.gaps}
              fit={ganttFit}
              onFitChange={setGanttFit}
              numberById={derived.numberById}
              visibleIds={visibleIds}
              hotId={highlightId}
              onHover={setHotId}
              onOpen={openEventById}
              accessions={accessions}
              rootPhases={root.phases as EventPhase[] | undefined}
              relations={derived.innerRelations}
              showLinks={showLinks}
              onToggleLinks={() => setShowLinks(!showLinks)}
              zoomLabel={
                selectedPeriod
                  ? (histogram.find((bin) => Math.abs(bin.from - selectedPeriod.from) < 1e-3)?.label ?? '고른 시기')
                  : null
              }
            />
          </>
        )}
        {activeView === 'participants' && (
          <>
            <WarDeclarationFlowPanel
              flow={derived.warDeclarationFlow}
              numberById={derived.numberById}
              selectedCountryKey={selectedCountryKey}
              onSelectCountry={setSelectedCountryKey}
              visibleIds={visibleIds}
              hotId={highlightId}
              onHover={setHotId}
              onOpen={openEventById}
            />
            <CountryMatrixPanel
              hideFiltered={selectedGroup !== null}
              grouping={derived.grouping}
              missing={derived.missingCountries}
              attaching={attaching}
              onAttachMissing={() => void attachMissingCountries()}
              matrix={derived.matrix}
              events={derived.ordered}
              numberById={derived.numberById}
              selectedCountryKey={selectedCountryKey}
              onSelectCountry={setSelectedCountryKey}
              visibleIds={visibleIds}
              hotId={highlightId}
              onHover={setHotId}
              onOpen={openEventById}
            />
            {derived.units.length > 0 && (
              <MilitaryUnitsPanel
                units={derived.units}
                numberById={derived.numberById}
                visibleIds={visibleIds}
                selectedUnitId={selectedUnitId}
                onSelectUnit={setSelectedUnitId}
                onOpen={openEventById}
                wide
              />
            )}
            {hasPersons ? (
              <PersonsPanel
                persons={derived.persons}
                numberById={derived.numberById}
                visibleIds={visibleIds}
                onOpen={openEventById}
                onPersonClick={onPersonClick}
                wide
              />
            ) : (
              <S.EmptyStrip>
                <strong>참여 인물이 아직 없습니다</strong> — 하위 사건 문서의 참여 탭에서 인물을 걸면
                여기에 모입니다.
              </S.EmptyStrip>
            )}
          </>
        )}
        {activeView === 'composition' && (
          <>
            <DistributionPanel
              part="types"
              matchedTypes={filteredStats?.matchedTypes ?? null}
              types={derived.types}
              bins={histogram}
              filtered={visibleIds !== null}
              selectedType={selectedType}
              onSelectType={setSelectedType}
            />
            {hasSidesOrMetrics && (
              <SidesMetricsPanel
                root={root}
                descendants={descendants}
                metrics={derived.metrics}
                numberById={derived.numberById}
                visibleIds={visibleIds}
                wide
                hotId={highlightId}
                onHover={setHotId}
                onOpen={openEventById}
              />
            )}
            {(derived.contextLinks.length > 0 || derived.weapons.length > 0) && (
              <ContextAndWeaponsPanel
                contextLinks={derived.contextLinks}
                weapons={derived.weapons}
                rootId={root.id}
                numberById={derived.numberById}
                visibleIds={visibleIds}
                onOpen={openEventById}
                wide
              />
            )}
            {/* 진영이 있으면 패널이 서서 '수치 없음'을 직접 말한다 — 두 번 말하지 않게 */}
            {!hasSidesOrMetrics && emptyComposition.length > 0 && (
              <S.EmptyStrip>
                <strong>아직 비어 있는 기록</strong> — {emptyComposition.join(' · ')}. 하위 사건 문서에서
                채우면 여기에 모입니다.
              </S.EmptyStrip>
            )}
          </>
        )}
        {activeView === 'map' && (
          <MapPanel
            rootId={root.id}
            root={root}
            ordered={derived.ordered}
            numberById={derived.numberById}
            dateLabelById={derived.dateLabelById}
            grouping={derived.grouping}
            visibleIds={visibleIds}
            selectedUnitId={selectedUnitId}
            hotId={highlightId}
            onHover={setHotId}
            onOpen={openEventById}
          />
        )}
        {activeView === 'spacetime' && (
          <Suspense fallback={<EventPanelLoading label="3D 시공간 큐브를 구성하는 중…" />}>
            <LazySpaceTimePanel
              root={root}
              ordered={derived.ordered}
              numberById={derived.numberById}
              dateLabelById={derived.dateLabelById}
              grouping={derived.grouping}
              relations={data.relations ?? []}
              rootPhases={root.phases as EventPhase[] | undefined}
              visibleIds={visibleIds}
              hotId={highlightId}
              onHover={setHotId}
              onOpen={openEventById}
            />
          </Suspense>
        )}
        {activeView === 'links' && (
          <RelationsPanel
            root={root}
            ordered={derived.ordered}
            dateLabelById={derived.dateLabelById}
            relations={data.relations ?? []}
            nodeById={derived.nodeById}
            numberById={derived.numberById}
            grouping={derived.grouping}
            visibleIds={visibleIds}
            hotId={highlightId}
            onHover={setHotId}
            onOpen={openEventById}
            /* 탭과 토글을 한 번에 — setSearchParams를 두 번 부르면 둘째가 첫째를 덮는다(렌더 시점 값 기준) */
            onShowOnGantt={() =>
              setSearchParams(
                (previous) => {
                  const next = new URLSearchParams(previous)
                  next.set('links', '1')
                  next.delete('sv')
                  return next
                },
                { replace: true },
              )
            }
          />
        )}
        {activeView === 'records' && (
          <ChecklistPanel
            selectedGroup={selectedGroupLabel ? selectedGroup : null}
            onSelectGroup={setSelectedGroup}
            grouping={derived.grouping}
            order={checklistOrder}
            onOrderChange={setChecklistOrder}
            events={derived.ordered}
            numberById={derived.numberById}
            visibleIds={visibleIds}
            hotId={highlightId}
            onHover={setHotId}
            onOpen={openEventById}
          />
        )}
      </S.Grid>

      <OverviewEventModal
        event={openEvent}
        number={openEvent ? (derived.numberById.get(openEvent.id) ?? String(openIndex + 1)) : ''}
        position={openIndex + 1}
        total={navOrder.length}
        filtered={navOrder.length !== derived.ordered.length}
        rootTitle={root.title}
        parentTitle={
          openEvent && openEvent.depth >= 2 && openEvent.parentEventId
            ? (titleById.get(openEvent.parentEventId) ?? null)
            : null
        }
        children={openChildren}
        numberById={derived.numberById}
        onClose={() => setOpenEvent(null, 'replace')}
        onPrev={openIndex > 0 ? () => setOpenEvent(navOrder[openIndex - 1].id, 'replace') : null}
        onNext={
          openIndex >= 0 && openIndex < navOrder.length - 1
            ? () => setOpenEvent(navOrder[openIndex + 1].id, 'replace')
            : null
        }
        onOpenEvent={openEventById}
        onSaveDescription={(id, next) => void saveDescription(id, next)}
      />
    </S.Page>
  )
}
