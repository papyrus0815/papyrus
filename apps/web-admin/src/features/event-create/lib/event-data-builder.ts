/**
 * 이벤트 데이터 생성 로직
 * FSD: features/event-create/lib
 */
import type { EventDomainKey } from '@/entities/event/model/event-domain'
import type { MilitaryEvent } from '@/shared/types/military-event.types'
import type { EventCountryParticipant } from '@/entities/event/model'
import type { CreateEventDto } from '@/shared/api/events'

import type { EventBelligerentsGraph } from '../../../pages/events/types/belligerents-graph.types'
import type { ConferenceEvent } from '../../../pages/events/types/conference-event.types'
import type { MentionEntityType } from '@/shared/lib/mention/mention-system'

import type { EventSection } from '../model/use-event-basic-info'

/**
 * RichText HTML에서 멘션(`<span class="entity-link" data-entity-type="..." data-entity-id="..." data-entity-name="...">`)을 추출.
 *
 * 편집 모드에서 서버가 돌려준 본문 HTML을 EventSection.mentions로 복원할 때 사용.
 * SSR 환경 안전을 위해 DOMParser가 없으면 빈 배열 반환.
 *
 * startIndex/endIndex는 원본 HTML 내 노드의 outerHTML 위치로 채우되,
 * 정확한 텍스트 오프셋 계산이 어려우므로 -1로 두어 "위치 미상" 신호로 처리.
 * 멘션 자체의 type/id/name은 보존되므로 연관 엔티티 매핑에는 충분.
 */
export const extractMentionsFromHtml = (
  html: string,
): EventSection['mentions'] => {
  if (!html || typeof DOMParser === 'undefined') return []
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const nodes = doc.querySelectorAll<HTMLElement>(
      'span.entity-link[data-entity-id][data-entity-type]',
    )
    return Array.from(nodes).map((el) => ({
      type: (el.getAttribute('data-entity-type') ?? 'event') as MentionEntityType,
      id: el.getAttribute('data-entity-id') ?? '',
      name:
        el.getAttribute('data-entity-name') ??
        el.textContent?.trim() ??
        '',
      startIndex: -1,
      endIndex: -1,
    }))
  } catch {
    return []
  }
}

/**
 * 멘션 데이터 추출
 *
 * 사건 멘션 추출(mentionedEvents)은 죽은 계약이던 relatedEventIds union의
 * 유일한 소비처였어서 함께 제거 — 본문 사건 멘션은 HTML 링크로만 남는다.
 */
export const extractMentions = (sections: EventSection[]) => {
  const allMentions = sections.flatMap((section) => section.mentions)

  const mentionedPersons = allMentions
    .filter((mention) => mention.type === 'person')
    .map((mention) => ({
      personId: mention.id,
      role: '',
      note: '',
    }))

  return { mentionedPersons }
}

/**
 * 상세 응답의 militaryEvent — 작전 정보만(진영·사상자는 EventSide·Observation이 정본).
 */
export interface NormalizedMilitaryEventResponse {
  militaryDetails?: {
    conflictType?: string
    combatTypes?: string[]
    objective?: string
    tactics?: string
    strategy?: string
    outcome?: string
    territoryChanges?: string
    treaty?: string
    strategicImpact?: string
  } | null
}

/**
 * 이벤트 제출 데이터 생성
 */
