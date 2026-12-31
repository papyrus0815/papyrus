/**
 * 사건 개요 — 지면 우측 sticky 패널.
 *
 * 처음엔 **색인**이었다: '배경 요약·1단락 · 전개 7단락 · 여파 작성됨 · 상위 — · 조약 —'처럼
 * 각 섹션에 무엇이 얼마나 있는지를 세고, 빈 것은 '—'로 남겼다. 그런데 읽는 사람이 사건
 * 페이지에서 먼저 찾는 건 **언제·어디서·얼마나·누가 어느 편이었나·결과는**이고, 한국전쟁의
 * 장부는 그 자리에 문서 통계를 보여주고 있었다(11칸 중 5칸이 '—', 사상자는 본문 문장 속).
 *
 * 그래서 이 패널은 **사건의 사실**을 말한다:
 *  - 날짜·위치(여기서 편집) · 기간 길이 · 결과·진영·사상자(군사 모듈이 있을 때)
 *  - 배역별 참여국 — 히어로의 나라 나열이 말하지 못하는 '누가 어느 편이었나'
 *  - 상위 사건(이름) · 하위 사건·인물·조약 수(누르면 그 섹션으로)
 *  - **값이 없는 행은 그리지 않는다.** 빈 섹션은 본문에서도 접혀 '더 채울 수 있는 것'으로
 *    모이고, 여기서는 그 개수 한 줄만 그리로 안내한다(기록을 채우는 사람의 신호는 유지).
 *
 * 문서 구성(섹션별 단락 수)은 목차가 맡는다 — 이 패널 아래에 있다.
 */
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useQuery } from '@tanstack/react-query'
import { FiCalendar, FiMapPin, FiShield } from 'react-icons/fi'
import { LuFlower2, LuHourglass } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import styled, { css, keyframes } from 'styled-components'

