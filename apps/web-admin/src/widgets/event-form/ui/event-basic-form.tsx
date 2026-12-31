/**
 * 사건 기본 정보 폼 **본체** — 셸(페이지·모달) 중립.
 *
 * 정책: 등록은 *기본 정보*(사건명·기간·카테고리·썸네일·키워드·관련 국가)만 받고,
 * 나머지(본문·참여 인물·군사 모듈·상위/하위 사건 등)는 모두 *상세 페이지에서 인라인*으로
 * 등록한다. 과거의 거대한 다단계 폼(군사/외교/관계/위치 스텝)은 상세 인라인 편집으로
 * 대체되어 제거되었다.
 *
 * 이 컴포넌트는 **폼 필드만** 렌더한다. 헤더·저장 버튼·로딩 오버레이·저장 후 이동은
 * 셸의 몫이다(`PersonRegisterView`가 폼 본체만 렌더하고 모달/페이지 외곽을 셸이 감싸는
 * 사내 선례와 동일한 분리). 셸은 다음으로 본체와 대화한다:
 *  - `formRef.current.submit()` — 저장 실행 (`<form>` 래핑을 쓰지 않으므로 Enter 암시적
 *    제출이 생기지 않는다)
 *  - `onStateChange` — 로딩/제출/유효성/첫 에러를 셸의 버튼·오버레이에 반영
 *  - `onDirtyChange` — 셸의 이탈 가드(useBlocker·모달 닫기 confirm)에 반영
 *  - `onSaved(eventId, mode)` — 저장 성공. **이동은 셸이 결정한다.**
 *
 * 저장 성공 시 캐시 시딩·상세 프리페치는 셸 종류와 무관하게 **항상** 수행한다.
 * (예전엔 `onSuccess` 콜백이 주어지면 통째로 건너뛰어, 콜백 경로를 쓰는 순간
 *  '등록 직후 무로딩 상세 진입'이 조용히 회귀하는 구조였다.)
 */
import React, { Suspense, lazy, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowLeft, FiArrowRight, FiRotateCcw } from 'react-icons/fi'
import styled from 'styled-components'

import { personKeys } from '@/entities/person/query-keys'
import { militaryUnitQueryKeys } from '@/entities/military-unit'
import { invalidateGamification } from '@/entities/gamification'
import {
  upsertFormHistoricalCountry,
  useFormEntities,
} from '@/entities/event-form/model'
import { pickEnclosing } from '../lib/enclosing-events'
import { buildEventSubmitData, checkBasicInfo, validateBasicInfo } from '@/features/event-create/lib'
import {
  type EventCountryParticipant,
  participantKey,
  recordRecentParticipants,
  roleDescriptionPlaceholderForType,
  toParticipants,
} from '@/entities/event/model'
import { useBasicInfoForm } from '@/features/event-form/model'
import {
  EVENT_DOMAINS,
  type EventDomainKey,
  isEventDomainKey,
} from '@/entities/event/model/event-domain'
import {
  EVENT_TYPES,
  type EventFacetKey,
  type EventTypeKey,
  defaultDomainForType,
  formatDomainPath,
  isEventTypeKey,
  recordRecentClassification,
  subtypesForDomain,
  suggestClassificationFromTitle,
  typeFacets,
} from '@/entities/event/model/event-type-registry'
import {
  type EventRelatedDraft,
  type RegisterFacetDrafts,
  type SideSlot,
  buildParentRecordsImportPlan,
  commitRegisterFacets,
  emptyRegisterFacetDrafts,
  hasAnyFacetDraft,
  hasPopulatedSidesDraft,
  inferDefaultRelationRole,
  pruneFacetDraftsForType,
  relatedPersonsPayload,
  stripStatehoodRoles,
  suggestSideAssignment,
} from '@/features/event-facets/model/register-facets'
import type { BasicInfoResetOptions } from '@/features/event-form/model/useBasicInfoForm'
import {
  type EventDetail,
  eventDetailQueryOptions,
} from '@/pages/events/detail/use-event-detail'
import { LocationPickerModal, parseCoordinateInput } from '@/pages/events/detail/components/location-picker-modal'
import { EventSeriesLinkModal } from '@/pages/events/detail/components/series-flow-strip'
import { recordRecentLocation } from '@/pages/events/detail/components/location-text.lib'
import { cityApi } from '@/shared/api/city'
import { getApiConnection } from '@/shared/api/client'
import { eventKeys } from '@/shared/api/event-query-keys'
import { getEventSeriesById } from '@/shared/api/event-series'
import {
  getOrganizationById,
  getOrganizationCountryMemberships,
  resolveOrganizationMembershipRoleAtYear,
} from '@/shared/api/organizations'
import {
  type EventLinkCandidate,
  type EventResponseDto,
  createEvent,
  getEventById,
  getEventLinkCandidates,
  updateEvent,
} from '@/shared/api/events'
import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value'
import { signedYearFromIsoLike } from '@/shared/lib/country-period'
import {
  formatDateRange,
  isoToDateInput,
  isoToTimeInput,
} from '@/shared/lib/iso-date'
import { CountryPicker } from '@/shared/ui/country-picker'
import type { DatePickerPrecision } from '@/shared/ui/date-picker/date-picker-modal'
import {
  assistEventForm,
  assistEventOverview,
  type EventFormAssistParticipant,
  type EventFormAssistSideSlot,
  type EventFormAssistUnmatchedMilitaryUnit,
  type EventFormAssistUnmatchedOrganization,
  type EventFormAssistUnmatchedPerson,
  type EventFormAssistUnmatchedRelatedEvent,
} from '@/shared/api/ai-copilot'
import { eventDateLabel } from '@/shared/lib/event-date-label'
import {
  AiFormAssistPanel,
  AiInlineQuickFillButton,
} from '@/shared/ui/ai-form-assist-bar'
import {
  SelectModal,
  type SelectOption,
} from '@/shared/ui/select-modal/select-modal'
import { TOAST_DURATION, notify } from '@/shared/ui/toast'
import {
  type EventDraftSnapshot,
  formatDraftRelativeTime,
  useEventDraft,
  writeEventDraft,
} from '@/widgets/event-form/lib/use-event-draft'
import {
  countBatchReadyAiCandidates,
  runBatchCreateAiCandidates,
} from '@/widgets/event-form/lib/batch-create-ai-candidates'
import {
  EventAiStudioSidebar,
  type EventAiFillScope,
} from '@/widgets/event-form/ui/event-ai-studio-sidebar'
import { BasicInfoSection } from '@/widgets/event-form/ui/basic-info-section'
import { CoreRecordsGroup } from '@/widgets/event-form/ui/core-records-group'
import { DomainEntryStage } from '@/widgets/event-form/ui/domain-entry-stage'
import { EventTypeField } from '@/widgets/event-form/ui/event-type-field'
import {
  UnmatchedEntityCandidates,
  type UnmatchedOrganizationMatch,
  type UnmatchedRelatedEventMatch,
} from '@/widgets/event-form/ui/unmatched-entity-candidates'
import {
  type LinkedMilitaryUnitTarget,
  UnmatchedMilitaryUnitCandidates,
} from '@/widgets/event-form/ui/unmatched-military-unit-candidates'
import {
  type LinkedPersonSummary,
  UnmatchedPersonCandidates,
} from '@/widgets/event-form/ui/unmatched-person-candidates'
import {
  type AiFilledKey,
  type AiFilledValues,
  canAiFill,
  listAiFilled,
  untouchedAiFields,
} from '@/widgets/event-form/lib/ai-filled'
import { AiFilledContext } from '@/widgets/event-form/ui/ai-filled-mark'
import {
  AiFoundContext,
  type AiFoundKind,
  aiFoundRowId,
  type AiFoundValue,
} from '@/widgets/event-form/ui/ai-found'
import { AiFoundModal } from '@/widgets/event-form/ui/ai-found-modal'
import { useMediaQuery } from '@/shared/hooks/use-media-query.hook'
import { AiAssistSheet } from '@/widgets/event-form/ui/ai-assist-sheet'
import { AiFoundBlock } from '@/widgets/event-form/ui/ai-found-block'
import { activeInk } from '@/pages/events/create/event-create.styles'
import { useHistoricalCountryFormModal } from '@/widgets/historical-country/historical-country-form/model/use-historical-country-form-modal.hook'

const LazyInlineHistoricalCountryFormModal = lazy(() =>
  import(
    '@/widgets/historical-country/historical-country-form/ui/historical-country-form-modal'
  ).then((mod) => ({ default: mod.HistoricalCountryFormModal })),
)
import {
  AiDraftReviewBar,
  EventFormGroundingChecks,
  groundingInputFromDraft,
  personGroundingOf,
  useEventFormGrounding,
} from '@/widgets/event-form/ui/event-form-grounding-strip'

/** 편집 로드 시 서버에서 받은 이미지(보존 대상 — 캡션·출처·정렬 포함) */
interface LoadedEventImage {
  imageUrl: string
  caption?: string
  source?: string
  order?: number
  isPrimary?: boolean
}

/**
 * 상위 사건 프리셋 — '부모에서 가지를 낳는' 트리 등록의 공개 계약.
 * 상세 '새 하위 사건 만들기'와 트리 뷰(W3)가 **정확히 이 형태**로 소비한다.
 */
export interface EventParentPreset {
  id: string
  title: string
  /** 상위 사건의 분야(선택) — 주어지면 초기 분야로 바로 채워진다(없으면 parentDetail 조회 시 반영) */
  domain?: EventDomainKey | string | null
  /** '+ 이 국면에 사건'으로 열었을 때 자동 배정할 국면 id (연속 등록·전체 화면 전환에도 유지) */
  phaseId?: string | null
  /** 지정된 국면 라벨 (예: '3국면 기사단의 마지막 반격과 올슈틴 공방전') */
  phaseTitle?: string | null
  /** 지정된 국면의 시작 시점 ISO 힌트 (예: '1520-11-01') */
  phaseStartDate?: string | null
  /** 지정된 국면의 시작 시점 정밀도 */
  phaseStartPrecision?: DatePickerPrecision | null
}

/** 셸이 본체에 명령하는 통로 — 저장 버튼이 셸에 있으므로 필요 */
export interface EventBasicFormHandle {
  /** 저장 실행. 유효하지 않으면 에러 표시만 하고 아무 일도 일어나지 않는다. */
  submit: () => Promise<void>
  /** 저장하지 않고 빠진 칸마다 이유만 표시한다 */
  showErrors?: () => void
  /**
   * 폼 비우기 — 모달의 "사건 계속 등록"처럼 언마운트 없이 다음 입력을 받을 때.
   * 비운 상태가 새 기준선이 되므로 곧바로 dirty가 풀린다.
   */
  reset: (options?: BasicInfoResetOptions) => void
  /** 작성 내용을 유지한 채 첫 단계 '분야 카드 보드'를 다시 연다 */
  openDomainIntro?: (subStep?: 1 | 2) => void
  /** 4단계 위저드 모달에서 STEP 3(사건 내용) ↔ STEP 4(진영·세부 기록) 화면을 전환한다 */
  goToStep?: (step: 3 | 4) => void
  /** 5스텝 전용 스튜디오 페이지에서 Step 2(기본) ~ Step 5(맥락·위치) 화면을 전환한다 */
  goToStudioStep?: (step: 2 | 3 | 4 | 5) => void
  /** AI 초안 도우미 패널 열기/닫기 전환 */
  toggleAiAssist?: () => void
  /** AI 초안 도우미 패널 명시적 열기 */
  openAiAssist?: () => void
  /** 중복 의심이 없는 미등록 인물·군부대 후보 일괄 생성·연결 */
  batchCreateReadyCandidates?: (options?: {
    onProgress?: (completed: number, total: number) => void
  }) => Promise<{
    createdCount: number
    skippedCount: number
  }>
  /** '저장 후 이어서 등록'으로 예약한 연관 사건 제목 — 저장 완료 창이 버튼 이름에 쓴다 */
  getQueuedNextRelatedTitle?: () => string | null
  /** 현재 입력 스냅샷을 즉시 localStorage 초안에 기록(모달 → 전체 화면 스튜디오 전환용) */
  flushDraftToStorage?: () => boolean
}

/** 셸이 헤더·버튼·오버레이를 그리는 데 필요한 본체 상태 */
export interface EventBasicFormState {
  isEditMode: boolean
  /** 편집 모드에서 기존 사건을 불러오는 중 */
  isLoading: boolean
  isSubmitting: boolean
  /** 저장 가능 여부 */
  isValid: boolean
  /** 저장 불가 사유 중 첫 번째 (버튼 title 용) */
  firstError?: string
  /** 아직 비어 있는 필수 입력 항목 수 (사건명·기간·분야 중 미충족 개수) */
  missingCount?: number
  /** 지금 적힌 사건명 — 등록 페이지 제목이 된다 */
  titleText?: string
  /** 신규 등록 임시 자동저장 시각(ms) — 있으면 셸 푸터에 '자동 저장됨' 표시 */
  draftSavedAt?: number | null
  /** 현재 연결된 상위 사건 id */
  parentEventId?: string | null
  /** 현재 연결된 상위 사건명 (신규 등록 헤더 배지 표시용) */
  parentEventTitle?: string | null
  /** 현재 연결된 상위 사건의 지정 국면 라벨 */
  parentPhaseTitle?: string | null
  /** 현재 연결된 연관 사건 건수 (신규 등록 헤더 배지 표시용) */
  relatedEventsCount?: number
  /** 참여 주체 섹션에 입력된 항목 수 (헤더 섹션 탭 배지 표시용) */
  participantsSectionCount?: number
  /** 맥락·부가 섹션에 입력된 항목 수 (헤더 섹션 탭 배지 표시용) */
  contextSectionCount?: number
  /** STEP 4 진영·맞춤 기록 섹션에 입력된 항목 수 (헤더 섹션 탭 배지 표시용) */
  recordsSectionCount?: number
  /** 현재 첫 단계 '분야 카드 선택 화면'이 열려 있는지 여부 */
  isDomainIntroActive?: boolean
  /** 분야 카드 선택 화면 안의 하위 단계 (1: 1차 분야, 2: 2차 세부 분야) */
  activeIntroSubStep?: 1 | 2
  /** 분야 카드 선택 화면 2단계에서 미리 고른 1차 분야 */
  activeIntroDomain?: EventDomainKey | null
  /** 4단계 위저드의 내용 작성 단계 번호 (3: 기본·참여국, 4: 진영·맥락) */
  activeContentStep?: 3 | 4
  /** 현재 선택된 사건 분야 키 */
  selectedDomain?: EventDomainKey | ''
  /** 현재 선택된 2차 세부 분야 키 */
  selectedEventType?: EventTypeKey | null
  /** AI 초안 도우미 패널 열림 여부 */
  isAiAssistOpen?: boolean
  /** AI 초안 작성 진행 중 여부 */
  isAiAssistLoading?: boolean
  /** AI가 남긴 미등록 확인 대기 후보 총 건수 (헤더 배지 표시용) */
  aiPendingCount?: number
  /** 원클릭 일괄 생성 가능한 확실한 신규 후보(인물·군부대) 건수 */
  aiBatchReadyCount?: number
  /** 5스텝 전용 스튜디오의 현재 본문 스텝 번호 (2: 기본, 3: 참여국, 4: 진영·인물, 5: 맥락·위치) */
  activeStudioStep?: 2 | 3 | 4 | 5
  /** 현재 분야·세부 유형에 4단계(진영·인물·주체)가 필요한지 여부 */
  hasActorsStep?: boolean
  /** 분야·세부 유형에 맞춘 4단계 라벨 (예: '진영 · 인물', '조약 · 인물', '인물 · 주체') */
  actorsStepLabel?: string
  /** 5스텝별 AI 미등록 확인 대기 건수 */
  aiPendingByStep?: {
    step3Countries: number
    step4Actors: number
    step5Context: number
  }
}

export interface EventBasicFormProps {
  /** 편집 대상 사건 id. 없으면 신규 등록. */
  eventId?: string
  /** 셸이 `submit()`을 호출하기 위한 핸들 */
  formRef?: React.RefObject<EventBasicFormHandle | null>
  /** 미저장 변경 여부 통지 — 셸의 이탈 가드용 */
  onDirtyChange?: (isDirty: boolean) => void
  /** 로딩·제출·유효성 통지 — 셸의 버튼/오버레이용 */
  onStateChange?: (state: EventBasicFormState) => void
  /** 저장 성공. 캐시 시딩·프리페치는 이미 끝난 상태로 호출된다. 이동은 셸이 결정. */
  onSaved?: (eventId: string, mode: 'create' | 'edit') => void
  /**
   * 편집 모드 로드 성공 토스트 표시 여부(기본 true).
   * 모달 셸은 열 때마다 마운트라 매번 뜨므로 끄고 셸 subtitle로 대체할 것.
   */
  notifyOnLoad?: boolean
  /**
   * 상위 사건 프리셋(신규 등록 전용) — 전달되면 '상위 사건' 필드가 이 값으로 채워진 채
   * 열린다(사용자가 해제·변경 가능). 마운트 시점에만 읽는 초기값이며, dirty 기준선에
   * 포함되어 '열자마자 dirty' 오판이 생기지 않는다. 편집 모드에서는 무시된다.
   */
  initialParent?: EventParentPreset
  /** 목록·조망 등 진입 지면의 분야 필터 프리필(신규 등록 전용) */
  initialDomain?: EventDomainKey | string | null
  /** 목록·조망 등 진입 지면의 세부 분야 필터 프리필(신규 등록 전용) */
  initialEventType?: EventTypeKey | string | null
  /** 목록·조망 등 진입 지면의 참여국 필터 프리필(신규 등록 전용) */
  initialCountries?: EventCountryParticipant[]
  /** 상세 '새 관련 사건 등록' 등 진입 지면의 연관 사건 프리필(신규 등록 전용) */
  initialRelatedEvents?: EventRelatedDraft[]
  /** 정기 시리즈 차기 회차 원클릭 등록 프리필(신규 등록 전용) */
  initialSeriesPrefill?: {
    seriesId?: string | null
    seriesEdition?: number | null
    seriesEditionLabel?: string | null
    title?: string | null
    startDate?: string | null
    startDatePrecision?: DatePickerPrecision | null
    location?: string | null
    organizationId?: string | null
  }
  /** 모달 셸에서 전달하는 레이아웃 모드 ('split': 좌우 2단 분할, 'single': 1단 세로) */
  layoutMode?: 'single' | 'split'
  /** 2단 분할 좌우 비율 — 모달 머리 더보기에서 정한다 */
  splitRatio?: 'left-wide' | 'equal' | 'right-wide'
  /** 신규 빈 등록일 때 '분야 카드 선택 화면(Step 0)'을 먼저 열지 여부 */
  enableDomainIntro?: boolean
  /** 모달 셸이 헤더·푸터에 단계 전환 UI를 직접 제공하는 경우 본문 내 중복 단계 바를 숨김 */
  hideInlineStepNav?: boolean
  /**
   * 분야 선택 화면 열림/닫힘을 클릭 프레임 즉시(useEffect 대기 없이 0ms 동기) 모달 셸에 알려,
   * 1프레임 크기 어긋남 없이 외곽 셸과 내부 콘텐츠가 동시에 전환되게 한다.
   */
  onDomainIntroChange?: (
    active: boolean,
    domain?: EventDomainKey | '',
    eventType?: EventTypeKey | null,
    contentStep?: 3 | 4,
  ) => void
  /**
   * 전용 페이지(`/events/create`)의 2단 스튜디오 모드:
   * 좌측엔 순수 사건 입력 양식만 두고, 우측 고정 사이드바에 AI 초안 입력·채우기 범위·미등록 후보 큐를 모은다.
   */
  aiSidebarMode?: boolean
  /** 우측 AI 사이드바 초기 프롬프트 시드(URL `?q=` 등) */
  initialAiPromptSeed?: string
  /** 모달에서 '전체 화면으로 전환'으로 넘어왔을 때 임시저장 초안을 즉시 자동 복원 */
  autoRestoreDraftOnMount?: boolean
  /** 스튜디오 페이지 URL `?step=2~5` 초기 스텝 시드 */
  initialStudioStep?: 2 | 3 | 4 | 5
}

/**
 * 편집 저장용 eventImages payload 구성.
 *
 * BASIC 폼은 썸네일(대표) 한 장만 다루므로, 서버에서 로드한 전체 이미지를 토대로
 * **비대표 이미지와 캡션/출처를 보존**하면서 대표 슬롯만 현재 썸네일로 교체한다.
 * 백엔드 updateEvent는 `eventImages !== undefined`면 전량 삭제·재생성하므로,
 * 이 보존이 없으면 상세에서 추가한 이미지가 기본 정보 수정만으로 소실된다.
 *
 * @returns buildEventSubmitData에 넘길 배열. `undefined`면 thumbnail 기본 동작에 위임.
 */
export function buildPreservedEventImages(
  loaded: LoadedEventImage[] | null,
  thumbnail: string,
): Array<{
  imageUrl: string
  caption?: string
  source?: string
  order: number
  isPrimary: boolean
}> | undefined {
  // 로드된 이미지가 없으면(신규에 가까운 편집) thumbnail 기본 동작에 맡긴다.
  if (!loaded || loaded.length === 0) return undefined

  const originalPrimary = loaded.find((img) => img.isPrimary) ?? loaded[0]
  const others = loaded.filter((img) => img !== originalPrimary)

  const result: Array<{
    imageUrl: string
    caption?: string
    source?: string
    order: number
    isPrimary: boolean
  }> = []

  // 대표 슬롯: 현재 썸네일. URL이 원본 대표와 같으면 캡션/출처도 보존.
  if (thumbnail) {
    const sameAsOriginal = originalPrimary.imageUrl === thumbnail
    result.push({
      imageUrl: thumbnail,
      caption: sameAsOriginal ? originalPrimary.caption : undefined,
      source: sameAsOriginal ? originalPrimary.source : undefined,
      order: 0,
      isPrimary: true,
    })
  }

  // 비대표 이미지: 캡션/출처 그대로 보존(대표 제거 시 첫 장 승격 없이 갤러리 유지).
  others.forEach((img, index) => {
    result.push({
      imageUrl: img.imageUrl,
      caption: img.caption,
      source: img.source,
      order: result.length + index,
      isPrimary: false,
    })
  })

  // 결과가 비면(썸네일 제거 + 비대표 없음) thumbnail 기본 동작에 위임.
  return result.length > 0 ? result : undefined
}

