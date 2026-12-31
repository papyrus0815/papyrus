import React, { useEffect, useId, useMemo, useRef, useState } from 'react'

import {
  FiArrowDown,
  FiArrowRight,
  FiArrowUp,
  FiCamera,
  FiCheck,
  FiClock,
  FiEdit2,
  FiExternalLink,
  FiFileText,
  FiFlag,
  FiGlobe,
  FiImage,
  FiLayers,
  FiLink2,
  FiMapPin,
  FiPlus,
  FiRepeat,
  FiSearch,
  FiTrash2,
  FiX,
} from 'react-icons/fi'
import styled, { css, type DefaultTheme, keyframes, useTheme } from 'styled-components'

import {
  EVENT_COUNTRY_ROLE_OPTIONS,
  type EventCountryParticipant,
  type EventCountryRole,
  type RecentParticipantRef,
  type SuggestedCountryCandidate,
  eventCountryRoleHint,
  extractYearSuggestionFromTitle,
  findReplacementForMismatchedCountry,
  formatPointShort,
  membershipPeriodLabel,
  moveParticipant,
  parseCompactPoint,
  participantKey,
  quickRoleDescriptionPresets,
  readRecentParticipants,
  resolveBatchCountryQuery,
  sortParticipantsByRolePriority,
  suggestCountriesForEra,
  suggestCountriesFromTitle,
  swapTwoParticipants,
} from '@/entities/event/model'
import * as S from '@/pages/events/create/event-create.styles'
import { EVENT_DOMAIN_ORDER, EVENT_DOMAINS, type EventDomainKey } from '@/entities/event/model/event-domain'
import {
  EVENT_RELATION_ROLE_OPTIONS,
  type EventRelatedDraft,
  type EventRelationRoleKey,
  inferDefaultRelationRole,
  parseRelationRoleKey,
  toRelationRoleKey,
} from '@/features/event-facets/model/register-facets'
import { getImageUrl } from '@/pages/events/utils/event-create.utils'
import { parseCoordinateInput } from '@/pages/events/detail/components/location-picker-modal'
import {
  type RecentLocationEntry,
  extractPlaceFromEventTitle,
  readRecentLocations,
  splitLocationLabelAndNote,
} from '@/pages/events/detail/components/location-text.lib'
import type { CountryResponseDto } from '@/shared/api/countries'
import type { HistoricalCountryResponseDto } from '@/shared/api/historical-countries'
import { uploadImage } from '@/shared/api/upload'
import {
  describeLifespanMismatch,
  formatCountryPeriod,
  signedYearFromIsoLike,
} from '@/shared/lib/country-period'
import {
  filterCountriesByQuery,
  matchesHintYearRange,
} from '@/shared/lib/country-picker-filter'
import { isoPeriodEnd } from '@/shared/lib/iso-date'
import { formatSignedYear } from '@/shared/lib/lifespan-text'
import { AlertBox } from '@/shared/ui/alert-box/alert-box'
import { type DatePickerPrecision } from '@/shared/ui/date-picker/date-picker-modal'
import { PopoverMenu } from '@/shared/ui/popover-menu'
import { TimeSegmentField } from '@/shared/ui/time-segment-field/time-segment-field'
import { notify } from '@/shared/ui/toast'

import { shouldEndFollowStart } from '../lib/event-date-parts'

import { EventHero, HeroPill } from './event-hero'
import { AiFilledMark } from './ai-filled-mark'
import { SeatTile } from './country-pick-map'
import { CountryPickStage } from './country-pick-stage'
import { CountryTile } from './participant-identity'
import { EventDateField } from './event-date-field'
import { countryMapView, type MapPoint } from '../lib/country-map-view'
import { yearPositionPct } from '../lib/enclosing-events'
import { buildCountryPins, type HistoricalPickSource } from '../lib/country-pick-model'
import { SIDE_SLOT_DOT } from '../lib/side-slot-dot'
import { periodSpanText } from '../lib/period-span-text'
import { project, useLands } from '../lib/world-land'
import { PlaceMiniMap } from './place-mini-map'

/*
 * 움직임 — 더해진 것이 '어디에 생겼는지' 눈이 따라가게. 새 행·카드·칩은 살짝 위에서 내려앉고,
 * 모달이 열리면 묶음이 차례로 떠오른다. 움직임 줄이기 설정이면 모두 끈다.
 */
const rowEnter = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`

/* 고르는 순간 '톡' — 분야 카드·역할 칩·결과 칩 같은 눌림 버튼이 선택될 때 한 번 튄다 */
const chipPop = keyframes`
  0% {
    transform: scale(1);
  }
  40% {
    transform: scale(1.08);
  }
  100% {
    transform: scale(1);
  }
`

/* 자리는 그대로 두고 옅게만 나타난다 — 밀려 올라오면 단계를 누를 때마다 화면이 출렁인다 */
const groupEnter = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`

const enterMotion = (delay = 0) => css`
  @media (prefers-reduced-motion: no-preference) {
    animation: ${rowEnter} 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) ${delay}s both;
  }
`

export interface SimilarEventCandidate {
  id: string
  title: string
  dateLabel?: string
  startYear?: number | null
  kind?: 'SINGLE' | 'COLLECTION'
}

export interface RelatedEventsSlotProps {
  items: EventRelatedDraft[]
  onChange: (next: EventRelatedDraft[]) => void
  onOpenPicker: () => void
  /** 인라인 빠른 검색어와 결과 목록 */
  quickSearch?: {
    query: string
    onQueryChange: (next: string) => void
    candidates: Array<{
      id: string
      title: string
      dateLabel?: string
      startYear?: number | null
    }>
    isSearching?: boolean
  }
  /** 동시대 추천 사건 (시작 연도 전후 사건 중 아직 연결 안 된 것) */
  contemporarySuggestions?: Array<{
    id: string
    title: string
    dateLabel?: string
    startYear?: number | null
  }>
  /** '등록 후 계속' 직후 방금 등록한 사건 원클릭 연결 제안 */
  lastSavedEvent?: {
    id: string
    title: string
    startYear?: number | null
    startDate?: string
    endDate?: string
    datePrecision?: DatePickerPrecision
  } | null
  /** 현재 사건의 시작 연도(부호 연도) — 연도 비교로 기본 관계 역할 추론용 */
  currentStartYear?: number | null
}

/**
 * 사건명 안에 '—' 또는 괄호로 이칭·작전명이 섞여 있으면 본 제목과 부제로 쪼갤 후보를 뽑는다.
 * 순수 연도 표기('(1941)', '(1588년)')는 연도 추출 추천과 겹치므로 제외한다.
 */
export function extractDetachableSubtitleFromTitle(
  rawTitle: string,
): { mainTitle: string; detachedSubtitle: string } | null {
  const trimmed = rawTitle.trim()
  if (trimmed.length < 5) return null

  const dashMatch = /^(.{2,}?)\s+[—–]\s+(.{2,})$/.exec(trimmed)
  if (dashMatch) {
    return {
      mainTitle: dashMatch[1].trim(),
      detachedSubtitle: dashMatch[2].trim().slice(0, 150),
    }
  }

  const parenMatch = /^(.*?)\s*[（(]([^()（）]{2,120})[)）]\s*(.*)$/.exec(trimmed)
  if (parenMatch) {
    const inside = parenMatch[2].trim()
    if (/^(?:기원전\s*|BC\s*)?\d{1,4}(?:\s*[~–-]\s*\d{1,4})?년?$/i.test(inside)) {
      return null
    }
    const mergedMain = [parenMatch[1].trim(), parenMatch[3].trim()]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (mergedMain.length >= 2) {
      return {
        mainTitle: mergedMain,
        detachedSubtitle: inside.slice(0, 150),
      }
    }
  }

  return null
}

/**
 * 이벤트 기본 정보 입력 섹션
 */
interface BasicInfoSectionProps {
  // 기본 정보
  title: string
  setTitle: (value: string) => void
  /** 부제 · 이칭·작전명 (선택 단문, 최대 150자) */
  subtitle?: string
  setSubtitle?: (value: string) => void
  /** 당대·현지 원어 사건명 (선택, 최대 300자) */
  originalTitle?: string
  setOriginalTitle?: (value: string) => void
  description: string
  setDescription: (value: string) => void
  /** 개요 설명 전용 경량 AI 작성 · 다듬기 슬롯 */
  overviewAiSlot?: {
    loading: boolean
    canGenerate: boolean
    hasUndo: boolean
    onWrite: () => void
    onPolish: () => void
    onUndo: () => void
  }
  startDate: string
  setStartDate: (value: string) => void
  startTime: string
  setStartTime: (value: string) => void
  endDate: string
  setEndDate: (value: string) => void
  endTime: string
  setEndTime: (value: string) => void
  /**
   * 날짜 정밀도 — 연도만·연월만 아는 사건. 세터를 주면 달력에서 월·일을 비울 수 있다.
   * 없으면 예전처럼 연·월·일을 모두 고른다(다른 호출부 무변경).
   */
  startDatePrecision?: DatePickerPrecision
  setStartDatePrecision?: (value: DatePickerPrecision) => void
  endDatePrecision?: DatePickerPrecision
  setEndDatePrecision?: (value: DatePickerPrecision) => void
  /** 분야 키 — 빈 문자열이면 아직 안 고름(필수라 제출 때 오류) */
  category: EventDomainKey | ''
  setCategory: (value: EventDomainKey | '') => void
  thumbnail: string
  setThumbnail: (value: string) => void
  setThumbnailFile: (file: File | null) => void

  /** 키워드 (동일 사건 매핑용, 선택) */
  keywords?: string[]
  setKeywords?: (value: string[]) => void

  /**
   * 참여국 (선택) — 현대·역사를 한 배열에. 등록 시점에 역할과 한 줄 서술까지
   * 적을 수 있다("조약 체결국을 디테일하게"가 여기서 끝난다). 주도국은
   * role='INITIATOR'이고, 예전의 별표 토글은 역할에 흡수되어 사라졌다.
   */
  relatedCountries?: EventCountryParticipant[]
  setRelatedCountries?: (value: EventCountryParticipant[]) => void
  availableCountries?: CountryResponseDto[]
  availableHistoricalCountries?: HistoricalCountryResponseDto[]
  onOpenCountryModal?: () => void
  /** 선택된 참여국 행에서 해당 역사국가의 등록 정보를 바로 편집할 때 호출 */
  onEditHistoricalParticipant?: (historicalCountryId: string) => void

  /**
   * 상위 사건(선택) 슬롯 — '부모에서 가지를 낳는' 트리 등록용. undefined면 행 자체를
   * 렌더하지 않는다(편집 모달 등 하이드레이션 미지원 지면). 피커 모달·선택 상태는
   * 부모(EventBasicForm)가 소유하고, 이 섹션은 칩·버튼 표시만 담당한다.
   */
  parentEventSlot?: {
    parent: { id: string; title: string } | null
    /** 상위 사건의 시작·종료일 ISO — 하위 사건 시작일 빠른 채우기 및 기간 벗어남 소프트 경고용 */
    parentPeriod?: {
      startDate?: string | null
      endDate?: string | null
    }
    onOpenPicker: () => void
    onClear: () => void
    quickSearch?: {
      query: string
      onQueryChange: (next: string) => void
      candidates: Array<{
        id: string
        title: string
        dateLabel?: string
        startYear?: number | null
      }>
      isSearching?: boolean
      onSelectCandidate?: (candidate: {
        id: string
        title: string
        dateLabel?: string
        startYear?: number | null
      }) => void
    }
    /** 이 사건의 기간을 품는 묶음 사건 추천 */
    contemporarySuggestions?: Array<{
      id: string
      title: string
      dateLabel?: string
      startYear?: number | null
      endYear?: number | null
    }>
    onSelectCandidate?: (candidate: {
      id: string
      title: string
      dateLabel?: string
      startYear?: number | null
    }) => void
  }

  /**
   * 정기 회의·행사 시리즈(선택) 슬롯 — 아세안·APEC·쿼드 정상회의, WTO 각료회의 등 주기적 사건 연결.
   */
  eventSeriesSlot?: {
    series: {
      id: string
      title: string
      cadenceLabel?: string | null
      organizationName?: string | null
    } | null
    seriesEdition: string
    onSeriesEditionChange: (value: string) => void
    seriesEditionLabel: string
    onSeriesEditionLabelChange: (value: string) => void
    onOpenPicker: () => void
    onClear: () => void
  }

  /**
   * 연관 사건(선택) 슬롯 — 계기·배경·대응·동시 진행 등 상위/하위 묶음이 아닌 사건끼리의 연결.
   * 신규 등록 전용.
   */
  relatedEventsSlot?: RelatedEventsSlotProps

  /**
   * 사건명 입력 시 이미 등록된 유사·중복 사건을 알려주고
   * 원클릭으로 상위 사건 지정 또는 연관 사건 추가를 지원하는 슬롯
   */
  similarEventsSlot?: {
    candidates: SimilarEventCandidate[]
    onSelectAsParent?: (candidate: SimilarEventCandidate) => void
    onAddAsRelated?: (candidate: SimilarEventCandidate) => void
    /**
     * 이름이 똑같은 기존 사건 — 유사 사건 한 줄에 묻어 두면 그대로 4단계까지 채운 뒤 저장에서야
     * 거절된다(다른 계정 사건이면 그대로 중복 생성). '그래도 새로 등록'을 누르기 전까지 저장을 막는다.
     */
    exactDuplicate?: {
      candidate: SimilarEventCandidate
      href: string
      acknowledged: boolean
      onAcknowledge: () => void
      onUndoAcknowledge: () => void
    }
  }

  /** 분야를 안 고르고 제출했을 때 */
  categoryError?: string
  /** 사건명 입력 시 바로 아래에 띄우는 추천 분류 원클릭 칩 */
  titleSuggestionSlot?: {
    label: string
    onApply: () => void
  }
  /** 사건명 바로 아래에 붙는 인라인 AI 빠른 채우기 슬롯(폼 전체 출렁임 방지) */
  titleAiSlot?: React.ReactNode
  /** 세부 분야 칸 — 분야 바로 아래, 분야 › 세부의 2단계(붙는 기록을 정한다) */
  typeSlot?: React.ReactNode
  /** 기간 칸 아래 — AI 초안의 시기 근거 줄 */
  periodAside?: React.ReactNode
  /** 선택된 참여국 아래 — AI 초안이 DB에서 못 찾은 참여국·참여국 근거 */
  participantsAside?: React.ReactNode
  /** 연관 사건 아래 — AI 초안이 DB에서 못 찾은 연관 사건(잇기·이어서 등록) */
  relatedEventsAside?: React.ReactNode
  /** 세부의 핵심 기록 묶음 — '연결' 묶음 뒤 */
  recordsSlot?: {
    title: string
    /** 현재 입력된 핵심 기록 요약 문구 (예: '진영 2 · 기관 1 · 인물 3') */
    summary?: string
    content: React.ReactNode
  }
  /**
   * 2단 분할 우측 패널에서 세부 분야를 아직 고르지 않았을 때,
   * 마우스를 좌측으로 옮기지 않고도 즉시 주요 세부 분야를 열 수 있는 빠른 선택 슬롯
   */
  quickRecordTypesSlot?: {
    label?: string
    items: ReadonlyArray<{
      key: string
      label: string
      domainLabel?: string
    }>
    onSelect: (key: string) => void
    parentRecordsSlot?: {
      parentTitle: string
      summaryLabel: string
      onImport: () => void
    }
  }
  /** 참여국이 고른 세부의 핵심 기록이면 그 세부 이름 — 라벨의 '(선택)'을 대신한다 */
  participantsCoreOf?: string
  /** 참여국 '한 일(roleDescription)' 입력칸 placeholder — 세부 분야별로 맥락화 */
  roleDescriptionPlaceholder?: string
  /** 최근 사용한 참여국 목록 (생략 시 localStorage에서 읽음) */
  recentParticipants?: RecentParticipantRef[]

  /** 상위 사건의 참여국 전체(이미 고른 나라 포함) — 등록 페이지의 나라 줄에서 앞에 세운다 */
  parentNationKeys?: ReadonlySet<string>
  /** 상위 사건의 참여국 불러오기 — 상위를 골랐고 아직 안 들어온 나라가 있을 때만 */
  parentCountriesSlot?: {
    count: number
    parentTitle: string
    onImport: () => void
  }

  /**
   * 진영(sides) 패싯 활성 시 참여국 행 안에서 바로 1편/2편을 배정하고
   * 아래 '기록 › 진영' 보드와 실시간 동기화하는 슬롯
   */
  participantSidesSlot?: {
    assignment: Partial<Record<string, 'A' | 'B' | 'C' | 'D'>>
    sideNames: ReadonlyArray<string>
    onAssign: (participantKey: string, slot: 'A' | 'B' | 'C' | 'D' | null) => void
    onReplaceKey?: (oldKey: string, newKey: string) => void
  }

  /**
   * 사건 종류(단일/묶음) — 신규 등록에서만. undefined면 행을 그리지 않는다(편집 모달: 전환은 상세 몫).
   */
  kindSlot?: {
    value: 'SINGLE' | 'COLLECTION'
    onChange: (value: 'SINGLE' | 'COLLECTION') => void
    /** 세부 분야 때문에 자동으로 정해졌을 때의 사유 — 손으로 고르면 null */
    autoReason?: string | null
  }

  /**
   * 사건 위치(선택) 슬롯 — 장소 이름(설명) 입력과 지도 핀 좌표 선택을 지원한다.
   */
  locationSlot?: {
    location: string
    setLocation: (next: string) => void
    latitude?: number | null
    longitude?: number | null
    locationNote?: string
    setLocationNote?: (next: string) => void
    onSelectCoordinates?: (lat: number, lng: number) => void
    onClearCoordinates?: () => void
    onOpenMapModal: () => void
    quickSearch?: {
      candidates: ReadonlyArray<{
        placeId: string
        shortName: string
        displayName: string
        lat: number
        lng: number
      }>
      isSearching?: boolean
    }
    /** 상위 사건에 지정된 위치·좌표·메모를 원클릭으로 가져오는 슬롯 */
    parentLocation?: {
      parentTitle: string
      location: string
      latitude?: number | null
      longitude?: number | null
      note?: string | null
    }
    /** 최근 사용한 위치 목록 (생략 시 localStorage에서 읽음) */
    recentLocations?: ReadonlyArray<RecentLocationEntry>
  }

  // UI 상태
  playClickSound: () => void
  getDateError: () => string | null
  calculateDaysDifference: () => number | null
  // 폼 제출 시도 후 노출되는 inline 에러 — 부모에서 submitAttempted 분기 후 전달
  titleError?: string
  startDateError?: string
  // 종료일 < 시작일은 즉시 노출 (제출 시도 전이라도)
  endDateError?: string
  /** 날짜 칸 직접 입력이 날짜가 못 될 때(2월 30일·연도 없는 월 등) — 폼이 저장을 막는 데 쓴다 */
  onDateInputErrorChange?: (which: 'start' | 'end', message: string | null) => void
  /**
   * 레이아웃 모드 — 'split'이면 좌측(기본 정보 + 맥락·부가 정보)과
   * 우측(참여 주체 · 핵심 기록) 2단 워크스페이스로 분할 렌더한다.
   */
  layoutMode?: 'single' | 'split'
  /** 모달 머리 더보기에서 정하는 좌우 비율 — 주면 칸 머리의 비율 조절을 그리지 않는다 */
  splitRatio?: 'left-wide' | 'equal' | 'right-wide'
  /** 모달의 첫 단계 '분야 카드 보드'를 다시 열어 작성 내용을 유지한 채 분야를 전환 */
  onOpenDomainIntro?: () => void
  /** 현재 선택된 2차 세부 분야 라벨 (표지 알약·접힌 분류 바 표시용) */
  selectedTypeLabel?: string
  /** 첫 단계 카드 위저드에서 이미 1·2차를 고르고 들어온 경우 분류 행을 처음부터 한 줄로 접어 둔다 */
  defaultClassificationCollapsed?: boolean
  /** 4단계 위저드 모달에서 STEP 3 → STEP 4(진영·세부 기록 전용 화면)로 전환하는 핸들러 */
  onGoToStep4?: () => void
  /** 위저드 단계별 노출 모드 ('step3-core'·'step4-context': 모달 2탭, 'studio-step2~5': 전용 스튜디오 5스텝, 'full': 전체) */
  wizardViewMode?:
    | 'full'
    | 'step3-core'
    | 'step4-context'
    | 'studio-step2-basic'
    | 'studio-step3-countries'
    | 'studio-step4-actors'
    | 'studio-step5-context'
}

interface DomainPlaySpec {
  moodGlyph: string
  moodTitle: string
  moodHint: string
  titlePlaceholder: string
  subtitlePlaceholder: string
  storyCues: readonly string[]
  keywordSparks: readonly string[]
}

const DEFAULT_PLAY_SPEC: DomainPlaySpec = {
  moodGlyph: '✦',
  moodTitle: '역사 장면 기록',
  moodHint: '아래에서 분야를 고르면 성격에 맞는 서사 가이드와 맞춤 기록판이 열려요',
  titlePlaceholder: '예: 제2차 세계 대전',
  subtitlePlaceholder: '예: 바르바로사 작전 — 나치 독일의 소련 침공 지시',
  storyCues: ['발단과 배경', '주요 전개 과정', '역사적 결과와 영향'],
  keywordSparks: [],
}

const DOMAIN_PLAYBOOK: Record<EventDomainKey, DomainPlaySpec> = {
  POLITICS: {
    moodGlyph: '🏛',
    moodTitle: '권력 · 헌정 전환 모드',
    moodHint: '주도 세력, 정권·제도 변화, 핵심 인물의 역할을 생생하게 기록해 보세요',
    titlePlaceholder: '예: 프랑스 대혁명 · 명예혁명 · 제헌헌법 제정',
    subtitlePlaceholder: '예: 구체제의 붕괴와 국민주권 원칙의 확립',
    storyCues: ['정치적 갈등 배경', '주도 세력과 경과', '제도적 변화와 의의'],
    keywordSparks: ['개혁', '헌정', '정권교체', '정변'],
  },
  DIPLOMACY: {
    moodGlyph: '🌐',
    moodTitle: '외교 · 조약 협상 모드',
    moodHint: '당사국 간 협상과 체결 조약, 국경·동맹 질서의 재편을 담아 보세요',
    titlePlaceholder: '예: 베스트팔렌 조약 체결 · 얄타 회담 · 포츠담 선언',
    subtitlePlaceholder: '예: 30년 전쟁 종결과 근대 주권국가 체제의 성립',
    storyCues: ['회담·협상 배경', '핵심 합의 조항', '국제 질서 변화'],
    keywordSparks: ['조약', '정상회담', '동맹', '외교교섭'],
  },
  MILITARY: {
    moodGlyph: '⚔',
    moodTitle: '전장 · 작전 대결 모드',
    moodHint: '우측 진영 VS 대결 보드에서 교전 진영·승패·지휘관을 바로 배치할 수 있어요',
    titlePlaceholder: '예: 노르망디 상륙 작전 · 한산도 대첩 · 제2차 세계 대전',
    subtitlePlaceholder: '예: 오버로드 작전 — 서부전선 반격의 결정적 분수령',
    storyCues: ['발단·개전 배경', '병력 및 전개 양상', '승패 요인과 전후 여파'],
    keywordSparks: ['전투', '전환점', '공방전', '군사작전'],
  },
  ECONOMY: {
    moodGlyph: '📈',
    moodTitle: '시장 · 산업 파동 모드',
    moodHint: '경제 위기·산업 도약의 원인과 파급 지표, 정책 대응을 기록해 보세요',
    titlePlaceholder: '예: 1929년 세계 대공황 · 브레턴우즈 체제 출범',
    subtitlePlaceholder: '예: 뉴욕 증시 폭락으로 촉발된 세계 금융·실물 위기',
    storyCues: ['구조적 발생 원인', '시장 파급과 주요 지표', '정책 대응과 여파'],
    keywordSparks: ['금융위기', '산업혁명', '통상', '통화체제'],
  },
  SOCIETY: {
    moodGlyph: '🔥',
    moodTitle: '시민 · 사회 변동 모드',
    moodHint: '시민 운동·재해·인구 이동과 시대의 일상 변화를 담아 보세요',
    titlePlaceholder: '예: 몽고메리 버스 보이콧 · 리스본 대지진',
    subtitlePlaceholder: '예: 시민 불복종 운동의 확산과 인권 의식의 전환',
    storyCues: ['사회적 배경', '참여 양상과 전개', '사회 변화와 유산'],
    keywordSparks: ['시민운동', '사회개혁', '인권', '민중봉기'],
  },
  CULTURE: {
    moodGlyph: '🎨',
    moodTitle: '예술 · 문화 유산 모드',
    moodHint: '새로운 사조의 탄생과 시대를 대표하는 문화적 성취를 남겨 보세요',
    titlePlaceholder: '예: 피렌체 르네상스 개화 · 직지심체요절 간행',
    subtitlePlaceholder: '예: 인문주의 부흥과 예술사의 새로운 지평',
    storyCues: ['시대·창작 배경', '핵심 양식과 특징', '후대 문화사적 영향'],
    keywordSparks: ['예술사조', '문화유산', '출판', '건축'],
  },
  RELIGION: {
    moodGlyph: '🕯',
    moodTitle: '신앙 · 교리 분기 모드',
    moodHint: '공의회·종교개혁·경전 편찬 등 신앙사적 분수령을 기록해 보세요',
    titlePlaceholder: '예: 비텐베르크 95개조 반박문 · 니케아 공의회',
    subtitlePlaceholder: '예: 면벌부 비판으로 시작된 서유럽 종교개혁의 도화선',
    storyCues: ['교리·시대 배경', '핵심 논쟁과 결의', '교단 및 사회 파급'],
    keywordSparks: ['종교개혁', '공의회', '교리논쟁', '성지'],
  },
  SCIENCE: {
    moodGlyph: '🔬',
    moodTitle: '발견 · 기술 혁신 모드',
    moodHint: '과학적 돌파구와 발명, 인류 문명을 바꾼 기술 도약을 담아 보세요',
    titlePlaceholder: '예: 아폴로 11호 달 착륙 · 일반 상대성 이론 발표',
    subtitlePlaceholder: '예: 인류 최초의 달 표면 착륙과 우주 탐사 시대의 개막',
    storyCues: ['연구·탐구 배경', '핵심 원리와 성취', '과학·산업적 파급'],
    keywordSparks: ['발명', '과학혁명', '우주탐사', '패러다임'],
  },
  OTHER: {
    moodGlyph: '✦',
    moodTitle: '자유 역사 기록 모드',
    moodHint: '분류 경계를 넘어 시대를 바꾼 장면을 자유롭게 기록해 보세요',
    titlePlaceholder: '예: 제2차 세계 대전',
    subtitlePlaceholder: '예: 핵심 통칭·이칭·한 줄 요약 부제',
    storyCues: ['배경과 발단', '전개 과정', '의의와 영향'],
    keywordSparks: [],
  },
}

function parseTimelineEndpoints(dateLabel?: string | null): {
  start: string
  end: string | null
  isRange: boolean
} {
  const cleaned = dateLabel?.trim()
  if (!cleaned) {
    return { start: '시대 흐름', end: null, isRange: false }
  }
  const parts = cleaned
    .split(/\s*~\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length >= 2 && parts[0] !== parts[1]) {
    return { start: parts[0], end: parts[1], isRange: true }
  }
  return { start: parts[0] ?? cleaned, end: null, isRange: false }
}