import {
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { type UpdateEventDto } from '@/shared/api/events'
import { getUploadImageUrl } from '@/shared/api/upload'
import { parseIsoDateParts } from '@/shared/lib/iso-date'
import {
  type CityWithHistoricalNames,
  formatHistoricalCityName,
} from '@/shared/lib/historical-city-name'
import { getEventOverview } from '@/shared/api/event-overview'
import { eventKeys } from '@/shared/api/event-query-keys'
import { listEventSideUnits, type SideUnitView } from '@/shared/api/event-sides'
import { formatObservationValue } from '@/entities/evidence/lib/format-observation'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'
import { pathKeys } from '@/shared/router'
import { shouldInterceptEntityClick } from '@/widgets/country/country-inline-modal'

import { type EventDetail, eventObservationsQueryOptions } from '../use-event-detail'
import { type EventPersonEntry, personNameOf } from './actors/actors.lib'
import {
  CASUALTY_CATEGORY_BUCKETS,
  durationLabel,
  groupCountriesByRole,
  type RoleCountry,
  TOTAL_CASUALTY_KEYS,
} from './event-facts.lib'
import { InlineDateRange, InlineText } from './inline'
import { type LatLng } from './location-picker-map'
import { LocationPickerModal, formatCoordinate, googleMapsUrl } from './location-picker-modal'

/** 작은 위치 지도 — 핀이 있을 때만 leaflet을 싣는다 */
const LocationPreviewMap = lazy(() => import('./location-preview-map'))
import { OriginalDateLine } from './original-date-line'
import { SIDE_OUTCOME_LABEL, isPlaceholderSideName } from './side-outcome'
import { representativeOf } from './side-metrics.lib'
import { scrollToAnchor } from './scroll-to-anchor'
import { nameHueStyle, nameToneCss } from './name-tone'
import { EventSeriesLinkModal } from './series-flow-strip'

interface DetailFactsProps {
  event: EventDetail
  /**
   * 참여 탭을 보는 중 — 본문이 곧 참여국·인물·진영·부대 목록이라 장부의 같은 요약(참여국 5곳·주요 인물 7명…)을
   * 접는다. 날짜·위치·결과·사상자는 그대로.
   */
  hideParticipants?: boolean
  /** 본문에 대진표가 서 있을 때 — 진영 이름과 진영별 인명 피해 줄을 뺀다(전체 합계 줄은 남는다) */
  hideSideFacts?: boolean
  /** 대진표에 참여 인물이 모두 얼굴로 서 있을 때 — 같은 얼굴을 옆에서 되풀이하지 않는다 */
  hidePeople?: boolean
  onPatch: (patch: UpdateEventDto) => void
  /** 히어로에서 옮겨온 '동시대 수장 비교' 진입점(연도가 있을 때만 렌더). */
  contemporaryLink?: React.ReactNode
  /** 나라 이름 → 페이지 레벨 국가 정보 모달(히어로·행위자와 같은 동작). */
  onCountryClick: (countryId: string) => void
  /** 인물 이름 → 페이지 레벨 인물 상세 모달. */
  onPersonClick?: (personId: string) => void
  /** 섹션으로 가기 — 페이지가 그 섹션의 탭을 먼저 열고 스크롤한다. */
  onJump?: (anchorId: string) => void
  /** 위치가 비었을 때 장소 지정 트리거를 노출할지(읽기 전용이면 false) */
  canEditLocation?: boolean
  /** 외부에서 위치 모달을 열기 위한 순번 신호 */
  openLocationSeq?: number
  /** 외부(통합 ⋯ 메뉴)에서 원 사료 날짜 입력을 열기 위한 순번 신호 */
  openOriginalDateSeq?: number
  /** 외부(통합 ⋯ 메뉴)에서 정기 시리즈 연결 모달을 열기 위한 순번 신호 */
  openSeriesSeq?: number
}

/** 배역 한 줄에 세우는 나라 수 — 넘치면 '외 N'(참여 행위자 섹션으로). */
const COUNTRIES_PER_ROLE = 4
/** 주요 인물 한 줄에 세우는 인물 수 — 넘치면 '외 N'(참여 행위자 섹션으로). */
const PERSONS_PREVIEW_LIMIT = 4
/** 숨진 인물 줄에 이름으로 세우는 인원 — 넘치면 '+N'(참여 행위자 섹션으로). */
const DEATHS_PREVIEW_LIMIT = 5

/** '2025.6.13' → '6.13' — 연도는 사실 칸 맨 위 날짜가 이미 말한다. 연·월만이면 그대로. */
function shortDeathDate(dateLabel: string): string {
  const parts = dateLabel.split('.')
  return parts.length >= 3 ? `${parts[parts.length - 2]}.${parts[parts.length - 1]}` : dateLabel
}

/** 참전 부대 한 줄에 세우는 부대 수 — 넘치면 '외 N'(전투서열 섹션으로). */
const UNITS_PREVIEW_LIMIT = 4

/** 오른쪽 칸 두 줄 안팎(한 줄 약 22자) */
const LONG_LOCATION_LENGTH = 60

function summarizeCasualtyObservations(
  own: ReadonlyArray<{
    id: string
    subjectType: string
    subjectId: string
    metric: { key: string; name: string; valueKind: 'COUNT' | 'MONEY' | 'RATIO' | 'INDEX' | 'MEASURE'; unit: string | null }
    value: string | null
    low: string | null
    high: string | null
    approx: boolean
    atLeast: boolean
    estimateRole?: string | null
    currency: { code: string; name: string; symbol: string } | null
  }>,
): string | null {
  const pickFirst = (keys: ReadonlyArray<string>) => {
    for (const key of keys) {
      const candidates = own.filter((observation) => observation.metric.key === key)
      const hit = representativeOf(candidates) ?? candidates[0]
      if (hit) return `${hit.metric.name} ${formatObservationValue(hit)}`
    }
    return null
  }
  const parts = CASUALTY_CATEGORY_BUCKETS.map((bucket) => pickFirst(bucket.keys)).filter(
    (part): part is string => Boolean(part),
  )
  if (parts.length > 0) return parts.join(' · ')
  return pickFirst(TOTAL_CASUALTY_KEYS)
}

export function DetailFacts({
  event,
  hideParticipants = false,
  hideSideFacts = false,
  hidePeople = false,
  onPatch,
  contemporaryLink,
  onCountryClick,
  onPersonClick,
  onJump,
  canEditLocation = true,
  openLocationSeq = 0,
  openOriginalDateSeq = 0,
  openSeriesSeq = 0,
}: DetailFactsProps) {
  const jumpTo = (anchorId: string) => (onJump ? onJump(anchorId) : scrollToAnchor(anchorId))
  const [factsOpen, setFactsOpen] = useState(false)
  const [seriesModalOpen, setSeriesModalOpen] = useState(false)
  const [originalDateOpen, setOriginalDateOpen] = useState(false)
  const [locationModalOpen, setLocationModalOpen] = useState(false)
  const lastLocationSeqRef = useRef(0)
  const lastOrigDateSeqRef = useRef(0)
  const lastSeriesSeqRef = useRef(0)
  useEffect(() => {
    if (openLocationSeq > 0 && openLocationSeq !== lastLocationSeqRef.current) {
      lastLocationSeqRef.current = openLocationSeq
      setLocationModalOpen(true)
    }
  }, [openLocationSeq])
  useEffect(() => {
    if (openOriginalDateSeq > 0 && openOriginalDateSeq !== lastOrigDateSeqRef.current) {
      lastOrigDateSeqRef.current = openOriginalDateSeq
      setOriginalDateOpen(true)
    }
  }, [openOriginalDateSeq])
  useEffect(() => {
    if (openSeriesSeq > 0 && openSeriesSeq !== lastSeriesSeqRef.current) {
      lastSeriesSeqRef.current = openSeriesSeq
      setSeriesModalOpen(true)
    }
  }, [openSeriesSeq])
  const locationText = event.location?.trim() ?? ''
  /** 두 줄을 훌쩍 넘는 장소 글(정박지·회담장 설명까지 든 것) — 두 줄만 보이고 눌러서 편다 */
  const isLongLocation = locationText.length > LONG_LOCATION_LENGTH
  const [locationOpen, setLocationOpen] = useState(false)
  const locationPoint: LatLng | null =
    event.locationLatitude != null && event.locationLongitude != null
      ? { lat: Number(event.locationLatitude), lng: Number(event.locationLongitude) }
      : null
  /** 묶음 — 하위에 꽂힌 핀 수(조망 응답, 전개·조망과 같은 캐시). 자기 위치가 없을 때 '하위 N곳 · 지도'로 */
  const isCollection = event.kind === 'COLLECTION'
  const { data: overview } = useQuery({
    queryKey: eventKeys.overview(event.id),
    queryFn: () => getEventOverview(event.id),
    enabled: isCollection && !locationText && !locationPoint,
    staleTime: 30_000,
  })
  const childPinCount =
    overview?.descendants.filter((node) => node.locationLatitude != null && node.locationLongitude != null).length ?? 0
  const rowsRef = useRef<HTMLDivElement>(null)
  const [rowCount, setRowCount] = useState(0)
  useEffect(() => {
    setRowCount(rowsRef.current?.childElementCount ?? 0)
  })
  const year = parseIsoDateParts(event.startDate ?? null)?.year ?? null
  const duration = durationLabel(
    event.startDate,
    event.endDate,
    event.startDatePrecision,
    event.endDatePrecision,
  )

  const military = event.militaryEvent
  const outcome = military?.militaryDetails?.outcome?.trim() || null
  const sides = event.sides ?? []
  /* 진영 — 결과가 있으면 이름 뒤에: '프로이센 측(승리) 대 오스트리아 측(패배)' */
  const sideNames = sides
    .filter((side) => side.name.trim())
    .map((side) => (side.outcome ? `${side.name.trim()}(${SIDE_OUTCOME_LABEL[side.outcome]})` : side.name.trim()))
  /*
   * 이름을 안 지은 진영 — 진영을 붙이면 '진영 1·진영 2…'로 시작한다(실DB 104행 중 5행이 그대로). 다 그런 사건은
   * '진영 1 대 진영 2 대 진영 3 대 진영 4'가 사실처럼 섰다(프랑스 혁명). 이때는 수와 '이름 짓기'로 대신한다.
   */
  const unnamedSides = sides.length >= 2 && sides.every((side) => isPlaceholderSideName(side.name))
  /*
   * 사상자 — 측정값(D3)에서 진영마다 한 줄. 정의가 다른 지표를 섞지 않도록 우선순위대로 하나만 고른다.
   * (군 손실 합계 → 총사망 → 전투 사망 → 전사 → 정의 미상 사망 → 사망 합계 → 처형·학살 사망 → 민간인 사망 → 민간인 부상)
   * 진영이 없거나 진영별 사상자가 비었을 때는 사건 전체(EVENT) 인명 피해 측정값을 보여 준다.
   */
  const { data: observations = [] } = useQuery(eventObservationsQueryOptions(event.id))
  const { data: sideUnits = [] } = useQuery<SideUnitView[]>({
    queryKey: eventKeys.sideUnits(event.id),
    queryFn: () => listEventSideUnits(event.id),
    enabled: sides.length > 0,
    staleTime: 30_000,
  })
  const uniqueDeployedUnits = (() => {
    const seenIds = new Set<string>()
    const deduped: SideUnitView[] = []
    for (const sideUnit of sideUnits) {
      if (seenIds.has(sideUnit.unit.id)) continue
      seenIds.add(sideUnit.unit.id)
      deduped.push(sideUnit)
    }
    return deduped
  })()
  const sideCasualties = sides
    .map((side) => {
      const own = observations.filter(
        (observation) => observation.subjectType === 'EVENT_SIDE' && observation.subjectId === side.id,
      )
      const summary = summarizeCasualtyObservations(own)
      return summary ? `${side.name} — ${summary}` : null
    })
    .filter((line): line is string => Boolean(line))
  const eventCasualtyLine = summarizeCasualtyObservations(
    observations.filter(
      (observation) => observation.subjectType === 'EVENT' && observation.subjectId === event.id,
    ),
  )
  const casualties = [
    ...(eventCasualtyLine
      ? [sideCasualties.length > 0 ? `전체 — ${eventCasualtyLine}` : eventCasualtyLine]
      : []),
    ...(hideSideFacts ? [] : sideCasualties),
  ]

  const roleGroups = groupCountriesByRole(
    [
      ...(event.relatedCountries ?? []).map(
        (country): RoleCountry => ({
          id: country.id,
          name: country.name,
          role: country.role,
          historical: false,
          flagEmoji: country.flagEmoji ?? null,
          roleDescription: country.roleDescription ?? null,
          note: country.note ?? null,
        }),
      ),
      ...(event.relatedHistoricalCountries ?? []).map(
        (country): RoleCountry => ({
          id: country.id,
          name: country.name,
          role: country.role,
          historical: true,
          flagEmoji: null,
          roleDescription: country.roleDescription ?? null,
          note: country.note ?? null,
        }),
      ),
    ],
    event.type,
  )

  const [peekState, setPeekState] = useState<EntityPeekState | null>(null)
  const peekTimerRef = useRef<number | null>(null)

  const clearPeek = useCallback(() => {
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current)
      peekTimerRef.current = null
    }
    setPeekState(null)
  }, [])

  const schedulePeek = useCallback((targetEl: HTMLElement, payload: EntityPeekPayload) => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches) return
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current)
    }
    const anchorRect = targetEl.getBoundingClientRect()
    peekTimerRef.current = window.setTimeout(() => {
      peekTimerRef.current = null
      setPeekState({ anchorRect, payload })
    }, 90)
  }, [])

  useEffect(() => {
    if (!peekState) return undefined
    const dismiss = () => clearPeek()
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [peekState, clearPeek])

  useEffect(
    () => () => {
      if (peekTimerRef.current !== null) window.clearTimeout(peekTimerRef.current)
    },
    [],
  )

  const relatedPersons = event.relatedPersons ?? []
  const personsWithDeath = (relatedPersons as EventPersonEntry[]).filter((entry) => entry.deathAtEvent)
  // violent가 없는 행(낙관 갱신 직후 등)은 사건 중 사망으로 둔다 — 서버가 보낸 값이 오면 바로 갈린다
  const deathsInEvent = personsWithDeath.filter((entry) => entry.deathAtEvent!.violent !== false)
  const deathsDuringEvent = personsWithDeath.filter((entry) => entry.deathAtEvent!.violent === false)
  const parent = event.parentEvent
  const extraParentCount = event.extraParents?.length ?? 0
  const treaties = event.treaties ?? []
  const politicalSystemsFounded = event.politicalSystemsFounded ?? []
  const elections = event.elections ?? []
  const hasOriginalDate = Boolean(
    event.startCalendar || event.startDateOriginal || event.endCalendar || event.endDateOriginal,
  )

  return (
    <Panel aria-label="사건 개요">
      <DateHeaderRow>
        <DatePrimaryLine data-filled={Boolean(event.startDate || event.endDate) || undefined}>
          {!event.startDate && !event.endDate && (
            <PinIcon aria-hidden>
              <FiCalendar />
            </PinIcon>
          )}
          <InlineDateRange
            startDate={event.startDate}
            startDatePrecision={event.startDatePrecision}
            endDate={event.endDate}
            endDatePrecision={event.endDatePrecision}
            emptyLabel="발생 시기(연도 · 기간) 지정"
            label="발생 시기"
            allowPartial
            onSave={(patch) => onPatch(patch)}
          />
        </DatePrimaryLine>
        {duration && (
          <DurationBadge title={`지속 기간 ${duration}`}>
            <LuHourglass aria-hidden />
            {duration}
          </DurationBadge>
        )}
      </DateHeaderRow>
      {(hasOriginalDate || originalDateOpen) && (
        <OriginalDateSlot>
          <OriginalDateLine
            event={event}
            onPatch={onPatch}
            open={originalDateOpen}
            hideEmptyTrigger
          />
        </OriginalDateSlot>
      )}

      {locationText || locationPoint ? (
        <LocationLine
          title={locationText}
          data-filled="true"
          data-clamped={isLongLocation && !locationOpen ? 'true' : undefined}
        >
          <PinIcon aria-hidden data-pinned={locationPoint ? 'true' : undefined}>
            <FiMapPin />
          </PinIcon>
          <LocationText>
            {locationText ? (
              <LocationName>
                <InlineText
                  value={event.location ?? ''}
                  onSave={(next) => onPatch({ location: next.trim() })}
                  placeholder="위치 이름"
                  label="위치"
                />
              </LocationName>
            ) : (
              <span>{formatCoordinate(locationPoint as LatLng)}</span>
            )}
            {(() => {
              const eventCity = (event as { city?: CityWithHistoricalNames | null }).city
              const cityLabel = formatHistoricalCityName(eventCity, year)
              return cityLabel ? <LocationNote title="연결 도시(당시 지명 포함)">{cityLabel}</LocationNote> : null
            })()}
            {event.locationNote?.trim() && (
              <LocationNote title={event.locationNote}>{event.locationNote}</LocationNote>
            )}
            <LocationActions>
              {isLongLocation && (
                <LocationMapButton
                  type="button"
                  aria-expanded={locationOpen}
                  onClick={() => setLocationOpen((open) => !open)}
                >
                  {locationOpen ? '접기' : '장소 자세히'}
                </LocationMapButton>
              )}
              {/* 읽기 모드엔 핀이 있을 때만 '지도'(보기) — 빈 '지도에 찍기'는 편집 때만 */}
              {(canEditLocation || locationPoint) && (
                <LocationMapButton
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  aria-label={locationPoint ? '지도에서 위치 핀 보기·옮기기' : '지도에 위치 핀 꽂기'}
                >
                  {locationPoint ? '지도' : '지도에 찍기'}
                </LocationMapButton>
              )}
              {locationPoint && (
                <LocationExternal href={googleMapsUrl(locationPoint)} target="_blank" rel="noreferrer">
                  Google 지도
                </LocationExternal>
              )}
            </LocationActions>
          </LocationText>
        </LocationLine>
      ) : childPinCount > 0 ? (
        <ChildMapLine>
          <ChildMapLink to={{ search: '?tab=survey&sv=map' }}>
            <FiMapPin aria-hidden /> 하위 {childPinCount}곳 · 지도 보기
          </ChildMapLink>
        </ChildMapLine>
      ) : canEditLocation ? (
        <EmptyLocationTrigger
          type="button"
          onClick={() => setLocationModalOpen(true)}
          title="사건이 일어난 장소명이나 지도 좌표를 지정합니다"
        >
          <PinIcon aria-hidden>
            <FiMapPin />
          </PinIcon>
          <span>발생 장소 · 지도 위치 지정</span>
        </EmptyLocationTrigger>
      ) : null}
      {locationPoint && (
        <MiniMapButton
          type="button"
          onClick={() => setLocationModalOpen(true)}
          aria-label={`${locationText || '위치'} — 큰 지도로 보기·핀 옮기기`}
          title="큰 지도로 보기·핀 옮기기"
        >
          <Suspense fallback={<MiniMapLoading />}>
            <LocationPreviewMap point={locationPoint} height={140} />
          </Suspense>
        </MiniMapButton>
      )}
      {locationModalOpen && (
        <LocationPickerModal
          isOpen
          onClose={() => setLocationModalOpen(false)}
          initial={{
            location: event.location,
            latitude: locationPoint?.lat ?? null,
            longitude: locationPoint?.lng ?? null,
            note: event.locationNote ?? null,
          }}
          onSave={(value) => {
            onPatch(value as UpdateEventDto)
            setLocationModalOpen(false)
          }}
        />
      )}
      {seriesModalOpen && (
        <EventSeriesLinkModal
          event={event}
          onClose={() => setSeriesModalOpen(false)}
          onSave={(patch) => {
            onPatch(patch)
            setSeriesModalOpen(false)
          }}
        />
      )}

      {contemporaryLink}

      {rowCount > 0 && (
        <FactsToggle
          type="button"
          aria-expanded={factsOpen}
          aria-controls="event-facts-rows"
          onClick={() => setFactsOpen((open) => !open)}
        >
          {factsOpen ? '사실 접기' : `사실 ${rowCount}개 보기`}
        </FactsToggle>
      )}

      <Rows ref={rowsRef} id="event-facts-rows" data-open={factsOpen || undefined}>
        {duration && (
          <NarrowOnlyFactRow>
            <FactRow label="기간">{duration}</FactRow>
          </NarrowOnlyFactRow>
        )}
        {outcome && (
          <FactRow label="결과" wide>
            <ClampedText title={outcome}>{outcome}</ClampedText>
          </FactRow>
        )}
        {hideParticipants ? null : unnamedSides ? (
          <FactRow label="진영">
            <JumpButton type="button" onClick={() => jumpTo('actors')} title="진영 이름이 아직 기본값입니다 — 참여 탭에서 수정">
              {sides.length}개 · 이름 짓기
            </JumpButton>
          </FactRow>
        ) : (
          !hideSideFacts &&
          sideNames.length >= 2 && (
            <FactRow label="진영" wide>
              {sideNames.join(' 대 ')}
            </FactRow>
          )
        )}
        {casualties.length > 0 && (
          <FactRow label="사상자" wide>
            <StackedLines>
              {casualties.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </StackedLines>
          </FactRow>
        )}

        {/* 사건 중 숨진 인물 — 사상자 수치 바로 아래, '누가'를 세운다. 참여 인물의 사망 기록에서
            서버가 파생(deathAtEvent). 전사·처형·피살·자결은 이름으로, 기간과 겹쳤을 뿐인 병사·자연사는
            아래 옅은 한 줄('기간 중 별세')로 가른다 — 같은 무게로 두면 흑선 내항 중 병사한 쇼군이
            12일 전쟁 개전 첫날 숨진 사령관과 같은 줄에 선다. */}
        {(deathsInEvent.length > 0 || deathsDuringEvent.length > 0) && (
          <FactRow
            label={deathsInEvent.length > 0 ? `숨진 인물 ${deathsInEvent.length}` : '기간 중 별세'}
            wide
          >
            <StackedLines>
              {deathsInEvent.length > 0 && (
                <DeathList>
                  {deathsInEvent.slice(0, DEATHS_PREVIEW_LIMIT).map((entry) => {
                    const displayName = personNameOf(entry)
                    const death = entry.deathAtEvent!
                    const rawAvatar = entry.person?.profileImageUrl
                    const avatarSrc = rawAvatar ? getUploadImageUrl(rawAvatar) || rawAvatar : null
                    const tip = [
                      `${displayName} · ${death.label}${death.dateLabel ? ` ${death.dateLabel}` : ''}`,
                      death.cause,
                    ]
                      .filter(Boolean)
                      .join('\n')
                    const token = (
                      <>
                        <MiniPersonAvatar
                          aria-hidden
                          $memorial
                          style={avatarSrc ? undefined : nameHueStyle(displayName)}
                        >
                          {avatarSrc ? (
                            <img src={avatarSrc} alt="" loading="lazy" decoding="async" />
                          ) : (
                            <span>{displayName.trim().slice(0, 1) || '·'}</span>
                          )}
                        </MiniPersonAvatar>
                        <DeathName>{displayName}</DeathName>
                        <DeathCaption>
                          <LuFlower2 size={11} aria-hidden />
                          <span>
                            {death.label}
                            {death.dateLabel ? ` ${shortDeathDate(death.dateLabel)}` : ''}
                          </span>
                        </DeathCaption>
                      </>
                    )
                    return onPersonClick ? (
                      <DeathRowButton
                        key={entry.personId}
                        type="button"
                        data-tip={tip}
                        onClick={() => onPersonClick(entry.personId)}
                      >
                        {token}
                      </DeathRowButton>
                    ) : (
                      <DeathRowStatic key={entry.personId} data-tip={tip}>
                        {token}
                      </DeathRowStatic>
                    )
                  })}
                  {deathsInEvent.length > DEATHS_PREVIEW_LIMIT && (
                    <JumpButton type="button" onClick={() => jumpTo('actors')}>
                      +{deathsInEvent.length - DEATHS_PREVIEW_LIMIT}
                    </JumpButton>
                  )}
                </DeathList>
              )}
              {deathsDuringEvent.length > 0 && (
                <DuringEventLine data-tip="사건 기간과 겹쳤지만 사건 때문에 숨진 것은 아닌 인물(병사·자연사 등)">
                  {deathsInEvent.length > 0 && <span>기간 중 별세 · </span>}
                  {deathsDuringEvent
                    .map((entry) => {
                      const death = entry.deathAtEvent!
                      return `${personNameOf(entry)}(${death.label}${death.dateLabel ? ` ${shortDeathDate(death.dateLabel)}` : ''})`
                    })
                    .join(', ')}
                </DuringEventLine>
              )}
            </StackedLines>
          </FactRow>
        )}

        {/* 헤더에서 국가·인물을 뺐으므로 우측 사실 장부가 참여국과 주요 인물을 요약한다 */}
        {!hideParticipants && roleGroups.length > 0 && roleGroups.map((group) => {
          const shown = group.countries.slice(0, COUNTRIES_PER_ROLE)
          const overflow = group.countries.length - shown.length
          return (
            <FactRow key={group.label} label={group.label} wide>
              <EntityChipGroup>
                {shown.map((country) => (
                  <CountryLink
                    key={`${country.historical ? 'h' : 'm'}:${country.id}`}
                    to={pathKeys.countryDetail(country.id)}
                    aria-haspopup="dialog"
                    onMouseEnter={(mouseEvent) =>
                      schedulePeek(mouseEvent.currentTarget, {
                        kind: 'country',
                        country,
                        roleLabel: group.label,
                      })
                    }
                    onMouseLeave={clearPeek}
                    onClick={(clickEvent) => {
                      clearPeek()
                      if (!shouldInterceptEntityClick(clickEvent)) return
                      clickEvent.preventDefault()
                      onCountryClick(country.id)
                    }}
                  >
                    {country.flagEmoji && <FlagGlyph aria-hidden>{country.flagEmoji}</FlagGlyph>}
                    <span>{country.name}</span>
                  </CountryLink>
                ))}
                {overflow > 0 && (
                  <JumpButton type="button" onClick={() => jumpTo('actors')}>
                    +{overflow}
                  </JumpButton>
                )}
              </EntityChipGroup>
            </FactRow>
          )
        })}

        {!hideParticipants && !hidePeople && relatedPersons.length > 0 && (() => {
          const shownPersons = relatedPersons.slice(0, PERSONS_PREVIEW_LIMIT)
          const personOverflow = relatedPersons.length - shownPersons.length
          return (
            <FactRow label="주요 인물" wide>
              <EntityChipGroup>
                {shownPersons.map((entry) => {
                  const typedEntry = entry as EventPersonEntry
                  const displayName = personNameOf(typedEntry)
                  const rawAvatar = typedEntry.person?.profileImageUrl
                  const avatarSrc = rawAvatar ? getUploadImageUrl(rawAvatar) || rawAvatar : null
                  const initialChar = displayName.trim().slice(0, 1) || '·'
                  const isEventCausedDeath = Boolean(
                    typedEntry.deathAtEvent && typedEntry.deathAtEvent.violent !== false,
                  )
                  const personToken = (
                    <>
                      <MiniPersonAvatar
                        aria-hidden
                        $memorial={isEventCausedDeath}
                        style={avatarSrc ? undefined : nameHueStyle(displayName)}
                      >
                        {avatarSrc ? (
                          <img src={avatarSrc} alt="" loading="lazy" decoding="async" />
                        ) : (
                          <span>{initialChar}</span>
                        )}
                      </MiniPersonAvatar>
                      <span>{displayName}</span>
                      {isEventCausedDeath && (
                        <InlineMemorialFlower aria-hidden>
                          <LuFlower2 size={11} />
                        </InlineMemorialFlower>
                      )}
                    </>
                  )
                  return onPersonClick ? (
                    <PersonButton
                      key={typedEntry.personId}
                      type="button"
                      aria-haspopup="dialog"
                      onMouseEnter={(mouseEvent) =>
                        schedulePeek(mouseEvent.currentTarget, {
                          kind: 'person',
                          entry: typedEntry,
                          displayName,
                          avatarSrc,
                        })
                      }
                      onMouseLeave={clearPeek}
                      onClick={() => {
                        clearPeek()
                        onPersonClick(typedEntry.personId)
                      }}
                    >
                      {personToken}
                    </PersonButton>
                  ) : (
                    <PersonStaticToken
                      key={typedEntry.personId}
                      onMouseEnter={(mouseEvent) =>
                        schedulePeek(mouseEvent.currentTarget, {
                          kind: 'person',
                          entry: typedEntry,
                          displayName,
                          avatarSrc,
                        })
                      }
                      onMouseLeave={clearPeek}
                    >
                      {personToken}
                    </PersonStaticToken>
                  )
                })}
                {personOverflow > 0 && (
                  <JumpButton type="button" onClick={() => jumpTo('actors')}>
                    +{personOverflow}
                  </JumpButton>
                )}
              </EntityChipGroup>
            </FactRow>
          )
        })()}

        {!hideParticipants && uniqueDeployedUnits.length > 0 && (() => {
          const shownUnits = uniqueDeployedUnits.slice(0, UNITS_PREVIEW_LIMIT)
          const unitOverflow = uniqueDeployedUnits.length - shownUnits.length
          return (
            <FactRow label="참전 부대" wide>
              <EntityChipGroup>
                {shownUnits.map((sideUnit) => {
                  const unitTypeLabel = sideUnit.unit.unitType
                    ? militaryUnitTypeLabelKo(sideUnit.unit.unitType)
                    : null
                  const tooltip = [
                    sideUnit.unit.name,
                    unitTypeLabel,
                    sideUnit.unit.countryName,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <MilitaryUnitFactLink
                      key={sideUnit.id}
                      to={pathKeys.militaryUnitDetail(sideUnit.unit.id)}
                      viewTransition
                      title={tooltip}
                    >
                      <FiShield aria-hidden />
                      <span>{sideUnit.unit.name}</span>
                    </MilitaryUnitFactLink>
                  )
                })}
                <JumpButton
                  type="button"
                  onClick={() => jumpTo('module-sides')}
                  title="수치·전력 탭의 전투서열(ORBAT)로 이동"
                >
                  {unitOverflow > 0 ? `+${unitOverflow}` : '전투서열'}
                </JumpButton>
              </EntityChipGroup>
            </FactRow>
          )
        })()}

        {/* 단일 상위 사건과 정기 시리즈는 히어로(브레드크럼 · 흐름 띠)에 이미 표시되므로,
            우측 장부에는 다중 소속(추가 상위 존재)일 때만 보조 노출해 첫 화면 중복을 막는다 */}
        {parent && extraParentCount > 0 && (
          <FactRow label="상위 사건" wide>
            <ParentLink
              to={pathKeys.events.detail(parent.id)}
              viewTransition
              title={parent.title}
            >
              {parent.title}
            </ParentLink>
            <JumpButton type="button" onClick={() => jumpTo('network')}>
              외 {extraParentCount}
            </JumpButton>
          </FactRow>
        )}
        {treaties.length > 0 && (
          <FactRow label="조약" wide>
            <JumpButton
              type="button"
              onClick={() => jumpTo('treaties')}
              title={treaties.map((treaty) => treaty.name).join(', ')}
            >
              {treaties.length === 1 ? treaties[0].name : `${treaties.length}건`}
            </JumpButton>
          </FactRow>
        )}
        {politicalSystemsFounded.length > 0 && (
          <FactRow label="출범 헌정" wide>
            <JumpButton
              type="button"
              onClick={() => jumpTo('power')}
              title={politicalSystemsFounded
                .map((ps) => ps.name ?? ps.countryName ?? '헌정 체제')
                .join(', ')}
            >
              {politicalSystemsFounded.length === 1
                ? (politicalSystemsFounded[0].name ?? '헌정 체제 1건')
                : `${politicalSystemsFounded.length}건`}
            </JumpButton>
          </FactRow>
        )}
        {elections.length > 0 && (
          <FactRow label="연결 선거" wide>
            <JumpButton
              type="button"
              onClick={() => jumpTo('power')}
              title={elections.map((election) => election.name).join(', ')}
            >
              {elections.length === 1 ? elections[0].name : `${elections.length}건`}
            </JumpButton>
          </FactRow>
        )}
      </Rows>

      {peekState && <EntityPeekPortal state={peekState} />}
    </Panel>
  )
}

type EntityPeekPayload =
  | {
      kind: 'person'
      entry: EventPersonEntry
      displayName: string
      avatarSrc: string | null
    }
  | {
      kind: 'country'
      country: RoleCountry
      roleLabel: string
    }

interface EntityPeekState {
  anchorRect: DOMRect
  payload: EntityPeekPayload
}

function EntityPeekPortal({ state }: { state: EntityPeekState }) {
  if (typeof document === 'undefined') return null
  const cardWidth = 264
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800

  /* 우측 장부에서 뜰 때 화면 오른쪽 밖으로 잘리지 않도록 좌우 여백 14px 안에 안전 고정 */
  const preferredLeft = state.anchorRect.left + state.anchorRect.width / 2 - cardWidth / 2
  const clampedLeft = Math.max(14, Math.min(preferredLeft, viewportWidth - cardWidth - 14))
  const placeAbove = state.anchorRect.bottom + 150 > viewportHeight && state.anchorRect.top > 160
  const topPosition = placeAbove ? state.anchorRect.top - 8 : state.anchorRect.bottom + 8

  const { payload } = state

  if (payload.kind === 'country') {
    const { country, roleLabel } = payload
    const detailText = country.roleDescription?.trim() || country.note?.trim() || null
    return createPortal(
      <PeekCard
        $above={placeAbove}
        style={{ left: `${clampedLeft}px`, top: `${topPosition}px`, width: `${cardWidth}px` }}
        aria-hidden
      >
        <PeekHeader>
          {country.flagEmoji && <PeekFlag>{country.flagEmoji}</PeekFlag>}
          <PeekHeadText>
            <PeekTitle>{country.name}</PeekTitle>
            <PeekMetaRow>
              <PeekBadge>{roleLabel}</PeekBadge>
              {country.historical && <PeekSubMeta>역사 국가</PeekSubMeta>}
            </PeekMetaRow>
          </PeekHeadText>
        </PeekHeader>
        {detailText && <PeekProse>{detailText}</PeekProse>}
        <PeekFootHint>클릭하여 국가 정보 열기</PeekFootHint>
      </PeekCard>,
      document.body,
    )
  }

  const { entry, displayName, avatarSrc } = payload
  const offices = entry.officesAtEvent ?? []
  const countryName = entry.participationCountryName?.trim() || null
  const roleText = entry.role?.trim() || null
  const noteText = entry.note?.trim() || null
  const initialChar = displayName.trim().slice(0, 1) || '·'
  const isEventCausedDeath = Boolean(entry.deathAtEvent && entry.deathAtEvent.violent !== false)

  return createPortal(
    <PeekCard
      $above={placeAbove}
      style={{ left: `${clampedLeft}px`, top: `${topPosition}px`, width: `${cardWidth}px` }}
      aria-hidden
    >
      <PeekHeader>
        <PeekAvatar $memorial={isEventCausedDeath}>
          {avatarSrc ? (
            <img src={avatarSrc} alt="" decoding="async" />
          ) : (
            <span>{initialChar}</span>
          )}
        </PeekAvatar>
        <PeekHeadText>
          <PeekTitle>{displayName}</PeekTitle>
          {(countryName || entry.deathAtEvent) && (
            <PeekMetaRow>
              {countryName && <PeekBadge>{countryName}</PeekBadge>}
              {entry.deathAtEvent && (
                <PeekSubMeta>
                  {isEventCausedDeath ? <LuFlower2 size={10.5} aria-hidden /> : '기간 중 '}
                  <span>
                    {entry.deathAtEvent.label}
                    {entry.deathAtEvent.dateLabel ? ` · ${entry.deathAtEvent.dateLabel}` : ''}
                  </span>
                </PeekSubMeta>
              )}
            </PeekMetaRow>
          )}
        </PeekHeadText>
      </PeekHeader>
      {offices.length > 0 && <PeekOfficeLine>당시 {offices.join(' · ')}</PeekOfficeLine>}
      {roleText && <PeekRoleLine>{roleText}</PeekRoleLine>}
      {noteText && <PeekProse>{noteText}</PeekProse>}
      <PeekFootHint>클릭하여 인물 상세 열기</PeekFootHint>
    </PeekCard>,
    document.body,
  )
}

/**
 * 한 행 = 한 사실. 라벨 열은 고정 폭이라 값들이 같은 x에서 시작한다(훑어 내려가기 쉽게).
 * `wide` — 이름·문장처럼 길어질 수 있는 값. 한 열 배치에서 여러 열로 접힐 때 행 전체를 쓴다.
 */
function FactRow({
  label,
  wide = false,
  children,
}: {
  label: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <Row $wide={wide}>
      <RowLabel>{label}</RowLabel>
      <RowValue>{children}</RowValue>
    </Row>
  )
}

const Panel = styled.section`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0;
  background: transparent;

  @container eventdetail (max-width: 919px) {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 18px;
    row-gap: 6px;
  }
`

const EditableLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};

  [data-edit-host] {
    min-width: 0;
    overflow: hidden;
  }

  [data-edit-host] > span:first-child {
    text-decoration-line: none;
  }

  [data-edit-host]:hover > span:first-child,
  [data-edit-host]:focus-within > span:first-child {
    text-decoration-line: underline;
  }
