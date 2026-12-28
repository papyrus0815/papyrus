// src/pages/dashboard/dashboard.page.tsx
import { type FormEvent, useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  LuArrowRight,
  LuChevronRight,
  LuCompass,
  LuDices,
  LuFilePen,
  LuHourglass,
  LuPlus,
  LuSearch,
  LuSparkles,
  LuStar,
} from 'react-icons/lu'
import { useNavigate } from 'react-router-dom'
import { useTheme } from 'styled-components'

import { domainAccent } from '@/entities/event/model'
import { sessionQueryOptions } from '@/entities/session'
import { eventKeys } from '@/shared/api/event-query-keys'
import {
  EVENTS_LIMIT_ALL,
  getAllEvents,
  getEventsOnThisDay,
  type EventResponseDto,
} from '@/shared/api/events'
import { useBookmarks } from '@/shared/hooks/use-bookmarks.hook'
import { useRecentEvents } from '@/shared/hooks/use-recent-events.hook'
import { pathKeys } from '@/shared/router'
import { useCommandPaletteStore } from '@/widgets/command-palette'
import {
  type EventDraftEnvelope,
  formatDraftSummaryLabel,
  readEventDraft,
} from '@/widgets/event-form/lib/use-event-draft'
import { useEventRegisterModalUrl } from '@/widgets/event-form/model/use-event-register-modal-url'
import { EventRegisterModal } from '@/widgets/event-form/ui/event-register-modal'

import * as S from './dashboard.styles'

type DeskTab = 'thisMonth' | 'recentViewed' | 'bookmarks' | 'gaps' | 'latest'

const CLOCK_FORMAT_STORAGE_KEY = 'papyrus:dashboard:clock-24h'
const WEEKDAYS_KO = [
  '일요일',
  '월요일',
  '화요일',
  '수요일',
  '목요일',
  '금요일',
  '토요일',
] as const

const ERA_JUMPS: ReadonlyArray<{
  label: string
  href: string
  title: string
}> = [
  {
    label: '고대',
    href: '/events/?century=-21&centuryTo=5',
    title: '기원전 ~ 5세기 고대사 연대표',
  },
  {
    label: '중세',
    href: '/events/?century=6&centuryTo=15',
    title: '6 ~ 15세기 중세사 연대표',
  },
  {
    label: '근세',
    href: '/events/?century=16&centuryTo=18',
    title: '16 ~ 18세기 근세사 연대표',
  },
  {
    label: '19세기',
    href: '/events/?century=19',
    title: '19세기 근대사 연대표',
  },
  {
    label: '현대',
    href: '/events/?century=20&centuryTo=21',
    title: '20 ~ 21세기 현대사 연대표',
  },
]

function padTwoDigits(num: number): string {
  return String(num).padStart(2, '0')
}

function resolveMoodToneByHour(hour: number): S.MoodTone {
  if (hour < 6) return 'indigo'
  if (hour < 12) return 'amber'
  if (hour < 18) return 'sky'
  return 'violet'
}

/**
 * 입력창에 순수 연도('1592', '1592년', '기원전 221', 'BC 44', '-221')가 들어오면
 * 부호 있는 연도로 해석해 그 해의 세계 수장 지도 아틀라스로 시간여행할 수 있게 한다.
 */
export function parseHistoricalYearInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const bcMatch = trimmed.match(/^(?:기원전|BC|B\.C\.)\s*(\d{1,4})\s*년?$/i)
  if (bcMatch) {
    const absYear = Number(bcMatch[1])
    return absYear > 0 && absYear <= 3000 ? -absYear : null
  }
  const signedMatch = trimmed.match(/^(-?\d{1,4})\s*년?$/)
  if (!signedMatch) return null
  const yearVal = Number(signedMatch[1])
  if (!Number.isInteger(yearVal) || yearVal === 0) return null
  if (yearVal < -3000 || yearVal > 2100) return null
  return yearVal
}

function formatSignedYearKo(signedYear: number): string {
  return signedYear < 0 ? `기원전 ${Math.abs(signedYear)}년` : `${signedYear}년`
}

