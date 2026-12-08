// src/pages/dashboard/dashboard.page.tsx
import { useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiArrowRight,
  FiArrowUpRight,
  FiBookOpen,
  FiCalendar,
  FiCompass,
  FiCpu,
  FiFilePlus,
  FiFlag,
  FiGlobe,
  FiLayers,
  FiPlus,
  FiSearch,
  FiShield,
  FiUsers,
} from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { useTheme } from 'styled-components'

import {
  domainAccent,
  domainLabel,
  EVENT_DOMAIN_ORDER,
  formatDomainPath,
  isEventDomainKey,
  type EventDomainKey,
} from '@/entities/event/model'
import { sessionQueryOptions } from '@/entities/session'
import { getAllCountries } from '@/shared/api/countries'
import { eventKeys } from '@/shared/api/event-query-keys'
import {
  EVENTS_LIMIT_ALL,
  getAllEvents,
  getEventsCount,
  getEventsOnThisDay,
  type EventResponseDto,
} from '@/shared/api/events'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import { militaryUnitApi } from '@/shared/api/military-unit'
import { getInfographicPersons } from '@/shared/api/persons'
import { treatyApi } from '@/shared/api/treaty'
import { pathKeys } from '@/shared/router'
import { useCommandPaletteStore } from '@/widgets/command-palette'
import type { CenturyDomainBucket } from '@/widgets/country/country-detail/model/use-country-dashboard-stats'
import { StackedCenturyDomainChart } from '@/widgets/country/country-detail/ui/dashboard-infographic/bento-primitives'
import { useEventRegisterModalUrl } from '@/widgets/event-form/model/use-event-register-modal-url'
import { EventRegisterModal } from '@/widgets/event-form/ui/event-register-modal'

import * as S from './dashboard.styles'

type DeckTab = 'feed' | 'infographic' | 'volume' | 'all'

/** 사건 응답에서 부호 있는 연도 추출 (BC는 음수, AD는 양수) */
function extractSignedEventYear(event: EventResponseDto): number | null {
  const anyEv = event as {
    startYear?: number | null
    startEra?: string | null
    startDate?: string | null
  }
  if (typeof anyEv.startYear === 'number' && Number.isFinite(anyEv.startYear)) {
    const absY = Math.abs(Math.trunc(anyEv.startYear))
    if (absY === 0) return null
    return String(anyEv.startEra ?? 'AD').toUpperCase() === 'BC' ? -absY : absY
  }
  const raw = anyEv.startDate?.trim()
  if (!raw) return null
  const bcMatch = raw.match(/^-(\d{1,6})/)
  if (bcMatch) {
    const y = Number(bcMatch[1])
    return Number.isFinite(y) && y > 0 ? -y : null
  }
  const adMatch = raw.match(/^(\d{1,4})/)
  if (adMatch) {
    const y = Number(adMatch[1])
    return Number.isFinite(y) && y > 0 ? y : null
  }
  const parsed = new Date(raw).getUTCFullYear()
  if (Number.isNaN(parsed) || parsed === 0) return null
  return parsed
}

function signedYearToCentury(signedYear: number): number | null {
  if (!Number.isFinite(signedYear) || signedYear === 0) return null
  const c =
    signedYear < 0
      ? -(Math.floor((Math.abs(signedYear) - 1) / 100) + 1)
      : Math.floor((signedYear - 1) / 100) + 1
  return Math.abs(c) <= 21 ? c : null
}

function eraLabelFromEvent(event: EventResponseDto): string | null {
  const y = extractSignedEventYear(event)
  if (y == null) return null
  if (y < 0) return `기원전 ${Math.abs(y)}년`
  return `${y}년`
}

function stripHtmlSummary(raw?: string | null): string | null {
  if (!raw) return null
  const cleaned = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length > 0 ? cleaned : null
}

const PlayIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M10 16.5l6-4.5-6-4.5v9z" />
  </svg>
)

/** 사건 카드 1개 — 기존 홈 EventCard 디자인틀 유지 + 분야 색상 바·HTML 요약 정제 */
function EventCardItem({ event }: { event: EventResponseDto }) {
  const navigate = useNavigate()
  const theme = useTheme()
  const era = eraLabelFromEvent(event)
  const category = formatDomainPath(event.domain, event.type)
  const summary = stripHtmlSummary(event.description)
  const accent = domainAccent(event.domain, theme.mode)

  return (
    <S.EventCard
      type="button"
      $accentColor={accent}
      onClick={() => navigate(pathKeys.events.detail(event.id))}
    >
      <S.EventTitle>{event.title}</S.EventTitle>
      {(era || category) && (
        <S.CardMetaRow>
          {era && <span>{era}</span>}
          {era && category && <S.MetaDot />}
          {category && <span>{category}</span>}
        </S.CardMetaRow>
      )}
      {summary && <S.DescLine>{summary}</S.DescLine>}
      <S.CardFooter>
        <S.OpenChip>
          <PlayIcon />
          자세히 보기
        </S.OpenChip>
      </S.CardFooter>
    </S.EventCard>
  )
}