export const BasicInfoSection: React.FC<BasicInfoSectionProps> = ({
  title,
  setTitle,
  subtitle = '',
  setSubtitle,
  originalTitle = '',
  setOriginalTitle,
  description,
  setDescription,
  overviewAiSlot,
  startDate,
  setStartDate,
  startTime,
  setStartTime,
  endDate,
  setEndDate,
  endTime,
  setEndTime,
  startDatePrecision = 'day',
  setStartDatePrecision,
  endDatePrecision = 'day',
  setEndDatePrecision,
  category,
  setCategory,
  thumbnail,
  setThumbnail,
  setThumbnailFile,
  keywords = [],
  setKeywords = () => {},
  relatedCountries = [],
  setRelatedCountries = () => {},
  availableCountries = [],
  availableHistoricalCountries = [],
  onOpenCountryModal,
  onEditHistoricalParticipant,
  parentEventSlot,
  eventSeriesSlot,
  relatedEventsSlot,
  similarEventsSlot,
  kindSlot,
  locationSlot,
  categoryError,
  titleSuggestionSlot,
  titleAiSlot,
  typeSlot,
  recordsSlot,
  quickRecordTypesSlot,
  periodAside,
  participantsAside,
  relatedEventsAside,
  participantsCoreOf,
  roleDescriptionPlaceholder = '이 나라가 한 일 (선택)',
  recentParticipants,
  parentCountriesSlot,
  parentNationKeys,
  participantSidesSlot,
  playClickSound,
  getDateError,
  calculateDaysDifference,
  titleError,
  startDateError,
  onDateInputErrorChange,
  endDateError,
  layoutMode = 'single',
  splitRatio: controlledSplitRatio,
  onOpenDomainIntro,
  selectedTypeLabel,
  defaultClassificationCollapsed = false,
  onGoToStep4,
  wizardViewMode = 'full',
}) => {
  /* 위저드(3·4단계 화면)에서는 머리 막대가 '3 기본·참여국가 / 4 진영·맥락'으로 번호를 매긴다.
     본문 묶음 머리까지 'STEP 1~4'를 달면 4단계 화면에 '4 / 4'와 'STEP 3'이 함께 보여 번호가 두 벌이 된다
     — 위저드에서는 번호 대신 점(채우면 초록)만 남긴다. 한 화면 편집(수정 등)은 그대로 STEP 번호. */
  const groupStepNumber = (step: number) =>
    wizardViewMode === 'full' ? step : undefined
  const theme = useTheme()
  const isDark = theme.mode === 'dark'
  const thumbnailInputRef = useRef<HTMLInputElement>(null)
  const [isCoverDragOver, setIsCoverDragOver] = useState(false)
  const keywordInputRef = useRef<HTMLInputElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const subtitleInputRef = useRef<HTMLInputElement>(null)
  const originalTitleInputRef = useRef<HTMLInputElement>(null)
  const detachableSubtitle = useMemo(
    () => (subtitle.trim() ? null : extractDetachableSubtitleFromTitle(title)),
    [subtitle, title],
  )
  const categoryButtonsRef = useRef<Array<HTMLButtonElement | null>>([])
  const selectedCategoryIndex = category ? EVENT_DOMAIN_ORDER.indexOf(category) : -1
  const categoryTabStop = selectedCategoryIndex >= 0 ? selectedCategoryIndex : 0

  const handleCategoryKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = categoryButtonsRef.current.findIndex((button) => button === document.activeElement)
    if (current < 0) return
    const count = EVENT_DOMAIN_ORDER.length
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      categoryButtonsRef.current[(current + 1) % count]?.focus()
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      categoryButtonsRef.current[(current - 1 + count) % count]?.focus()
    }
  }

  /**
   * 모달 안이면 열리자마자 사건명에 포커스. 폼 본문이 모달의 첫 프레임 포커스 처리보다
   * 늦게 그려져, 모달은 첫 focusable인 닫기(✕)를 잡고 보라 링을 띄우고 있었다.
   * 사용자가 이미 다른 **입력칸**을 잡았으면 빼앗지 않는다(버튼·본문일 때만).
   */
  useEffect(() => {
    const input = titleInputRef.current
    const dialog = input?.closest('[role="dialog"]')
    if (!input || !dialog) return
    const active = document.activeElement
    const idle =
      !active ||
      active === document.body ||
      active === dialog ||
      (dialog.contains(active) && active.tagName === 'BUTTON')
    if (idle) input.focus({ preventScroll: true })
  }, [])
  /** 정밀도 세터가 오면 달력에서 월·일을 비울 수 있다 */
  const allowPartialDate = Boolean(setStartDatePrecision && setEndDatePrecision)
  /** 일까지 알 때만 시각이 의미 있다 — 연도만 아는 사건에 '14:00'은 거짓 정밀도 */
  const showStartTime = startDatePrecision === 'day'
  const showEndTime = endDatePrecision === 'day'
  /** 날짜 칸에 직접 친 값이 날짜가 못 될 때의 문구 — 폼이 저장을 막도록 위로도 알린다 */
  const [startInputError, setStartInputError] = useState<string | null>(null)
  const [endInputError, setEndInputError] = useState<string | null>(null)
  const reportDateInputError = (which: 'start' | 'end', message: string | null) => {
    if (which === 'start') setStartInputError(message)
    else setEndInputError(message)
    onDateInputErrorChange?.(which, message)
  }
  /**
   * 종료가 시작을 따라 채워지는 중인지. 대부분의 사건은 하루·한 해짜리라 종료를 따로 칠 일이 없다 —
   * 비어 있던 시작을 처음 쓸 때 종료도 비었으면 켜지고, 종료 칸을 직접 고치거나 비우면 꺼진다.
   * 처음부터 시작이 있던 경우(편집 중인 진행 중 사건)엔 켜지지 않아 비운 종료가 채워지지 않는다.
   */
  const [endFollowsStart, setEndFollowsStart] = useState(false)
  const startDateAnchorId = useId()
  const endDateAnchorId = useId()
  /**
   * 날짜·시간 칸은 div라 키보드로 닿지 않았다(시작일·시간 칸은 탭 정지점조차 없었고,
   * 종료일은 tabIndex -1로 프로그램 포커스만 받았다) — 키보드만으로는 날짜를 넣을 수 없었다.
   * 버튼 역할·탭 정지점·Enter/Space를 준다. Enter/Space는 클릭과 같은 경로(onClick)를 탄다.
   */
  const keyboardTrigger = {
    role: 'button',
    tabIndex: 0,
    onKeyDown: (keyEvent: React.KeyboardEvent<HTMLDivElement>) => {
      if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
        keyEvent.preventDefault()
        keyEvent.currentTarget.click()
      }
    },
  } as const
  const [keywordInput, setKeywordInput] = useState('')
  const [keywordValidationMsg, setKeywordValidationMsg] = useState('')
  const prevKeywordsLengthRef = useRef(keywords.length)

  const KEYWORD_MAX_LENGTH = 30
  const KEYWORD_MAX_COUNT = 20

  /**
   * 달력으로 시작일을 고른 직후 종료일 칸(연도)으로 포커스를 옮긴다 — 다음 행동을 가리킨다.
   * 피커는 언마운트 커밋에서 "열기 직전 포커스"를 동기 복원하므로 **다음 프레임**에 옮겨야
   * 덮이지 않는다. 직접 입력할 때는 사용자가 Tab으로 넘어간다.
   */
  const focusEndDateField = () => {
    window.requestAnimationFrame(() => {
      document
        .getElementById(endDateAnchorId)
        ?.querySelector<HTMLInputElement>('input')
        ?.focus({ preventScroll: true })
    })
  }

  const [countryQuickQuery, setCountryQuickQuery] = useState('')
  const [countryDeckScope, setCountryDeckScope] = useState<
    'all' | 'modern' | 'historical'
  >('all')
  const [countryRegionFilter, setCountryRegionFilter] = useState<
    'all' | 'east-asia' | 'europe' | 'americas' | 'mena-asia'
  >('all')
  const [activeCountryResultIndex, setActiveCountryResultIndex] = useState(0)
  const [isCountryQuickDismissed, setIsCountryQuickDismissed] = useState(false)
  const [activeParentResultIndex, setActiveParentResultIndex] = useState(0)
  const [isParentQuickDismissed, setIsParentQuickDismissed] = useState(false)
  const [isParentSuggestionsExpanded, setIsParentSuggestionsExpanded] =
    useState(false)
  const [activeRelatedResultIndex, setActiveRelatedResultIndex] = useState(0)
  const [isRelatedQuickDismissed, setIsRelatedQuickDismissed] = useState(false)
  const [isRelatedSuggestionsExpanded, setIsRelatedSuggestionsExpanded] =
    useState(false)
  const [activeLocationResultIndex, setActiveLocationResultIndex] = useState(0)
  const [isLocationQuickDismissed, setIsLocationQuickDismissed] = useState(true)
  const [isClassificationCollapsed, setIsClassificationCollapsed] =
    useState(defaultClassificationCollapsed)
  useEffect(() => {
    if (defaultClassificationCollapsed) {
      setIsClassificationCollapsed(true)
    }
  }, [defaultClassificationCollapsed])
  const [focusedRoleDescKey, setFocusedRoleDescKey] = useState<string | null>(
    null,
  )
  const [editingParticipantPeriod, setEditingParticipantPeriod] = useState<{
    key: string
    joinText: string
    joinReason: string
    withdrawText: string
    withdrawReason: string
  } | null>(null)
  const parsedLocationCoord = useMemo(
    () => parseCoordinateInput(locationSlot?.location ?? ''),
    [locationSlot?.location],
  )
  const locationSplitSuggestion = useMemo(
    () =>
      locationSlot && !locationSlot.locationNote?.trim()
        ? splitLocationLabelAndNote(locationSlot.location)
        : null,
    [locationSlot],
  )
  const [storedRecentParticipants] = useState<RecentParticipantRef[]>(() =>
    readRecentParticipants(),
  )
  const [storedRecentLocations] = useState<RecentLocationEntry[]>(() =>
    readRecentLocations(),
  )
  const recentLocationSuggestions = useMemo(
    () => (locationSlot?.recentLocations ?? storedRecentLocations).slice(0, 3),
    [locationSlot?.recentLocations, storedRecentLocations],
  )
  const titleYearSuggestion = useMemo(
    () => (!startDate ? extractYearSuggestionFromTitle(title) : null),
    [title, startDate],
  )

  const hintYearRange = useMemo(() => {
    const effectiveStart = startDate || titleYearSuggestion?.startIso || ''
    const effectiveEnd =
      endDate || startDate || titleYearSuggestion?.endIso || effectiveStart
    const startYear = signedYearFromIsoLike(effectiveStart)
    const endYear = signedYearFromIsoLike(effectiveEnd)
    return { startYear, endYear }
  }, [startDate, endDate, titleYearSuggestion])

  const addRelatedEventCandidate = (
    candidate: {
      id: string
      title: string
      dateLabel?: string
      startYear?: number | null
    },
    overrideRole?: {
      relationType: EventRelatedDraft['relationType']
      direction: EventRelatedDraft['direction']
    },
  ) => {
    if (!relatedEventsSlot) return
    if (relatedEventsSlot.items.some((item) => item.relatedEventId === candidate.id)) {
      return
    }
    playClickSound()
    const inferred =
      overrideRole ??
      inferDefaultRelationRole(
        candidate.startYear,
        relatedEventsSlot.currentStartYear ?? hintYearRange.startYear,
      )
    relatedEventsSlot.onChange([
      ...relatedEventsSlot.items,
      {
        relatedEventId: candidate.id,
        title: candidate.title,
        dateLabel: candidate.dateLabel,
        startYear: candidate.startYear,
        relationType: inferred.relationType,
        direction: inferred.direction,
        description: '',
      },
    ])
    relatedEventsSlot.quickSearch?.onQueryChange('')
    setActiveRelatedResultIndex(0)
  }

  const applyTitleYearSuggestion = () => {
    if (!titleYearSuggestion) return
    playClickSound()
    const nextPrecision = titleYearSuggestion.precision ?? 'year'
    setStartDate(titleYearSuggestion.startIso)
    setStartDatePrecision?.(nextPrecision)
    setStartTime('')
    if (!endDate) {
      setEndDate(titleYearSuggestion.endIso)
      setEndDatePrecision?.(nextPrecision)
      setEndTime('')
    }
  }

  const existingParticipantKeys = useMemo(
    () => new Set(relatedCountries.map(participantKey)),
    [relatedCountries],
  )

  const recentParticipantSuggestions = useMemo(() => {
    const source = recentParticipants ?? storedRecentParticipants
    return source
      .filter((item) => !existingParticipantKeys.has(participantKey(item)))
      .map((item) => {
        if (item.historicalCountryId) {
          const country = availableHistoricalCountries.find(
            (candidate) => candidate.id === item.historicalCountryId,
          )
          if (!country) return null
          return {
            key: `h:${country.id}`,
            label: country.name,
            historicalCountryId: country.id,
          }
        }
        if (item.countryId) {
          const country = availableCountries.find(
            (candidate) => candidate.id === item.countryId,
          )
          if (!country) return null
          return {
            key: `m:${country.id}`,
            label: country.name,
            countryId: country.id,
          }
        }
        return null
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .slice(0, 3)
  }, [
    recentParticipants,
    storedRecentParticipants,
    existingParticipantKeys,
    availableCountries,
    availableHistoricalCountries,
  ])

  const titleSuggestedCountries = useMemo(
    () =>
      suggestCountriesFromTitle(
        title,
        availableCountries,
        availableHistoricalCountries,
        hintYearRange,
        existingParticipantKeys,
      ),
    [
      title,
      availableCountries,
      availableHistoricalCountries,
      hintYearRange,
      existingParticipantKeys,
    ],
  )

  const titleLocationSuggestion = useMemo(() => {
    if (!locationSlot || locationSlot.location.trim()) return null
    const excludedNames = new Set<string>()
    for (const country of availableCountries) excludedNames.add(country.name)
    for (const country of availableHistoricalCountries) {
      excludedNames.add(country.name)
    }
    for (const candidate of titleSuggestedCountries) {
      excludedNames.add(candidate.label)
    }
    return extractPlaceFromEventTitle(title, excludedNames)
  }, [
    locationSlot,
    title,
    availableCountries,
    availableHistoricalCountries,
    titleSuggestedCountries,
  ])

  const canSortByRolePriority = useMemo(() => {
    if (relatedCountries.length < 2) return false
    const sorted = sortParticipantsByRolePriority(relatedCountries)
    return sorted.some(
      (item, index) =>
        participantKey(item) !== participantKey(relatedCountries[index]),
    )
  }, [relatedCountries])

  const eraParticipantSuggestions = useMemo(() => {
    if (
      titleSuggestedCountries.length > 0 ||
      recentParticipantSuggestions.length > 0
    ) {
      return []
    }
    const startYear = signedYearFromIsoLike(startDate)
    if (startYear == null) return []
    const endYear = signedYearFromIsoLike(endDate || startDate)
    return suggestCountriesForEra(
      availableCountries,
      availableHistoricalCountries,
      { startYear, endYear },
      existingParticipantKeys,
      3,
    )
  }, [
    titleSuggestedCountries.length,
    recentParticipantSuggestions.length,
    startDate,
    endDate,
    availableCountries,
    availableHistoricalCountries,
    existingParticipantKeys,
  ])

  const parentPeriodMismatchWarning = useMemo(() => {
    const parentPeriod = parentEventSlot?.parentPeriod
    const parentTitle = parentEventSlot?.parent?.title
    if (!parentPeriod || !parentTitle || !startDate) return null
    const parentStartYear = signedYearFromIsoLike(parentPeriod.startDate ?? '')
    const parentEndYear = signedYearFromIsoLike(
      parentPeriod.endDate || parentPeriod.startDate || '',
    )
    const childStartYear = signedYearFromIsoLike(startDate)
    const childEndYear = signedYearFromIsoLike(endDate || startDate)
    if (childStartYear == null) return null
    if (parentStartYear != null && childStartYear < parentStartYear) {
      return `상위 사건 ‘${parentTitle}’의 시작 연도(${parentStartYear < 0 ? `BC ${Math.abs(parentStartYear)}` : parentStartYear}년)보다 앞섭니다.`
    }
    if (
      parentEndYear != null &&
      childEndYear != null &&
      childEndYear > parentEndYear
    ) {
      return `상위 사건 ‘${parentTitle}’의 종료 연도(${parentEndYear < 0 ? `BC ${Math.abs(parentEndYear)}` : parentEndYear}년)보다 뒤입니다.`
    }
    return null
  }, [parentEventSlot, startDate, endDate])

  const parentPeriodTimeline = useMemo(() => {
    const parentPeriod = parentEventSlot?.parentPeriod
    const parentTitle = parentEventSlot?.parent?.title
    if (!parentPeriod?.startDate || !parentTitle || !startDate) return null

    const toDecimalDate = (iso: string, isEnd: boolean): number | null => {
      const matched = /^(-?\d{1,6})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(iso.trim())
      if (!matched) return null
      const year = Number(matched[1])
      if (!Number.isFinite(year)) return null
      const month = matched[2] ? Number(matched[2]) : isEnd ? 12 : 1
      const day = matched[3] ? Number(matched[3]) : isEnd ? 28 : 1
      return (
        year +
        (Math.min(12, Math.max(1, month)) - 1) / 12 +
        (Math.min(31, Math.max(1, day)) - 1) / 365
      )
    }

    const parentStartDec = toDecimalDate(parentPeriod.startDate, false)
    const parentEndDec = toDecimalDate(
      parentPeriod.endDate || parentPeriod.startDate,
      true,
    )
    const childStartDec = toDecimalDate(startDate, false)
    const childEndDec = toDecimalDate(endDate || startDate, true)
    if (
      parentStartDec == null ||
      parentEndDec == null ||
      childStartDec == null ||
      childEndDec == null
    ) {
      return null
    }
    const span = Math.max(0.05, parentEndDec - parentStartDec)
    const isOutOfBounds =
      childStartDec < parentStartDec - 0.05 ||
      childEndDec > parentEndDec + 0.05
    const rawLeft = ((childStartDec - parentStartDec) / span) * 100
    const rawRight = ((childEndDec - parentStartDec) / span) * 100
    const leftPct = Math.min(92, Math.max(0, rawLeft))
    const widthPct = Math.min(
      100 - leftPct,
      Math.max(8, rawRight - leftPct),
    )
    const centerPct = leftPct + widthPct / 2
    const positionLabel = isOutOfBounds
      ? '상위 기간 밖'
      : widthPct >= 75
        ? '전 기간'
        : centerPct < 33.4
          ? '초반'
          : centerPct < 66.7
            ? '중반'
            : '후반'
    const startText = parentPeriod.startDate.slice(0, 10)
    const endText = (parentPeriod.endDate || parentPeriod.startDate).slice(0, 10)
    return {
      parentTitle,
      startText,
      endText,
      leftPct,
      widthPct,
      isOutOfBounds,
      positionLabel,
    }
  }, [parentEventSlot, startDate, endDate])

  const [draggingParticipantKey, setDraggingParticipantKey] = useState<
    string | null
  >(null)
  const [dragOverParticipantKey, setDragOverParticipantKey] = useState<
    string | null
  >(null)

  const handleParticipantDrop = (
    dragEvent: React.DragEvent<HTMLDivElement>,
    targetKey: string,
  ) => {
    dragEvent.preventDefault()
    const rawData = dragEvent.dataTransfer?.getData('text/plain') ?? ''
    const sourceKey =
      draggingParticipantKey ||
      (rawData.startsWith('participant-order:')
        ? rawData.slice('participant-order:'.length)
        : '')
    setDraggingParticipantKey(null)
    setDragOverParticipantKey(null)
    if (!sourceKey || sourceKey === targetKey) return
    const fromIdx = relatedCountries.findIndex(
      (item) => participantKey(item) === sourceKey,
    )
    const toIdx = relatedCountries.findIndex(
      (item) => participantKey(item) === targetKey,
    )
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return
    playClickSound()
    const reordered = [...relatedCountries]
    const [moved] = reordered.splice(fromIdx, 1)
    if (!moved) return
    reordered.splice(toIdx, 0, moved)
    setRelatedCountries(reordered)
  }

  type ModalCausalLane = 'cause' | 'effect' | 'concurrent'
  const [draggingRelatedId, setDraggingRelatedId] = useState<string | null>(
    null,
  )
  const [dragOverCausalLane, setDragOverCausalLane] =
    useState<ModalCausalLane | null>(null)

  const getModalCausalLane = (item: EventRelatedDraft): ModalCausalLane => {
    if (item.relationType === 'CONCURRENT' || item.relationType === 'RELATED') {
      return 'concurrent'
    }
    return item.direction === 'incoming' ? 'cause' : 'effect'
  }

  const handleRelatedDropToLane = (
    dragEvent: React.DragEvent<HTMLElement>,
    lane: ModalCausalLane,
  ) => {
    dragEvent.preventDefault()
    if (!relatedEventsSlot) return
    const rawData = dragEvent.dataTransfer?.getData('text/plain') ?? ''
    const sourceId =
      draggingRelatedId ||
      (rawData.startsWith('related-event:')
        ? rawData.slice('related-event:'.length)
        : '')
    setDraggingRelatedId(null)
    setDragOverCausalLane(null)
    if (!sourceId) return
    playClickSound()
    relatedEventsSlot.onChange(
      relatedEventsSlot.items.map((item) => {
        if (item.relatedEventId !== sourceId) return item
        if (lane === 'concurrent') {
          return {
            ...item,
            relationType: 'CONCURRENT',
            direction: 'outgoing',
          }
        }
        const nextDirection = lane === 'cause' ? 'incoming' : 'outgoing'
        const nextType =
          item.relationType === 'CONCURRENT' || item.relationType === 'RELATED'
            ? 'LED_TO'
            : item.relationType
        return {
          ...item,
          relationType: nextType,
          direction: nextDirection,
        }
      }),
    )
  }

  const suggestedKeywords = useMemo(() => {
    const existingSet = new Set(keywords.map((item) => item.trim().toLowerCase()))
    const candidates: string[] = []
    const pushCandidate = (raw: string | null | undefined) => {
      const cleaned = raw?.trim()
      if (
        !cleaned ||
        cleaned.length < 2 ||
        cleaned.length > KEYWORD_MAX_LENGTH
      ) {
        return
      }
      const lower = cleaned.toLowerCase()
      if (existingSet.has(lower)) return
      if (candidates.some((item) => item.toLowerCase() === lower)) return
      candidates.push(cleaned)
    }

    const strippedTitle = title
      .replace(
        /^\s*(?:기원전|BC|B\.C\.)?\s*\d{1,4}\s*년(?:\s*\d{1,2}\s*월)?(?:\s*\d{1,2}\s*일)?\s*/i,
        '',
      )
      .replace(
        /^\s*\d{3,4}\s*[./-]\s*\d{1,2}(?:\s*[./-]\s*\d{1,2}\.?)?\s*/,
        '',
      )
      .replace(/\s*\(\s*(?:기원전|BC|B\.C\.)?\s*\d{1,4}[^)]*\)\s*$/i, '')
      .trim()
    if (strippedTitle.length >= 2) {
      pushCandidate(strippedTitle)
    }
    if (titleLocationSuggestion) {
      pushCandidate(titleLocationSuggestion)
    }
    if (locationSlot?.location.trim()) {
      pushCandidate(locationSlot.location.trim())
    }
    for (const participant of relatedCountries) {
      const country = participant.historicalCountryId
        ? availableHistoricalCountries.find(
            (candidate) => candidate.id === participant.historicalCountryId,
          )
        : availableCountries.find(
            (candidate) => candidate.id === participant.countryId,
          )
      if (country) pushCandidate(country.name)
    }
    if (parentEventSlot?.parent?.title) {
      pushCandidate(parentEventSlot.parent.title)
    }
    return candidates.slice(0, 4)
  }, [
    keywords,
    KEYWORD_MAX_LENGTH,
    title,
    titleLocationSuggestion,
    locationSlot?.location,
    relatedCountries,
    availableHistoricalCountries,
    availableCountries,
    parentEventSlot?.parent?.title,
  ])

  const batchCountryMatches = useMemo(
    () =>
      resolveBatchCountryQuery(
        countryQuickQuery,
        availableCountries,
        availableHistoricalCountries,
        hintYearRange,
        existingParticipantKeys,
      ),
    [
      countryQuickQuery,
      availableCountries,
      availableHistoricalCountries,
      hintYearRange,
      existingParticipantKeys,
    ],
  )

  const quickCountryMatches = useMemo(() => {
    const query = countryQuickQuery.trim()
    if (!query) return []
    const lower = query.toLowerCase()
    const matchedModern = filterCountriesByQuery(availableCountries, query)
      .filter((country) => !existingParticipantKeys.has(`m:${country.id}`))
      .map((country) => ({
        key: `m:${country.id}`,
        countryId: country.id,
        historicalCountryId: undefined as string | undefined,
        rawName: country.name,
        label: country.name,
        flagEmoji: country.flagEmoji ?? null,
        historical: false,
        meta: country.isoCode ?? '',
        eraMatched: false,
        exact: country.name.toLowerCase() === lower,
        prefix: country.name.toLowerCase().startsWith(lower),
      }))
    const matchedHistorical = filterCountriesByQuery(
      availableHistoricalCountries,
      query,
    )
      .filter((country) => !existingParticipantKeys.has(`h:${country.id}`))
      .map((country) => {
        const eraMatched = matchesHintYearRange(country, hintYearRange)
        return {
          key: `h:${country.id}`,
          countryId: undefined as string | undefined,
          historicalCountryId: country.id,
          rawName: country.name,
          label: country.name,
          flagEmoji: null as string | null,
          historical: true,
          meta: formatCountryPeriod(country) ?? '',
          eraMatched,
          exact: country.name.toLowerCase() === lower,
          prefix: country.name.toLowerCase().startsWith(lower),
        }
      })
    const combined = [...matchedModern, ...matchedHistorical]
    combined.sort((left, right) => {
      if (left.exact !== right.exact) return left.exact ? -1 : 1
      if (left.eraMatched !== right.eraMatched) return left.eraMatched ? -1 : 1
      if (left.prefix !== right.prefix) return left.prefix ? -1 : 1
      return left.label.localeCompare(right.label, 'ko')
    })
    return combined.slice(0, 6)
  }, [
    countryQuickQuery,
    availableCountries,
    availableHistoricalCountries,
    existingParticipantKeys,
    hintYearRange,
  ])

  /** 비주얼 국가 선택 디렉토리 후보 — 주요국·시대 일치 국가를 상단에 배치하고 클릭 시 순서 흔들림 없이 체크(✓) 토글한다 */
  const countryDeckCandidates = useMemo(() => {
    const MAJOR_COUNTRY_NAMES = [
      '대한민국',
      '한국',
      '미국',
      '영국',
      '프랑스',
      '독일',
      '러시아',
      '중국',
      '중화인민공화국',
      '일본',
      '이탈리아',
      '스페인',
      '오스트리아',
      '튀르키예',
      '터키',
      '폴란드',
      '네덜란드',
      '벨기에',
      '포르투갈',
      '그리스',
      '인도',
      '베트남',
      '이집트',
      '이란',
      '이스라엘',
      '우크라이나',
      '캐나다',
      '호주',
      '오스트레일리아',
      '북한',
      '대만',
      '중화민국',
      '조선',
      '대한제국',
      '고려',
      '고구려',
      '백제',
      '신라',
      '발해',
      '청나라',
      '청',
      '명나라',
      '명',
      '원나라',
      '당나라',
      '송나라',
      '한나라',
      '일본 제국',
      '에도 막부',
      '소련',
      '소비에트 연방',
      '러시아 제국',
      '프로이센',
      '프로이센 왕국',
      '독일 제국',
      '나치 독일',
      '오스트리아-헝가리 제국',
      '오스트리아 제국',
      '신성 로마 제국',
      '프랑스 왕국',
      '프랑스 제1제국',
      '대영 제국',
      '오스만 제국',
      '로마 제국',
      '동로마 제국',
      '비잔티움 제국',
    ]
    const priorityRank = new Map<string, number>()
    MAJOR_COUNTRY_NAMES.forEach((name, idx) => {
      priorityRank.set(name, idx)
    })
    const getRank = (name: string) => priorityRank.get(name.trim()) ?? 9999

    const EAST_ASIA_RE =
      /^(대한민국|한국|북한|조선|대한제국|고려|고구려|백제|신라|발해|가야|탐라|일본|일본 제국|에도 막부|왜|중국|중화인민공화국|중화민국|대만|청|청나라|명|명나라|원|원나라|송|송나라|당|당나라|수나라|한나라|진나라|몽골|베트남|류큐)/
    const EUROPE_RE =
      /^(영국|대영 제국|잉글랜드|스코틀랜드|프랑스|프랑스 왕국|프랑스 제|독일|독일 제국|나치 독일|바이마르|프로이센|러시아|러시아 제국|소련|소비에트|이탈리아|사르데냐|베네치아|교황령|스페인|에스파냐|카스티야|아라곤|포르투갈|오스트리아|오스트리아-헝가리|합스부르크|신성 로마|로마 제국|로마 공화정|동로마|비잔티움|폴란드|네덜란드|벨기에|스위스|스웨덴|노르웨이|덴마크|핀란드|그리스|아테네|스파르타|우크라이나|체코|헝가리|루마니아|세르비아|불가리아|유고슬라비아|아일랜드)/
    const AMERICAS_RE =
      /^(미국|미합중국|아메리카 연합국|캐나다|멕시코|브라질|아르헨티나|칠레|페루|콜롬비아|쿠바|베네수엘라|아즈텍|잉카)/
    const MENA_ASIA_RE =
      /^(튀르키예|터키|오스만|이집트|이란|페르시아|이스라엘|이라크|시리아|사우디|인도|무굴|파키스탄|아프가니스탄|태국|시암|인도네시아|필리핀|미얀마|캄보디아|티베트|바빌로니아|아시리아|마케도니아|카르타고|남아프리카|에티오피아|호주|오스트레일리아|뉴질랜드)/

    const detectRegion = (
      name: string,
      iso?: string | null,
    ): 'east-asia' | 'europe' | 'americas' | 'mena-asia' | 'other' => {
      const n = name.trim()
      const code = (iso ?? '').toUpperCase()
      if (
        EAST_ASIA_RE.test(n) ||
        ['KOR', 'PRK', 'JPN', 'CHN', 'TWN', 'MNG', 'VNM'].includes(code)
      ) {
        return 'east-asia'
      }
      if (
        EUROPE_RE.test(n) ||
        [
          'GBR',
          'FRA',
          'DEU',
          'RUS',
          'ITA',
          'ESP',
          'PRT',
          'AUT',
          'POL',
          'NLD',
          'BEL',
          'CHE',
          'SWE',
          'NOR',
          'DNK',
          'FIN',
          'GRC',
          'UKR',
          'CZE',
          'HUN',
          'ROU',
          'SRB',
          'IRL',
        ].includes(code)
      ) {
        return 'europe'
      }
      if (
        AMERICAS_RE.test(n) ||
        ['USA', 'CAN', 'MEX', 'BRA', 'ARG', 'CHL', 'PER', 'COL', 'CUB'].includes(
          code,
        )
      ) {
        return 'americas'
      }
      if (
        MENA_ASIA_RE.test(n) ||
        [
          'TUR',
          'EGY',
          'IRN',
          'ISR',
          'SAU',
          'IND',
          'PAK',
          'THA',
          'IDN',
          'PHL',
          'AUS',
          'NZL',
          'ZAF',
        ].includes(code)
      ) {
        return 'mena-asia'
      }
      return 'other'
    }

    const query = countryQuickQuery.trim()
    const refYear = hintYearRange?.endYear ?? hintYearRange?.startYear ?? null
    const preferHistorical = refYear != null && refYear < 1945

    const modernPool =
      countryDeckScope === 'historical'
        ? []
        : (query
            ? filterCountriesByQuery(availableCountries, query)
            : availableCountries
          )
            .map((country) => ({
              key: `m:${country.id}`,
              countryId: country.id,
              historicalCountryId: undefined as string | undefined,
              label: country.name,
              flagEmoji: country.flagEmoji ?? null,
              historical: false,
              meta:
                [country.isoCode, country.capital].filter(Boolean).join(' · ') ||
                '',
              eraMatched: false,
              selected: existingParticipantKeys.has(`m:${country.id}`),
              rank: getRank(country.name),
              region: detectRegion(country.name, country.isoCode),
            }))
            .sort((a, b) =>
              query
                ? 0
                : a.rank !== b.rank
                  ? a.rank - b.rank
                  : a.label.localeCompare(b.label, 'ko'),
            )

    const historicalPool =
      countryDeckScope === 'modern'
        ? []
        : (query
            ? filterCountriesByQuery(availableHistoricalCountries, query)
            : availableHistoricalCountries
          )
            .map((country) => {
              const eraMatched = matchesHintYearRange(country, hintYearRange)
              return {
                key: `h:${country.id}`,
                countryId: undefined as string | undefined,
                historicalCountryId: country.id,
                label: country.name,
                flagEmoji: null as string | null,
                historical: true,
                meta: formatCountryPeriod(country) ?? '역사 국가',
                eraMatched,
                selected: existingParticipantKeys.has(`h:${country.id}`),
                rank: getRank(country.name),
                region: detectRegion(country.name),
              }
            })
            .sort((a, b) => {
              if (a.eraMatched !== b.eraMatched) return a.eraMatched ? -1 : 1
              if (!query && a.rank !== b.rank) return a.rank - b.rank
              return a.label.localeCompare(b.label, 'ko')
            })

    const combinedBase =
      countryDeckScope === 'modern'
        ? modernPool
        : countryDeckScope === 'historical'
          ? historicalPool
          : preferHistorical
            ? [
                ...historicalPool.filter((c) => c.eraMatched),
                ...modernPool.filter((c) => c.rank < 9999),
                ...historicalPool.filter((c) => !c.eraMatched && c.rank < 9999),
                ...modernPool.filter((c) => c.rank >= 9999),
                ...historicalPool.filter((c) => !c.eraMatched && c.rank >= 9999),
              ]
            : [
                ...historicalPool.filter((c) => c.eraMatched),
                ...modernPool.filter((c) => c.rank < 9999),
                ...historicalPool.filter((c) => !c.eraMatched && c.rank < 9999),
                ...modernPool.filter((c) => c.rank >= 9999),
                ...historicalPool.filter((c) => !c.eraMatched && c.rank >= 9999),
              ]

    const regionPresence = new Set(combinedBase.map((c) => c.region))
    const availableRegions = (
      [
        { key: 'east-asia' as const, label: '동아시아' },
        { key: 'europe' as const, label: '유럽' },
        { key: 'americas' as const, label: '미주' },
        { key: 'mena-asia' as const, label: '중동·기타' },
      ]
    ).filter((r) => regionPresence.has(r.key))

    const effectiveRegion =
      countryRegionFilter !== 'all' && regionPresence.has(countryRegionFilter)
        ? countryRegionFilter
        : 'all'

    const combined =
      effectiveRegion === 'all' || Boolean(query)
        ? combinedBase
        : combinedBase.filter((c) => c.region === effectiveRegion)

    /*
     * 빠른 선택은 말 그대로 '빠른' 몇 줄 — 120칸(3열 40줄)이 오른쪽 칸을 끝없는 국가 목록으로 만들었다.
     * 24칸(8줄)만 두고 나머지는 '전체 목록'으로. 고른 나라는 순번 밖이어도 늘 보인다(해제할 수 있게).
     */
    const limit = query ? combined.length : 24
    const head = combined.slice(0, limit)
    const pickedBeyond = combined.slice(limit).filter((candidate) => candidate.selected)

    return {
      items: [...head, ...pickedBeyond],
      totalCount: combined.length,
      availableRegions,
      effectiveRegion,
    }
  }, [
    countryDeckScope,
    countryRegionFilter,
    countryQuickQuery,
    hintYearRange,
    availableCountries,
    availableHistoricalCountries,
    existingParticipantKeys,
  ])
  /* ─── 참여 국가 지도(등록 페이지) — 그해의 나라를 지도에서 짚는다 ─── */
  const isCountryMapStep = wizardViewMode === 'studio-step3-countries'
  const lands = useLands(isCountryMapStep)
  /*
   * 나라 줄의 순서에 쓰는 단서 — 이미 고른 나라도 빼지 않고 센다.
   * (고를 때마다 단서에서 빠지면 단추가 뒤로 밀려나 다음 나라를 잘못 누른다)
   */
  const nationSignals = useMemo(() => {
    if (!isCountryMapStep) return undefined
    return {
      titleKeys: new Set(
        suggestCountriesFromTitle(
          title,
          availableCountries,
          availableHistoricalCountries,
          hintYearRange,
          new Set<string>(),
        ).map((candidate) => candidate.key),
      ),
      parentKeys: parentNationKeys,
      recentKeys: new Set((recentParticipants ?? storedRecentParticipants).map(participantKey)),
    }
  }, [
    isCountryMapStep,
    title,
    availableCountries,
    availableHistoricalCountries,
    hintYearRange,
    parentNationKeys,
    recentParticipants,
    storedRecentParticipants,
  ])
  const pickableNations = useMemo(
    () =>
      isCountryMapStep
        ? buildCountryPins({
            modern: availableCountries,
            historical: availableHistoricalCountries as unknown as HistoricalPickSource[],
            scope: countryDeckScope,
            yearRange: hintYearRange,
            selectedKeys: existingParticipantKeys,
            lands,
            signals: nationSignals,
            periodOf: (country) =>
              formatCountryPeriod(country as Parameters<typeof formatCountryPeriod>[0]) ?? null,
          })
        : [],
    [
      isCountryMapStep,
      availableCountries,
      availableHistoricalCountries,
      countryDeckScope,
      hintYearRange,
      existingParticipantKeys,
      lands,
      nationSignals,
    ],
  )
  const nationColorOf = (key: string) => {
    const slot = participantSidesSlot?.assignment[key]
    return slot ? SIDE_SLOT_DOT[slot] : null
  }
  const mapYearLabel =
    hintYearRange.startYear == null
      ? null
      : hintYearRange.endYear != null && hintYearRange.endYear !== hintYearRange.startYear
        ? `${formatSignedYear(hintYearRange.startYear)}–${formatSignedYear(hintYearRange.endYear)}`
        : formatSignedYear(hintYearRange.startYear)

  /* 시대 일치 칸마다 점을 찍으면 거의 모든 칸에 점이 생겼다 — 일치가 하나라도 있으면 어긋난 칸만 흐리게 */
  const someDeckCandidatesEraMatched = countryDeckCandidates.items.some(
    (candidate) => candidate.eraMatched,
  )

  const addQuickParticipant = (
    target: {
      countryId?: string
      historicalCountryId?: string
    },
    role: EventCountryParticipant['role'] = 'PARTICIPANT',
  ) => {
    const key = participantKey(target)
    if (existingParticipantKeys.has(key)) return
    playClickSound()
    setRelatedCountries([
      ...relatedCountries,
      target.historicalCountryId
        ? { historicalCountryId: target.historicalCountryId, role }
        : { countryId: target.countryId, role },
    ])
    setCountryQuickQuery('')
    setActiveCountryResultIndex(0)
  }

  const removeParticipant = (key: string) => {
    playClickSound()
    setRelatedCountries(relatedCountries.filter((row) => participantKey(row) !== key))
    participantSidesSlot?.onAssign(key, null)
  }

  const addBatchParticipants = (
    candidates: ReadonlyArray<SuggestedCountryCandidate>,
  ) => {
    const fresh = candidates.filter(
      (candidate) => !existingParticipantKeys.has(candidate.key),
    )
    if (fresh.length === 0) return
    playClickSound()
    setRelatedCountries([
      ...relatedCountries,
      ...fresh.map((candidate) =>
        candidate.historicalCountryId
          ? {
              historicalCountryId: candidate.historicalCountryId,
              role: 'PARTICIPANT' as const,
            }
          : {
              countryId: candidate.countryId,
              role: 'PARTICIPANT' as const,
            },
      ),
    ])
    setCountryQuickQuery('')
    setActiveCountryResultIndex(0)
  }

  const handleSwapTwoParticipants = () => {
    if (relatedCountries.length !== 2) return
    playClickSound()
    const [first, second] = relatedCountries
    const keyA = participantKey(first)
    const keyB = participantKey(second)
    setRelatedCountries(swapTwoParticipants(relatedCountries))
    if (participantSidesSlot) {
      const slotA = participantSidesSlot.assignment[keyA] ?? null
      const slotB = participantSidesSlot.assignment[keyB] ?? null
      if (slotA !== slotB) {
        participantSidesSlot.onAssign(keyA, slotB)
        participantSidesSlot.onAssign(keyB, slotA)
      }
    }
  }

  const replaceParticipantAt = (
    rowIndex: number,
    oldKey: string,
    replacement: SuggestedCountryCandidate,
  ) => {
    playClickSound()
    setRelatedCountries(
      relatedCountries.map((row, index) => {
        if (index !== rowIndex) return row
        const nextRow: EventCountryParticipant = {
          ...row,
          countryId: replacement.countryId,
          historicalCountryId: replacement.historicalCountryId,
        }
        if (!replacement.countryId) delete nextRow.countryId
        if (!replacement.historicalCountryId) delete nextRow.historicalCountryId
        return nextRow
      }),
    )
    participantSidesSlot?.onReplaceKey?.(oldKey, replacement.key)
  }

  // F33 소프트 경고 — 사건 시점이 선택한 역사국가 존속기간 밖이면 인라인 경고(저장은 허용).
  // 사건 startDate는 '-YYYY'로 BC도 담을 수 있어 recordSupportsBc=true(부호 전 구간 비교).
  // availableHistoricalCountries가 구조화 존속기간(startEra/Year)을 담은 DTO라 그대로 대조.
  const historicalLifespanWarnings = useMemo(() => {
    const eventSignedYear = signedYearFromIsoLike(startDate)
    if (eventSignedYear == null) return []
    return relatedCountries
      .map((participant, index) => {
        if (!participant.historicalCountryId) return null
        const historicalId = participant.historicalCountryId
        const country = availableHistoricalCountries.find(
          (candidate) => candidate.id === historicalId,
        )
        if (!country) return null
        const mismatch = describeLifespanMismatch(country, eventSignedYear, {
          recordSupportsBc: true,
        })
        if (!mismatch) return null
        const replacement = findReplacementForMismatchedCountry(
          country,
          eventSignedYear,
          availableCountries,
          availableHistoricalCountries,
          existingParticipantKeys,
        )
        return {
          id: historicalId,
          index,
          key: participantKey(participant),
          name: country.name,
          mismatch,
          replacement,
        }
      })
      .filter(
        (
          item,
        ): item is {
          id: string
          index: number
          key: string
          name: string
          mismatch: string
          replacement: SuggestedCountryCandidate | null
        } => item != null,
      )
  }, [
    startDate,
    relatedCountries,
    availableCountries,
    availableHistoricalCountries,
    existingParticipantKeys,
  ])

  const addKeywordsFromInput = (rawOverride?: string) => {
    const raw = (rawOverride ?? keywordInput).trim()
    if (!raw) return
    const parts = raw
      .split(/[,，]/)
      .map((part) => part.trim())
      .filter(Boolean)
    if (parts.length === 0) {
      setKeywordInput('')
      return
    }
    const tooLong = parts.filter((part) => part.length > KEYWORD_MAX_LENGTH)
    const valid = parts
      .filter((part) => part.length <= KEYWORD_MAX_LENGTH)
      .slice(0, Math.max(0, KEYWORD_MAX_COUNT - keywords.length))
    if (tooLong.length > 0) {
      setKeywordValidationMsg(
        `키워드는 ${KEYWORD_MAX_LENGTH}자 이내로 입력해 주세요. (${tooLong.length}개 생략됨)`,
      )
      setTimeout(() => setKeywordValidationMsg(''), 4000)
    }
    if (valid.length === 0) return
    const next = [...keywords, ...valid]
      .filter((item, index, arr) => arr.indexOf(item) === index)
      .slice(0, KEYWORD_MAX_COUNT)
    if (next.length >= KEYWORD_MAX_COUNT && parts.length > valid.length) {
      setKeywordValidationMsg(
        `키워드는 최대 ${KEYWORD_MAX_COUNT}개까지 등록할 수 있습니다.`,
      )
      setTimeout(() => setKeywordValidationMsg(''), 4000)
    }
    setKeywords(next)
    setKeywordInput('')
  }

  useEffect(() => {
    if (prevKeywordsLengthRef.current > 0 && keywords.length === 0) {
      setKeywordInput('')
    }
    prevKeywordsLengthRef.current = keywords.length
  }, [keywords.length])

  const activeDomainTone = category ? EVENT_DOMAINS[category] : null

  const handleThumbnailUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      notify.error('이미지 파일만 업로드할 수 있습니다.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      notify.error('파일 크기는 10MB를 초과할 수 없습니다.')
      return
    }

    if (thumbnail && thumbnail.startsWith('blob:')) {
      URL.revokeObjectURL(thumbnail)
    }

    const previewUrl = URL.createObjectURL(file)
    setThumbnail(previewUrl)
    setThumbnailFile(file)

    try {
      const result = await uploadImage(file, 'events')
      URL.revokeObjectURL(previewUrl)
      setThumbnail(result.url)
    } catch {
      notify.error('썸네일 업로드에 실패했습니다.')
      URL.revokeObjectURL(previewUrl)
      setThumbnail('')
      setThumbnailFile(null)
    }
  }
  const handleThumbnailUploadRef = useRef(handleThumbnailUpload)
  handleThumbnailUploadRef.current = handleThumbnailUpload

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items
      if (!items) return
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]
        if (item && item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            event.preventDefault()
            playClickSound()
            void handleThumbnailUploadRef.current(file)
            return
          }
        }
      }
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [playClickSound])

  /* ─── 머리 포스터의 실시간 알약 — 칸을 채울 때마다 하나씩 ─── */
  const requiredDoneCount = [title.trim(), startDate, category].filter(Boolean).length
  const heroStartYear = startDate ? signedYearFromIsoLike(startDate) : null
  const heroEndYear = endDate ? signedYearFromIsoLike(endDate) : null
  const heroPeriodLabel =
    heroStartYear == null
      ? null
      : heroEndYear != null && heroEndYear !== heroStartYear
        ? `${formatSignedYear(heroStartYear)} – ${formatSignedYear(heroEndYear)}`
        : formatSignedYear(heroStartYear)
  const heroSpanYears =
    heroStartYear != null && heroEndYear != null && heroEndYear > heroStartYear
      ? heroEndYear - heroStartYear
      : null
  const periodLineText =
    startDate && endDate && !getDateError()
      ? periodSpanText({
          dayDiff: calculateDaysDifference(),
          yearDiff:
            heroStartYear != null && heroEndYear != null ? heroEndYear - heroStartYear : null,
          startPrecision: startDatePrecision,
          endPrecision: endDatePrecision,
        })
      : ''
  const heroCountryFlags = relatedCountries
    .map((participant) =>
      participant.countryId
        ? availableCountries.find(
            (candidate) => candidate.id === participant.countryId,
          )?.flagEmoji
        : null,
    )
    .filter((flag): flag is string => Boolean(flag))
    .slice(0, 4)
  const participantPoints = relatedCountries
    .map((participant): MapPoint | null => {
      const country = participant.historicalCountryId
        ? availableHistoricalCountries.find((item) => item.id === participant.historicalCountryId)
        : availableCountries.find((item) => item.id === participant.countryId)
      // 좌표는 경량 목록 응답에만 실려 와 공용 타입에 없을 수 있다(Decimal은 문자열)
      const { latitude, longitude } = (country ?? {}) as {
        latitude?: number | string | null
        longitude?: number | string | null
      }
      if (latitude == null || longitude == null) return null
      return { lat: Number(latitude), lng: Number(longitude) }
    })
    .filter((point): point is MapPoint => point !== null)
  const emptyMapView = countryMapView(participantPoints)
  const heroLocation = locationSlot?.location.trim() ?? ''
  const heroParentTitle = parentEventSlot?.parent?.title ?? ''
  const HeroDomainIcon = activeDomainTone?.Icon ?? null
  const activePlaybook =
    category && category in DOMAIN_PLAYBOOK
      ? DOMAIN_PLAYBOOK[category as EventDomainKey]
      : DEFAULT_PLAY_SPEC
  const overviewTextareaRef = useRef<HTMLTextAreaElement>(null)

  const domainKeywordCandidates = useMemo(() => {
    if (!activePlaybook.keywordSparks.length) return []
    const existingLower = new Set(keywords.map((k) => k.trim().toLowerCase()))
    const suggestedLower = new Set(
      suggestedKeywords.map((k) => k.trim().toLowerCase()),
    )
    return activePlaybook.keywordSparks.filter(
      (kw) =>
        !existingLower.has(kw.toLowerCase()) &&
        !suggestedLower.has(kw.toLowerCase()),
    )
  }, [activePlaybook.keywordSparks, keywords, suggestedKeywords])
  const effectiveSubtypeLabel = selectedTypeLabel || participantsCoreOf
  const heroTopLeft =
    wizardViewMode === 'step3-core' || wizardViewMode === 'studio-step2-basic'
      ? null
      : (
      <>
        {onOpenDomainIntro ? (
          <HeroPill
            as="button"
            type="button"
            $clickable
            key={`${category || 'none'}-${effectiveSubtypeLabel || ''}`}
            aria-label={
              activeDomainTone
                ? `현재 분야: ${activeDomainTone.label}${effectiveSubtypeLabel ? ` › ${effectiveSubtypeLabel}` : ''} (클릭하여 분야 카드 다시 선택)`
                : '분야 카드로 선택하기'
            }
            title="작성 중인 내용은 그대로 두고 1·2차 분야 카드 선택 화면을 다시 엽니다"
            onClick={() => {
              playClickSound()
              onOpenDomainIntro()
            }}
          >
            {HeroDomainIcon ? (
              <HeroDomainIcon size={12} aria-hidden />
            ) : (
              <span aria-hidden>✦</span>
            )}
            {activeDomainTone
              ? `${activeDomainTone.label}${effectiveSubtypeLabel ? ` › ${effectiveSubtypeLabel}` : ''} · 변경`
              : '분야 카드 선택'}
          </HeroPill>
        ) : (
          <HeroPill key={category || 'none'}>
            {HeroDomainIcon ? (
              <HeroDomainIcon size={12} aria-hidden />
            ) : (
              <span aria-hidden>✦</span>
            )}
            {activeDomainTone ? activeDomainTone.label : '새 사건'}
          </HeroPill>
        )}
        <HeroProgress
          $done={requiredDoneCount === 3}
          role="status"
          aria-label={`필수 항목 ${requiredDoneCount}/3`}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
            <circle cx="10" cy="10" r="8" className="track" />
            <circle
              cx="10"
              cy="10"
              r="8"
              className="bar"
              strokeDasharray={`${(requiredDoneCount / 3) * 50.27} 50.27`}
            />
          </svg>
          {requiredDoneCount === 3 ? '등록 준비 완료' : `필수 ${requiredDoneCount}/3`}
        </HeroProgress>
      </>
    )
  const heroPills = (
    <>
      {heroPeriodLabel && (
        <HeroPill key={`p-${heroPeriodLabel}`}>
          <FiClock size={12} aria-hidden />
          {heroPeriodLabel}
          {heroSpanYears ? ` · ${heroSpanYears}년` : ''}
        </HeroPill>
      )}
      {heroLocation && (
        <HeroPill key={`l-${heroLocation}`}>
          <FiMapPin size={12} aria-hidden />
          {heroLocation}
        </HeroPill>
      )}
      {relatedCountries.length > 0 && (
        <HeroPill key={`c-${relatedCountries.length}`}>
          {heroCountryFlags.length > 0 ? (
            <span aria-hidden>{heroCountryFlags.join('')}</span>
          ) : (
            <FiFlag size={12} aria-hidden />
          )}
          {relatedCountries.length}개국
        </HeroPill>
      )}
      {heroParentTitle && (
        <HeroPill key={`h-${heroParentTitle}`}>
          <FiLayers size={12} aria-hidden />
          {heroParentTitle}의 하위
        </HeroPill>
      )}
    </>
  )

  const isStudioFineStep = wizardViewMode.startsWith('studio-')

  const coverStageNode = (
    <EventCoverStage
      data-testid="event-cover-field"
      $hasImage={Boolean(thumbnail)}
      $dragOver={isCoverDragOver}
      onClick={(clickEvent) => {
        if (thumbnail) return
        if ((clickEvent.target as HTMLElement).closest('button')) return
        playClickSound()
        thumbnailInputRef.current?.click()
      }}
      onDragOver={(dragEvent) => {
        if (
          !Array.from(dragEvent.dataTransfer?.types ?? []).includes('Files')
        ) {
          return
        }
        dragEvent.preventDefault()
        if (!isCoverDragOver) setIsCoverDragOver(true)
      }}
      onDragLeave={(dragEvent) => {
        if (
          !dragEvent.currentTarget.contains(
            dragEvent.relatedTarget as Node | null,
          )
        ) {
          setIsCoverDragOver(false)
        }
      }}
      onDrop={(dropEvent) => {
        const file = dropEvent.dataTransfer.files?.[0]
        if (!file) return
        dropEvent.preventDefault()
        setIsCoverDragOver(false)
        playClickSound()
        void handleThumbnailUpload(file)
      }}
    >
      {thumbnail ? (
        <EventCoverFilledFrame>
          <img
            key={thumbnail}
            src={getImageUrl(thumbnail)}
            alt="사건 대표 이미지 미리보기"
            onError={() => {
              if (thumbnail.startsWith('blob:')) {
                URL.revokeObjectURL(thumbnail)
              }
            }}
          />
          <EventCoverScrim aria-hidden="true" />
          <EventCoverOverlayBar>
            <EventCoverBadge id="event-cover-hint">
              <FiImage size={12} aria-hidden="true" />
              <span>
                {thumbnail.startsWith('blob:')
                  ? '대표 이미지 업로드 중…'
                  : '사건 대표 이미지 · 목록 및 상세 상단 배너'}
              </span>
            </EventCoverBadge>
            <EventCoverOverlayActions>
              <EventCoverOverlayBtn
                type="button"
                aria-label="대표 이미지 바꾸기"
                aria-describedby="event-cover-hint"
                onClick={() => {
                  playClickSound()
                  thumbnailInputRef.current?.click()
                }}
              >
                <FiCamera size={13} aria-hidden="true" />
                사진 변경
              </EventCoverOverlayBtn>
              <EventCoverOverlayBtn
                type="button"
                $danger
                aria-label="썸네일 제거"
                onClick={() => {
                  playClickSound()
                  if (thumbnail.startsWith('blob:')) {
                    URL.revokeObjectURL(thumbnail)
                  }
                  setThumbnail('')
                  setThumbnailFile(null)
                  if (thumbnailInputRef.current) {
                    thumbnailInputRef.current.value = ''
                  }
                }}
              >
                <FiTrash2 size={13} aria-hidden="true" />
                삭제
              </EventCoverOverlayBtn>
            </EventCoverOverlayActions>
          </EventCoverOverlayBar>
        </EventCoverFilledFrame>
      ) : (
        <EventCoverEmptyFrame $poster={isStudioFineStep}>
          <EventCoverEmptyLeft>
            <EventCoverIconFrame aria-hidden="true">
              <FiImage size={15} />
            </EventCoverIconFrame>
            <EventCoverCopyCol>
              {/* 등록 페이지 5단계는 바로 위에 '대표 이미지 (선택)' 라벨이 있다 */}
              {isStudioFineStep ? (
                <strong>이 사건의 표지 사진을 걸어 주세요</strong>
              ) : (
                <>
                  <strong>대표 이미지</strong>
                  <EventCoverEyebrow>선택</EventCoverEyebrow>
                </>
              )}
              <span id="event-cover-hint">
                끌어 놓기 · ⌘V 붙여넣기 · 10MB 이하
              </span>
            </EventCoverCopyCol>
          </EventCoverEmptyLeft>
          <CoverMediaBtn
            type="button"
            aria-label="대표 이미지 올리기"
            aria-describedby="event-cover-hint"
            onClick={() => {
              playClickSound()
              thumbnailInputRef.current?.click()
            }}
          >
            <FiCamera size={13} aria-hidden="true" />
            사진 선택
          </CoverMediaBtn>
          {/* 사건 상세 머리에 걸릴 모습 그대로 — 사진 자리 왼쪽 아래에 이름과 시기 */}
          {isStudioFineStep && title.trim() && (
            <CoverCaption aria-hidden="true">
              <strong>{title.trim()}</strong>
              {heroPeriodLabel && <span>{heroPeriodLabel}</span>}
            </CoverCaption>
          )}
        </EventCoverEmptyFrame>
      )}
    </EventCoverStage>
  )

  const coverFileInputNode = (
    <input
      ref={thumbnailInputRef}
      type="file"
      accept="image/*"
      aria-label="대표 이미지 파일"
      style={{ display: 'none' }}
      onChange={(changeEvent) => {
        const file = changeEvent.target.files?.[0]
        if (!file) return
        void handleThumbnailUpload(file)
      }}
    />
  )

  const basicGroup = (
      <FormGroup
        id="event-form-group-basic"
        aria-labelledby="event-form-group-basic-title"
        $done={requiredDoneCount === 3}
      >
        <FormGroupTitle
          id="event-form-group-basic-title"
          $step={groupStepNumber(1)}
          $done={requiredDoneCount === 3}
        >
          {groupStepNumber(1) == null && (
            <FormGroupIcon $tone="#6366f1" aria-hidden="true">
              <FiFileText size={16} />
            </FormGroupIcon>
          )}
          <span>기본 정보</span>
        </FormGroupTitle>

        {/* 최상단 대표 이미지 스테이지 — 5스텝 스튜디오에서는 5단계(맥락·위치·표지)로 옮겨 2단계를 무스크롤 필수 화면으로 유지 */}
        {wizardViewMode !== 'studio-step2-basic' && coverStageNode}

        <EventHero
          src=""
          uploading={false}
          onPick={() => undefined}
          onFile={() => undefined}
          onRemove={() => undefined}
          coverEnabled={false}
          // 분야 색(군사=빨강)이 사건명 밑줄·기간 칩을 물들이면 오류 표시처럼 읽힌다 — 잉크는 중립,
          // 분야 정체성은 분야 칩·아이콘이 맡는다(2026-11 검토 F6과 같은 규칙)
          toneRgb={theme.mode === 'dark' ? '229, 229, 229' : '31, 31, 31'}
          Icon={activeDomainTone?.Icon ?? null}
          topLeft={heroTopLeft}
          footer={isStudioFineStep ? undefined : heroPills}
        >
          <HeroTitleBlock $filled={Boolean(title.trim())}>
            <TitleEyebrow htmlFor="event-form-title">
              사건명 <S.Required>*</S.Required>
              <AiFilledMark field="title" />
            </TitleEyebrow>
            <TitleInputStage>
              <TitleInput
                ref={titleInputRef}
                id="event-form-title"
                type="text"
                /* 모달이 열리면 닫기(✕)가 아니라 여기로 — 등록의 첫 동작은 이름 쓰기다 */
                data-autofocus=""
                placeholder={activePlaybook.titlePlaceholder}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={Boolean(titleError)}
                aria-describedby={
                  titleError ? 'event-form-title-error' : undefined
                }
              />
              <TitleInkLine
                $active={Boolean(title.trim())}
                $error={Boolean(titleError)}
                aria-hidden="true"
              />
            </TitleInputStage>
            {titleError && (
              <S.ErrorMessage id="event-form-title-error" role="alert">
                {titleError}
              </S.ErrorMessage>
            )}
            <SubtitlePair $inline={isStudioFineStep}>
            {setSubtitle && (
              <SubtitleFieldGroup>
                <SubtitleAssistRow>
                  <SubtitleFieldLabel htmlFor="event-form-subtitle">
                    부제 · 이칭 <span>(선택 · 통칭·작전명·핵심 성격)</span>
                    <AiFilledMark field="subtitle" />
                  </SubtitleFieldLabel>
                  {detachableSubtitle && (
                    <SubtitleSplitBtn
                      type="button"
                      onClick={() => {
                        playClickSound()
                        setTitle(detachableSubtitle.mainTitle)
                        setSubtitle(detachableSubtitle.detachedSubtitle)
                        requestAnimationFrame(() => subtitleInputRef.current?.focus())
                      }}
                    >
                      ‘{detachableSubtitle.detachedSubtitle}’을(를) 부제로 분리
                    </SubtitleSplitBtn>
                  )}
                </SubtitleAssistRow>
                <SubtitleInputRow>
                  <SubtitleInput
                    ref={subtitleInputRef}
                    id="event-form-subtitle"
                    type="text"
                    maxLength={150}
                    placeholder={activePlaybook.subtitlePlaceholder}
                    aria-label="부제 · 이칭·작전명"
                    value={subtitle}
                    onChange={(changeEvent) => setSubtitle(changeEvent.target.value)}
                  />
                  {subtitle && (
                    <SubtitleClearBtn
                      type="button"
                      aria-label="부제 지우기"
                      title="부제 지우기"
                      onClick={() => {
                        setSubtitle('')
                        requestAnimationFrame(() => subtitleInputRef.current?.focus())
                      }}
                    >
                      <FiX size={13} aria-hidden />
                    </SubtitleClearBtn>
                  )}
                </SubtitleInputRow>
              </SubtitleFieldGroup>
            )}
            {setOriginalTitle && (
              <SubtitleFieldGroup>
                <SubtitleAssistRow>
                  <SubtitleFieldLabel htmlFor="event-form-original-title">
                    원어 사건명 <span>(선택 · 당대·현지 표기)</span>
                    <AiFilledMark field="originalTitle" />
                  </SubtitleFieldLabel>
                </SubtitleAssistRow>
                <SubtitleInputRow>
                  <SubtitleInput
                    ref={originalTitleInputRef}
                    id="event-form-original-title"
                    type="text"
                    maxLength={300}
                    placeholder="예: Westfälischer Friede · Schlacht auf dem Lechfeld · 壬辰倭亂"
                    aria-label="원어 사건명"
                    value={originalTitle}
                    onChange={(changeEvent) =>
                      setOriginalTitle(changeEvent.target.value)
                    }
                  />
                  {originalTitle && (
                    <SubtitleClearBtn
                      type="button"
                      aria-label="원어 사건명 지우기"
                      title="원어 사건명 지우기"
                      onClick={() => {
                        setOriginalTitle('')
                        requestAnimationFrame(() =>
                          originalTitleInputRef.current?.focus(),
                        )
                      }}
                    >
                      <FiX size={13} aria-hidden />
                    </SubtitleClearBtn>
                  )}
                </SubtitleInputRow>
              </SubtitleFieldGroup>
            )}
            </SubtitlePair>
          </HeroTitleBlock>
        </EventHero>
        {wizardViewMode !== 'studio-step2-basic' && coverFileInputNode}
        <HeroBelow>
          {titleAiSlot}
          {(titleSuggestionSlot ||
            titleYearSuggestion ||
            titleLocationSuggestion ||
            (onOpenCountryModal && titleSuggestedCountries.length > 0)) && (
            <TitleSuggestionRow aria-label="사건명 자동 감지 추천">
              <SimilarEventsLabel aria-hidden="true">자동 감지</SimilarEventsLabel>
              {titleYearSuggestion && (
                <TitleSuggestionButton
                  type="button"
                  onClick={applyTitleYearSuggestion}
                >
                  추천 기간 적용: {titleYearSuggestion.label}
                </TitleSuggestionButton>
              )}
              {titleSuggestionSlot && (
                <TitleSuggestionButton
                  type="button"
                  onClick={() => {
                    playClickSound()
                    titleSuggestionSlot.onApply()
                  }}
                >
                  추천 분류 적용: {titleSuggestionSlot.label}
                </TitleSuggestionButton>
              )}
              {onOpenCountryModal && titleSuggestedCountries.length > 0 && (
                <TitleSuggestionButton
                  type="button"
                  onClick={() => addBatchParticipants(titleSuggestedCountries)}
                >
                  추천 참여국 적용:{' '}
                  {titleSuggestedCountries
                    .map((candidate) => candidate.label)
                    .join(' · ')}
                </TitleSuggestionButton>
              )}
              {titleLocationSuggestion && locationSlot && (
                <TitleSuggestionButton
                  type="button"
                  onClick={() => {
                    playClickSound()
                    locationSlot.setLocation(titleLocationSuggestion)
                  }}
                >
                  추천 위치 적용: {titleLocationSuggestion}
                </TitleSuggestionButton>
              )}
              {[
                Boolean(titleSuggestionSlot),
                Boolean(titleYearSuggestion),
                Boolean(titleLocationSuggestion),
                Boolean(onOpenCountryModal && titleSuggestedCountries.length > 0),
              ].filter(Boolean).length >= 2 && (
                <TitleApplyAllButton
                  type="button"
                  aria-label="사건명 추천 모두 적용"
                  onClick={() => {
                    playClickSound()
                    titleSuggestionSlot?.onApply()
                    if (titleYearSuggestion) {
                      const nextPrecision =
                        titleYearSuggestion.precision ?? 'year'
                      setStartDate(titleYearSuggestion.startIso)
                      setStartDatePrecision?.(nextPrecision)
                      setStartTime('')
                      if (!endDate) {
                        setEndDate(titleYearSuggestion.endIso)
                        setEndDatePrecision?.(nextPrecision)
                        setEndTime('')
                      }
                    }
                    if (onOpenCountryModal && titleSuggestedCountries.length > 0) {
                      addBatchParticipants(titleSuggestedCountries)
                    }
                    if (titleLocationSuggestion && locationSlot) {
                      locationSlot.setLocation(titleLocationSuggestion)
                    }
                  }}
                >
                  한 번에 채우기
                </TitleApplyAllButton>
              )}
            </TitleSuggestionRow>
          )}
          {similarEventsSlot?.exactDuplicate &&
            (similarEventsSlot.exactDuplicate.acknowledged ? (
              <DuplicateAcknowledgedLine>
                같은 이름이지만 새 사건으로 등록합니다
                <DuplicateUndoBtn
                  type="button"
                  onClick={similarEventsSlot.exactDuplicate.onUndoAcknowledge}
                >
                  되돌리기
                </DuplicateUndoBtn>
              </DuplicateAcknowledgedLine>
            ) : (
              <DuplicateNotice role="alert">
                <DuplicateNoticeText>
                  같은 이름의 사건이 이미 있습니다 —{' '}
                  <strong>
                    {similarEventsSlot.exactDuplicate.candidate.title}
                    {similarEventsSlot.exactDuplicate.candidate.dateLabel
                      ? ` (${similarEventsSlot.exactDuplicate.candidate.dateLabel})`
                      : ''}
                  </strong>
                </DuplicateNoticeText>
                <DuplicateNoticeActions>
                  <DuplicateOpenLink
                    href={similarEventsSlot.exactDuplicate.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    기존 사건 열기
                    <FiExternalLink size={12} aria-hidden="true" />
                  </DuplicateOpenLink>
                  <SimilarEventActionBtn
                    type="button"
                    onClick={() => {
                      playClickSound()
                      similarEventsSlot.exactDuplicate?.onAcknowledge()
                    }}
                  >
                    그래도 새로 등록
                  </SimilarEventActionBtn>
                </DuplicateNoticeActions>
              </DuplicateNotice>
            ))}
          {similarEventsSlot && similarEventsSlot.candidates.length > 0 && (
            <SimilarEventsBar role="region" aria-label="유사·중복 사건 안내">
              <SimilarEventsLabel>유사 사건</SimilarEventsLabel>
              {similarEventsSlot.candidates.map((candidate) => (
                <SimilarEventItem key={candidate.id}>
                  <SimilarEventTitle>
                    {candidate.title}
                    {candidate.dateLabel ? ` (${candidate.dateLabel})` : ''}
                  </SimilarEventTitle>
                  {candidate.kind === 'COLLECTION' &&
                    similarEventsSlot.onSelectAsParent && (
                      <SimilarEventActionBtn
                        type="button"
                        aria-label={`'${candidate.title}' 상위 사건으로 지정`}
                        onClick={() => {
                          playClickSound()
                          similarEventsSlot.onSelectAsParent?.(candidate)
                        }}
                      >
                        상위 사건으로 지정
                      </SimilarEventActionBtn>
                    )}
                  {similarEventsSlot.onAddAsRelated && (
                    <SimilarEventActionBtn
                      type="button"
                      aria-label={`'${candidate.title}' 연관 사건으로 추가`}
                      onClick={() => {
                        playClickSound()
                        similarEventsSlot.onAddAsRelated?.(candidate)
                      }}
                    >
                      연관 사건으로 추가
                    </SimilarEventActionBtn>
                  )}
                </SimilarEventItem>
              ))}
            </SimilarEventsBar>
          )}
        </HeroBelow>

        {/* 기간 — 사건명 바로 다음에 배치하여 시대 기준(역사국가·동시대 사건/인물)을 먼저 잡는다 */}
        <S.FormRow>
          <S.FormLabel>
            <div>
              기간 <S.Required>*</S.Required>
              <AiFilledMark field="startDate" />
              <AiFilledMark field="endDate" />
              {isStudioFineStep && !getDateError() && (
                <PeriodSpan $known={Boolean(periodLineText)}>
                  {periodLineText || '시작과 끝을 적으면 길이가 나옵니다'}
                </PeriodSpan>
              )}
            </div>
            {!isStudioFineStep &&
              startDate &&
              endDate &&
              !getDateError() &&
              (showStartTime && showEndTime ? (
                <S.PeriodBadge>
                  <FiClock size={12} />
                  {calculateDaysDifference() === 0
                    ? '당일'
                    : `${calculateDaysDifference()}일`}
                  {calculateDaysDifference() !== null &&
                    calculateDaysDifference()! > 365 && (
                      <span>
                        {' '}
                        (약 {Math.floor(calculateDaysDifference()! / 365)}년)
                      </span>
                    )}
                </S.PeriodBadge>
              ) : null)}
            {/* 햇수('약 30년')는 사건명 아래 요약 알약('1618 – 1648 · 30년')과 같은 계산이라 두 번 보였다 —
                여기서는 일 단위로 셀 수 있을 때(시각까지 넣은 경우)의 일수만 보탠다 */}
          </S.FormLabel>
          <S.FormField>
            <DateRangeGrid $pair={isStudioFineStep}>
              <S.DateRangeColumn id="event-form-start-date">
                <DateColumnHeaderRow>
                  <S.DateRangeLabel>시작</S.DateRangeLabel>
                  {!startDate &&
                    (Boolean(parentEventSlot?.parentPeriod?.startDate) ||
                      Boolean(
                        relatedEventsSlot?.lastSavedEvent?.endDate ||
                          relatedEventsSlot?.lastSavedEvent?.startDate,
                      )) && (
                      <DateQuickActions>
                        {parentEventSlot?.parentPeriod?.startDate && (
                          <DateQuickActionBtn
                            type="button"
                            aria-label="상위 사건 시작일 적용"
                            onClick={() => {
                              const parentStart =
                                parentEventSlot.parentPeriod?.startDate
                              if (!parentStart) return
                              playClickSound()
                              const inferredPrecision: DatePickerPrecision =
                                /^-?\d{1,6}-\d{2}-\d{2}/.test(parentStart)
                                  ? 'day'
                                  : /^-?\d{1,6}-\d{2}$/.test(parentStart)
                                    ? 'month'
                                    : 'year'
                              const normalizedStart =
                                inferredPrecision === 'year'
                                  ? `${parentStart.replace(/-.*$/, '')}-01-01`
                                  : inferredPrecision === 'month'
                                    ? `${parentStart}-01`
                                    : parentStart.slice(0, 10)
                              setStartDate(normalizedStart)
                              setStartDatePrecision?.(inferredPrecision)
                              setStartTime('')
                              if (!endDate) {
                                setEndFollowsStart(true)
                                setEndDate(normalizedStart)
                                setEndDatePrecision?.(inferredPrecision)
                                setEndTime('')
                              }
                            }}
                          >
                            상위 사건 시작일 적용
                          </DateQuickActionBtn>
                        )}
                        {(relatedEventsSlot?.lastSavedEvent?.endDate ||
                          relatedEventsSlot?.lastSavedEvent?.startDate) && (
                          <DateQuickActionBtn
                            type="button"
                            aria-label="직전 사건 날짜 이어받기"
                            onClick={() => {
                              const carrySource =
                                relatedEventsSlot?.lastSavedEvent?.endDate ||
                                relatedEventsSlot?.lastSavedEvent?.startDate
                              if (!carrySource) return
                              playClickSound()
                              const carryPrecision: DatePickerPrecision =
                                relatedEventsSlot?.lastSavedEvent?.datePrecision ??
                                (/^-?\d{1,6}-\d{2}-\d{2}/.test(carrySource)
                                  ? 'day'
                                  : /^-?\d{1,6}-\d{2}$/.test(carrySource)
                                    ? 'month'
                                    : 'year')
                              const normalizedCarry =
                                carryPrecision === 'year'
                                  ? `${carrySource.replace(/-.*$/, '')}-01-01`
                                  : carryPrecision === 'month'
                                    ? `${carrySource.slice(0, 7)}-01`
                                    : carrySource.slice(0, 10)
                              setStartDate(normalizedCarry)
                              setStartDatePrecision?.(carryPrecision)
                              setStartTime('')
                              if (!endDate) {
                                setEndFollowsStart(true)
                                setEndDate(normalizedCarry)
                                setEndDatePrecision?.(carryPrecision)
                                setEndTime('')
                              }
                            }}
                          >
                            + 직전 사건 날짜(
                            {(
                              relatedEventsSlot?.lastSavedEvent?.endDate ||
                              relatedEventsSlot?.lastSavedEvent?.startDate ||
                              ''
                            ).slice(0, 10)}
                            ) 이어받기
                          </DateQuickActionBtn>
                        )}
                      </DateQuickActions>
                    )}
                </DateColumnHeaderRow>
                <DateTimeLine $inline={isStudioFineStep}>
                  <EventDateField
                    anchorId={startDateAnchorId}
                    value={startDate}
                    precision={startDatePrecision}
                    allowPartial={allowPartialDate}
                    onChange={(iso, precision) => {
                      setStartDate(iso)
                      setStartDatePrecision?.(precision)
                      if (precision !== 'day') setStartTime('')
                      if (shouldEndFollowStart(endFollowsStart, startDate, endDate)) {
                        if (!endFollowsStart) setEndFollowsStart(true)
                        setEndDate(iso)
                        setEndDatePrecision?.(precision)
                        if (precision !== 'day') setEndTime('')
                      }
                    }}
                    onInputErrorChange={(message) => reportDateInputError('start', message)}
                    ariaLabel="시작 날짜"
                    pickerTitle="시작 일자 선택"
                    error={Boolean(startInputError || startDateError)}
                    maxDate={
                      endDate && !endFollowsStart ? isoPeriodEnd(endDate, endDatePrecision) : undefined
                    }
                    onPickedFromCalendar={focusEndDateField}
                  />
                  {/* 시각 — 날짜처럼 칸에서 바로 친다(시 : 분). 예전엔 버튼 → 시·분 격자 모달 → 적용 */}
                  {showStartTime && (
                    <TimeSegmentField value={startTime} onChange={setStartTime} ariaLabel="시작 시각" width={120} />
                  )}
                </DateTimeLine>
              </S.DateRangeColumn>

              <S.DateRangeColumn id="event-form-end-date">
                <DateColumnHeaderRow>
                  <S.DateRangeLabel>
                    종료
                    {endFollowsStart && Boolean(endDate) && (
                      <EndFollowsHint>시작과 같게 채워짐 · 다르면 눌러서 덮어쓰기</EndFollowsHint>
                    )}
                  </S.DateRangeLabel>
                  {(Boolean(endDate) || Boolean(startDate)) && (
                    <DateQuickActions>
                      {startDate &&
                        (endDate !== startDate ||
                          endDatePrecision !== startDatePrecision) && (
                          <DateQuickActionBtn
                            type="button"
                            aria-label="종료일을 시작일과 같게 설정"
                            onClick={() => {
                              playClickSound()
                              setEndFollowsStart(true)
                              setEndDate(startDate)
                              setEndDatePrecision?.(startDatePrecision)
                              if (startDatePrecision !== 'day') setEndTime('')
                            }}
                          >
                            시작일과 같게
                          </DateQuickActionBtn>
                        )}
                      {Boolean(endDate) && (
                        <DateQuickActionBtn
                          type="button"
                          aria-label="종료일 비우기"
                          onClick={() => {
                            playClickSound()
                            setEndFollowsStart(false)
                            setEndDate('')
                            setEndTime('')
                          }}
                        >
                          비우기
                        </DateQuickActionBtn>
                      )}
                    </DateQuickActions>
                  )}
                </DateColumnHeaderRow>
                <DateTimeLine $inline={isStudioFineStep}>
                  <EventDateField
                    anchorId={endDateAnchorId}
                    value={endDate}
                    precision={endDatePrecision}
                    allowPartial={allowPartialDate}
                    onChange={(iso, precision) => {
                      setEndFollowsStart(false)
                      setEndDate(iso)
                      setEndDatePrecision?.(precision)
                      if (precision !== 'day') setEndTime('')
                    }}
                    onInputErrorChange={(message) => reportDateInputError('end', message)}
                    ariaLabel="종료 날짜"
                    pickerTitle="종료 일자 선택"
                    followsOther={endFollowsStart && Boolean(endDate)}
                    error={Boolean(endInputError || endDateError || getDateError())}
                    minDate={startDate || undefined}
                  />
                  {showEndTime && (
                    <TimeSegmentField value={endTime} onChange={setEndTime} ariaLabel="종료 시각" width={120} />
                  )}
                </DateTimeLine>
              </S.DateRangeColumn>
            </DateRangeGrid>
            {(startInputError || endInputError || startDateError || endDateError || getDateError()) && (
              <S.ErrorMessage role="alert">
                {startInputError
                  ? `시작: ${startInputError}`
                  : endInputError
                    ? `종료: ${endInputError}`
                    : (startDateError ?? endDateError ?? getDateError())}
              </S.ErrorMessage>
            )}
            {parentPeriodTimeline && (
              <ParentPeriodTimelineStrip
                role="region"
                aria-label="상위 사건 기간 속 위치 인포그래픽"
                $warning={parentPeriodTimeline.isOutOfBounds}
              >
                <ParentPeriodTopRow>
                  <ParentPeriodLabel>
                    상위 사건 ‘{parentPeriodTimeline.parentTitle}’ 기간 내 위치
                  </ParentPeriodLabel>
                  <ParentPeriodPositionBadge
                    $warning={parentPeriodTimeline.isOutOfBounds}
                  >
                    {parentPeriodTimeline.positionLabel}
                  </ParentPeriodPositionBadge>
                </ParentPeriodTopRow>
                <ParentPeriodTrackRow>
                  <ParentPeriodAxisText>
                    {parentPeriodTimeline.startText}
                  </ParentPeriodAxisText>
                  <ParentPeriodTrack aria-hidden>
                    <ParentPeriodFill
                      $warning={parentPeriodTimeline.isOutOfBounds}
                      style={{
                        left: `${parentPeriodTimeline.leftPct}%`,
                        width: `${parentPeriodTimeline.widthPct}%`,
                      }}
                    />
                  </ParentPeriodTrack>
                  <ParentPeriodAxisText>
                    {parentPeriodTimeline.endText}
                  </ParentPeriodAxisText>
                </ParentPeriodTrackRow>
              </ParentPeriodTimelineStrip>
            )}
            {parentPeriodMismatchWarning && (
              <AlertBox variant="warning" style={{ marginTop: 6 }}>
                {parentPeriodMismatchWarning} 전조·후속 사건 등 정당한 경우라면 그대로 저장하세요.
              </AlertBox>
            )}
            {periodAside}
          </S.FormField>
        </S.FormRow>

        {/* 분야 — 접힌 상태에서도 선택된 분야·세부 분야 요약을 한 줄로 보여주고 즉시 변경할 수 있게 한다 */}
        <S.FormRow>
          <S.FormLabel as="span" id="event-form-category-label">
            <div>
              분야 <S.Required>*</S.Required>
              <AiFilledMark field="category" />
            </div>
            {category && !isClassificationCollapsed && (
              <DateQuickActionBtn
                type="button"
                aria-label="분야 및 세부 분야 접기"
                style={{ marginTop: 4 }}
                onClick={() => {
                  playClickSound()
                  setIsClassificationCollapsed(true)
                }}
              >
                접기
              </DateQuickActionBtn>
            )}
          </S.FormLabel>
          <S.FormField>
            {category && isClassificationCollapsed ? (
              <CollapsedClassificationBar
                role="region"
                aria-label="선택된 분야 요약"
              >
                <CollapsedClassificationSummary>
                  {HeroDomainIcon && (
                    <ClassificationIcon aria-hidden="true">
                      <HeroDomainIcon size={14} />
                    </ClassificationIcon>
                  )}
                  <CollapsedClassificationBadge>
                    {EVENT_DOMAINS[category as EventDomainKey]?.label ??
                      category}
                  </CollapsedClassificationBadge>
                  {effectiveSubtypeLabel ? (
                    <CollapsedClassificationSub>
                      {' › '}
                      {effectiveSubtypeLabel}
                    </CollapsedClassificationSub>
                  ) : (
                    <CollapsedClassificationKind>
                      {' · 세부 분야 미지정'}
                    </CollapsedClassificationKind>
                  )}
                  {kindSlot && (
                    <CollapsedClassificationKind>
                      {' · '}
                      {kindSlot.value === 'COLLECTION'
                        ? '묶음 사건'
                        : '단일 사건'}
                    </CollapsedClassificationKind>
                  )}
                </CollapsedClassificationSummary>
                <DateQuickActionBtn
                  type="button"
                  aria-label="분야 및 세부 분야 펼치기"
                  onClick={() => {
                    playClickSound()
                    setIsClassificationCollapsed(false)
                  }}
                >
                  변경
                </DateQuickActionBtn>
              </CollapsedClassificationBar>
            ) : (
              <S.CategoryGrid
                id="event-form-category-grid"
                role="radiogroup"
                aria-labelledby="event-form-category-label"
                onKeyDown={handleCategoryKeyDown}
              >
                {EVENT_DOMAIN_ORDER.map((key, index) => {
                  const domain = EVENT_DOMAINS[key]
                  const Icon = domain.Icon
                  const isSelected = category === key
                  return (
                    <S.CategoryCard
                      key={key}
                      ref={(element) => {
                        categoryButtonsRef.current[index] = element
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-pressed={isSelected}
                      tabIndex={index === categoryTabStop ? 0 : -1}
                      title={domain.tagline}
                      style={
                        {
                          '--cat-rgb': domain.soft.rgb,
                          '--cat-text': isDark
                            ? domain.soft.textDark
                            : domain.soft.text,
                          '--cat-accent': isDark ? domain.dark : domain.badge,
                        } as React.CSSProperties
                      }
                      $selected={isSelected}
                      onClick={() => {
                        playClickSound()
                        setCategory(isSelected ? '' : key)
                      }}
                    >
                      <S.CategoryIcon $selected={isSelected}>
                        <Icon size={13} />
                      </S.CategoryIcon>
                      <S.CategoryLabel>{domain.label}</S.CategoryLabel>
                    </S.CategoryCard>
                  )
                })}
              </S.CategoryGrid>
            )}
            {categoryError && (
              <S.ErrorMessage id="event-form-category-error" role="alert">
                {categoryError}
              </S.ErrorMessage>
            )}
          </S.FormField>
        </S.FormRow>

        {/* 세부 분야 — 분야의 2단계(선택) */}
        {typeSlot && !(category && isClassificationCollapsed) && (
          <S.FormRow>
            <S.FormLabel as="span">
              세부 분야<OptionalTag>(선택)</OptionalTag>
            </S.FormLabel>
            <S.FormField>{typeSlot}</S.FormField>
          </S.FormRow>
        )}

        {/* 개요 설명 — 테 없는 공책 */}
        <S.FormRow>
          <S.FormLabel>
            개요 설명<OptionalTag>(선택)</OptionalTag>
            <AiFilledMark field="description" />
          </S.FormLabel>
          <S.FormField>
            <OverviewSheet>
              <OverviewTextarea
                ref={overviewTextareaRef}
                placeholder="사건의 개요 설명을 입력하세요."
                value={description}
                onChange={(changeEvent) =>
                  setDescription(changeEvent.target.value)
                }
                rows={Math.max(
                  3,
                  Math.min(
                    12,
                    description
                      .split('\n')
                      .reduce(
                        (acc, line) =>
                          acc + Math.max(1, Math.ceil(line.length / 54)),
                        0,
                      ),
                  ),
                )}
              />
              {(Boolean(overviewAiSlot) || Boolean(description.trim())) && (
                <OverviewFooterRow>
                  <OverviewAiCluster role="group" aria-label="개요 AI 도우미">
                    {overviewAiSlot &&
                      (description.trim() ? (
                        <>
                          <OverviewAiSoftPill
                            type="button"
                            disabled={overviewAiSlot.loading}
                            onClick={() => {
                              playClickSound()
                              overviewAiSlot.onPolish()
                            }}
                            title="작성한 개요 초안을 백과사전 문체로 매끄럽게 다듬습니다"
                          >
                            {overviewAiSlot.loading
                              ? '다듬는 중…'
                              : '✦ AI 다듬기'}
                          </OverviewAiSoftPill>
                          <OverviewAiGhostPill
                            type="button"
                            disabled={
                              overviewAiSlot.loading ||
                              !overviewAiSlot.canGenerate
                            }
                            onClick={() => {
                              playClickSound()
                              overviewAiSlot.onWrite()
                            }}
                            title={
                              overviewAiSlot.canGenerate
                                ? '사건명·시기·참여국을 바탕으로 개요를 새로 작성합니다'
                                : '사건명을 입력하면 새로 작성할 수 있습니다'
                            }
                          >
                            새로 작성
                          </OverviewAiGhostPill>
                        </>
                      ) : (
                        <OverviewAiSoftPill
                          type="button"
                          disabled={
                            overviewAiSlot.loading ||
                            !overviewAiSlot.canGenerate
                          }
                          onClick={() => {
                            playClickSound()
                            overviewAiSlot.onWrite()
                          }}
                          title={
                            overviewAiSlot.canGenerate
                              ? '입력한 사건명·시기·분야·참여국으로 핵심 개요를 작성합니다'
                              : '사건명을 먼저 입력하면 AI로 개요를 작성할 수 있습니다'
                          }
                        >
                          {overviewAiSlot.loading
                            ? '개요 작성 중…'
                            : '✦ AI 개요 작성'}
                        </OverviewAiSoftPill>
                      ))}
                    {overviewAiSlot?.hasUndo && !overviewAiSlot.loading && (
                      <OverviewAiGhostPill
                        type="button"
                        onClick={() => {
                          playClickSound()
                          overviewAiSlot.onUndo()
                        }}
                      >
                        되돌리기
                      </OverviewAiGhostPill>
                    )}
                  </OverviewAiCluster>

                  {Boolean(description.trim()) && (
                    <OverviewMetaRight>
                      <OverviewCharCount aria-label="개요 설명 글자 수">
                        {description.length.toLocaleString()}자
                      </OverviewCharCount>
                      <ParticipantDescClearBtn
                        type="button"
                        aria-label="개요 설명 비우기"
                        onClick={() => {
                          playClickSound()
                          setDescription('')
                        }}
                      >
                        비우기
                      </ParticipantDescClearBtn>
                    </OverviewMetaRight>
                  )}
                </OverviewFooterRow>
              )}
            </OverviewSheet>
          </S.FormField>
        </S.FormRow>

        {/* 사건 구성 방식 — 암호 같던 '단위(단일/묶음)' 대신 역할과 예시가 명확한 2열 선택 카드 */}
        {kindSlot && (
          <S.FormRow>
            <S.FormLabel as="span">사건 구성</S.FormLabel>
            <S.FormField>
              <KindChoiceGrid role="radiogroup" aria-label="사건 종류">
                {(
                  [
                    {
                      value: 'SINGLE' as const,
                      Icon: FiFileText,
                      title: '개별 사건',
                      desc: '전투 · 조약 · 회담처럼 하나의 독립된 사건으로 기록합니다.',
                    },
                    {
                      value: 'COLLECTION' as const,
                      Icon: FiLayers,
                      title: '상위 묶음 사건',
                      desc: '전쟁 · 혁명처럼 아래에 여러 하위 사건을 소속시킬 수 있는 큰 틀입니다.',
                    },
                  ]
                ).map((item) => {
                  const active = kindSlot.value === item.value
                  const OptionIcon = item.Icon
                  return (
                    <KindChoiceCard
                      key={item.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      $active={active}
                      onClick={() => {
                        playClickSound()
                        kindSlot.onChange(item.value)
                      }}
                    >
                      <KindChoiceTop>
                        <KindChoiceIcon $active={active} aria-hidden="true">
                          <OptionIcon size={14} />
                        </KindChoiceIcon>
                        <KindChoiceTitle $active={active}>
                          {item.title}
                        </KindChoiceTitle>
                        <KindChoiceRadio $active={active} aria-hidden="true">
                          {active && <FiCheck size={11} />}
                        </KindChoiceRadio>
                      </KindChoiceTop>
                      <KindChoiceDesc>{item.desc}</KindChoiceDesc>
                    </KindChoiceCard>
                  )
                })}
              </KindChoiceGrid>
              {kindSlot.autoReason && (
                <KindAutoNote role="status">{kindSlot.autoReason}</KindAutoNote>
              )}
            </S.FormField>
          </S.FormRow>
        )}
      </FormGroup>
  )

  const [localSplitRatio, setSplitRatio] = useState<'left-wide' | 'equal' | 'right-wide'>('equal')
  const splitRatio = controlledSplitRatio ?? localSplitRatio
  const participantsSummaryParts: string[] = []
  if (relatedCountries.length > 0) {
    participantsSummaryParts.push(`국가 ${relatedCountries.length}`)
  }
  const participantsSummaryText = participantsSummaryParts.join(' · ')
  const assignedParticipantSidesCount = participantSidesSlot
    ? relatedCountries.filter((participant) =>
        Boolean(participantSidesSlot.assignment[participantKey(participant)]),
      ).length
    : 0

  /* 배치 조절이 칸 제목 옆 좋은 자리를 차지했다 — 모달에서는 머리 더보기(⋯)로 옮겼다 */
  const splitRatioControl =
    layoutMode === 'split' && !controlledSplitRatio ? (
      <SplitRatioGroup role="group" aria-label="좌우 패널 비율 조절">
        {(
          [
            { key: 'left-wide', label: '좌측 넓게' },
            { key: 'equal', label: '5:5' },
            { key: 'right-wide', label: '우측 넓게' },
          ] as const
        ).map((option) => {
          const active = splitRatio === option.key
          return (
            <SplitRatioBtn
              key={option.key}
              type="button"
              aria-pressed={active}
              $active={active}
              onClick={() => {
                playClickSound()
                setSplitRatio(option.key)
              }}
            >
              {option.label}
            </SplitRatioBtn>
          )
        })}
      </SplitRatioGroup>
    ) : null

  /** 나라 고르는 판 — 지도(등록 페이지) 또는 3열 목록 */
  const countryPalette = (isCountryMapStep ||
    (!(countryQuickQuery.trim() && !isCountryQuickDismissed) &&
      countryDeckCandidates.items.length > 0)) && (
                  <CountryQuickPalette>
                    <CountryPaletteHeader>
                      <CountryPaletteHeaderLeft>
                        <CountryPaletteLabel>
                          {isCountryMapStep
                            ? mapYearLabel
                              ? `${mapYearLabel}년의 세계`
                              : '오늘날의 세계'
                            : relatedCountries.length > 0
                              ? '국가 더 추가'
                              : '빠른 선택'}
                        </CountryPaletteLabel>
                        {(availableCountries.length > 0 ||
                          availableHistoricalCountries.length > 0) && (
                          <CountryDeckScopeTabs
                            role="group"
                            aria-label="참여국 시대 필터"
                          >
                            {(
                              [
                                {
                                  key: 'all' as const,
                                  ariaLabel: '전체',
                                  label: '전체',
                                },
                                ...(availableCountries.length > 0
                                  ? [
                                      {
                                        key: 'modern' as const,
                                        ariaLabel: '현대 국가',
                                        label: `현대 ${availableCountries.length}`,
                                      },
                                    ]
                                  : []),
                                ...(availableHistoricalCountries.length > 0
                                  ? [
                                      {
                                        key: 'historical' as const,
                                        ariaLabel: '역사 국가',
                                        label: `역사 ${availableHistoricalCountries.length}`,
                                      },
                                    ]
                                  : []),
                              ]
                            ).map((tab) => (
                              <CountryDeckScopeBtn
                                key={tab.key}
                                type="button"
                                aria-label={tab.ariaLabel}
                                $active={countryDeckScope === tab.key}
                                aria-pressed={countryDeckScope === tab.key}
                                onClick={() => {
                                  playClickSound()
                                  setCountryDeckScope(tab.key)
                                }}
                              >
                                {tab.label}
                              </CountryDeckScopeBtn>
                            ))}
                          </CountryDeckScopeTabs>
                        )}
                      </CountryPaletteHeaderLeft>

                      {!isCountryMapStep && countryDeckCandidates.availableRegions.length > 1 && (
                        <CountryRegionFilterBar
                          role="group"
                          aria-label="권역 빠른 필터"
                        >
                          <CountryRegionChip
                            type="button"
                            $active={
                              countryDeckCandidates.effectiveRegion === 'all'
                            }
                            aria-pressed={
                              countryDeckCandidates.effectiveRegion === 'all'
                            }
                            onClick={() => {
                              playClickSound()
                              setCountryRegionFilter('all')
                            }}
                          >
                            전체 권역
                          </CountryRegionChip>
                          {countryDeckCandidates.availableRegions.map((reg) => {
                            const active =
                              countryDeckCandidates.effectiveRegion === reg.key
                            return (
                              <CountryRegionChip
                                key={reg.key}
                                type="button"
                                $active={active}
                                aria-pressed={active}
                                onClick={() => {
                                  playClickSound()
                                  setCountryRegionFilter(
                                    active ? 'all' : reg.key,
                                  )
                                }}
                              >
                                {reg.label}
                              </CountryRegionChip>
                            )
                          })}
                        </CountryRegionFilterBar>
                      )}
                    </CountryPaletteHeader>

                    {isCountryMapStep ? (
                      <CountryPickStage
                        nations={pickableNations}
                        lands={lands}
                        selectedKeys={existingParticipantKeys}
                        colorOf={nationColorOf}
                        eventPoint={
                          locationSlot?.latitude != null && locationSlot.longitude != null
                            ? project(locationSlot.latitude, locationSlot.longitude)
                            : null
                        }
                        emptyText={
                          pickableNations.length > 0
                            ? null
                            : countryDeckScope === 'historical' && !mapYearLabel
                              ? '기본 정보에 날짜를 적으면 그해의 나라가 나타납니다'
                              : lands
                                ? '이 시기에 등록된 나라가 없습니다'
                                : null
                        }
                        titleNationCount={titleSuggestedCountries.length}
                        onAddTitleNations={() => addBatchParticipants(titleSuggestedCountries)}
                        playClickSound={playClickSound}
                        onToggle={(nation) => {
                          if (existingParticipantKeys.has(nation.key)) removeParticipant(nation.key)
                          else
                            addQuickParticipant({
                              countryId: nation.countryId,
                              historicalCountryId: nation.historicalCountryId,
                            })
                        }}
                      />
                    ) : (
                    <CountryDeckGrid
                      $hasSelection={relatedCountries.length > 0}
                      role="group"
                      aria-label="참여국 카드 바로 선택"
                    >
                      {countryDeckCandidates.items.map((candidate) => (
                        <CountryDeckCard
                          $dim={
                            someDeckCandidatesEraMatched &&
                            !candidate.eraMatched &&
                            !candidate.selected
                          }
                          key={candidate.key}
                          type="button"
                          $selected={candidate.selected}
                          aria-pressed={candidate.selected}
                          aria-label={
                            candidate.selected
                              ? `${candidate.label} 참여국 선택됨 (클릭 시 해제)`
                              : `${candidate.label} 참여국으로 선택`
                          }
                          title={
                            candidate.meta
                              ? `${candidate.label} (${candidate.meta})`
                              : candidate.label
                          }
                          onClick={() => {
                            if (candidate.selected) {
                              removeParticipant(candidate.key)
                              return
                            }
                            addQuickParticipant({
                              countryId: candidate.countryId,
                              historicalCountryId:
                                candidate.historicalCountryId,
                            })
                          }}
                        >
                          {candidate.flagEmoji?.trim() ? (
                            <CountryDirectFlag aria-hidden="true">
                              {candidate.flagEmoji.trim()}
                            </CountryDirectFlag>
                          ) : (
                            <CountryHistSeal aria-hidden="true">
                              {candidate.label.trim().charAt(0) || '?'}
                            </CountryHistSeal>
                          )}
                          <CountryDeckCardName>
                            {candidate.label}
                          </CountryDeckCardName>
                          {!candidate.flagEmoji?.trim() && candidate.meta && !candidate.selected && (
                            <CountryDeckPeriod aria-hidden="true">{candidate.meta}</CountryDeckPeriod>
                          )}
                          {candidate.selected && (
                            <CountryTileSelectedMark aria-hidden="true">
                              <FiCheck size={13} />
                            </CountryTileSelectedMark>
                          )}
                        </CountryDeckCard>
                      ))}
                      {countryDeckCandidates.totalCount >
                        countryDeckCandidates.items.length && (
                        <CountryDeckOpenAllCard
                          type="button"
                          aria-label="전체 국가 선택 창 열기"
                          onClick={() => {
                            playClickSound()
                            onOpenCountryModal?.()
                          }}
                        >
                          <span>
                            나머지{' '}
                            {countryDeckCandidates.totalCount -
                              countryDeckCandidates.items.length}
                            개국 전체 목록에서 보기
                          </span>
                          <span aria-hidden="true">→</span>
                        </CountryDeckOpenAllCard>
                      )}
                    </CountryDeckGrid>
                    )}
                  </CountryQuickPalette>
  )

  const participantsGroup = (onOpenCountryModal || recordsSlot) ? (
        <FormGroup
          id="event-form-group-participants"
          aria-labelledby="event-form-group-participants-title"
          $done={Boolean(participantsSummaryText)}
        >
          <FormGroupTitle
            id="event-form-group-participants-title"
            $step={groupStepNumber(2)}
            $done={Boolean(participantsSummaryText)}
          >
            {groupStepNumber(2) == null && (
              <FormGroupIcon $tone="#0284c7" aria-hidden="true">
                <FiGlobe size={16} />
              </FormGroupIcon>
            )}
            <span>
              {wizardViewMode === 'step3-core' || isStudioFineStep ? '참여 국가' : '참여 주체'}
            </span>
            <FormGroupRightCluster>
              {participantsSummaryText && (
                <FormGroupSummaryBadge aria-label="참여 주체 요약">
                  {participantsSummaryText}
                </FormGroupSummaryBadge>
              )}
              {splitRatioControl}
            </FormGroupRightCluster>
          </FormGroupTitle>
          {/* 참여국 — 상단 통합 검색바 → 선택된 국가 1열 원장(Roster-First) → 하단 3열 빠른 추가 팔레트 */}
          {onOpenCountryModal && (
            <CountryStudioStack>
              {/* 1. 커맨드 검색바 + 전체 목록 모달 트리거 */}
              <CountryCommandAnchor
                onBlur={(blurEvent) => {
                  if (
                    !blurEvent.currentTarget.contains(
                      blurEvent.relatedTarget as Node | null,
                    )
                  ) {
                    setIsCountryQuickDismissed(true)
                  }
                }}
              >
                <CountryCommandBar>
                  <CountryCommandSearchIcon aria-hidden="true">
                    <FiSearch size={15} />
                  </CountryCommandSearchIcon>
                  <CountryCommandInput
                    type="search"
                    aria-label="참여국 빠른 검색"
                    placeholder="국가명 · 영문 · 약칭으로 바로 추가 (예: 프랑스, 영프, 청일)"
                    value={countryQuickQuery}
                    onFocus={() => setIsCountryQuickDismissed(false)}
                    onChange={(changeEvent) => {
                      setCountryQuickQuery(changeEvent.target.value)
                      setActiveCountryResultIndex(0)
                      setIsCountryQuickDismissed(false)
                    }}
                    onKeyDown={(keyEvent) => {
                      if (keyEvent.key === 'ArrowDown') {
                        if (quickCountryMatches.length > 0) {
                          keyEvent.preventDefault()
                          setIsCountryQuickDismissed(false)
                          setActiveCountryResultIndex(
                            (prev) => (prev + 1) % quickCountryMatches.length,
                          )
                        }
                      } else if (keyEvent.key === 'ArrowUp') {
                        if (quickCountryMatches.length > 0) {
                          keyEvent.preventDefault()
                          setIsCountryQuickDismissed(false)
                          setActiveCountryResultIndex(
                            (prev) =>
                              (prev - 1 + quickCountryMatches.length) %
                              quickCountryMatches.length,
                          )
                        }
                      } else if (keyEvent.key === 'Enter') {
                        if (
                          batchCountryMatches.length >= 2 &&
                          activeCountryResultIndex === 0
                        ) {
                          keyEvent.preventDefault()
                          addBatchParticipants(batchCountryMatches)
                        } else if (quickCountryMatches.length > 0) {
                          keyEvent.preventDefault()
                          const target =
                            quickCountryMatches[
                              Math.min(
                                activeCountryResultIndex,
                                quickCountryMatches.length - 1,
                              )
                            ] ?? quickCountryMatches[0]
                          addQuickParticipant({
                            countryId: target.countryId,
                            historicalCountryId: target.historicalCountryId,
                          })
                        }
                      } else if (
                        keyEvent.key === 'Escape' &&
                        countryQuickQuery
                      ) {
                        keyEvent.preventDefault()
                        setCountryQuickQuery('')
                        setActiveCountryResultIndex(0)
                      }
                    }}
                  />
                  {countryQuickQuery && (
                    <CountryCommandClearBtn
                      type="button"
                      aria-label="참여국 검색어 지우기"
                      onClick={() => {
                        setCountryQuickQuery('')
                        setActiveCountryResultIndex(0)
                      }}
                    >
                      <FiX size={13} aria-hidden="true" />
                    </CountryCommandClearBtn>
                  )}
                  <CountryCommandModalBtn
                    type="button"
                    aria-label={
                      relatedCountries.length > 0
                        ? '전체 국가 목록에서 더 선택'
                        : '전체 국가 목록에서 선택'
                    }
                    onClick={() => {
                      playClickSound()
                      onOpenCountryModal()
                    }}
                  >
                    <FiGlobe size={13} aria-hidden="true" />
                    <span>전체 목록</span>
                  </CountryCommandModalBtn>
                </CountryCommandBar>

                {countryQuickQuery.trim() && !isCountryQuickDismissed && (
                  <CountryCommandResultPopover
                    role="region"
                    aria-label="참여국 빠른 검색 결과"
                  >
                    {batchCountryMatches.length >= 2 && (
                      <CountryQuickBatchButton
                        type="button"
                        onClick={() =>
                          addBatchParticipants(batchCountryMatches)
                        }
                      >
                        +{' '}
                        {batchCountryMatches
                          .map((candidate) => candidate.name)
                          .join(' · ')}{' '}
                        ({batchCountryMatches.length}개국 한 번에 추가)
                      </CountryQuickBatchButton>
                    )}
                    {quickCountryMatches.length > 0 ? (
                      quickCountryMatches.map((match, matchIdx) => (
                        <CountryQuickResultButton
                          key={match.key}
                          type="button"
                          $active={matchIdx === activeCountryResultIndex}
                          onMouseEnter={() =>
                            setActiveCountryResultIndex(matchIdx)
                          }
                          onClick={() =>
                            addQuickParticipant({
                              countryId: match.countryId,
                              historicalCountryId: match.historicalCountryId,
                            })
                          }
                        >
                          <CountryQuickResultIdentity>
                            <CountryCheckIndicator
                              $selected={false}
                              aria-hidden="true"
                            >
                              <FiPlus size={11} />
                            </CountryCheckIndicator>
                            <CountryTile
                              flagEmoji={match.flagEmoji}
                              name={match.label}
                              historical={match.historical}
                            />
                            <CountryQuickResultName>
                              {match.label}
                            </CountryQuickResultName>
                          </CountryQuickResultIdentity>
                          <CountryQuickResultMeta>
                            {match.eraMatched && (
                              <CountryEraBadge>시대 일치</CountryEraBadge>
                            )}
                            {match.meta && <span>{match.meta}</span>}
                            <CountryQuickPickTag aria-hidden="true">
                              추가
                            </CountryQuickPickTag>
                          </CountryQuickResultMeta>
                        </CountryQuickResultButton>
                      ))
                    ) : (
                      batchCountryMatches.length < 2 && (
                        <CountryQuickEmpty>
                          &lsquo;{countryQuickQuery.trim()}&rsquo;에 맞는 국가가
                          없습니다.
                        </CountryQuickEmpty>
                      )
                    )}
                  </CountryCommandResultPopover>
                )}
              </CountryCommandAnchor>

              {/* 2. 문맥 자동 감지 · 시대 · 최근 추천 칩 */}
              {isCountryMapStep ? null /* 나라 줄이 이 나라들을 까닭과 함께 맨 앞에 세운다 */ : titleSuggestedCountries.length > 0 ? (
                <CountryContextChipBar aria-label="사건명 추천 참여국">
                  <RecentParticipantLabel>사건명 감지</RecentParticipantLabel>
                  {titleSuggestedCountries.map((candidate) => (
                    <RecentParticipantChip
                      key={candidate.key}
                      type="button"
                      onClick={() =>
                        addQuickParticipant({
                          countryId: candidate.countryId,
                          historicalCountryId: candidate.historicalCountryId,
                        })
                      }
                    >
                      + {candidate.label}
                    </RecentParticipantChip>
                  ))}
                  {titleSuggestedCountries.length >= 2 && (
                    <SuggestAllChip
                      type="button"
                      aria-label="사건명 추천 참여국 모두 추가"
                      onClick={() =>
                        addBatchParticipants(titleSuggestedCountries)
                      }
                    >
                      모두 추가 ({titleSuggestedCountries.length})
                    </SuggestAllChip>
                  )}
                </CountryContextChipBar>
              ) : recentParticipantSuggestions.length > 0 ? (
                <CountryContextChipBar aria-label="최근 사용한 참여국">
                  <RecentParticipantLabel>최근 선택</RecentParticipantLabel>
                  {recentParticipantSuggestions.map((entry) => (
                    <RecentParticipantChip
                      key={entry.key}
                      type="button"
                      onClick={() =>
                        addQuickParticipant({
                          countryId: entry.countryId,
                          historicalCountryId: entry.historicalCountryId,
                        })
                      }
                    >
                      + {entry.label}
                    </RecentParticipantChip>
                  ))}
                </CountryContextChipBar>
              ) : (
                eraParticipantSuggestions.length > 0 && (
                  // 기준은 '그 연도에 있던 나라'뿐이다(참전 여부와 무관) — '추천'이라 부르면 30년 전쟁에
                  // 조선이 참여국 후보처럼 보였다. 기준을 그대로 이름에 적는다
                  <CountryContextChipBar aria-label="같은 시기에 있던 나라">
                    <RecentParticipantLabel>같은 시기 나라</RecentParticipantLabel>
                    {eraParticipantSuggestions.map((candidate) => (
                      <RecentParticipantChip
                        key={candidate.key}
                        type="button"
                        onClick={() =>
                          addQuickParticipant({
                            countryId: candidate.countryId,
                            historicalCountryId: candidate.historicalCountryId,
                          })
                        }
                      >
                        + {candidate.label}
                      </RecentParticipantChip>
                    ))}
                  </CountryContextChipBar>
                )
              )}

              {isCountryMapStep && countryPalette}

              {/* 3. 선택된 참여국 명단 (Roster-First: 선택 즉시 최상단에 한눈에 정리) */}
              {(relatedCountries.length > 0 || parentCountriesSlot) && (
                <SelectedNationsHeaderRow>
                  <SelectedNationsLabelGroup>
                    <SelectedNationsKicker>
                      {relatedCountries.length > 0
                        ? `선택된 참여국 ${relatedCountries.length}`
                        : '상위 사건 참여국'}
                    </SelectedNationsKicker>
                    {relatedCountries.length > 0 && (
                      <SelectedNationsCountBadge>
                        역할 · 메모 선택
                      </SelectedNationsCountBadge>
                    )}
                  </SelectedNationsLabelGroup>
                  <SelectedNationsActionRow>
                    {relatedCountries.length === 2 && (
                      <S.AddButton
                        type="button"
                        title="두 참여국의 순서·역할(주도↔대상)·진영(1편↔2편)을 한 번에 맞바꿉니다"
                        onClick={handleSwapTwoParticipants}
                      >
                        역할·순서 맞바꾸기
                      </S.AddButton>
                    )}
                    {canSortByRolePriority && (
                      <S.AddButton
                        type="button"
                        aria-label="참여국 역할순 정렬"
                        title="주도국 → 대상국 → 성립·소멸 → 중재 → 참여 순으로 정렬합니다"
                        onClick={() => {
                          playClickSound()
                          setRelatedCountries(
                            sortParticipantsByRolePriority(relatedCountries),
                          )
                        }}
                      >
                        역할순 정렬
                      </S.AddButton>
                    )}
                    {parentCountriesSlot && (
                      <S.AddButton
                        type="button"
                        title={`'${parentCountriesSlot.parentTitle}'의 참여국 중 아직 없는 나라를 넣습니다(역할은 비워 둠)`}
                        onClick={() => {
                          playClickSound()
                          parentCountriesSlot.onImport()
                        }}
                      >
                        <FiPlus size={15} />
                        상위 사건 참여국 {parentCountriesSlot.count}개 불러오기
                      </S.AddButton>
                    )}
                    {relatedCountries.length >= 2 && (
                      <SelectedTrayClearBtn
                        type="button"
                        onClick={() => {
                          playClickSound()
                          relatedCountries.forEach((p) => {
                            participantSidesSlot?.onAssign(
                              participantKey(p),
                              null,
                            )
                          })
                          setRelatedCountries([])
                        }}
                      >
                        전체 해제
                      </SelectedTrayClearBtn>
                    )}
                  </SelectedNationsActionRow>
                </SelectedNationsHeaderRow>
              )}

              {relatedCountries.length > 0 && (
                <ParticipantList>
                  {relatedCountries.map((participant, index) => {
                    const isHistorical = Boolean(
                      participant.historicalCountryId,
                    )
                    const country = isHistorical
                      ? availableHistoricalCountries.find(
                          (candidate) =>
                            candidate.id === participant.historicalCountryId,
                        )
                      : availableCountries.find(
                          (candidate) => candidate.id === participant.countryId,
                        )
                    if (!country) return null
                    const key = participantKey(participant)
                    const { latitude, longitude } = country as HistoricalPickSource
                    const historicalSeat =
                      isHistorical && latitude != null && longitude != null
                        ? project(Number(latitude), Number(longitude))
                        : null
                    const currentRole: EventCountryRole =
                      participant.role ?? 'PARTICIPANT'
                    const patch = (next: Partial<EventCountryParticipant>) =>
                      setRelatedCountries(
                        relatedCountries.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, ...next } : row,
                        ),
                      )
                    const selectRoleWithAutoSide = (
                      nextRole: EventCountryRole,
                    ) => {
                      patch({ role: nextRole })
                      if (
                        participantSidesSlot &&
                        !participantSidesSlot.assignment[key]
                      ) {
                        if (nextRole === 'INITIATOR') {
                          participantSidesSlot.onAssign(key, 'A')
                        } else if (
                          nextRole === 'TARGET' ||
                          nextRole === 'VICTIM'
                        ) {
                          participantSidesSlot.onAssign(key, 'B')
                        }
                      }
                    }
                    const currentDesc = participant.roleDescription ?? ''
                    const presets = quickRoleDescriptionPresets(
                      currentRole,
                      roleDescriptionPlaceholder,
                    )
                    const coreRoleChipOptions: ReadonlyArray<{
                      value: EventCountryRole
                      shortLabel: string
                      fullLabel: string
                      hint: string
                    }> = [
                      {
                        value: 'PARTICIPANT',
                        shortLabel: '참여',
                        fullLabel: '참여국',
                        hint: '사건에 관여한 일반 당사국',
                      },
                      {
                        value: 'INITIATOR',
                        shortLabel: '주도',
                        fullLabel: '주도국',
                        hint: '사건을 일으키거나 이끈 쪽',
                      },
                      {
                        value: 'TARGET',
                        shortLabel: '대상',
                        fullLabel: '대상국',
                        hint: '행위가 겨냥한 쪽',
                      },
                      {
                        value: 'MEDIATOR',
                        shortLabel: '중재',
                        fullLabel: '중재국',
                        hint: '조정·중개를 맡은 쪽',
                      },
                      {
                        value: 'VICTIM',
                        shortLabel: '피해',
                        fullLabel: '피해국',
                        hint: '손해를 입은 쪽',
                      },
                    ]
                    const isCoreRoleSelected = coreRoleChipOptions.some(
                      (roleOption) => roleOption.value === currentRole,
                    )
                    const historicalLifespanText = isHistorical
                      ? (() => {
                          const historicalCountry =
                            country as HistoricalCountryResponseDto
                          const toSigned = (
                            era: string | null | undefined,
                            year: number | null | undefined,
                          ) =>
                            year == null
                              ? null
                              : era === 'BC'
                                ? -Math.abs(year)
                                : Math.abs(year)
                          const from = toSigned(
                            historicalCountry.startEra,
                            historicalCountry.startYear,
                          )
                          const to = toSigned(
                            historicalCountry.endEra,
                            historicalCountry.endYear,
                          )
                          if (from == null && to == null) return '역사'
                          return `${from != null ? formatSignedYear(from) : '?'}–${to != null ? formatSignedYear(to) : ''}`
                        })()
                      : null

                    return (
                      <ParticipantRow
                        key={key}
                        $role={currentRole}
                        $dragOver={dragOverParticipantKey === key}
                        draggable={relatedCountries.length > 1}
                        onDragStart={(dragEvent) => {
                          setDraggingParticipantKey(key)
                          dragEvent.dataTransfer?.setData(
                            'text/plain',
                            `participant-order:${key}`,
                          )
                        }}
                        onDragOver={(dragEvent) => {
                          if (relatedCountries.length <= 1) return
                          dragEvent.preventDefault()
                          if (dragOverParticipantKey !== key) {
                            setDragOverParticipantKey(key)
                          }
                        }}
                        onDragLeave={(dragEvent) => {
                          if (
                            !dragEvent.currentTarget.contains(
                              dragEvent.relatedTarget as Node | null,
                            )
                          ) {
                            setDragOverParticipantKey((current) =>
                              current === key ? null : current,
                            )
                          }
                        }}
                        onDrop={(dragEvent) =>
                          handleParticipantDrop(dragEvent, key)
                        }
                        onDragEnd={() => {
                          setDraggingParticipantKey(null)
                          setDragOverParticipantKey(null)
                        }}
                      >
                        <ParticipantHeaderRow>
                          <ParticipantNameWrap>
                            {relatedCountries.length > 1 && (
                              <ParticipantDragHandle
                                aria-hidden
                                title="드래그하여 참여국 순서 변경"
                              >
                                ⠿
                              </ParticipantDragHandle>
                            )}
                            {isHistorical && lands && historicalSeat ? (
                              <SeatTile
                                point={historicalSeat}
                                lands={lands}
                                color={nationColorOf(key)}
                              />
                            ) : (
                              <CountryTile
                                flagEmoji={
                                  isHistorical
                                    ? null
                                    : (country as CountryResponseDto).flagEmoji
                                }
                                name={country.name}
                                historical={isHistorical}
                              />
                            )}
                            <ParticipantName>{country.name}</ParticipantName>
                            {historicalLifespanText && (
                              <ParticipantHistPeriodTag>
                                {historicalLifespanText}
                              </ParticipantHistPeriodTag>
                            )}
                            {membershipPeriodLabel(participant) && (
                              <ParticipantJoinPeriodBadge
                                type="button"
                                title={
                                  [
                                    participant.joinReason?.trim(),
                                    participant.withdrawReason?.trim(),
                                    '눌러서 가담·이탈 시점 수정',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')
                                }
                                onClick={() => {
                                  playClickSound()
                                  setEditingParticipantPeriod((previous) =>
                                    previous?.key === key
                                      ? null
                                      : {
                                          key,
                                          joinText:
                                            formatPointShort(participant.join) ??
                                            '',
                                          joinReason:
                                            participant.joinReason ?? '',
                                          withdrawText:
                                            formatPointShort(
                                              participant.withdraw,
                                            ) ?? '',
                                          withdrawReason:
                                            participant.withdrawReason ?? '',
                                        },
                                  )
                                }}
                              >
                                {membershipPeriodLabel(participant)}
                              </ParticipantJoinPeriodBadge>
                            )}
                          </ParticipantNameWrap>

                          <ParticipantHeaderRight>
                            <ParticipantRoleChipGroup
                              role="group"
                              aria-label={`${country.name} 빠른 역할 선택`}
                            >
                              {coreRoleChipOptions.map((roleOption) => {
                                const isRoleActive =
                                  currentRole === roleOption.value
                                return (
                                  <ParticipantRoleChipBtn
                                    key={roleOption.value}
                                    type="button"
                                    aria-pressed={isRoleActive}
                                    aria-label={`${country.name} 역할 ${roleOption.shortLabel} 선택`}
                                    title={`${roleOption.fullLabel} — ${roleOption.hint}`}
                                    $active={isRoleActive}
                                    onClick={() => {
                                      playClickSound()
                                      selectRoleWithAutoSide(roleOption.value)
                                    }}
                                  >
                                    {roleOption.shortLabel}
                                  </ParticipantRoleChipBtn>
                                )
                              })}
                              <RoleSelect
                                value={currentRole}
                                aria-label={`${country.name} 역할`}
                                title={
                                  eventCountryRoleHint(currentRole) ?? undefined
                                }
                                $highlighted={!isCoreRoleSelected}
                                onChange={(changeEvent) =>
                                  selectRoleWithAutoSide(
                                    changeEvent.target.value as EventCountryRole,
                                  )
                                }
                              >
                                {EVENT_COUNTRY_ROLE_OPTIONS.filter(
                                  (option) =>
                                    !option.deprecated ||
                                    option.value === participant.role,
                                ).map((option) => (
                                  <option
                                    key={option.value}
                                    value={option.value}
                                    title={option.hint}
                                  >
                                    {option.label}
                                  </option>
                                ))}
                              </RoleSelect>
                            </ParticipantRoleChipGroup>
                            {participantSidesSlot && (
                              <ParticipantSideGroup
                                role="group"
                                aria-label={`${country.name} 진영 배정`}
                              >
                                {(['A', 'B', 'C', 'D'] as const)
                                  .slice(
                                    0,
                                    Math.max(
                                      2,
                                      participantSidesSlot.sideNames.length,
                                    ),
                                  )
                                  .map((slot, slotIdx) => {
                                    const currentSlot =
                                      participantSidesSlot.assignment[key] ??
                                      null
                                    const active = currentSlot === slot
                                    const rawSideLabel =
                                      participantSidesSlot.sideNames[
                                        slotIdx
                                      ]?.trim() ?? ''
                                    return (
                                      <ParticipantSideBtn
                                        key={slot}
                                        type="button"
                                        aria-pressed={active}
                                        $active={active}
                                        $slot={slot}
                                        title={`${slotIdx + 1}번 진영 (${rawSideLabel || `진영 ${slotIdx + 1}`})`}
                                        aria-label={`${country.name} ${slotIdx + 1}편`}
                                        onClick={() => {
                                          playClickSound()
                                          participantSidesSlot.onAssign(
                                            key,
                                            active ? null : slot,
                                          )
                                        }}
                                      >
                                        <ParticipantSideDot
                                          $slot={slot}
                                          $active={active}
                                          aria-hidden="true"
                                        />
                                        <span>{slotIdx + 1}편</span>
                                      </ParticipantSideBtn>
                                    )
                                  })}
                              </ParticipantSideGroup>
                            )}
                            <ParticipantActions>
                              <PopoverMenu
                                size="sm"
                                align="right"
                                minWidth={176}
                                ariaLabel={`${country.name} 더 보기`}
                                title="시점 · 순서 · 정보 편집"
                                items={[
                                  {
                                    id: 'period',
                                    label: '가담·이탈 시점',
                                    icon: <FiClock size={13} />,
                                    onSelect: () => {
                                      playClickSound()
                                      setEditingParticipantPeriod((previous) =>
                                        previous?.key === key
                                          ? null
                                          : {
                                              key,
                                              joinText:
                                                formatPointShort(participant.join) ?? '',
                                              joinReason: participant.joinReason ?? '',
                                              withdrawText:
                                                formatPointShort(participant.withdraw) ?? '',
                                              withdrawReason: participant.withdrawReason ?? '',
                                            },
                                      )
                                    },
                                  },
                                  ...(relatedCountries.length > 1
                                    ? (['up', 'down'] as const).map((direction) => ({
                                        id: direction,
                                        label: direction === 'up' ? '위로 이동' : '아래로 이동',
                                        icon:
                                          direction === 'up' ? (
                                            <FiArrowUp size={13} />
                                          ) : (
                                            <FiArrowDown size={13} />
                                          ),
                                        disabled:
                                          direction === 'up'
                                            ? index === 0
                                            : index === relatedCountries.length - 1,
                                        onSelect: () => {
                                          playClickSound()
                                          setRelatedCountries(
                                            moveParticipant(relatedCountries, index, direction),
                                          )
                                        },
                                      }))
                                    : []),
                                  ...(isHistorical &&
                                  participant.historicalCountryId &&
                                  onEditHistoricalParticipant
                                    ? [
                                        {
                                          id: 'edit',
                                          label: '역사국가 정보 편집',
                                          icon: <FiEdit2 size={13} />,
                                          onSelect: () => {
                                            playClickSound()
                                            onEditHistoricalParticipant(
                                              participant.historicalCountryId!,
                                            )
                                          },
                                        },
                                      ]
                                    : []),
                                ]}
                              />
                              <ParticipantRemove
                                type="button"
                                aria-label={`${country.name} 제거`}
                                onClick={() => {
                                  playClickSound()
                                  setRelatedCountries(
                                    relatedCountries.filter(
                                      (row) => participantKey(row) !== key,
                                    ),
                                  )
                                  participantSidesSlot?.onAssign(key, null)
                                }}
                              >
                                <FiX size={14} />
                              </ParticipantRemove>
                            </ParticipantActions>
                          </ParticipantHeaderRight>
                        </ParticipantHeaderRow>

                        <RoleDescriptionWrap
                          $indented={relatedCountries.length > 1}
                          onBlur={(blurEvent) => {
                            if (
                              !blurEvent.currentTarget.contains(
                                blurEvent.relatedTarget as Node | null,
                              )
                            ) {
                              setFocusedRoleDescKey((previous) =>
                                previous === key ? null : previous,
                              )
                            }
                          }}
                        >
                          <RoleDescriptionTextarea
                            rows={
                              currentDesc.includes('\n') ||
                              currentDesc.length > 52
                                ? 2
                                : 1
                            }
                            value={currentDesc}
                            aria-label={`${country.name}가 한 일`}
                            placeholder={roleDescriptionPlaceholder}
                            onFocus={() => setFocusedRoleDescKey(key)}
                            onChange={(changeEvent) =>
                              patch({
                                roleDescription: changeEvent.target.value,
                              })
                            }
                          />
                          {(focusedRoleDescKey === key ||
                            currentDesc.trim().length > 0) && (
                            <ParticipantDescFooterRow>
                              {focusedRoleDescKey === key && (
                                <RolePresetBar
                                  role="group"
                                  aria-label={`${country.name} 한 일 빠른 입력`}
                                >
                                  {presets.map((preset) => {
                                    const trimmedDesc = currentDesc.trim()
                                    const alreadyHas =
                                      trimmedDesc
                                        .split(/[,·]/)
                                        .map((token) => token.trim())
                                        .includes(preset)
                                    return (
                                      <RolePresetChip
                                        key={preset}
                                        type="button"
                                        $active={alreadyHas}
                                        onMouseDown={(mouseEvent) =>
                                          mouseEvent.preventDefault()
                                        }
                                        onClick={() => {
                                          playClickSound()
                                          if (!trimmedDesc) {
                                            patch({ roleDescription: preset })
                                          } else if (!alreadyHas) {
                                            patch({
                                              roleDescription: `${trimmedDesc}, ${preset}`,
                                            })
                                          }
                                          setFocusedRoleDescKey(null)
                                        }}
                                      >
                                        + {preset}
                                      </RolePresetChip>
                                    )
                                  })}
                                </RolePresetBar>
                              )}
                              {currentDesc.trim().length > 0 && (
                                <ParticipantDescClearBtn
                                  type="button"
                                  aria-label={`${country.name} 한 일 비우기`}
                                  onClick={() => {
                                    playClickSound()
                                    patch({ roleDescription: '' })
                                  }}
                                >
                                  비우기
                                </ParticipantDescClearBtn>
                              )}
                            </ParticipantDescFooterRow>
                          )}
                        </RoleDescriptionWrap>

                        {editingParticipantPeriod?.key === key && (
                          <ParticipantPeriodEditor
                            role="region"
                            aria-label={`${country.name} 가담·이탈 시점 편집`}
                            onKeyDown={(keyEvent) => {
                              if (keyEvent.key === 'Escape') {
                                keyEvent.preventDefault()
                                keyEvent.stopPropagation()
                                setEditingParticipantPeriod(null)
                              } else if (
                                keyEvent.key === 'Enter' &&
                                !keyEvent.nativeEvent.isComposing
                              ) {
                                keyEvent.preventDefault()
                                const parsedJoin = parseCompactPoint(
                                  editingParticipantPeriod.joinText,
                                )
                                if (parsedJoin === 'invalid') {
                                  notify.error(
                                    '가담 시점 형식을 확인해 주세요 (예: 1917, 1917.4, 1917.4.6)',
                                  )
                                  return
                                }
                                const parsedWithdraw = parseCompactPoint(
                                  editingParticipantPeriod.withdrawText,
                                )
                                if (parsedWithdraw === 'invalid') {
                                  notify.error(
                                    '이탈 시점 형식을 확인해 주세요 (예: 1918, 1918.3)',
                                  )
                                  return
                                }
                                patch({
                                  join: parsedJoin,
                                  joinReason:
                                    editingParticipantPeriod.joinReason.trim() ||
                                    null,
                                  withdraw: parsedWithdraw,
                                  withdrawReason:
                                    editingParticipantPeriod.withdrawReason.trim() ||
                                    null,
                                })
                                setEditingParticipantPeriod(null)
                              }
                            }}
                          >
                            <ParticipantPeriodGrid>
                              <ParticipantPeriodField>
                                <span>가담 시점</span>
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingParticipantPeriod.joinText}
                                  placeholder="예: 1917.4"
                                  aria-label={`${country.name} 가담 시점`}
                                  onChange={(changeEvent) =>
                                    setEditingParticipantPeriod({
                                      ...editingParticipantPeriod,
                                      joinText: changeEvent.target.value,
                                    })
                                  }
                                />
                              </ParticipantPeriodField>
                              <ParticipantPeriodField>
                                <span>가담 경위 (선택)</span>
                                <input
                                  type="text"
                                  value={editingParticipantPeriod.joinReason}
                                  placeholder="예: 무제한 잠수함 작전"
                                  aria-label={`${country.name} 가담 경위`}
                                  onChange={(changeEvent) =>
                                    setEditingParticipantPeriod({
                                      ...editingParticipantPeriod,
                                      joinReason: changeEvent.target.value,
                                    })
                                  }
                                />
                              </ParticipantPeriodField>
                              <ParticipantPeriodField>
                                <span>이탈 시점</span>
                                <input
                                  type="text"
                                  value={editingParticipantPeriod.withdrawText}
                                  placeholder="예: 1918.3"
                                  aria-label={`${country.name} 이탈 시점`}
                                  onChange={(changeEvent) =>
                                    setEditingParticipantPeriod({
                                      ...editingParticipantPeriod,
                                      withdrawText: changeEvent.target.value,
                                    })
                                  }
                                />
                              </ParticipantPeriodField>
                              <ParticipantPeriodField>
                                <span>이탈 사유 (선택)</span>
                                <input
                                  type="text"
                                  value={
                                    editingParticipantPeriod.withdrawReason
                                  }
                                  placeholder="예: 브레스트-리토프스크 조약"
                                  aria-label={`${country.name} 이탈 사유`}
                                  onChange={(changeEvent) =>
                                    setEditingParticipantPeriod({
                                      ...editingParticipantPeriod,
                                      withdrawReason: changeEvent.target.value,
                                    })
                                  }
                                />
                              </ParticipantPeriodField>
                            </ParticipantPeriodGrid>
                            <ParticipantPeriodActions>
                              {Boolean(
                                participant.join ||
                                  participant.withdraw ||
                                  participant.joinReason?.trim() ||
                                  participant.withdrawReason?.trim(),
                              ) && (
                                <button
                                  type="button"
                                  data-clear
                                  onClick={() => {
                                    playClickSound()
                                    patch({
                                      join: null,
                                      joinReason: null,
                                      withdraw: null,
                                      withdrawReason: null,
                                    })
                                    setEditingParticipantPeriod(null)
                                  }}
                                >
                                  시점 비우기
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingParticipantPeriod(null)
                                }
                              >
                                취소
                              </button>
                              <button
                                type="button"
                                data-primary
                                onClick={() => {
                                  const parsedJoin = parseCompactPoint(
                                    editingParticipantPeriod.joinText,
                                  )
                                  if (parsedJoin === 'invalid') {
                                    notify.error(
                                      '가담 시점 형식을 확인해 주세요 (예: 1917, 1917.4, 1917.4.6)',
                                    )
                                    return
                                  }
                                  const parsedWithdraw = parseCompactPoint(
                                    editingParticipantPeriod.withdrawText,
                                  )
                                  if (parsedWithdraw === 'invalid') {
                                    notify.error(
                                      '이탈 시점 형식을 확인해 주세요 (예: 1918, 1918.3)',
                                    )
                                    return
                                  }
                                  playClickSound()
                                  patch({
                                    join: parsedJoin,
                                    joinReason:
                                      editingParticipantPeriod.joinReason.trim() ||
                                      null,
                                    withdraw: parsedWithdraw,
                                    withdrawReason:
                                      editingParticipantPeriod.withdrawReason.trim() ||
                                      null,
                                  })
                                  setEditingParticipantPeriod(null)
                                }}
                              >
                                적용
                              </button>
                            </ParticipantPeriodActions>
                          </ParticipantPeriodEditor>
                        )}
                      </ParticipantRow>
                    )
                  })}
                </ParticipantList>
              )}

              {historicalLifespanWarnings.map((item) => (
                <AlertBox
                  key={item.id}
                  variant="warning"
                  style={{ marginTop: 2 }}
                >
                  <strong>{item.name}</strong> {item.mismatch} 국가 소멸 전후
                  소급·연속 사건 등 정당한 경우라면 그대로 저장하세요.
                  {item.replacement && (
                    <LifespanReplaceBtn
                      type="button"
                      onClick={() =>
                        replaceParticipantAt(
                          item.index,
                          item.key,
                          item.replacement!,
                        )
                      }
                    >
                      {item.replacement.label}(으)로 교체
                    </LifespanReplaceBtn>
                  )}
                </AlertBox>
              ))}

              {participantsAside}

              {!isCountryMapStep && countryPalette}
            </CountryStudioStack>
          )}
          {!isStudioFineStep &&
            participantSidesSlot &&
            recordsSlot &&
            !onGoToStep4 &&
            relatedCountries.length > 0 && (
              <Step4SidesInductionBar
                role="region"
                aria-label="STEP 4 진영 구성 안내"
              >
                <Step4InductionTextGroup>
                  <Step4InductionPill $done={assignedParticipantSidesCount > 0}>
                    {assignedParticipantSidesCount > 0
                      ? `STEP 4 · 진영 ${assignedParticipantSidesCount}개국 반영`
                      : '다음 STEP 4'}
                  </Step4InductionPill>
                  <Step4InductionCopy>
                    {assignedParticipantSidesCount > 0
                      ? '아래 STEP 4에서 1편·2편 진영 이름과 승패, 세력·인물 구성을 다듬을 수 있습니다.'
                      : `참여국 ${relatedCountries.length}개국이 선택되었습니다. 아래 STEP 4에서 1편·2편 교전 진영과 승패를 설정해 보세요.`}
                  </Step4InductionCopy>
                </Step4InductionTextGroup>
                <Step4InductionJumpBtn
                  type="button"
                  onClick={() => {
                    playClickSound()
                    document
                      .getElementById('event-form-group-records')
                      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
                  }}
                >
                  <span>
                    {assignedParticipantSidesCount > 0
                      ? 'STEP 4 진영 보드 보기'
                      : 'STEP 4 진영 구성하기'}
                  </span>
                  <span aria-hidden="true">↓</span>
                </Step4InductionJumpBtn>
              </Step4SidesInductionBar>
            )}
          {layoutMode === 'split' &&
          !onGoToStep4 &&
          !recordsSlot &&
          !quickRecordTypesSlot ? (
            <SplitRecordsGuideBox
              role="note"
              aria-label="세부 분야 맞춤 기록 안내"
            >
              <SplitEditModeHint>
                진영 · 인물 · 조약 · 하위 사건 등 세부 기록은 사건 상세 화면에서 편집할 수 있습니다.
              </SplitEditModeHint>
            </SplitRecordsGuideBox>
          ) : null}
        </FormGroup>
  ) : null

  const hasQuickRecordGuide =
    !onGoToStep4 &&
    (wizardViewMode === 'step4-context' ||
      wizardViewMode === 'studio-step4-actors' ||
      layoutMode === 'split') &&
    (Boolean(quickRecordTypesSlot?.parentRecordsSlot) ||
      (quickRecordTypesSlot?.items.length ?? 0) > 0 ||
      Boolean(!recordsSlot && quickRecordTypesSlot))

  const recordsGroupTitleText = recordsSlot?.title
    ? participantSidesSlot
      ? `진영 구성 · ${recordsSlot.title}`
      : recordsSlot.title
    : '진영 구성 · 맞춤 기록'

  const recordsGroup =
    wizardViewMode !== 'step3-core' &&
    !onGoToStep4 &&
    (recordsSlot || hasQuickRecordGuide) ? (
      <FormGroup
        id="event-form-group-records"
        aria-labelledby="event-form-group-records-title"
        $done={Boolean(recordsSlot?.summary)}
      >
        <FormGroupTitle
          id="event-form-group-records-title"
          $step={groupStepNumber(3)}
          $done={Boolean(recordsSlot?.summary)}
        >
          {groupStepNumber(3) == null && (
            <FormGroupIcon $tone="#8b5cf6" aria-hidden="true">
              <FiFlag size={16} />
            </FormGroupIcon>
          )}
          <span>{recordsGroupTitleText}</span>
          {recordsSlot?.summary && (
            <FormGroupSummaryBadge aria-label="맞춤 기록 요약">
              {recordsSlot.summary}
            </FormGroupSummaryBadge>
          )}
        </FormGroupTitle>

        {recordsSlot?.content}

        {hasQuickRecordGuide ? (
          <SplitRecordsGuideBox
            role="note"
            aria-label="세부 분야 맞춤 기록 안내"
          >
            {!recordsSlot && quickRecordTypesSlot && (
              <SplitRecordsPreviewHeader aria-hidden="true">
                <div className="preview-title">
                  세부 성격을 선택하면 교전 진영·핵심 인물·조약·기관 등 맞춤 기록 칸이 열립니다
                </div>
              </SplitRecordsPreviewHeader>
            )}
            {quickRecordTypesSlot?.parentRecordsSlot && (
              <SplitQuickTypeRow
                role="group"
                aria-label="상위 사건 기록 이어받기"
              >
                <SplitQuickTypeChip
                  type="button"
                  aria-label="상위 사건 기록 불러오기"
                  onClick={() => {
                    playClickSound()
                    quickRecordTypesSlot.parentRecordsSlot?.onImport()
                  }}
                >
                  📥 상위 사건 ‘{quickRecordTypesSlot.parentRecordsSlot.parentTitle}’ 기록 불러오기 ({quickRecordTypesSlot.parentRecordsSlot.summaryLabel})
                </SplitQuickTypeChip>
              </SplitQuickTypeRow>
            )}
            {quickRecordTypesSlot && quickRecordTypesSlot.items.length > 0 && (
              <SplitQuickTypeRow
                role="group"
                aria-label={quickRecordTypesSlot.label ?? '세부 분야 빠른 열기'}
              >
                <SplitQuickTypeLabel>
                  {quickRecordTypesSlot.label ?? '빠른 열기'}
                </SplitQuickTypeLabel>
                {quickRecordTypesSlot.items.map((item) => (
                  <SplitQuickTypeChip
                    key={item.key}
                    type="button"
                    onClick={() => {
                      playClickSound()
                      quickRecordTypesSlot.onSelect(item.key)
                    }}
                  >
                    + {item.domainLabel ? `${item.domainLabel} › ${item.label}` : item.label}
                  </SplitQuickTypeChip>
                ))}
              </SplitQuickTypeRow>
            )}
          </SplitRecordsGuideBox>
        ) : null}
      </FormGroup>
    ) : null

  const contextSummaryParts: string[] = []
  if (parentEventSlot?.parent) contextSummaryParts.push('상위 1')
  if ((relatedEventsSlot?.items.length ?? 0) > 0) {
    contextSummaryParts.push(`연관 ${relatedEventsSlot?.items.length}`)
  }
  if (
    locationSlot?.location.trim() ||
    (locationSlot?.latitude != null && locationSlot?.longitude != null)
  ) {
    contextSummaryParts.push('위치')
  }
  if (keywords.length > 0) {
    contextSummaryParts.push(`키워드 ${keywords.length}`)
  }
  const contextSummaryText = contextSummaryParts.join(' · ')

  const contextGroup = (
      <FormGroup
        id="event-form-group-context"
        aria-labelledby="event-form-group-context-title"
        $done={Boolean(contextSummaryText)}
      >
        <FormGroupTitle
          id="event-form-group-context-title"
          $step={groupStepNumber(recordsGroup ? 4 : 3)}
          $done={Boolean(contextSummaryText)}
        >
          {groupStepNumber(recordsGroup ? 4 : 3) == null && (
            <FormGroupIcon $tone="#0d9488" aria-hidden="true">
              <FiMapPin size={16} />
            </FormGroupIcon>
          )}
          <span>맥락 · 부가 정보</span>
          <FormGroupRightCluster>
            {contextSummaryText && (
              <FormGroupSummaryBadge aria-label="맥락 및 부가 정보 요약">
                {contextSummaryText}
              </FormGroupSummaryBadge>
            )}
            {wizardViewMode === 'step4-context' && splitRatioControl}
          </FormGroupRightCluster>
        </FormGroupTitle>

        {/*
          사건 연결 — 정기 시리즈 · 상위 사건 · (이 사건) · 연관 사건을 한 계보 선 위에 둔다.
          줄마다 따로 노는 '검색 칸 + 버튼'이 아니라 이 사건이 어디에 속하고 무엇과 이어지는지의 사슬.
        */}
        <LinkTree aria-label="사건 연결 계보">
        {/* 정기 회의·행사 시리즈 */}
        {eventSeriesSlot && (
          <S.FormRow data-link="series">
            <S.FormLabel>
              정기 시리즈<OptionalTag>(선택)</OptionalTag>
            </S.FormLabel>
            <S.FormField>
              {eventSeriesSlot.series ? (
                <LinkedCard
                  $tone="series"
                  role="group"
                  aria-label="선택된 정기 시리즈"
                >
                  <LinkedIcon aria-hidden>
                    <FiRepeat size={15} />
                  </LinkedIcon>
                  <LinkedBody>
                    <LinkedTitle>{eventSeriesSlot.series.title}</LinkedTitle>
                    <LinkedMeta>
                      <LinkedKicker>정기 시리즈</LinkedKicker>
                      {[
                        eventSeriesSlot.series.organizationName,
                        eventSeriesSlot.series.cadenceLabel,
                      ]
                        .filter(Boolean)
                        .map((part) => (
                          <span key={part}>{part}</span>
                        ))}
                    </LinkedMeta>
                  </LinkedBody>
                  <LinkedActions>
                    <LinkedTextButton
                      type="button"
                      onClick={() => {
                        playClickSound()
                        eventSeriesSlot.onOpenPicker()
                      }}
                    >
                      변경
                    </LinkedTextButton>
                    <ParticipantRemove
                      type="button"
                      onClick={() => {
                        playClickSound()
                        eventSeriesSlot.onClear()
                      }}
                      aria-label={`정기 시리즈 '${eventSeriesSlot.series.title}' 해제`}
                    >
                      <FiX size={14} />
                    </ParticipantRemove>
                  </LinkedActions>
                  <LinkedSubRow>
                    <ParticipantRoleBarLabel>회차</ParticipantRoleBarLabel>
                    <EditionNumberInput
                      type="number"
                      min={1}
                      max={9999}
                      aria-label="정규 회차 번호"
                      value={eventSeriesSlot.seriesEdition}
                      onChange={(e) =>
                        eventSeriesSlot.onSeriesEditionChange(e.target.value)
                      }
                      placeholder="회차 숫자 (예: 43)"
                    />
                    <EditionLabelInput
                      type="text"
                      aria-label="회차 표기 오버라이드"
                      value={eventSeriesSlot.seriesEditionLabel}
                      onChange={(e) =>
                        eventSeriesSlot.onSeriesEditionLabelChange(
                          e.target.value,
                        )
                      }
                      placeholder="합동·특별 표기 (예: 제44·45차, 특별 정상회의)"
                    />
                  </LinkedSubRow>
                </LinkedCard>
              ) : (
                <LinkEmptyButton
                  type="button"
                  $tone="series"
                  onClick={() => {
                    playClickSound()
                    eventSeriesSlot.onOpenPicker()
                  }}
                >
                  <FiRepeat size={14} />
                  정기 시리즈·회차 연결{' '}
                  <AddButtonExample>(아세안·APEC·쿼드·총회 등)</AddButtonExample>
                </LinkEmptyButton>
              )}
            </S.FormField>
          </S.FormRow>
        )}

        {/* 상위 사건 — 단순 입력창 대신 시대 타임라인 흐름 속에 이 사건을 배치하는 경험 */}
        {parentEventSlot && (
          <S.FormRow data-link="parent">
            <S.FormLabel>
              상위 사건<OptionalTag>(선택)</OptionalTag>
            </S.FormLabel>
            <S.FormField>
              {parentEventSlot.parent ? (
                <ParentTimelineSelectedCard
                  role="group"
                  aria-label="선택된 상위 사건"
                >
                  <ParentTimelineTopBar>
                    <ParentTimelineTitleGroup>
                      <ParentTimelineIconBadge aria-hidden>
                        <FiClock size={15} />
                      </ParentTimelineIconBadge>
                      <ParentTimelineTitleTextWrap>
                        <ParentTimelineEyebrowRow>
                          <ParentTimelineKickerBadge>
                            상위 타임라인
                          </ParentTimelineKickerBadge>
                          {parentEventSlot.parentPeriod?.startDate && (
                            <ParentTimelineRangeText>
                              {parentEventSlot.parentPeriod.startDate.slice(0, 10)}
                              {parentEventSlot.parentPeriod.endDate &&
                              parentEventSlot.parentPeriod.endDate.slice(0, 10) !==
                                parentEventSlot.parentPeriod.startDate.slice(0, 10)
                                ? ` ~ ${parentEventSlot.parentPeriod.endDate.slice(0, 10)}`
                                : ''}
                            </ParentTimelineRangeText>
                          )}
                        </ParentTimelineEyebrowRow>
                        <ParentTimelineSelectedTitle>
                          {parentEventSlot.parent.title}
                        </ParentTimelineSelectedTitle>
                      </ParentTimelineTitleTextWrap>
                    </ParentTimelineTitleGroup>

                    <LinkedActions>
                      <LinkedTextButton
                        type="button"
                        onClick={() => {
                          playClickSound()
                          parentEventSlot.onOpenPicker()
                        }}
                      >
                        변경
                      </LinkedTextButton>
                      <ParticipantRemove
                        type="button"
                        onClick={() => {
                          playClickSound()
                          parentEventSlot.onClear()
                        }}
                        aria-label={`상위 사건 '${parentEventSlot.parent.title}' 해제`}
                      >
                        <FiX size={14} />
                      </ParticipantRemove>
                    </LinkedActions>
                  </ParentTimelineTopBar>

                  <ParentConnectedSpanBox
                    aria-hidden="true"
                    $warning={Boolean(parentPeriodTimeline?.isOutOfBounds)}
                  >
                    <ParentSpanEndpoint>
                      {parentEventSlot.parentPeriod?.startDate
                        ? parentEventSlot.parentPeriod.startDate.slice(0, 10)
                        : '시작'}
                    </ParentSpanEndpoint>
                    <ParentConnectedRail>
                      <ParentRailTick style={{ left: '25%' }} />
                      <ParentRailTick style={{ left: '50%' }} />
                      <ParentRailTick style={{ left: '75%' }} />
                      {parentPeriodTimeline ? (
                        <ParentConnectedHighlight
                          $warning={parentPeriodTimeline.isOutOfBounds}
                          style={{
                            left: `${parentPeriodTimeline.leftPct}%`,
                            width: `${parentPeriodTimeline.widthPct}%`,
                          }}
                        >
                          <ParentConnectedPulseNode
                            $warning={parentPeriodTimeline.isOutOfBounds}
                          />
                        </ParentConnectedHighlight>
                      ) : (
                        <ParentConnectedPendingNode />
                      )}
                    </ParentConnectedRail>
                    <ParentSpanEndpoint $alignRight>
                      {parentEventSlot.parentPeriod?.endDate
                        ? parentEventSlot.parentPeriod.endDate.slice(0, 10)
                        : parentEventSlot.parentPeriod?.startDate
                          ? parentEventSlot.parentPeriod.startDate.slice(0, 10)
                          : '종료'}
                    </ParentSpanEndpoint>
                  </ParentConnectedSpanBox>

                  <ParentTimelinePositionCaption aria-hidden="true">
                    {parentPeriodTimeline
                      ? `↳ 타임라인 ${parentPeriodTimeline.positionLabel} 지점에 현재 사건(${startDate.slice(0, 10)})이 배치됩니다`
                      : '↳ 아래 ‘이 사건’이 이 상위 타임라인 흐름의 하위 사건으로 기록됩니다'}
                  </ParentTimelinePositionCaption>

                  {((!startDate &&
                    Boolean(parentEventSlot.parentPeriod?.startDate)) ||
                    Boolean(
                      parentCountriesSlot && parentCountriesSlot.count > 0,
                    ) ||
                    Boolean(
                      locationSlot?.parentLocation &&
                        !locationSlot.location.trim() &&
                        locationSlot.latitude == null &&
                        locationSlot.longitude == null,
                    )) && (
                    <ParentTimelineInheritRow>
                      <ParticipantRoleBarLabel>이어받기</ParticipantRoleBarLabel>
                      <InheritChipGroup
                        role="group"
                        aria-label="상위 사건 정보 이어받기"
                      >
                        {!startDate &&
                          parentEventSlot.parentPeriod?.startDate && (
                            <InheritChip
                              type="button"
                              aria-label="상위 사건 카드에서 시작일 이어받기"
                              onClick={() => {
                                const parentStart =
                                  parentEventSlot.parentPeriod?.startDate
                                if (!parentStart) return
                                playClickSound()
                                const inferredPrecision: DatePickerPrecision =
                                  /^-?\d{1,6}-\d{2}-\d{2}/.test(parentStart)
                                    ? 'day'
                                    : /^-?\d{1,6}-\d{2}$/.test(parentStart)
                                      ? 'month'
                                      : 'year'
                                const normalizedStart =
                                  inferredPrecision === 'year'
                                    ? `${parentStart.replace(/-.*$/, '')}-01-01`
                                    : inferredPrecision === 'month'
                                      ? `${parentStart}-01`
                                      : parentStart.slice(0, 10)
                                setStartDate(normalizedStart)
                                setStartDatePrecision?.(inferredPrecision)
                                setStartTime('')
                                if (!endDate) {
                                  setEndFollowsStart(true)
                                  setEndDate(normalizedStart)
                                  setEndDatePrecision?.(inferredPrecision)
                                  setEndTime('')
                                }
                              }}
                            >
                              + 시작일 맞춤
                            </InheritChip>
                          )}
                        {parentCountriesSlot &&
                          parentCountriesSlot.count > 0 && (
                            <InheritChip
                              type="button"
                              aria-label="상위 사건 카드에서 참여국 이어받기"
                              onClick={() => {
                                playClickSound()
                                parentCountriesSlot.onImport()
                              }}
                            >
                              + 참여국 {parentCountriesSlot.count}곳 불러오기
                            </InheritChip>
                          )}
                        {locationSlot?.parentLocation &&
                          !locationSlot.location.trim() &&
                          locationSlot.latitude == null &&
                          locationSlot.longitude == null && (
                            <InheritChip
                              type="button"
                              aria-label="상위 사건 카드에서 위치 이어받기"
                              onClick={() => {
                                const parentLoc = locationSlot.parentLocation
                                if (!parentLoc) return
                                playClickSound()
                                locationSlot.setLocation(parentLoc.location)
                                if (
                                  parentLoc.latitude != null &&
                                  parentLoc.longitude != null
                                ) {
                                  locationSlot.onSelectCoordinates?.(
                                    parentLoc.latitude,
                                    parentLoc.longitude,
                                  )
                                }
                                if (parentLoc.note) {
                                  locationSlot.setLocationNote?.(parentLoc.note)
                                }
                              }}
                            >
                              + 위치 불러오기
                              {locationSlot.parentLocation.location
                                ? ` (${locationSlot.parentLocation.location})`
                                : ''}
                            </InheritChip>
                          )}
                      </InheritChipGroup>
                    </ParentTimelineInheritRow>
                  )}
                </ParentTimelineSelectedCard>
              ) : (
                <ParentTimelineExplorer>
                  <ParentTimelineSearchBarRow>
                    {parentEventSlot.quickSearch && (
                      <CountryQuickSearchAnchor
                        onBlur={(blurEvent) => {
                          if (
                            !blurEvent.currentTarget.contains(
                              blurEvent.relatedTarget as Node | null,
                            )
                          ) {
                            setIsParentQuickDismissed(true)
                          }
                        }}
                      >
                        <LinkSearchIcon aria-hidden>
                          <FiClock size={14} />
                        </LinkSearchIcon>
                        <ParentTimelineSearchInput
                          type="search"
                          aria-label="상위 사건 빠른 검색"
                          placeholder="어느 시대·전쟁·큰 흐름 속의 사건인가요? (예: 임진왜란, 제2차 세계 대전)"
                          value={parentEventSlot.quickSearch.query}
                          onFocus={() => setIsParentQuickDismissed(false)}
                          onChange={(changeEvent) => {
                            parentEventSlot.quickSearch?.onQueryChange(
                              changeEvent.target.value,
                            )
                            setActiveParentResultIndex(0)
                            setIsParentQuickDismissed(false)
                          }}
                          onKeyDown={(keyEvent) => {
                            const matches =
                              parentEventSlot.quickSearch?.candidates ?? []
                            if (keyEvent.key === 'ArrowDown') {
                              if (matches.length > 0) {
                                keyEvent.preventDefault()
                                setIsParentQuickDismissed(false)
                                setActiveParentResultIndex(
                                  (prev) => (prev + 1) % matches.length,
                                )
                              }
                            } else if (keyEvent.key === 'ArrowUp') {
                              if (matches.length > 0) {
                                keyEvent.preventDefault()
                                setIsParentQuickDismissed(false)
                                setActiveParentResultIndex(
                                  (prev) =>
                                    (prev - 1 + matches.length) % matches.length,
                                )
                              }
                            } else if (keyEvent.key === 'Enter') {
                              if (matches.length > 0) {
                                keyEvent.preventDefault()
                                const target =
                                  matches[
                                    Math.min(
                                      activeParentResultIndex,
                                      matches.length - 1,
                                    )
                                  ] ?? matches[0]
                                playClickSound()
                                parentEventSlot.quickSearch?.onSelectCandidate?.(
                                  target,
                                )
                                setActiveParentResultIndex(0)
                              }
                            } else if (
                              keyEvent.key === 'Escape' &&
                              parentEventSlot.quickSearch?.query
                            ) {
                              keyEvent.preventDefault()
                              parentEventSlot.quickSearch.onQueryChange('')
                              setActiveParentResultIndex(0)
                            }
                          }}
                        />
                        {parentEventSlot.quickSearch.query.trim() &&
                          !isParentQuickDismissed && (
                            <CountryQuickResultBox
                              role="region"
                              aria-label="상위 사건 빠른 검색 결과"
                            >
                              {parentEventSlot.quickSearch.candidates.length > 0 ? (
                                parentEventSlot.quickSearch.candidates.map(
                                  (candidate, candidateIdx) => {
                                    const span = parseTimelineEndpoints(
                                      candidate.dateLabel,
                                    )
                                    return (
                                      <ParentTimelineQuickResultBtn
                                        key={candidate.id}
                                        type="button"
                                        $active={
                                          candidateIdx === activeParentResultIndex
                                        }
                                        onMouseEnter={() =>
                                          setActiveParentResultIndex(candidateIdx)
                                        }
                                        onClick={() => {
                                          playClickSound()
                                          parentEventSlot.quickSearch?.onSelectCandidate?.(
                                            candidate,
                                          )
                                          setActiveParentResultIndex(0)
                                        }}
                                      >
                                        <ParentResultSpanPill aria-hidden="true">
                                          <span>{span.start}</span>
                                          <ParentResultSpanLine />
                                          {span.end && <span>{span.end}</span>}
                                        </ParentResultSpanPill>
                                        <ParentResultTitle>
                                          {candidate.title}
                                        </ParentResultTitle>
                                        <ParentResultConnectTag aria-hidden="true">
                                          타임라인 연결 →
                                        </ParentResultConnectTag>
                                      </ParentTimelineQuickResultBtn>
                                    )
                                  },
                                )
                              ) : (
                                <CountryQuickEmpty>
                                  {parentEventSlot.quickSearch.isSearching
                                    ? '타임라인 흐름을 검색하는 중…'
                                    : `‘${parentEventSlot.quickSearch.query.trim()}’에 맞는 상위 타임라인 사건이 없습니다.`}
                                </CountryQuickEmpty>
                              )}
                            </CountryQuickResultBox>
                          )}
                      </CountryQuickSearchAnchor>
                    )}
                    <LinkPickButton
                      type="button"
                      onClick={() => {
                        playClickSound()
                        parentEventSlot.onOpenPicker()
                      }}
                    >
                      <FiClock size={14} />
                      타임라인 목록에서 선택
                    </LinkPickButton>
                  </ParentTimelineSearchBarRow>

                  {(() => {
                    const selectParentCandidate =
                      parentEventSlot.onSelectCandidate ??
                      parentEventSlot.quickSearch?.onSelectCandidate
                    const parentSuggestions =
                      parentEventSlot.contemporarySuggestions ?? []
                    if (!selectParentCandidate || parentSuggestions.length === 0) {
                      return null
                    }
                    const visibleParentSuggestions = isParentSuggestionsExpanded
                      ? parentSuggestions.slice(0, 6)
                      : parentSuggestions.slice(0, 2)
                    const hiddenParentCount = Math.max(
                      0,
                      Math.min(6, parentSuggestions.length) -
                        visibleParentSuggestions.length,
                    )
                    return (
                      <ParentTimelineSuggestionsWrap aria-label="동시대 추천 상위 사건">
                        <ParentTimelineSuggestionsTop>
                          <ParentTimelineSuggestionsLabel>
                            이 시기를 품는 사건
                          </ParentTimelineSuggestionsLabel>
                          {hiddenParentCount > 0 && (
                            <RecentMoreChip
                              type="button"
                              aria-label={`동시대 추천 상위 사건 ${hiddenParentCount}건 더 보기`}
                              onClick={() =>
                                setIsParentSuggestionsExpanded(true)
                              }
                            >
                              +{hiddenParentCount} 더보기
                            </RecentMoreChip>
                          )}
                          {isParentSuggestionsExpanded &&
                            parentSuggestions.length > 2 && (
                              <RecentMoreChip
                                type="button"
                                aria-label="동시대 추천 상위 사건 접기"
                                onClick={() =>
                                  setIsParentSuggestionsExpanded(false)
                                }
                              >
                                접기
                              </RecentMoreChip>
                            )}
                        </ParentTimelineSuggestionsTop>

                        <ParentTimelineSuggestionGrid>
                          {visibleParentSuggestions.map((candidate) => {
                            const span = parseTimelineEndpoints(
                              candidate.dateLabel,
                            )
                            const fullLabel = `+ ${candidate.title}${
                              candidate.dateLabel
                                ? ` (${candidate.dateLabel})`
                                : ''
                            }`
                            const dotPct = yearPositionPct(
                              {
                                startYear: candidate.startYear ?? null,
                                endYear: candidate.endYear ?? null,
                              },
                              heroStartYear,
                            )
                            return (
                              <ParentTimelineSuggestionCard
                                key={candidate.id}
                                type="button"
                                aria-label={fullLabel}
                                title={`${candidate.title}${candidate.dateLabel ? ` (${candidate.dateLabel})` : ''} 타임라인 아래에 연결`}
                                onClick={() => {
                                  playClickSound()
                                  selectParentCandidate(candidate)
                                }}
                              >
                                <ParentSuggestionTrackRow aria-hidden="true">
                                  <span className="year">{span.start}</span>
                                  <span className="rail">
                                    {dotPct != null && (
                                      <i className="dot" style={{ left: `${dotPct}%` }} />
                                    )}
                                  </span>
                                  {span.end && (
                                    <span className="year">{span.end}</span>
                                  )}
                                </ParentSuggestionTrackRow>
                                <ParentSuggestionBottomRow aria-hidden="true">
                                  <strong>{candidate.title}</strong>
                                  <span className="action">+ 연결</span>
                                </ParentSuggestionBottomRow>
                              </ParentTimelineSuggestionCard>
                            )
                          })}
                        </ParentTimelineSuggestionGrid>
                      </ParentTimelineSuggestionsWrap>
                    )
                  })()}
                </ParentTimelineExplorer>
              )}
            </S.FormField>
          </S.FormRow>
        )}

        {/* 이 사건 — 계보 선의 가운데 마디. 위로는 속한 흐름, 아래로는 이어진 사건 */}
        {(parentEventSlot || relatedEventsSlot) && (
          <ThisEventNode aria-label="이 사건">
            <strong>{title.trim() || '사건명 미입력'}</strong>
            <span>{['이 사건', heroPeriodLabel].filter(Boolean).join(' · ')}</span>
          </ThisEventNode>
        )}

        {/* 연관 사건 */}
        {relatedEventsSlot && (
          <S.FormRow data-link="related">
            <S.FormLabel>
              연관 사건<OptionalTag>(선택)</OptionalTag>
            </S.FormLabel>
            <S.FormField>
              {relatedEventsSlot.items.length > 0 && (
                <>
                  {(() => {
                    const causeItems = relatedEventsSlot.items.filter(
                      (item) => getModalCausalLane(item) === 'cause',
                    )
                    const effectItems = relatedEventsSlot.items.filter(
                      (item) => getModalCausalLane(item) === 'effect',
                    )
                    const concurrentItems = relatedEventsSlot.items.filter(
                      (item) => getModalCausalLane(item) === 'concurrent',
                    )
                    return (
                      <ModalCausalFlowBoard
                        role="region"
                        aria-label="연관 사건 인과 흐름도"
                      >
                        <ModalCausalGrid>
                          <ModalCausalLaneBox
                            data-modal-causal-lane="cause"
                            $dragOver={dragOverCausalLane === 'cause'}
                            onDragOver={(dragEvent) => {
                              dragEvent.preventDefault()
                              if (dragOverCausalLane !== 'cause') {
                                setDragOverCausalLane('cause')
                              }
                            }}
                            onDragLeave={(dragEvent) => {
                              if (
                                !dragEvent.currentTarget.contains(
                                  dragEvent.relatedTarget as Node | null,
                                )
                              ) {
                                setDragOverCausalLane((current) =>
                                  current === 'cause' ? null : current,
                                )
                              }
                            }}
                            onDrop={(dragEvent) =>
                              handleRelatedDropToLane(dragEvent, 'cause')
                            }
                          >
                            <ModalCausalLaneHead>
                              <span>← 원인 · 배경</span>
                              <ModalCausalLaneCount>
                                {causeItems.length}
                              </ModalCausalLaneCount>
                            </ModalCausalLaneHead>
                            {causeItems.length === 0 ? (
                              <ModalCausalEmpty>
                                사건을 끌어 놓아 원인 지정
                              </ModalCausalEmpty>
                            ) : (
                              <ModalCausalPillWrap>
                                {causeItems.map((causeItem) => (
                                  <ModalCausalPill
                                    key={causeItem.relatedEventId}
                                    draggable
                                    title="드래그하여 결과·동시대로 전환"
                                    onDragStart={(dragEvent) => {
                                      setDraggingRelatedId(
                                        causeItem.relatedEventId,
                                      )
                                      dragEvent.dataTransfer?.setData(
                                        'text/plain',
                                        `related-event:${causeItem.relatedEventId}`,
                                      )
                                    }}
                                    onDragEnd={() => {
                                      setDraggingRelatedId(null)
                                      setDragOverCausalLane(null)
                                    }}
                                  >
                                    <ModalCausalPillText>
                                      {causeItem.title}
                                    </ModalCausalPillText>
                                    <ModalCausalPillRemove
                                      type="button"
                                      aria-label={`${causeItem.title} 인과 흐름도에서 연결 해제`}
                                      onClick={() => {
                                        playClickSound()
                                        relatedEventsSlot.onChange(
                                          relatedEventsSlot.items.filter(
                                            (row) =>
                                              row.relatedEventId !==
                                              causeItem.relatedEventId,
                                          ),
                                        )
                                      }}
                                    >
                                      <FiX size={11} />
                                    </ModalCausalPillRemove>
                                  </ModalCausalPill>
                                ))}
                              </ModalCausalPillWrap>
                            )}
                          </ModalCausalLaneBox>

                          <ModalCausalArrow aria-hidden>
                            <FiArrowRight size={14} />
                          </ModalCausalArrow>

                          <ModalCausalLaneBox
                            data-modal-causal-lane="effect"
                            $dragOver={dragOverCausalLane === 'effect'}
                            onDragOver={(dragEvent) => {
                              dragEvent.preventDefault()
                              if (dragOverCausalLane !== 'effect') {
                                setDragOverCausalLane('effect')
                              }
                            }}
                            onDragLeave={(dragEvent) => {
                              if (
                                !dragEvent.currentTarget.contains(
                                  dragEvent.relatedTarget as Node | null,
                                )
                              ) {
                                setDragOverCausalLane((current) =>
                                  current === 'effect' ? null : current,
                                )
                              }
                            }}
                            onDrop={(dragEvent) =>
                              handleRelatedDropToLane(dragEvent, 'effect')
                            }
                          >
                            <ModalCausalLaneHead>
                              <span>결과 · 파생 →</span>
                              <ModalCausalLaneCount>
                                {effectItems.length}
                              </ModalCausalLaneCount>
                            </ModalCausalLaneHead>
                            {effectItems.length === 0 ? (
                              <ModalCausalEmpty>
                                사건을 끌어 놓아 결과 지정
                              </ModalCausalEmpty>
                            ) : (
                              <ModalCausalPillWrap>
                                {effectItems.map((effectItem) => (
                                  <ModalCausalPill
                                    key={effectItem.relatedEventId}
                                    draggable
                                    title="드래그하여 원인·동시대로 전환"
                                    onDragStart={(dragEvent) => {
                                      setDraggingRelatedId(
                                        effectItem.relatedEventId,
                                      )
                                      dragEvent.dataTransfer?.setData(
                                        'text/plain',
                                        `related-event:${effectItem.relatedEventId}`,
                                      )
                                    }}
                                    onDragEnd={() => {
                                      setDraggingRelatedId(null)
                                      setDragOverCausalLane(null)
                                    }}
                                  >
                                    <ModalCausalPillText>
                                      {effectItem.title}
                                    </ModalCausalPillText>
                                    <ModalCausalPillRemove
                                      type="button"
                                      aria-label={`${effectItem.title} 인과 흐름도에서 연결 해제`}
                                      onClick={() => {
                                        playClickSound()
                                        relatedEventsSlot.onChange(
                                          relatedEventsSlot.items.filter(
                                            (row) =>
                                              row.relatedEventId !==
                                              effectItem.relatedEventId,
                                          ),
                                        )
                                      }}
                                    >
                                      <FiX size={11} />
                                    </ModalCausalPillRemove>
                                  </ModalCausalPill>
                                ))}
                              </ModalCausalPillWrap>
                            )}
                          </ModalCausalLaneBox>
                        </ModalCausalGrid>

                        {(concurrentItems.length > 0 ||
                          draggingRelatedId !== null) && (
                          <ModalCausalConcurrentRow
                            data-modal-causal-lane="concurrent"
                            $dragOver={dragOverCausalLane === 'concurrent'}
                            onDragOver={(dragEvent) => {
                              dragEvent.preventDefault()
                              if (dragOverCausalLane !== 'concurrent') {
                                setDragOverCausalLane('concurrent')
                              }
                            }}
                            onDragLeave={(dragEvent) => {
                              if (
                                !dragEvent.currentTarget.contains(
                                  dragEvent.relatedTarget as Node | null,
                                )
                              ) {
                                setDragOverCausalLane((current) =>
                                  current === 'concurrent' ? null : current,
                                )
                              }
                            }}
                            onDrop={(dragEvent) =>
                              handleRelatedDropToLane(dragEvent, 'concurrent')
                            }
                          >
                            <ModalCausalConcurrentLabel>
                              ↔ 동시대 · 관련 ({concurrentItems.length})
                            </ModalCausalConcurrentLabel>
                            {concurrentItems.length === 0 ? (
                              <ModalCausalEmpty>
                                여기에 놓으면 동시대 관계로 전환
                              </ModalCausalEmpty>
                            ) : (
                              concurrentItems.map((concItem) => (
                                <ModalCausalPill
                                  key={concItem.relatedEventId}
                                  draggable
                                  title="드래그하여 원인·결과로 전환"
                                  onDragStart={(dragEvent) => {
                                    setDraggingRelatedId(
                                      concItem.relatedEventId,
                                    )
                                    dragEvent.dataTransfer?.setData(
                                      'text/plain',
                                      `related-event:${concItem.relatedEventId}`,
                                    )
                                  }}
                                  onDragEnd={() => {
                                    setDraggingRelatedId(null)
                                    setDragOverCausalLane(null)
                                  }}
                                >
                                  <ModalCausalPillText>
                                    {concItem.title}
                                  </ModalCausalPillText>
                                  <ModalCausalPillRemove
                                    type="button"
                                    aria-label={`${concItem.title} 인과 흐름도에서 연결 해제`}
                                    onClick={() => {
                                      playClickSound()
                                      relatedEventsSlot.onChange(
                                        relatedEventsSlot.items.filter(
                                          (row) =>
                                            row.relatedEventId !==
                                            concItem.relatedEventId,
                                        ),
                                      )
                                    }}
                                  >
                                    <FiX size={11} />
                                  </ModalCausalPillRemove>
                                </ModalCausalPill>
                              ))
                            )}
                          </ModalCausalConcurrentRow>
                        )}
                      </ModalCausalFlowBoard>
                    )
                  })()}
                  <RelatedList>
                    {relatedEventsSlot.items.map((item, index) => {
                      const roleKey = toRelationRoleKey(
                        item.relationType,
                        item.direction,
                      )
                      const patchItem = (next: Partial<EventRelatedDraft>) =>
                        relatedEventsSlot.onChange(
                          relatedEventsSlot.items.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, ...next } : row,
                          ),
                        )
                      const coreRelationPills: ReadonlyArray<{
                        key: EventRelationRoleKey
                        shortLabel: string
                        fullLabel: string
                      }> = [
                        {
                          key: 'LED_TO:incoming',
                          shortLabel: '계기(원인)',
                          fullLabel: '계기가 된 사건 (상대 → 이 사건)',
                        },
                        {
                          key: 'INFLUENCED:incoming',
                          shortLabel: '배경',
                          fullLabel: '배경이 된 사건 (상대 → 이 사건)',
                        },
                        {
                          key: 'LED_TO:outgoing',
                          shortLabel: '파생(결과)',
                          fullLabel: '이 사건으로 일어난 사건 (이 사건 → 상대)',
                        },
                        {
                          key: 'CONCURRENT:outgoing',
                          shortLabel: '동시대',
                          fullLabel: '같은 국면의 사건 (동시 진행)',
                        },
                      ]
                      const isCoreRelation = coreRelationPills.some(
                        (pill) => pill.key === roleKey,
                      )
                      const causalLane = getModalCausalLane(item)
                      const causalDirectionBadgeLabel =
                        causalLane === 'cause'
                          ? '← 선행·원인'
                          : causalLane === 'effect'
                            ? '후속·결과 →'
                            : '↔ 동시대'
                      const memoPlaceholder =
                        causalLane === 'cause'
                          ? '이 선행 사건이 어떻게 계기·배경이 되었는지 메모를 남겨 주세요 (선택 · 줄바꿈 가능)'
                          : causalLane === 'effect'
                            ? '이 사건이 어떤 결과·파생 사건으로 이어졌는지 메모를 남겨 주세요 (선택 · 줄바꿈 가능)'
                            : '두 사건이 같은 시기에 어떻게 맞물려 전개되었는지 메모를 남겨 주세요 (선택 · 줄바꿈 가능)'
                      const hasRelatedDescription = Boolean(
                        (item.description ?? '').trim(),
                      )
                      return (
                        <ParticipantRow
                          key={item.relatedEventId}
                          $causalLane={causalLane}
                          $flat
                          draggable
                          onDragStart={(dragEvent) => {
                            setDraggingRelatedId(item.relatedEventId)
                            dragEvent.dataTransfer?.setData(
                              'text/plain',
                              `related-event:${item.relatedEventId}`,
                            )
                          }}
                          onDragEnd={() => {
                            setDraggingRelatedId(null)
                            setDragOverCausalLane(null)
                          }}
                        >
                          <ParticipantHeaderRow>
                            <ParticipantNameWrap>
                              <ParticipantDragHandle
                                aria-hidden
                                title="위 인과 흐름도로 드래그하여 원인·결과 전환"
                              >
                                ⠿
                              </ParticipantDragHandle>
                              <RelatedDirectionBadge $lane={causalLane}>
                                {causalDirectionBadgeLabel}
                              </RelatedDirectionBadge>
                              <ParticipantName>{item.title}</ParticipantName>
                              {item.dateLabel && (
                                <RelatedEventDateMeta>
                                  {item.dateLabel}
                                </RelatedEventDateMeta>
                              )}
                            </ParticipantNameWrap>
                            <ParticipantHeaderRight>
                              <ParticipantActions>
                                <ParticipantRemove
                                  type="button"
                                  aria-label={`${item.title} 연관 해제`}
                                  onClick={() => {
                                    playClickSound()
                                    relatedEventsSlot.onChange(
                                      relatedEventsSlot.items.filter(
                                        (row) =>
                                          row.relatedEventId !==
                                          item.relatedEventId,
                                      ),
                                    )
                                  }}
                                >
                                  <FiX size={14} />
                                </ParticipantRemove>
                              </ParticipantActions>
                            </ParticipantHeaderRight>
                          </ParticipantHeaderRow>
                          <ParticipantRoleBar>
                            <RelatedSubLabel>관계</RelatedSubLabel>
                            <ParticipantRoleChipGroup
                              role="group"
                              aria-label={`${item.title} 빠른 관계 선택`}
                            >
                              {coreRelationPills.map((pill) => {
                                const isActive = roleKey === pill.key
                                return (
                                  <ParticipantRoleChipBtn
                                    key={pill.key}
                                    type="button"
                                    aria-pressed={isActive}
                                    aria-label={`${item.title} 관계 ${pill.shortLabel} 선택`}
                                    title={pill.fullLabel}
                                    $active={isActive}
                                    onClick={() => {
                                      playClickSound()
                                      const parsed = parseRelationRoleKey(
                                        pill.key,
                                      )
                                      patchItem({
                                        relationType: parsed.relationType,
                                        direction: parsed.direction,
                                      })
                                    }}
                                  >
                                    {pill.shortLabel}
                                  </ParticipantRoleChipBtn>
                                )
                              })}
                              <RoleSelect
                                value={roleKey}
                                aria-label={`${item.title} 관계 역할`}
                                $highlighted={!isCoreRelation}
                                onChange={(changeEvent) => {
                                  const parsed = parseRelationRoleKey(
                                    changeEvent.target
                                      .value as EventRelationRoleKey,
                                  )
                                  patchItem({
                                    relationType: parsed.relationType,
                                    direction: parsed.direction,
                                  })
                                }}
                              >
                                {EVENT_RELATION_ROLE_OPTIONS.map((option) => (
                                  <option key={option.key} value={option.key}>
                                    {option.label}
                                  </option>
                                ))}
                              </RoleSelect>
                            </ParticipantRoleChipGroup>
                          </ParticipantRoleBar>
                          <RelatedMemoRow>
                            <RelatedSubLabel as="label" htmlFor={`related-memo-${item.relatedEventId}`}>
                              메모
                            </RelatedSubLabel>
                            <RelatedMemoTextarea
                              id={`related-memo-${item.relatedEventId}`}
                              rows={Math.max(
                                2,
                                Math.min(
                                  5,
                                  (item.description ?? '').split('\n').length,
                                ),
                              )}
                              value={item.description ?? ''}
                              aria-label={`${item.title} 관계 설명`}
                              placeholder={memoPlaceholder}
                              onChange={(changeEvent) =>
                                patchItem({
                                  description: changeEvent.target.value,
                                })
                              }
                            />
                            {hasRelatedDescription && (
                              <ParticipantDescClearBtn
                                type="button"
                                aria-label={`${item.title} 관계 설명 비우기`}
                                onClick={() => {
                                  playClickSound()
                                  patchItem({ description: '' })
                                }}
                              >
                                비우기
                              </ParticipantDescClearBtn>
                            )}
                          </RelatedMemoRow>
                        </ParticipantRow>
                      )
                  })}
                  </RelatedList>
                </>
              )}
              <CountryQuickSearchRow>
                {relatedEventsSlot.quickSearch && (
                  <CountryQuickSearchAnchor
                    onBlur={(blurEvent) => {
                      if (
                        !blurEvent.currentTarget.contains(
                          blurEvent.relatedTarget as Node | null,
                        )
                      ) {
                        setIsRelatedQuickDismissed(true)
                      }
                    }}
                  >
                    <LinkSearchIcon aria-hidden>
                      <FiLink2 size={14} />
                    </LinkSearchIcon>
                    <LinkSearchInput
                      type="search"
                      aria-label="연관 사건 빠른 검색"
                      placeholder="사건명으로 빠른 검색하여 추가"
                      value={relatedEventsSlot.quickSearch.query}
                      onFocus={() => setIsRelatedQuickDismissed(false)}
                      onChange={(changeEvent) => {
                        relatedEventsSlot.quickSearch?.onQueryChange(
                          changeEvent.target.value,
                        )
                        setActiveRelatedResultIndex(0)
                        setIsRelatedQuickDismissed(false)
                      }}
                      onKeyDown={(keyEvent) => {
                        const matches =
                          relatedEventsSlot.quickSearch?.candidates ?? []
                        if (keyEvent.key === 'ArrowDown') {
                          if (matches.length > 0) {
                            keyEvent.preventDefault()
                            setIsRelatedQuickDismissed(false)
                            setActiveRelatedResultIndex(
                              (prev) => (prev + 1) % matches.length,
                            )
                          }
                        } else if (keyEvent.key === 'ArrowUp') {
                          if (matches.length > 0) {
                            keyEvent.preventDefault()
                            setIsRelatedQuickDismissed(false)
                            setActiveRelatedResultIndex(
                              (prev) =>
                                (prev - 1 + matches.length) % matches.length,
                            )
                          }
                        } else if (keyEvent.key === 'Enter') {
                          if (matches.length > 0) {
                            keyEvent.preventDefault()
                            const target =
                              matches[
                                Math.min(
                                  activeRelatedResultIndex,
                                  matches.length - 1,
                                )
                              ] ?? matches[0]
                            addRelatedEventCandidate(target)
                          }
                        } else if (
                          keyEvent.key === 'Escape' &&
                          relatedEventsSlot.quickSearch?.query
                        ) {
                          keyEvent.preventDefault()
                          relatedEventsSlot.quickSearch.onQueryChange('')
                          setActiveRelatedResultIndex(0)
                        }
                      }}
                    />
                    {relatedEventsSlot.quickSearch.query.trim() &&
                      !isRelatedQuickDismissed && (
                        <CountryQuickResultBox
                          role="region"
                          aria-label="연관 사건 빠른 검색 결과"
                        >
                        {relatedEventsSlot.quickSearch.candidates.length > 0 ? (
                          relatedEventsSlot.quickSearch.candidates.map(
                            (candidate, candidateIdx) => (
                              <CountryQuickResultButton
                                key={candidate.id}
                                type="button"
                                $active={
                                  candidateIdx === activeRelatedResultIndex
                                }
                                onMouseEnter={() =>
                                  setActiveRelatedResultIndex(candidateIdx)
                                }
                                onClick={() =>
                                  addRelatedEventCandidate(candidate)
                                }
                              >
                                <CountryQuickResultName>
                                  + {candidate.title}
                                </CountryQuickResultName>
                                {candidate.dateLabel && (
                                  <CountryQuickResultMeta>
                                    <span>{candidate.dateLabel}</span>
                                  </CountryQuickResultMeta>
                                )}
                              </CountryQuickResultButton>
                            ),
                          )
                        ) : (
                          <CountryQuickEmpty>
                            {relatedEventsSlot.quickSearch.isSearching
                              ? '검색 중…'
                              : `‘${relatedEventsSlot.quickSearch.query.trim()}’에 맞는 사건이 없습니다.`}
                          </CountryQuickEmpty>
                        )}
                      </CountryQuickResultBox>
                    )}
                  </CountryQuickSearchAnchor>
                )}
                <LinkPickButton
                  type="button"
                  onClick={() => {
                    playClickSound()
                    relatedEventsSlot.onOpenPicker()
                  }}
                >
                  <FiPlus size={15} />
                  {relatedEventsSlot.items.length > 0
                    ? '사건 더 추가'
                    : '사건 찾아서 추가'}
                </LinkPickButton>
                {(() => {
                  const hasLastSavedChip = Boolean(
                    relatedEventsSlot.lastSavedEvent &&
                      !relatedEventsSlot.items.some(
                        (item) =>
                          item.relatedEventId ===
                          relatedEventsSlot.lastSavedEvent?.id,
                      ) &&
                      parentEventSlot?.parent?.id !==
                        relatedEventsSlot.lastSavedEvent?.id,
                  )
                  const relatedSuggestions = (
                    relatedEventsSlot.contemporarySuggestions ?? []
                  ).filter(
                    (candidate) =>
                      candidate.id !== parentEventSlot?.parent?.id &&
                      candidate.id !== relatedEventsSlot.lastSavedEvent?.id &&
                      !relatedEventsSlot.items.some(
                        (item) => item.relatedEventId === candidate.id,
                      ),
                  )
                  if (!hasLastSavedChip && relatedSuggestions.length === 0) {
                    return null
                  }
                  const defaultVisibleLimit =
                    relatedEventsSlot.items.length >= 2
                      ? 0
                      : hasLastSavedChip
                        ? 1
                        : 2
                  const visibleRelatedSuggestions = isRelatedSuggestionsExpanded
                    ? relatedSuggestions.slice(0, 6)
                    : relatedSuggestions.slice(0, defaultVisibleLimit)
                  const hiddenRelatedCount = Math.max(
                    0,
                    Math.min(6, relatedSuggestions.length) -
                      visibleRelatedSuggestions.length,
                  )
                  return (
                    <SuggestedLinksInlineWrap>
                      {hasLastSavedChip && relatedEventsSlot.lastSavedEvent && (
                        <RecentParticipantBar
                          $inline
                          aria-label="방금 등록한 사건 연결"
                        >
                          <RecentParticipantLabel>
                            연속 연결
                          </RecentParticipantLabel>
                          <RecentParticipantChip
                            type="button"
                            title={`방금 등록한 '${relatedEventsSlot.lastSavedEvent.title}' 계기 사건으로 연결`}
                            onClick={() =>
                              addRelatedEventCandidate(
                                relatedEventsSlot.lastSavedEvent!,
                                {
                                  relationType: 'LED_TO',
                                  direction: 'incoming',
                                },
                              )
                            }
                          >
                            + 방금 등록한 &lsquo;
                            {relatedEventsSlot.lastSavedEvent.title}&rsquo; 계기
                            사건으로 연결
                          </RecentParticipantChip>
                        </RecentParticipantBar>
                      )}
                      {relatedSuggestions.length > 0 && (
                        <RecentParticipantBar
                          $inline
                          aria-label="동시대 추천 연관 사건"
                        >
                          {visibleRelatedSuggestions.length > 0 && (
                            <RecentParticipantLabel>
                              동시대
                            </RecentParticipantLabel>
                          )}
                          {visibleRelatedSuggestions.map((candidate) => (
                            <RecentParticipantChip
                              key={candidate.id}
                              type="button"
                              title={`${candidate.title}${candidate.dateLabel ? ` (${candidate.dateLabel})` : ''}`}
                              onClick={() =>
                                addRelatedEventCandidate(candidate)
                              }
                            >
                              <ChipName>+ {candidate.title}</ChipName>
                              {candidate.dateLabel && (
                                <ChipDate>{` (${candidate.dateLabel})`}</ChipDate>
                              )}
                            </RecentParticipantChip>
                          ))}
                          {hiddenRelatedCount > 0 && (
                            <RecentMoreChip
                              type="button"
                              aria-label={`동시대 추천 연관 사건 ${hiddenRelatedCount}건 더 보기`}
                              onClick={() =>
                                setIsRelatedSuggestionsExpanded(true)
                              }
                            >
                              {visibleRelatedSuggestions.length === 0
                                ? `동시대 추천 +${hiddenRelatedCount}`
                                : `+${hiddenRelatedCount} 더보기`}
                            </RecentMoreChip>
                          )}
                          {isRelatedSuggestionsExpanded &&
                            relatedSuggestions.length > defaultVisibleLimit && (
                              <RecentMoreChip
                                type="button"
                                aria-label="동시대 추천 연관 사건 접기"
                                onClick={() =>
                                  setIsRelatedSuggestionsExpanded(false)
                                }
                              >
                                접기
                              </RecentMoreChip>
                            )}
                        </RecentParticipantBar>
                      )}
                    </SuggestedLinksInlineWrap>
                  )
                })()}
              </CountryQuickSearchRow>
              {relatedEventsAside}
            </S.FormField>
          </S.FormRow>
        )}
        </LinkTree>

        {/* 위치 — 글자 칸이 아니라 '지도 위의 한 점': 왼쪽 작은 지도 + 장소 이름·좌표·메모 */}
        {locationSlot && (
          <S.FormRow>
            <S.FormLabel htmlFor="event-form-location">
              위치<OptionalTag>(선택)</OptionalTag>
              <AiFilledMark field="location" />
            </S.FormLabel>
            <S.FormField>
              <PlaceCard $wide={isStudioFineStep}>
                <PlaceMapButton
                  type="button"
                  aria-label={
                    locationSlot.latitude != null &&
                    locationSlot.longitude != null
                      ? '지도 미리보기 — 눌러 핀 옮기기'
                      : '지도 미리보기 — 눌러 핀 찍기'
                  }
                  onClick={() => {
                    playClickSound()
                    locationSlot.onOpenMapModal()
                  }}
                >
                  {locationSlot.latitude != null &&
                  locationSlot.longitude != null ? (
                    <PlaceMiniMap
                      lat={locationSlot.latitude}
                      lng={locationSlot.longitude}
                    />
                  ) : (
                    <>
                      {isStudioFineStep && <PlaceMiniMap {...emptyMapView} pinless />}
                      <PlaceMapEmpty aria-hidden $overMap={isStudioFineStep}>
                        <span>
                          <FiMapPin size={isStudioFineStep ? 14 : 20} />
                          {isStudioFineStep ? '어디에서 일어났나요 — 눌러 핀 찍기' : '핀 없음'}
                        </span>
                        {!isStudioFineStep && <small>눌러 지도에서 선택</small>}
                      </PlaceMapEmpty>
                    </>
                  )}
                </PlaceMapButton>
                <PlaceBody>
                  <PlaceNameAnchor
                    onBlur={(blurEvent) => {
                      if (
                        !blurEvent.currentTarget.contains(
                          blurEvent.relatedTarget as Node | null,
                        )
                      ) {
                        setIsLocationQuickDismissed(true)
                      }
                    }}
                  >
                    <PlaceNameIcon aria-hidden>
                      <FiMapPin size={15} />
                    </PlaceNameIcon>
                    <PlaceNameInput
                      id="event-form-location"
                      type="text"
                      aria-label="위치 이름"
                      maxLength={255}
                      placeholder="장소 이름 — 예: 베르사유 궁전, 워털루, 판문점"
                      value={locationSlot.location}
                      onFocus={() => setIsLocationQuickDismissed(false)}
                      onChange={(e) => {
                        locationSlot.setLocation(e.target.value)
                        setActiveLocationResultIndex(0)
                        setIsLocationQuickDismissed(false)
                      }}
                      onKeyDown={(keyEvent) => {
                        const matches =
                          locationSlot.quickSearch?.candidates ?? []
                        if (keyEvent.key === 'ArrowDown') {
                          if (matches.length > 0) {
                            keyEvent.preventDefault()
                            setIsLocationQuickDismissed(false)
                            setActiveLocationResultIndex(
                              (prev) => (prev + 1) % matches.length,
                            )
                          }
                        } else if (keyEvent.key === 'ArrowUp') {
                          if (matches.length > 0) {
                            keyEvent.preventDefault()
                            setIsLocationQuickDismissed(false)
                            setActiveLocationResultIndex(
                              (prev) =>
                                (prev - 1 + matches.length) % matches.length,
                            )
                          }
                        } else if (
                          keyEvent.key === 'Enter' &&
                          !isLocationQuickDismissed
                        ) {
                          if (parsedLocationCoord) {
                            keyEvent.preventDefault()
                            playClickSound()
                            locationSlot.onSelectCoordinates?.(
                              parsedLocationCoord.lat,
                              parsedLocationCoord.lng,
                            )
                            locationSlot.setLocation('')
                            setIsLocationQuickDismissed(true)
                          } else if (matches.length > 0) {
                            keyEvent.preventDefault()
                            const picked =
                              matches[
                                Math.min(
                                  activeLocationResultIndex,
                                  matches.length - 1,
                                )
                              ] ?? matches[0]
                            if (picked) {
                              playClickSound()
                              locationSlot.setLocation(picked.shortName)
                              locationSlot.onSelectCoordinates?.(
                                picked.lat,
                                picked.lng,
                              )
                              setIsLocationQuickDismissed(true)
                              setActiveLocationResultIndex(0)
                            }
                          }
                        } else if (
                          keyEvent.key === 'Escape' &&
                          !isLocationQuickDismissed
                        ) {
                          keyEvent.preventDefault()
                          setIsLocationQuickDismissed(true)
                        }
                      }}
                    />
                    {!isLocationQuickDismissed &&
                      (parsedLocationCoord !== null ||
                        (locationSlot.quickSearch &&
                          locationSlot.location.trim().length >= 2 &&
                          (locationSlot.quickSearch.candidates.length > 0 ||
                            locationSlot.quickSearch.isSearching))) && (
                        <CountryQuickResultBox
                          role="region"
                          aria-label="위치 빠른 검색 결과"
                        >
                          {parsedLocationCoord ? (
                            <CountryQuickResultButton
                              type="button"
                              $active
                              onClick={() => {
                                playClickSound()
                                locationSlot.onSelectCoordinates?.(
                                  parsedLocationCoord.lat,
                                  parsedLocationCoord.lng,
                                )
                                locationSlot.setLocation('')
                                setIsLocationQuickDismissed(true)
                              }}
                            >
                              <CountryQuickResultName>
                                + 좌표로 바로 핀 설정
                              </CountryQuickResultName>
                              <CountryQuickResultMeta>
                                <span>
                                  {formatLocationCoordinate(
                                    parsedLocationCoord.lat,
                                    parsedLocationCoord.lng,
                                  )}
                                </span>
                              </CountryQuickResultMeta>
                            </CountryQuickResultButton>
                          ) : locationSlot.quickSearch &&
                            locationSlot.quickSearch.candidates.length > 0 ? (
                            locationSlot.quickSearch.candidates.map(
                              (candidate, candidateIdx) => (
                                <CountryQuickResultButton
                                  key={candidate.placeId}
                                  type="button"
                                  $active={
                                    candidateIdx === activeLocationResultIndex
                                  }
                                  onMouseEnter={() =>
                                    setActiveLocationResultIndex(candidateIdx)
                                  }
                                  onClick={() => {
                                    playClickSound()
                                    locationSlot.setLocation(candidate.shortName)
                                    locationSlot.onSelectCoordinates?.(
                                      candidate.lat,
                                      candidate.lng,
                                    )
                                    setIsLocationQuickDismissed(true)
                                    setActiveLocationResultIndex(0)
                                  }}
                                >
                                  <CountryQuickResultName>
                                    + {candidate.shortName}
                                  </CountryQuickResultName>
                                  <CountryQuickResultMeta>
                                    <span>{candidate.displayName}</span>
                                  </CountryQuickResultMeta>
                                </CountryQuickResultButton>
                              ),
                            )
                          ) : (
                            <CountryQuickEmpty>
                              장소를 검색하는 중…
                            </CountryQuickEmpty>
                          )}
                        </CountryQuickResultBox>
                      )}
                  </PlaceNameAnchor>
                  {locationSlot.latitude != null &&
                    locationSlot.longitude != null && (
                      <LocationCoordBar aria-label="선택된 지도 좌표">
                        <FiMapPin size={12} />
                        <span>
                          {formatLocationCoordinate(
                            locationSlot.latitude,
                            locationSlot.longitude,
                          )}
                        </span>
                        {locationSlot.onClearCoordinates && (
                          <LocationCoordClearBtn
                            type="button"
                            aria-label="지도 핀 지우기"
                            onClick={() => {
                              playClickSound()
                              locationSlot.onClearCoordinates?.()
                            }}
                          >
                            핀 지우기
                          </LocationCoordClearBtn>
                        )}
                      </LocationCoordBar>
                    )}
                  {locationSlot.setLocationNote && (
                    <LocationNoteRow>
                      <LocationNoteBadge>위치 메모</LocationNoteBadge>
                      <LocationNoteInput
                        type="text"
                        aria-label="위치 메모"
                        value={locationSlot.locationNote ?? ''}
                        placeholder="위치 메모 (현 지명·세부 장소·전투 지점 등 선택 입력)"
                        onChange={(event) =>
                          locationSlot.setLocationNote?.(event.target.value)
                        }
                      />
                      {Boolean(locationSlot.locationNote?.trim()) && (
                        <LocationCoordClearBtn
                          type="button"
                          aria-label="위치 메모 비우기"
                          onClick={() => {
                            playClickSound()
                            locationSlot.setLocationNote?.('')
                          }}
                        >
                          메모 지우기
                        </LocationCoordClearBtn>
                      )}
                    </LocationNoteRow>
                  )}
                  <PlaceActions>
                    {/* 등록 페이지에선 핀이 없을 때 위 지도 전체가 '눌러 핀 찍기'다 — 같은 단추를 또 두지 않는다 */}
                    {(!isStudioFineStep ||
                      (locationSlot.latitude != null && locationSlot.longitude != null)) && (
                      <PlaceActionButton
                        type="button"
                        onClick={() => {
                          playClickSound()
                          locationSlot.onOpenMapModal()
                        }}
                      >
                        <FiMapPin size={14} />
                        {locationSlot.latitude != null &&
                        locationSlot.longitude != null
                          ? '지도 핀 수정'
                          : '지도에서 찍기'}
                      </PlaceActionButton>
                    )}
                    {locationSplitSuggestion && locationSlot.setLocationNote && (
                      <LocationClearBtn
                        type="button"
                        aria-label="위치 이름과 메모 자동 나누기"
                        onClick={() => {
                          playClickSound()
                          locationSlot.setLocation(locationSplitSuggestion.label)
                          locationSlot.setLocationNote?.(locationSplitSuggestion.note)
                        }}
                      >
                        이름·메모 나누기
                      </LocationClearBtn>
                    )}
                    {locationSlot.parentLocation &&
                      !locationSlot.location.trim() &&
                      locationSlot.latitude == null &&
                      locationSlot.longitude == null && (
                        <PlaceActionButton
                          type="button"
                          aria-label="상위 사건 위치 불러오기"
                          title={`'${locationSlot.parentLocation.parentTitle}'의 위치를 그대로 가져옵니다`}
                          onClick={() => {
                            const parentLoc = locationSlot.parentLocation
                            if (!parentLoc) return
                            playClickSound()
                            locationSlot.setLocation(parentLoc.location)
                            if (
                              parentLoc.latitude != null &&
                              parentLoc.longitude != null
                            ) {
                              locationSlot.onSelectCoordinates?.(
                                parentLoc.latitude,
                                parentLoc.longitude,
                              )
                            }
                            if (parentLoc.note) {
                              locationSlot.setLocationNote?.(parentLoc.note)
                            }
                          }}
                        >
                          <FiMapPin size={14} />
                          상위 사건 위치 불러오기
                          {locationSlot.parentLocation.location
                            ? ` (${locationSlot.parentLocation.location})`
                            : ''}
                        </PlaceActionButton>
                      )}
                    {(locationSlot.location.trim().length > 0 ||
                      Boolean(locationSlot.locationNote?.trim()) ||
                      (locationSlot.latitude != null &&
                        locationSlot.longitude != null)) && (
                      <LocationClearBtn
                        type="button"
                        aria-label="위치 비우기"
                        onClick={() => {
                          playClickSound()
                          locationSlot.setLocation('')
                          locationSlot.setLocationNote?.('')
                          locationSlot.onClearCoordinates?.()
                        }}
                      >
                        비우기
                      </LocationClearBtn>
                    )}
                  </PlaceActions>
                </PlaceBody>
              </PlaceCard>
              {!locationSlot.location.trim() &&
                locationSlot.latitude == null &&
                locationSlot.longitude == null &&
                recentLocationSuggestions.length > 0 && (
                  <RecentParticipantBar aria-label="최근 사용한 위치">
                    <RecentParticipantLabel>최근</RecentParticipantLabel>
                    {recentLocationSuggestions.map((entry) => (
                      <RecentParticipantChip
                        key={entry.location}
                        type="button"
                        onClick={() => {
                          playClickSound()
                          locationSlot.setLocation(entry.location)
                          if (
                            entry.latitude != null &&
                            entry.longitude != null
                          ) {
                            locationSlot.onSelectCoordinates?.(
                              entry.latitude,
                              entry.longitude,
                            )
                          }
                          if (entry.note) {
                            locationSlot.setLocationNote?.(entry.note)
                          }
                        }}
                      >
                        + {entry.location}
                      </RecentParticipantChip>
                    ))}
                  </RecentParticipantBar>
                )}
            </S.FormField>
          </S.FormRow>
        )}

        {/* 키워드: 내 사건 ↔ 타인 사건 매칭용 */}
        <S.FormRow>
          <S.FormLabel>
            키워드
            <OptionalTag>
              {keywords.length > 0
                ? `(${keywords.length}/${KEYWORD_MAX_COUNT})`
                : '(선택)'}
            </OptionalTag>
            <AiFilledMark field="keywords" />
          </S.FormLabel>
          <S.FormField>
            {/* 태그 상자 — 칩과 입력이 한 상자 안에(입력 칸 아래 칩 줄이 따로 놀던 것을 태그 편집기 모양으로) */}
            <KeywordTokenBox
              onMouseDown={(mouseEvent) => {
                if (mouseEvent.target === mouseEvent.currentTarget) {
                  mouseEvent.preventDefault()
                  keywordInputRef.current?.focus()
                }
              }}
            >
              {keywords.length === 0 && (
                <KeywordBoxMark aria-hidden>#</KeywordBoxMark>
              )}
              {keywords.map((keyword) => (
                <KeywordChip key={keyword}>
                  <KeywordHash aria-hidden>#</KeywordHash>
                  {keyword}
                  <KeywordChipRemove
                    type="button"
                    onClick={() =>
                      setKeywords(
                        keywords.filter((item) => item !== keyword),
                      )
                    }
                    aria-label={`${keyword} 제거`}
                  >
                    <FiX size={12} />
                  </KeywordChipRemove>
                </KeywordChip>
              ))}
              <KeywordInput
                ref={keywordInputRef}
                type="text"
                aria-label="키워드 입력"
                placeholder={
                  keywords.length > 0
                    ? '낱말 더 입력 후 Enter 또는 쉼표(,)'
                    : '같은 사건 매칭용 대표 낱말 입력 후 Enter 또는 쉼표(,) — 최대 20개·각 30자'
                }
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onBlur={() => {
                  if (keywordInput.trim()) {
                    addKeywordsFromInput()
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.nativeEvent as KeyboardEvent).isComposing) return
                  if (e.key === 'Enter' || e.key === ',') {
                    if (keywordInput.trim()) {
                      e.preventDefault()
                      addKeywordsFromInput()
                    } else if (e.key === ',') {
                      e.preventDefault()
                    }
                  } else if (
                    e.key === 'Backspace' &&
                    keywordInput === '' &&
                    keywords.length > 0
                  ) {
                    e.preventDefault()
                    setKeywords(keywords.slice(0, -1))
                  }
                }}
              />
              {keywords.length >= 2 && (
                <KeywordClearAllButton
                  type="button"
                  aria-label="키워드 모두 지우기"
                  onClick={() => {
                    playClickSound()
                    setKeywords([])
                  }}
                >
                  모두 지우기
                </KeywordClearAllButton>
              )}
            </KeywordTokenBox>
            {keywordValidationMsg && (
              <S.ErrorMessage role="alert">
                {keywordValidationMsg}
              </S.ErrorMessage>
            )}
            <KeywordSuggestFlow>
            {suggestedKeywords.length > 0 &&
              keywords.length < KEYWORD_MAX_COUNT && (
                <RecentParticipantBar aria-label="추천 키워드">
                  <RecentParticipantLabel>추천</RecentParticipantLabel>
                  {suggestedKeywords.map((candidate) => (
                    <RecentParticipantChip
                      key={candidate}
                      type="button"
                      onClick={() => {
                        playClickSound()
                        addKeywordsFromInput(candidate)
                      }}
                    >
                      + {candidate}
                    </RecentParticipantChip>
                  ))}
                  {suggestedKeywords.length >= 2 && (
                    <SuggestAllChip
                      type="button"
                      aria-label="추천 키워드 모두 추가"
                      onClick={() => {
                        playClickSound()
                        addKeywordsFromInput(suggestedKeywords.join(', '))
                      }}
                    >
                      모두 추가 ({suggestedKeywords.length})
                    </SuggestAllChip>
                  )}
                </RecentParticipantBar>
              )}
            {domainKeywordCandidates.length > 0 &&
              keywords.length < KEYWORD_MAX_COUNT && (
                <DomainKeywordSparkRow aria-label="분야 성격 키워드 스파크">
                  {domainKeywordCandidates.map((kw) => (
                    <DomainKeywordSparkChip
                      key={kw}
                      type="button"
                      onClick={() => {
                        playClickSound()
                        addKeywordsFromInput(kw)
                      }}
                    >
                      #{kw}
                    </DomainKeywordSparkChip>
                  ))}
                </DomainKeywordSparkRow>
              )}
            </KeywordSuggestFlow>
          </S.FormField>
        </S.FormRow>

        {wizardViewMode === 'studio-step5-context' && (
          <S.FormRow>
            <S.FormLabel as="span">
              대표 이미지 <OptionalTag>(선택)</OptionalTag>
            </S.FormLabel>
            <S.FormField>
              {coverStageNode}
              {coverFileInputNode}
            </S.FormField>
          </S.FormRow>
        )}
      </FormGroup>
  )

  return (
    <BasicFormSection
      data-layout-mode={layoutMode}
      $stackedFields={
        wizardViewMode === 'step3-core' ||
        wizardViewMode === 'step4-context' ||
        isStudioFineStep
      }
      /*
       * 분야 색은 **세부 칩·안내 글씨(--chip-*)에만** 흘린다. 예전엔 --active-domain-*까지 폼 전체에
       * 깔아 '군사'를 고르면 섹션 점·요약 배지·역할 칩·키워드 칩·기간 배지가 모두 빨갛게 물들어
       * 폼이 오류 상태처럼 보였다. 그 소비처들은 이제 폴백(앱 primary)을 쓴다.
       */
      style={
        activeDomainTone
          ? {
              '--chip-rgb': activeDomainTone.soft.rgb,
              '--chip-text': activeDomainTone.soft.text,
              '--chip-text-dark': activeDomainTone.soft.textDark,
            }
          : undefined
      }
    >
      {wizardViewMode === 'studio-step2-basic' ? (
        basicGroup
      ) : wizardViewMode === 'studio-step3-countries' ? (
        participantsGroup
      ) : wizardViewMode === 'studio-step4-actors' ? (
        recordsGroup
      ) : wizardViewMode === 'studio-step5-context' ? (
        contextGroup
      ) : wizardViewMode === 'step4-context' ? (
        layoutMode === 'split' && recordsGroup ? (
          <SplitColumnsGrid
            data-testid="event-form-split-grid"
            data-split-ratio={splitRatio}
            $ratio={splitRatio}
            $stackedLeft
          >
            <SplitColumnLeft
              id="event-form-split-left"
              data-testid="event-form-split-left"
            >
              {recordsGroup}
            </SplitColumnLeft>
            <SplitColumnRight
              id="event-form-split-right"
              data-testid="event-form-split-right"
            >
              {contextGroup}
            </SplitColumnRight>
          </SplitColumnsGrid>
        ) : (
          <>
            {recordsGroup}
            {contextGroup}
          </>
        )
      ) : layoutMode === 'split' && (participantsGroup || recordsGroup) ? (
        <SplitColumnsGrid
          data-testid="event-form-split-grid"
          data-split-ratio={splitRatio}
          $ratio={splitRatio}
          $stackedLeft={wizardViewMode === 'step3-core'}
        >
          <SplitColumnLeft
            id="event-form-split-left"
            data-testid="event-form-split-left"
          >
            {basicGroup}
            {wizardViewMode !== 'step3-core' && contextGroup}
          </SplitColumnLeft>
          <SplitColumnRight
            id="event-form-split-right"
            data-testid="event-form-split-right"
          >
            {participantsGroup}
            {wizardViewMode !== 'step3-core' && recordsGroup}
          </SplitColumnRight>
        </SplitColumnsGrid>
      ) : (
        <>
          {basicGroup}
          {participantsGroup}
          {wizardViewMode !== 'step3-core' && contextGroup}
          {wizardViewMode !== 'step3-core' && recordsGroup}
        </>
      )}


    </BasicFormSection>
  )
}

