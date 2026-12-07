/**
 * 사건 서술 AI — 배경·전개·여파 한 번에(POST /ai/assist/event-narrative-compose).
 * ai.types.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import type { NarrativeKind } from './event-narrative-compose'

export interface EventNarrativeComposeRequestDto {
  eventId: string
  /** 쓸 갈래 — 비우면 셋 다(묶음 사건은 전개 제외) */
  kinds?: NarrativeKind[]
  /** 사용자 추가 요청·참고 메모 */
  focusPrompt?: string
  preferredModel?: string
  /** prose(산문, 기본) | outline(요약 문단 + '항목: 내용' 목록) */
  format?: 'prose' | 'outline'
  /** 화면에 떠 있는 다른 갈래 초안 글 — 한 갈래만 다시 쓸 때 되풀이하지 않게(합쳐 6,000자까지) */
  avoidTexts?: string[]
}

export interface EventNarrativeComposeSectionDto {
  title: string
  contentHtml: string
}

export interface EventNarrativeComposeRefDto {
  refKey: string
  title: string
  locator: string | null
  docKind: string
}

export interface EventNarrativeComposeKindDto {
  targetKind: NarrativeKind
  /** 배경·여파의 한두 문장 도입(전개는 빈 문자열) */
  leadSummaryHtml: string
  sections: EventNarrativeComposeSectionDto[]
}

export interface EventNarrativeComposeResponseDto {
  drafts: EventNarrativeComposeKindDto[]
  groundedRefs: EventNarrativeComposeRefDto[]
  /** 앞 갈래·이미 써 둔 서술과 겹쳐 뺀 문장 수 */
  removedRepeats: number
  /** 소제목 시기가 오늘 이후라 뺀 단락 수 */
  droppedFutureSections: number
  modelName: string
  fallbackNotice: string | null
  /** 실패 사유 — 있으면 drafts는 비어 있다(지어낸 대체 글을 넣지 않는다) */
  errorDetail: string | null
  latencyMs: number
}