`

/**
 * 우측 장부 상단 날짜 헤더 — 예전의 34px 연도 + 아래 날짜 중복을 없애고,
 * 기간 전체와 지속 기간 배지를 한 묶음의 대표 메타로 보여 준다.
 */
const DateHeaderRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-bottom: 2px;

  /* 한 열 배치에서는 날짜를 히어로(제목 밑)가 든다 */
  @container eventdetail (max-width: 919px) {
    display: none;
  }
`

const DatePrimaryLine = styled(EditableLine)`
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};

  &:not([data-filled]) {
    font-size: 13.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

/* 지속 기간 — 날짜 줄 뒤에 '·'로 붙던 것이 긴 날짜에선 혼자 다음 줄로 떨어져 고아처럼 섰다. 모래시계 알약으로 세운다 */
const DurationBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px 2px 7px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.secondary};
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};

  svg {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
    opacity: 0.8;
  }
`

/**
 * 위치 — 실데이터가 길다("이란(테헤란·나탄즈·포르도…), 이스라엘(텔아비브…), 카타르(…)
 * — 광역 중동 전구."). 312px 패널에서 4줄을 먹으며 장부의 첫 화면을 밀어냈다.
 * 색인이므로 **두 줄로 자르고** 전체는 title(hover)과 편집 모드가 갖는다.
 */