/** 9대 사건 분야 SVG 멀티 세그먼트 도넛 링 + 수평 비례 바 카드 */
function EventDomainInfographicCard({
  domainBreakdown,
  totalSampled,
  onSelectDomain,
  onOpenEvents,
}: {
  domainBreakdown: Array<{ domain: EventDomainKey; count: number }>
  totalSampled: number
  onSelectDomain: (domain: EventDomainKey) => void
  onOpenEvents: () => void
}) {
  const theme = useTheme()
  const [hoveredDomain, setHoveredDomain] = useState<EventDomainKey | null>(
    null,
  )
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const maxDomainCount = Math.max(1, ...domainBreakdown.map((d) => d.count))

  const donutArcs = useMemo(() => {
    if (totalSampled <= 0) return []
    let cumulative = 0
    return domainBreakdown
      .filter((d) => d.count > 0)
      .map((d) => {
        const fraction = d.count / totalSampled
        const dashLength = Math.max(0, fraction * circumference - 1.5)
        const dashOffset = -cumulative * circumference
        cumulative += fraction
        return {
          key: d.domain,
          count: d.count,
          sharePct: Math.round(fraction * 100),
          color: domainAccent(d.domain, theme.mode),
          dashArray: `${dashLength} ${Math.max(0, circumference - dashLength)}`,
          dashOffset,
        }
      })
  }, [domainBreakdown, totalSampled, circumference, theme.mode])

  const activeHoverItem = hoveredDomain
    ? (donutArcs.find((a) => a.key === hoveredDomain) ?? null)
    : null

  return (
    <S.SurfaceCard aria-label="사건 9대 분야 분포">
      <S.CardHeader>
        <S.CardTitleGroup>
          <S.CardTitle>9대 사건 분야 비중</S.CardTitle>
          <S.CardBadge>
            {domainBreakdown.filter((d) => d.count > 0).length}개 분야
          </S.CardBadge>
        </S.CardTitleGroup>
        <S.ViewAllButton type="button" onClick={onOpenEvents}>
          사건 총람
          <FiArrowUpRight size={12} aria-hidden />
        </S.ViewAllButton>
      </S.CardHeader>

      {totalSampled === 0 ? (
        <S.EmptyState>아직 집계할 사건 데이터가 없습니다.</S.EmptyState>
      ) : (
        <S.DomainInfographicBody>
          <S.DonutWrap>
            <svg width={100} height={100} viewBox="0 0 100 100" aria-hidden>
              <circle
                cx={50}
                cy={50}
                r={radius}
                fill="none"
                stroke={
                  theme.mode === 'dark'
                    ? 'rgba(255,255,255,0.08)'
                    : 'rgba(15,23,42,0.06)'
                }
                strokeWidth={10}
              />
              <g transform="rotate(-90 50 50)">
                {donutArcs.map((arc) => {
                  const isHovered = hoveredDomain === arc.key
                  const isDimmed =
                    Boolean(hoveredDomain) && hoveredDomain !== arc.key
                  return (
                    <circle
                      key={arc.key}
                      cx={50}
                      cy={50}
                      r={radius}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={isHovered ? 12.5 : 10}
                      strokeOpacity={isDimmed ? 0.35 : 1}
                      strokeDasharray={arc.dashArray}
                      strokeDashoffset={arc.dashOffset}
                      style={{ cursor: 'pointer', transition: 'all 0.14s ease' }}
                      onMouseEnter={() => setHoveredDomain(arc.key)}
                      onMouseLeave={() => setHoveredDomain(null)}
                      onClick={() => onSelectDomain(arc.key)}
                    />
                  )
                })}
              </g>
            </svg>
            <S.DonutCenter>
              {activeHoverItem ? (
                <>
                  <S.DonutTotalNum style={{ color: activeHoverItem.color }}>
                    {activeHoverItem.sharePct}%
                  </S.DonutTotalNum>
                  <S.DonutTotalLabel>
                    {domainLabel(activeHoverItem.key)} ·{' '}
                    {activeHoverItem.count.toLocaleString('ko-KR')}
                  </S.DonutTotalLabel>
                </>
              ) : (
                <>
                  <S.DonutTotalNum>
                    {totalSampled.toLocaleString('ko-KR')}
                  </S.DonutTotalNum>
                  <S.DonutTotalLabel>집계 사건</S.DonutTotalLabel>
                </>
              )}
            </S.DonutCenter>
          </S.DonutWrap>

          <S.DomainBarList>
            {domainBreakdown
              .filter((item) => item.count > 0)
              .map((item) => {
                const color = domainAccent(item.domain, theme.mode)
                const barPct = Math.max(
                  5,
                  Math.round((item.count / maxDomainCount) * 100),
                )
                const sharePct = Math.round((item.count / totalSampled) * 100)
                return (
                  <S.DomainBarRow
                    key={item.domain}
                    type="button"
                    $active={hoveredDomain === item.domain}
                    $dimmed={
                      Boolean(hoveredDomain) && hoveredDomain !== item.domain
                    }
                    onMouseEnter={() => setHoveredDomain(item.domain)}
                    onMouseLeave={() => setHoveredDomain(null)}
                    onClick={() => onSelectDomain(item.domain)}
                    title={`${domainLabel(item.domain)} 분야 사건 목록 열기`}
                  >
                    <S.DomainLabelCell>
                      <S.DomainSwatch $color={color} />
                      <span>{domainLabel(item.domain)}</span>
                    </S.DomainLabelCell>
                    <S.DomainTrack>
                      <S.DomainFill $pct={barPct} $color={color} />
                    </S.DomainTrack>
                    <S.DomainStatCell>
                      {item.count.toLocaleString('ko-KR')} ({sharePct}%)
                    </S.DomainStatCell>
                  </S.DomainBarRow>
                )
              })}
          </S.DomainBarList>
        </S.DomainInfographicBody>
      )}
    </S.SurfaceCard>
  )
}

