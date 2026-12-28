import type { ReactNode } from 'react'
import { useMemo, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  LuGavel,
  LuHandshake,
  LuLandmark,
  LuScrollText,
  LuShield,
  LuUsers,
} from 'react-icons/lu'
import { useNavigate } from 'react-router-dom'

import {
  useBondYields,
  useDemographicIndicators,
  useDevelopmentIndicators,
  useEconomicIndicators,
} from '@/entities/country/api.indicators'
import { useExportImports } from '@/entities/country/api.trade'
import type { UnifiedCountry } from '@/entities/country/model/unified-types'
import { companyApi } from '@/shared/api/company'
import { politicalPartyApi } from '@/shared/api/political-party'
import { pathKeys } from '@/shared/router'
import { LedgerBentoCardSkeleton } from '@/shared/ui/ledger-skeleton'
import { EventInlineModal } from '@/widgets/event/event-inline-modal/event-inline-modal'
import { PersonInlineModal } from '@/widgets/person/person-inline-modal/person-inline-modal'

import type {
  CompletenessField,
  RecentActivityItem,
} from '../model/use-country-dashboard-stats'
import { useCountryDashboardStats } from '../model/use-country-dashboard-stats'
import {
  CountryDataManagerModal,
  type MainTab,
} from './country-data-manager/country-data-manager-modal'
import * as S from './country-detail-dashboard.styles'
import {
  ArchiveFootprintBar,
  BentoCanvas,
  BentoGrid2Col,
  SoloDomainRow,
  BentoGridAsym,
  type MissingAxisChip,
} from './dashboard-infographic/bento-primitives'
import { DashboardKpiStrip } from './dashboard-infographic/dashboard-kpi-strip'
import { MissingRecordsRow } from './dashboard-infographic/missing-records-row'
import { ExecutiveMindMapBentoHero } from './dashboard-infographic/executive-mindmap-hero'
import {
  CompactGeoBentoCard,
  DemographicsBentoCard,
  DiplomacyTreatyLawBentoCard,
  MilitaryForceBentoCard,
  ModernEventsCard,
  ModernGovernanceAndLeadersHeroCard,
  ModernLineageCard,
  ParliamentAndPartyBentoCard,
  TradeAndIndustryBentoCard,
} from './dashboard-infographic/modern-bento-cards'
import { parsePopulation } from './dashboard-panels/format'

export interface CountryDetailDashboardProps {
  country: UnifiedCountry
  onEdit?: () => void
  /** 상위 셸(CountryDetailInner)에서 이미 계산된 통계 객체를 전달하면 중복 연산을 생략한다 */
  preloadedStats?: ReturnType<typeof useCountryDashboardStats>
  header?: ReactNode
}