const LocationLine = styled(EditableLine)`
  align-items: flex-start;

  /* 한 줄에서 위치는 남는 폭을 다 쓰되, 값이 길면 줄어 말줄임으로 */
  @container eventdetail (max-width: 919px) {
    flex: 0 1 auto;
  }

  /* 빈 위치는 '값'이 아니라 **추가 동작**으로 읽혀야 한다 — 기울임 '위치'가 핀 아이콘 옆에 서 있으면
     장소가 '위치'인 것처럼 보였다. 정체·아이콘 모두 한 단 물린다. */
  &:not([data-filled]) {
    opacity: 0.7;

    [data-empty='true'] {
      font-style: normal;
    }
  }

  [data-edit-host] > span:first-child {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    @container eventdetail (max-width: 639px) {
      -webkit-line-clamp: 1;
    }
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
`

/**
 * 날짜 줄 — **tabular-nums만** 걸고 mono 글꼴은 쓰지 않는다.
 *
 * 처음엔 DIGIT_DISPLAY(mono 스택)를 걸었는데, 값이 '2025년 6월 12일'처럼 한글을 품고 있어
 * '년·월·일'이 mono 스택에서 폴백되며 앞뒤 간격이 벌어졌다(실측 확인). 자릿수 정렬이라는
 * 목적은 tabular-nums 하나로 달성되고, 글꼴은 본문과 같아야 한 줄로 읽힌다.
 */