/** 역사 연도에 0년은 없으므로 기원전 연도는 1년을 빼서 경과 연수를 계산한다 */
function formatYearsAgo(
  signedYear: number | null,
  currentYear: number,
): string | null {
  if (signedYear == null) return null
  const elapsed =
    signedYear < 0
      ? currentYear - signedYear - 1
      : currentYear - signedYear
  if (elapsed < 0) return null
  if (elapsed === 0) return '올해'
  return `${elapsed.toLocaleString('ko-KR')}년 전`
}

function extractSignedEventYear(event: EventResponseDto): number | null {
  const structured = event as {
    startYear?: number | null
    startEra?: string | null
    startDate?: string | null
  }
  if (
    typeof structured.startYear === 'number' &&
    Number.isFinite(structured.startYear)
  ) {
    const absYear = Math.abs(Math.trunc(structured.startYear))
    if (absYear === 0) return null
    return String(structured.startEra ?? 'AD').toUpperCase() === 'BC'
      ? -absYear
      : absYear
  }
  const raw = structured.startDate?.trim()
  if (!raw) return null
  const bcMatch = raw.match(/^-(\d{1,6})/)
  if (bcMatch) {
    const yearNum = Number(bcMatch[1])
    return Number.isFinite(yearNum) && yearNum > 0 ? -yearNum : null
  }
  const adMatch = raw.match(/^(\d{1,4})/)
  if (adMatch) {
    const yearNum = Number(adMatch[1])
    return Number.isFinite(yearNum) && yearNum > 0 ? yearNum : null
  }
  const parsed = new Date(raw).getUTCFullYear()
  if (Number.isNaN(parsed) || parsed === 0) return null
  return parsed
}

function extractEventMonth(event: EventResponseDto): number | null {
  const structured = event as {
    startMonth?: number | null
    startDate?: string | null
    startDatePrecision?: string | null
  }
  if (
    typeof structured.startMonth === 'number' &&
    structured.startMonth >= 1 &&
    structured.startMonth <= 12
  ) {
    return structured.startMonth
  }
  if (structured.startDatePrecision === 'year') return null
  const raw = structured.startDate?.trim()
  if (!raw) return null
  const isoMatch = raw.match(/^-?\d{1,6}-(\d{2})/)
  if (!isoMatch) return null
  const monthNum = Number(isoMatch[1])
  return monthNum >= 1 && monthNum <= 12 ? monthNum : null
}

function summarizePolityCue(event: EventResponseDto): string | null {
  const relationView = event as {
    relatedCountries?: ReadonlyArray<{
      name?: string
      flagEmoji?: string | null
    }> | null
    relatedHistoricalCountries?: ReadonlyArray<{ name?: string }> | null
  }
  const flags = (relationView.relatedCountries ?? [])
    .map((countryItem) => countryItem.flagEmoji?.trim())
    .filter((emoji): emoji is string => Boolean(emoji))
  if (flags.length > 0) {
    return Array.from(new Set(flags)).slice(0, 3).join(' ')
  }
  const firstHistorical = relationView.relatedHistoricalCountries?.[0]?.name?.trim()
  if (firstHistorical) return firstHistorical
  const firstModern = relationView.relatedCountries?.[0]?.name?.trim()
  return firstModern ?? null
}

function hasTextSummary(raw?: string | null): boolean {
  if (!raw) return false
  const cleaned = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length > 0
}

function countLinkedCountries(event: EventResponseDto): number {
  const relationView = event as {
    relatedCountries?: ReadonlyArray<unknown> | null
    relatedHistoricalCountries?: ReadonlyArray<unknown> | null
  }
  return (
    (relationView.relatedCountries?.length ?? 0) +
    (relationView.relatedHistoricalCountries?.length ?? 0)
  )
}

/**
 * 초대형 중앙 역사 시계 — 현재 시각(서기 YYYY년 M월 D일 HH:MM)과
 * 바로 아래 'N년 전 오늘(또는 이달)의 역사' 한 줄 타임캡슐을 하나로 잇는다.
 */