/** 선택(비필수) 필드 라벨 옆 표기 — 필수(*)와 시각적으로 구분 */
/*
 * inline-block + keep-all — 2단 라벨 열(104px)에서 '(전쟁 핵심 기록)'이 '기 / 록)'처럼 낱말 중간에서
 * 쪼개졌다. 이제 꼬리표가 통째로 다음 줄로 내려가고, 그래도 길면 띄어쓰기에서만 끊긴다.
 */
const OptionalTag = styled.span`
  display: inline-block;
  margin-left: 4px;
  word-break: keep-all;
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => S.getC(theme).text.muted};
`

const ParticipantList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-bottom: 6px;
  border-radius: 0;
  border: none;
  background: transparent;
`

const ParentPeriodTimelineStrip = styled.div<{ $warning?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid
    ${({ $warning, theme }) =>
      $warning
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.38)'
          : 'rgba(217, 119, 6, 0.35)'
        : S.getC(theme).border.light};
  background: ${({ $warning, theme }) =>
    $warning
      ? theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.08)'
        : 'rgba(254, 243, 199, 0.45)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.025)'
        : '#fafafa'};
`

const ParentPeriodTopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const ParentPeriodLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ParentPeriodPositionBadge = styled.span<{ $warning?: boolean }>`
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: ${({ $warning, theme }) =>
    $warning
      ? theme.mode === 'dark'
        ? 'rgba(251, 191, 36, 0.22)'
        : 'rgba(217, 119, 6, 0.14)'
      : `${theme.colors.primary}18`};
  color: ${({ $warning, theme }) =>
    $warning
      ? theme.mode === 'dark'
        ? '#fbbf24'
        : '#b45309'
      : S.activeInk(theme)};
`

const ParentPeriodTrackRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const ParentPeriodAxisText = styled.span`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const ParentPeriodTrack = styled.div`
  position: relative;
  flex: 1;
  height: 6px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)'};
  overflow: hidden;
`

const ParentPeriodFill = styled.div<{ $warning?: boolean }>`
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: ${({ $warning, theme }) =>
    $warning
      ? theme.mode === 'dark'
        ? '#fbbf24'
        : '#d97706'
      : theme.colors.primary};
  transition: left 0.2s ease, width 0.2s ease;
`

/* 겉 상자 없음 — 레인(점선 = 끌어 놓는 자리)만 남겨, 상자 안 상자 안 상자였던 겹을 한 겹 덜었다 */
const ModalCausalFlowBoard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
`

const ModalCausalGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
  gap: 8px;

  @media (max-width: 600px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const ModalCausalLaneBox = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px dashed
    ${({ $dragOver, theme }) =>
      $dragOver ? theme.colors.primary : S.getC(theme).border.default};
  background: ${({ $dragOver, theme }) =>
    $dragOver
      ? `${theme.colors.primary}12`
      : S.getC(theme).background.content};
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease;
`

const ModalCausalLaneHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ModalCausalLaneCount = styled.span`
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ModalCausalEmpty = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ModalCausalPillWrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`

const ModalCausalPill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 2px 5px 2px 8px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) => S.getC(theme).background.section};
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
`

const ModalCausalPillText = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ModalCausalPillRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239,68,68,0.16)' : 'rgba(239,68,68,0.1)'};
  }