export function CountryDetailDashboard({
  country,
  onEdit,
  preloadedStats,
  header,
}: CountryDetailDashboardProps) {
  const navigate = useNavigate()
  const fallbackStats = useCountryDashboardStats(
    preloadedStats ? null : country,
  )
  const stats = preloadedStats ?? fallbackStats
  const rootRef = useRef<HTMLDivElement | null>(null)
  const isModern = country.type === 'modern'
  // 현대 국가 API에는 설명 칸이 없다 — 예전엔 설명을 얻으려 상세를 한 번 더 불러왔지만 늘 비어 있었다
  const resolvedDescription = country.description

  const { data: economicIndicators = [], isLoading: economicLoading } =
    useEconomicIndicators(isModern ? country.id : undefined)
  const { data: demographicIndicators = [], isLoading: demographicLoading } =
    useDemographicIndicators(isModern ? country.id : undefined)
  const { data: developmentIndicators = [], isLoading: developmentLoading } =
    useDevelopmentIndicators(isModern ? country.id : undefined)
  const { data: bondYields = [], isLoading: bondLoading } = useBondYields(
    isModern ? country.id : undefined,
  )
  const { data: exportImports = [], isLoading: tradeLoading } =
    useExportImports(isModern ? country.id : undefined)
  const { data: allCompanies = [], isLoading: companiesLoading } = useQuery({
    queryKey: ['companies', 'all'],
    queryFn: () => companyApi.getAll(),
    staleTime: 60_000,
  })
  const { data: politicalParties = [], isLoading: partiesLoading } = useQuery({
    queryKey: ['political-parties', `c:${country.id}`],
    queryFn: () => politicalPartyApi.getAll({ countryId: country.id }),
    enabled: isModern,
    staleTime: 60_000,
  })

  const [dataManagerTab, setDataManagerTab] = useState<MainTab | null>(null)
  const [previewEventId, setPreviewEventId] = useState<string | null>(null)
  const [previewPersonId, setPreviewPersonId] = useState<string | null>(null)
  const [focusedTenureState, setFocusedTenureState] = useState<{
    cid: string
    tid: string
  } | null>(null)
  const [activeMindMapState, setActiveMindMapState] = useState<{
    cid: string
    tid: string | null
  } | null>(null)
  const [mindMapVisibleState, setMindMapVisibleState] = useState<{
    cid: string
    visible: boolean
  } | null>(null)
  const focusedTenureId =
    focusedTenureState?.cid === country.id ? focusedTenureState.tid : null
  const activeMindMapTenureId =
    activeMindMapState?.cid === country.id ? activeMindMapState.tid : null
  const isMindMapVisible =
    mindMapVisibleState?.cid === country.id ? mindMapVisibleState.visible : false

  const latestDemographicPop = useMemo(() => {
    const sorted = [...demographicIndicators]
      .filter((row) => parsePopulation(row.population) != null)
      .sort((first, second) => second.year - first.year)
    return sorted[0] ?? null
  }, [demographicIndicators])

  const directPopNum = parsePopulation(country.population)
  const popNum =
    directPopNum ?? parsePopulation(latestDemographicPop?.population)
  const popYearNote =
    directPopNum == null && latestDemographicPop
      ? `${latestDemographicPop.year}년 지표`
      : null

  const areaNum = country.areaSqKm != null ? Number(country.areaSqKm) : null
  const densityText =
    popNum != null &&
    areaNum != null &&
    areaNum > 0 &&
    Number.isFinite(popNum) &&
    Number.isFinite(areaNum)
      ? `${(popNum / areaNum).toFixed(1)} 명/km²`
      : null

  const { countryCompanyCount, companiesBySector } = useMemo(() => {
    const linkedHistIds = new Set(
      (country.historicalCountries ?? [])
        .map((hist) => hist.id)
        .filter((hid): hid is string => Boolean(hid)),
    )
    const matched = allCompanies.filter(
      (comp) =>
        comp.countryId === country.id ||
        (comp.historicalCountryId &&
          linkedHistIds.has(comp.historicalCountryId)),
    )
    const statusMap = new Map<string, number>()
    for (const comp of matched) {
      const st = String(comp.status ?? '').toUpperCase()
      const label =
        st === 'DISSOLVED' || comp.dissolvedAt
          ? '해산·소멸'
          : st === 'ACQUIRED' || st === 'MERGED'
            ? '인수·합병'
            : st === 'NATIONALIZED'
              ? '국유화'
              : comp.historicalCountryId && !comp.countryId
                ? '전신 국가 기업'
                : '운영 기업'
      statusMap.set(label, (statusMap.get(label) ?? 0) + 1)
    }
    return {
      countryCompanyCount: matched.length,
      companiesBySector: [...statusMap.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((left, right) => right.count - left.count),
    }
  }, [allCompanies, country.id, country.historicalCountries])

  /* ─── Tab Deep-Link Helpers ────────────────────────────────────────────── */
  const goEvents = () => navigate(pathKeys.countryEvents(country.id))
  const goEventsCentury = (century: number, domain?: string) =>
    navigate(pathKeys.countryEvents(country.id, undefined, century, domain))
  const goGovernment = (
    subTab?: 'cabinets' | 'ministries' | 'system' | 'military',
    cabinetId?: string | null,
    departmentId?: string | null,
  ) => {
    if (subTab === 'military') {
      navigate(pathKeys.countryMilitary(country.id))
      return
    }
    const params = new URLSearchParams()
    if (typeof subTab === 'string' && subTab) params.set('sub', subTab)
    if (typeof cabinetId === 'string' && cabinetId) {
      params.set('cabinetId', cabinetId)
    }
    if (typeof departmentId === 'string' && departmentId) {
      params.set('departmentId', departmentId)
    }
    const qs = params.toString()
    navigate(`${pathKeys.countryGovernment(country.id)}${qs ? `?${qs}` : ''}`)
  }
  const goPoliticalSystem = () =>
    navigate(pathKeys.countryPoliticalSystem(country.id))
  const goRegions = (divisionId?: string) => {
    const base = pathKeys.countryRegions(country.id)
    navigate(
      typeof divisionId === 'string' && divisionId
        ? `${base}?division_id=${encodeURIComponent(divisionId)}`
        : base,
    )
  }
  const goPersons = () => navigate(pathKeys.countryPersons(country.id))
  const goElections = (electionId?: string) => {
    const base = pathKeys.countryElections(country.id)
    navigate(
      typeof electionId === 'string' && electionId
        ? `${base}?electionId=${encodeURIComponent(electionId)}`
        : base,
    )
  }
  const goTreaty = () => navigate(pathKeys.countryTreaty(country.id))
  const goLaws = () => navigate(pathKeys.countryLaws(country.id))
  const goEthnicity = () => navigate(pathKeys.countryEthnicity(country.id))
  const goHistorical = () => navigate(pathKeys.countryHistorical(country.id))
  const goStatsIndicators = () =>
    navigate(pathKeys.countryStatistics(country.id, 'indicators'))
  const goStatsPyramid = () =>
    navigate(pathKeys.countryStatistics(country.id, 'pyramid'))
  const goStatsBonds = () =>
    navigate(pathKeys.countryStatistics(country.id, 'bonds'))
  const goTrade = () => navigate(pathKeys.countryTrade(country.id))
  const goCompanies = () => navigate(pathKeys.countryCompanies(country.id))
  const goMilitary = () => navigate(pathKeys.countryMilitary(country.id))

  const goFillTarget = (field: CompletenessField) => {
    switch (field.target) {
      case 'government':
        return goGovernment(field.governmentSubTab)
      case 'persons':
        return goPersons()
      case 'events':
        return goEvents()
      case 'elections':
        return goElections()
      case 'historical':
        return goHistorical()
      case 'regions':
        return goRegions()
      case 'treaty':
        return goTreaty()
      case 'laws':
        return goLaws()
      case 'ethnicity':
        return goEthnicity()
    }
  }

  const isFieldStillLoading = (field: CompletenessField): boolean => {
    switch (field.target) {
      case 'government':
        return stats.loading.administration || stats.loading.tenures
      case 'persons':
        return stats.loading.persons
      case 'events':
        return stats.loading.events
      case 'elections':
        return stats.loading.elections || partiesLoading
      case 'regions':
        return stats.loading.cities
      case 'treaty':
        return stats.loading.treaties
      case 'laws':
        return stats.loading.laws
      case 'ethnicity':
        return stats.loading.ethnicity
      case 'historical':
        return false
    }
  }

  const missingChips = useMemo<MissingAxisChip[]>(() => {
    const list: MissingAxisChip[] = stats.completeness.missing
      .filter((field) => !isFieldStillLoading(field))
      .map((field) => ({
        key: field.key,
        label: field.label,
        onClick: () => goFillTarget(field),
      }))
    const seen = new Set(list.map((chip) => chip.key))
    const pushChip = (chip: MissingAxisChip) => {
      if (!seen.has(chip.key)) {
        seen.add(chip.key)
        list.push(chip)
      }
    }

    if (
      !economicLoading &&
      !developmentLoading &&
      !bondLoading &&
      economicIndicators.length === 0 &&
      developmentIndicators.length === 0 &&
      bondYields.length === 0
    ) {
      pushChip({
        key: 'indicators',
        label: '경제·통계 지표',
        onClick: () => setDataManagerTab('indicators'),
      })
    }
    if (!demographicLoading && demographicIndicators.length === 0) {
      pushChip({
        key: 'demographics',
        label: '인구 구조',
        onClick: () => setDataManagerTab('pyramid'),
      })
    }
    if (!tradeLoading && exportImports.length === 0) {
      pushChip({
        key: 'trade',
        label: '수출입 교역',
        onClick: goTrade,
      })
    }
    if (!companiesLoading && countryCompanyCount === 0) {
      pushChip({
        key: 'companies',
        label: '기업',
        onClick: goCompanies,
      })
    }
    if (
      !stats.loading.military &&
      !stats.loading.events &&
      stats.militaryCount === 0 &&
      stats.warSummary.totalMilitaryEvents === 0
    ) {
      pushChip({
        key: 'military',
        label: '군사 편제',
        onClick: goMilitary,
      })
    }

    return list
  }, [
    stats.completeness.missing,
    stats.loading,
    stats.militaryCount,
    stats.warSummary.totalMilitaryEvents,
    economicLoading,
    developmentLoading,
    bondLoading,
    demographicLoading,
    tradeLoading,
    companiesLoading,
    partiesLoading,
    economicIndicators.length,
    developmentIndicators.length,
    bondYields.length,
    demographicIndicators.length,
    exportImports.length,
    countryCompanyCount,
    country.id,
  ])

  const totalRecords =
    stats.personCount +
    stats.eventCount +
    stats.administrationCount +
    stats.cityCount +
    stats.electionCount +
    politicalParties.length +
    stats.historicalCountryCount +
    stats.treatyCount +
    stats.lawCount +
    stats.ethnicityCount +
    stats.militaryCount +
    countryCompanyCount

  const handleSelectActivity = (act: RecentActivityItem) => {
    if (act.kind === 'event') {
      setPreviewEventId(act.refId)
      return
    }
    if (act.kind === 'person') {
      setPreviewPersonId(act.refId)
      return
    }
    if (act.personId) {
      setPreviewPersonId(act.personId)
      return
    }
    if (
      act.kind === 'cabinet' ||
      act.kind === 'department' ||
      act.kind === 'political-system'
    ) {
      goGovernment()
    } else if (act.kind === 'election') {
      goElections(act.refId)
    } else if (act.kind === 'treaty') {
      goTreaty()
    } else if (act.kind === 'law') {
      goLaws()
    } else if (act.kind === 'city') {
      goRegions()
    }
  }

  /* ─── 권력 작동층(의회·정당·선거 → 법령·조약 → 군사) → 경제·인구층(교역 → 인구) → 역사 계보층 순서로 배치 ─── */
  const modernPartiesCount = useMemo(
    () =>
      politicalParties.filter(
        (party) => !party.historicalCountryId || !party.dissolvedDate,
      ).length,
    [politicalParties],
  )

  const hasParliamentCard =
    modernPartiesCount > 0 ||
    stats.modernElectionCount > 0 ||
    Boolean(stats.civicSnapshot.latestLegislativeElectionId) ||
    Boolean(stats.civicSnapshot.activePolitySeats?.lowerSeats) ||
    Boolean(stats.civicSnapshot.activePolitySeats?.upperSeats)
  const hasDiplomacyCard =
    stats.treatyCount > 0 || stats.lawCount > 0 || stats.ethnicityCount > 0
  const hasMilitaryCard = stats.militaryCount > 0
  const hasTradeCard = exportImports.length > 0 || countryCompanyCount > 0
  const hasDemographicsCard = demographicIndicators.length > 0
  const hasLineageCard = (country.historicalCountries?.length ?? 0) > 0

  const pairDomainCards = (
    cards: Array<{ key: string; node: ReactNode }>,
  ): ReactNode[] => {
    const rows: ReactNode[] = []
    for (let rowIdx = 0; rowIdx < cards.length; rowIdx += 2) {
      const first = cards[rowIdx]
      const second = cards[rowIdx + 1]
      if (second) {
        rows.push(
          <BentoGrid2Col key={`${first.key}-${second.key}`}>
            {first.node}
            {second.node}
          </BentoGrid2Col>,
        )
      } else {
        rows.push(<SoloDomainRow key={first.key}>{first.node}</SoloDomainRow>)
      }
    }
    return rows
  }

  /* ─── 핵심 국정·민생 축 (의회·정당·선거 → 헌법·법령·조약 → 교역·주력산업 → 인구구조) ─── */
  const parliamentLoading =
    !hasParliamentCard &&
    (stats.loading.elections || partiesLoading || stats.loading.administration)
  const diplomacyLoading =
    !hasDiplomacyCard &&
    (stats.loading.treaties || stats.loading.laws || stats.loading.ethnicity)
  const tradeDomainLoading =
    !hasTradeCard && (tradeLoading || companiesLoading)
  const demographicsDomainLoading = !hasDemographicsCard && demographicLoading
  const militaryDomainLoading = !hasMilitaryCard && stats.loading.military

  const coreDomainCards: Array<{ key: string; node: ReactNode }> = []
  if (hasParliamentCard) {
    coreDomainCards.push({
      key: 'parliament',
      node: (
        <ParliamentAndPartyBentoCard
          parties={politicalParties}
          civicSnapshot={stats.civicSnapshot}
          currentCabinet={stats.currentCabinet}
          electionCount={stats.electionCount}
          modernElectionCount={stats.modernElectionCount}
          historicalElectionCount={stats.historicalElectionCount}
          nextElection={stats.nextElection}
          recentElection={stats.recentElection}
          onOpenElections={goElections}
          onOpenPoliticalSystem={goPoliticalSystem}
          onOpenPartyCatalog={() =>
            navigate(pathKeys.politicalParties.list({ countryId: country.id }))
          }
        />
      ),
    })
  } else if (parliamentLoading) {
    coreDomainCards.push({
      key: 'parliament-skel',
      node: <LedgerBentoCardSkeleton rows={3} minHeight={172} />,
    })
  }
  if (hasDiplomacyCard) {
    coreDomainCards.push({
      key: 'diplomacy',
      node: (
        <DiplomacyTreatyLawBentoCard
          treatyCount={stats.treatyCount}
          lawCount={stats.lawCount}
          ethnicityCount={stats.ethnicityCount}
          civicSnapshot={stats.civicSnapshot}
          onOpenTreaties={goTreaty}
          onSelectTreaty={(tid) => navigate(pathKeys.treaties.detail(tid))}
          onOpenLaws={goLaws}
          onOpenEthnicity={goEthnicity}
        />
      ),
    })
  } else if (diplomacyLoading) {
    coreDomainCards.push({
      key: 'diplomacy-skel',
      node: <LedgerBentoCardSkeleton rows={3} minHeight={172} />,
    })
  }
  if (hasTradeCard) {
    coreDomainCards.push({
      key: 'trade',
      node: (
        <TradeAndIndustryBentoCard
          exportImports={exportImports}
          companyCount={countryCompanyCount}
          companiesBySector={companiesBySector}
          onOpenTrade={goTrade}
          onOpenCompanies={goCompanies}
        />
      ),
    })
  } else if (tradeDomainLoading) {
    coreDomainCards.push({
      key: 'trade-skel',
      node: <LedgerBentoCardSkeleton rows={3} minHeight={172} />,
    })
  }
  if (hasDemographicsCard) {
    coreDomainCards.push({
      key: 'demographics',
      node: (
        <DemographicsBentoCard
          demographicIndicators={demographicIndicators}
          ethnicityCount={stats.ethnicityCount}
          onOpenPyramid={goStatsPyramid}
          onOpenEthnicity={goEthnicity}
          onOpenDataManager={() => setDataManagerTab('pyramid')}
        />
      ),
    })
  } else if (demographicsDomainLoading) {
    coreDomainCards.push({
      key: 'demographics-skel',
      node: <LedgerBentoCardSkeleton rows={3} minHeight={172} />,
    })
  }

  /* ─── 하단 보조 축 (역사 연표보다 항상 아래: 국가 계보 · 군사 편제) ─── */
  const appendixDomainCards: Array<{ key: string; node: ReactNode }> = []
  if (hasLineageCard) {
    appendixDomainCards.push({
      key: 'lineage',
      node: (
        <ModernLineageCard
          countryName={country.name}
          historicalCountries={country.historicalCountries ?? []}
          onOpenHistoricalTab={goHistorical}
          onSelectHistoricalCountry={(hid) =>
            navigate(pathKeys.countryDetail(hid))
          }
        />
      ),
    })
  }
  if (hasMilitaryCard) {
    appendixDomainCards.push({
      key: 'military',
      node: (
        <MilitaryForceBentoCard
          militaryCount={stats.militaryCount}
          highCommandCount={stats.highCommandCount}
          militaryBranchBreakdown={stats.militaryBranchBreakdown}
          warSummary={stats.warSummary}
          onOpenMilitary={goMilitary}
        />
      ),
    })
  } else if (militaryDomainLoading) {
    appendixDomainCards.push({
      key: 'military-skel',
      node: <LedgerBentoCardSkeleton rows={3} minHeight={164} />,
    })
  }

  const coreDomainRows = pairDomainCards(coreDomainCards)
  const appendixDomainRows = pairDomainCards(appendixDomainCards)

  return (
    <>
      {header}
      <S.DashboardRoot ref={rootRef}>
        <BentoCanvas>
          {/* 0단: 기록 요약 숫자 타일 — 대시보드 첫 줄에 '얼마나 있는지' */}
          <DashboardKpiStrip
            items={[
              {
                key: 'events',
                label: '사건',
                value: stats.eventCount,
                loading: stats.loading.events,
                icon: LuScrollText,
                tone: '#f97316',
                onOpen: goEvents,
              },
              {
                key: 'persons',
                label: '인물',
                value: stats.personCount,
                loading: stats.loading.persons,
                icon: LuUsers,
                tone: '#8b5cf6',
                onOpen: goPersons,
              },
              {
                key: 'laws',
                label: '법령',
                value: stats.lawCount,
                loading: stats.loading.laws,
                icon: LuGavel,
                tone: '#0ea5e9',
                onOpen: goLaws,
              },
              {
                key: 'treaties',
                label: '조약',
                value: stats.treatyCount,
                loading: stats.loading.treaties,
                icon: LuHandshake,
                tone: '#10b981',
                onOpen: goTreaty,
              },
              {
                key: 'military',
                label: '군사 편제',
                value: stats.militaryCount,
                loading: stats.loading.military,
                icon: LuShield,
                tone: '#ef4444',
                onOpen: goMilitary,
              },
              {
                key: 'historical',
                label: '과거 국가',
                value: stats.historicalCountryCount,
                icon: LuLandmark,
                tone: '#d97706',
                tip: '이 나라의 전신·구성 정치체 보기',
                onOpen: goHistorical,
              },
            ]}
          />
          {/* 0-B단: 아직 없는 기록 — 데이터 없는 구획은 숨기고, 빠진 것은 여기 한곳에(주인에게만) */}
          <MissingRecordsRow chips={missingChips} />

          {/* 1단 비대칭 히어로 벤토: [좌측: 국가 형태 · 현직 및 역대 국가수반] | [우측: 인터랙티브 지도 · 인구/영토/거시 제원] */}
          <BentoGridAsym $leftFr={1.34} $rightFr={1}>
            <ModernGovernanceAndLeadersHeroCard
              description={resolvedDescription}
              activePolitySeats={stats.civicSnapshot.activePolitySeats}
              currentHeads={stats.currentHeads}
              currentCabinet={stats.currentCabinet}
              historicalHeadCount={stats.historicalHeadCount}
              timeline={stats.executiveTimeline}
              regimeEras={stats.civicSnapshot.regimeEras}
              activeTenureId={activeMindMapTenureId ?? focusedTenureId}
              hideIncumbentHeads={false}
              onFocusTenure={(tid) =>
                setFocusedTenureState({ cid: country.id, tid })
              }
              onEditOverview={onEdit}
              onOpenPoliticalSystem={goPoliticalSystem}
              onOpenCabinets={(cabinetId) =>
                goGovernment('cabinets', cabinetId)
              }
              onOpenHeadsTab={() =>
                navigate(pathKeys.countryHeadsOfState(country.id))
              }
              onSelectPerson={(pid) => setPreviewPersonId(pid)}
            />

            <CompactGeoBentoCard
              country={country}
              cityCount={stats.cityCount}
              scaleMetrics={{
                popNum,
                popYearNote,
                areaNum,
                densityText,
                continentComparison: stats.continentComparison,
                economicIndicators,
                developmentIndicators,
                bondYields,
                onOpenDemographics: goStatsPyramid,
                onOpenEconomics: goStatsIndicators,
                onOpenBonds: goStatsBonds,
              }}
              onOpenRegions={goRegions}
            />
          </BentoGridAsym>

          {/* 2단 전폭: 행정내각 · 행정부 수장 얼굴 및 각 부처 장관 마인드맵 */}
          <ExecutiveMindMapBentoHero
            countryId={isModern ? country.id : undefined}
            historicalCountryId={!isModern ? country.id : undefined}
            countryName={country.name}
            countryIsoCode={country.isoCode}
            focusedTenureId={focusedTenureId}
            onActiveTenureChange={(tid) =>
              setActiveMindMapState((prev) =>
                prev?.cid === country.id && prev.tid === tid
                  ? prev
                  : { cid: country.id, tid },
              )
            }
            currentCabinetSummary={stats.currentCabinet}
            cabinetMindMapMode
            onVisibilityChange={(visible) =>
              setMindMapVisibleState((prev) =>
                prev?.cid === country.id && prev.visible === visible
                  ? prev
                  : { cid: country.id, visible },
              )
            }
            onOpenPoliticalSystem={goPoliticalSystem}
            onOpenCabinets={(cabinetId) =>
              goGovernment('cabinets', cabinetId)
            }
            onOpenMinistries={(departmentId) =>
              goGovernment('ministries', null, departmentId)
            }
            onSelectPerson={(pid) => setPreviewPersonId(pid)}
          />

          {/* 3~4단: 핵심 정치·법제·경제·인구 축 ([의회·정당·선거 → 헌법·법령·조약 → 교역·산업 → 인구 구조]) */}
          {coreDomainRows}

          {/* 5단: 국가 핵심 역사 흐름 (역사 연표 · 핵심 전환점) */}
          {stats.loading.events && stats.eventCount === 0 ? (
            <LedgerBentoCardSkeleton
              rows={4}
              showMetric={false}
              minHeight={184}
            />
          ) : (
            <ModernEventsCard
              eventCount={stats.eventCount}
              centuryBuckets={stats.eventCenturyDomainCounts}
              domainBreakdown={stats.eventDomainBreakdown}
              milestoneEvents={stats.milestoneEvents}
              warSummary={
                !hasMilitaryCard ? stats.warSummary : undefined
              }
              onSelectCentury={(cent) => goEventsCentury(cent)}
              onSelectCell={(cent, dom) => goEventsCentury(cent, dom)}
              onSelectEvent={(eid) => setPreviewEventId(eid)}
              onOpenEvents={goEvents}
              onOpenMilitary={goMilitary}
            />
          )}

          {/* 6단: 보조 도메인 ([국가 계보 · 과거 정치체 | 군사 · 전적]) */}
          {appendixDomainRows}

          {/* 하단: 최근 편집 ('아직 없는 기록'은 숫자 줄 아래로 올렸다) */}
          <ArchiveFootprintBar
            showMissing={false}
            filled={stats.completeness.filled}
            total={stats.completeness.total}
            totalRecords={totalRecords}
            missingChips={missingChips}
            recentActivity={stats.recentActivity}
            onSelectActivity={handleSelectActivity}
          />
        </BentoCanvas>

        {/* 미리보기 · 편집 모달 */}
        <EventInlineModal
          eventId={previewEventId}
          onClose={() => setPreviewEventId(null)}
          onNavigate={(eventId) => navigate(pathKeys.events.detail(eventId))}
        />
        <PersonInlineModal
          personId={previewPersonId}
          onClose={() => setPreviewPersonId(null)}
          onEdit={(personId) => {
            setPreviewPersonId(null)
            navigate(pathKeys.personsTimelineDetail(personId))
          }}
          onOpenDetail={(personId) => {
            setPreviewPersonId(null)
            navigate(pathKeys.personsTimelineDetail(personId))
          }}
        />
        {isModern && (
          <CountryDataManagerModal
            countryId={country.id}
            countryName={country.name}
            initialTab={dataManagerTab ?? 'indicators'}
            open={dataManagerTab !== null}
            onClose={() => setDataManagerTab(null)}
          />
        )}
      </S.DashboardRoot>
    </>
  )
}