export const buildEventSubmitData = (params: {
  title: string
  subtitle?: string | null
  originalTitle?: string | null
  description: string
  startDate: string
  startTime: string
  startDatePrecision?: 'year' | 'month' | 'day'
  endDate: string
  endTime: string
  endDatePrecision?: 'year' | 'month' | 'day'
  /** 분야 키(MILITARY…) — 빈 문자열이면 보내지 않는다 */
  domain: EventDomainKey | ''
  location: string
  locationLatitude?: number | null
  locationLongitude?: number | null
  locationNote?: string | null
  /** 등록된 도시 참조 (PlaceSelect DB 선택) */
  cityId?: string | null
  /** 등록된 행정구역 참조 (PlaceSelect DB 선택) */
  administrativeDivisionId?: string | null
  thumbnail: string
  parentEventId: string
  tags: string[]
  /**
   * 참여국 — 현대·역사를 한 배열에 섞어 담는다. 배열 순서가 표시 순서이고
   * 주도국은 role='INITIATOR'다(예전의 별표 primaryCountryId를 대체).
   */
  relatedCountries: EventCountryParticipant[]
  relatedPersons: Array<{ personId: string; role: string; note: string }>
  /** 추가 상위(EventParentLink) — 주 상위(parentEventId) 지정 시에만 유효(INV-2) */
  extraParentEventIds?: string[]
  sections: EventSection[]
  militaryEvent?: MilitaryEvent
  conferenceEvent?: ConferenceEvent
  belligerentsGraph: EventBelligerentsGraph
  warCost: string
  mentionedPersons: Array<{ personId: string; role: string; note: string }>
  childEventIds?: string[] // 기존 사건을 하위 사건으로 연결
  /** 키워드 (동일 사건 매핑용) */
  keywords?: string[]
  /** 다중 이미지(대시보드 등). 있으면 thumbnail 대신 사용 */
  eventImages?: Array<{
    imageUrl: string
    caption?: string
    source?: string
    order: number
    isPrimary: boolean
  }>
}) => {
  const resolvedEventImages =
    params.eventImages && params.eventImages.length > 0
      ? params.eventImages.map((img) => ({
          imageUrl: img.imageUrl,
          caption: img.caption,
          source: img.source,
          order: img.order,
          isPrimary: img.isPrimary,
        }))
      : params.thumbnail
        ? [
            {
              imageUrl: params.thumbnail,
              caption: undefined,
              source: undefined,
              order: 0,
              isPrimary: true,
            },
          ]
        : undefined

  /**
   * 종료가 시작과 같은 날이고 종료 시각만 비었으면 시작 시각을 따른다. 등록 폼은 시작 날짜를 쓰면 종료 날짜를
   * 따라 채우는데 시각은 따라오지 않아, 시작 03:15 · 종료 '00:00'(시작보다 앞선 끝)으로 저장됐다.
   */
  const endTime =
    params.endTime ||
    (params.endDate &&
    params.endDate === params.startDate &&
    params.startTime &&
    (params.endDatePrecision ?? 'day') === 'day'
      ? params.startTime
      : '')

  return {
    title: params.title,
    ...(params.subtitle !== undefined && { subtitle: params.subtitle }),
    ...(params.originalTitle !== undefined && {
      originalTitle: params.originalTitle,
    }),
    description: params.description || undefined,
    startDate: params.startTime
      ? `${params.startDate}T${params.startTime}:00.000Z`
      : `${params.startDate}T00:00:00.000Z`,
    startDatePrecision: params.startDatePrecision ?? undefined,
    endDate: params.endDate
      ? endTime
        ? `${params.endDate}T${endTime}:00.000Z`
        : `${params.endDate}T00:00:00.000Z`
      : undefined,
    endDatePrecision: params.endDatePrecision ?? undefined,
    domain: params.domain || undefined,
    location: params.location.trim() || undefined,
    ...(params.locationLatitude !== undefined && {
      locationLatitude: params.locationLatitude,
    }),
    ...(params.locationLongitude !== undefined && {
      locationLongitude: params.locationLongitude,
    }),
    ...(params.locationNote !== undefined && {
      locationNote: params.locationNote,
    }),
    cityId: params.cityId || undefined,
    administrativeDivisionId: params.administrativeDivisionId || undefined,
    /**
     * ⚠️ 여기서 3상(빈 문자열 → null)으로 바꾸지 말 것 — 시도했다가 되돌렸다.
     *
     * 서버 계약은 이제 3상을 받는다(UpdateEventDto.parentEventId: string | null).
     * 하지만 이 빌더는 그걸 쓸 수 없다 — 폼이 **초기값으로도 빈 문자열**을 쓰기 때문에
     * '한 번도 안 고름'과 '명시 해제'가 여기서는 구분되지 않는다. null로 접으면
     * 상위를 건드린 적 없는 신규 등록까지 `parentEventId: null`을 실어 보내
     * '상위 미선택이면 전송하지 않는다' 계약(event-basic-form.spec)을 깬다.
     *
     * '— 없음' 무성 no-op(BUG-1)의 올바른 수정 지점은 **폼 레이어**다 — 거기서는
     * 초기값(undefined)과 사용자의 해제 선택(null)을 갈라 놓을 수 있다.
     */
    parentEventId: params.parentEventId || undefined,
    tags: params.tags.length > 0 ? params.tags : undefined,
    relatedCountries:
      params.relatedCountries.length > 0 ? params.relatedCountries : undefined,
    relatedPersons:
      [...params.relatedPersons, ...params.mentionedPersons].length > 0
        ? [...params.relatedPersons, ...params.mentionedPersons]
        : undefined,
    // INV-2: 추가 상위는 주 상위가 있을 때만 의미 — 주 상위 없으면 미전송
    extraParentEventIds:
      params.parentEventId && params.extraParentEventIds?.length
        ? params.extraParentEventIds
        : undefined,
    // ✅ 새 구조: eventSections (배열로 직접 전송)
    eventSections:
      params.sections.length > 0 &&
      params.sections.some((section) => section.content.trim())
        ? params.sections.map((section, index) => ({
            title: section.title,
            content: section.content,
            order: index,
            /* 편집 모드에서 읽어온 배경 단락('background')을 전개로 옮기지 않는다. */
            sectionType: section.sectionType ?? 'content',
          }))
        : undefined,
    // ✅ 새 구조: eventImages (썸네일 또는 다중 이미지)
    eventImages: resolvedEventImages,
    militaryEvent: params.militaryEvent?.militaryDetails
      ? { militaryDetails: params.militaryEvent.militaryDetails as NonNullable<CreateEventDto['militaryEvent']>['militaryDetails'] }
      : undefined,
    conferenceEvent: params.conferenceEvent
      ? params.conferenceEvent
      : undefined,
    belligerentsGraph:
      params.belligerentsGraph.countries.length > 0 ||
      params.belligerentsGraph.relations.length > 0
        ? params.belligerentsGraph
        : undefined,
    warCost: params.warCost || undefined,
    childEventIds:
      params.childEventIds && params.childEventIds.length > 0
        ? params.childEventIds
        : undefined, // 기존 사건을 하위 사건으로 연결
    keywords:
      params.keywords && params.keywords.length > 0
        ? params.keywords.filter((keyword) => keyword.trim())
        : undefined,
  }
}