export const EventBasicForm: React.FC<EventBasicFormProps> = ({
  eventId,
  formRef,
  onDirtyChange,
  onStateChange,
  onSaved,
  notifyOnLoad = true,
  initialParent,
  initialDomain,
  initialEventType,
  initialCountries,
  initialRelatedEvents,
  initialSeriesPrefill,
  layoutMode,
  splitRatio,
  enableDomainIntro = false,
  hideInlineStepNav = false,
  onDomainIntroChange,
  aiSidebarMode = false,
  initialAiPromptSeed,
  autoRestoreDraftOnMount = false,
  initialStudioStep,
}) => {
  const queryClient = useQueryClient()
  const playClickSound = useClickSound()

  const isEditMode = Boolean(eventId)
  const resolvedInitialType =
    !isEditMode && isEventTypeKey(initialEventType) ? initialEventType : null
  const resolvedInitialDomain: EventDomainKey | '' = !isEditMode
    ? isEventDomainKey(initialDomain)
      ? initialDomain
      : isEventDomainKey(initialParent?.domain)
        ? initialParent.domain
        : resolvedInitialType
          ? (defaultDomainForType(resolvedInitialType) ?? '')
          : ''
    : ''

  const hasAutoPromptSeed = Boolean(
    aiSidebarMode &&
      !isEditMode &&
      !autoRestoreDraftOnMount &&
      initialAiPromptSeed?.trim(),
  )

  const [isDomainIntroOpen, setIsDomainIntroOpen] = useState<boolean>(() =>
    Boolean(
      enableDomainIntro &&
        !isEditMode &&
        !hasAutoPromptSeed &&
        !resolvedInitialDomain &&
        !resolvedInitialType &&
        !initialParent &&
        !initialSeriesPrefill &&
        !(initialRelatedEvents && initialRelatedEvents.length > 0) &&
        !(initialCountries && initialCountries.length > 0),
    ),
  )
  const [contentWizardStep, setContentWizardStep] = useState<3 | 4>(
    initialStudioStep && initialStudioStep >= 4 ? 4 : 3,
  )
  const [studioStep, setStudioStep] = useState<2 | 3 | 4 | 5>(
    initialStudioStep ?? 2,
  )
  const [introSubStep, setIntroSubStep] = useState<1 | 2>(1)
  const [introSubStepDomain, setIntroSubStepDomain] =
    useState<EventDomainKey | null>(null)
  const [requestedIntroSubStep, setRequestedIntroSubStep] = useState<{
    step: 1 | 2
    seq: number
  } | null>(null)

  const enterFormAndFocusTitle = useCallback(
    (nextDomain?: EventDomainKey | '', nextType?: EventTypeKey | null) => {
      setContentWizardStep(3)
      setStudioStep(2)
      onDomainIntroChange?.(false, nextDomain, nextType, 3)
      setIsDomainIntroOpen(false)

      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          document.getElementById('event-form-title')?.focus()
        })
      }
    },
    [onDomainIntroChange],
  )

  // ===== Entity: Form Entities Data =====
  // BASIC 폼은 국가·역사국가 2종만 불러온다 — 분야는 고정 목록(event-domain.ts)이라 불러올 게 없다.
  const {
    availableCountries,
    availableHistoricalCountries,
    isLoading: polityListsLoading,
    refetch: refetchFormEntities,
  } = useFormEntities({
    only: ['countries', 'historicalCountries'],
  })
  const historicalParticipantEditModal = useHistoricalCountryFormModal()

  // ===== Feature: Basic Info Form =====
  const {
    title,
    setTitle,
    subtitle,
    setSubtitle,
    originalTitle,
    setOriginalTitle,
    description,
    setDescription,
    startDate,
    setStartDate,
    startTime,
    setStartTime,
    endDate,
    setEndDate,
    endTime,
    setEndTime,
    startDatePrecision,
    setStartDatePrecision,
    endDatePrecision,
    setEndDatePrecision,
    category,
    setCategory,
    thumbnail,
    setThumbnail,
    setThumbnailFile,
    location,
    setLocation,
    locationLatitude,
    setLocationLatitude,
    locationLongitude,
    setLocationLongitude,
    locationNote,
    setLocationNote,
    keywords,
    setKeywords,
    relatedCountries,
    setRelatedCountries,
    isValid: isBasicInfoValid,
    getDateError,
    calculateDaysDifference,
    reset: resetFormFields,
  } = useBasicInfoForm({
    category: resolvedInitialDomain,
    relatedCountries: !isEditMode && initialCountries ? initialCountries : undefined,
  })

  // ===== Form State =====
  const [isLoadingEvent, setIsLoadingEvent] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showCountryModal, setShowCountryModal] = useState(false)
  const [locationModalOpen, setLocationModalOpen] = useState(false)
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [aiPanelOpen, setAiPanelOpen] = useState(() =>
    Boolean(aiSidebarMode && initialAiPromptSeed),
  )
  /** 옆 칸을 둘 수 없는 폭 — 도우미가 아래에서 올라오는 창으로 열린다 */
  const aiAsSheet = useMediaQuery('(max-width: 1180px)') && Boolean(aiSidebarMode)
  const aiTwoColumn = aiPanelOpen && !aiAsSheet
  /** 아래 창이 지금 떠 있는지 — AI를 기다리는 사이 닫았을 수 있어 끝난 때의 값을 본다 */
  const aiSheetShownRef = useRef(false)
  aiSheetShownRef.current = aiAsSheet && aiPanelOpen
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOverwrite, setAiOverwrite] = useState(false)
  const [aiFillScope, setAiFillScope] = useState<EventAiFillScope>('full')
  const [aiLastSummary, setAiLastSummary] = useState<string | null>(null)
  /** AI가 채운 칸과 그때 넣은 값 — 값이 그대로인 칸에만 ✦가 붙는다 */
  const [aiFilled, setAiFilled] = useState<AiFilledValues>({})
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null)
  const [aiDiagnostics, setAiDiagnostics] = useState<string[]>([])
  const [aiUnmatchedPersons, setAiUnmatchedPersons] = useState<
    EventFormAssistUnmatchedPerson[]
  >([])
  /** 마지막 AI 초안의 근거 찾기 입력 — 초안의 시기·인물·참여국이 아카이브 어디에 나오는지 띠로 보인다 */
  const [aiGroundingInput, setAiGroundingInput] = useState<ReturnType<
    typeof groundingInputFromDraft
  >>(null)
  /** 근거는 한 번 찾아 기간·참여국·인물 칸 옆과 맨 위 요약 줄이 나눠 쓴다 */
  const aiGrounding = useEventFormGrounding(aiGroundingInput)
  /** 맨 위 'AI 초안 반영됨' 줄을 닫았나 — 새 초안이 오면 다시 연다. 칸 옆 할 일은 그대로 남는다 */
  const [aiReviewBarHidden, setAiReviewBarHidden] = useState(false)
  useEffect(() => {
    setAiReviewBarHidden(false)
  }, [aiGroundingInput])
  /** AI가 든 참여국·조직 중 DB와 못 맞춘 것 — 버리지 않고 안내해 잇거나 등록하게 한다 */
  const [aiUnmatchedParticipants, setAiUnmatchedParticipants] = useState<
    EventFormAssistParticipant[]
  >([])
  const [aiUnmatchedOrganizations, setAiUnmatchedOrganizations] = useState<
    EventFormAssistUnmatchedOrganization[]
  >([])
  const [aiUnmatchedMilitaryUnits, setAiUnmatchedMilitaryUnits] = useState<
    EventFormAssistUnmatchedMilitaryUnit[]
  >([])
  const [aiUnmatchedRelatedEvents, setAiUnmatchedRelatedEvents] = useState<
    EventFormAssistUnmatchedRelatedEvent[]
  >([])
  const [queuedNextRelatedEvent, setQueuedNextRelatedEvent] =
    useState<EventFormAssistUnmatchedRelatedEvent | null>(null)
  const queuedNextRelatedRef =
    useRef<EventFormAssistUnmatchedRelatedEvent | null>(null)
  queuedNextRelatedRef.current = queuedNextRelatedEvent
  const lastSavedEventRef = useRef<{
    id: string
    title: string
    startYear?: number | null
  } | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<{
    title: string
    subtitle: string
    originalTitle: string
    description: string
    startDate: string
    startDatePrecision: DatePickerPrecision
    endDate: string
    endDatePrecision: DatePickerPrecision
    location: string
    locationLatitude: number | null
    locationLongitude: number | null
    locationNote: string
    keywords: string[]
    category: EventDomainKey | ''
    eventType: EventTypeKey | null
    relatedCountries: EventCountryParticipant[]
    facetDrafts: ReturnType<typeof pruneFacetDraftsForType>
    parentEvent: { id: string; title: string } | null
    relatedEvents: EventRelatedDraft[]
  } | null>(null)
  /** 날짜 칸에 직접 친 값이 날짜가 못 되는 동안의 문구 — 빈 값과 구분해 저장을 막는다 */
  const [dateInputErrors, setDateInputErrors] = useState<{ start: string | null; end: string | null }>({
    start: null,
    end: null,
  })
  const handleDateInputErrorChange = useCallback((which: 'start' | 'end', message: string | null) => {
    setDateInputErrors((previous) => (previous[which] === message ? previous : { ...previous, [which]: message }))
  }, [])
  /**
   * 미저장 변경 여부. ref가 아니라 state인 이유 — 셸(useBlocker·모달 닫기 confirm)이
   * 렌더에 반영해야 하므로 통지가 필요하다. 판정은 ref로 하되 통지는 state로.
   */
  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  /**
   * 편집 하이드레이션이 끝날 때마다 증가 — 기준선(baseline) 재설정 트리거.
   * 로드 실패로 값이 하나도 안 바뀌어도 기준선은 잡혀야 하므로 `finally`에서 올린다.
   */
  const [hydrationToken, setHydrationToken] = useState(0)
  /**
   * 편집 모드에서 서버가 돌려준 전체 eventImages(캡션·출처·비대표 이미지 포함)를 보관.
   * 저장 시 폼은 썸네일(대표) 한 장만 다루므로, 이 배열을 토대로 비대표 이미지와
   * 캡션/출처를 보존하면서 썸네일만 교체해야 상세에서 추가한 이미지가 소실되지 않는다.
   */
  const loadedImagesRef = useRef<LoadedEventImage[] | null>(null)
  const loadedHasCoordinatesRef = useRef(false)
  const loadedHasLocationNoteRef = useRef(false)
  const loadedHasSubtitleRef = useRef(false)
  const loadedHasOriginalTitleRef = useRef(false)

  // ===== 사건 종류(신규 등록 전용) =====
  // 단일(전투·회담·조약 체결) / 묶음(전쟁·위기 — 전개는 하위 사건). 편집 모드의 전환은 상세의
  // '하위 사건으로 나누기'·'단일 사건으로'가 정본이라 여기서는 고르지 않는다.
  const [kind, setKind] = useState<'SINGLE' | 'COLLECTION'>(
    resolvedInitialType && EVENT_TYPES[resolvedInitialType].usuallyCollection
      ? 'COLLECTION'
      : 'SINGLE',
  )

  // ===== 세부 분야(선택) — 분야의 2단계이자 붙는 기록을 정한다(entities/event/model/event-type-registry.ts) =====
  const [eventType, setEventType] = useState<EventTypeKey | null>(resolvedInitialType)
  /** 단일/묶음을 사람이 직접 고쳤나 — 고치지 않았으면 세부(전쟁·위기…)가 묶음을 권한다 */
  const kindTouchedRef = useRef(false)
  /** 분야를 사람이 직접 고쳤나 — 고치지 않았으면 상위 사건의 분야를 따라 채운다 */
  const categoryTouchedRef = useRef(false)
  /** 세부의 핵심 기록 초안 — 사건이 생긴 뒤 각 정본 API로 잇는다(신규 등록 전용) */
  const [facetDrafts, setFacetDrafts] = useState<RegisterFacetDrafts>(emptyRegisterFacetDrafts)
  /** 성립·소멸 또는 선전포고 칸에서 국가 모달을 열면 고른 나라를 이 역할로 넣는다 */
  const [pendingCountryRole, setPendingCountryRole] = useState<
    'FOUNDED' | 'DISSOLVED' | 'INITIATOR' | 'TARGET' | null
  >(null)
  const closeCountryPicker = () => {
    setShowCountryModal(false)
    setPendingCountryRole(null)
  }

  /** 세부 고르기(null = 해제) — 분야가 비어 있으면 세부의 기본 분야를 함께 채우고, 단일/묶음은 세부의 권장값으로 */
  const selectType = (next: EventTypeKey | null, domainOverride?: EventDomainKey | '') => {
    setEventType(next)
    let effectiveDomain: string | null =
      (domainOverride !== undefined ? domainOverride : category) || null
    if (next && !effectiveDomain) {
      const inferredDomain = defaultDomainForType(next)
      if (inferredDomain) {
        categoryTouchedRef.current = true
        setCategory(inferredDomain)
        effectiveDomain = inferredDomain
      }
    }
    setFacetDrafts((previous) => pruneFacetDraftsForType(previous, next, effectiveDomain))
    if (!typeFacets(next, effectiveDomain).core.includes('statehood')) {
      setRelatedCountries(stripStatehoodRoles(relatedCountries))
    }
    if (!isEditMode && !kindTouchedRef.current) {
      setKind(next && EVENT_TYPES[next].usuallyCollection ? 'COLLECTION' : 'SINGLE')
    }
  }

  /** 사건명 추천·최근 분류·빠른 검색 배지 클릭 — 분야와 세부를 한 번에 채운다 */
  const handleApplySuggestion = (suggestion: { domain: EventDomainKey; type: EventTypeKey | null }) => {
    categoryTouchedRef.current = true
    setCategory(suggestion.domain)
    selectType(suggestion.type, suggestion.domain)
  }

  const titleSuggestion = useMemo(() => {
    if (eventType !== null) return null
    const raw = suggestClassificationFromTitle(title)
    if (!raw) return null
    const effectiveDomain =
      category && subtypesForDomain(category).primary.includes(raw.type)
        ? category
        : raw.domain
    return {
      domain: effectiveDomain,
      type: raw.type,
      label: formatDomainPath(effectiveDomain, raw.type),
    }
  }, [eventType, title, category])

  /** 분야 고르기 — 해제하면 세부도 비우고, 다른 분야로 바꿀 때 그 분야 앞줄에 없는 세부는 정리한다 */
  const handleCategoryChange = (next: EventDomainKey | '') => {
    categoryTouchedRef.current = true
    setCategory(next)
    if (!next) {
      if (eventType !== null) selectType(null, '')
      return
    }
    if (eventType && !subtypesForDomain(next).primary.includes(eventType)) {
      selectType(null, next)
    } else if (eventType) {
      setFacetDrafts((previous) => pruneFacetDraftsForType(previous, eventType, next))
    }
  }

  /** 고른 분야 — 앞에 보일 세부와, 세부와 함께 붙는 기록·수치 성격을 정한다 */
  const domainName = category || null
  const facets = typeFacets(eventType, domainName)
  const countryHintYearRange = useMemo(() => {
    const startYear = signedYearFromIsoLike(startDate)
    const endYear = signedYearFromIsoLike(endDate || startDate)
    if (startYear == null && endYear == null) return undefined
    return { startYear, endYear }
  }, [startDate, endDate])
  const countryPickerInitialKind = useMemo<'modern' | 'historical' | undefined>(() => {
    const refYear = countryHintYearRange?.endYear ?? countryHintYearRange?.startYear
    if (refYear != null && refYear < 1945) return 'historical'
    if (
      relatedCountries.length > 0 &&
      relatedCountries.every((row) => Boolean(row.historicalCountryId))
    ) {
      return 'historical'
    }
    return undefined
  }, [countryHintYearRange, relatedCountries])

  /** 참여국 줄 → 표시 이름(현대·역사 국가 목록에서) */
  const participantName = (row: { countryId?: string | null; historicalCountryId?: string | null }) =>
    (row.historicalCountryId
      ? availableHistoricalCountries.find((country) => country.id === row.historicalCountryId)?.name
      : availableCountries.find((country) => country.id === row.countryId)?.name) ?? '이름 모를 나라'

  /** 진영 이름 — 비워 두면 그 편의 첫 나라로 '○○ 측' */
  const effectiveSideNames = (drafts: RegisterFacetDrafts): string[] => {
    const slots = (['A', 'B', 'C', 'D'] as const).slice(
      0,
      Math.max(2, drafts.sides.names.length),
    )
    return slots.map((slot, index) => {
      const typed = drafts.sides.names[index]?.trim() ?? ''
      if (typed) return typed
      const first = relatedCountries.find(
        (row) => drafts.sides.assignment[participantKey(row)] === slot,
      )
      return first ? `${participantName(first)} 측` : `진영 ${index + 1}`
    })
  }

  // ===== 상위 사건(트리 등록) =====
  // 신규 등록 전용 — 편집 모드의 계층 편집은 상세 '연관' 섹션이 정본이라 여기서는
  // 숨긴다(현재 상위를 하이드레이션하지 않으므로, 노출하면 '상위 없음'으로 오독된다).
  const [parentEvent, setParentEvent] = useState<EventParentPreset | null>(
    initialParent ?? null,
  )

  // ===== 정기 회의·행사 시리즈 연결(신규 등록 전용 — 편집은 상세 SeriesFlowStrip/DetailFacts 정본) =====
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    !isEditMode && initialSeriesPrefill?.seriesId
      ? initialSeriesPrefill.seriesId
      : '',
  )
  const [seriesEditionInput, setSeriesEditionInput] = useState<string>(
    !isEditMode && initialSeriesPrefill?.seriesEdition != null
      ? String(initialSeriesPrefill.seriesEdition)
      : '',
  )
  const [seriesEditionLabelInput, setSeriesEditionLabelInput] =
    useState<string>(
      !isEditMode && initialSeriesPrefill?.seriesEditionLabel
        ? initialSeriesPrefill.seriesEditionLabel
        : '',
    )
  const [seriesPickerOpen, setSeriesPickerOpen] = useState(false)

  const selectedSeriesQuery = useQuery({
    queryKey: ['event-series', 'detail', selectedSeriesId],
    queryFn: () => getEventSeriesById(selectedSeriesId),
    enabled: !isEditMode && Boolean(selectedSeriesId),
    staleTime: 30_000,
  })

  const phasePrefillAppliedRef = useRef(false)
  useEffect(() => {
    if (
      isEditMode ||
      !initialParent?.phaseStartDate ||
      initialSeriesPrefill?.startDate ||
      phasePrefillAppliedRef.current
    ) {
      return
    }
    phasePrefillAppliedRef.current = true
    if (!startDate) {
      setStartDate(initialParent.phaseStartDate)
      if (initialParent.phaseStartPrecision) {
        setStartDatePrecision(initialParent.phaseStartPrecision)
      }
      setHydrationToken((prev) => prev + 1)
    }
  }, [
    isEditMode,
    initialParent?.phaseStartDate,
    initialParent?.phaseStartPrecision,
    initialSeriesPrefill?.startDate,
    startDate,
    setStartDate,
    setStartDatePrecision,
  ])

  const seriesPrefillAppliedRef = useRef(false)
  useEffect(() => {
    if (isEditMode || !initialSeriesPrefill || seriesPrefillAppliedRef.current) {
      return
    }
    seriesPrefillAppliedRef.current = true
    if (initialSeriesPrefill.title) setTitle(initialSeriesPrefill.title)
    if (initialSeriesPrefill.startDate) {
      setStartDate(initialSeriesPrefill.startDate)
      setEndDate(initialSeriesPrefill.startDate)
    }
    if (initialSeriesPrefill.startDatePrecision) {
      setStartDatePrecision(initialSeriesPrefill.startDatePrecision)
      setEndDatePrecision(initialSeriesPrefill.startDatePrecision)
    }
    if (initialSeriesPrefill.location) {
      setLocation(initialSeriesPrefill.location)
    }
    setHydrationToken((prev) => prev + 1)
  }, [
    isEditMode,
    initialSeriesPrefill,
    setTitle,
    setStartDate,
    setEndDate,
    setStartDatePrecision,
    setEndDatePrecision,
    setLocation,
  ])

  const syncedSeriesOrgIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (isEditMode) return
    const targetOrgId =
      selectedSeriesQuery.data?.organizationId ??
      initialSeriesPrefill?.organizationId ??
      null
    if (!targetOrgId || syncedSeriesOrgIdRef.current === targetOrgId) return
    syncedSeriesOrgIdRef.current = targetOrgId

    // 시리즈 메타로 분야·세부도 비어 있으면 보완
    if (selectedSeriesQuery.data) {
      if (!category && isEventDomainKey(selectedSeriesQuery.data.defaultDomain)) {
        setCategory(selectedSeriesQuery.data.defaultDomain)
      }
      if (
        !eventType &&
        isEventTypeKey(selectedSeriesQuery.data.defaultEventType)
      ) {
        setEventType(selectedSeriesQuery.data.defaultEventType)
      }
    }

    void (async () => {
      try {
        const conn = getApiConnection()
        const [org, memberships] = await Promise.all([
          selectedSeriesQuery.data?.organization
            ? Promise.resolve(selectedSeriesQuery.data.organization)
            : getOrganizationById(conn, targetOrgId),
          getOrganizationCountryMemberships(conn, targetOrgId),
        ])
        setFacetDrafts((prev) =>
          prev.organizations.some((orgItem) => orgItem.id === org.id)
            ? prev
            : {
                ...prev,
                organizations: [
                  ...prev.organizations,
                  { id: org.id, name: org.name, role: 'PRINCIPAL' as const },
                ],
              },
        )
        const targetYear = signedYearFromIsoLike(
          initialSeriesPrefill?.startDate || startDate,
        )
        const resolvedMembers = memberships
          .map((memberItem) => ({
            membership: memberItem,
            resolvedRole: resolveOrganizationMembershipRoleAtYear(
              memberItem,
              targetYear,
            ),
          }))
          .filter(
            (
              entry,
            ): entry is {
              membership: (typeof memberships)[number]
              resolvedRole: NonNullable<
                ReturnType<typeof resolveOrganizationMembershipRoleAtYear>
              >
            } => entry.resolvedRole !== null,
          )
        if (resolvedMembers.length > 0) {
          setRelatedCountries((prev) => {
            const seen = new Set(prev.map(participantKey))
            const additions: EventCountryParticipant[] = []
            for (const {
              membership: memberRow,
              resolvedRole,
            } of resolvedMembers) {
              const mappedEventRole =
                resolvedRole === 'OBSERVER' || resolvedRole === 'DIALOGUE_PARTNER'
                  ? 'OBSERVER'
                  : 'PARTICIPANT'
              const row: EventCountryParticipant = memberRow.historicalCountryId
                ? {
                    historicalCountryId: memberRow.historicalCountryId,
                    role: mappedEventRole,
                  }
                : {
                    countryId: memberRow.countryId,
                    role: mappedEventRole,
                  }
              const rowKey = participantKey(row)
              if (!seen.has(rowKey)) {
                seen.add(rowKey)
                additions.push(row)
              }
            }
            return additions.length > 0 ? [...prev, ...additions] : prev
          })
        }
      } catch {
        // 조직·회원국 자동 연결 실패는 무시 (사용자 수동 편집 가능)
      }
    })()
  }, [
    isEditMode,
    selectedSeriesQuery.data,
    initialSeriesPrefill?.organizationId,
    initialSeriesPrefill?.startDate,
    category,
    eventType,
    startDate,
    setCategory,
    setRelatedCountries,
  ])
  const [parentPickerOpen, setParentPickerOpen] = useState(false)
  const [parentSearchTerm, setParentSearchTerm] = useState('')
  const [parentQuickQuery, setParentQuickQuery] = useState('')
  // 모달 열림/닫힘 시 debounced를 즉시 현재값으로 스냅(detail-network와 동일 규약).
  const debouncedParentTerm = useDebouncedValue(
    parentSearchTerm,
    250,
    String(parentPickerOpen),
  )
  const {
    data: parentCandidates = [],
    isLoading: parentCandidatesLoading,
    isFetching: parentCandidatesFetching,
    isError: parentCandidatesError,
    refetch: refetchParentCandidates,
  } = useQuery({
    // detail-network의 연결 피커와 동일 키 — ['events'] 프리픽스 아래(사건 mutation 시 무효화).
    // 상위는 묶음만 — 단일 사건은 하위를 가질 수 없다(서버가 거부)
    queryKey: eventKeys.linkCandidates(debouncedParentTerm, 'COLLECTION'),
    // 서버 take 100 캡(알려진 제약) — 넘치는 후보는 검색어로 좁힌다. 51건 요청은
    // '50건 초과 → 더 있음' 신호용(detail-network와 동일).
    queryFn: async () =>
      (await getEventLinkCandidates({
        query: debouncedParentTerm,
        limit: 51,
        kind: 'COLLECTION',
      })) ?? [],
    enabled: parentPickerOpen && !isEditMode,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })

  const debouncedParentQuickQuery = useDebouncedValue(parentQuickQuery, 200)
  const {
    data: parentQuickRaw = [],
    isFetching: parentQuickFetching,
  } = useQuery({
    queryKey: eventKeys.linkCandidates(debouncedParentQuickQuery.trim(), 'COLLECTION'),
    queryFn: async () =>
      (await getEventLinkCandidates({
        query: debouncedParentQuickQuery.trim(),
        limit: 8,
        kind: 'COLLECTION',
      })) ?? [],
    enabled: !isEditMode && !parentEvent && debouncedParentQuickQuery.trim().length >= 1,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })
  /*
   * 상위 사건의 참여국 — 하위를 등록할 때 한 번에 불러오기. 나누기·등록으로 만든 하위가 참여국 없이
   * 생겨 조망의 참여국 매트릭스에서 빠지던 것을 막는다. 자동으로 채우지는 않는다(1차대전처럼 15개국을
   * 거느린 상위의 하위가 전부 15개국이 되면 안 된다) — 버튼으로만, 역할은 비워 둔다.
   */
  const { data: parentDetail } = useQuery({
    ...eventDetailQueryOptions(parentEvent?.id ?? ''),
    enabled: Boolean(parentEvent?.id) && !isEditMode,
  })
  /*
   * 상위 사건의 분야를 기본값으로 — 하위를 등록할 때 매번 같은 분야를 다시 고르지 않게 한다.
   * 사람이 이미 분야를 골랐으면 덮어쓰지 않고, initialParent로 열린 직후(미수정) 채워진 값은
   * 기준선에 포함해 '열자마자 dirty' 오판이 생기지 않게 한다.
   */
  useEffect(() => {
    if (isEditMode || categoryTouchedRef.current || category) return
    if (parentDetail && isEventDomainKey(parentDetail.domain)) {
      const isInitialClean =
        Boolean(initialParent?.id) &&
        parentEvent?.id === initialParent?.id &&
        !isDirtyRef.current
      setCategory(parentDetail.domain)
      if (isInitialClean) {
        setHydrationToken((token) => token + 1)
      }
    }
  }, [isEditMode, category, parentDetail, initialParent?.id, parentEvent?.id, setCategory])
  const parentNationKeys = useMemo(
    () =>
      new Set([
        ...(parentDetail?.relatedCountries ?? []).map((country) => participantKey({ countryId: country.id })),
        ...(parentDetail?.relatedHistoricalCountries ?? []).map((country) =>
          participantKey({ historicalCountryId: country.id }),
        ),
      ]),
    [parentDetail],
  )
  const parentCountriesToImport = useMemo(() => {
    if (!parentDetail) return []
    const have = new Set(
      relatedCountries.map((row) => (row.countryId ? `c:${row.countryId}` : `h:${row.historicalCountryId}`)),
    )
    return [
      ...(parentDetail.relatedCountries ?? []).map((country) => ({ countryId: country.id })),
      ...(parentDetail.relatedHistoricalCountries ?? []).map((country) => ({ historicalCountryId: country.id })),
    ].filter((row) => !have.has('countryId' in row ? `c:${row.countryId}` : `h:${row.historicalCountryId}`))
  }, [parentDetail, relatedCountries])

  const parentLocationToImport = useMemo(() => {
    if (!parentDetail || isEditMode) return undefined
    const parentLocText = parentDetail.location?.trim() ?? ''
    const parentLat =
      parentDetail.locationLatitude != null
        ? Number(parentDetail.locationLatitude)
        : null
    const parentLng =
      parentDetail.locationLongitude != null
        ? Number(parentDetail.locationLongitude)
        : null
    if (!parentLocText && (parentLat == null || parentLng == null)) {
      return undefined
    }
    return {
      parentTitle: parentDetail.title,
      location: parentLocText,
      latitude: parentLat,
      longitude: parentLng,
      note: parentDetail.locationNote?.trim() || null,
    }
  }, [parentDetail, isEditMode])

  const parentRecordsImportPlan = useMemo(
    () =>
      !isEditMode && parentDetail
        ? buildParentRecordsImportPlan(parentDetail, facetDrafts)
        : null,
    [isEditMode, parentDetail, facetDrafts],
  )
  const [lastSavedFacets, setLastSavedFacets] = useState<{
    title: string
    type: EventTypeKey | null
    domain: EventDomainKey | ''
    drafts: RegisterFacetDrafts
  } | null>(null)

  const handleImportParentRecords = useCallback(() => {
    if (!parentRecordsImportPlan || !parentDetail) return
    let targetType = eventType
    let targetDomain = category
    if (!targetType) {
      if (isEventTypeKey(parentDetail.type)) {
        targetType = parentDetail.type
      } else if (parentRecordsImportPlan.hasSidesInParent) {
        targetType = category === 'MILITARY' ? 'BATTLE' : 'UPRISING'
      } else {
        targetType = 'UPRISING'
      }
      if (!targetDomain) {
        const inferred =
          (isEventDomainKey(parentDetail.domain)
            ? parentDetail.domain
            : defaultDomainForType(targetType)) ?? 'POLITICS'
        categoryTouchedRef.current = true
        setCategory(inferred)
        targetDomain = inferred
      }
      setEventType(targetType)
    }
    if (parentCountriesToImport.length > 0) {
      setRelatedCountries((previous) => [
        ...previous,
        ...parentCountriesToImport,
      ])
    }
    setFacetDrafts(
      pruneFacetDraftsForType(
        parentRecordsImportPlan.nextDrafts,
        targetType,
        targetDomain || null,
      ),
    )
    notify.success(
      `상위 사건 ‘${parentRecordsImportPlan.parentTitle}’의 기록(${parentRecordsImportPlan.summaryLabel})을 불러왔습니다`,
    )
  }, [
    parentRecordsImportPlan,
    parentDetail,
    eventType,
    category,
    parentCountriesToImport,
    setCategory,
    setRelatedCountries,
  ])

  const lastSavedFacetSlot = useMemo(() => {
    if (isEditMode || !lastSavedFacets || hasAnyFacetDraft(facetDrafts)) {
      return undefined
    }
    const parts: string[] = []
    const sideNamesCount = lastSavedFacets.drafts.sides.names.filter((name) =>
      name.trim(),
    ).length
    if (sideNamesCount > 0) parts.push(`진영 ${sideNamesCount}`)
    if (lastSavedFacets.drafts.organizations.length > 0) {
      parts.push(`기관 ${lastSavedFacets.drafts.organizations.length}`)
    }
    const personCount =
      lastSavedFacets.drafts.persons.length +
      lastSavedFacets.drafts.power.length
    if (personCount > 0) {
      parts.push(`인물 ${personCount}`)
    }
    return {
      parentTitle: `직전 사건: ${lastSavedFacets.title}`,
      summaryLabel: parts.join(' · ') || '기록 이어쓰기',
      onImport: () => {
        const targetType = eventType ?? lastSavedFacets.type ?? 'UPRISING'
        const targetDomain = category || lastSavedFacets.domain || 'POLITICS'
        if (!category) {
          categoryTouchedRef.current = true
          setCategory(targetDomain)
        }
        if (!eventType && targetType) {
          setEventType(targetType)
        }
        setFacetDrafts(
          pruneFacetDraftsForType(
            lastSavedFacets.drafts,
            targetType,
            targetDomain || null,
          ),
        )
        notify.success(
          `직전 사건 ‘${lastSavedFacets.title}’의 기록을 이어받았습니다`,
        )
      },
    }
  }, [
    isEditMode,
    lastSavedFacets,
    facetDrafts,
    eventType,
    category,
    setCategory,
  ])

  const parentRecordsSlot = useMemo(
    () =>
      parentRecordsImportPlan
        ? {
            parentTitle: parentRecordsImportPlan.parentTitle,
            summaryLabel: parentRecordsImportPlan.summaryLabel,
            onImport: handleImportParentRecords,
          }
        : lastSavedFacetSlot,
    [parentRecordsImportPlan, handleImportParentRecords, lastSavedFacetSlot],
  )

  const parentSearchPending =
    parentCandidatesFetching || parentSearchTerm !== debouncedParentTerm

  const parentOptions = useMemo<SelectOption[]>(
    () =>
      parentCandidates.slice(0, 50).map((candidate) => ({
        value: candidate.id,
        label: candidate.title,
        description: parentCandidateDescription(candidate),
      })),
    [parentCandidates],
  )

  const handleSelectParent = useCallback(
    (candidateId: string) => {
      const candidate = parentCandidates.find((item) => item.id === candidateId)
      if (candidate) {
        setParentEvent({ id: candidate.id, title: candidate.title })
      }
      setParentPickerOpen(false)
      setParentSearchTerm('')
    },
    [parentCandidates],
  )

  // ===== 연관 사건(신규 등록 전용) =====
  const [relatedEvents, setRelatedEvents] = useState<EventRelatedDraft[]>(() =>
    !isEditMode && initialRelatedEvents ? initialRelatedEvents : [],
  )
  const [lastSavedEvent, setLastSavedEvent] = useState<{
    id: string
    title: string
    startYear?: number | null
    startDate?: string
    endDate?: string
    datePrecision?: DatePickerPrecision
  } | null>(() => {
    if (!isEditMode && initialRelatedEvents && initialRelatedEvents.length > 0) {
      const firstRelated = initialRelatedEvents[0]
      if (firstRelated.dateLabel && /^\d{4}-\d{2}-\d{2}$/.test(firstRelated.dateLabel)) {
        return {
          id: firstRelated.relatedEventId,
          title: firstRelated.title,
          startYear: firstRelated.startYear ?? null,
          startDate: firstRelated.dateLabel,
        }
      }
    }
    return null
  })
  const [relatedPickerOpen, setRelatedPickerOpen] = useState(false)
  const [relatedSearchTerm, setRelatedSearchTerm] = useState('')
  const [relatedQuickQuery, setRelatedQuickQuery] = useState('')

  const debouncedRelatedTerm = useDebouncedValue(
    relatedSearchTerm,
    250,
    String(relatedPickerOpen),
  )
  const {
    data: relatedCandidates = [],
    isLoading: relatedCandidatesLoading,
    isFetching: relatedCandidatesFetching,
    isError: relatedCandidatesError,
    refetch: refetchRelatedCandidates,
  } = useQuery({
    queryKey: eventKeys.linkCandidates(debouncedRelatedTerm),
    queryFn: async () =>
      (await getEventLinkCandidates({ query: debouncedRelatedTerm, limit: 51 })) ?? [],
    enabled: relatedPickerOpen && !isEditMode,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })

  const debouncedRelatedQuickQuery = useDebouncedValue(relatedQuickQuery, 200)
  const {
    data: relatedQuickRaw = [],
    isFetching: relatedQuickFetching,
  } = useQuery({
    queryKey: eventKeys.linkCandidates(debouncedRelatedQuickQuery.trim()),
    queryFn: async () =>
      (await getEventLinkCandidates({
        query: debouncedRelatedQuickQuery.trim(),
        limit: 8,
      })) ?? [],
    enabled: !isEditMode && debouncedRelatedQuickQuery.trim().length >= 1,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })

  const currentSignedStartYear = countryHintYearRange?.startYear ?? null
  const { data: contemporaryRaw = [] } = useQuery({
    queryKey: ['events', 'link-candidates', 'near', currentSignedStartYear],
    queryFn: async () =>
      (await getEventLinkCandidates({
        near: currentSignedStartYear,
        window: 15,
        limit: 8,
      })) ?? [],
    enabled: !isEditMode && currentSignedStartYear != null,
    staleTime: 60_000,
    retry: 1,
  })

  /** 상위 후보는 시작이 한참 앞설 수 있어(백년 전쟁) 창을 넓게 잡고, 이 사건을 품는지는 받은 뒤 가른다 */
  const { data: enclosingRaw = [] } = useQuery({
    queryKey: ['events', 'link-candidates', 'enclosing', currentSignedStartYear],
    queryFn: async () =>
      (await getEventLinkCandidates({
        near: currentSignedStartYear,
        window: 120,
        kind: 'COLLECTION',
        limit: 100,
      })) ?? [],
    enabled: !isEditMode && currentSignedStartYear != null,
    staleTime: 60_000,
    retry: 1,
  })

  const debouncedTitleForSimilar = useDebouncedValue(title, 250)
  const { data: titleSimilarRaw = [] } = useQuery({
    queryKey: eventKeys.linkCandidates(debouncedTitleForSimilar.trim()),
    queryFn: async () =>
      (await getEventLinkCandidates({
        query: debouncedTitleForSimilar.trim(),
        limit: 5,
      })) ?? [],
    enabled: !isEditMode && debouncedTitleForSimilar.trim().length >= 2,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })

  /* 이름이 똑같은 기존 사건 — 서버는 같은 계정의 같은 제목만, 그것도 4단계 저장 때에야 거절한다.
     다른 계정 사건이면 그대로 중복이 생긴다. '그래도 새로 등록'을 누르기 전까지 저장을 막는다. */
  const [acknowledgedDuplicateId, setAcknowledgedDuplicateId] = useState<
    string | null
  >(null)
  const titleKey = eventTitleKey(title)
  const exactDuplicateCandidate =
    isEditMode || !titleKey
      ? null
      : (titleSimilarRaw.find(
          (candidate) => eventTitleKey(candidate.title) === titleKey,
        ) ?? null)
  const duplicateBlocking =
    exactDuplicateCandidate != null &&
    acknowledgedDuplicateId !== exactDuplicateCandidate.id

  const debouncedLocationQuery = useDebouncedValue(location.trim(), 300)
  const {
    data: locationQuickRaw = [],
    isFetching: locationQuickFetching,
  } = useQuery({
    queryKey: ['place-search', 'any', debouncedLocationQuery],
    queryFn: () =>
      cityApi.searchPlaces(debouncedLocationQuery, undefined, { anyPlace: true }),
    enabled:
      debouncedLocationQuery.length >= 2 &&
      locationLatitude === null &&
      locationLongitude === null &&
      parseCoordinateInput(debouncedLocationQuery) === null,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
  })

  const linkedRelatedIdSet = useMemo(
    () =>
      new Set([
        ...(parentEvent?.id ? [parentEvent.id] : []),
        ...relatedEvents.map((item) => item.relatedEventId),
      ]),
    [parentEvent?.id, relatedEvents],
  )

  const relatedSearchPending =
    relatedCandidatesFetching || relatedSearchTerm !== debouncedRelatedTerm

  const relatedOptions = useMemo<SelectOption[]>(
    () =>
      relatedCandidates
        .slice(0, 50)
        .filter((candidate) => !linkedRelatedIdSet.has(candidate.id))
        .map((candidate) => ({
          value: candidate.id,
          label: candidate.title,
          description: parentCandidateDescription(candidate),
        })),
    [relatedCandidates, linkedRelatedIdSet],
  )

  const handleSelectRelated = useCallback(
    (candidateId: string) => {
      const candidate = relatedCandidates.find((item) => item.id === candidateId)
      if (
        candidate &&
        !relatedEvents.some((item) => item.relatedEventId === candidate.id)
      ) {
        const candYear = candidateSignedStartYear(candidate)
        const inferred = inferDefaultRelationRole(candYear, currentSignedStartYear)
        setRelatedEvents((previous) => [
          ...previous,
          {
            relatedEventId: candidate.id,
            title: candidate.title,
            dateLabel: candidateDateLabel(candidate),
            startYear: candYear,
            relationType: inferred.relationType,
            direction: inferred.direction,
            description: '',
          },
        ])
      }
      setRelatedPickerOpen(false)
      setRelatedSearchTerm('')
    },
    [relatedCandidates, relatedEvents, currentSignedStartYear],
  )

  const markDirty = useCallback((next: boolean) => {
    if (isDirtyRef.current === next) return
    isDirtyRef.current = next
    setIsDirty(next)
  }, [])

  const validation = useMemo(
    () =>
      checkBasicInfo({
        title,
        startDate,
        endDate,
        endDatePrecision,
        startDateInputError: dateInputErrors.start,
        endDateInputError: dateInputErrors.end,
      }),
    [title, startDate, endDate, endDatePrecision, dateInputErrors],
  )

  // 편집 모드: 기본 정보만 로드 (본문·군사·관계 등은 상세에서 편집).
  useEffect(() => {
    if (!isEditMode || !eventId) return
    let cancelled = false
    setIsLoadingEvent(true)

    const loadEvent = async () => {
      try {
        const event = await getEventById(eventId)
        if (cancelled) return

        setTitle(event.title)
        const loadedSubtitle = (event as { subtitle?: string | null }).subtitle
        loadedHasSubtitleRef.current = Boolean(loadedSubtitle?.trim())
        setSubtitle(loadedSubtitle || '')
        const loadedOriginalTitle = (
          event as { originalTitle?: string | null }
        ).originalTitle
        loadedHasOriginalTitleRef.current = Boolean(
          loadedOriginalTitle?.trim(),
        )
        setOriginalTitle(loadedOriginalTitle || '')
        setDescription(event.description || '')

        // 저장된 정밀도를 되살린다 — 없으면(null) 서버 규약대로 day
        const asPrecision = (value?: string | null) =>
          value === 'year' || value === 'month' ? value : 'day'
        if (event.startDate) {
          const precision = asPrecision(event.startDatePrecision)
          setStartDate(isoToDateInput(event.startDate) || event.startDate.split('T')[0] || '')
          setStartDatePrecision(precision)
          setStartTime(precision === 'day' ? isoToTimeInput(event.startDate) : '')
        }
        if (event.endDate) {
          const precision = asPrecision(event.endDatePrecision)
          setEndDate(isoToDateInput(event.endDate) || event.endDate.split('T')[0] || '')
          setEndDatePrecision(precision)
          setEndTime(precision === 'day' ? isoToTimeInput(event.endDate) : '')
        }

        setKeywords(Array.isArray(event.keywords) ? event.keywords : [])
        setLocation(event.location || '')
        const loadedLat = (event as { locationLatitude?: number | null })
          .locationLatitude
        const loadedLng = (event as { locationLongitude?: number | null })
          .locationLongitude
        const hasLoadedCoords =
          typeof loadedLat === 'number' && typeof loadedLng === 'number'
        loadedHasCoordinatesRef.current = hasLoadedCoords
        setLocationLatitude(hasLoadedCoords ? loadedLat : null)
        setLocationLongitude(hasLoadedCoords ? loadedLng : null)
        const loadedNote = (event as { locationNote?: string | null }).locationNote
        loadedHasLocationNoteRef.current = Boolean(loadedNote?.trim())
        setLocationNote(loadedNote || '')

        const eventImages = event.eventImages as LoadedEventImage[] | undefined
        loadedImagesRef.current = eventImages ?? []
        if (eventImages && eventImages.length > 0) {
          const primaryImage = eventImages.find((img) => img.isPrimary)
          setThumbnail(primaryImage?.imageUrl || eventImages[0].imageUrl || '')
        } else if (event.thumbnail) {
          setThumbnail(event.thumbnail)
        }

        if (isEventDomainKey(event.domain)) setCategory(event.domain)
        /* 편집 — 저장된 세부를 그대로. 단일/묶음은 이미 정해진 값이라 세부를 바꿔도 따라 바꾸지 않는다 */
        setEventType((event as { type?: EventTypeKey | null }).type ?? null)
        kindTouchedRef.current = true

        /**
         * 참여국 하이드레이션 — 역할·역할 서술·비고까지 통째로 싣는다. 예전엔 id만
         * 복원하고 INITIATOR 하나만 별표로 되살려서, 편집 저장 한 번에 나머지 역할과
         * 서술이 전부 사라졌다(실측 66/270 사건이 사정권이었다).
         */
        setRelatedCountries(
          toParticipants(
            event.relatedCountries as Parameters<typeof toParticipants>[0],
            event.relatedHistoricalCountries as Parameters<
              typeof toParticipants
            >[1],
          ),
        )

        if (!cancelled && notifyOnLoad) notify.success('사건 정보를 불러왔습니다')
      } catch (error) {
        if (!cancelled) {
          console.error('[EventBasicForm] 사건 로드 실패:', error)
          notify.error('사건 정보를 불러오는데 실패했습니다')
        }
      } finally {
        if (!cancelled) {
          // 하이드레이션 결과(실패 시 빈 폼)가 곧 dirty 판정의 기준선이 된다.
          setHydrationToken((token) => token + 1)
          setIsLoadingEvent(false)
        }
      }
    }

    loadEvent()
    return () => {
      cancelled = true
    }
    // 세터들은 useState가 주는 안정 참조라 deps에 넣지 않는다 — 넣으면 로드가 반복된다.
  }, [isEditMode, eventId, notifyOnLoad])

  /**
   * dirty 판정 — 기준선(baseline) 대비 실제 값 비교.
   *
   * 예전엔 "다음 변경 1회를 건너뛰는" 플래그 두 개로 흉내 냈는데, 마운트 직후부터 dirty가
   * 켜져 아무것도 건드리지 않고 나가도 경고가 떴고, 편집 모드에서는 로드 후 **첫 수정이
   * 통째로 삼켜졌다**. 기준선 비교는 두 경우 모두 구조적으로 생기지 않는다.
   */
  const snapshot = useMemo(
    () =>
      JSON.stringify([
        title,
        subtitle,
        originalTitle,
        description,
        startDate,
        startTime,
        startDatePrecision,
        endDate,
        endTime,
        endDatePrecision,
        category,
        location,
        locationLatitude,
        locationLongitude,
        locationNote,
        thumbnail,
        keywords,
        relatedCountries,
        // 상위 사건도 기준선에 포함 — initialParent 프리필 상태가 곧 기준선이라
        // '열자마자 dirty' 오판이 없고, 해제/변경만 dirty가 된다.
        parentEvent?.id ?? '',
        relatedEvents,
        kind,
        eventType,
        facetDrafts,
      ]),
    [
      title,
      subtitle,
      originalTitle,
      description,
      startDate,
      startTime,
      startDatePrecision,
      endDate,
      endTime,
      endDatePrecision,
      category,
      location,
      locationLatitude,
      locationLongitude,
      locationNote,
      thumbnail,
      keywords,
      relatedCountries,
      parentEvent,
      relatedEvents,
      kind,
      eventType,
      facetDrafts,
    ],
  )
  const snapshotRef = useRef(snapshot)
  snapshotRef.current = snapshot
  /** null이면 아직 기준선 없음(편집 로드 중) → dirty 판정 보류 */
  const baselineRef = useRef<string | null>(null)

  // 기준선 설정: 신규는 마운트 시점, 편집은 하이드레이션이 끝난 시점.
  useEffect(() => {
    if (isEditMode && hydrationToken === 0) return
    baselineRef.current = snapshotRef.current
    markDirty(false)
  }, [isEditMode, hydrationToken, markDirty])

  useEffect(() => {
    if (baselineRef.current === null) return
    markDirty(snapshot !== baselineRef.current)
  }, [snapshot, markDirty])

  const buildDraftSnapshot = useCallback(
    (): EventDraftSnapshot => ({
      title,
      subtitle,
      originalTitle,
      description,
      startDate,
      startTime,
      startDatePrecision,
      endDate,
      endTime,
      endDatePrecision,
      category,
      eventType,
      kind,
      location,
      locationLatitude,
      locationLongitude,
      locationNote,
      thumbnail,
      keywords,
      relatedCountries,
      parentEvent,
      relatedEvents,
      facetDrafts,
    }),
    [
      title,
      subtitle,
      originalTitle,
      description,
      startDate,
      startTime,
      startDatePrecision,
      endDate,
      endTime,
      endDatePrecision,
      category,
      eventType,
      kind,
      location,
      locationLatitude,
      locationLongitude,
      locationNote,
      thumbnail,
      keywords,
      relatedCountries,
      parentEvent,
      relatedEvents,
      facetDrafts,
    ],
  )

  const {
    pendingDraft,
    lastSavedAt: draftSavedAt,
    scheduleSave: scheduleDraftSave,
    discardDraft,
    consumePendingDraft,
  } = useEventDraft({
    enabled: !isEditMode && !isSubmitting,
    isDirty,
    getSnapshot: buildDraftSnapshot,
  })

  useEffect(() => {
    if (!isEditMode && isDirty && !isSubmitting) {
      scheduleDraftSave()
    }
  }, [isEditMode, isDirty, isSubmitting, snapshot, scheduleDraftSave])

  const handleRestoreDraft = useCallback(() => {
    const envelope = consumePendingDraft()
    if (!envelope) return
    const draft = envelope.data
    playClickSound()
    setTitle(draft.title ?? '')
    setSubtitle(draft.subtitle ?? '')
    setOriginalTitle(draft.originalTitle ?? '')
    setDescription(draft.description ?? '')
    setStartDate(draft.startDate ?? '')
    setStartTime(draft.startTime ?? '')
    setStartDatePrecision(draft.startDatePrecision ?? 'day')
    setEndDate(draft.endDate ?? '')
    setEndTime(draft.endTime ?? '')
    setEndDatePrecision(draft.endDatePrecision ?? 'day')
    categoryTouchedRef.current = Boolean(draft.category)
    setCategory(draft.category ?? '')
    setEventType(draft.eventType ?? null)
    kindTouchedRef.current = true
    setKind(draft.kind ?? 'SINGLE')
    setLocation(draft.location ?? '')
    setLocationLatitude(
      typeof draft.locationLatitude === 'number' ? draft.locationLatitude : null,
    )
    setLocationLongitude(
      typeof draft.locationLongitude === 'number'
        ? draft.locationLongitude
        : null,
    )
    setLocationNote(draft.locationNote ?? '')
    setThumbnail(
      draft.thumbnail && !draft.thumbnail.startsWith('blob:')
        ? draft.thumbnail
        : '',
    )
    setThumbnailFile(null)
    setKeywords(Array.isArray(draft.keywords) ? draft.keywords : [])
    setRelatedCountries(
      Array.isArray(draft.relatedCountries) ? draft.relatedCountries : [],
    )
    setParentEvent(draft.parentEvent ?? null)
    setRelatedEvents(
      Array.isArray(draft.relatedEvents) ? draft.relatedEvents : [],
    )
    setFacetDrafts(draft.facetDrafts ?? emptyRegisterFacetDrafts())
    setContentWizardStep(3)
    setStudioStep(2)
    onDomainIntroChange?.(
      false,
      (draft.category ?? '') as EventDomainKey | '',
      draft.eventType ?? null,
      3,
    )
    setIsDomainIntroOpen(false)
  }, [
    consumePendingDraft,
    playClickSound,
    onDomainIntroChange,
    setTitle,
    setDescription,
    setStartDate,
    setStartTime,
    setStartDatePrecision,
    setEndDate,
    setEndTime,
    setEndDatePrecision,
    setCategory,
    setLocation,
    setLocationLatitude,
    setLocationLongitude,
    setLocationNote,
    setThumbnail,
    setThumbnailFile,
    setKeywords,
    setRelatedCountries,
  ])

  const handleDiscardDraft = useCallback(() => {
    playClickSound()
    discardDraft()
  }, [playClickSound, discardDraft])

  const autoRestoredOnMountRef = useRef(false)
  useEffect(() => {
    if (
      !autoRestoreDraftOnMount ||
      isEditMode ||
      autoRestoredOnMountRef.current ||
      !pendingDraft
    ) {
      return
    }
    autoRestoredOnMountRef.current = true
    handleRestoreDraft()
    if (initialStudioStep && initialStudioStep >= 2) {
      setStudioStep(initialStudioStep)
      setContentWizardStep(initialStudioStep >= 4 ? 4 : 3)
    }
  }, [
    autoRestoreDraftOnMount,
    handleRestoreDraft,
    initialStudioStep,
    isEditMode,
    pendingDraft,
  ])

  const handleFlushDraftToStorage = useCallback((): boolean => {
    if (isEditMode) return false
    const savedTimestamp = writeEventDraft(buildDraftSnapshot())
    return savedTimestamp !== null
  }, [buildDraftSnapshot, isEditMode])

  // 새로고침·탭 닫기 경고. SPA 내 라우트 전환은 셸(useBlocker)이 담당한다.
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  // 셸에 상태 통지
  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  /* 분야는 필수 — 사건의 분류이자 색·필터의 기준이다. 세부(2단계)는 선택 */
  const categoryError = category ? undefined : '분야를 골라 주세요'
  const isValid =
    isBasicInfoValid() && validation.ok && Boolean(category) && !duplicateBlocking
  // '사건명'을 담아야 셸이 이 오류에서 사건명 칸으로 포커스를 옮긴다
  const duplicateError = duplicateBlocking
    ? '사건명 — 같은 이름의 사건이 이미 있습니다'
    : undefined
  const missingCount =
    (title.trim() ? 0 : 1) +
    (startDate && !dateInputErrors.start && !validation.fields.startDate ? 0 : 1) +
    (category ? 0 : 1)
  const activeAssignedSidesCount = isEditMode
    ? 0
    : new Set([
        ...Object.values(facetDrafts.sides.assignment).filter(Boolean),
        ...Object.values(facetDrafts.sides.personAssignment ?? {}).filter(Boolean),
        ...Object.values(facetDrafts.sides.organizationAssignment ?? {}).filter(
          Boolean,
        ),
      ]).size
  const participantsSectionCount = relatedCountries.length
  const recordsSectionCount = isEditMode
    ? 0
    : activeAssignedSidesCount +
      facetDrafts.persons.length +
      facetDrafts.power.length +
      facetDrafts.organizations.length +
      (facetDrafts.politicalParties?.length ?? 0) +
      (facetDrafts.treaty.mode !== 'none' ? 1 : 0) +
      (facetDrafts.election ? 1 : 0)
  const contextSectionCount =
    (isEditMode
      ? 0
      : (selectedSeriesId ? 1 : 0) +
        (parentEvent ? 1 : 0) +
        relatedEvents.length) +
    (location.trim() || (locationLatitude != null && locationLongitude != null)
      ? 1
      : 0) +
    (keywords.length > 0 ? 1 : 0) +
    (aiSidebarMode && thumbnail ? 1 : 0)

  const step3PendingCount = isEditMode ? 0 : aiUnmatchedParticipants.length
  const step4PendingCount = isEditMode
    ? 0
    : aiUnmatchedPersons.length +
      aiUnmatchedOrganizations.length +
      aiUnmatchedMilitaryUnits.length
  const step5PendingCount = isEditMode ? 0 : aiUnmatchedRelatedEvents.length
  const aiPendingCount =
    step3PendingCount + step4PendingCount + step5PendingCount
  const primaryParticipantModernId =
    relatedCountries.find((row) => Boolean(row.countryId))?.countryId ??
    undefined
  const primaryParticipantHistId =
    relatedCountries.find((row) => Boolean(row.historicalCountryId))
      ?.historicalCountryId ?? undefined
  const aiBatchReadyCount = isEditMode
    ? 0
    : countBatchReadyAiCandidates({
        unmatchedParticipants: aiUnmatchedParticipants,
        unmatchedMilitaryUnits: aiUnmatchedMilitaryUnits,
        unmatchedPersons: aiUnmatchedPersons,
        unmatchedOrganizations: aiUnmatchedOrganizations,
        primaryParticipantModernId,
        primaryParticipantHistId,
      })

  const studioActorFacets: ReadonlyArray<EventFacetKey> = [
    'sides',
    'treaty',
    'election',
    'persons',
    'power',
    'organizations',
    'statehood',
  ]
  const hasActorsStep =
    !isEditMode &&
    ([...facets.core, ...facets.optional].some((facetItem) =>
      studioActorFacets.includes(facetItem),
    ) ||
      recordsSectionCount > 0 ||
      step4PendingCount > 0)
  const hasPopulatedSides = !isEditMode && hasPopulatedSidesDraft(facetDrafts.sides)
  const actorsStepLabel =
    facets.core.includes('sides') || hasPopulatedSides
      ? '진영 · 인물'
      : facets.core.includes('treaty')
        ? '조약 · 인물'
        : facets.core.includes('election')
          ? '선거 · 인물'
          : '인물 · 주체'
  const effectiveStudioStep: 2 | 3 | 4 | 5 =
    studioStep === 4 && !hasActorsStep ? 3 : studioStep

  /** 단계가 바뀐 그 순간 맨 위로 — 미끄러지듯 올리면 높이가 다른 두 단계가 섞여 출렁인다 */
  const shownStudioStepRef = useRef(effectiveStudioStep)
  useLayoutEffect(() => {
    if (shownStudioStepRef.current === effectiveStudioStep) return
    shownStudioStepRef.current = effectiveStudioStep
    if (isEditMode || !enableDomainIntro) return
    document.getElementById('app-content')?.scrollTo?.({ top: 0 })
  }, [effectiveStudioStep, enableDomainIntro, isEditMode])

  useEffect(() => {
    onStateChange?.({
      isEditMode,
      isLoading: isLoadingEvent,
      isSubmitting,
      isValid,
      firstError:
        validation.firstError ?? duplicateError ?? categoryError ?? undefined,
      missingCount,
      titleText: title.trim(),
      ...(draftSavedAt !== null && { draftSavedAt }),
      parentEventId: parentEvent?.id ?? null,
      parentEventTitle: parentEvent?.title ?? null,
      parentPhaseTitle: parentEvent?.phaseTitle ?? null,
      relatedEventsCount: relatedEvents.length,
      participantsSectionCount,
      contextSectionCount,
      recordsSectionCount,
      isDomainIntroActive: !isEditMode && isDomainIntroOpen,
      activeIntroSubStep: introSubStep,
      activeIntroDomain: introSubStepDomain,
      activeContentStep: contentWizardStep,
      selectedDomain: category,
      selectedEventType: eventType,
      isAiAssistOpen: aiPanelOpen,
      isAiAssistLoading: aiLoading,
      aiPendingCount,
      aiBatchReadyCount,
      activeStudioStep: effectiveStudioStep,
      hasActorsStep,
      actorsStepLabel,
      aiPendingByStep: {
        step3Countries: step3PendingCount,
        step4Actors: step4PendingCount,
        step5Context: step5PendingCount,
      },
    })
  }, [
    isEditMode,
    isLoadingEvent,
    isSubmitting,
    isValid,
    validation.firstError,
    title,
    duplicateError,
    categoryError,
    missingCount,
    draftSavedAt,
    parentEvent?.id,
    parentEvent?.title,
    parentEvent?.phaseTitle,
    relatedEvents.length,
    participantsSectionCount,
    contextSectionCount,
    recordsSectionCount,
    isDomainIntroOpen,
    introSubStep,
    introSubStepDomain,
    contentWizardStep,
    category,
    eventType,
    aiPanelOpen,
    aiLoading,
    aiPendingCount,
    aiBatchReadyCount,
    effectiveStudioStep,
    hasActorsStep,
    actorsStepLabel,
    step3PendingCount,
    step4PendingCount,
    step5PendingCount,
    onStateChange,
  ])

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) return
    setSubmitAttempted(true)
    try {
      const basicOk = validateBasicInfo({
        title,
        startDate,
        startDateInputError: dateInputErrors.start,
        endDateInputError: dateInputErrors.end,
      })
      if (!basicOk || !category || duplicateBlocking) {
        if (!isEditMode && enableDomainIntro && contentWizardStep === 4) {
          setContentWizardStep(3)
          onDomainIntroChange?.(false, category, eventType, 3)
        }
        return
      }

      setIsSubmitting(true)
      // 상세 페이지 청크를 미리 데워 저장 직후 이동이 매끄럽도록.
      void import('@/pages/events/detail/event-detail.page')

      const includeLocationCoordinates =
        locationLatitude !== null ||
        locationLongitude !== null ||
        (isEditMode && loadedHasCoordinatesRef.current)
      const includeLocationNote =
        Boolean(locationNote.trim()) ||
        (isEditMode && loadedHasLocationNoteRef.current)
      const includeSubtitle =
        Boolean(subtitle.trim()) ||
        (isEditMode && loadedHasSubtitleRef.current)
      const includeOriginalTitle =
        Boolean(originalTitle.trim()) ||
        (isEditMode && loadedHasOriginalTitleRef.current)

      const eventData = buildEventSubmitData({
        title: title.trim(),
        subtitle: includeSubtitle ? subtitle.trim() || null : undefined,
        originalTitle: includeOriginalTitle
          ? originalTitle.trim() || null
          : undefined,
        description: description.trim(),
        startDate,
        startTime,
        startDatePrecision,
        endDate,
        endTime,
        // 종료일이 없으면 정밀도도 보내지 않는다(기본 day가 빈 종료에 붙지 않게)
        endDatePrecision: endDate ? endDatePrecision : undefined,
        domain: category,
        location,
        ...(includeLocationCoordinates && {
          locationLatitude,
          locationLongitude,
        }),
        ...(includeLocationNote && {
          locationNote: locationNote.trim() || null,
        }),
        thumbnail,
        // 신규 등록에서만 유효 — 빈 값('')은 빌더가 undefined(미전송)로 정규화한다
        // (기존 계약 유지). 편집 모드 계층 편집은 상세 '연관' 섹션 담당.
        parentEventId: !isEditMode && parentEvent ? parentEvent.id : '',
        tags: [],
        relatedCountries,
        relatedPersons: [],
        sections: [],
        militaryEvent: undefined,
        conferenceEvent: undefined,
        belligerentsGraph: { countries: [], relations: [] },
        warCost: '',
        mentionedPersons: [],
        childEventIds: [],
        keywords,
        // 편집 시 상세에서 추가한 이미지·캡션을 보존하며 썸네일만 교체.
        // 신규는 undefined → buildEventSubmitData가 thumbnail로 단일 이미지 구성.
        eventImages: isEditMode
          ? buildPreservedEventImages(loadedImagesRef.current, thumbnail)
          : undefined,
      })

      let targetId: string | undefined = eventId
      let saved: EventResponseDto | undefined
      if (isEditMode && eventId) {
        saved = await updateEvent(eventId, {
          // satisfies: 빌더 반환이 DTO에서 표류하면 tsc가 잡는다 (as 캐스트는 은폐)
          ...(eventData satisfies Parameters<typeof updateEvent>[1]),
          type: eventType,
        })
        notify.success('사건이 성공적으로 수정되었습니다!')
      } else {
        const parsedSeriesEdition = seriesEditionInput.trim()
          ? Number.parseInt(seriesEditionInput.trim(), 10)
          : null
        saved = await createEvent({
          ...(eventData satisfies Parameters<typeof createEvent>[0]),
          kind,
          ...(eventType && { type: eventType }),
          ...(selectedSeriesId
            ? {
                seriesId: selectedSeriesId,
                ...(parsedSeriesEdition != null &&
                Number.isFinite(parsedSeriesEdition) &&
                parsedSeriesEdition > 0
                  ? { seriesEdition: parsedSeriesEdition }
                  : {}),
                ...(seriesEditionLabelInput.trim()
                  ? { seriesEditionLabel: seriesEditionLabelInput.trim() }
                  : {}),
              }
            : {}),
          // 참여 인물(세부의 핵심 기록이 인물인 경우) — 생성 요청에 함께 싣는다
          relatedPersons: relatedPersonsPayload(facetDrafts, eventType, domainName),
        })
        targetId = saved.id
        if (
          parentEvent?.phaseId &&
          eventData.parentEventId === parentEvent.id
        ) {
          try {
            await updateEvent(saved.id, {
              phaseId: parentEvent.phaseId,
            } as Parameters<typeof updateEvent>[1])
            saved = { ...saved, phaseId: parentEvent.phaseId }
          } catch {
            notify.error(
              '국면 배정을 반영하지 못했습니다 — 상세 전개에서 지정해 주세요',
            )
          }
        }
        /*
         * 세부의 핵심 기록을 잇는다 — 진영·조약·조직·취임·선거. 사건은 이미 저장됐으므로 하나가 실패해도
         * 되돌리지 않고 무엇이 됐고 무엇을 상세에서 마저 할지 알린다. 상세 캐시 시딩(아래)보다 먼저 해야
         * 상세가 이은 기록까지 담은 채로 열린다.
         */
        const committed = await commitRegisterFacets({
          eventId: saved.id,
          eventTitle: title.trim(),
          startDate: eventData.startDate ?? null,
          location: location || null,
          description: description.trim() || null,
          participants: relatedCountries,
          eventType,
          domain: domainName,
          drafts: {
            ...facetDrafts,
            sides: { ...facetDrafts.sides, names: effectiveSideNames(facetDrafts) },
          },
          relatedEvents,
        })
        if (relatedEvents.length > 0) {
          queryClient.invalidateQueries({ queryKey: ['event-relations'] })
        }
        if (committed.done.length > 0) notify.success(`기록을 이었습니다 — ${committed.done.join(' · ')}`)
        for (const warning of committed.warnings) notify.error(warning)
        if (committed.done.length > 0) saved = await getEventById(saved.id)
        setLastSavedEvent({
          id: saved.id,
          title: title.trim(),
          startYear: currentSignedStartYear,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          datePrecision: endDate ? endDatePrecision : startDatePrecision,
        })
        lastSavedEventRef.current = {
          id: saved.id,
          title: title.trim(),
          startYear: currentSignedStartYear,
        }
        if (hasAnyFacetDraft(facetDrafts)) {
          setLastSavedFacets({
            title: title.trim(),
            type: eventType,
            domain: category,
            drafts: facetDrafts,
          })
        }
        notify.success('사건이 등록되었습니다. 상세에서 내용을 이어서 등록하세요.')
      }

      // 저장된 값이 새 기준선 — 이후 수정분만 다시 dirty가 된다.
      baselineRef.current = snapshotRef.current
      markDirty(false)
      if (!isEditMode) {
        discardDraft()
      }
      recordRecentClassification({ domain: category, type: eventType })
      recordRecentParticipants(relatedCountries)
      if (location.trim()) {
        recordRecentLocation({
          location: location.trim(),
          latitude: locationLatitude,
          longitude: locationLongitude,
          note: locationNote.trim() || null,
        })
      }

      /**
       * `refetchType: 'none'` — **표시만 하고 지금 다시 받지는 않는다.**
       *
       * 페이지 시절엔 저장과 동시에 목록이 언마운트돼 재조회가 아예 안 일어났다. 모달에서는
       * 목록이 뒤에 살아 있어서, 기본값(`'active'`)이면 `autoLoadAll`이 소진해 둔 N페이지가
       * 그 자리에서 전부 재조회된다. 게다가 이 시점엔 사용자가 상세로 갈지(=목록 언마운트,
       * 재조회가 통째로 낭비) 목록에 남을지 아직 고르지도 않았다.
       * 목록에 남는 분기에서 셸이 `refetchQueries`로 되살린다(EventRegisterModal).
       */
      queryClient.invalidateQueries({
        queryKey: eventKeys.lists(),
        refetchType: 'none',
      })
      if (!isEditMode) {
        // 신규 생성만 총개수를 늘림 → 헤더 "전체 N건" 무효화 (수정은 개수 불변)
        queryClient.invalidateQueries({
          queryKey: eventKeys.count(),
          refetchType: 'none',
        })
      }
      /*
       * 사건의 참여 인물·참여국이 박힌 **다른 지면** — 인물 상세 '사건' 탭(person-detail),
       * 국가 대시보드(events-by-country). 모달이 국가 대시보드 위에서 열렸다면 등록 즉시 그
       * 대시보드에 새 사건이 보여야 한다. 마운트된 쿼리만 다시 받는다(목록과 달리 N페이지 소진 없음).
       */
      queryClient.invalidateQueries({ queryKey: personKeys.detailFullAll })
      queryClient.invalidateQueries({ queryKey: eventKeys.byCountryAll() })
      invalidateGamification(queryClient)

      // 캐시 시딩·상세 프리페치는 **셸 종류와 무관하게 항상** 수행한다.
      // 셸이 상세로 이동하든 모달에 잔류하든, 이 시딩이 '무로딩 상세 진입'의 전제다.
      if (targetId) {
        if (saved) {
          queryClient.setQueryData(
            eventKeys.detail(targetId),
            saved as unknown as EventDetail,
          )
        }
        await queryClient.ensureQueryData(eventDetailQueryOptions(targetId))
      }

      setIsSubmitting(false)
      if (targetId) onSaved?.(targetId, isEditMode ? 'edit' : 'create')
    } catch (error) {
      console.error('[EventBasicForm] 사건 저장 실패:', error)
      const rawMessage = error instanceof Error ? error.message : ''
      // 서버의 같은 제목 거절은 영어 원문(응답 본문 JSON)으로 와서 토스트에 그대로 찍혔다
      const isTitleConflict = /Event with title .* already exists/.test(rawMessage)
      notify.error(
        isTitleConflict
          ? '같은 이름의 사건이 이미 있습니다 — 사건명을 바꾸거나 기존 사건을 수정해 주세요.'
          : `사건 ${isEditMode ? '수정' : '등록'}에 실패했습니다: ${
              rawMessage || '알 수 없는 오류'
            }`,
      )
      setIsSubmitting(false)
    }
  }, [
    isSubmitting,
    duplicateBlocking,
    title,
    startDate,
    description,
    startTime,
    endDate,
    endTime,
    category,
    location,
    locationLatitude,
    locationLongitude,
    locationNote,
    thumbnail,
    relatedCountries,
    keywords,
    parentEvent,
    relatedEvents,
    currentSignedStartYear,
    isEditMode,
    eventId,
    queryClient,
    markDirty,
    discardDraft,
    onSaved,
    eventType,
    facetDrafts,
    kind,
    enableDomainIntro,
    contentWizardStep,
    onDomainIntroChange,
  ])

  const handleReset = useCallback(
    (options?: BasicInfoResetOptions) => {
      resetFormFields(options)
      if (options?.keepRelatedCountries) {
        setRelatedCountries((previous) => stripStatehoodRoles(previous))
      }
      // 세부는 분야를 남기는 '계속 등록'에서 함께 남긴다(같은 꼴을 연달아 등록하는 흐름) — 기록 초안은 비운다
      const nextEventType = options?.keepCategory ? eventType : null
      if (!options?.keepCategory) {
        setEventType(null)
        categoryTouchedRef.current = false
      }
      kindTouchedRef.current = false
      setKind(nextEventType && EVENT_TYPES[nextEventType].usuallyCollection ? 'COLLECTION' : 'SINGLE')
      setFacetDrafts(emptyRegisterFacetDrafts())
      setRelatedQuickQuery('')
      setParentQuickQuery('')
      setAiUnmatchedParticipants([])
      setAiUnmatchedPersons([])
      setAiUnmatchedOrganizations([])
      setAiUnmatchedMilitaryUnits([])
      setAiUnmatchedRelatedEvents([])
      setAiGroundingInput(null)
      setAiUndoSnapshot(null)
      const queuedNext = options?.keepCategory
        ? queuedNextRelatedRef.current
        : null
      const prevSaved = lastSavedEventRef.current
      if (queuedNext && prevSaved) {
        setTitle(queuedNext.title)
        const flippedDirection =
          queuedNext.relationType === 'CONCURRENT' ||
          queuedNext.relationType === 'RELATED'
            ? ('outgoing' as const)
            : queuedNext.direction === 'outgoing'
              ? ('incoming' as const)
              : ('outgoing' as const)
        setRelatedEvents([
          {
            relatedEventId: prevSaved.id,
            title: prevSaved.title,
            startYear: prevSaved.startYear ?? null,
            relationType: queuedNext.relationType,
            direction: flippedDirection,
            description: queuedNext.description || undefined,
          },
        ])
        setQueuedNextRelatedEvent(null)
      } else {
        setRelatedEvents([])
        setQueuedNextRelatedEvent(null)
      }
      // parentEvent는 의도적으로 유지 — "계속 등록"의 전형이 같은 상위 밑에 형제
      // 가지를 연달아 등록하는 흐름이다(keepCategory와 같은 근거). 칩이 보이므로
      // 원치 않으면 ✕ 한 번으로 해제된다. 유지된 값은 아래 토큰으로 새 기준선에 편입.
      if (options?.keepCategory && parentEvent?.phaseStartDate) {
        setStartDate(parentEvent.phaseStartDate)
        if (parentEvent.phaseStartPrecision) {
          setStartDatePrecision(parentEvent.phaseStartPrecision)
        }
      }
      setSubmitAttempted(false)
      setAiPanelOpen(false)
      setAiLastSummary(null)
      setContentWizardStep(3)
      setStudioStep(2)
      if (!isEditMode && enableDomainIntro) {
        const reopenIntro = !options?.keepCategory
        if (reopenIntro) {
          setIsDomainIntroOpen(true)
        }
        onDomainIntroChange?.(
          reopenIntro,
          options?.keepCategory ? category : '',
          nextEventType,
          3,
        )
      }
      if (!isEditMode) {
        discardDraft()
      }
      // 비운 결과가 새 기준선 — 토큰을 올리면 기준선 effect가 다시 잡는다.
      setHydrationToken((token) => token + 1)
    },
    [
      resetFormFields,
      eventType,
      category,
      enableDomainIntro,
      onDomainIntroChange,
      setRelatedCountries,
      setStartDate,
      setStartDatePrecision,
      parentEvent?.phaseStartDate,
      parentEvent?.phaseStartPrecision,
      isEditMode,
      discardDraft,
    ],
  )

  const handleOpenDomainIntro = useCallback(
    (subStep?: 1 | 2) => {
      if (!isEditMode && enableDomainIntro) {
        if (subStep) {
          setRequestedIntroSubStep((prev) => ({
            step: subStep,
            seq: (prev?.seq ?? 0) + 1,
          }))
          setIntroSubStep(subStep)
        }
        setContentWizardStep(3)
        onDomainIntroChange?.(true, category, eventType, 3)
        setIsDomainIntroOpen(true)
      }
    },
    [isEditMode, enableDomainIntro, onDomainIntroChange, category, eventType],
  )

  const handleGoToContentStep = useCallback(
    (nextStep: 3 | 4) => {
      if (isEditMode || !enableDomainIntro) return
      setIsDomainIntroOpen(false)
      setContentWizardStep(nextStep)
      onDomainIntroChange?.(false, category, eventType, nextStep)
    },
    [isEditMode, enableDomainIntro, onDomainIntroChange, category, eventType],
  )

  const handleGoToStudioStep = useCallback(
    (nextStep: 2 | 3 | 4 | 5) => {
      if (isEditMode || !enableDomainIntro) return
      setIsDomainIntroOpen(false)
      setStudioStep(nextStep)
      const mappedContentStep: 3 | 4 = nextStep >= 4 ? 4 : 3
      setContentWizardStep(mappedContentStep)
      onDomainIntroChange?.(false, category, eventType, mappedContentStep)
    },
    [isEditMode, enableDomainIntro, onDomainIntroChange, category, eventType],
  )

  const handleToggleAiAssist = useCallback(() => {
    setAiPanelOpen((prev) => !prev)
  }, [])

  const handleOpenAiAssist = useCallback(() => {
    setAiPanelOpen(true)
  }, [])

  const countryNameOf = useCallback(
    (ref: { countryId?: string | null; historicalCountryId?: string | null }) =>
      (ref.historicalCountryId
        ? availableHistoricalCountries.find((country) => country.id === ref.historicalCountryId)?.name
        : ref.countryId
          ? availableCountries.find((country) => country.id === ref.countryId)?.name
          : null) ?? null,
    [availableCountries, availableHistoricalCountries],
  )

  /**
   * 미등록 후보 인물의 국적 힌트 — 진영(A·B)이 있으면 **같은 진영**의 참여국만, 진영이 없으면 첫 참여국.
   * 같은 진영에 등록된 나라가 없을 때 첫 참여국으로 넘기면 상대 진영 나라가 국적이 된다
   * (레히펠트: '마자르 연맹'이 DB 나라와 안 맞아 B가 비자, 마자르 지휘관이 동프랑크로 잡혔다).
   */
  const unmatchedPersonCountryFor = useCallback(
    (candidate: EventFormAssistUnmatchedPerson) =>
      candidate.side
        ? (relatedCountries.find(
            (row) => facetDrafts.sides.assignment[participantKey(row)] === candidate.side,
          ) ?? null)
        : (relatedCountries[0] ?? null),
    [relatedCountries, facetDrafts.sides.assignment],
  )

  /** 미등록 후보로 만든 인물 — 사건 핵심 인물(권력자면 권력 축, 진영 있으면 진영)에 잇고 후보에서 뺀다 */
  const handleUnmatchedPersonLinked = useCallback(
    (created: LinkedPersonSummary, up: EventFormAssistUnmatchedPerson) => {
      setFacetDrafts((prev) => {
        const nextPersons = prev.persons.some(
          (p) => p.personId === created.id,
        )
          ? prev.persons
          : [
              ...prev.persons,
              {
                personId: created.id,
                name: created.displayName,
                role: up.role ?? undefined,
                note: up.note ?? undefined,
                countryId: created.countryId,
                historicalCountryId:
                  created.historicalCountryId,
              },
            ]
        const nextPower =
          up.isPowerHolder &&
          !prev.power.some((pw) => pw.personId === created.id)
            ? [
                ...prev.power,
                {
                  personId: created.id,
                  name: created.displayName,
                  role: up.role ?? undefined,
                  note: up.note ?? undefined,
                  countryId: created.countryId,
                  historicalCountryId:
                    created.historicalCountryId,
                },
              ]
            : prev.power
        const nextPersonAssign =
          up.side === 'A' ||
          up.side === 'B' ||
          up.side === 'C' ||
          up.side === 'D'
            ? {
                ...(prev.sides.personAssignment ?? {}),
                // 진영 배정은 'A'·'B'·'C'·'D' 키 — 예전 'first'/'second'는 진영 선택기가 읽지 못했다
                [created.id]: up.side,
              }
            : prev.sides.personAssignment
        return {
          ...prev,
          persons: nextPersons,
          power: nextPower,
          sides: {
            ...prev.sides,
            ...(nextPersonAssign
              ? { personAssignment: nextPersonAssign }
              : {}),
          },
        }
      })
      setAiUnmatchedPersons((prev) => prev.filter((item) => item.name !== up.name))
    },
    [],
  )

  /** 못 맞춘 참여국을 고른(또는 방금 등록한) 나라로 참여국에 붙인다 — AI가 준 역할·설명·진영 그대로 */
  const handleLinkUnmatchedParticipant = useCallback(
    (
      participant: EventFormAssistParticipant,
      country: { id: string; isHistorical: boolean; name?: string },
    ) => {
      if (country.isHistorical) {
        if (
          !availableHistoricalCountries.some((item) => item.id === country.id)
        ) {
          if (country.name) {
            upsertFormHistoricalCountry({
              id: country.id,
              name: country.name,
            } as Parameters<typeof upsertFormHistoricalCountry>[0])
          }
          void refetchFormEntities()
        }
        void queryClient.invalidateQueries({
          queryKey: ['historicalCountries'],
        })
        void queryClient.invalidateQueries({
          queryKey: ['historical-countries'],
        })
        void queryClient.invalidateQueries({
          queryKey: ['countries'],
        })
      }
      const row: EventCountryParticipant = country.isHistorical
        ? {
            historicalCountryId: country.id,
            role: participant.role,
            roleDescription: participant.roleDescription,
          }
        : {
            countryId: country.id,
            role: participant.role,
            roleDescription: participant.roleDescription,
          }
      const rowKey = participantKey(row)
      setRelatedCountries((prev) =>
        prev.some((existing) => participantKey(existing) === rowKey)
          ? prev
          : [...prev, row],
      )
      const side = participant.side
      if (side === 'A' || side === 'B' || side === 'C' || side === 'D') {
        setFacetDrafts((prev) =>
          prev.sides.assignment[rowKey]
            ? prev
            : {
                ...prev,
                sides: {
                  ...prev.sides,
                  assignment: { ...prev.sides.assignment, [rowKey]: side },
                },
              },
        )
      }
      setAiUnmatchedParticipants((prev) =>
        prev.filter((item) => item.name !== participant.name),
      )
    },
    [availableHistoricalCountries, queryClient, refetchFormEntities],
  )

  /** 못 맞춘 조직을 고른 기존 조직·정당으로 붙인다 */
  const handleLinkUnmatchedOrganization = useCallback(
    (
      organization: EventFormAssistUnmatchedOrganization,
      match: UnmatchedOrganizationMatch,
    ) => {
      const side = organization.side
      setFacetDrafts((prev) => {
        const entry = { id: match.id, name: match.name, role: organization.role }
        if (match.isPoliticalParty) {
          const parties = prev.politicalParties ?? []
          return {
            ...prev,
            politicalParties: parties.some((party) => party.id === match.id)
              ? parties
              : [...parties, entry],
            sides:
              side && !prev.sides.politicalPartyAssignment?.[match.id]
                ? {
                    ...prev.sides,
                    politicalPartyAssignment: {
                      ...(prev.sides.politicalPartyAssignment ?? {}),
                      [match.id]: side,
                    },
                  }
                : prev.sides,
          }
        }
        return {
          ...prev,
          organizations: prev.organizations.some((org) => org.id === match.id)
            ? prev.organizations
            : [...prev.organizations, entry],
          sides:
            side && !prev.sides.organizationAssignment?.[match.id]
              ? {
                  ...prev.sides,
                  organizationAssignment: {
                    ...(prev.sides.organizationAssignment ?? {}),
                    [match.id]: side,
                  },
                }
              : prev.sides,
        }
      })
      setAiUnmatchedOrganizations((prev) =>
        prev.filter((item) => item.name !== organization.name),
      )
    },
    [],
  )

  /** 못 맞춘 군부대·사령부를 기존 부대 또는 방금 등록한 정본 MilitaryUnit으로 이어 진영에 투입한다 */
  const handleLinkUnmatchedMilitaryUnit = useCallback(
    (
      candidate: EventFormAssistUnmatchedMilitaryUnit,
      linkedUnit: LinkedMilitaryUnitTarget,
    ) => {
      setFacetDrafts((prev) => {
        const currentUnits = prev.deployedUnits ?? []
        const alreadyExists = currentUnits.some(
          (unitEntry) => unitEntry.militaryUnitId === linkedUnit.militaryUnitId,
        )
        const nextUnits = alreadyExists
          ? currentUnits
          : [
              ...currentUnits,
              {
                militaryUnitId: linkedUnit.militaryUnitId,
                name: linkedUnit.name,
                unitType: linkedUnit.unitType ?? candidate.unitType ?? null,
                branch: linkedUnit.branch ?? candidate.branch ?? null,
                countryId:
                  linkedUnit.countryId ?? candidate.matchedCountryId ?? null,
                historicalCountryId:
                  linkedUnit.historicalCountryId ??
                  candidate.matchedHistoricalCountryId ??
                  null,
                countryName:
                  linkedUnit.countryName ?? candidate.countryName ?? null,
                role: candidate.role ?? null,
                note: candidate.note ?? null,
              },
            ]
        const targetHistId =
          linkedUnit.historicalCountryId ?? candidate.matchedHistoricalCountryId
        const targetModId =
          linkedUnit.countryId ?? candidate.matchedCountryId
        const countrySlot = targetHistId
          ? prev.sides.assignment[`h:${targetHistId}`]
          : targetModId
            ? prev.sides.assignment[`m:${targetModId}`]
            : undefined
        const effectiveSlot = candidate.side ?? countrySlot ?? null
        const nextSides =
          effectiveSlot &&
          !prev.sides.unitAssignment?.[linkedUnit.militaryUnitId]
            ? {
                ...prev.sides,
                unitAssignment: {
                  ...(prev.sides.unitAssignment ?? {}),
                  [linkedUnit.militaryUnitId]: effectiveSlot,
                },
              }
            : prev.sides
        return {
          ...prev,
          deployedUnits: nextUnits,
          sides: nextSides,
        }
      })
      setAiUnmatchedMilitaryUnits((prev) =>
        prev.filter(
          (item) =>
            !(
              item.name === candidate.name &&
              (item.matchedHistoricalCountryId ?? item.matchedCountryId ?? '') ===
                (candidate.matchedHistoricalCountryId ??
                  candidate.matchedCountryId ??
                  '')
            ),
        ),
      )
    },
    [],
  )

  const handleLinkUnmatchedRelatedEvent = useCallback(
    (
      related: EventFormAssistUnmatchedRelatedEvent,
      match: UnmatchedRelatedEventMatch,
    ) => {
      setRelatedEvents((prev) =>
        prev.some((item) => item.relatedEventId === match.id)
          ? prev
          : [
              ...prev,
              {
                relatedEventId: match.id,
                title: match.title,
                dateLabel: match.dateLabel,
                relationType: related.relationType,
                direction: related.direction,
                description: related.description || undefined,
              },
            ],
      )
      setAiUnmatchedRelatedEvents((prev) =>
        prev.filter((item) => item.title !== related.title),
      )
      if (queuedNextRelatedRef.current?.title === related.title) {
        setQueuedNextRelatedEvent(null)
      }
    },
    [],
  )

  const handleUndoAiAssist = useCallback(() => {
    if (!aiUndoSnapshot) return
    setTitle(aiUndoSnapshot.title)
    setSubtitle(aiUndoSnapshot.subtitle)
    setOriginalTitle(aiUndoSnapshot.originalTitle)
    setDescription(aiUndoSnapshot.description)
    setStartDate(aiUndoSnapshot.startDate)
    setStartDatePrecision(aiUndoSnapshot.startDatePrecision)
    setEndDate(aiUndoSnapshot.endDate)
    setEndDatePrecision(aiUndoSnapshot.endDatePrecision)
    setLocation(aiUndoSnapshot.location)
    setLocationLatitude(aiUndoSnapshot.locationLatitude)
    setLocationLongitude(aiUndoSnapshot.locationLongitude)
    setLocationNote(aiUndoSnapshot.locationNote)
    setKeywords(aiUndoSnapshot.keywords)
    setCategory(aiUndoSnapshot.category)
    setEventType(aiUndoSnapshot.eventType)
    setRelatedCountries(aiUndoSnapshot.relatedCountries)
    setFacetDrafts(aiUndoSnapshot.facetDrafts)
    setParentEvent(aiUndoSnapshot.parentEvent)
    setRelatedEvents(aiUndoSnapshot.relatedEvents)
    setAiUnmatchedMilitaryUnits([])
    setAiUndoSnapshot(null)
    setAiLastSummary(null)
    setAiFilled({})
    notify.info('AI 초안 채우기 이전 입력 상태로 되돌렸습니다.')
  }, [
    aiUndoSnapshot,
    setTitle,
    setSubtitle,
    setOriginalTitle,
    setDescription,
    setStartDate,
    setStartDatePrecision,
    setEndDate,
    setEndDatePrecision,
    setLocation,
    setLocationLatitude,
    setLocationLongitude,
    setLocationNote,
    setKeywords,
    setCategory,
    setRelatedCountries,
  ])

  const runEventAiAssist = useCallback(
    async (
      promptOrText: string,
      preferredModel?: string,
      options?: { keepExisting?: boolean; autoTriggered?: boolean },
    ) => {
      const trimmedPrompt = promptOrText.trim()
      if (!trimmedPrompt || aiLoading) return
      setAiLoading(true)
      setAiErrorMessage(null)
      try {
        const isValidSlot = (
          slotValue: EventFormAssistSideSlot | null | undefined,
        ): slotValue is SideSlot =>
          slotValue === 'A' ||
          slotValue === 'B' ||
          slotValue === 'C' ||
          slotValue === 'D'

        const parentDateLabel = parentDetail
          ? eventDateLabel(parentDetail)
          : null
        const participantHintNames = relatedCountries
          .map((row) => participantName(row))
          .filter((countryLabel) => countryLabel && countryLabel !== '이름 모를 나라')
        const parsedEdition = seriesEditionInput.trim()
          ? Number.parseInt(seriesEditionInput.trim(), 10)
          : null
        const seriesContextTitle =
          selectedSeriesQuery.data?.title ||
          initialSeriesPrefill?.title ||
          null

        const res = await assistEventForm({
          promptOrText: trimmedPrompt,
          scope: isEditMode ? 'basic' : aiFillScope,
          currentTitle: title.trim() || undefined,
          currentDomain: category || undefined,
          currentEventType: eventType || undefined,
          parentEventContext: parentEvent
            ? {
                id: parentEvent.id,
                title: parentEvent.title,
                dateLabel: parentDateLabel,
              }
            : null,
          participantHints:
            participantHintNames.length > 0 ? participantHintNames : undefined,
          seriesContext: seriesContextTitle
            ? {
                title: seriesContextTitle,
                edition:
                  parsedEdition != null && Number.isFinite(parsedEdition)
                    ? parsedEdition
                    : null,
                editionLabel: seriesEditionLabelInput.trim() || null,
              }
            : null,
          preferredModel,
        })

        const includeFullFacets = !isEditMode && aiFillScope === 'full'

        setAiDiagnostics(res.diagnostics ?? [])
        setAiUnmatchedPersons(
          includeFullFacets ? (res.unmatchedPersons ?? []) : [],
        )
        setAiGroundingInput(groundingInputFromDraft(res))
        // 편집 모드 또는 '기본 골격만' 범위에서는 인물·조직·군부대·연관 사건 미등록 후보를 띄우지 않는다
        setAiUnmatchedOrganizations(
          includeFullFacets ? (res.unmatchedOrganizations ?? []) : [],
        )
        setAiUnmatchedMilitaryUnits(
          includeFullFacets ? (res.unmatchedMilitaryUnits ?? []) : [],
        )
        setAiUnmatchedRelatedEvents(
          includeFullFacets ? (res.unmatchedRelatedEvents ?? []) : [],
        )

        setAiUndoSnapshot({
          title,
          subtitle,
          originalTitle,
          description,
          startDate,
          startDatePrecision,
          endDate,
          endDatePrecision,
          location,
          locationLatitude,
          locationLongitude,
          locationNote,
          keywords: [...keywords],
          category,
          eventType,
          relatedCountries: [...relatedCountries],
          facetDrafts,
          parentEvent,
          relatedEvents: [...relatedEvents],
        })

        const shouldOverwrite = options?.keepExisting ? false : aiOverwrite
        const filled: AiFilledValues = {}
        const mayFill = (key: AiFilledKey, current: string) =>
          canAiFill(current, aiFilled[key], shouldOverwrite)

        if (res.title && (mayFill('title', title))) {
          setTitle(res.title)
          filled.title = res.title
        }
        if (res.subtitle && (mayFill('subtitle', subtitle))) {
          setSubtitle(res.subtitle)
          filled.subtitle = res.subtitle
        }
        if (
          res.originalTitle &&
          (mayFill('originalTitle', originalTitle))
        ) {
          setOriginalTitle(res.originalTitle)
          filled.originalTitle = res.originalTitle
        }
        if (res.description && (mayFill('description', description))) {
          setDescription(res.description)
          filled.description = res.description
        }
        if (res.startDate && (mayFill('startDate', startDate))) {
          setStartDate(res.startDate)
          setStartDatePrecision(res.startDatePrecision)
          filled.startDate = res.startDate
        }
        if (res.endDate && (mayFill('endDate', endDate))) {
          setEndDate(res.endDate)
          setEndDatePrecision(res.endDatePrecision)
          filled.endDate = res.endDate
        }
        if (res.location && (mayFill('location', location))) {
          setLocation(res.location)
          filled.location = res.location ?? location
        }
        if (
          res.locationLatitude != null &&
          res.locationLongitude != null &&
          (mayFill('location', location) ||
            (locationLatitude == null && locationLongitude == null))
        ) {
          setLocationLatitude(res.locationLatitude)
          setLocationLongitude(res.locationLongitude)
          filled.location = res.location ?? location
        }
        if (res.locationNote && (shouldOverwrite || !locationNote.trim())) {
          setLocationNote(res.locationNote)
          filled.location = res.location ?? location
        }
        if (
          res.keywords.length > 0 &&
          (mayFill('keywords', keywords.join()))
        ) {
          setKeywords(res.keywords)
          filled.keywords = res.keywords.join()
        }

        const resolvedDomain: EventDomainKey | '' = isEventDomainKey(res.domain)
          ? res.domain
          : category
        let resolvedSubtype: EventTypeKey | null =
          res.eventType && isEventTypeKey(res.eventType)
            ? res.eventType
            : eventType

        const hasAnyAiSideSignal = Boolean(
          res.sides?.sideAName?.trim() ||
            res.sides?.sideBName?.trim() ||
            res.sides?.sideAOutcome ||
            res.sides?.sideBOutcome ||
            res.participants.some((partItem) => isValidSlot(partItem.side)) ||
            (res.persons ?? []).some((personEntry) => isValidSlot(personEntry.side)) ||
            (res.organizations ?? []).some((orgEntry) => isValidSlot(orgEntry.side)) ||
            (res.militaryUnits ?? []).some((unitEntry) => isValidSlot(unitEntry.side)),
        )

        if (!resolvedSubtype) {
          if (res.treaty && res.treaty.mode !== 'none') {
            resolvedSubtype = 'TREATY'
          } else if (
            hasAnyAiSideSignal &&
            (!resolvedDomain || resolvedDomain === 'MILITARY')
          ) {
            resolvedSubtype = res.kind === 'COLLECTION' ? 'WAR' : 'BATTLE'
          } else if (res.sides?.sideAName && res.sides?.sideBName) {
            resolvedSubtype = res.kind === 'COLLECTION' ? 'WAR' : 'BATTLE'
          }
        }

        // 진입 프리필(initialDomain·initialEventType)은 고정하고, 수동 선택 분류는 덮어쓰기(shouldOverwrite)가 꺼져 있을 때만 보호한다
        const preservePickedCategory = Boolean(
          category &&
            (isEventDomainKey(initialDomain) ||
              (!shouldOverwrite && categoryTouchedRef.current)),
        )
        const preservePickedSubtype = Boolean(
          eventType &&
            (isEventTypeKey(initialEventType) ||
              (!shouldOverwrite && categoryTouchedRef.current)),
        )
        const effectiveDomain =
          (shouldOverwrite && !preservePickedCategory) || !category
            ? resolvedDomain
            : category
        const effectiveSubtype =
          (shouldOverwrite && !preservePickedSubtype) || !eventType
            ? resolvedSubtype
            : eventType

        if (
          resolvedDomain &&
          ((shouldOverwrite && !preservePickedCategory) || !category)
        ) {
          categoryTouchedRef.current = true
          setCategory(resolvedDomain)
          filled.category = `${effectiveDomain}/${effectiveSubtype ?? ''}`
        }
        if (
          resolvedSubtype &&
          ((shouldOverwrite && !preservePickedSubtype) || !eventType)
        ) {
          setEventType(resolvedSubtype)
          filled.category = `${effectiveDomain}/${effectiveSubtype ?? ''}`
        }
        if (!isEditMode && (shouldOverwrite || !kindTouchedRef.current)) {
          kindTouchedRef.current = true
          setKind(res.kind)
        }

        const mappedParticipants: EventCountryParticipant[] = []
        const unmatchedParticipants: EventFormAssistParticipant[] = []
        const aiCountrySideHints: Record<string, SideSlot> = {}
        const seenKeys = new Set<string>()
        for (const part of res.participants) {
          let histId = part.matchedHistoricalCountryId
          let modId = part.matchedCountryId
          // 서버가 맞춘 나라가 내 국가 목록에 없으면(다른 계정 소유 등) 잇지 않는다 — '이름 모를 나라' 줄로
          // 남아 저장에서 막히는 대신 미등록 후보로 넘겨 등록·잇기까지 이어지게. 목록 로딩 중엔 판단 보류.
          const demoted =
            !polityListsLoading &&
            ((Boolean(histId) &&
              !availableHistoricalCountries.some((hc) => hc.id === histId)) ||
              (Boolean(modId) && !availableCountries.some((mc) => mc.id === modId)))
          if (demoted) {
            histId = null
            modId = null
          }
          if (!histId && !modId && part.name) {
            const foundHist = availableHistoricalCountries.find(
              (hc) => hc.name === part.name,
            )
            if (foundHist) {
              histId = foundHist.id
            } else {
              const foundMod = availableCountries.find(
                (mc) => mc.name === part.name,
              )
              if (foundMod) modId = foundMod.id
            }
          }
          if (!histId && !modId) {
            if (
              part.name &&
              !unmatchedParticipants.some((item) => item.name === part.name)
            ) {
              unmatchedParticipants.push(
                demoted
                  ? { ...part, matchedCountryId: null, matchedHistoricalCountryId: null }
                  : part,
              )
            }
            continue
          }
          const row: EventCountryParticipant = histId
            ? {
                historicalCountryId: histId,
                role: part.role,
                roleDescription: part.roleDescription,
              }
            : {
                countryId: modId,
                role: part.role,
                roleDescription: part.roleDescription,
              }
          const pKey = participantKey(row)
          if (seenKeys.has(pKey)) continue
          seenKeys.add(pKey)
          mappedParticipants.push(row)
          if (isValidSlot(part.side)) {
            aiCountrySideHints[pKey] = part.side
          }
        }

        setAiUnmatchedParticipants(unmatchedParticipants)

        let finalParticipants = relatedCountries
        if (mappedParticipants.length > 0) {
          if (shouldOverwrite || relatedCountries.length === 0) {
            finalParticipants = mappedParticipants
            setRelatedCountries(mappedParticipants)
            filled.countries = '1'
          } else {
            const mappedByKey = new Map(
              mappedParticipants.map((row) => [participantKey(row), row]),
            )
            let upgradedExisting = false
            const updatedExisting = relatedCountries.map((existingRow) => {
              const aiRow = mappedByKey.get(participantKey(existingRow))
              if (!aiRow) return existingRow
              const nextRole =
                (!existingRow.role || existingRow.role === 'PARTICIPANT') &&
                aiRow.role &&
                aiRow.role !== 'PARTICIPANT'
                  ? aiRow.role
                  : existingRow.role
              const nextDesc =
                !existingRow.roleDescription?.trim() &&
                aiRow.roleDescription?.trim()
                  ? aiRow.roleDescription
                  : existingRow.roleDescription
              if (
                nextRole !== existingRow.role ||
                nextDesc !== existingRow.roleDescription
              ) {
                upgradedExisting = true
                return {
                  ...existingRow,
                  role: nextRole,
                  roleDescription: nextDesc,
                }
              }
              return existingRow
            })
            const existingSet = new Set(updatedExisting.map(participantKey))
            const additions = mappedParticipants.filter(
              (row) => !existingSet.has(participantKey(row)),
            )
            if (additions.length > 0 || upgradedExisting) {
              finalParticipants = [...updatedExisting, ...additions]
              setRelatedCountries(finalParticipants)
              filled.countries = '1'
            }
          }
        }

        // 진영(기본·전체 모드 공통) + 상위·연관·인물·조약·선거·조직/정당('전체 구성' 모드) 자동 채우기
        if (!isEditMode) {
          if (includeFullFacets) {
            // '새 하위 사건 만들기'(initialParent)로 진입해 고정된 상위 사건은 덮어쓰지 않는다
            const isInitialParentLocked = Boolean(
              initialParent?.id && parentEvent?.id === initialParent.id,
            )
            if (
              res.parentEvent &&
              !isInitialParentLocked &&
              (shouldOverwrite || !parentEvent)
            ) {
              setParentEvent({
                id: res.parentEvent.id,
                title: res.parentEvent.title,
              })
              filled.parent = '1'
            }

            if (res.relatedEvents && res.relatedEvents.length > 0) {
              const nextParentId =
                (shouldOverwrite || !parentEvent
                  ? res.parentEvent?.id
                  : parentEvent?.id) ?? null
              const incomingRelated: EventRelatedDraft[] = res.relatedEvents
                .filter((rel) => rel.relatedEventId !== nextParentId)
                .map((rel) => ({
                  relatedEventId: rel.relatedEventId,
                  title: rel.title,
                  dateLabel: rel.dateLabel,
                  startYear: rel.startYear,
                  relationType: rel.relationType,
                  direction: rel.direction,
                  description: rel.description,
                }))
              if (incomingRelated.length > 0) {
                if (shouldOverwrite || relatedEvents.length === 0) {
                  setRelatedEvents(incomingRelated)
                  filled.related = '1'
                } else {
                  const haveIds = new Set(
                    relatedEvents.map((item) => item.relatedEventId),
                  )
                  const freshRelated = incomingRelated.filter(
                    (item) => !haveIds.has(item.relatedEventId),
                  )
                  if (freshRelated.length > 0) {
                    setRelatedEvents([...relatedEvents, ...freshRelated])
                    filled.related = '1'
                  }
                }
              }
            }
          }

          const resolvedFacets = typeFacets(
            effectiveSubtype ?? null,
            effectiveDomain || null,
          )
          const coreSet = new Set(resolvedFacets.core)

          const aiSideNameList: Array<string | null | undefined> = [
            res.sides?.sideAName,
            res.sides?.sideBName,
            res.sides?.sideCName,
            res.sides?.sideDName,
          ]
          const hasExtraAiSide = Boolean(
            res.sides?.sideCName?.trim() ||
              res.sides?.sideDName?.trim() ||
              Object.values(aiCountrySideHints).some(
                (sl) => sl === 'C' || sl === 'D',
              ) ||
              (includeFullFacets &&
                ((res.persons ?? []).some(
                  (personEntry) =>
                    personEntry.side === 'C' || personEntry.side === 'D',
                ) ||
                  (res.organizations ?? []).some(
                    (orgEntry) => orgEntry.side === 'C' || orgEntry.side === 'D',
                  ) ||
                  (res.militaryUnits ?? []).some(
                    (unitEntry) =>
                      unitEntry.side === 'C' || unitEntry.side === 'D',
                  ))),
          )
          const targetSlotCount = hasExtraAiSide
            ? res.sides?.sideDName?.trim() ||
              Object.values(aiCountrySideHints).includes('D') ||
              (includeFullFacets &&
                ((res.persons ?? []).some(
                  (personEntry) => personEntry.side === 'D',
                ) ||
                  (res.organizations ?? []).some(
                    (orgEntry) => orgEntry.side === 'D',
                  ) ||
                  (res.militaryUnits ?? []).some(
                    (unitEntry) => unitEntry.side === 'D',
                  )))
              ? 4
              : 3
            : Math.max(2, facetDrafts.sides.names.length)
          const nextSideNames: string[] = Array.from(
            { length: targetSlotCount },
            (_, idx) =>
              shouldOverwrite
                ? (aiSideNameList[idx] ?? '')
                : facetDrafts.sides.names[idx]?.trim() ||
                  (aiSideNameList[idx] ?? ''),
          )
          const hadExistingSides = hasPopulatedSidesDraft(facetDrafts.sides)
          const baseCountryAssignment: Record<string, SideSlot> =
            shouldOverwrite || !hadExistingSides
              ? { ...aiCountrySideHints }
              : { ...aiCountrySideHints, ...facetDrafts.sides.assignment }
          const shouldSuggestSides =
            coreSet.has('sides') ||
            hasAnyAiSideSignal ||
            hadExistingSides
          const nextCountryAssignment = shouldSuggestSides
            ? suggestSideAssignment(finalParticipants, baseCountryAssignment)
            : {}
          const nextOutcomes: NonNullable<
            ReturnType<typeof pruneFacetDraftsForType>['sides']['outcomes']
          > = {
            ...(shouldOverwrite ? {} : (facetDrafts.sides.outcomes ?? {})),
          }
          const aiSideOutcomes: Record<
            SideSlot,
            NonNullable<typeof res.sides>['sideAOutcome']
          > = {
            ['A']: res.sides?.sideAOutcome ?? null,
            ['B']: res.sides?.sideBOutcome ?? null,
            ['C']: res.sides?.sideCOutcome ?? null,
            ['D']: res.sides?.sideDOutcome ?? null,
          }
          for (const slotKey of ['A', 'B', 'C', 'D'] as const) {
            const outVal = aiSideOutcomes[slotKey]
            if (
              outVal &&
              (shouldOverwrite || !facetDrafts.sides.outcomes?.[slotKey])
            ) {
              nextOutcomes[slotKey] = outVal
            }
          }

          const aiPersons = includeFullFacets ? (res.persons ?? []) : []
          const existingPersons =
            includeFullFacets && shouldOverwrite ? [] : facetDrafts.persons
          const existingPersonIds = new Set(
            existingPersons.map((personItem) => personItem.personId),
          )
          const mergedPersons = [...existingPersons]
          const nextPersonAssignment: Record<string, SideSlot> =
            includeFullFacets && shouldOverwrite
              ? {}
              : { ...(facetDrafts.sides.personAssignment ?? {}) }

          const existingPower =
            includeFullFacets && shouldOverwrite ? [] : facetDrafts.power
          const existingPowerIds = new Set(
            existingPower.map((powerItem) => powerItem.personId),
          )
          const mergedPower = [...existingPower]

          for (const personItem of aiPersons) {
            if (
              coreSet.has('power') &&
              (personItem.isPowerHolder || aiPersons.length === 1) &&
              !existingPowerIds.has(personItem.personId)
            ) {
              existingPowerIds.add(personItem.personId)
              mergedPower.push({
                personId: personItem.personId,
                name: personItem.name,
                role: personItem.role ?? undefined,
                note: personItem.note ?? undefined,
                countryId: personItem.countryId,
                historicalCountryId: personItem.historicalCountryId,
              })
            }
            if (!existingPersonIds.has(personItem.personId)) {
              existingPersonIds.add(personItem.personId)
              mergedPersons.push({
                personId: personItem.personId,
                name: personItem.name,
                role: personItem.role ?? undefined,
                note: personItem.note ?? undefined,
                countryId: personItem.countryId,
                historicalCountryId: personItem.historicalCountryId,
              })
            }
            if (
              isValidSlot(personItem.side) &&
              !nextPersonAssignment[personItem.personId]
            ) {
              nextPersonAssignment[personItem.personId] = personItem.side
            }
          }

          const aiOrgs = includeFullFacets ? (res.organizations ?? []) : []
          const existingOrgs =
            includeFullFacets && shouldOverwrite ? [] : facetDrafts.organizations
          const existingOrgIds = new Set(
            existingOrgs.map((orgEntry) => orgEntry.id),
          )
          const mergedOrgs = [...existingOrgs]
          const nextOrgAssignment: Record<string, SideSlot> =
            includeFullFacets && shouldOverwrite
              ? {}
              : { ...(facetDrafts.sides.organizationAssignment ?? {}) }

          const existingParties =
            includeFullFacets && shouldOverwrite
              ? []
              : (facetDrafts.politicalParties ?? [])
          const existingPartyIds = new Set(existingParties.map((pt) => pt.id))
          const mergedParties = [...existingParties]
          const nextPartyAssignment: Record<string, SideSlot> =
            includeFullFacets && shouldOverwrite
              ? {}
              : { ...(facetDrafts.sides.politicalPartyAssignment ?? {}) }

          for (const org of aiOrgs) {
            if (org.isPoliticalParty) {
              if (!existingPartyIds.has(org.id)) {
                existingPartyIds.add(org.id)
                mergedParties.push({
                  id: org.id,
                  name: org.name,
                  role: org.role,
                })
              }
              if (
                isValidSlot(org.side) &&
                !nextPartyAssignment[org.id]
              ) {
                nextPartyAssignment[org.id] = org.side
              }
            } else {
              if (!existingOrgIds.has(org.id)) {
                existingOrgIds.add(org.id)
                mergedOrgs.push({
                  id: org.id,
                  name: org.name,
                  role: org.role,
                })
              }
              if (
                isValidSlot(org.side) &&
                !nextOrgAssignment[org.id]
              ) {
                nextOrgAssignment[org.id] = org.side
              }
            }
          }

          const aiUnits = includeFullFacets ? (res.militaryUnits ?? []) : []
          const existingUnits =
            includeFullFacets && shouldOverwrite
              ? []
              : (facetDrafts.deployedUnits ?? [])
          const existingUnitIds = new Set(
            existingUnits.map((unitEntry) => unitEntry.militaryUnitId),
          )
          const mergedUnits = [...existingUnits]
          const nextUnitAssignment: Record<string, SideSlot> =
            includeFullFacets && shouldOverwrite
              ? {}
              : { ...(facetDrafts.sides.unitAssignment ?? {}) }
          for (const unitEntry of aiUnits) {
            if (!existingUnitIds.has(unitEntry.militaryUnitId)) {
              existingUnitIds.add(unitEntry.militaryUnitId)
              mergedUnits.push({
                militaryUnitId: unitEntry.militaryUnitId,
                name: unitEntry.name,
                unitType: unitEntry.unitType,
                branch: unitEntry.branch,
                countryId: unitEntry.countryId,
                historicalCountryId: unitEntry.historicalCountryId,
                countryName: unitEntry.countryName,
                role: unitEntry.role,
                note: unitEntry.note,
              })
            }
            const inferredSlot = isValidSlot(unitEntry.side)
              ? unitEntry.side
              : unitEntry.historicalCountryId
                ? nextCountryAssignment[`h:${unitEntry.historicalCountryId}`]
                : unitEntry.countryId
                  ? nextCountryAssignment[`m:${unitEntry.countryId}`]
                  : undefined
            if (
              inferredSlot &&
              !nextUnitAssignment[unitEntry.militaryUnitId]
            ) {
              nextUnitAssignment[unitEntry.militaryUnitId] = inferredSlot
            }
          }

          const nextTreaty =
            includeFullFacets &&
            res.treaty &&
            res.treaty.mode !== 'none' &&
            (shouldOverwrite || facetDrafts.treaty.mode === 'none')
              ? res.treaty
              : facetDrafts.treaty

          const nextElection =
            includeFullFacets &&
            res.election &&
            (shouldOverwrite || !facetDrafts.election)
              ? res.election
              : facetDrafts.election

          const candidateDrafts: RegisterFacetDrafts = pruneFacetDraftsForType(
            {
              ...facetDrafts,
              persons: mergedPersons,
              power: mergedPower,
              treaty: nextTreaty,
              election: nextElection,
              organizations: mergedOrgs,
              politicalParties: mergedParties,
              ...(mergedUnits.length > 0 ? { deployedUnits: mergedUnits } : {}),
              sides: {
                ...facetDrafts.sides,
                names: nextSideNames,
                assignment: nextCountryAssignment,
                ...(Object.keys(nextOutcomes).length > 0
                  ? { outcomes: nextOutcomes }
                  : {}),
                ...(Object.keys(nextPersonAssignment).length > 0
                  ? { personAssignment: nextPersonAssignment }
                  : {}),
                ...(Object.keys(nextOrgAssignment).length > 0
                  ? { organizationAssignment: nextOrgAssignment }
                  : {}),
                ...(Object.keys(nextPartyAssignment).length > 0
                  ? { politicalPartyAssignment: nextPartyAssignment }
                  : {}),
                ...(Object.keys(nextUnitAssignment).length > 0
                  ? { unitAssignment: nextUnitAssignment }
                  : {}),
              },
            },
            effectiveSubtype ?? null,
            effectiveDomain || null,
          )

          setFacetDrafts(candidateDrafts)

          if (
            hasAnyAiSideSignal &&
            (candidateDrafts.sides.names.some(
              (sideLabel) => sideLabel.trim().length > 0,
            ) ||
              Object.keys(candidateDrafts.sides.assignment).length > 0)
          ) {
            filled.sides = '1'
          }
          if (
            aiPersons.length > 0 &&
            (candidateDrafts.persons.length > 0 || candidateDrafts.power.length > 0)
          ) {
            filled.persons = '1'
          }
          if (nextTreaty !== facetDrafts.treaty && candidateDrafts.treaty.mode !== 'none') {
            filled.treaty = '1'
          }
          if (nextElection !== facetDrafts.election && candidateDrafts.election) {
            filled.election = '1'
          }
          if (
            aiOrgs.length > 0 &&
            (candidateDrafts.organizations.length > 0 ||
              (candidateDrafts.politicalParties?.length ?? 0) > 0)
          ) {
            filled.organizations = '1'
          }
          if (aiUnits.length > 0 && (candidateDrafts.deployedUnits?.length ?? 0) > 0) {
            filled.units = '1'
          }
        }

        const nextPendingCount =
          unmatchedParticipants.length +
          (includeFullFacets
            ? (res.unmatchedPersons?.length ?? 0) +
              (res.unmatchedOrganizations?.length ?? 0) +
              (res.unmatchedMilitaryUnits?.length ?? 0) +
              (res.unmatchedRelatedEvents?.length ?? 0)
            : 0)

        if (!isEditMode && isDomainIntroOpen) {
          setContentWizardStep(3)
          setStudioStep(2)
          onDomainIntroChange?.(
            false,
            resolvedDomain || category,
            resolvedSubtype ?? eventType,
            3,
          )
          setIsDomainIntroOpen(false)
          if (!aiSidebarMode) {
            setAiPanelOpen(false)
          }
        }

        const summaryMsg = `${listAiFilled(filled).length}개 항목 반영 (${(res.latencyMs / 1000).toFixed(1)}초)`
        setAiLastSummary(summaryMsg)
        setAiFilled((previous) => {
          // 다시 채울 때 앞서 채운 표시를 잃지 않는다 — 되돌리면 모두 지운다
          return { ...previous, ...filled }
        })
        if (res.errorDetail) {
          setAiErrorMessage(res.fallbackNotice || res.errorDetail)
          setAiPanelOpen(true)
          notify.error(res.fallbackNotice || res.errorDetail)
        } else {
          // 스튜디오 사이드바 모드에서는 확인할 미등록 후보가 있거나 사용자가 사이드바를 직접 열어 두었을 때만 우측 패널을 유지한다 (?q= 자동 실행 시 미등록 후보 0건이면 깔끔하게 접힘)
          setAiPanelOpen((openNow) => {
            // 아래 창은 기다리는 동안 닫았으면 닫힌 채로 둔다 — 적던 칸을 갑자기 덮지 않게
            if (aiAsSheet) return openNow
            return aiSidebarMode
              ? nextPendingCount > 0 ||
                  (!options?.autoTriggered && aiPanelOpen)
              : false
          })
          // 떠 있는 아래 창이 채운 내용을 이미 보여 준다 — 알림이 겹치면 그 단추를 가린다
          if (!aiSheetShownRef.current) {
            notify.success(`사건 초안을 채웠습니다 · ${summaryMsg}`)
          }
          if (res.fallbackNotice) {
            notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'AI 사건 초안 생성 중 오류가 발생했습니다.'
        setAiErrorMessage(msg)
        setAiDiagnostics([msg])
        setAiPanelOpen(true)
        notify.error(msg)
      } finally {
        setAiLoading(false)
      }
    },
    [
      aiLoading,
      aiOverwrite,
      aiFilled,
      aiFillScope,
      aiSidebarMode,
      aiAsSheet,
      aiPanelOpen,
      title,
      subtitle,
      originalTitle,
      description,
      startDate,
      startDatePrecision,
      endDate,
      endDatePrecision,
      location,
      locationLatitude,
      locationLongitude,
      locationNote,
      keywords,
      category,
      eventType,
      isEditMode,
      isDomainIntroOpen,
      initialDomain,
      initialEventType,
      initialParent,
      initialSeriesPrefill,
      parentDetail,
      selectedSeriesQuery.data,
      seriesEditionInput,
      seriesEditionLabelInput,
      availableHistoricalCountries,
      availableCountries,
      polityListsLoading,
      relatedCountries,
      parentEvent,
      relatedEvents,
      facetDrafts,
      onDomainIntroChange,
      setTitle,
      setSubtitle,
      setOriginalTitle,
      setDescription,
      setStartDate,
      setStartDatePrecision,
      setEndDate,
      setEndDatePrecision,
      setLocation,
      setLocationLatitude,
      setLocationLongitude,
      setLocationNote,
      setKeywords,
      setCategory,
      setRelatedCountries,
    ],
  )

  const autoRanPromptSeedRef = useRef<string | null>(null)
  useEffect(() => {
    const trimmedSeed = initialAiPromptSeed?.trim() ?? ''
    if (
      !aiSidebarMode ||
      isEditMode ||
      autoRestoreDraftOnMount ||
      !trimmedSeed ||
      polityListsLoading ||
      autoRanPromptSeedRef.current === trimmedSeed
    ) {
      return
    }
    autoRanPromptSeedRef.current = trimmedSeed
    void runEventAiAssist(trimmedSeed, undefined, { autoTriggered: true })
  }, [
    aiSidebarMode,
    autoRestoreDraftOnMount,
    initialAiPromptSeed,
    isEditMode,
    polityListsLoading,
    runEventAiAssist,
  ])

  const handleBatchCreateReadyCandidates = useCallback(
    async (batchOptions?: {
      onProgress?: (completed: number, total: number) => void
    }) => {
      return runBatchCreateAiCandidates({
        eventTitle: title,
        unmatchedParticipants: aiUnmatchedParticipants,
        unmatchedMilitaryUnits: aiUnmatchedMilitaryUnits,
        unmatchedPersons: aiUnmatchedPersons,
        unmatchedOrganizations: aiUnmatchedOrganizations,
        primaryParticipantModernId,
        primaryParticipantHistId,
        fallbackCountryForPerson: unmatchedPersonCountryFor,
        onLinkParticipant: handleLinkUnmatchedParticipant,
        onLinkMilitaryUnit: handleLinkUnmatchedMilitaryUnit,
        onLinkedPerson: handleUnmatchedPersonLinked,
        onLinkOrganization: (orgCandidate, match) => {
          handleLinkUnmatchedOrganization(orgCandidate, match)
          setAiUnmatchedOrganizations((prev) =>
            prev.filter((item) => item.name !== orgCandidate.name),
          )
        },
        onProgress: batchOptions?.onProgress,
        onInvalidateCountries: () => {
          void queryClient.invalidateQueries({
            queryKey: ['historical-countries'],
          })
          void queryClient.invalidateQueries({
            queryKey: ['historicalCountries'],
          })
          void queryClient.invalidateQueries({ queryKey: ['countries'] })
        },
        onInvalidateMilitaryUnits: () => {
          void queryClient.invalidateQueries({
            queryKey: militaryUnitQueryKeys.all,
          })
          void queryClient.invalidateQueries({ queryKey: ['military-units'] })
        },
        onInvalidateOrganizations: () => {
          void queryClient.invalidateQueries({ queryKey: ['organizations'] })
          void queryClient.invalidateQueries({ queryKey: ['companies'] })
          void queryClient.invalidateQueries({ queryKey: ['political-parties'] })
        },
        silentIfZero: true,
      })
    },
    [
      aiUnmatchedMilitaryUnits,
      aiUnmatchedOrganizations,
      aiUnmatchedParticipants,
      aiUnmatchedPersons,
      handleLinkUnmatchedMilitaryUnit,
      handleLinkUnmatchedOrganization,
      handleLinkUnmatchedParticipant,
      handleUnmatchedPersonLinked,
      primaryParticipantHistId,
      primaryParticipantModernId,
      queryClient,
      title,
      unmatchedPersonCountryFor,
    ],
  )

  useImperativeHandle(
    formRef,
    () => ({
      submit: handleSubmit,
      showErrors: () => setSubmitAttempted(true),
      reset: handleReset,
      openDomainIntro: handleOpenDomainIntro,
      goToStep: handleGoToContentStep,
      goToStudioStep: handleGoToStudioStep,
      toggleAiAssist: handleToggleAiAssist,
      openAiAssist: handleOpenAiAssist,
      batchCreateReadyCandidates: handleBatchCreateReadyCandidates,
      getQueuedNextRelatedTitle: () => queuedNextRelatedRef.current?.title ?? null,
      flushDraftToStorage: handleFlushDraftToStorage,
    }),
    [
      handleSubmit,
      handleReset,
      handleOpenDomainIntro,
      handleGoToContentStep,
      handleGoToStudioStep,
      handleToggleAiAssist,
      handleOpenAiAssist,
      handleBatchCreateReadyCandidates,
      handleFlushDraftToStorage,
    ],
  )

  const isWizardMode = Boolean(enableDomainIntro && !isEditMode)

  /*
   * AI 초안의 할 일을 그 칸 옆에 둔다 — 기간(시기 근거), 참여 국가(못 찾은 참여국·참여국 근거),
   * 참여 인물(미등록 인물·조직·인물 근거), 연관 사건(미등록 연관 사건).
   * 3·4단계 위저드에서는 해당 항목이 놓인 단계(3단계 참여국 / 4단계 인물·조직·연관 사건)로 먼저 전환한 뒤 스크롤한다.
   */
  const aiMarks = useMemo(
    () =>
      untouchedAiFields(aiFilled, {
        title,
        subtitle,
        originalTitle,
        description,
        startDate,
        endDate,
        location,
        keywords: keywords.join(),
        category: `${category}/${eventType ?? ''}`,
      }),
    [
      aiFilled,
      title,
      subtitle,
      originalTitle,
      description,
      startDate,
      endDate,
      location,
      keywords,
      category,
      eventType,
    ],
  )
  /** 도우미의 '채운 칸'을 누르면 그 단계의 그 칸으로 데려간다 */
  const jumpToAiFilled = (key: AiFilledKey, step: 2 | 3 | 4 | 5) => {
    if (aiAsSheet) setAiPanelOpen(false)
    handleGoToStudioStep(step)
    window.setTimeout(() => {
      if (key === 'persons' || key === 'organizations') {
        document
          .querySelector(`[data-core-record="${key}"]`)
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
        return
      }
      document
        .querySelector(`[data-ai-mark="${key}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 160)
  }
  const jumpToAiFound = (step: 3 | 4, targetId: string) => {
    if (isWizardMode && contentWizardStep !== step) {
      handleGoToContentStep(step)
    }
    window.setTimeout(() => {
      const target = document.getElementById(targetId)
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      target?.focus({ preventScroll: true })
    }, 120)
  }
  const unmatchedPersonNames = aiUnmatchedPersons.map((candidate) => candidate.name)
  const aiPeriodAside = aiSidebarMode ? null : (
    <EventFormGroundingChecks grounding={aiGrounding} kinds={['date']} />
  )
  const aiParticipantsAside =
    !aiSidebarMode &&
    !isEditMode &&
    (aiUnmatchedParticipants.length > 0 || aiGroundingInput) ? (
      aiUnmatchedParticipants.length > 0 ? (
        <AiFoundBlock
          id="ai-found-participants"
          title="AI가 찾은 참여국"
          hint="DB에 없는 나라 — AI 초안으로 바로 등록·잇거나 기존 나라에 연결하세요"
          onDismiss={() => setAiUnmatchedParticipants([])}
        >
          <UnmatchedEntityCandidates
            embedded
            eventTitle={title}
            participants={aiUnmatchedParticipants}
            organizations={[]}
            eventYear={countryHintYearRange?.startYear ?? countryHintYearRange?.endYear ?? null}
            modernCountries={availableCountries}
            historicalCountries={availableHistoricalCountries}
            onLinkParticipant={handleLinkUnmatchedParticipant}
            onLinkOrganization={handleLinkUnmatchedOrganization}
            onSkipParticipant={(participant) =>
              setAiUnmatchedParticipants((prev) =>
                prev.filter((item) => item.name !== participant.name),
              )
            }
            onSkipOrganization={() => undefined}
            onDismiss={() => setAiUnmatchedParticipants([])}
          />
          <EventFormGroundingChecks grounding={aiGrounding} kinds={['country']} />
        </AiFoundBlock>
      ) : (
        <EventFormGroundingChecks grounding={aiGrounding} kinds={['country']} />
      )
    ) : null
  const aiMilitaryUnitsAside =
    !aiSidebarMode && !isEditMode && aiUnmatchedMilitaryUnits.length > 0 ? (
      <AiFoundBlock
        id="ai-found-military-units"
        title="AI가 찾은 군부대·사령부"
        hint="조직·기구가 아닌 정규 군부대 도메인입니다 — 바로 등록해 진영에 투입하거나 기존 부대에 연결하세요"
        onDismiss={() => setAiUnmatchedMilitaryUnits([])}
      >
        <UnmatchedMilitaryUnitCandidates
          embedded
          candidates={aiUnmatchedMilitaryUnits}
          defaultCountryId={primaryParticipantModernId}
          defaultHistoricalCountryId={primaryParticipantHistId}
          participantCountryIds={relatedCountries
            .map((row) => row.countryId)
            .filter((val): val is string => Boolean(val))}
          participantHistoricalCountryIds={relatedCountries
            .map((row) => row.historicalCountryId)
            .filter((val): val is string => Boolean(val))}
          onLinkUnit={handleLinkUnmatchedMilitaryUnit}
          onSkipUnit={(unitCandidate) =>
            setAiUnmatchedMilitaryUnits((prev) =>
              prev.filter(
                (item) =>
                  !(
                    item.name === unitCandidate.name &&
                    (item.matchedHistoricalCountryId ??
                      item.matchedCountryId ??
                      '') ===
                      (unitCandidate.matchedHistoricalCountryId ??
                        unitCandidate.matchedCountryId ??
                        '')
                  ),
              ),
            )
          }
        />
      </AiFoundBlock>
    ) : null

  const hasAiFoundPeople = aiUnmatchedPersons.length > 0 || aiUnmatchedOrganizations.length > 0
  const aiPersonsAside = !aiSidebarMode && !isEditMode ? (
    hasAiFoundPeople ? (
      <AiFoundBlock
        id="ai-found-persons"
        title={aiUnmatchedOrganizations.length > 0 ? 'AI가 찾은 인물·조직' : 'AI가 찾은 인물'}
        hint="아직 등록되지 않았습니다 — 눌러서 AI 초안을 확인하거나 바로 등록·연결하세요"
        onDismiss={() => {
          setAiUnmatchedPersons([])
          setAiUnmatchedOrganizations([])
        }}
      >
        <UnmatchedPersonCandidates
          embedded
          candidates={aiUnmatchedPersons}
          eventTitle={title}
          fallbackCountryFor={unmatchedPersonCountryFor}
          countryNameOf={countryNameOf}
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          onLinked={handleUnmatchedPersonLinked}
          onDismiss={() => setAiUnmatchedPersons([])}
          groundingFor={
            aiGrounding.result ? (name) => personGroundingOf(aiGrounding, name) ?? [] : undefined
          }
        />
        <UnmatchedEntityCandidates
          embedded
          eventTitle={title}
          defaultCountryId={primaryParticipantModernId}
          defaultHistoricalCountryId={primaryParticipantHistId}
          participants={[]}
          organizations={aiUnmatchedOrganizations}
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          onLinkParticipant={handleLinkUnmatchedParticipant}
          onLinkOrganization={handleLinkUnmatchedOrganization}
          onSkipParticipant={() => undefined}
          onSkipOrganization={(organization) =>
            setAiUnmatchedOrganizations((prev) =>
              prev.filter((item) => item.name !== organization.name),
            )
          }
          onDismiss={() => setAiUnmatchedOrganizations([])}
        />
        <EventFormGroundingChecks
          grounding={aiGrounding}
          kinds={['person']}
          excludeLabels={unmatchedPersonNames}
        />
      </AiFoundBlock>
    ) : (
      <EventFormGroundingChecks grounding={aiGrounding} kinds={['person']} />
    )
  ) : null
  const aiRelatedEventsAside =
    !aiSidebarMode && !isEditMode && aiUnmatchedRelatedEvents.length > 0 ? (
      <AiFoundBlock
        id="ai-found-related-events"
        title="AI가 찾은 선행·후속 연관 사건"
        hint="비슷한 기존 사건에 잇거나, 저장 직후 다음 사건으로 이어 작성할 수 있습니다"
        onDismiss={() => {
          setAiUnmatchedRelatedEvents([])
          setQueuedNextRelatedEvent(null)
        }}
      >
        <UnmatchedEntityCandidates
          embedded
          eventTitle={title}
          participants={[]}
          organizations={[]}
          relatedEvents={aiUnmatchedRelatedEvents}
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          onLinkParticipant={handleLinkUnmatchedParticipant}
          onLinkOrganization={handleLinkUnmatchedOrganization}
          onLinkRelatedEvent={handleLinkUnmatchedRelatedEvent}
          onQueueNextRelatedEvent={setQueuedNextRelatedEvent}
          queuedNextRelatedTitle={queuedNextRelatedEvent?.title ?? null}
          onSkipParticipant={() => undefined}
          onSkipOrganization={() => undefined}
          onSkipRelatedEvent={(rel) => {
            setAiUnmatchedRelatedEvents((prev) =>
              prev.filter((item) => item.title !== rel.title),
            )
            if (queuedNextRelatedEvent?.title === rel.title) {
              setQueuedNextRelatedEvent(null)
            }
          }}
          onDismiss={() => {
            setAiUnmatchedRelatedEvents([])
            setQueuedNextRelatedEvent(null)
          }}
        />
      </AiFoundBlock>
    ) : null

  /* AI가 찾은 새 자료 — 등록 페이지에서는 고르는 자리에 점선 카드로 세운다 */
  const aiFoundEnabled = aiSidebarMode && !isEditMode
  const [aiFoundStage, setAiFoundStage] = useState<ReadonlySet<AiFoundKind>>(new Set())
  const [openAiFound, setOpenAiFound] = useState<{ kind: AiFoundKind; name: string } | null>(null)
  const handleAiFoundStage = useCallback((kind: AiFoundKind, present: boolean) => {
    setAiFoundStage((previous) => {
      if (previous.has(kind) === present) return previous
      const next = new Set(previous)
      if (present) next.add(kind)
      else next.delete(kind)
      return next
    })
  }, [])
  /** 이름을 주면 그 하나만, 안 주면 그 종류를 모두 뺀다 */
  const dropAiFound = (kind: AiFoundKind, name?: string) => {
    const keep = (item: { name: string }) => name !== undefined && item.name !== name
    if (kind === 'nations') setAiUnmatchedParticipants((prev) => prev.filter(keep))
    else if (kind === 'persons') setAiUnmatchedPersons((prev) => prev.filter(keep))
    else setAiUnmatchedOrganizations((prev) => prev.filter(keep))
  }
  const showAiFound = (kind: AiFoundKind) => {
    if (aiAsSheet) setAiPanelOpen(false)
    // 아래 창이 닫히며 초점을 돌려준 뒤에 간다
    window.setTimeout(
      () => {
        const row = document.getElementById(aiFoundRowId(kind))
        row?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        row?.focus({ preventScroll: true })
      },
      aiAsSheet ? 160 : 0,
    )
  }
  const aiFoundGroundingFor = aiGrounding.result
    ? (name: string) => personGroundingOf(aiGrounding, name) ?? []
    : undefined
  const aiFoundValue: AiFoundValue | null = aiFoundEnabled
    ? {
        nations: aiUnmatchedParticipants,
        persons: aiUnmatchedPersons,
        organizations: aiUnmatchedOrganizations,
        isDoubtful: (name) => aiFoundGroundingFor?.(name).length === 0,
        onOpen: (kind, name) => setOpenAiFound({ kind, name }),
        onClear: (kind) => dropAiFound(kind),
        onStageChange: handleAiFoundStage,
      }
    : null

  const coreRecordsGroupElement = !isEditMode ? (
    <CoreRecordsGroup
      type={eventType}
      domain={domainName}
      drafts={facetDrafts}
      onDraftsChange={setFacetDrafts}
      participants={relatedCountries}
      participantName={participantName}
      onOpenCountryModal={() => setShowCountryModal(true)}
      onAddCountryWithRole={(role) => {
        setPendingCountryRole(role)
        setShowCountryModal(true)
      }}
      onAssignParticipantRole={(key, role) =>
        setRelatedCountries(
          relatedCountries.map((row) =>
            participantKey(row) === key ? { ...row, role } : row,
          ),
        )
      }
      onUpdateParticipant={(key, patch) =>
        setRelatedCountries((previous) =>
          previous.map((row) =>
            participantKey(row) === key ? { ...row, ...patch } : row,
          ),
        )
      }
      onQuickAddCountryWithRole={(target, role) => {
        const key = target.historicalCountryId
          ? `h:${target.historicalCountryId}`
          : `m:${target.countryId}`
        const already = relatedCountries.some(
          (participant) => participantKey(participant) === key,
        )
        setRelatedCountries(
          already
            ? relatedCountries.map((participant) =>
                participantKey(participant) === key
                  ? { ...participant, role }
                  : participant,
              )
            : [
                ...relatedCountries,
                target.historicalCountryId
                  ? {
                      historicalCountryId: target.historicalCountryId,
                      role,
                    }
                  : { countryId: target.countryId, role },
              ],
        )
      }}
      availableCountries={availableCountries}
      availableHistoricalCountries={availableHistoricalCountries}
      onRemoveParticipant={(key) => {
        setRelatedCountries(
          relatedCountries.filter((row) => participantKey(row) !== key),
        )
        setFacetDrafts((previous) => {
          if (!(key in previous.sides.assignment)) return previous
          const nextAssignment = { ...previous.sides.assignment }
          delete nextAssignment[key]
          return {
            ...previous,
            sides: { ...previous.sides, assignment: nextAssignment },
          }
        })
      }}
      eventTitle={title}
      startDate={startDate}
      endDate={endDate}
      parentRecordsSlot={parentRecordsSlot}
      personsAside={aiPersonsAside}
      militaryUnitsAside={aiMilitaryUnitsAside}
      onImportCountriesFromOrganization={(incoming, orgName) => {
        const existingKeys = new Set(relatedCountries.map(participantKey))
        const fresh = incoming.filter(
          (item) => !existingKeys.has(participantKey(item)),
        )
        if (fresh.length === 0) {
          notify.info('이미 모든 회원국이 참여국에 포함되어 있습니다.')
          return
        }
        setRelatedCountries([...relatedCountries, ...fresh])
        notify.success(
          `‘${orgName}’ 회원국·파트너국 ${fresh.length}개국을 참여국으로 불러왔습니다.`,
        )
      }}
      playClickSound={playClickSound}
    />
  ) : null

  const recordsSummaryLabel = useMemo(() => {
    const summaryParts: string[] = []
    const activeSideSet = new Set(
      Object.values(facetDrafts.sides.assignment).filter(Boolean),
    )
    if (facetDrafts.sides.personAssignment) {
      for (const sideSlot of Object.values(facetDrafts.sides.personAssignment)) {
        if (sideSlot) activeSideSet.add(sideSlot)
      }
    }
    if (facetDrafts.sides.organizationAssignment) {
      for (const sideSlot of Object.values(
        facetDrafts.sides.organizationAssignment,
      )) {
        if (sideSlot) activeSideSet.add(sideSlot)
      }
    }
    if (facetDrafts.sides.personGroupIds) {
      const slots = ['A', 'B', 'C', 'D'] as const
      facetDrafts.sides.personGroupIds.forEach((groupId, idx) => {
        const slot = slots[idx]
        if (groupId && slot) activeSideSet.add(slot)
      })
    }
    if (activeSideSet.size > 0) {
      summaryParts.push(`진영 ${activeSideSet.size}`)
    }
    if (facetDrafts.treaty.mode !== 'none') {
      summaryParts.push('조약 1')
    }
    if (facetDrafts.election) {
      summaryParts.push('선거 1')
    }
    if (facetDrafts.organizations.length > 0) {
      summaryParts.push(`기관 ${facetDrafts.organizations.length}`)
    }
    if ((facetDrafts.deployedUnits?.length ?? 0) > 0) {
      summaryParts.push(`부대 ${facetDrafts.deployedUnits?.length}`)
    }
    if ((facetDrafts.politicalParties?.length ?? 0) > 0) {
      summaryParts.push(`정당 ${facetDrafts.politicalParties?.length}`)
    }
    const totalPersons = facetDrafts.persons.length + facetDrafts.power.length
    if (totalPersons > 0) {
      summaryParts.push(`인물 ${totalPersons}`)
    }
    return summaryParts.length > 0 ? summaryParts.join(' · ') : undefined
  }, [facetDrafts])

  const [overviewAiLoading, setOverviewAiLoading] = useState(false)
  const [overviewUndoValue, setOverviewUndoValue] = useState<string | null>(
    null,
  )

  const handleRunOverviewAi = useCallback(
    async (mode: 'write' | 'polish') => {
      if (overviewAiLoading) return
      const trimmedTitle = title.trim()
      const trimmedDesc = description.trim()
      if (mode === 'write' && trimmedTitle.length < 2) {
        notify.info('사건명을 먼저 입력하면 AI가 개요를 작성할 수 있습니다.')
        return
      }
      if (mode === 'polish' && !trimmedDesc) {
        return
      }
      setOverviewAiLoading(true)
      try {
        const participantNames = relatedCountries
          .map((row) => participantName(row))
          .filter((label) => Boolean(label && label !== '알 수 없는 국가'))
        const sideNames = facetDrafts.sides.names
          .map((sideLabel) => sideLabel.trim())
          .filter(Boolean)
        const res = await assistEventOverview({
          title: trimmedTitle || null,
          subtitle: subtitle.trim() || null,
          domain: category || null,
          eventType: eventType ?? null,
          kind,
          startDate: startDate || null,
          endDate: endDate || null,
          location: location.trim() || null,
          participantNames,
          sideNames,
          parentEventTitle: parentEvent?.title ?? null,
          currentDescription: trimmedDesc || null,
          mode,
        })
        if (res.errorDetail) {
          notify.error(res.fallbackNotice || res.errorDetail)
          return
        }
        if (res.overview?.trim()) {
          setOverviewUndoValue(description)
          setDescription(res.overview.trim())
          notify.success(
            mode === 'polish'
              ? '개요 설명을 다듬었습니다.'
              : 'AI 개요 초안을 채웠습니다.',
          )
        }
      } catch (err) {
        notify.error(
          err instanceof Error
            ? err.message
            : 'AI 개요 생성 중 오류가 발생했습니다.',
        )
      } finally {
        setOverviewAiLoading(false)
      }
    },
    [
      overviewAiLoading,
      title,
      description,
      relatedCountries,
      participantName,
      facetDrafts.sides.names,
      subtitle,
      category,
      eventType,
      kind,
      startDate,
      endDate,
      location,
      parentEvent?.title,
      setDescription,
    ],
  )

  const handleUndoOverviewAi = useCallback(() => {
    if (overviewUndoValue === null) return
    setDescription(overviewUndoValue)
    setOverviewUndoValue(null)
  }, [overviewUndoValue, setDescription])

  const renderBasicInfoSection = (
    viewMode:
      | 'full'
      | 'step3-core'
      | 'step4-context'
      | 'studio-step2-basic'
      | 'studio-step3-countries'
      | 'studio-step4-actors'
      | 'studio-step5-context',
  ) => (
    <AiFilledContext.Provider value={aiMarks}>
    <BasicInfoSection
      wizardViewMode={viewMode}
      periodAside={aiPeriodAside}
      participantsAside={aiParticipantsAside}
      relatedEventsAside={aiRelatedEventsAside}
      title={title}
      setTitle={setTitle}
      subtitle={subtitle}
      setSubtitle={setSubtitle}
      originalTitle={originalTitle}
      setOriginalTitle={setOriginalTitle}
      description={description}
      setDescription={setDescription}
      overviewAiSlot={{
        loading: overviewAiLoading,
        canGenerate: title.trim().length >= 2,
        hasUndo: overviewUndoValue !== null,
        onWrite: () => {
          void handleRunOverviewAi('write')
        },
        onPolish: () => {
          void handleRunOverviewAi('polish')
        },
        onUndo: handleUndoOverviewAi,
      }}
      startDate={startDate}
      setStartDate={setStartDate}
      startTime={startTime}
      setStartTime={setStartTime}
      endDate={endDate}
      setEndDate={setEndDate}
      endTime={endTime}
      setEndTime={setEndTime}
      startDatePrecision={startDatePrecision}
      setStartDatePrecision={setStartDatePrecision}
      endDatePrecision={endDatePrecision}
      setEndDatePrecision={setEndDatePrecision}
      category={category}
      setCategory={handleCategoryChange}
      categoryError={submitAttempted ? categoryError : undefined}
      titleAiSlot={
        !aiPanelOpen &&
        !isEditMode &&
        title.trim().length >= 2 &&
        (!startDate || !description.trim()) ? (
          <AiInlineQuickFillButton
            visible
            loading={aiLoading}
            subjectLabel={title.trim()}
            onClick={() => {
              void runEventAiAssist(title.trim(), undefined, {
                keepExisting: true,
              })
            }}
          />
        ) : undefined
      }
      titleSuggestionSlot={
        titleSuggestion
          ? {
              label: titleSuggestion.label,
              onApply: () =>
                handleApplySuggestion({
                  domain: titleSuggestion.domain,
                  type: titleSuggestion.type,
                }),
            }
          : undefined
      }
      typeSlot={
        viewMode === 'step4-context' ||
        viewMode === 'studio-step3-countries' ||
        viewMode === 'studio-step4-actors' ||
        viewMode === 'studio-step5-context' ? undefined : (
          <EventTypeField
            domain={domainName}
            value={eventType}
            isEditMode={isEditMode}
            hasParent={Boolean(parentEvent)}
            onApplySuggestion={(suggestion) => {
              playClickSound()
              handleApplySuggestion(suggestion)
            }}
            onChange={(next) => {
              playClickSound()
              selectType(next)
            }}
          />
        )
      }
      participantsCoreOf={
        eventType && facets.core.includes('participants')
          ? EVENT_TYPES[eventType].label
          : undefined
      }
      roleDescriptionPlaceholder={roleDescriptionPlaceholderForType(eventType)}
      participantSidesSlot={
        !isEditMode &&
        ((eventType && facets.core.includes('sides')) || hasPopulatedSides)
          ? {
              assignment: facetDrafts.sides.assignment,
              sideNames: effectiveSideNames(facetDrafts),
              onAssign: (key, slot) => {
                playClickSound()
                setFacetDrafts((previous) => {
                  const nextAssignment = { ...previous.sides.assignment }
                  if (!slot) delete nextAssignment[key]
                  else nextAssignment[key] = slot
                  return {
                    ...previous,
                    sides: { ...previous.sides, assignment: nextAssignment },
                  }
                })
              },
              onReplaceKey: (oldKey, newKey) => {
                setFacetDrafts((previous) => {
                  const slot = previous.sides.assignment[oldKey]
                  if (!slot || oldKey === newKey) return previous
                  const nextAssignment = { ...previous.sides.assignment }
                  delete nextAssignment[oldKey]
                  nextAssignment[newKey] = slot
                  return {
                    ...previous,
                    sides: { ...previous.sides, assignment: nextAssignment },
                  }
                })
              },
            }
          : undefined
      }
      recordsSlot={
        !isEditMode
          ? {
              title:
                eventType &&
                facets.core.some(
                  (facet) =>
                    facet !== 'participants' &&
                    facet !== 'metrics' &&
                    facet !== 'military' &&
                    facet !== 'cabinets',
                )
                  ? `${EVENT_TYPES[eventType].label} 기록`
                  : hasPopulatedSides
                    ? '참여 진영 기록'
                    : '',
              summary: recordsSummaryLabel,
              content: coreRecordsGroupElement,
            }
          : undefined
      }
      quickRecordTypesSlot={
        !isEditMode && !eventType
          ? {
              label: isEventDomainKey(domainName)
                ? '세부 분야 선택'
                : '자주 쓰는 기록 열기',
              items: isEventDomainKey(domainName)
                ? subtypesForDomain(domainName).primary.map((key) => ({
                    key,
                    label: EVENT_TYPES[key].label,
                  }))
                : (
                    [
                      'BATTLE',
                      'WAR',
                      'UPRISING',
                      'TREATY',
                      'POWER_CHANGE',
                    ] as const
                  ).map((key) => ({
                    key,
                    label: EVENT_TYPES[key].label,
                  })),
              onSelect: (selectedKey) => {
                if (!isEventTypeKey(selectedKey)) return
                const targetDomain = isEventDomainKey(domainName)
                  ? domainName
                  : (defaultDomainForType(selectedKey) ?? 'POLITICS')
                handleApplySuggestion({
                  domain: targetDomain,
                  type: selectedKey,
                })
              },
              parentRecordsSlot,
            }
          : undefined
      }
      thumbnail={thumbnail}
      setThumbnail={setThumbnail}
      setThumbnailFile={setThumbnailFile}
      locationSlot={{
        location,
        setLocation,
        latitude: locationLatitude,
        longitude: locationLongitude,
        locationNote,
        setLocationNote,
        onSelectCoordinates: (lat, lng) => {
          setLocationLatitude(lat)
          setLocationLongitude(lng)
        },
        onClearCoordinates: () => {
          setLocationLatitude(null)
          setLocationLongitude(null)
        },
        onOpenMapModal: () => setLocationModalOpen(true),
        quickSearch: {
          candidates: locationQuickRaw.slice(0, 6),
          isSearching:
            locationQuickFetching ||
            location.trim() !== debouncedLocationQuery,
        },
        parentLocation: parentLocationToImport,
      }}
      keywords={keywords}
      setKeywords={setKeywords}
      relatedCountries={relatedCountries}
      setRelatedCountries={setRelatedCountries}
      availableCountries={availableCountries}
      availableHistoricalCountries={availableHistoricalCountries}
      onOpenCountryModal={() => setShowCountryModal(true)}
      onEditHistoricalParticipant={(historicalId) => {
        const targetHist = availableHistoricalCountries.find(
          (item) => item.id === historicalId,
        )
        if (targetHist) {
          historicalParticipantEditModal.openEdit(targetHist)
        }
      }}
      kindSlot={
        isEditMode
          ? undefined
          : {
              value: kind,
              onChange: (next) => {
                kindTouchedRef.current = true
                setKind(next)
              },
              autoReason:
                !kindTouchedRef.current &&
                kind === 'COLLECTION' &&
                eventType &&
                EVENT_TYPES[eventType].usuallyCollection
                  ? `세부 분야(${EVENT_TYPES[eventType].label})에 맞춰 상위 묶음 사건으로 정했습니다. 하나로 끝나는 사건이면 '개별 사건'을 고르세요.`
                  : null,
            }
      }
      parentNationKeys={parentNationKeys}
      parentCountriesSlot={
        parentEvent && parentCountriesToImport.length > 0
          ? {
              count: parentCountriesToImport.length,
              parentTitle: parentEvent.title,
              onImport: () =>
                setRelatedCountries([
                  ...relatedCountries,
                  ...parentCountriesToImport,
                ]),
            }
          : undefined
      }
      eventSeriesSlot={
        isEditMode ||
        (!selectedSeriesId &&
          eventType !== 'SUMMIT' &&
          eventType !== 'PARTY_RALLY' &&
          eventType !== 'ELECTION')
          ? undefined
          : {
              series: selectedSeriesId
                ? {
                    id: selectedSeriesId,
                    title:
                      selectedSeriesQuery.data?.title ?? '선택한 정기 시리즈',
                    cadenceLabel:
                      selectedSeriesQuery.data?.forecast.cadenceLabel ?? null,
                    organizationName:
                      selectedSeriesQuery.data?.organization?.name ?? null,
                  }
                : null,
              seriesEdition: seriesEditionInput,
              onSeriesEditionChange: setSeriesEditionInput,
              seriesEditionLabel: seriesEditionLabelInput,
              onSeriesEditionLabelChange: setSeriesEditionLabelInput,
              onOpenPicker: () => setSeriesPickerOpen(true),
              onClear: () => {
                setSelectedSeriesId('')
                setSeriesEditionInput('')
                setSeriesEditionLabelInput('')
              },
            }
      }
      parentEventSlot={
        isEditMode
          ? undefined
          : {
              parent: parentEvent,
              parentPeriod: parentDetail
                ? {
                    startDate: parentDetail.startDate,
                    endDate: parentDetail.endDate,
                  }
                : undefined,
              onOpenPicker: () => setParentPickerOpen(true),
              onClear: () => setParentEvent(null),
              quickSearch: {
                query: parentQuickQuery,
                onQueryChange: setParentQuickQuery,
                candidates: parentQuickRaw
                  .filter((candidate) => !linkedRelatedIdSet.has(candidate.id))
                  .slice(0, 6)
                  .map(toSimpleCandidate),
                isSearching:
                  parentQuickFetching ||
                  parentQuickQuery !== debouncedParentQuickQuery,
                onSelectCandidate: (candidate) => {
                  setParentEvent({ id: candidate.id, title: candidate.title })
                  setParentQuickQuery('')
                },
              },
              contemporarySuggestions: pickEnclosing(
                enclosingRaw
                  .filter(
                    (candidate) =>
                      candidate.kind === 'COLLECTION' &&
                      !linkedRelatedIdSet.has(candidate.id) &&
                      // 이름이 같은 사건은 지금 쓰는 사건 자신일 공산이 커 상위로 권하지 않는다
                      candidate.id !== exactDuplicateCandidate?.id,
                  )
                  .map(toSimpleCandidate),
                {
                  startYear: currentSignedStartYear,
                  endYear: countryHintYearRange?.endYear ?? null,
                },
              ).slice(0, 4),
            }
      }
      relatedEventsSlot={
        isEditMode
          ? undefined
          : {
              items: relatedEvents,
              onChange: setRelatedEvents,
              onOpenPicker: () => setRelatedPickerOpen(true),
              quickSearch: {
                query: relatedQuickQuery,
                onQueryChange: setRelatedQuickQuery,
                candidates: relatedQuickRaw
                  .filter((candidate) => !linkedRelatedIdSet.has(candidate.id))
                  .slice(0, 6)
                  .map(toSimpleCandidate),
                isSearching:
                  relatedQuickFetching ||
                  relatedQuickQuery !== debouncedRelatedQuickQuery,
              },
              contemporarySuggestions: (() => {
                const parentSuggestedIds = new Set(
                  contemporaryRaw
                    .filter(
                      (candidate) =>
                        candidate.kind === 'COLLECTION' &&
                        !linkedRelatedIdSet.has(candidate.id),
                    )
                    .slice(0, 3)
                    .map((candidate) => candidate.id),
                )
                return contemporaryRaw
                  .filter(
                    (candidate) =>
                      !linkedRelatedIdSet.has(candidate.id) &&
                      !parentSuggestedIds.has(candidate.id),
                  )
                  .slice(0, 4)
                  .map(toSimpleCandidate)
              })(),
              lastSavedEvent,
              currentStartYear: currentSignedStartYear,
            }
      }
      similarEventsSlot={
        isEditMode
          ? undefined
          : {
              candidates: titleSimilarRaw
                .filter(
                  (candidate) =>
                    !linkedRelatedIdSet.has(candidate.id) &&
                    candidate.id !== exactDuplicateCandidate?.id,
                )
                .slice(0, 3)
                .map(toSimpleCandidate),
              exactDuplicate: exactDuplicateCandidate
                ? {
                    candidate: toSimpleCandidate(exactDuplicateCandidate),
                    href: `/events/${exactDuplicateCandidate.id}`,
                    acknowledged: !duplicateBlocking,
                    onAcknowledge: () =>
                      setAcknowledgedDuplicateId(exactDuplicateCandidate.id),
                    onUndoAcknowledge: () => setAcknowledgedDuplicateId(null),
                  }
                : undefined,
              onSelectAsParent: (candidate) =>
                setParentEvent({ id: candidate.id, title: candidate.title }),
              onAddAsRelated: (candidate) => {
                const inferred = inferDefaultRelationRole(
                  candidate.startYear,
                  currentSignedStartYear,
                )
                setRelatedEvents((previous) => [
                  ...previous,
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
              },
            }
      }
      playClickSound={playClickSound}
      getDateError={getDateError}
      calculateDaysDifference={calculateDaysDifference}
      titleError={submitAttempted ? validation.fields.title : undefined}
      startDateError={submitAttempted ? validation.fields.startDate : undefined}
      endDateError={validation.fields.endDate}
      onDateInputErrorChange={handleDateInputErrorChange}
      layoutMode={layoutMode}
      splitRatio={splitRatio}
      selectedTypeLabel={eventType ? EVENT_TYPES[eventType].label : undefined}
      defaultClassificationCollapsed={Boolean(enableDomainIntro && category)}
      onOpenDomainIntro={
        enableDomainIntro && !isEditMode ? handleOpenDomainIntro : undefined
      }
    />
    </AiFilledContext.Provider>
  )

  return (
    <>
      {!isEditMode && pendingDraft && (() => {
        const draftDomainDef =
          pendingDraft.data.category && isEventDomainKey(pendingDraft.data.category)
            ? EVENT_DOMAINS[pendingDraft.data.category]
            : null
        const draftSubtypeLabel =
          pendingDraft.data.eventType && isEventTypeKey(pendingDraft.data.eventType)
            ? EVENT_TYPES[pendingDraft.data.eventType].label
            : null
        const draftClassificationText =
          draftDomainDef && draftSubtypeLabel
            ? `${draftDomainDef.label} › ${draftSubtypeLabel}`
            : draftDomainDef?.label || draftSubtypeLabel || null
        const trimmedDraftTitle = pendingDraft.data.title?.trim() ?? ''
        const trimmedDraftDesc = pendingDraft.data.description?.trim() ?? ''
        const draftDescPreview =
          trimmedDraftDesc.length > 24
            ? `${trimmedDraftDesc.slice(0, 24)}…`
            : trimmedDraftDesc

        const headlineText = trimmedDraftTitle
          ? trimmedDraftTitle
          : draftDescPreview
            ? draftDescPreview
            : draftClassificationText
              ? `${draftClassificationText} 초안`
              : '작성 중이던 사건'

        const metaParts: string[] = []
        if (trimmedDraftTitle && draftClassificationText) {
          metaParts.push(draftClassificationText)
        }
        if (pendingDraft.data.startDate) {
          metaParts.push(pendingDraft.data.startDate.slice(0, 10))
        }
        metaParts.push(formatDraftRelativeTime(pendingDraft.savedAt))

        return (
          <DraftBanner
            role="status"
            aria-label="임시 저장된 사건 초안 안내"
            $stageIntro={Boolean(!isEditMode && isDomainIntroOpen)}
          >
            <DraftInlineLeft>
              <FiRotateCcw size={14} aria-hidden="true" />
              <DraftLabel>임시 저장됨</DraftLabel>
              <DraftHeadline>{headlineText}</DraftHeadline>
              <DraftSavedTime>{metaParts.join(' · ')}</DraftSavedTime>
            </DraftInlineLeft>

            <DraftBannerActions>
              <DraftDiscardBtn
                type="button"
                aria-label="임시 저장본 버리기"
                onClick={handleDiscardDraft}
              >
                삭제
              </DraftDiscardBtn>
              <DraftRestoreBtn
                type="button"
                aria-label="임시 저장본 이어쓰기"
                onClick={handleRestoreDraft}
              >
                <span>이어쓰기</span>
                <FiArrowRight size={13} aria-hidden="true" />
              </DraftRestoreBtn>
            </DraftBannerActions>
          </DraftBanner>
        )
      })()}
      {!aiSidebarMode && aiPanelOpen && (
        <AiAssistStageHost $intro={!isEditMode && isDomainIntroOpen}>
          <AiFormAssistPanel
            isOpen={aiPanelOpen}
            loading={aiLoading}
            title="AI 사건 초안 도우미"
            subtitle="사건명·한 줄 설명·사료 원문을 넣으면 분야·기간·참여국·진영·인물·조약·위치까지 한 번에 구성합니다."
            placeholder="사건명이나 설명·백과 원문을 붙여넣으세요..."
            initialSeedText={title}
            overwriteExisting={aiOverwrite}
            onOverwriteChange={setAiOverwrite}
            onRun={(promptText, modelId) => {
              void runEventAiAssist(promptText, modelId)
            }}
            onClose={() => setAiPanelOpen(false)}
            lastSummaryNote={aiLastSummary}
            errorMessage={aiErrorMessage}
            diagnosticNotes={aiDiagnostics}
            onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
          />
        </AiAssistStageHost>
      )}
      {!aiSidebarMode &&
        !aiPanelOpen &&
        !aiReviewBarHidden &&
        (aiLastSummary || aiGroundingInput) && (
          <AiDraftReviewBar
            summaryNote={aiLastSummary}
            onUndo={aiUndoSnapshot ? handleUndoAiAssist : undefined}
            onReopen={() => setAiPanelOpen(true)}
            onDismiss={() => setAiReviewBarHidden(true)}
            grounding={aiGrounding}
            items={
              isEditMode
                ? []
                : [
                    {
                      key: 'participants',
                      label: '미등록 참여국',
                      count: aiUnmatchedParticipants.length,
                      onJump: () => jumpToAiFound(3, 'ai-found-participants'),
                    },
                    {
                      key: 'persons',
                      label: '미등록 인물',
                      count: aiUnmatchedPersons.length,
                      onJump: () => jumpToAiFound(4, 'ai-found-persons'),
                    },
                    {
                      key: 'organizations',
                      label: '미등록 조직',
                      count: aiUnmatchedOrganizations.length,
                      onJump: () => jumpToAiFound(4, 'ai-found-persons'),
                    },
                    {
                      key: 'military-units',
                      label: '미등록 군부대',
                      count: aiUnmatchedMilitaryUnits.length,
                      onJump: () => jumpToAiFound(4, 'ai-found-military-units'),
                    },
                    {
                      key: 'related-events',
                      label: '미등록 연관 사건',
                      count: aiUnmatchedRelatedEvents.length,
                      onJump: () => jumpToAiFound(4, 'ai-found-related-events'),
                    },
                  ]
            }
          />
        )}
      {(() => {
        const studioViewMode =
          effectiveStudioStep === 2
            ? 'studio-step2-basic'
            : effectiveStudioStep === 3
              ? 'studio-step3-countries'
              : effectiveStudioStep === 4
                ? 'studio-step4-actors'
                : 'studio-step5-context'

        const prevStudioStep: 2 | 3 | 4 | null =
          effectiveStudioStep === 2
            ? null
            : effectiveStudioStep === 3
              ? 2
              : effectiveStudioStep === 4
                ? 3
                : hasActorsStep
                  ? 4
                  : 3
        const nextStudioStep: 3 | 4 | 5 | null =
          effectiveStudioStep === 2
            ? 3
            : effectiveStudioStep === 3
              ? hasActorsStep
                ? 4
                : 5
              : effectiveStudioStep === 4
                ? 5
                : null

        const prevStepShortLabel =
          prevStudioStep === 2
            ? '2. 기본 정보'
            : prevStudioStep === 3
              ? '3. 참여 국가'
              : prevStudioStep === 4
                ? `4. ${actorsStepLabel}`
                : ''

        const nextStepShortLabel =
          nextStudioStep === 3
            ? '3. 참여 국가'
            : nextStudioStep === 4
              ? `4. ${actorsStepLabel}`
              : nextStudioStep === 5
                ? `${hasActorsStep ? '5' : '4'}. 맥락 · 위치`
                : ''

        const nextStepPendingCount =
          nextStudioStep === 3
            ? step3PendingCount
            : nextStudioStep === 4
              ? step4PendingCount
              : nextStudioStep === 5
                ? step5PendingCount
                : 0

        const showStudioSideArrows = Boolean(
          aiSidebarMode && isWizardMode && !isEditMode && !isDomainIntroOpen,
        )

        const sideStepControlsNode = showStudioSideArrows ? (
          <>
            {prevStudioStep !== null && (
              <StudioSideNavRail $side="left" $twoCol={aiTwoColumn}>
                <StudioSideStepBtn
                  type="button"
                  aria-label={`이전 단계: ${prevStepShortLabel}`}
                  title={`이전 단계 (${prevStepShortLabel}) · Alt+←`}
                  onClick={() => {
                    playClickSound()
                    handleGoToStudioStep(prevStudioStep)
                  }}
                >
                  <StudioSideArrowCircle aria-hidden="true">
                    <FiArrowLeft size={16} />
                  </StudioSideArrowCircle>
                  <StudioSideStepLabel>이전</StudioSideStepLabel>
                </StudioSideStepBtn>
              </StudioSideNavRail>
            )}

            {nextStudioStep !== null && (
              <StudioSideNavRail $side="right" $twoCol={aiTwoColumn}>
                <StudioSideStepBtn
                  type="button"
                  aria-label={`다음 단계: ${nextStepShortLabel}`}
                  title={`다음 단계 (${nextStepShortLabel}) · Alt+→`}
                  onClick={() => {
                    playClickSound()
                    handleGoToStudioStep(nextStudioStep)
                  }}
                >
                  <StudioSideArrowCircle aria-hidden="true">
                    <FiArrowRight size={16} />
                    {nextStepPendingCount > 0 && (
                      <StudioSidePendingDot aria-hidden="true" />
                    )}
                  </StudioSideArrowCircle>
                  <StudioSideStepLabel>다음</StudioSideStepLabel>
                </StudioSideStepBtn>
              </StudioSideNavRail>
            )}
          </>
        ) : null

        const mainStageNode =
          !isEditMode && isDomainIntroOpen ? (
            <DomainEntryStage
              selectedDomain={category}
              selectedType={eventType}
              hasExistingContent={Boolean(category || isDirty)}
              aiLoading={aiLoading}
              aiPanelOpen={aiPanelOpen}
              requestedSubStep={requestedIntroSubStep}
              onSubStepChange={(nextSubStep, nextDomain) => {
                setIntroSubStep(nextSubStep)
                setIntroSubStepDomain(nextDomain)
              }}
              onAiQuickStart={(seedQuery) => {
                playClickSound()
                if (!title.trim()) setTitle(seedQuery)
                void runEventAiAssist(seedQuery)
              }}
              onSelectDomain={(pickedDomain) => {
                playClickSound()
                const nextSubtype =
                  eventType &&
                  subtypesForDomain(pickedDomain).primary.includes(eventType)
                    ? eventType
                    : null
                handleCategoryChange(pickedDomain)
                enterFormAndFocusTitle(pickedDomain, nextSubtype)
              }}
              onSelectSubtype={(pickedDomain, pickedSubtype) => {
                playClickSound()
                handleApplySuggestion({
                  domain: pickedDomain,
                  type: pickedSubtype,
                })
                enterFormAndFocusTitle(pickedDomain, pickedSubtype)
              }}
              onSkipToForm={() => {
                playClickSound()
                enterFormAndFocusTitle(category, eventType)
              }}
            />
          ) : aiSidebarMode && isWizardMode ? (
            <>
              {renderBasicInfoSection(studioViewMode)}
            </>
          ) : (
            <>
              {isWizardMode &&
                contentWizardStep === 3 &&
                !hideInlineStepNav && (
                  <WizardStep3TopBar>
                    <WizardStepTitleRow>
                      <WizardStepNumBadge>3 / 4</WizardStepNumBadge>
                      <WizardStep3Title>
                        사건의 기본 정보와 참여 국가를 선택해 주십시오
                      </WizardStep3Title>
                    </WizardStepTitleRow>
                    <WizardNextStepInlineBtn
                      type="button"
                      onClick={() => {
                        playClickSound()
                        handleGoToContentStep(4)
                      }}
                    >
                      <span>다음 단계: 진영·맥락·세부 기록 (STEP 4)</span>
                      <FiArrowRight size={15} aria-hidden="true" />
                    </WizardNextStepInlineBtn>
                  </WizardStep3TopBar>
                )}
              {isWizardMode && contentWizardStep === 4 && (
                <WizardStep4SummaryStrip
                  data-testid="event-wizard-step-4"
                  aria-label="진영 구성 · 시대 맥락"
                >
                  <WizardStep4SummaryLeft>
                    <WizardStepNumBadge>4 / 4</WizardStepNumBadge>
                    <WizardStep4SummaryTitle>
                      {title.trim() || '사건명 미입력'}
                    </WizardStep4SummaryTitle>
                    {isEventDomainKey(category) && (
                      <WizardContextChip>
                        {EVENT_DOMAINS[category].label}
                        {eventType ? ` › ${EVENT_TYPES[eventType].label}` : ''}
                      </WizardContextChip>
                    )}
                    {startDate && (
                      <WizardContextChip>
                        {/* 원시 ISO('1618-01-01')가 아니라 입력한 정밀도대로 — 연도만 넣었으면 '1618년' */}
                        {formatDateRange(
                          startDate,
                          endDate || undefined,
                          startDatePrecision,
                          endDatePrecision,
                        )}
                      </WizardContextChip>
                    )}
                    <WizardContextChip>
                      참여국 {relatedCountries.length}개국
                    </WizardContextChip>
                  </WizardStep4SummaryLeft>
                  <WizardStepBackPill
                    type="button"
                    onClick={() => {
                      playClickSound()
                      handleGoToContentStep(3)
                    }}
                  >
                    <FiArrowLeft size={13} aria-hidden="true" />
                    <span>
                      {hideInlineStepNav
                        ? '3단계 기본·참여국 수정'
                        : 'STEP 3 기본·참여국으로 돌아가기'}
                    </span>
                  </WizardStepBackPill>
                </WizardStep4SummaryStrip>
              )}
              {renderBasicInfoSection(
                isWizardMode
                  ? contentWizardStep === 4
                    ? 'step4-context'
                    : 'step3-core'
                  : 'full',
              )}
            </>
          )

        if (!aiSidebarMode) {
          return mainStageNode
        }

        const foundStageNode = (
          <AiFoundContext.Provider value={aiFoundValue}>
            {mainStageNode}
            {openAiFound && aiFoundValue && (
              <AiFoundModal
                key={`${openAiFound.kind}:${openAiFound.name}`}
                target={openAiFound}
                found={aiFoundValue}
                onClose={() => setOpenAiFound(null)}
                onSkip={(kind, name) => {
                  dropAiFound(kind, name)
                  setOpenAiFound(null)
                }}
                personProps={{
                  eventTitle: title,
                  eventYear:
                    countryHintYearRange?.startYear ?? countryHintYearRange?.endYear ?? null,
                  fallbackCountryFor: unmatchedPersonCountryFor,
                  countryNameOf,
                  modernCountries: availableCountries,
                  historicalCountries: availableHistoricalCountries,
                  onLinked: handleUnmatchedPersonLinked,
                  groundingFor: aiFoundGroundingFor,
                }}
                entityProps={{
                  eventTitle: title,
                  eventYear:
                    countryHintYearRange?.startYear ?? countryHintYearRange?.endYear ?? null,
                  defaultCountryId: primaryParticipantModernId,
                  defaultHistoricalCountryId: primaryParticipantHistId,
                  modernCountries: availableCountries,
                  historicalCountries: availableHistoricalCountries,
                  onLinkParticipant: handleLinkUnmatchedParticipant,
                  onLinkOrganization: handleLinkUnmatchedOrganization,
                }}
              />
            )}
          </AiFoundContext.Provider>
        )

        const assistantNode = (
          <EventAiStudioSidebar
            eventTitle={title}
            activeStudioStep={
              !isEditMode && isDomainIntroOpen ? 1 : effectiveStudioStep
            }
            actorsStepLabel={actorsStepLabel}
            hasActorsStep={hasActorsStep}
            onJumpToStudioStep={(step) => {
              if (aiAsSheet) setAiPanelOpen(false)
              handleGoToStudioStep(step)
            }}
            aiLoading={aiLoading}
            aiFillScope={aiFillScope}
            onAiFillScopeChange={setAiFillScope}
            aiOverwrite={aiOverwrite}
            onAiOverwriteChange={setAiOverwrite}
            aiLastSummary={aiLastSummary}
            aiFilled={aiFilled}
            onJumpToFilled={jumpToAiFilled}
            aiErrorMessage={aiErrorMessage}
            aiDiagnostics={aiDiagnostics}
            onRunAi={(promptText, modelId) => {
              void runEventAiAssist(promptText, modelId)
            }}
            onUndoAi={aiUndoSnapshot ? handleUndoAiAssist : undefined}
            onClose={() => setAiPanelOpen(false)}
            foundOnStage={aiFoundStage}
            onShowFound={showAiFound}
            initialPromptSeed={initialAiPromptSeed}
            grounding={aiGrounding}
            hasGroundingInput={Boolean(aiGroundingInput)}
            eventYear={
              countryHintYearRange?.startYear ??
              countryHintYearRange?.endYear ??
              null
            }
            modernCountries={availableCountries}
            historicalCountries={availableHistoricalCountries}
            primaryParticipantModernId={primaryParticipantModernId}
            primaryParticipantHistId={primaryParticipantHistId}
            participantCountryIds={relatedCountries
              .map((row) => row.countryId)
              .filter((val): val is string => Boolean(val))}
            participantHistoricalCountryIds={relatedCountries
              .map((row) => row.historicalCountryId)
              .filter((val): val is string => Boolean(val))}
            unmatchedParticipants={aiUnmatchedParticipants}
            unmatchedPersons={aiUnmatchedPersons}
            unmatchedOrganizations={aiUnmatchedOrganizations}
            unmatchedMilitaryUnits={aiUnmatchedMilitaryUnits}
            unmatchedRelatedEvents={aiUnmatchedRelatedEvents}
            queuedNextRelatedTitle={queuedNextRelatedEvent?.title ?? null}
            fallbackCountryForPerson={unmatchedPersonCountryFor}
            countryNameOf={countryNameOf}
            onLinkParticipant={handleLinkUnmatchedParticipant}
            onSkipParticipant={(participant) =>
              setAiUnmatchedParticipants((prev) =>
                prev.filter((item) => item.name !== participant.name),
              )
            }
            onClearParticipants={() => setAiUnmatchedParticipants([])}
            onLinkedPerson={handleUnmatchedPersonLinked}
            onClearPersons={() => setAiUnmatchedPersons([])}
            onLinkOrganization={handleLinkUnmatchedOrganization}
            onSkipOrganization={(organization) =>
              setAiUnmatchedOrganizations((prev) =>
                prev.filter((item) => item.name !== organization.name),
              )
            }
            onClearOrganizations={() => setAiUnmatchedOrganizations([])}
            onLinkMilitaryUnit={handleLinkUnmatchedMilitaryUnit}
            onSkipMilitaryUnit={(unitCandidate) =>
              setAiUnmatchedMilitaryUnits((prev) =>
                prev.filter(
                  (item) =>
                    !(
                      item.name === unitCandidate.name &&
                      (item.matchedHistoricalCountryId ??
                        item.matchedCountryId ??
                        '') ===
                        (unitCandidate.matchedHistoricalCountryId ??
                          unitCandidate.matchedCountryId ??
                          '')
                    ),
                ),
              )
            }
            onClearMilitaryUnits={() => setAiUnmatchedMilitaryUnits([])}
            onLinkRelatedEvent={handleLinkUnmatchedRelatedEvent}
            onQueueNextRelatedEvent={setQueuedNextRelatedEvent}
            onSkipRelatedEvent={(rel) => {
              setAiUnmatchedRelatedEvents((prev) =>
                prev.filter((item) => item.title !== rel.title),
              )
              if (queuedNextRelatedEvent?.title === rel.title) {
                setQueuedNextRelatedEvent(null)
              }
            }}
            onClearRelatedEvents={() => {
              setAiUnmatchedRelatedEvents([])
              setQueuedNextRelatedEvent(null)
            }}
          />
        )

        if (!aiTwoColumn) {
          return (
            <StudioSingleCenteredColumn
              $intro={Boolean(!isEditMode && isDomainIntroOpen)}
            >
              {sideStepControlsNode}
              {foundStageNode}
              {aiPanelOpen && (
                <AiAssistSheet onClose={() => setAiPanelOpen(false)}>{assistantNode}</AiAssistSheet>
              )}
            </StudioSingleCenteredColumn>
          )
        }

        return (
          <StudioTwoColumnGrid>
            <StudioFormColumn>
              {sideStepControlsNode}
              {foundStageNode}
            </StudioFormColumn>
            <StudioSidebarColumn>
              {assistantNode}
            </StudioSidebarColumn>
          </StudioTwoColumnGrid>
        )
      })()}

      {/*
       * 참여국 피커 — 두 갈래다.
       * - 목록의 '+ 참여국'에서 연 경우: **추가 전용**. 이미 담긴 나라는 잠기고 'N개 추가'로 한 번에 더한다.
       *   예전 토글은 다시 누르면 그 나라를 빼면서 목록에서 정한 역할·서술까지 조용히 지웠다 —
       *   빼기는 역할이 보이는 행의 ✕에서만 한다.
       * - 성립·소멸 칸에서 연 경우: 한 나라를 골라 그 역할을 준다(고르면 닫힘). 체크는 **그 역할을 가진
       *   나라**에만 — 예전엔 참여국 전체가 체크돼 '세워진 나라'가 이미 있는 것처럼 보였다.
       */}
      {pendingCountryRole ? (
        <CountryPicker
          isOpen={showCountryModal}
          onClose={closeCountryPicker}
          mode="single"
          title={
            pendingCountryRole === 'FOUNDED'
              ? '세워진 나라 선택'
              : pendingCountryRole === 'DISSOLVED'
                ? '무너진 나라 선택'
                : pendingCountryRole === 'INITIATOR'
                  ? '선포국 선택'
                  : '대상국 선택'
          }
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          hintYearRange={countryHintYearRange}
          initialKind={countryPickerInitialKind}
          selectedIds={relatedCountries
            .filter((participant) => participant.role === pendingCountryRole)
            .map((participant) => participant.countryId ?? participant.historicalCountryId ?? '')}
          onSelect={(country) => {
            if (
              country.isHistorical &&
              !availableHistoricalCountries.some((item) => item.id === country.id)
            ) {
              upsertFormHistoricalCountry({
                id: country.id,
                name: country.name,
              } as Parameters<typeof upsertFormHistoricalCountry>[0])
              void refetchFormEntities()
            }
            /* 이미 있는 나라는 빼지 않고 그 역할로 바꾸고, 없으면 그 역할로 넣는다 */
            const key = country.isHistorical ? `h:${country.id}` : `m:${country.id}`
            const already = relatedCountries.some((participant) => participantKey(participant) === key)
            setRelatedCountries(
              already
                ? relatedCountries.map((participant) =>
                    participantKey(participant) === key ? { ...participant, role: pendingCountryRole } : participant,
                  )
                : [
                    ...relatedCountries,
                    country.isHistorical
                      ? { historicalCountryId: country.id, role: pendingCountryRole }
                      : { countryId: country.id, role: pendingCountryRole },
                  ],
            )
          }}
        />
      ) : (
        <CountryPicker
          isOpen={showCountryModal}
          onClose={closeCountryPicker}
          mode="add"
          title="참여국 추가"
          modernCountries={availableCountries}
          historicalCountries={availableHistoricalCountries}
          hintYearRange={countryHintYearRange}
          initialKind={countryPickerInitialKind}
          selectedIds={relatedCountries.map(
            (participant) => participant.countryId ?? participant.historicalCountryId ?? '',
          )}
          onCommit={(picks) => {
            let needsEntityRefetch = false
            for (const pickedCountry of picks) {
              if (
                pickedCountry.isHistorical &&
                !availableHistoricalCountries.some(
                  (item) => item.id === pickedCountry.id,
                )
              ) {
                upsertFormHistoricalCountry({
                  id: pickedCountry.id,
                  name: pickedCountry.name,
                } as Parameters<typeof upsertFormHistoricalCountry>[0])
                needsEntityRefetch = true
              }
            }
            if (needsEntityRefetch) {
              void refetchFormEntities()
            }
            const existingKeys = new Set(relatedCountries.map(participantKey))
            const fresh = picks.filter(
              (country) => !existingKeys.has(country.isHistorical ? `h:${country.id}` : `m:${country.id}`),
            )
            setRelatedCountries([
              ...relatedCountries,
              ...fresh.map((country) =>
                country.isHistorical
                  ? { historicalCountryId: country.id, role: 'PARTICIPANT' as const }
                  : { countryId: country.id, role: 'PARTICIPANT' as const },
              ),
            ])
          }}
        />
      )}

      {historicalParticipantEditModal.isOpen && (
        <Suspense fallback={null}>
          <LazyInlineHistoricalCountryFormModal
            isOpen={historicalParticipantEditModal.isOpen}
            onClose={historicalParticipantEditModal.close}
            editing={historicalParticipantEditModal.editingForModal}
            modernCountries={availableCountries.map((countryItem) => ({
              id: countryItem.id,
              name: countryItem.name,
            }))}
            historicalCountries={availableHistoricalCountries
              .filter(
                (histItem) =>
                  histItem.id !== historicalParticipantEditModal.editing?.id,
              )
              .map((histItem) => ({
                id: histItem.id,
                name: histItem.name,
                startEra: histItem.startEra,
                startYear: histItem.startYear,
                endEra: histItem.endEra,
                endYear: histItem.endYear,
              }))}
            onSave={historicalParticipantEditModal.save}
          />
        </Suspense>
      )}

      {/* 상위 사건 피커 — detail-network의 연결 피커와 동일한 서버검색 SelectModal 패턴 */}
      {!isEditMode && (
        <SelectModal
          isOpen={parentPickerOpen}
          onClose={() => {
            setParentPickerOpen(false)
            setParentSearchTerm('')
          }}
          title="상위 사건 선택"
          options={parentOptions}
          selectedValue={parentEvent?.id}
          onSelect={handleSelectParent}
          searchable
          searchPlaceholder="사건명으로 검색 (하위 사건 포함)"
          isLoading={parentCandidatesLoading}
          isSearching={parentSearchPending}
          hasError={parentCandidatesError}
          onRetry={() => void refetchParentCandidates()}
          onQueryChange={setParentSearchTerm}
          headerExtra={
            parentCandidates.length > 50 ? (
              <span style={{ fontSize: 12 }}>
                후보가 많아 50건까지만 표시 중 — 검색어로 좁혀 주세요
              </span>
            ) : undefined
          }
        />
      )}

      {/* 연관 사건 피커 */}
      {!isEditMode && (
        <SelectModal
          isOpen={relatedPickerOpen}
          onClose={() => {
            setRelatedPickerOpen(false)
            setRelatedSearchTerm('')
          }}
          title="연관 사건 연결"
          options={relatedOptions}
          onSelect={handleSelectRelated}
          searchable
          searchPlaceholder="사건명으로 검색"
          isLoading={relatedCandidatesLoading}
          isSearching={relatedSearchPending}
          hasError={relatedCandidatesError}
          onRetry={() => void refetchRelatedCandidates()}
          onQueryChange={setRelatedSearchTerm}
          headerExtra={
            relatedCandidates.length > 50 ? (
              <span style={{ fontSize: 12 }}>
                후보가 많아 50건까지만 표시 중 — 검색어로 좁혀 주세요
              </span>
            ) : undefined
          }
        />
      )}

      {/* 위치 지도 선택 모달 */}
      {locationModalOpen && (
        <LocationPickerModal
          isOpen={locationModalOpen}
          onClose={() => setLocationModalOpen(false)}
          initial={{
            location,
            latitude: locationLatitude,
            longitude: locationLongitude,
            note: locationNote,
          }}
          contextHints={[
            title.trim() || null,
            ...relatedCountries.map((row) => participantName(row)),
          ]}
          onSave={(next) => {
            setLocation(next.location)
            setLocationLatitude(next.locationLatitude)
            setLocationLongitude(next.locationLongitude)
            setLocationNote(next.locationNote ?? '')
            setLocationModalOpen(false)
          }}
        />
      )}

      {/* 정기 회의·행사 시리즈 선택 모달 */}
      {!isEditMode && seriesPickerOpen && (
        <EventSeriesLinkModal
          event={{
            id: 'new',
            title,
            domain: category || 'DIPLOMACY',
            type: eventType,
            seriesId: selectedSeriesId || null,
            seriesEdition: seriesEditionInput.trim()
              ? Number.parseInt(seriesEditionInput.trim(), 10)
              : null,
            seriesEditionLabel: seriesEditionLabelInput.trim() || null,
            organizations: facetDrafts.organizations.map((org) => ({
              relationId: org.id,
              organizationId: org.id,
              name: org.name,
              shortName: null,
              type: 'MULTILATERAL_FORUM',
              logoUrl: null,
              role: org.role,
              roleDescription: org.roleDescription ?? null,
              companyId: null,
              latestStock: null,
            })),
          }}
          onClose={() => setSeriesPickerOpen(false)}
          onSave={(patch) => {
            const p = patch as {
              seriesId?: string | null
              seriesEdition?: number | null
              seriesEditionLabel?: string | null
            }
            setSelectedSeriesId(p.seriesId ?? '')
            setSeriesEditionInput(
              p.seriesEdition != null ? String(p.seriesEdition) : '',
            )
            setSeriesEditionLabelInput(p.seriesEditionLabel ?? '')
            setSeriesPickerOpen(false)
          }}
        />
      )}
    </>
  )
}

function candidateSignedStartYear(candidate: EventLinkCandidate): number | null {
  if (candidate.startDate) {
    return signedYearFromIsoLike(candidate.startDate)
  }
  if (candidate.startYear != null) {
    return candidate.startEra === 'BC' ? -candidate.startYear : candidate.startYear
  }
  return null
}

function candidateSignedEndYear(candidate: EventLinkCandidate): number | null {
  if (candidate.endDate) return signedYearFromIsoLike(candidate.endDate)
  if (candidate.endYear != null) {
    return candidate.endEra === 'BC' ? -candidate.endYear : candidate.endYear
  }
  return null
}

function candidateDateLabel(candidate: EventLinkCandidate): string | undefined {
  const startYear = candidateSignedStartYear(candidate)
  if (startYear == null) return undefined
  const formatCompactYear = (signedYear: number) =>
    signedYear < 0 ? `기원전 ${Math.abs(signedYear)}년` : `${signedYear}`
  const endYear = candidateSignedEndYear(candidate)
  if (endYear != null && endYear !== startYear) {
    return `${formatCompactYear(startYear)} ~ ${formatCompactYear(endYear)}`
  }
  return formatCompactYear(startYear)
}

/** 같은 이름 판별 키 — 공백·대소문자 차이는 같은 이름으로 본다('30년 전쟁' = '30년전쟁') */
function eventTitleKey(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase()
}

function toSimpleCandidate(candidate: EventLinkCandidate) {
  return {
    id: candidate.id,
    title: candidate.title,
    dateLabel: candidateDateLabel(candidate),
    startYear: candidateSignedStartYear(candidate),
    endYear: candidateSignedEndYear(candidate),
    kind: candidate.kind,
  }
}

/**
 * 상위 후보 설명 라인 — 날짜(가능하면) · 현재 소속 상위.
 * BC·고대 사건은 startDate가 null — 구조화 연도(startEra/startYear)로 표기한다
 * (네이티브 Date 파싱 금지 규약, formatDateRange는 iso-date의 BC-safe 단일 출처).
 */
function parentCandidateDescription(
  candidate: EventLinkCandidate,
): string | undefined {
  const parts: string[] = []
  if (candidate.subtitle?.trim()) {
    parts.push(candidate.subtitle.trim())
  }
  if (candidate.startDate) {
    parts.push(
      formatDateRange(
        candidate.startDate,
        candidate.endDate ?? undefined,
        candidate.startDatePrecision,
        candidate.endDatePrecision,
      ),
    )
  } else if (candidate.startYear != null) {
    parts.push(
      `${candidate.startEra === 'BC' ? '기원전 ' : ''}${candidate.startYear}년`,
    )
  }
  if (candidate.parentEventTitle) {
    parts.push(`현재 '${candidate.parentEventTitle}'의 하위`)
  }
  return parts.length > 0 ? parts.join(' · ') : undefined
}

export default EventBasicForm

const DraftBanner = styled.div<{ $stageIntro?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  min-height: 46px;
  padding: 8px 14px;
  margin: ${({ $stageIntro }) => ($stageIntro ? '0 auto 12px' : '0 0 18px')};
  width: 100%;
  max-width: ${({ $stageIntro }) => ($stageIntro ? '910px' : 'none')};
  border-radius: 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  box-shadow: none;
  background: ${({ theme }) => theme.colors.background.secondary};
`

const DraftInlineLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 240px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  > svg {
    flex-shrink: 0;
  }
`

const DraftLabel = styled.span`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
  flex-shrink: 0;

  &::after {
    content: '·';
    margin-left: 8px;
    color: ${({ theme }) => theme.colors.border.default};
  }
`

const DraftHeadline = styled.span`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
`

const DraftSavedTime = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
`

const DraftBannerActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
`

const DraftDiscardBtn = styled.button`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 10px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;
  border: none;
  border-radius: 7px;
  outline: none;
  box-shadow: none;
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: rgba(239, 68, 68, 0.08);
  }
`

const DraftRestoreBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 7px;
  outline: none;
  box-shadow: none;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;

  &:hover {
    color: ${({ theme }) => activeInk(theme)};
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const WizardStep3TopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 0 0 12px;
  margin-bottom: 16px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const WizardStepTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
`

const WizardStepNumBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.22)'
      : 'rgba(128, 128, 128, 0.1)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e5e5e5' : '#1f1f1f')};
`

const WizardStep3Title = styled.h2`
  margin: 0;
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.015em;
  color: ${({ theme }) => theme.colors.text.primary};
`

const WizardNextStepInlineBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.26)'
        : 'rgba(128, 128, 128, 0.32)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(128, 128, 128, 0.16)'
      : 'rgba(128, 128, 128, 0.07)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e5e5e5' : activeInk(theme)};
  outline: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(128, 128, 128, 0.24)'
        : 'rgba(128, 128, 128, 0.13)'};
  }
`

const WizardStep4SummaryStrip = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
  padding: 0 0 12px;
  margin-bottom: 14px;
  border: none;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
`

const WizardStep4SummaryLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
`

const WizardStep4SummaryTitle = styled.strong`
  font-size: 13.5px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.primary};
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const WizardContextChip = styled.span`
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  border: none;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const WizardStepBackPill = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  outline: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(15, 23, 42, 0.08)'};
  }
`

const AiAssistStageHost = styled.div<{ $intro?: boolean }>`
  width: 100%;
  ${({ $intro }) =>
    $intro
      ? `
    max-width: 1040px;
    margin: 0 auto 8px;
    padding-top: 4px;
  `
      : ''}
`

const StudioSingleCenteredColumn = styled.div<{ $intro?: boolean }>`
  position: relative;
  width: 100%;
  max-width: ${({ $intro }) => ($intro ? '1060px' : '940px')};
  margin: 0 auto;

  /* 맨 아래 이전·다음 단추에 마지막 칸이 가려지지 않게 */
  @media (max-width: 640px) {
    padding-bottom: ${({ $intro }) => ($intro ? '0' : '76px')};
  }
`

/**
 * 컨텐츠 폭(940px / 2단 그리드 본문 폭)을 1px도 줄이지 않도록 본문 박스 바깥 여백(width: 0 트랙)에
 * 띄워 두는 좌·우 스텝 이동 레일.
 * 2단 모드($twoCol)에서 우측 '다음' 단추는 본문과 우측 AI 사이드바 사이의 60px 통로 중앙에 놓여
 * 노트북 화면에서도 AI 사이드바와 절대 겹치지 않는다.
 */
const StudioSideNavRail = styled.div<{
  $side: 'left' | 'right'
  $twoCol: boolean
}>`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  z-index: 16;
  display: flex;
  align-items: flex-start;
  justify-content: ${({ $side }) =>
    $side === 'left' ? 'flex-end' : 'flex-start'};
  pointer-events: none;
  ${({ $side, $twoCol }) =>
    $side === 'left'
      ? `right: calc(100% + ${$twoCol ? '16px' : '24px'});`
      : `left: calc(100% + ${$twoCol ? '5px' : '24px'});`}

  ${({ $side, $twoCol }) =>
    $twoCol
      ? $side === 'left'
        ? `
    @media (max-width: 1740px) {
      position: fixed;
      top: 50%;
      bottom: auto;
      width: auto;
      transform: translateY(-50%);
      right: auto;
      left: calc(var(--nav-rail-width, 236px) + 8px);
    }
  `
        : `
    @media (max-width: 1180px) {
      position: fixed;
      top: 50%;
      bottom: auto;
      width: auto;
      transform: translateY(-50%);
      left: auto;
      right: 12px;
    }
  `
      : `
    @media (max-width: 1360px) {
      position: fixed;
      top: 50%;
      bottom: auto;
      width: auto;
      transform: translateY(-50%);
      ${
        $side === 'left'
          ? 'right: auto; left: calc(var(--nav-rail-width, 236px) + 12px);'
          : 'left: auto; right: 12px;'
      }
    }
  `}

  /* 좁은 화면에는 옆 여백이 없다 — 본문을 가리지 않게 메뉴 단추와 같은 맨 아래 줄에 놓는다 */
  @media (max-width: 640px) {
    position: fixed;
    top: auto;
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    width: auto;
    transform: none;
    ${({ $side }) =>
      $side === 'left'
        ? 'left: 72px; right: auto; flex-direction: row;'
        : 'right: 16px; left: auto; flex-direction: row-reverse;'}
  }
`

const StudioSideStepBtn = styled.button`
  position: sticky;
  top: calc(50vh - 30px);
  pointer-events: auto;
  border: none;
  background: transparent;
  padding: 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  @media (max-width: 640px) {
    position: static;
    flex-direction: inherit;
    gap: 0;
    height: 44px;
    box-sizing: border-box;
    padding: 0 6px;
    border: 1px solid ${({ theme }) => theme.colors.border.default};
    border-radius: 22px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
  }
`

const StudioSideArrowCircle = styled.span`
  position: relative;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.13)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(28, 31, 38, 0.92)'
      : 'rgba(255, 255, 255, 0.94)'};
  backdrop-filter: blur(8px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    transform 0.14s ease,
    border-color 0.14s ease,
    background-color 0.14s ease;

  ${StudioSideStepBtn}:hover & {
    transform: scale(1.05);
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.32)'
        : 'rgba(15, 23, 42, 0.28)'};
  }

  @media (max-width: 640px) {
    width: 32px;
    height: 32px;
    border-color: transparent;
    background: transparent;
    backdrop-filter: none;
  }
`

const StudioSidePendingDot = styled.span`
  position: absolute;
  top: 2px;
  right: 2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f59e0b;
`

const StudioSideStepLabel = styled.span`
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;

  @media (max-width: 640px) {
    padding: 0 5px;
    font-size: 13px;
  }
`

const StudioTwoColumnGrid = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  gap: 60px;
  align-items: start;
  width: 100%;
  box-sizing: border-box;

  /* 왼쪽 '이전' 단추가 서는 자리 — 없으면 단추가 검색 칸과 사진을 가린다 */
  @media (max-width: 1740px) {
    padding-left: 44px;
  }
`

const StudioFormColumn = styled.div`
  position: relative;
  min-width: 0;
`

const StudioSidebarColumn = styled.div`
  min-width: 0;
  position: sticky;
  top: 72px;
  max-height: calc(100vh - 88px);
  overflow-y: auto;
  padding-right: 2px;
`