`

const ModalCausalArrow = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => S.activeInk(theme)};
  user-select: none;

  @media (max-width: 600px) {
    display: none;
  }
`

const ModalCausalSelfBox = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 2px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1.5px solid ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => `${theme.colors.primary}10`};
  text-align: center;
  min-width: 0;
`

const ModalCausalSelfBadge = styled.span`
  font-size: 10px;
  font-weight: 800;
  color: ${({ theme }) => S.activeInk(theme)};
`

const ModalCausalSelfTitle = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ModalCausalSelfDate = styled.span`
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ModalCausalConcurrentRow = styled.div<{ $dragOver?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px dashed
    ${({ $dragOver, theme }) =>
      $dragOver ? theme.colors.primary : S.getC(theme).border.default};
  background: ${({ $dragOver, theme }) =>
    $dragOver ? `${theme.colors.primary}12` : 'transparent'};
`

const ModalCausalConcurrentLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ParticipantRow = styled.div<{
  $role?: EventCountryRole
  $dragOver?: boolean
  $causalLane?: 'cause' | 'effect' | 'concurrent'
  /** 연관 사건 — 카드 대신 RelatedList 안의 한 줄(테·그림자·굵은 왼쪽 띠 없음, 구분선은 목록이 긋는다) */
  $flat?: boolean
}>`
  ${enterMotion()}
  display: flex;
  flex-direction: column;
  gap: ${({ $causalLane }) => ($causalLane ? '8px' : '6px')};
  padding: ${({ $causalLane }) => ($causalLane ? '12px 14px' : '10px 12px')};
  border-radius: 12px;
  border: 1px solid
    ${({ $dragOver, theme }) =>
      $dragOver ? theme.colors.primary : S.getC(theme).border.default};
  background: ${({ $dragOver, theme }) =>
    $dragOver
      ? `${theme.colors.primary}10`
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.025)'
        : '#ffffff'};
  box-shadow: none;
  min-width: 0;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }

  ${({ $flat, $dragOver, theme }) =>
    $flat
      ? `
    gap: 8px;
    padding: 11px 12px 12px;
    border: none;
    border-radius: 0;
    box-shadow: none;
    background: ${$dragOver ? `${theme.colors.primary}10` : 'transparent'};

    &:focus-within {
      box-shadow: none;
      background: ${theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.025)' : '#fafbfc'};
    }
  `
      : ''}

  ${ParticipantList} > & {
    gap: 7px;
    padding: 10px 2px;
    border: none;
    border-left: none;
    border-radius: 0;
    box-shadow: none;
    background: ${({ $dragOver, theme }) =>
      $dragOver ? `${theme.colors.primary}10` : 'transparent'};

    &:focus-within {
      border: none;
      box-shadow: none;
      background: transparent;
    }
  }

  ${ParticipantList} > & + & {
    border-top: 1px solid ${({ theme }) => S.getC(theme).border.light};
  }