/** 원 사료 날짜 — 날짜 줄과 함께 한 열 배치에선 숨는다(그 폭의 날짜는 히어로가 든다) */
const OriginalDateSlot = styled.div`
  display: flex;
  flex-direction: column;
  @container eventdetail (max-width: 919px) {
    display: none;
  }
`

const PinIcon = styled.span`
  display: inline-flex;
  flex-shrink: 0;
  color: ${metaText};
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), color 0.16s ease;

  /* 지도에 찍힌 위치 — 핀이 강조색으로 선다 */
  &[data-pinned='true'] {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  ${LocationLine}:hover > & {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  /* 여러 줄 장소에서 핀이 첫 줄 글자보다 위로 떠 있었다 — 첫 줄 가운데에 맞춘다 */
  ${LocationLine} > & {
    margin-top: 3px;
  }

  svg {
    width: 13px;
    height: 13px;
  }
`

const LocationNote = styled.span`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.5;
  color: ${metaText};

  /* 휴대폰 폭 — 탭 위 자리를 아낀다. 메모는 마우스 올림(title)·'지도' 모달이 든다 */
  @container eventdetail (max-width: 639px) {
    display: none;
  }
`

const ChildMapLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
`

const EmptyLocationTrigger = styled.button`
  appearance: none;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: ${metaText};
  cursor: pointer;
  transition: color ${MOTION.fast};

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};

    span:last-child {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

const ChildMapLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  svg {
    width: 13px;
    height: 13px;
  }
  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const MiniMapButton = styled.button`
  display: block;
  width: 100%;
  margin: 4px 0 4px;
  padding: 0;
  overflow: hidden;
  border: none;
  border-radius: 8px;
  background: transparent;
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'inset 0 0 0 1px #2e2e2e'
      : 'inset 0 0 0 1px #e5e5e5'};
  cursor: zoom-in;
  isolation: isolate;
  transition: box-shadow 0.16s ease;

  @container eventdetail (max-width: 919px) {
    display: none;
  }

  &:hover,
  &:focus-visible {
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'inset 0 0 0 1px #484848'
        : 'inset 0 0 0 1px #bdbdbd'};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const MiniMapLoading = styled.div`
  height: 140px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0, 0, 0, 0.04)')};