function HugeHistoricalClock({
  displayName,
  bridge,
  onOpenBridgeEvent,
}: {
  displayName: string | null
  bridge: {
    event: EventResponseDto
    prefixLabel: string
  } | null
  onOpenBridgeEvent: (eventId: string) => void
}) {
  const [now, setNow] = useState<Date>(() => new Date())
  const [use24Hour, setUse24Hour] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.localStorage) return true
    return window.localStorage.getItem(CLOCK_FORMAT_STORAGE_KEY) !== '12'
  })

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [])

  const toggleHourFormat = () => {
    setUse24Hour((previous) => {
      const nextValue = !previous
      try {
        window.localStorage.setItem(
          CLOCK_FORMAT_STORAGE_KEY,
          nextValue ? '24' : '12',
        )
      } catch {
        // ignore storage error
      }
      return nextValue
    })
  }

  const rawHours = now.getHours()
  const minutes = padTwoDigits(now.getMinutes())
  const displayHours = use24Hour
    ? padTwoDigits(rawHours)
    : padTwoDigits(rawHours % 12 || 12)
  const meridiemLabel = rawHours < 12 ? '오전' : '오후'
  const eraDateLabel = `서기 ${now.getFullYear()}년 · ${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEKDAYS_KO[now.getDay()]}`
  const moodTone = resolveMoodToneByHour(rawHours)

  return (
    <S.ClockHero aria-label="현재 시각 및 오늘의 역사">
      <S.EraDatePill $tone={moodTone}>
        <LuHourglass size={13} aria-hidden />
        <span>{eraDateLabel}</span>
      </S.EraDatePill>

      <S.BigClockButton
        type="button"
        onClick={toggleHourFormat}
        aria-label="12시간제·24시간제 전환"
        title="눌러서 12시간 / 24시간 표시 바꾸기"
      >
        {!use24Hour && <S.MeridiemBubble>{meridiemLabel}</S.MeridiemBubble>}
        <S.HugeClockTime
          dateTime={now.toISOString()}
          aria-label={`현재 시각 ${displayHours}시 ${minutes}분`}
        >
          <span>{displayHours}</span>
          <span className="colon" aria-hidden>
            :
          </span>
          <span>{minutes}</span>
        </S.HugeClockTime>
      </S.BigClockButton>

      {bridge ? (
        <S.TimeBridgePill
          type="button"
          onClick={() => onOpenBridgeEvent(bridge.event.id)}
          title="눌러서 이 역사 사건 열기"
        >
          <LuSparkles size={13} aria-hidden style={{ flexShrink: 0 }} />
          <span className="ago">{bridge.prefixLabel}</span>
          <span aria-hidden style={{ opacity: 0.4 }}>
            ·
          </span>
          <span className="title">{bridge.event.title}</span>
          <LuChevronRight
            size={14}
            aria-hidden
            style={{ opacity: 0.5, flexShrink: 0 }}
          />
        </S.TimeBridgePill>
      ) : (
        <S.GreetingLine>
          {displayName ? `${displayName}님, ` : ''}오늘의 연대기를 펼쳐볼까요?
        </S.GreetingLine>
      )}
    </S.ClockHero>
  )
}