`

const ParticipantNameWrap = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

const ParticipantDragHandle = styled.span`
  font-size: 13px;
  line-height: 1;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: grab;
  user-select: none;
`

const ParticipantActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  flex-shrink: 0;
`

const ParticipantHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  min-width: 0;

  /* 끌기 손잡이·더 보기·제거는 옅게 물러나 있다가 그 줄을 짚으면 또렷해진다(자리는 늘 그대로) */
  @media (hover: hover) {
    ${ParticipantDragHandle}, ${ParticipantActions} {
      opacity: 0.4;
      transition: opacity 0.14s ease;
    }
    &:hover ${ParticipantDragHandle},
    &:hover ${ParticipantActions},
    &:focus-within ${ParticipantActions} {
      opacity: 1;
    }
  }

  /* 좁은 화면 — 더 보기·제거는 이름 줄 오른쪽 끝에 둔다(셋째 줄로 떨어지지 않게) */
  @media (max-width: 560px) {
    position: relative;

    ${ParticipantNameWrap} {
      width: 100%;
      box-sizing: border-box;
      padding-right: 62px;
    }
    ${ParticipantActions} {
      position: absolute;
      top: 4px;
      right: 0;
    }
  }
`

const ParticipantHeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  margin-left: auto;
  min-width: 0;
`