`

const LocationName = styled.div`
  min-width: 0;

  [data-clamped] & {
    /* 안쪽이 인라인 편집 칸이라 line-clamp가 듣지 않는다 — 두 줄 높이로 자른다 */
    max-height: 3em;
    line-height: 1.5;
    overflow: hidden;
  }
`

const LocationText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const LocationActions = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
  font-size: 12px;
`

/* '지도에 찍기' — 장소 글 밑에 같은 굵기 글자로 붙어 장소 이름의 일부처럼 읽혔다. 옅은 알약 단추로 세운다 */
const LocationMapButton = styled.button`
  padding: 2px 10px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.07)')};
  }
`

const LocationExternal = styled.a`
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/**
 * 사실 행 묶음.
 *
 * 한 열 배치에서는 이 패널이 문서 폭(720px)을 그대로 받는다 — 폭이 남으면 짧은 사실
 * (기간·인물 수)은 여러 열로 접고, 이름·문장 값(wide)은 행 전체를 쓴다.
 */
const Rows = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: 10px;
  margin-top: 8px;
  /* 날짜·장소 묶음과 사실 행 사이는 선 없이 여백으로 가른다 */
  padding: 14px 0 0;
  background: transparent;

  &:empty {
    display: none;
  }

  @container eventdetail (max-width: 639px) {
    &:not([data-open]) {
      display: none;
    }
  }

  @container eventdetail (max-width: 919px) {
    order: 10;
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 28px;
    margin-top: 6px;
    padding: 0;
    border-top: none;
  }
`