function ChronicleCard({
  event,
  currentYear,
  bookmarked,
  gapHint,
  onOpen,
  onToggleBookmark,
}: {
  event: EventResponseDto
  currentYear: number
  bookmarked: boolean
  gapHint?: string | null
  onOpen: () => void
  onToggleBookmark: () => void
}) {
  const theme = useTheme()
  const dotColor = domainAccent(event.domain, theme.mode)
  const signedYear = extractSignedEventYear(event)
  const eraLabel = signedYear != null ? formatSignedYearKo(signedYear) : null
  const agoLabel = formatYearsAgo(signedYear, currentYear)
  const polityCue = summarizePolityCue(event)

  return (
    <S.ChronicleCardShell>
      <S.ChronicleCardHit type="button" onClick={onOpen}>
        <S.ChronicleTopMeta>
          <S.YearCoordinate>
            {eraLabel ?? '연대 미상'}
            {agoLabel && <span className="ago"> · {agoLabel}</span>}
          </S.YearCoordinate>
          {gapHint ? (
            <S.SoftGapHint>{gapHint}</S.SoftGapHint>
          ) : (
            polityCue && <S.PolityCue>{polityCue}</S.PolityCue>
          )}
        </S.ChronicleTopMeta>

        <S.MiniTitleRow>
          <S.CuteDot $color={dotColor} aria-hidden />
          <S.MiniTitle>{event.title}</S.MiniTitle>
        </S.MiniTitleRow>
      </S.ChronicleCardHit>

      <S.StarCornerBtn
        type="button"
        $active={bookmarked}
        aria-label={
          bookmarked ? `${event.title} 북마크 해제` : `${event.title} 북마크`
        }
        aria-pressed={bookmarked}
        title={bookmarked ? '북마크 해제' : '북마크'}
        onClick={onToggleBookmark}
      >
        <LuStar
          size={13.5}
          fill={bookmarked ? 'currentColor' : 'none'}
          aria-hidden
        />
      </S.StarCornerBtn>
    </S.ChronicleCardShell>
  )
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const openCommandPalette = useCommandPaletteStore(
    (storeState) => storeState.openPalette,
  )
  const { data: user } = useQuery(sessionQueryOptions)
  const displayName = user?.account ?? null

  const { recentEvents: recentViewedIds } = useRecentEvents()
  const { bookmarks, toggleBookmark, isBookmarked } = useBookmarks()

  const [manualTab, setManualTab] = useState<DeskTab | null>(null)
  const [studioPrompt, setStudioPrompt] = useState('')
  const [savedDraft, setSavedDraft] = useState<EventDraftEnvelope | null>(() =>
    readEventDraft(),
  )

  const {
    isOpen: createEventOpen,
    open: openCreateEvent,
    close: closeCreateEvent,
    onDirtyChange: onCreateEventDirtyChange,
  } = useEventRegisterModalUrl()

  useEffect(() => {
    setSavedDraft(readEventDraft())
  }, [createEventOpen])

  useEffect(() => {
    document.body.setAttribute('data-dashboard', 'true')
    const globalBg = document.getElementById('global-bg')
    if (globalBg) globalBg.style.display = 'none'

    return () => {
      document.body.removeAttribute('data-dashboard')
      const restoredBg = document.getElementById('global-bg')
      if (restoredBg) restoredBg.style.display = ''
    }
  }, [])

  const today = useMemo(() => {
    const current = new Date()
    return {
      year: current.getFullYear(),
      month: current.getMonth() + 1,
      day: current.getDate(),
    }
  }, [])

  const { data: onThisDayEvents = [] } = useQuery({
    queryKey: ['dashboard-on-this-day', today.month, today.day],
    queryFn: () =>
      getEventsOnThisDay({ month: today.month, day: today.day, limit: 4 }),
    staleTime: 30 * 60_000,
  })

  const { data: recentEvents = [], isLoading: isRecentLoading } = useQuery({
    queryKey: [...eventKeys.dashboardRecent(), 4],
    queryFn: () => getAllEvents({ limit: 4, createdSinceDays: 36500 }),
    staleTime: 60_000,
  })

  const { data: allSampledEvents = [] } = useQuery({
    queryKey: ['dashboard-events-overview'],
    queryFn: () =>
      getAllEvents({ limit: EVENTS_LIMIT_ALL, includeSubEvents: true }),
    staleTime: 5 * 60_000,
  })

  const eventByIdMap = useMemo(() => {
    const map = new Map<string, EventResponseDto>()
    for (const item of allSampledEvents) map.set(item.id, item)
    for (const item of recentEvents) map.set(item.id, item)
    for (const item of onThisDayEvents) map.set(item.id, item)
    return map
  }, [allSampledEvents, recentEvents, onThisDayEvents])

  // 오늘 날짜 일치 사건 + 같은 달(M월) 사건 결합
  const todayAndMonthEvents = useMemo(() => {
    const seen = new Set<string>()
    const combined: EventResponseDto[] = []
    for (const item of onThisDayEvents) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        combined.push(item)
      }
    }
    const sameMonth = allSampledEvents
      .filter(
        (item) =>
          !seen.has(item.id) && extractEventMonth(item) === today.month,
      )
      .sort(
        (leftItem, rightItem) =>
          (extractSignedEventYear(leftItem) ?? 0) -
          (extractSignedEventYear(rightItem) ?? 0),
      )
    for (const item of sameMonth) {
      seen.add(item.id)
      combined.push(item)
      if (combined.length >= 4) break
    }
    return combined.slice(0, 4)
  }, [onThisDayEvents, allSampledEvents, today.month])

  // 시계 바로 아래 '시간의 다리' 한 줄에 올릴 대표 사건
  const clockBridge = useMemo(() => {
    const exactToday = onThisDayEvents[0]
    if (exactToday) {
      const signed = extractSignedEventYear(exactToday)
      const ago = formatYearsAgo(signed, today.year)
      const prefixLabel = ago
        ? `${ago} 오늘`
        : `${today.month}월 ${today.day}일의 역사`
      return { event: exactToday, prefixLabel }
    }
    const monthFallback = todayAndMonthEvents[0]
    if (monthFallback) {
      const signed = extractSignedEventYear(monthFallback)
      const yearText = signed != null ? ` (${formatSignedYearKo(signed)})` : ''
      return {
        event: monthFallback,
        prefixLabel: `${today.month}월의 역사${yearText}`,
      }
    }
    return null
  }, [onThisDayEvents, todayAndMonthEvents, today.year, today.month, today.day])

  const recentViewedEvents = useMemo(
    () =>
      recentViewedIds
        .map((eventId) => eventByIdMap.get(eventId))
        .filter((item): item is EventResponseDto => Boolean(item))
        .slice(0, 4),
    [recentViewedIds, eventByIdMap],
  )

  const bookmarkedEvents = useMemo(
    () =>
      Array.from(bookmarks)
        .map((eventId) => eventByIdMap.get(eventId))
        .filter((item): item is EventResponseDto => Boolean(item))
        .slice(0, 4),
    [bookmarks, eventByIdMap],
  )

  const gapEntries = useMemo(() => {
    const entries: Array<{ event: EventResponseDto; hint: string }> = []
    for (const item of allSampledEvents) {
      const noDesc = !hasTextSummary(item.description)
      const noCountry = countLinkedCountries(item) === 0
      if (!noDesc && !noCountry) continue
      const hint =
        noDesc && noCountry
          ? '개요·참여국 비어 있음'
          : noDesc
            ? '개요 미작성'
            : '참여국 미연결'
      entries.push({ event: item, hint })
    }
    return entries
  }, [allSampledEvents])

  const defaultTab: DeskTab =
    recentViewedEvents.length > 0
      ? 'recentViewed'
      : todayAndMonthEvents.length > 0
        ? 'thisMonth'
        : 'latest'
  const activeTab: DeskTab = manualTab ?? defaultTab

  const travelYear = useMemo(
    () => parseHistoricalYearInput(studioPrompt),
    [studioPrompt],
  )

  const handlePromptSubmit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    if (travelYear != null) {
      navigate(pathKeys.headsOfStateAtlas(travelYear))
      return
    }
    const queryText = studioPrompt.trim()
    if (queryText) {
      navigate(`/ai-copilot?q=${encodeURIComponent(queryText)}`)
    } else {
      navigate('/ai-copilot')
    }
  }

  const handleRandomHistoryWalk = () => {
    const pool =
      allSampledEvents.length > 0 ? allSampledEvents : recentEvents
    if (pool.length === 0) return
    const randomPick = pool[Math.floor(Math.random() * pool.length)]
    if (randomPick) {
      navigate(pathKeys.events.detail(randomPick.id))
    }
  }

  const randomPoolAvailable =
    allSampledEvents.length > 0 || recentEvents.length > 0

  return (
    <S.DashboardContainer
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
    >
      <S.Canvas>
        {/* 1. 초대형 역사 시계 & N년 전 오늘의 역사 브리지 */}
        <HugeHistoricalClock
          displayName={displayName}
          bridge={clockBridge}
          onOpenBridgeEvent={(eventId) =>
            navigate(pathKeys.events.detail(eventId))
          }
        />

        {/* 2. 타임머신(연도 시간여행) · 사료 질문 캡슐 & 시대 알약 */}
        <S.SearchCenterGroup>
          <S.SearchPillForm
            $timeTravel={travelYear != null}
            onSubmit={handlePromptSubmit}
          >
            <S.LeadIconDot
              $tone={travelYear != null ? 'sky' : 'indigo'}
              aria-hidden
            >
              {travelYear != null ? (
                <LuCompass size={15} />
              ) : (
                <LuSparkles size={14} />
              )}
            </S.LeadIconDot>

            <S.SearchInput
              value={studioPrompt}
              onChange={(changeEvent) =>
                setStudioPrompt(changeEvent.target.value)
              }
              placeholder="연도로 시간여행(예: 1592, 기원전 221) 또는 사료 질문…"
              aria-label="연도 시간여행 또는 사료 질문 입력"
            />

            {travelYear != null && (
              <S.TimeTravelBadge>
                {formatSignedYearKo(travelYear)} 세계 지도
              </S.TimeTravelBadge>
            )}

            <S.SubmitCircleBtn
              type="submit"
              $timeTravel={travelYear != null}
              aria-label={
                travelYear != null
                  ? `${formatSignedYearKo(travelYear)} 세계 지도로 시간여행`
                  : '리서치 질문 보내기'
              }
            >
              <LuArrowRight size={16} aria-hidden />
            </S.SubmitCircleBtn>
          </S.SearchPillForm>

          <S.QuickBubbleRow aria-label="시대 시간여행 및 빠른 실행">
            {ERA_JUMPS.map((eraItem) => (
              <S.EraChipBtn
                key={eraItem.label}
                type="button"
                title={eraItem.title}
                onClick={() => navigate(eraItem.href)}
              >
                {eraItem.label}
              </S.EraChipBtn>
            ))}

            <S.RowDotDivider aria-hidden />

            <S.ActionBubbleBtn
              type="button"
              $tone="violet"
              disabled={!randomPoolAvailable}
              title="아카이브 속 무작위 역사 사건으로 떠납니다"
              onClick={handleRandomHistoryWalk}
            >
              <LuDices size={13.5} aria-hidden />
              <span>역사 산책</span>
            </S.ActionBubbleBtn>

            <S.ActionBubbleBtn type="button" onClick={openCreateEvent}>
              <LuPlus size={13.5} aria-hidden />
              <span>새 사건</span>
            </S.ActionBubbleBtn>

            <S.ActionBubbleBtn
              type="button"
              title="통합 검색 열기 (⌘K)"
              onClick={openCommandPalette}
            >
              <LuSearch size={13} aria-hidden />
              <S.KeyHint>⌘K</S.KeyHint>
            </S.ActionBubbleBtn>

            {savedDraft && (
              <S.ActionBubbleBtn
                type="button"
                $tone="amber"
                onClick={openCreateEvent}
                title="임시 저장된 사건 초안을 이어서 작성합니다"
              >
                <LuFilePen size={13} aria-hidden />
                <span>{formatDraftSummaryLabel(savedDraft.data)} 이어쓰기</span>
              </S.ActionBubbleBtn>
            )}
          </S.QuickBubbleRow>
        </S.SearchCenterGroup>

        {/* 3. 연대기 서재 (4칸 미니 역사 카드: 연도·N년 전·참여국 국기·분야 점·제목) */}
        <S.DeskSection aria-label="연대기 서재">
          <S.DeskBar>
            <S.TabRow role="tablist" aria-label="연대기 서재 전환">
              {recentViewedEvents.length > 0 && (
                <S.SoftTab
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'recentViewed'}
                  $active={activeTab === 'recentViewed'}
                  onClick={() => setManualTab('recentViewed')}
                >
                  <span>이어보기</span>
                </S.SoftTab>
              )}

              {todayAndMonthEvents.length > 0 && (
                <S.SoftTab
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'thisMonth'}
                  $active={activeTab === 'thisMonth'}
                  onClick={() => setManualTab('thisMonth')}
                >
                  <span>{today.month}월의 역사</span>
                </S.SoftTab>
              )}

              {recentViewedEvents.length === 0 && (
                <S.SoftTab
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'latest'}
                  $active={activeTab === 'latest'}
                  onClick={() => setManualTab('latest')}
                >
                  <span>새 기록</span>
                </S.SoftTab>
              )}

              <S.SoftTab
                type="button"
                role="tab"
                aria-selected={activeTab === 'bookmarks'}
                $active={activeTab === 'bookmarks'}
                onClick={() => setManualTab('bookmarks')}
              >
                <span>북마크</span>
                {bookmarks.size > 0 && (
                  <S.MiniCount>{bookmarks.size}</S.MiniCount>
                )}
              </S.SoftTab>

              {gapEntries.length > 0 && (
                <S.SoftTab
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'gaps'}
                  $active={activeTab === 'gaps'}
                  onClick={() => setManualTab('gaps')}
                >
                  <span>다듬을 사료</span>
                  <S.MiniCount>{gapEntries.length}</S.MiniCount>
                </S.SoftTab>
              )}
            </S.TabRow>

            <S.MoreLinkBtn
              type="button"
              onClick={() =>
                navigate(
                  activeTab === 'bookmarks'
                    ? `${pathKeys.events.root()}?bookmarks=1`
                    : pathKeys.events.root(),
                )
              }
            >
              <span>연대표</span>
              <LuChevronRight size={14} aria-hidden />
            </S.MoreLinkBtn>
          </S.DeskBar>

          <S.CardGrid>
            {activeTab === 'recentViewed' ? (
              recentViewedEvents.map((eventItem) => (
                <ChronicleCard
                  key={eventItem.id}
                  event={eventItem}
                  currentYear={today.year}
                  bookmarked={isBookmarked(eventItem.id)}
                  onOpen={() => navigate(pathKeys.events.detail(eventItem.id))}
                  onToggleBookmark={() => toggleBookmark(eventItem.id)}
                />
              ))
            ) : activeTab === 'thisMonth' ? (
              todayAndMonthEvents.map((eventItem) => (
                <ChronicleCard
                  key={eventItem.id}
                  event={eventItem}
                  currentYear={today.year}
                  bookmarked={isBookmarked(eventItem.id)}
                  onOpen={() => navigate(pathKeys.events.detail(eventItem.id))}
                  onToggleBookmark={() => toggleBookmark(eventItem.id)}
                />
              ))
            ) : activeTab === 'bookmarks' ? (
              bookmarkedEvents.length === 0 ? (
                <S.QuietEmpty>
                  카드 오른쪽 별표(★)를 누르면 자주 보는 역사 사건이 모여요
                </S.QuietEmpty>
              ) : (
                bookmarkedEvents.map((eventItem) => (
                  <ChronicleCard
                    key={eventItem.id}
                    event={eventItem}
                    currentYear={today.year}
                    bookmarked={isBookmarked(eventItem.id)}
                    onOpen={() =>
                      navigate(pathKeys.events.detail(eventItem.id))
                    }
                    onToggleBookmark={() => toggleBookmark(eventItem.id)}
                  />
                ))
              )
            ) : activeTab === 'gaps' ? (
              gapEntries.slice(0, 4).map((entry) => (
                <ChronicleCard
                  key={entry.event.id}
                  event={entry.event}
                  currentYear={today.year}
                  bookmarked={isBookmarked(entry.event.id)}
                  gapHint={entry.hint}
                  onOpen={() =>
                    navigate(pathKeys.events.detail(entry.event.id))
                  }
                  onToggleBookmark={() => toggleBookmark(entry.event.id)}
                />
              ))
            ) : isRecentLoading ? (
              <S.QuietEmpty>연대기를 불러오는 중…</S.QuietEmpty>
            ) : recentEvents.length === 0 ? (
              <S.QuietEmpty>아직 기록된 역사 사건이 없어요</S.QuietEmpty>
            ) : (
              recentEvents.slice(0, 4).map((eventItem) => (
                <ChronicleCard
                  key={eventItem.id}
                  event={eventItem}
                  currentYear={today.year}
                  bookmarked={isBookmarked(eventItem.id)}
                  onOpen={() => navigate(pathKeys.events.detail(eventItem.id))}
                  onToggleBookmark={() => toggleBookmark(eventItem.id)}
                />
              ))
            )}
          </S.CardGrid>
        </S.DeskSection>
      </S.Canvas>

      <EventRegisterModal
        isOpen={createEventOpen}
        onClose={closeCreateEvent}
        onDirtyChange={onCreateEventDirtyChange}
      />
    </S.DashboardContainer>
  )
}