const ParticipantHistPeriodTag = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.05)'};
  flex-shrink: 0;
`

const ParticipantRoleBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  min-width: 0;
`

const ParticipantRoleBarLabel = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const ParticipantRoleChipGroup = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 1.5px;
  padding: 2px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.045)'};
`

const ParticipantRoleChipBtn = styled.button<{ $active: boolean }>`
  height: 23px;
  padding: 0 7.5px;
  border: none;
  border-radius: 5.5px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  color: ${({ $active, theme }) =>
    $active
      ? `var(--active-domain-text, ${S.activeInk(theme)})`
      : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ParticipantSideGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 27px;
  padding: 2px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(15, 23, 42, 0.045)'};
  flex-shrink: 0;
`

const ParticipantSideDot = styled.span<{
  $slot: 'A' | 'B' | 'C' | 'D'
  $active: boolean
}>`
  flex: 0 0 auto;
  width: 5.5px;
  height: 5.5px;
  border-radius: 50%;
  background: ${({ $slot }) => SIDE_SLOT_DOT[$slot]};
  opacity: ${({ $active }) => ($active ? 1 : 0.4)};
  transition: opacity 0.14s ease;
`

const ParticipantSideBtn = styled.button<{
  $active: boolean
  $slot: 'A' | 'B' | 'C' | 'D'
}>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 23px;
  padding: 0 8px;
  border-radius: 5.5px;
  border: none;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 550)};
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;

  > span:last-child {
    max-width: 84px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SuggestedLinksInlineWrap = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex-basis: 100%;
  gap: 6px 12px;
  margin-top: 2px;
`

const RecentParticipantBar = styled.div<{ $inline?: boolean }>`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  flex-basis: ${({ $inline }) => ($inline ? 'auto' : '100%')};
  gap: 5px 6px;
  margin-top: ${({ $inline }) => ($inline ? '0' : '2px')};
  font-size: 11.5px;
`

const RecentParticipantLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

/* 칩이 좁으면 이름만 줄이고 연도는 끝까지 보인다 */
const ChipName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
`

const ChipDate = styled.span`
  flex: none;
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
`

const RecentParticipantChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  max-width: 260px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => theme.colors.text.secondary};
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.06)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const RecentMoreChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px dashed ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const SuggestAllChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.dark};
  background: rgba(128, 128, 128, 0.12);
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: rgba(128, 128, 128, 0.2);
  }
`

const LifespanReplaceBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  margin-left: 8px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const CountryCommandAnchor = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
`

const CountryCommandBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 5px 0 12px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: none;
  transition: border-color 0.14s ease;

  &:hover:not(:focus-within) {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const CountryCommandSearchIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
  pointer-events: none;
`

const CountryCommandInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: none;
  outline: none;
  background: transparent;
  box-shadow: none;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  letter-spacing: -0.01em;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }
`

const CountryCommandClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(0, 0, 0, 0.06)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const CountryCommandModalBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 31px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#fafafa'};
  color: ${({ theme }) => theme.colors.text.secondary};
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color 0.14s ease,
    color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => S.activeInk(theme)};
    background: ${({ theme }) => theme.colors.background.primary};
  }
`

const CountryCommandResultPopover = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  max-height: 264px;
  overflow-y: auto;
  margin-top: 6px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) => theme.colors.background.primary};
  box-shadow: none;
`

const CountryContextChipBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 2px;
`

/* 테 두른 상자 안에 테 두른 국가 타일이 또 들어가 카드 안 카드였다 — 바깥 상자는 테·면 없이 묶음만 */
const CountryQuickPalette = styled.div`
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 0;
  border: none;
  background: transparent;
`

const CountryPaletteHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
`

const CountryPaletteHeaderLeft = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

const CountryPaletteLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CountryDeckScopeTabs = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.045)' : '#eef2f6'};
`

const CountryDeckScopeBtn = styled.button<{ $active: boolean }>`
  height: 24px;
  padding: 0 9px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.border.default : 'transparent'};
  border-radius: 6px;
  outline: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  cursor: pointer;
  white-space: nowrap;
  color: ${({ $active, theme }) =>
    $active ? S.activeInk(theme) : theme.colors.text.secondary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  transition:
    color 0.14s ease,
    background-color 0.14s ease,
    border-color 0.14s ease;

  &:hover {
    color: ${({ $active, theme }) =>
      $active ? S.activeInk(theme) : theme.colors.text.primary};
  }
`

const CountryRegionFilterBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0;
  background: transparent;
`

const CountryRegionChip = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.2)'
        : 'rgba(128, 128, 128, 0.08)'
      : theme.colors.background.primary};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#e5e5e5'
        : S.activeInk(theme)
      : theme.colors.text.secondary};
  box-shadow: none;
  outline: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => S.activeInk(theme)};
  }
`

const SelectedTrayClearBtn = styled.button`
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
  }
`

const CountryDeckGrid = styled.div<{ $hasSelection?: boolean }>`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  /* 296px 안에서 따로 굴러가고 그 아래 오른쪽 열은 비어 있었다(1600px 기준 약 490px) — 화면 높이에 맞춰 늘린다 */
  max-height: ${({ $hasSelection }) =>
    $hasSelection ? 'min(320px, 36vh)' : 'min(520px, 52vh)'};
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 0;
  transition: max-height 0.18s ease;

  @media (max-width: 720px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

const CountryCheckIndicator = styled.span<{ $selected?: boolean }>`
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid
    ${({ $selected, theme }) =>
      $selected ? theme.colors.button.primary : theme.colors.border.default};
  color: ${({ theme }) => theme.colors.button.text};
  background: ${({ $selected, theme }) =>
    $selected ? theme.colors.primary : 'transparent'};
  transition: background-color 0.14s ease, border-color 0.14s ease;
`

const CountryDirectFlag = styled.span`
  flex: none;
  width: 19px;
  text-align: center;
  font-size: 16px;
  line-height: 1;
`

const CountryHistSeal = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.09)'
      : 'rgba(15, 23, 42, 0.06)'};
`

const CountryDeckCard = styled.button<{ $selected?: boolean; $dim?: boolean }>`
  opacity: ${({ $dim }) => ($dim ? 0.5 : 1)};
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 36px;
  padding: 0 9px;
  border-radius: 8px;
  /* 칸마다 테를 두르면 3열 격자가 상자 수십 개로 보였다 — 고른 칸만 테, 나머지는 면 없이 */
  border: 1px solid
    ${({ $selected, theme }) =>
      $selected ? theme.colors.border.dark : 'transparent'};
  box-shadow: none;
  outline: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  background: ${({ $selected, theme }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.07)'
      : 'transparent'};
  transition: background-color 0.12s ease, border-color 0.12s ease;

  &:hover {
    border-color: ${({ $selected, theme }) =>
      $selected ? theme.colors.border.dark : 'transparent'};
    background: ${({ $selected, theme }) =>
      $selected
        ? theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.24)'
          : 'rgba(128, 128, 128, 0.1)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.06)'
          : 'rgba(0, 0, 0, 0.04)'};
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

/** 역사 국가가 있던 동안 — 국기 대신 언제의 나라인지로 가른다 */
const CountryDeckPeriod = styled.span`
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 1100px) {
    display: none;
  }
`

const CountryDeckCardName = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const CountryTileSelectedMark = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => S.activeInk(theme)};
`

const CountryDeckOpenAllCard = styled.button`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  color: ${({ theme }) => S.activeInk(theme)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)'};
  transition: border-color 0.14s ease, background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.12)'
        : 'rgba(128, 128, 128, 0.05)'};
  }
`

const CountryQuickSearchRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
`

const CountryQuickSearchAnchor = styled.div`
  position: relative;
  flex: 1 1 280px;
  min-width: 0;

  @media (max-width: 768px) {
    flex-basis: 100%;
  }
`

const CountryQuickSearchInput = styled.input`
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 14px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.045)' : '#ffffff'};
  box-shadow: none;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13.5px;
  letter-spacing: -0.01em;
  transition: background-color 0.14s ease, border-color 0.14s ease;

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  &:hover:not(:focus) {
    border-color: ${({ theme }) => theme.colors.border.default};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

const CountryQuickResultBox = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 100%;
  width: 100%;
  max-width: min(460px, 100%);
  max-height: 240px;
  overflow-y: auto;
  padding: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1e1e26' : '#ffffff')};
  box-shadow: none;
`

const CountryQuickBatchButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  border: none;
  border-radius: 10px;
  background: rgba(var(--active-domain-rgb, 99, 102, 241), 0.12);
  color: ${({ theme }) => `var(--active-domain-text, ${S.activeInk(theme)})`};
  font: inherit;
  font-size: 12.5px;
  font-weight: 750;
  text-align: left;
  cursor: pointer;
`

const CountryQuickResultButton = styled.button<{ $active?: boolean }>`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border: none;
  border-radius: 10px;
  background: ${({ $active, theme }) =>
    $active ? S.getC(theme).background.hover : 'transparent'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: ${({ theme }) => S.getC(theme).background.hover};
  }
`

const CountryQuickResultIdentity = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
`

const CountryQuickPickTag = styled.span`
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 750;
  color: ${({ theme }) => S.activeInk(theme)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.18)'
      : 'rgba(128, 128, 128, 0.1)'};
`

const CountryQuickResultName = styled.span`
  font-size: 13.5px;
  font-weight: 700;
`

const CountryQuickResultMeta = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CountryEraBadge = styled.span`
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(var(--active-domain-rgb, 99, 102, 241), 0.14);
  color: ${({ theme }) => `var(--active-domain-text, ${S.activeInk(theme)})`};
`

const CountryQuickEmpty = styled.p`
  margin: 0;
  padding: 6px 8px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/**
 * 행에서 가장 강한 잉크가 '삭제'가 되면 안 된다 — 평소엔 중성색으로 물러나고
 * hover·focus에서만 파괴색을 띤다.
 */
const ParticipantRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background-color: transparent;
  color: ${({ theme }) => S.getC(theme).text.muted};
  cursor: pointer;
  transition:
    color 0.14s,
    background-color 0.14s;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    background-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.08)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => S.getC(theme).border.focus};
    outline-offset: 1px;
  }
`

const ParticipantName = styled.span`
  min-width: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
  overflow-wrap: anywhere;
`

/* 행 안 입력칸 공통 — 폼의 다른 입력칸과 같은 테·모서리·포커스 헤일로 */
const participantControl = ({ theme }: { theme: DefaultTheme }) => `
  border: 1px solid ${S.getC(theme).border.default};
  border-radius: 8px;
  background-color: ${S.getC(theme).background.content};
  color: ${theme.colors.text.primary};
  font-family: inherit;
  font-size: 13px;
  letter-spacing: -0.01em;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover {
    border-color: ${S.getC(theme).border.hover};
  }
  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${S.getC(theme).border.focus};
    box-shadow: none;
  }
`

/** 역할 칩 묶음의 마지막 칸 — 평소엔 화살표만, 칩에 없는 역할(관찰국·건국 등)을 고르면 그 이름이 켜진다 */
const RoleSelect = styled.select<{ $highlighted?: boolean }>`
  appearance: none;
  flex-shrink: 0;
  box-sizing: border-box;
  height: 23px;
  width: ${({ $highlighted }) => ($highlighted ? 'auto' : '24px')};
  padding: ${({ $highlighted }) => ($highlighted ? '0 20px 0 8px' : '0 0 0 24px')};
  border: none;
  border-radius: 5.5px;
  background-color: ${({ $highlighted, theme }) =>
    !$highlighted
      ? 'transparent'
      : theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'};
  color: ${({ $highlighted, theme }) =>
    $highlighted
      ? `var(--active-domain-text, ${S.activeInk(theme)})`
      : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 6px center;

  &:focus-visible {
    outline: none;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
`

const RoleDescriptionWrap = styled.div<{ $indented?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  gap: 5px;
  /* 메모는 국기 아래가 아니라 나라 이름 아래에서 시작한다 */
  padding-left: ${({ $indented }) => ($indented ? '59px' : '40px')};
  box-sizing: border-box;
`

const RoleDescriptionTextarea = styled.textarea`
  ${participantControl}
  width: 100%;
  min-width: 0;
  min-height: 36px;
  padding: 7px 11px;
  background-color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.18)' : '#fafafa'};
  line-height: 1.45;
  resize: vertical;

  &:focus,
  &:focus-visible {
    background-color: ${({ theme }) => S.getC(theme).background.content};
  }

  &::placeholder {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }

  ${ParticipantList} & {
    min-height: 26px;
    padding: 3px 2px 2px;
    border: none;
    border-bottom: 1px solid transparent;
    border-radius: 0;
    background-color: transparent;
    font-size: 12.5px;
    box-shadow: none;
    resize: none;

    &:hover {
      border: none;
      border-bottom: 1px solid ${({ theme }) => S.getC(theme).border.light};
      background-color: transparent;
      box-shadow: none;
    }

    &:focus,
    &:focus-visible {
      border: none;
      border-bottom: 1px solid ${({ theme }) => theme.colors.primary};
      background-color: transparent;
      box-shadow: none;
    }
  }
`

const ParticipantDescFooterRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  min-width: 0;
`

const ParticipantDescClearBtn = styled.button`
  height: 24px;
  padding: 0 8px;
  margin-left: auto;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
  }
`

const ParticipantJoinPeriodBadge = styled.button`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.primary};
  }
`

const ParticipantPeriodEditor = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
`

const ParticipantPeriodGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(105px, 136px) minmax(0, 1fr);
  gap: 6px 8px;
  align-items: center;
`

const ParticipantPeriodField = styled.label`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  span {
    font-size: 10.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  input {
    width: 100%;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.default};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.18)' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
    font-variant-numeric: tabular-nums;

    &:focus,
    &:focus-visible {
      outline: none;
      border-color: ${({ theme }) => theme.colors.primary};
    }
  }
`

const ParticipantPeriodActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;

  button {
    height: 25px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid ${({ theme }) => S.getC(theme).border.default};
    background: transparent;
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      color: ${({ theme }) => theme.colors.text.primary};
    }

    &[data-primary] {
      border-color: transparent;
      background: ${({ theme }) => theme.colors.primary};
      color: #ffffff;
    }

    &[data-clear] {
      margin-right: auto;
      padding: 0 6px;
      border-color: transparent;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`

const RolePresetBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
`

const RolePresetChip = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.08)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? S.activeInk(theme) : theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.12)' : 'rgba(128, 128, 128, 0.06)'};
    outline: none;
  }
`

const TitleInput = styled(S.Input)`
  height: 42px;
  padding: 0 14px;
  font-size: 15px;
  font-weight: 600;
`

const SubtitleFieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
`

const SubtitleAssistRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
`

const SubtitleFieldLabel = styled.label`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  letter-spacing: -0.01em;

  span {
    font-size: 11.5px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SubtitleSplitBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    outline: none;
  }
`

/** 부제 · 원어 — 둘 다 짧은 선택 칸이라 한 줄에 나란히(등록 페이지) */
const SubtitlePair = styled.div<{ $inline: boolean }>`
  display: grid;
  grid-template-columns: ${({ $inline }) =>
    $inline ? 'repeat(auto-fit, minmax(300px, 1fr))' : 'minmax(0, 1fr)'};
  gap: 0 20px;
  min-width: 0;

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const SubtitleInputRow = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  margin-top: 4px;
`

const SubtitleInput = styled(S.Input)`
  height: 36px;
  padding: 0 32px 0 12px;
  font-size: 13.5px;
  font-weight: 500;
`

const SubtitleClearBtn = styled.button`
  position: absolute;
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const OverviewTextarea = styled(S.Textarea)`
  min-height: 82px;
  padding: 9px 12px;
  line-height: 1.55;
`

const OverviewFooterRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
`

const OverviewAiCluster = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const OverviewMetaRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
`

const OverviewAiSoftPill = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(99, 102, 241, 0.18)'
      : 'rgba(79, 70, 229, 0.08)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c7d2fe' : '#4338ca')};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.14s ease, opacity 0.14s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(99, 102, 241, 0.28)'
        : 'rgba(79, 70, 229, 0.14)'};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const OverviewAiGhostPill = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.085)'};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const OverviewCharCount = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ─── 묶음 ───
 * 행마다 그어 두던 구분선(8개)을 걷고, 성격이 같은 행끼리 묶어 섹션 헤더 바로 구획을 나눈다.
 * 기본 정보(필수 둘 + 카테고리) → 연결(참여국·상위) → 소개(글·키워드·이미지) 순 —
 * 위에서부터 채울수록 '등록할 만한 사건'이 되는 순서다. */
const FormGroup = styled.section<{ $done?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px 0 16px;
  border-radius: 0;
  background: transparent;
  border: none;
  box-shadow: none;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${groupEnter} 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;

    [role='radio'][aria-checked='true'],
    button[aria-pressed='true'] {
      animation: ${chipPop} 0.32s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }

  & + & {
    margin-top: 28px;
    padding-top: 22px;
    border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  }

  > ${S.FormRow} {
    padding: 13px 0;
    border-bottom: none;
  }

  > ${S.FormRow}:last-child {
    padding-bottom: 6px;
    border-bottom: none;
  }
`

/*
 * 묶음 머리 = 테두리 없는 큼지막한 단계 표지. 번호 원(1·2·3)이 서고, 그 묶음이 채워지면 초록 ✓로 바뀌며 한 번 튄다.
 */
const FormGroupTitle = styled.h3<{ $step?: number; $done?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
  box-sizing: border-box;
  min-height: 38px;
  /* 제목 밑 가름선 — 좌우 두 칸 모두 제목마다 선이 그어져 폼이 표처럼 보였다. 여백이 구획을 나눈다 */
  margin: 0 0 8px;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};

  &::before {
    content: '${({ $step, $done }) =>
      $step != null ? `STEP ${$step}${$done ? ' ✓' : ''}` : ''}';
    display: ${({ $step }) => ($step == null ? 'none' : 'inline-flex')};
    align-items: center;
    justify-content: center;
    flex: none;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
    color: ${({ $done, theme }) =>
      $done
        ? theme.mode === 'dark'
          ? '#86efac'
          : '#15803d'
        : theme.mode === 'dark'
          ? '#e5e5e5'
          : '#1f1f1f'};
    background: ${({ $done, theme }) =>
      $done
        ? theme.mode === 'dark'
          ? 'rgba(22, 163, 74, 0.2)'
          : 'rgba(22, 163, 74, 0.1)'
        : theme.mode === 'dark'
          ? 'rgba(128, 128, 128, 0.22)'
          : 'rgba(128, 128, 128, 0.1)'};
    box-shadow: none;
    transition:
      background-color 0.2s ease,
      color 0.2s ease;

    ${({ $done }) =>
      $done &&
      css`
        @media (prefers-reduced-motion: no-preference) {
          animation: ${chipPop} 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
      `}
  }
`

const FormGroupIcon = styled.span<{ $tone: string }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: ${({ $tone, theme }) =>
    theme.mode === 'dark'
      ? `color-mix(in srgb, ${$tone} 70%, #ffffff)`
      : $tone};
  background: ${({ $tone, theme }) =>
    `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 22 : 12}%, transparent)`};
`

const FormGroupSummaryBadge = styled.span`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => `var(--active-domain-text, ${S.activeInk(theme)})`};
  background: ${({ theme }) =>
    `rgba(var(--active-domain-rgb, 99, 102, 241), ${theme.mode === 'dark' ? 0.18 : 0.1})`};
  border: none;
`

const InlineControlRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
`

/*
 * ─── 기간 ───
 * 기간은 '칸 두 개'가 아니라 시작에서 종료로 이어지는 한 구간이다. 시작 = 찬 점, 종료 = 빈 점,
 * 위아래로 쌓일 때(2단 왼쪽 판·좁은 화면)는 두 점을 세로 선으로 잇는다(연표의 막대). 판 폭을 따라야 해서
 * 미디어쿼리 대신 컨테이너 쿼리 — 나란히 놓일 땐 점만 남는다.
 */
/** 기간의 길이 — 제목 옆 작은 칩('3일간'). 아직 모르면 칩 없이 옅은 안내만 */
const PeriodSpan = styled.span<{ $known: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  margin-left: 8px;
  padding: 0 ${({ $known }) => ($known ? '9px' : '0')};
  border-radius: 999px;
  font-size: 12px;
  font-weight: ${({ $known }) => ($known ? 600 : 500)};
  letter-spacing: 0;
  vertical-align: middle;
  color: ${({ $known, theme }) =>
    $known ? theme.colors.text.secondary : theme.colors.text.tertiary};
  background: ${({ $known, theme }) =>
    !$known
      ? 'transparent'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
`

const DateRangeGrid = styled.div<{ $pair?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $pair }) =>
    $pair ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(248px, 1fr))'};
  gap: 12px 16px;
  min-width: 0;

  /* 날짜 + 시각이 한 줄에 서려면 칸마다 330px쯤 — 좁으면 시작·종료를 위아래로 */
  @media (max-width: 1080px) {
    ${({ $pair }) => $pair && 'grid-template-columns: minmax(0, 1fr);'}
  }

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  > ${S.DateRangeColumn} {
    position: relative;
    padding-left: 0;
  }
`

const DateTimeLine = styled.div<{ $inline?: boolean }>`
  display: flex;
  flex-wrap: ${({ $inline }) => ($inline ? 'nowrap' : 'wrap')};
  gap: 8px;
  min-width: 0;

  > :first-child {
    flex: 1 1 200px;
    min-width: 0;
  }
`

/* ─── 키워드 칩 ─── (인라인 스타일·하드코딩 색 → 폼 토큰) */
const KeywordChip = styled.span`
  ${enterMotion()}
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 4px 0 10px;
  border: 1px solid rgba(var(--active-domain-rgb, 99, 102, 241), 0.24);
  border-radius: 999px;
  background: ${({ theme }) =>
    `rgba(var(--active-domain-rgb, 99, 102, 241), ${theme.mode === 'dark' ? 0.12 : 0.06})`};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;
  font-weight: 500;
  transition: background-color 0.2s ease, border-color 0.2s ease;
`

const KeywordChipRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => S.getC(theme).text.muted};
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => S.getC(theme).background.hover};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => S.getC(theme).border.focus};
    outline-offset: 1px;
  }
`

const KeywordClearAllButton = styled.button`
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
    outline: none;
  }
`

/* 회색 면 상자였던 것 — 바로 아래 '유사 사건' 줄과 같은 면 없는 한 줄(라벨 + 테 두른 알약) */
const TitleSuggestionRow = styled.div`
  ${enterMotion()}
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
  font-size: 12px;
`

const TitleSuggestionButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), background-color 0.14s ease;

  &:hover {
    transform: translateY(-1.5px);
    border-color: ${({ theme }) => theme.colors.border.dark};
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const TitleApplyAllButton = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.14s ease;

  &:hover {
    transform: translateY(-1.5px);
    opacity: 0.92;
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const SimilarEventsBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 2px;
  font-size: 12px;
`

const SimilarEventsLabel = styled.span`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SimilarEventItem = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const SimilarEventTitle = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

/* 같은 이름 사건 안내 — 4면 1px 플랫 테(좌측 강조선 없음), 경고색은 글자·테에만 */
const DuplicateNotice = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 4px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.alert.warning.border};
  font-size: 12.5px;
`

const DuplicateNoticeText = styled.span`
  color: ${({ theme }) => theme.colors.alert.warning.fg};
  font-weight: 600;
  word-break: keep-all;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const DuplicateNoticeActions = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const DuplicateOpenLink = styled.a`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.medium};
  color: ${({ theme }) => S.activeInk(theme)};
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;

  &:hover {
    border-color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const DuplicateAcknowledgedLine = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DuplicateUndoBtn = styled.button`
  padding: 0;
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
`

const SimilarEventActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => S.activeInk(theme)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

/* 세부 분야가 사건 구성(Event.kind)을 조용히 바꾸던 것 — 바뀐 사유를 한 줄로 */
const KindAutoNote = styled.p`
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

const KindChoiceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const KindChoiceCard = styled.button<{ $active: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.16)'
        : 'rgba(128, 128, 128, 0.055)'
      : theme.colors.background.primary};
  box-shadow: none;
  outline: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }

  &:focus-visible {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const KindChoiceTop = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
`

const KindChoiceIcon = styled.span<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  flex-shrink: 0;
  color: ${({ $active, theme }) =>
    $active ? S.activeInk(theme) : theme.colors.text.tertiary};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.12)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : '#f2f2f2'};
`

const KindChoiceTitle = styled.span<{ $active: boolean }>`
  flex: 1;
  font-size: 13.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ $active, theme }) =>
    $active ? S.activeInk(theme) : theme.colors.text.primary};
`

const KindChoiceRadio = styled.span<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  flex-shrink: 0;
  border: 1.5px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.button.primary : theme.colors.border.default};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.primary : 'transparent'};
  color: ${({ theme }) => theme.colors.button.text};
`

const KindChoiceDesc = styled.span`
  font-size: 12px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

/* 선택 칸인 표지가 사건명 위 112px를 차지해 가장 중요한 칸(사건명)을 밀어냈다 — 비었을 땐 한 줄짜리 놓기 칸 */
const EventCoverStage = styled.div<{ $hasImage: boolean; $dragOver: boolean }>`
  position: relative;
  width: 100%;
  margin: 0 0 14px;
  border-radius: 14px;
  /* 빈 표지 칸의 점선 테 — 폼 맨 위에서 가장 먼저 눈에 걸리는 선이었다. 빈 칸은 옅은 면, 끌어 놓을 때만 테 */
  border: 1px solid
    ${({ $dragOver, theme }) => ($dragOver ? theme.colors.primary : 'transparent')};
  background: ${({ $dragOver, $hasImage, theme }) =>
    $dragOver
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : 'rgba(128, 128, 128, 0.05)'
      : $hasImage
        ? '#171717'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.04)'
          : 'rgba(0, 0, 0, 0.028)'};
  overflow: hidden;
  box-shadow: none;
  cursor: ${({ $hasImage }) => ($hasImage ? 'default' : 'pointer')};
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease;

  ${({ $hasImage, theme }) =>
    !$hasImage &&
    `
      &:hover {
        background-color: ${
          theme.mode === 'dark'
            ? 'rgba(255, 255, 255, 0.07)'
            : 'rgba(0, 0, 0, 0.045)'
        };
      }
    `}
`

const CoverCaption = styled.div`
  position: absolute;
  left: 18px;
  right: 18px;
  bottom: 14px;
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 17px;
    font-weight: 750;
  }
  span {
    flex: none;
    font-size: 12px;
  }
`

const EventCoverEmptyFrame = styled.div<{ $poster?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  padding: 6px 8px 6px 10px;
  box-sizing: border-box;

  /* 등록 페이지 — 표지 한 장 크기의 자리 */
  ${({ $poster, theme }) =>
    $poster &&
    css`
      position: relative;
      flex-direction: column;
      justify-content: center;
      gap: 14px;
      min-height: 250px;
      padding: 20px 20px 52px;
      border: 1px dashed ${theme.colors.border.dark};
      border-radius: 13px;

      > div:first-child {
        flex-direction: column;
        text-align: center;

        > div {
          justify-content: center;
        }
        > div > strong {
          width: 100%;
          font-size: 14px;
        }
      }
    `}
`

const EventCoverEmptyLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`

const EventCoverIconFrame = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  flex-shrink: 0;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
`

const EventCoverCopyCol = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;
  min-width: 0;

  strong {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 12px;
    line-height: 1.4;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const EventCoverEyebrow = styled.em`
  font-style: normal;
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EventCoverFilledFrame = styled.div`
  position: relative;
  width: 100%;
  height: 184px;
  overflow: hidden;

  > img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

const EventCoverScrim = styled.div`
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(0, 0, 0, 0.04) 38%,
    rgba(0, 0, 0, 0.68) 100%
  );
  pointer-events: none;
`

const EventCoverOverlayBar = styled.div`
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  z-index: 1;
`

const EventCoverBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(0, 0, 0, 0.68);
  color: #fafafa;
  font-size: 12px;
  font-weight: 650;
`

const EventCoverOverlayActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
`

const EventCoverOverlayBtn = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid
    ${({ $danger }) =>
      $danger ? 'rgba(248, 113, 113, 0.45)' : 'rgba(255, 255, 255, 0.24)'};
  background: ${({ $danger }) =>
    $danger ? 'rgba(127, 29, 29, 0.78)' : 'rgba(0, 0, 0, 0.72)'};
  color: ${({ $danger }) => ($danger ? '#fecaca' : '#ffffff')};
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;

  &:hover {
    background: ${({ $danger }) =>
      $danger ? 'rgba(153, 27, 27, 0.92)' : 'rgba(0, 0, 0, 0.9)'};
    border-color: ${({ $danger }) =>
      $danger ? '#f87171' : 'rgba(255, 255, 255, 0.45)'};
  }
`

const CoverMediaBtn = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: 8px;
  border: 1px solid
    ${({ $danger, theme }) =>
      $danger
        ? theme.mode === 'dark'
          ? 'rgba(239, 68, 68, 0.35)'
          : 'rgba(239, 68, 68, 0.28)'
        : theme.colors.border.default};
  background: ${({ $danger, theme }) =>
    $danger
      ? theme.mode === 'dark'
        ? 'rgba(239, 68, 68, 0.14)'
        : '#fef2f2'
      : theme.colors.background.primary};
  color: ${({ $danger, theme }) =>
    $danger ? theme.colors.error : theme.colors.text.primary};
  box-shadow: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition:
    border-color 0.14s ease,
    color 0.14s ease,
    background-color 0.14s ease;

  &:hover {
    border-color: ${({ $danger, theme }) =>
      $danger ? theme.colors.error : theme.colors.primary};
    color: ${({ $danger, theme }) =>
      $danger ? theme.colors.error : S.activeInk(theme)};
  }
`

const RelatedEventDateMeta = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#fafafa'};
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  flex-shrink: 0;
`

const DateColumnHeaderRow = styled.div`
  display: flex;
  min-height: 24px;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const DateQuickActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

const DateQuickActionBtn = styled.button`
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.12)' : 'rgba(128, 128, 128, 0.06)'};
    outline: none;
  }
`

function formatLocationCoordinate(lat: number, lng: number): string {
  const latitude = `${lat >= 0 ? '북위' : '남위'} ${Math.abs(lat).toFixed(4)}°`
  const longitude = `${lng >= 0 ? '동경' : '서경'} ${Math.abs(lng).toFixed(4)}°`
  return `${latitude}, ${longitude}`
}

/* 키워드 칸 — 공용 FormInput(38px)을 폼의 본 칸 높이 36에 맞춘다 */
const KeywordInput = styled(S.Input)`
  height: 36px;
`

/**
 * 입력 칸 옆 추가 버튼 — 최소 폭을 맞춰 줄마다 입력 칸의 오른쪽 끝이 한 선에 서게 한다.
 * (버튼 폭이 122·133·118로 달라 상위 사건·연관 사건·위치 칸 끝이 들쭉날쭉했다)
 */
const RowAddButton = styled(S.AddButton)`
  min-width: 136px;
`

const LocationNoteRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
`

const LocationNoteBadge = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const LocationNoteInput = styled(S.Input)`
  flex: 1;
  height: 32px;
  font-size: 12.5px;
`

const LocationClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
    outline: none;
  }
`

const LocationCoordBar = styled.div`
  ${enterMotion()}
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
  padding: 4px 10px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.12)' : 'rgba(128, 128, 128, 0.06)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.25)' : 'rgba(128, 128, 128, 0.18)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  width: fit-content;

  svg {
    color: ${({ theme }) => S.activeInk(theme)};
    flex-shrink: 0;
  }
`

const LocationCoordClearBtn = styled.button`
  border: none;
  background: transparent;
  padding: 0 2px;
  margin-left: 2px;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    text-decoration: underline;
    outline: none;
  }
`

const FormGroupRightCluster = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const EndFollowsHint = styled.span`
  margin-left: 6px;
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SplitRatioGroup = styled.div`
  /* 1179px 이하는 그리드가 1열이라 비율을 바꿔도 아무 변화가 없다 — 숨긴다 */
  @media (max-width: 1179px) {
    display: none !important;
  }

  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)'};
