/**
 * 사건 상세 'AI로 빈 칸 채우기' DTO.
 *
 * 등록 AI(assistEventForm)는 사건을 만들 때만 돈다 — 수정 페이지가 상세 인라인 편집으로 흡수된 뒤로
 * 이미 있는 사건의 참여국·인물·키워드·연관 사건은 AI로 채울 길이 없었다. 이 도우미는 같은 등록 AI를
 * 사건의 현재 기록으로 돌린 뒤, **지금 비어 있거나 아직 안 이어진 것만** 돌려준다.
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import type {
  EventFormAssistOrgDto,
  EventFormAssistParentEventDto,
  EventFormAssistParticipantDto,
  EventFormAssistPersonDto,
  EventFormAssistRelatedEventDto,
  EventFormAssistUnmatchedPersonDto,
} from './ai.types'

export interface EventGapFillRequestDto {
  eventId: string
  /** 함께 참고할 원문·메모(선택) — 기록이 빈약한 사건일수록 도움이 된다 */
  extraText?: string
  preferredModel?: string
}

export interface EventGapFillLocationDto {
  location: string
  locationNote: string | null
  latitude: number | null
  longitude: number | null
}

export interface EventGapFillResponseDto {
  eventId: string
  /** 부제가 비어 있을 때만 */
  subtitle: string | null
  /** 장소가 비어 있을 때만 */
  location: EventGapFillLocationDto | null
  /** 아직 없는 키워드만 */
  keywords: string[]
  /** 아직 참여국이 아닌 나라만(등록된 나라와 맞춘 것) */
  participants: EventFormAssistParticipantDto[]
  /** 아직 안 이어진 인물만 */
  persons: EventFormAssistPersonDto[]
  /** DB에서 못 찾은 인물 — 화면에서 등록·연결한다 */
  unmatchedPersons: EventFormAssistUnmatchedPersonDto[]
  /** 아직 안 이어진 조직·정당만 */
  organizations: EventFormAssistOrgDto[]
  /** 상위 사건이 없을 때만 */
  parentEvent: EventFormAssistParentEventDto | null
  /** 아직 관계가 없는 사건만 */
  relatedEvents: EventFormAssistRelatedEventDto[]
  /** 채울 것이 하나도 없을 때 true — 화면이 '이미 다 채워져 있다'고 알린다 */
  isEmpty: boolean
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