const Row = styled.div<{ $wide: boolean }>`
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  align-items: baseline;
  gap: 10px;
  padding: 0;

  @container eventdetail (max-width: 919px) {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 0;
    flex: ${({ $wide }) => ($wide ? '0 1 auto' : '0 0 auto')};
    min-width: 0;
    max-width: 100%;
  }
`

const RowLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${metaText};
`

const RowValue = styled.span`
  min-width: 0;
  font-size: 13px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow-wrap: anywhere;
`

/* 결과 문장은 길다(작전 정보의 outcome) — 세 줄까지만, 전체는 title과 작전 정보 섹션. */
const ClampedText = styled.span`
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

const StackedLines = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const EntityChipGroup = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 10px;

  /* 줄 끝의 '+2'·'전투서열'이 다음 줄로 넘어가면 6px 들여 어긋났다 — 간격은 gap이 맡는다 */
  > button {
    margin-left: 0;
  }
`

const focusRing = `
  outline-offset: 2px;
  border-radius: ${RADIUS.FOCUS};
`

const NarrowOnlyFactRow = styled.div`
  display: contents;

  @container eventdetail (min-width: 920px) {
    display: none;
  }
`

const CountryLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  font-size: 13px;
  font-weight: 500;
  /* 역사 국가도 바로 세운다 — 한글 글꼴엔 기울임체가 없어 브라우저가 억지로 기울여 읽기 어려웠고,
     '역사 국가'라는 뜻은 화면에 설명이 없었다. 구분은 미리보기 카드의 '역사 국가' 표기가 맡는다. */
  text-decoration: none;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    ${focusRing}
  }
`