`

const SplitRatioBtn = styled.button<{ $active: boolean }>`
  height: 22px;
  padding: 0 8px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? S.getC(theme).border.default : 'transparent'};
  border-radius: 6px;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? theme.colors.activeLight
        : '#ffffff'
      : 'transparent'};
  box-shadow: none;
  color: ${({ $active, theme }) =>
    $active
      ? `var(--active-domain-text, ${S.activeInk(theme)})`
      : theme.colors.text.tertiary};
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SplitColumnsGrid = styled.div<{
  $ratio?: 'left-wide' | 'equal' | 'right-wide'
  $stackedLeft?: boolean
}>`
  display: grid;
  grid-template-columns: ${({ $ratio }) =>
    $ratio === 'left-wide'
      ? 'minmax(0, 1.18fr) minmax(0, 0.86fr)'
      : $ratio === 'right-wide'
        ? 'minmax(0, 0.86fr) minmax(0, 1.18fr)'
        : 'minmax(0, 1fr) minmax(0, 1fr)'};
  column-gap: 28px;
  align-items: start;
  width: 100%;
  min-width: 0;
  overflow-x: hidden;

  ${({ $stackedLeft }) =>
    !$stackedLeft &&
    css`
      @media (min-width: 1180px) {
        ${S.FormRow} {
          grid-template-columns: 112px minmax(0, 1fr);
          gap: 18px;
        }

        ${DateRangeGrid} {
          grid-template-columns: minmax(0, 1fr);
          gap: 12px;
        }
      }
    `}

  /*
   * 1179px 이하는 1열 — 두 판을 display: contents로 풀어 묶음을 그리드 항목으로 올리고,
   * 순서를 머리 내비·1단 보기와 같은 기본 → 참여 주체 → 맥락으로 맞춘다
   * (판 DOM 그대로면 왼쪽 판 안의 맥락이 참여 주체보다 먼저 나왔다).
   */
  @media (max-width: 1179px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;

    > #event-form-split-left,
    > #event-form-split-right {
      display: contents;
    }

    #event-form-group-basic {
      order: 1;
    }
    #event-form-group-participants {
      order: 2;
    }
    #event-form-group-context {
      order: 3;
    }
    #event-form-group-records {
      order: 4;
    }
  }
`

const splitPaneScrollStyles = () => `
  min-width: 0;
  overflow-x: hidden;
`

const SplitColumnLeft = styled.div`
  ${splitPaneScrollStyles}
`

const SplitColumnRight = styled.div`
  ${splitPaneScrollStyles}

  @media (min-width: 1180px) {
    padding-left: 28px;
    border-left: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RelatedDirectionBadge = styled.span<{
  $lane: 'cause' | 'effect' | 'concurrent'
}>`
  display: inline-flex;
  align-items: center;
  height: 21px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: -0.01em;
  white-space: nowrap;
  flex-shrink: 0;
  color: ${({ $lane, theme }) => {
    if ($lane === 'cause') return theme.mode === 'dark' ? '#fbbf24' : '#b45309'
    if ($lane === 'effect') return theme.colors.primary
    return theme.colors.text.secondary
  }};
  background: ${({ $lane, theme }) => {
    if ($lane === 'cause')
      return theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.16)'
        : 'rgba(245, 158, 11, 0.12)'
    if ($lane === 'effect')
      return theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.1)'
    return theme.mode === 'dark'
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.14)'
  }};
`

const RelatedMemoTextarea = styled(RoleDescriptionTextarea)`
  flex: 1 1 auto;
  min-height: 52px;
  padding: 7px 11px;
  border-radius: 9px;
  font-size: 13px;
  line-height: 1.5;
`

const SplitEditModeHint = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* 실선 — 점선 테는 끌어 놓는 자리(썸네일 업로드·인과 레인·미배정 띠) 전용으로 남긴다 */
/* 빠른 열기 안내 — 상자(테+면) 대신 위 실선 하나. 상자 안 칩 줄이 또 하나의 '버튼 판'처럼 보였다 */
const SplitRecordsGuideBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin-top: 12px;
  padding: 16px 18px;
  border-radius: 16px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(var(--chip-rgb, 99, 102, 241), 0.1)'
      : 'rgba(var(--chip-rgb, 99, 102, 241), 0.055)'};
`

const SplitRecordsPreviewHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 4px;
  border-bottom: none;

  .preview-title {
    font-size: 12.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  .preview-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;

    span {
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: ${({ theme }) => theme.colors.text.secondary};
      background: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(255, 255, 255, 0.85)'};
      border: none;
    }
  }
`

const SplitQuickTypeRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
`

const SplitQuickTypeLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-right: 2px;
`

const SplitQuickTypeChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 13px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition:
    color 0.16s ease,
    background-color 0.16s ease,
    transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);

  &:hover,
  &:focus-visible {
    transform: translateY(-2px);
    color: ${({ theme }) =>
      theme.mode === 'dark'
        ? `var(--chip-text-dark, ${theme.colors.primary})`
        : `var(--chip-text, ${theme.colors.primary})`};
    background: rgba(var(--chip-rgb, 99, 102, 241), 0.16);
    outline: none;
  }

  &:active {
    transform: scale(0.95);
  }
`

const CollapsedClassificationBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-height: 41px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
`

const CollapsedClassificationSummary = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
`

const ClassificationIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: 8px;
  border-radius: 50%;
  color: ${({ theme }) => `var(--active-domain-text, ${S.activeInk(theme)})`};
  background: ${({ theme }) =>
    `rgba(var(--active-domain-rgb, 99, 102, 241), ${theme.mode === 'dark' ? 0.2 : 0.12})`};
`

const CollapsedClassificationBadge = styled.span`
  font-weight: 700;
  color: ${({ theme }) => `var(--active-domain-text, ${S.activeInk(theme)})`};
`

const CollapsedClassificationSub = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CollapsedClassificationKind = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/* 버튼 안 괄호 예시 — 문구는 그대로, 굵기·색만 한 단계 내려 동작 이름(앞부분)이 먼저 읽히게 */
const AddButtonExample = styled.span`
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ─── 사건 연결 3종(정기 시리즈 · 상위 사건 · 연관 사건) ─────────────────────────────
 * 예전엔 셋 다 '입력 칸 + 테 두른 버튼'(빈 상태)·'배지 + 이름 + 날짜 알약 + 변경 버튼 + ✕ + 회색 띠'(고른 상태)로
 * 모양이 같아 어느 줄이 무엇인지 라벨을 읽어야 알았고, 상자·알약·띠가 겹겹이라 복잡했다.
 * 이제 종류마다 아이콘과 색이 하나씩 — 상위 = 겹친 층(남색), 정기 시리즈 = 반복(청록), 연관 = 고리(회색 + 레인 색) —
 * 이고, 고른 카드는 [아이콘 | 이름/종류·날짜 | 변경 ✕] 한 줄 + 필요할 때만 아래 보조 줄.
 */
type LinkTone = 'parent' | 'series'

const LINK_TONE_RGB: Record<LinkTone, string> = {
  parent: '99, 102, 241',
  series: '13, 148, 136',
}

const linkToneText = (tone: LinkTone, theme: DefaultTheme) =>
  tone === 'series'
    ? theme.mode === 'dark'
      ? '#5eead4'
      : '#0f766e'
    : theme.mode === 'dark'
      ? '#e5e5e5'
      : '#1f1f1f'

const LinkedCard = styled.div<{ $tone: LinkTone }>`
  ${enterMotion()}
  --link-rgb: ${({ $tone }) => LINK_TONE_RGB[$tone]};
  --link-text: ${({ $tone, theme }) => linkToneText($tone, theme)};
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 11px;
  padding: 10px 8px 10px 11px;
  border-radius: 12px;
  border: 1px solid rgba(var(--link-rgb), ${({ theme }) => (theme.mode === 'dark' ? 0.3 : 0.2)});
  background: rgba(var(--link-rgb), ${({ theme }) => (theme.mode === 'dark' ? 0.07 : 0.035)});
  min-width: 0;
`

const LinkedIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: rgba(var(--link-rgb), ${({ theme }) => (theme.mode === 'dark' ? 0.2 : 0.12)});
  color: var(--link-text);
`

const LinkedBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const LinkedTitle = styled.span`
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/** 종류 · 날짜 · 기구 · 주기 — 알약 대신 점으로 이은 한 줄 */
const LinkedMeta = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 6px;
  font-size: 11.5px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  > * + *::before {
    content: '·';
    margin-right: 6px;
    color: ${({ theme }) => S.getC(theme).text.muted};
  }
`

const LinkedKicker = styled.span`
  font-weight: 700;
  color: var(--link-text);
`

const LinkedActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

const LinkedTextButton = styled.button`
  height: 28px;
  padding: 0 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: var(--link-text);
    background: rgba(var(--link-rgb), 0.1);
  }
  &:focus-visible {
    outline: 2px solid var(--link-text);
    outline-offset: 1px;
  }
`

/** 고른 카드 아래 보조 줄(이어받기·회차) — 이름 열과 같은 x에서 시작 */
const LinkedSubRow = styled.div`
  grid-column: 2 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: 9px;
  padding-top: 9px;
  border-top: 1px solid rgba(var(--link-rgb), ${({ theme }) => (theme.mode === 'dark' ? 0.18 : 0.12)});
  min-width: 0;

  @media (max-width: 560px) {
    grid-column: 1 / -1;
  }
`

const InheritChipGroup = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

const InheritChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 26px;
  max-width: 100%;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(var(--link-rgb), 0.26);
  background: ${({ theme }) => S.getC(theme).background.content};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--link-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;

  &:hover {
    border-color: rgba(var(--link-rgb), 0.5);
    background: rgba(var(--link-rgb), 0.08);
  }
`

const editionInputCss = ({ theme }: { theme: DefaultTheme }) => `
  height: 30px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid ${S.getC(theme).border.default};
  background: ${S.getC(theme).background.content};
  color: ${theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  min-width: 0;

  &::placeholder {
    color: ${S.getC(theme).text.muted};
  }
  &:focus {
    outline: none;
    border-color: ${S.getC(theme).border.focus};
    box-shadow: none;
  }
`

const EditionNumberInput = styled.input`
  ${editionInputCss}
  width: 130px;
`

const EditionLabelInput = styled.input`
  ${editionInputCss}
  flex: 1 1 200px;
`

/** 빈 정기 시리즈 — 테 없는 '+ 잇기' 줄(테 두른 버튼이 입력 칸 줄들과 같은 모양이라 구분이 안 됐다) */
const LinkEmptyButton = styled.button<{ $tone: LinkTone }>`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: fit-content;
  height: 36px;
  padding: 0 12px 0 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;

  svg {
    color: ${({ $tone, theme }) => linkToneText($tone, theme)};
  }
  &:hover {
    background: rgba(${({ $tone }) => LINK_TONE_RGB[$tone]}, 0.07);
    border-color: rgba(${({ $tone }) => LINK_TONE_RGB[$tone]}, 0.22);
  }
`

/** 검색 칸 앞 종류 아이콘 — 상위(층)·연관(고리)이 같은 모양의 빈 칸으로 보이지 않게 */
const LinkSearchIcon = styled.span`
  position: absolute;
  left: 13px;
  top: 20px;
  transform: translateY(-50%);
  display: inline-flex;
  color: ${({ theme }) => S.activeInk(theme)};
  opacity: 0.75;
  pointer-events: none;
`

const LinkSearchInput = styled(CountryQuickSearchInput)`
  padding-left: 36px;
  border-color: ${({ theme }) => S.getC(theme).border.default};
  background: ${({ theme }) => S.getC(theme).background.content};
`

/** '목록에서 선택하기' 주 선택 트리거 — 커맨드 검색바와 어울리는 절제된 1px 버튼 */
const LinkPickButton = styled(RowAddButton)`
  height: 40px;
  padding: 0 13px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;

  svg {
    color: inherit;
    opacity: 0.8;
  }
  box-shadow: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  font-weight: 650;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.background.primary};
  }
`

/** 연관 사건 목록 — 카드 여러 장 대신 테 하나 + 구분선 */
const RelatedList = styled.div`
  display: flex;
  flex-direction: column;
  margin-bottom: 10px;
  border-radius: 12px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  background: ${({ theme }) => S.getC(theme).background.content};
  overflow: hidden;

  > * + * {
    border-top: 1px solid ${({ theme }) => S.getC(theme).border.light};
  }

  /* 긴 제목은 이름 칸 안에서 줄을 바꾸고 ✕는 첫 줄 오른쪽에 남는다(예전엔 ✕만 홀로 다음 줄로 떨어졌다) */
  ${ParticipantHeaderRow} {
    flex-wrap: nowrap;
    align-items: flex-start;
  }
  ${ParticipantNameWrap} {
    flex: 1 1 auto;
    align-items: flex-start;
  }
  ${ParticipantNameWrap} > * {
    margin-top: 1px;
  }
  ${ParticipantName} {
    flex: 1 1 0;
    margin-top: 0;
    font-size: 13.5px;
    font-weight: 650;
    line-height: 1.4;
  }
  /* 날짜는 알약 대신 이름 뒤 보조 글자 */
  ${RelatedEventDateMeta} {
    height: auto;
    padding: 1px 0 0;
    border: none;
    background: none;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

/** 연관 사건 줄 안의 '관계'·'메모' 라벨 — 같은 폭이라 칩·메모 칸이 한 x에서 시작 */
const RelatedSubLabel = styled.span`
  flex: 0 0 30px;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RelatedMemoRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;

  ${RelatedSubLabel} {
    padding-top: 8px;
  }
`

/* ─── 성격에 맞춘 칸 모양 — 표지 · 제목 · 장소 · 태그 ─────────────────────────────────
 * 모든 칸이 '라벨 + 테 두른 입력 칸 + 버튼'이라 무엇을 쓰는 자리인지 모양으로는 알 수 없었다.
 * 칸·안내·동작은 그대로 두고 겉모양만 각 자료의 성격을 따른다.
 */

/** 표지 — 왼쪽 판 맨 위, 판 폭 그대로(라벨 열에 끼우지 않는다) */
/** 사건명 — 서류 칸이 아니라 글의 제목처럼: 큰 글씨 · 밑줄 하나 */
const TitleBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 2px 0 16px;

  && ${TitleInput} {
    height: 50px;
    padding: 0 2px;
    border: none;
    border-bottom: 2px solid ${({ theme }) => S.getC(theme).border.default};
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 23px;
    font-weight: 750;
    letter-spacing: -0.025em;
    color: ${({ theme }) => theme.colors.text.primary};

    &::placeholder {
      font-weight: 650;
      color: ${({ theme }) => S.getC(theme).text.muted};
    }
    &:hover:not(:focus) {
      border-bottom-color: ${({ theme }) => S.getC(theme).border.hover};
    }
    &:focus {
      border-bottom-color: ${({ theme }) => theme.colors.primary};
      box-shadow: none;
    }
    &[aria-invalid='true'] {
      border-bottom-color: ${({ theme }) => theme.colors.error};
    }
  }

  && ${SubtitleInput} {
    height: 36px;
    padding: 0 30px 0 2px;
    border: none;
    border-bottom: 1px solid ${({ theme }) => S.getC(theme).border.light};
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 15px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.secondary};

    &:hover:not(:focus) {
      border-bottom-color: ${({ theme }) => S.getC(theme).border.hover};
    }
    &:focus {
      border-bottom-color: ${({ theme }) => theme.colors.primary};
      box-shadow: none;
    }
  }

  ${SubtitleFieldGroup} {
    margin-top: 10px;
  }
`

const TitleEyebrow = styled.label`
  display: block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: ${({ theme }) => S.getC(theme).text.secondary};
`

/** 위치 — 깔끔한 1px 테두리 카드 위 [작은 지도 | 장소 이름 · 좌표 · 메모 · 동작] */
const PlaceMapButton = styled.button`
  position: relative;
  min-height: 136px;
  padding: 0;
  border: none;
  border-right: 1px solid ${({ theme }) => S.getC(theme).border.light};
  border-radius: 11px 0 0 11px;
  overflow: hidden;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#fafafa'};
  cursor: pointer;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(128, 128, 128, 0);
    transition: background 0.15s ease;
  }
  &:hover::after {
    background: rgba(128, 128, 128, 0.08);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: -2px;
    box-shadow: none;
  }

  @media (max-width: 560px) {
    min-height: 112px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => S.getC(theme).border.light};
    border-radius: 11px 11px 0 0;
  }
`

const PlaceCard = styled.div<{ $wide?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $wide }) => ($wide ? 'minmax(0, 1fr)' : '152px minmax(0, 1fr)')};
  min-width: 0;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  border-radius: 12px;
  background: ${({ theme }) => S.getC(theme).background.content};
  box-shadow: none;
  transition: border-color 0.16s ease, background-color 0.16s ease;

  &:hover:not(:focus-within) {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }

  /* 등록 페이지 — 장소는 글자 칸이 아니라 지도 위의 한 점이다 */
  ${({ $wide, theme }) =>
    $wide &&
    css`
      && ${PlaceMapButton} {
        height: 240px;
        border-right: none;
        border-bottom: 1px solid ${S.getC(theme).border.light};
        border-radius: 11px 11px 0 0;
      }
    `}

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

/* 핀 없는 지도 — 모눈(지도 종이) 위에 빈 핀 */
const PlaceMapEmpty = styled.span<{ $overMap?: boolean }>`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => S.getC(theme).text.muted};
  background-image:
    linear-gradient(${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0, 0, 0, 0.06)')} 1px, transparent 1px),
    linear-gradient(90deg, ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0, 0, 0, 0.06)')} 1px, transparent 1px);
  background-size: 18px 18px;

  > span {
    display: inline-flex;
    flex-direction: ${({ $overMap }) => ($overMap ? 'row' : 'column')};
    align-items: center;
    gap: ${({ $overMap }) => ($overMap ? '7px' : '4px')};
  }
  ${({ $overMap, theme }) =>
    $overMap &&
    css`
      background: none;
      > span {
        padding: 9px 15px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 650;
        color: ${theme.colors.text.primary};
        background: ${theme.colors.background.primary};
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22);
      }
    `}

  small {
    font-size: 10.5px;
    font-weight: 500;
  }

  svg {
    color: ${({ theme }) => S.getC(theme).text.muted};
  }
`

const PlaceBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 10px 14px 12px;

  ${LocationCoordBar} {
    margin-top: 0;
  }
  ${LocationNoteRow} {
    margin-top: 0;
  }
`

const PlaceNameAnchor = styled(CountryQuickSearchAnchor)`
  flex: none;
  width: 100%;
`

const PlaceNameIcon = styled.span`
  position: absolute;
  left: 0;
  top: 19px;
  transform: translateY(-50%);
  display: inline-flex;
  color: ${({ theme }) => S.activeInk(theme)};
  pointer-events: none;
`

/** 장소 이름 — 카드의 제목 줄(테 없이 밑줄) */
const PlaceNameInput = styled(S.Input)`
  && {
    width: 100%;
    height: 38px;
    padding: 0 2px 0 22px;
    border: none;
    border-bottom: 1px solid ${({ theme }) => S.getC(theme).border.light};
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 15px;
    font-weight: 600;
  }
  &&:hover:not(:focus) {
    border-bottom-color: ${({ theme }) => S.getC(theme).border.hover};
  }
  &&:focus {
    border-bottom-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }
`

const PlaceActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const PlaceActionButton = styled(S.AddButton)`
  height: 30px;
  padding: 0 10px;
  font-size: 12.5px;
`

/** 키워드 — 1px 실선 태그 컨테이너 */
const KeywordTokenBox = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-height: 46px;
  padding: 7px 12px;
  box-sizing: border-box;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  border-radius: 12px;
  background: ${({ theme }) => S.getC(theme).background.content};
  box-shadow: none;
  cursor: text;
  transition: border-color 0.16s ease, background-color 0.16s ease;

  &:hover:not(:focus-within) {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }

  && ${KeywordInput} {
    flex: 1 1 180px;
    min-width: 120px;
    height: 30px;
    padding: 0 4px;
    border: none;
    background: transparent;
    box-shadow: none;
  }

  ${KeywordChip} {
    height: 28px;
    padding: 0 3px 0 8px;
    border-radius: 7px;
    cursor: default;
  }

  ${KeywordClearAllButton} {
    margin-left: auto;
  }
`

const KeywordBoxMark = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-left: 2px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.16)' : 'rgba(128, 128, 128, 0.08)')};
  color: ${({ theme }) => S.activeInk(theme)};
  font-size: 13px;
  font-weight: 800;
`

const KeywordHash = styled.span`
  margin-right: 1px;
  font-weight: 700;
  color: ${({ theme }) => S.activeInk(theme)};
  opacity: 0.7;
`

/* ─── 개요 설명 · 사건 연결 계보 ───────────────────────────────────────────── */

/** 개요 — 줄 노트 패턴 대신 깔끔한 1px 보더 편집 시트 */
const OverviewSheet = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  border-radius: 12px;
  background: ${({ theme }) => S.getC(theme).background.content};
  box-shadow: none;
  overflow: hidden;
  transition: border-color 0.16s ease, background-color 0.16s ease;

  &:hover:not(:focus-within) {
    border-color: ${({ theme }) => S.getC(theme).border.hover};
  }
  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: none;
  }

  && ${OverviewTextarea} {
    min-height: 124px;
    padding: 13px 16px;
    border: none;
    border-radius: 0;
    box-shadow: none;
    resize: none;
    font-size: 14.5px;
    line-height: 1.65;
    color: ${({ theme }) => theme.colors.text.primary};
    background-color: transparent;
    background-image: none;
  }

  ${OverviewFooterRow} {
    margin: 0;
    padding: 6px 12px 8px 16px;
    border-top: 1px solid ${({ theme }) => S.getC(theme).border.light};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#fafbfc'};
  }
`

/*
 * 사건 연결 타임라인 체인 (선전포고 모달의 DominoChainStack · ChainNode 패턴 계승)
 * 좌측에 세로 타임라인 축과 색깔 노드(상위=남색 · 이 사건=초록 · 연관=주황)를 세우고
 * 각 단계가 칼럼 전체 가로폭을 시원하게 쓰도록 구성한다.
 */
const ThisEventNode = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;

  strong {
    font-size: 16px;
    font-weight: 750;
    line-height: 1.2;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &&&::before {
    left: 2px;
    top: 2px;
    width: 14px;
    height: 14px;
    border-color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.text.primary};
  }
`

const LinkTree = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;

  /* 왼쪽 계보 선 — 줄마다 빈 마디, 가운데 '이 사건'만 찬 마디 */
  && > * {
    position: relative;
    padding: 0 0 0 30px;
  }
  && > *::before {
    content: '';
    position: absolute;
    left: 4px;
    top: 4px;
    width: 10px;
    height: 10px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 2px solid ${({ theme }) => theme.colors.border.dark};
    background: ${({ theme }) => theme.colors.background.primary};
    z-index: 1;
  }
  && > *:not(:last-child)::after {
    content: '';
    position: absolute;
    left: 8px;
    top: 14px;
    bottom: -22px;
    width: 2px;
    background: ${({ theme }) => theme.colors.border.default};
  }

  && > ${S.FormRow} {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-bottom: none;
  }

  && > ${S.FormRow} > ${S.FormLabel} {
    padding-top: 0;
    font-size: 13px;
    font-weight: 750;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  && > ${S.FormRow} > ${S.FormField} {
    width: 100%;
    min-width: 0;
  }
`

const BasicFormSection = styled(S.FormSection)<{ $stackedFields?: boolean }>`
  ${({ $stackedFields }) =>
    $stackedFields &&
    css`
      && ${S.FormRow} {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }

      && ${S.FormRow} > ${S.FormLabel} {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        padding-top: 0;
        font-size: 13px;
        font-weight: 750;
      }

      && ${S.PeriodBadge} {
        margin-top: 0;
      }
    `}
`

/* ─── 상위 사건 타임라인 탐색 보드 & 연결 스팬 카드 ───────────────────────────── */

const ParentTimelineExplorer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0;
  border: none;
  background: transparent;
  box-shadow: none;
`

const ParentTimelineExplorerHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
`

const ParentTimelineExplorerLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 750;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e5e5' : S.activeInk(theme)};
`

const ParentTimelineEraContextPill = styled.span<{ $hasDate?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: ${({ $hasDate, theme }) =>
    $hasDate
      ? theme.mode === 'dark'
        ? '#e5e5e5'
        : S.activeInk(theme)
      : theme.colors.text.tertiary};
  background: ${({ $hasDate, theme }) =>
    $hasDate
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.09)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(255, 255, 255, 0.85)'};
`

const ParentTimelineSearchBarRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;

  ${LinkPickButton} {
    height: 40px;
    padding: 0 15px;
    border-radius: 11px;
    font-size: 13px;
  }
`

const ParentTimelineSearchInput = styled(LinkSearchInput)`
  && {
    height: 40px;
    border-radius: 11px;
    font-size: 13.5px;
    padding-left: 36px;
    background: transparent;
  }
`

const ParentTimelineQuickResultBtn = styled.button<{ $active?: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 13px;
  border: none;
  border-radius: 10px;
  text-align: left;
  font: inherit;
  cursor: pointer;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.2)'
        : 'rgba(128, 128, 128, 0.08)'
      : 'transparent'};
  transition: background-color 0.14s ease;
`

const ParentResultSpanPill = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e5e5' : S.activeInk(theme)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.2)'
      : 'rgba(128, 128, 128, 0.1)'};
`

const ParentResultSpanLine = styled.i`
  display: inline-block;
  width: 10px;
  height: 2px;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.55;
`

const ParentResultTitle = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ParentResultConnectTag = styled.span`
  flex: none;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => S.activeInk(theme)};
`

const ParentTimelineSuggestionsWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const ParentTimelineSuggestionsTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const ParentTimelineSuggestionsLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ParentTimelineSuggestionGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 9px;
`

const ParentTimelineSuggestionCard = styled.button`
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  min-height: 68px;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.light};
  box-shadow: none;
  text-align: left;
  font: inherit;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.03)'
      : '#fafafa'};
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : 'rgba(128, 128, 128, 0.06)'};

    .dot {
      left: 65%;
    }
    .action {
      color: ${({ theme }) => S.activeInk(theme)};
    }
  }
`

const ParentSuggestionTrackRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;

  .year {
    flex: none;
    font-size: 11.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e5e5e5' : S.activeInk(theme)};
  }

  .rail {
    position: relative;
    flex: 1 1 auto;
    height: 3.5px;
    border-radius: 999px;
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.28)'
        : 'rgba(128, 128, 128, 0.18)'};
  }

  .dot {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.text.primary};
    transform: translate(-50%, -50%);
    transition: left 0.22s ease;
  }
`

const ParentSuggestionBottomRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  strong {
    font-size: 14px;
    font-weight: 750;
    letter-spacing: -0.01em;
    color: ${({ theme }) => theme.colors.text.primary};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .action {
    flex: none;
    font-size: 11.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.tertiary};
    transition: color 0.15s ease;
  }
`

const ParentTimelineSelectedCard = styled.div`
  ${enterMotion()}
  --link-rgb: 99, 102, 241;
  --link-text: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.208)'
        : 'rgba(128, 128, 128, 0.24)'};
  box-shadow: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.1)'
      : 'rgba(128, 128, 128, 0.045)'};
  min-width: 0;
`

const ParentTimelineTopBar = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
`

const ParentTimelineTitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
`

const ParentTimelineIconBadge = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.22)'
      : '#ffffff'};
  color: var(--link-text);
  box-shadow: none;
`

const ParentTimelineTitleTextWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const ParentTimelineEyebrowRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const ParentTimelineKickerBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 750;
  color: var(--link-text);
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.24)'
      : 'rgba(128, 128, 128, 0.12)'};
`

const ParentTimelineRangeText = styled.span`
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ParentTimelineSelectedTitle = styled.strong`
  font-size: 15.5px;
  font-weight: 800;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ParentConnectedSpanBox = styled.div<{ $warning?: boolean }>`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 11px;
  padding: 10px 14px;
  border-radius: 12px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(0, 0, 0, 0.42)'
      : 'rgba(255, 255, 255, 0.82)'};
`

const ParentSpanEndpoint = styled.span<{ $alignRight?: boolean }>`
  font-size: 11.5px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  text-align: ${({ $alignRight }) => ($alignRight ? 'right' : 'left')};
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ParentConnectedRail = styled.div`
  position: relative;
  height: 6px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(128, 128, 128, 0.16)'};
`

const ParentRailTick = styled.span`
  position: absolute;
  top: -2px;
  width: 1px;
  height: 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.18)'
      : 'rgba(128, 128, 128, 0.24)'};
`

const ParentConnectedHighlight = styled.div<{ $warning?: boolean }>`
  position: relative;
  height: 100%;
  min-width: 12px;
  border-radius: 999px;
  background: ${({ $warning, theme }) =>
    $warning ? '#f59e0b' : theme.colors.primary};
`

const ParentConnectedPulseNode = styled.span<{ $warning?: boolean }>`
  position: absolute;
  top: 50%;
  left: 50%;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: ${({ $warning, theme }) =>
    $warning ? '#f59e0b' : theme.colors.primary};
  border: 2px solid #ffffff;
  box-shadow: none;
`

const ParentConnectedPendingNode = styled.span`
  position: absolute;
  top: 50%;
  left: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1f1f1f' : '#ffffff'};
  border: 2px dashed ${({ theme }) => theme.colors.primary};
`

const ParentTimelinePositionCaption = styled.div`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ParentTimelineInheritRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding-top: 8px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(128, 128, 128, 0.14)'};

  ${InheritChip} {
    height: 30px;
    padding: 0 11px;
    font-size: 12px;
    font-weight: 650;
  }
`

/*
 * 열린 표지 제목 묶음 — 어두운 상자·테두리 없이 모달 바닥에 바로 큰 활자로 쓴다.
 * 포커스하거나 글자를 채우면 분야 색 잉크 선(TitleInkLine)이 왼쪽에서 오른쪽으로 탄성 있게 뻗는다.
 */
const TitleInputStage = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
`

const TitleInkLine = styled.span<{ $active?: boolean; $error?: boolean }>`
  position: relative;
  display: block;
  width: 100%;
  height: 2px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.09)'};
  overflow: hidden;

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: ${({ $error, theme }) =>
      $error
        ? theme.colors.error
        : 'rgb(var(--hero-rgb, 99, 102, 241))'};
    transform: scaleX(${({ $active, $error }) => ($active || $error ? 1 : 0)});
    opacity: ${({ $active, $error }) => ($active || $error ? 1 : 0)};
    transform-origin: left center;
    transition:
      transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.2s ease,
      background-color 0.2s ease;
  }

  ${TitleInputStage}:focus-within &::after {
    transform: scaleX(1);
    opacity: 1;
  }
`

const HeroTitleBlock = styled(TitleBlock)<{ $filled?: boolean }>`
  && {
    gap: 6px;
    padding: 0;
  }

  && ${TitleEyebrow} {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 12.5px;
    letter-spacing: 0.02em;
  }

  && ${TitleInput} {
    height: 48px;
    padding: 0;
    border: none;
    box-shadow: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    caret-color: rgb(var(--hero-rgb, 99, 102, 241));
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.028em;
    text-shadow: none;

    &::placeholder {
      color: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.26)' : 'rgba(0, 0, 0, 0.25)'};
      font-weight: 700;
    }
    &:hover:not(:focus),
    &:focus,
    &[aria-invalid='true'] {
      border: none;
      box-shadow: none;
    }

    @media (max-width: 560px) {
      font-size: 22px;
      height: 44px;
    }
  }

  && ${SubtitleFieldGroup} {
    margin-top: 8px;
  }

  && ${SubtitleFieldLabel} {
    color: ${({ theme }) => theme.colors.text.secondary};
    font-size: 12px;

    span {
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }

  && ${SubtitleInput} {
    height: 36px;
    padding-left: 0;
    border: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
    border-radius: 0;
    box-shadow: none;
    background: transparent;
    font-size: 15px;
    color: ${({ theme }) => theme.colors.text.secondary};
    caret-color: rgb(var(--hero-rgb, 99, 102, 241));
    transition: border-color 0.16s ease;

    &::placeholder {
      color: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.32)'};
    }
    &:hover:not(:focus) {
      border: none;
      border-bottom: 1px solid ${({ theme }) => theme.colors.border.default};
      box-shadow: none;
    }
    &:focus {
      border: none;
      border-bottom: 1px solid rgb(var(--hero-rgb, 99, 102, 241));
      box-shadow: none;
    }
  }

  && ${SubtitleSplitBtn}, && ${SubtitleClearBtn} {
    border: none;
    color: ${({ theme }) => S.activeInk(theme)};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(128, 128, 128, 0.18)' : 'rgba(128, 128, 128, 0.1)'};
  }

  && ${S.ErrorMessage} {
    color: ${({ theme }) => theme.colors.error};
  }
`

/** 표지 아래 — 제목 자동 추천·비슷한 사건 */
const HeroBelow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 8px;

  &:empty {
    display: none;
  }
`

/** 필수 진행 고리 — 테두리 없는 소프트 알약, 셋 다 채우면 에메랄드로 전환 */
const HeroProgress = styled.span<{ $done: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 11px 0 7px;
  border-radius: 999px;
  border: none;
  background: ${({ $done, theme }) =>
    $done
      ? '#10b981'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.055)'};
  color: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.text.secondary)};
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition:
    background 0.3s ease,
    color 0.3s ease,
    transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);

  svg {
    transform: rotate(-90deg);
  }
  .track {
    fill: none;
    stroke: ${({ $done, theme }) =>
      $done
        ? 'rgba(255, 255, 255, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.18)'
          : 'rgba(0, 0, 0, 0.14)'};
    stroke-width: 3;
  }
  .bar {
    fill: none;
    stroke: ${({ $done, theme }) => ($done ? '#ffffff' : theme.colors.primary)};
    stroke-width: 3;
    stroke-linecap: round;
    transition: stroke-dasharray 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
`

/* ─── 성격별 플레이북 키워드 스파크 칩 ───────────────────────────── */

/** 이름·참여국에서 뽑은 추천과 분야 추천을 한 흐름으로 잇는다(두 줄로 끊기지 않게) */
const KeywordSuggestFlow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;

  &:empty {
    display: none;
  }
  && > * {
    display: contents;
  }
`

const DomainKeywordSparkRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
`

const DomainKeywordSparkChip = styled.button`
  display: inline-flex;
  align-items: center;
  height: 27px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => S.getC(theme).border.default};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => S.getC(theme).background.content};
  box-shadow: none;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    color: ${({ theme }) => S.activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.14)'
        : 'rgba(128, 128, 128, 0.06)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const Step4SidesInductionBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding: 11px 14px;
  border-radius: 11px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.28)'
        : 'rgba(128, 128, 128, 0.2)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.11)'
      : 'rgba(128, 128, 128, 0.055)'};
`

const Step4InductionTextGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
  flex: 1 1 220px;
`

const Step4InductionPill = styled.span<{ $done?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.02em;
  flex-shrink: 0;
  background: ${({ theme, $done }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(16, 185, 129, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.14)'};
  color: ${({ theme, $done }) =>
    $done
      ? theme.mode === 'dark'
        ? '#6ee7b7'
        : '#047857'
      : theme.mode === 'dark'
        ? '#e5e5e5'
        : '#1f1f1f'};
`

const Step4InductionCopy = styled.span`
  font-size: 12.5px;
  font-weight: 550;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Step4InductionJumpBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.227)'
        : 'rgba(128, 128, 128, 0.28)'};
  background: ${({ theme }) => theme.colors.background.primary};
  color: ${({ theme }) => S.activeInk(theme)};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 140ms ease, background 140ms ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.18)'
        : 'rgba(128, 128, 128, 0.08)'};
  }
`

const CountryStudioStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  min-width: 0;
`

const SelectedNationsHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
`

const SelectedNationsLabelGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const SelectedNationsKicker = styled.span`
  font-size: 13px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SelectedNationsCountBadge = styled.span<{ $filled?: boolean }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: ${({ $filled, theme }) =>
    $filled
      ? theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.12)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.05)'};
  color: ${({ $filled, theme }) =>
    $filled
      ? theme.mode === 'dark'
        ? '#e5e5e5'
        : S.activeInk(theme)
      : theme.colors.text.tertiary};
`

const SelectedNationsActionRow = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const NationEmptyStageBox = styled.div`
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 15px 18px;
  border-radius: 14px;
  border: 1.5px dashed ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.024)'
      : 'rgba(0, 0, 0, 0.02)'};
`

const NationEmptyIconCircle = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  flex-shrink: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.2)'
      : 'rgba(128, 128, 128, 0.1)'};
  color: ${({ theme }) => S.activeInk(theme)};
`

const NationEmptyTextCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  strong {
    font-size: 13.5px;
    font-weight: 750;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 12px;
    line-height: 1.45;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`