export default function DashboardPage() {
  const theme = useTheme()
  const navigate = useNavigate()
  const openCommandPalette = useCommandPaletteStore((s) => s.openPalette)
  const { data: user } = useQuery(sessionQueryOptions)
  const displayName = user?.account ?? null

  const [deckTab, setDeckTab] = useState<DeckTab>('feed')
  const [studioPrompt, setStudioPrompt] = useState('')
  const [eraAxisMode, setEraAxisMode] = useState<
    'events' | 'persons' | 'polities'
  >('events')

  const {
    isOpen: createEventOpen,
    open: openCreateEvent,
    close: closeCreateEvent,
    onDirtyChange: onCreateEventDirtyChange,
  } = useEventRegisterModalUrl()

  useEffect(() => {
    document.body.setAttribute('data-dashboard', 'true')
    const globalBg = document.getElementById('global-bg')
    if (globalBg) globalBg.style.display = 'none'

    return () => {
      document.body.removeAttribute('data-dashboard')
      const gb = document.getElementById('global-bg')
      if (gb) gb.style.display = ''
    }
  }, [])

  const today = useMemo(() => {
    const now = new Date()
    return { month: now.getMonth() + 1, day: now.getDate() }
  }, [])

  // --- 경량·캐시 공유 아카이브 볼륨 & 큐레이션 쿼리 ---
  const { data: countries = [] } = useQuery({
    queryKey: ['countries'],
    queryFn: getAllCountries,
    staleTime: 5 * 60_000,
  })

  const { data: historicalCountries = [] } = useQuery({
    queryKey: ['historical-countries'],
    queryFn: getAllHistoricalCountries,
    staleTime: 5 * 60_000,
  })

  const { data: persons = [] } = useQuery({
    queryKey: ['persons', 'infographic'],
    queryFn: getInfographicPersons,
    staleTime: 5 * 60_000,
  })

  const { data: totalEventsCount } = useQuery({
    queryKey: ['dashboard-events-count'],
    queryFn: () => getEventsCount({ includeSubEvents: true }),
    staleTime: 3 * 60_000,
  })

  const { data: allSampledEvents = [], isLoading: isInfographicLoading } =
    useQuery({
      queryKey: ['dashboard-events-overview'],
      queryFn: () =>
        getAllEvents({ limit: EVENTS_LIMIT_ALL, includeSubEvents: true }),
      staleTime: 5 * 60_000,
    })

  const { data: militaryUnits = [] } = useQuery({
    queryKey: ['military-units', 'global-catalog'],
    queryFn: () => militaryUnitApi.getAll(),
    staleTime: 5 * 60_000,
  })

  const { data: treatyMeta } = useQuery({
    queryKey: ['treaties', 'dashboard-total'],
    queryFn: () => treatyApi.getAll({ take: 1 }),
    staleTime: 5 * 60_000,
  })

  const { data: onThisDayEvents = [] } = useQuery({
    queryKey: ['dashboard-on-this-day', today.month, today.day],
    queryFn: () =>
      getEventsOnThisDay({ month: today.month, day: today.day, limit: 2 }),
    staleTime: 30 * 60_000,
  })

  const {
    data: recentEvents = [],
    isLoading: isRecentLoading,
    isError: isRecentError,
  } = useQuery({
    queryKey: [...eventKeys.dashboardRecent(), 4],
    queryFn: () => getAllEvents({ limit: 4, createdSinceDays: 36500 }),
    staleTime: 60_000,
  })

  // --- 세기별 사건 밀도 & 9대 분야 인포그래픽 집계 ---
  const { centuryBuckets, domainBreakdown, sampledTotal } = useMemo(() => {
    const centuryMap = new Map<number, Record<string, number>>()
    const domainCounts: Record<EventDomainKey, number> = {
      POLITICS: 0,
      DIPLOMACY: 0,
      MILITARY: 0,
      ECONOMY: 0,
      SOCIETY: 0,
      CULTURE: 0,
      RELIGION: 0,
      SCIENCE: 0,
      OTHER: 0,
    }

    for (const ev of allSampledEvents) {
      const domKey: EventDomainKey = isEventDomainKey(ev.domain)
        ? ev.domain
        : 'OTHER'
      domainCounts[domKey] += 1

      const signedYear = extractSignedEventYear(ev)
      const century =
        signedYear != null ? signedYearToCentury(signedYear) : null
      if (century != null) {
        const bucket = centuryMap.get(century) ?? {}
        bucket[domKey] = (bucket[domKey] ?? 0) + 1
        centuryMap.set(century, bucket)
      }
    }

    const sortedBuckets: CenturyDomainBucket[] = Array.from(
      centuryMap.entries(),
    )
      .sort(([a], [b]) => a - b)
      .map(([century, domains]) => ({
        century,
        total: Object.values(domains).reduce((acc, v) => acc + v, 0),
        domains,
      }))

    const sortedDomains = EVENT_DOMAIN_ORDER.map((domain) => ({
      domain,
      count: domainCounts[domain],
    })).sort((a, b) => b.count - a.count)

    return {
      centuryBuckets: sortedBuckets,
      domainBreakdown: sortedDomains,
      sampledTotal: allSampledEvents.length,
    }
  }, [allSampledEvents])

  const personCenturyBuckets = useMemo(() => {
    const map = new Map<number, number>()
    for (const p of persons) {
      const anyP = p as {
        birthYear?: number | null
        birthEra?: string | null
        floruitStartYear?: number | null
        floruitEra?: string | null
        birthDate?: string | null
      }
      let signed: number | null = null
      if (typeof anyP.birthYear === 'number' && Number.isFinite(anyP.birthYear)) {
        signed =
          String(anyP.birthEra ?? 'AD').toUpperCase() === 'BC'
            ? -Math.abs(anyP.birthYear)
            : Math.abs(anyP.birthYear)
      } else if (
        typeof anyP.floruitStartYear === 'number' &&
        Number.isFinite(anyP.floruitStartYear)
      ) {
        signed =
          String(anyP.floruitEra ?? 'AD').toUpperCase() === 'BC'
            ? -Math.abs(anyP.floruitStartYear)
            : Math.abs(anyP.floruitStartYear)
      } else if (anyP.birthDate) {
        const m = /^(-?\d{1,6})/.exec(anyP.birthDate.trim())
        if (m) signed = Number(m[1])
      }
      const c = signed != null ? signedYearToCentury(signed) : null
      if (c != null) map.set(c, (map.get(c) ?? 0) + 1)
    }
    return [...map.entries()]
      .sort(([a], [b]) => a - b)
      .map(([century, count]) => ({ century, count }))
  }, [persons])

  const polityCenturyBuckets = useMemo(() => {
    const map = new Map<number, number>()
    for (const hc of historicalCountries) {
      const sY =
        hc.startYear != null
          ? hc.startEra === 'BC'
            ? -Math.abs(hc.startYear)
            : Math.abs(hc.startYear)
          : null
      const eY =
        hc.endYear != null
          ? hc.endEra === 'BC'
            ? -Math.abs(hc.endYear)
            : Math.abs(hc.endYear)
          : sY
      if (sY == null) continue
      const cStart = signedYearToCentury(sY)
      const cEnd = eY != null ? signedYearToCentury(eY) : cStart
      if (cStart == null || cEnd == null) continue
      const lo = Math.max(-21, Math.min(cStart, cEnd))
      const hi = Math.min(21, Math.max(cStart, cEnd))
      for (let c = lo; c <= hi; c += 1) {
        if (c === 0) continue
        map.set(c, (map.get(c) ?? 0) + 1)
      }
    }
    return [...map.entries()]
      .sort(([a], [b]) => a - b)
      .map(([century, count]) => ({ century, count }))
  }, [historicalCountries])

  const effectiveEventTotal = totalEventsCount ?? sampledTotal
  const treatyTotal = treatyMeta?.total ?? 0
  const totalCountriesCount = countries.length + historicalCountries.length

  const showFeed = deckTab === 'feed' || deckTab === 'all'
  const showInfographic = deckTab === 'infographic' || deckTab === 'all'
  const showVolume = deckTab === 'volume' || deckTab === 'all'

  const visibleRecentEvents = recentEvents.slice(0, 4)

  const handleStudioPromptSubmit = (ev: React.FormEvent) => {
    ev.preventDefault()
    const q = studioPrompt.trim()
    if (q) {
      navigate(`/ai-copilot?q=${encodeURIComponent(q)}`)
    } else {
      navigate('/ai-copilot')
    }
  }

  return (
    <S.DashboardContainer
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      <S.StudioInner>
        {/* 1. Google AI Studio 홈 히어로 & 프롬프트 캡슐 */}
        <S.HeroSection>
          <S.HeroHeader>
            <S.StudioEyebrow>
              <span>✦</span>
              <span>
                Papyrus AI Studio · {today.month}월 {today.day}일
              </span>
            </S.StudioEyebrow>
            <S.HeroTitle>
              {displayName ? `${displayName}님, ` : ''}무엇을{' '}
              <span className="gradient">탐색하거나 기록</span>할까요?
            </S.HeroTitle>
            <S.HeroSubtitle>
              사료·조약·법령 원문에 근거한 AI 리서치와 세계사 국가·사건·인물 아카이브를 한 워크스페이스에서 다룹니다.
            </S.HeroSubtitle>
          </S.HeroHeader>

          <S.PromptCapsule onSubmit={handleStudioPromptSubmit}>
            <S.PromptInput
              value={studioPrompt}
              onChange={(ev) => setStudioPrompt(ev.target.value)}
              placeholder="사건·조약·법령 근거를 질문해 보세요 (예: 난징 조약의 주요 조항과 외교적 여파는?)"
              aria-label="사료 리서치 질문 입력"
            />
            <S.PromptFooter>
              <S.PromptQuickChips>
                <S.CapsuleActionChip
                  type="button"
                  onClick={openCommandPalette}
                >
                  <FiSearch size={13} />
                  통합 검색 (⌘K)
                </S.CapsuleActionChip>
                <S.CapsuleActionChip
                  type="button"
                  onClick={() => navigate('/ai-copilot?tab=ingest')}
                >
                  <FiFilePlus size={13} />
                  문서로 초안 추출
                </S.CapsuleActionChip>
                <S.CapsuleActionChip
                  type="button"
                  onClick={openCreateEvent}
                >
                  <FiPlus size={13} />
                  새 사건 등록
                </S.CapsuleActionChip>
              </S.PromptQuickChips>

              <S.PromptSubmitBtn type="submit">
                <span>리서치 실행</span>
                <FiArrowRight size={14} />
              </S.PromptSubmitBtn>
            </S.PromptFooter>
          </S.PromptCapsule>
        </S.HeroSection>

        {/* 2. Google AI Studio 4열 Quick-Start 카드 그리드 */}
        <S.StudioCardsGrid>
          <S.StudioFeatureCard
            type="button"
            onClick={() => navigate('/ai-copilot')}
          >
            <S.StudioCardTop>
              <S.StudioCardIconBadge>
                <FiCpu size={17} />
              </S.StudioCardIconBadge>
              <S.StudioCardArrow>
                <FiArrowUpRight size={15} />
              </S.StudioCardArrow>
            </S.StudioCardTop>
            <S.StudioCardBody>
              <S.StudioCardTitle>사료 질의 플레이그라운드</S.StudioCardTitle>
              <S.StudioCardDesc>
                사건 본문·조약 조항·출처 인용을 각주와 함께 대조합니다
              </S.StudioCardDesc>
            </S.StudioCardBody>
          </S.StudioFeatureCard>

          <S.StudioFeatureCard
            type="button"
            onClick={() => navigate('/ai-copilot?tab=ingest')}
          >
            <S.StudioCardTop>
              <S.StudioCardIconBadge>
                <FiFilePlus size={17} />
              </S.StudioCardIconBadge>
              <S.StudioCardArrow>
                <FiArrowUpRight size={15} />
              </S.StudioCardArrow>
            </S.StudioCardTop>
            <S.StudioCardBody>
              <S.StudioCardTitle>문서 구조화 등록</S.StudioCardTitle>
              <S.StudioCardDesc>
                원문 텍스트·PDF에서 사건·조약·측정 수치를 자동 추출합니다
              </S.StudioCardDesc>
            </S.StudioCardBody>
          </S.StudioFeatureCard>

          <S.StudioFeatureCard
            type="button"
            onClick={() => navigate(pathKeys.country())}
          >
            <S.StudioCardTop>
              <S.StudioCardIconBadge>
                <FiGlobe size={17} />
              </S.StudioCardIconBadge>
              <S.StudioCardArrow>
                <FiArrowUpRight size={15} />
              </S.StudioCardArrow>
            </S.StudioCardTop>
            <S.StudioCardBody>
              <S.StudioCardTitle>국가 · 정치체 아틀라스</S.StudioCardTitle>
              <S.StudioCardDesc>
                {totalCountriesCount > 0
                  ? `현대 주권국 · 역사 정치체 ${totalCountriesCount.toLocaleString('ko-KR')}개 수록`
                  : '현대 국가 및 역사 정치체 계보·내각·법령'}
              </S.StudioCardDesc>
            </S.StudioCardBody>
          </S.StudioFeatureCard>

          <S.StudioFeatureCard
            type="button"
            onClick={() => navigate(pathKeys.events.root())}
          >
            <S.StudioCardTop>
              <S.StudioCardIconBadge>
                <FiCalendar size={17} />
              </S.StudioCardIconBadge>
              <S.StudioCardArrow>
                <FiArrowUpRight size={15} />
              </S.StudioCardArrow>
            </S.StudioCardTop>
            <S.StudioCardBody>
              <S.StudioCardTitle>사건 연대표 총람</S.StudioCardTitle>
              <S.StudioCardDesc>
                {effectiveEventTotal > 0
                  ? `등록된 역사 사건 ${effectiveEventTotal.toLocaleString('ko-KR')}건 탐색`
                  : '시대·분야별 세계사 사건 카탈로그'}
              </S.StudioCardDesc>
            </S.StudioCardBody>
          </S.StudioFeatureCard>
        </S.StudioCardsGrid>

        {/* 3. 도메인 바로가기 알약 바 */}
        <S.DomainPillStrip>
          <S.TextButton
            type="button"
            onClick={() => navigate(pathKeys.personsTimeline())}
          >
            <FiUsers size={13} aria-hidden />
            인물 아카이브
            {persons.length > 0 && (
              <span className="count">
                {persons.length.toLocaleString('ko-KR')}
              </span>
            )}
          </S.TextButton>

          <S.TextButton
            type="button"
            onClick={() => navigate(pathKeys.government.list())}
          >
            <FiLayers size={13} aria-hidden />
            정부 · 내각
          </S.TextButton>

          <S.TextButton
            type="button"
            onClick={() => navigate(pathKeys.military())}
          >
            <FiShield size={13} aria-hidden />
            군사 편제
            {militaryUnits.length > 0 && (
              <span className="count">
                {militaryUnits.length.toLocaleString('ko-KR')}
              </span>
            )}
          </S.TextButton>

          <S.TextButton
            type="button"
            onClick={() => navigate(pathKeys.treaties.list())}
          >
            <FiFlag size={13} aria-hidden />
            조약 카탈로그
            {treatyTotal > 0 && (
              <span className="count">
                {treatyTotal.toLocaleString('ko-KR')}
              </span>
            )}
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.headsOfState())}
          >
            수장 비교
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.headsOfStateAtlas())}
          >
            수장 지도
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.dynasty())}
          >
            왕조 · 가문
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.personGroups())}
          >
            집단 · 계파
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.companies.root())}
          >
            기업 · 상단
          </S.TextButton>

          <S.TextButton
            type="button"
            $subtle
            onClick={() => navigate(pathKeys.sources())}
          >
            <FiBookOpen size={13} aria-hidden />
            출처 서고
          </S.TextButton>
        </S.DomainPillStrip>

        {/* 4. 최근 기록 · 시대/분야 인포그래픽 · 수록 규모 */}
        <S.BottomSection>
          <S.DeckModeBar>
            <S.DeckTabGroup role="tablist" aria-label="홈 하단 보드 전환">
              <S.DeckTabBtn
                type="button"
                role="tab"
                aria-selected={deckTab === 'feed'}
                $active={deckTab === 'feed'}
                onClick={() => setDeckTab('feed')}
              >
                최근 · 오늘의 사건
              </S.DeckTabBtn>
              <S.DeckTabBtn
                type="button"
                role="tab"
                aria-selected={deckTab === 'infographic'}
                $active={deckTab === 'infographic'}
                onClick={() => setDeckTab('infographic')}
              >
                시대 · 분야 인포그래픽
              </S.DeckTabBtn>
              <S.DeckTabBtn
                type="button"
                role="tab"
                aria-selected={deckTab === 'volume'}
                $active={deckTab === 'volume'}
                onClick={() => setDeckTab('volume')}
              >
                수록 규모 총람
                <S.DeckTabCount>6</S.DeckTabCount>
              </S.DeckTabBtn>
            </S.DeckTabGroup>

            <S.ViewAllButton
              type="button"
              onClick={() =>
                setDeckTab((prev) => (prev === 'all' ? 'feed' : 'all'))
              }
            >
              {deckTab === 'all' ? '기본 보기로 접기' : '모두 펼쳐보기'}
            </S.ViewAllButton>
          </S.DeckModeBar>

          {/* 1) 기존 홈 주력 섹션: 역사 속 오늘 + 최근 사건 2열 카드 */}
          {showFeed && (
            <>
              {onThisDayEvents.length > 0 && (
                <S.Section>
                  <S.SectionHeader>
                    <S.SectionTitle>
                      역사 속 오늘 · {today.month}월 {today.day}일
                    </S.SectionTitle>
                  </S.SectionHeader>
                  <S.EventGrid>
                    {onThisDayEvents.map((ev) => (
                      <EventCardItem key={ev.id} event={ev} />
                    ))}
                  </S.EventGrid>
                </S.Section>
              )}

              <S.Section>
                <S.SectionHeader>
                  <S.SectionTitle>최근 사건</S.SectionTitle>
                  <S.ViewAllButton
                    type="button"
                    onClick={() => navigate(pathKeys.events.root())}
                  >
                    전체 보기
                  </S.ViewAllButton>
                </S.SectionHeader>

                <S.EventGrid>
                  {isRecentLoading ? (
                    <S.EmptyState>불러오는 중…</S.EmptyState>
                  ) : isRecentError ? (
                    <S.EmptyState>최근 사건을 불러오지 못했습니다.</S.EmptyState>
                  ) : visibleRecentEvents.length === 0 ? (
                    <S.EmptyState>아직 등록된 사건이 없습니다.</S.EmptyState>
                  ) : (
                    visibleRecentEvents.map((ev) => (
                      <EventCardItem key={ev.id} event={ev} />
                    ))
                  )}
                </S.EventGrid>
              </S.Section>
            </>
          )}

          {/* 2) 시대별 3축 밀도 & 9대 분야 도넛 인포그래픽 */}
          {showInfographic && (
            <S.InfographicGrid>
              <S.SurfaceCard aria-label="세기별 역사 아카이브 밀도 히스토그램">
                <S.CardHeader>
                  <S.CardTitleGroup>
                    <S.CardTitle>
                      {eraAxisMode === 'events'
                        ? '세기별 사건 밀도'
                        : eraAxisMode === 'persons'
                          ? '세기별 인물 밀도'
                          : '세기별 존속 정치체'}
                    </S.CardTitle>
                  </S.CardTitleGroup>

                  <S.EraModeSwitch
                    role="tablist"
                    aria-label="세기별 밀도 기준 전환"
                  >
                    <S.EraModeBtn
                      type="button"
                      $active={eraAxisMode === 'events'}
                      onClick={() => setEraAxisMode('events')}
                    >
                      사건 ({centuryBuckets.length})
                    </S.EraModeBtn>
                    <S.EraModeBtn
                      type="button"
                      $active={eraAxisMode === 'persons'}
                      onClick={() => setEraAxisMode('persons')}
                    >
                      인물 ({personCenturyBuckets.length})
                    </S.EraModeBtn>
                    <S.EraModeBtn
                      type="button"
                      $active={eraAxisMode === 'polities'}
                      onClick={() => setEraAxisMode('polities')}
                    >
                      정치체 ({polityCenturyBuckets.length})
                    </S.EraModeBtn>
                  </S.EraModeSwitch>
                </S.CardHeader>

                {eraAxisMode === 'events' ? (
                  isInfographicLoading ? (
                    <S.EmptyState>세기별 분포를 집계하는 중…</S.EmptyState>
                  ) : centuryBuckets.length === 0 ? (
                    <S.EmptyState>
                      연대가 입력된 사건 기록이 아직 없습니다.
                    </S.EmptyState>
                  ) : (
                    <StackedCenturyDomainChart
                      buckets={centuryBuckets}
                      domainBreakdown={domainBreakdown}
                      onSelectCentury={(century) =>
                        navigate(`${pathKeys.events.root()}?century=${century}`)
                      }
                    />
                  )
                ) : eraAxisMode === 'persons' ? (
                  personCenturyBuckets.length === 0 ? (
                    <S.EmptyState>
                      연대가 입력된 인물 기록이 아직 없습니다.
                    </S.EmptyState>
                  ) : (
                    <S.SimpleCenturyBarsRow>
                      {(() => {
                        const maxP = Math.max(
                          1,
                          ...personCenturyBuckets.map((b) => b.count),
                        )
                        return personCenturyBuckets.map((b) => (
                          <S.SimpleCenturyCol
                            key={b.century}
                            type="button"
                            onClick={() => navigate(pathKeys.personsTimeline())}
                            title={`${b.century < 0 ? `기원전 ${Math.abs(b.century)}세기` : `${b.century}세기`}: 인물 ${b.count}명`}
                          >
                            <S.SimpleCenturyCount>
                              {b.count}
                            </S.SimpleCenturyCount>
                            <S.SimpleCenturyTrack>
                              <S.SimpleCenturyFill
                                $color={
                                  theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'
                                }
                                style={{
                                  height: `${Math.max(8, Math.round((b.count / maxP) * 100))}%`,
                                }}
                              />
                            </S.SimpleCenturyTrack>
                            <S.SimpleCenturyLabel>
                              {b.century < 0
                                ? `BC${Math.abs(b.century)}`
                                : `${b.century}c`}
                            </S.SimpleCenturyLabel>
                          </S.SimpleCenturyCol>
                        ))
                      })()}
                    </S.SimpleCenturyBarsRow>
                  )
                ) : polityCenturyBuckets.length === 0 ? (
                  <S.EmptyState>
                    존속 연대가 입력된 역사 정치체가 없습니다.
                  </S.EmptyState>
                ) : (
                  <S.SimpleCenturyBarsRow>
                    {(() => {
                      const maxH = Math.max(
                        1,
                        ...polityCenturyBuckets.map((b) => b.count),
                      )
                      return polityCenturyBuckets.map((b) => (
                        <S.SimpleCenturyCol
                          key={b.century}
                          type="button"
                          onClick={() => navigate(pathKeys.country())}
                          title={`${b.century < 0 ? `기원전 ${Math.abs(b.century)}세기` : `${b.century}세기`}: 존속 정치체 ${b.count}개`}
                        >
                          <S.SimpleCenturyCount>{b.count}</S.SimpleCenturyCount>
                          <S.SimpleCenturyTrack>
                            <S.SimpleCenturyFill
                              $color={
                                theme.mode === 'dark' ? '#fcd34d' : '#d97706'
                              }
                              style={{
                                height: `${Math.max(8, Math.round((b.count / maxH) * 100))}%`,
                              }}
                            />
                          </S.SimpleCenturyTrack>
                          <S.SimpleCenturyLabel>
                            {b.century < 0
                              ? `BC${Math.abs(b.century)}`
                              : `${b.century}c`}
                          </S.SimpleCenturyLabel>
                        </S.SimpleCenturyCol>
                      ))
                    })()}
                  </S.SimpleCenturyBarsRow>
                )}
              </S.SurfaceCard>

              <EventDomainInfographicCard
                domainBreakdown={domainBreakdown}
                totalSampled={sampledTotal}
                onSelectDomain={(domainKey) =>
                  navigate(`${pathKeys.events.root()}?cat=${domainKey}`)
                }
                onOpenEvents={() => navigate(pathKeys.events.root())}
              />
            </S.InfographicGrid>
          )}

          {/* 3) 6대 도메인 아카이브 수록 규모 총람 */}
          {showVolume && (
            <S.VolumeGrid aria-label="도메인별 수록 규모">
              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.country())}
              >
                <S.VolumeTop>
                  <span>현대 주권국</span>
                  <FiGlobe size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {countries.length.toLocaleString('ko-KR')}
                  <S.VolumeUnit>개국</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>글로벌 아틀라스 · 국력 지표</S.VolumeDesc>
              </S.VolumeCard>

              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.country())}
              >
                <S.VolumeTop>
                  <span>역사 정치체</span>
                  <FiCompass size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {historicalCountries.length.toLocaleString('ko-KR')}
                  <S.VolumeUnit>개국</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>왕조 · 제국 · 고대~근현대 정권</S.VolumeDesc>
              </S.VolumeCard>

              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.personsTimeline())}
              >
                <S.VolumeTop>
                  <span>등록 인물</span>
                  <FiUsers size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {persons.length.toLocaleString('ko-KR')}
                  <S.VolumeUnit>명</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>생애 연표 · 가계도 · 관직 이력</S.VolumeDesc>
              </S.VolumeCard>

              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.events.root())}
              >
                <S.VolumeTop>
                  <span>역사 사건</span>
                  <FiCalendar size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {effectiveEventTotal.toLocaleString('ko-KR')}
                  <S.VolumeUnit>건</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>하위 국면·전투 포함 전체 기록</S.VolumeDesc>
              </S.VolumeCard>

              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.military())}
              >
                <S.VolumeTop>
                  <span>군사 편제</span>
                  <FiShield size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {militaryUnits.length.toLocaleString('ko-KR')}
                  <S.VolumeUnit>개 부대</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>지휘 계통 · 참전 ORBAT 카탈로그</S.VolumeDesc>
              </S.VolumeCard>

              <S.VolumeCard
                type="button"
                onClick={() => navigate(pathKeys.treaties.list())}
              >
                <S.VolumeTop>
                  <span>체결 조약</span>
                  <FiFlag size={13} aria-hidden />
                </S.VolumeTop>
                <S.VolumeValue>
                  {treatyTotal.toLocaleString('ko-KR')}
                  <S.VolumeUnit>건</S.VolumeUnit>
                </S.VolumeValue>
                <S.VolumeDesc>강화 · 동맹 · 국경 · 통상 협정</S.VolumeDesc>
              </S.VolumeCard>
            </S.VolumeGrid>
          )}
        </S.BottomSection>
      </S.StudioInner>

      <EventRegisterModal
        isOpen={createEventOpen}
        onClose={closeCreateEvent}
        onDirtyChange={onCreateEventDirtyChange}
      />
    </S.DashboardContainer>
  )
}