const FlagGlyph = styled.span`
  font-style: normal;
  font-size: 15px;
  line-height: 1;
`

const MiniPersonAvatar = styled.span<{ $memorial?: boolean }>`
  width: 20px;
  height: 20px;
  border-radius: 50%;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  /* 사진 없는 인물은 이름 색 동그라미 — 회색 글자 원이 넷 늘어서면 누가 누군지 눈에 안 들어왔다 */
  ${({ theme }) => nameToneCss(theme.mode)}
  font-size: 10px;
  font-weight: 800;
  transition:
    transform 0.18s cubic-bezier(0.22, 1, 0.36, 1),
    filter 0.18s ease;

  ${({ $memorial, theme }) =>
    $memorial &&
    css`
      filter: grayscale(82%) contrast(0.95);
      box-shadow: 0 0 0 1px
        ${theme.mode === 'dark' ? 'rgba(244, 244, 245, 0.28)' : 'rgba(24, 24, 27, 0.22)'};
    `}

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

const InlineMemorialFlower = styled.span`
  display: inline-flex;
  align-items: center;
  color: ${metaText};
  opacity: 0.85;
  flex-shrink: 0;
`

const PersonButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: inherit;
  cursor: pointer;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 2px;

    ${MiniPersonAvatar} {
      transform: scale(1.08);
      filter: grayscale(0%) contrast(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    ${focusRing}
  }
`

const PersonStaticToken = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 500;
`

/** 숨진 인물 — 한 줄에 한 명, 사인·날짜는 오른쪽 끝에 세로로 맞춘 작은 장부 */
const DeathList = styled.span`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
`

const DeathRowButton = styled(PersonButton)`
  display: flex;
  width: 100%;
  text-align: left;
`

const DeathRowStatic = styled(PersonStaticToken)`
  display: flex;
  width: 100%;
`

const DeathName = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/** 숨진 인물 이름 옆 '✿ 전사 6.13' — 옅은 보조 글자, 오른쪽 끝 */
const DeathCaption = styled.span`
  flex-shrink: 0;
  margin-left: 6px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  font-weight: 500;
  color: ${metaText};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`

/** 기간 중 별세 — 사건 때문이 아닌 죽음은 이름을 칩으로 세우지 않고 옅은 한 줄로만 */
const DuringEventLine = styled.span`
  font-size: 12px;
  line-height: 1.5;
  color: ${metaText};
  cursor: default;
`

const MilitaryUnitFactLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: inherit;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition: color 0.14s ease;

  svg {
    width: 12.5px;
    height: 12.5px;
    flex-shrink: 0;
    color: ${metaText};
    transition: color 0.14s ease;
  }

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 2px;

    svg {
      color: ${({ theme }) => ledgerAccent(theme.mode)};
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    ${focusRing}
  }
`

const peekInBelow = keyframes`
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

const peekInAbove = keyframes`
  from {
    opacity: 0;
    transform: translateY(calc(-100% + 4px)) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(-100%) scale(1);
  }
`

const PeekCard = styled.div<{ $above: boolean }>`
  position: fixed;
  z-index: 980;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#303030' : '#e5e5e5')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#202020' : '#ffffff'};
  box-shadow: 0 10px 28px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.45 : 0.12)});
  transform: ${({ $above }) => ($above ? 'translateY(-100%)' : 'translateY(0)')};

  @media (prefers-reduced-motion: no-preference) {
    animation: ${({ $above }) => ($above ? peekInAbove : peekInBelow)} 0.18s
      cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const PeekHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
`

const PeekAvatar = styled.div<{ $memorial?: boolean }>`
  width: 34px;
  height: 34px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 13px;
  font-weight: 700;
  color: ${metaText};
  ${({ $memorial }) => ($memorial ? 'filter: grayscale(82%) contrast(0.95);' : '')}

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

const PeekFlag = styled.span`
  font-size: 20px;
  line-height: 1;
  flex-shrink: 0;
`

const PeekHeadText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const PeekTitle = styled.div`
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PeekMetaRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
`

const PeekBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 10.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PeekSubMeta = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: ${metaText};
`

const PeekOfficeLine = styled.div`
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const PeekRoleLine = styled.div`
  font-size: 12px;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PeekProse = styled.div`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 11.5px;
  line-height: 1.48;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PeekFootHint = styled.div`
  padding-top: 4px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 10.5px;
  color: ${metaText};
`

const ParentLink = styled(Link)`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    ${focusRing}
  }
`

/* 수·'외 N' — 누르면 그 섹션으로. 글자처럼 보이되 눌리는 것임을 hover 밑줄로. */
const JumpButton = styled.button`
  padding: 0;
  margin-left: 6px;
  border: none;
  background: transparent;
  font: inherit;
  font-weight: 600;
  color: inherit;
  /* 이름이 두 줄이 되면 단추 글이 가운데로 몰리고 왼쪽 라벨이 둘째 줄에 붙었다 */
  text-align: left;
  vertical-align: top;
  cursor: pointer;

  &:first-child {
    margin-left: 0;
  }

  &:hover {
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    ${focusRing}
  }
`

/** 휴대폰 폭에서만 보이는 사실 행 열기 — 넓은 폭에선 행이 늘 펼쳐져 있어 숨긴다 */
const FactsToggle = styled.button`
  display: none;
  padding: 2px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${metaText};
  cursor: pointer;

  @container eventdetail (max-width: 639px) {
    display: inline-flex;
    order: 9;
  }
  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
    border-radius: 2px;
  }
`
