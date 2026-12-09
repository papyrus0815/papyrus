/**
 * 역사국가 상세 '계승' AI 찾기 — POST /ai/assist/historical-country-transitions.
 * AI가 전신·후신을 찾고, 서버가 DB 역사국가와 맞춰 상태를 붙인다. 잇는 것은 화면이 기존
 * 계승 추가 API(POST /historical-countries/transitions)로 한다 — 여기서는 아무것도 쓰지 않는다.
 */
export interface HistoricalTransitionAssistRequestDto {
  historicalCountryId: string
  preferredModel?: string
}

export type HistoricalTransitionDirection = 'predecessor' | 'successor'

export type HistoricalTransitionEventType =
  | 'FOUNDED'
  | 'CONQUEST'
  | 'TREATY'
  | 'INDEPENDENCE'
  | 'UNIFICATION'
  | 'UNION'
  | 'DISSOLVED'
  | 'SUCCESSION'
  | 'SECULARIZATION'
  | 'SPLIT'
  | 'OTHER'

/**
 * LINKED — 이미 그 방향으로 이어져 있다
 * MATCHED — DB 나라 하나와 맞았고 이을 수 있다
 * AMBIGUOUS — 같은 이름이 여럿 — 화면에서 고른다
 * REVERSED — 반대 방향으로 이어져 있다
 * MEMBERSHIP — 상위국·하위국 관계로 이어져 있고 병합도 아니다 — 계승이 아니라 이을 수 없다
 * UNREGISTERED — DB에 없는 나라
 */
export type HistoricalTransitionCandidateStatus =
  | 'LINKED'
  | 'MATCHED'
  | 'AMBIGUOUS'
  | 'REVERSED'
  | 'MEMBERSHIP'
  | 'UNREGISTERED'

export interface HistoricalTransitionMatchDto {
  historicalCountryId: string
  name: string
  /** '481–751' 같은 존속기간 표시, 모르면 null */
  periodLabel: string | null
}

export interface HistoricalTransitionCandidateDto {
  direction: HistoricalTransitionDirection
  /** AI가 준 이름 */
  name: string
  originalName: string | null
  /** AI가 준 존속기간 — 미등록 나라를 알아보는 데 쓴다 */
  periodLabel: string | null
  eventType: HistoricalTransitionEventType
  transitionScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  /** 근거 한두 문장(연도 포함) */
  evidence: string | null
  status: HistoricalTransitionCandidateStatus
  /** DB에서 맞춘 나라(최대 3) — AMBIGUOUS만 2~3개 */
  matches: HistoricalTransitionMatchDto[]
  /**
   * 상위국·하위국 사이의 병합(아키텐 공국 → 프랑스 왕국 1453 정복) — 소속 관계지만 계승으로 이을 수 있다.
   * 전환 유형은 정복·합병·조약만 (등록 화면·서버 검사와 같은 규칙)
   */
  suzerainAnnexation: boolean
  /** LINKED일 때 이미 걸린 계승 — AI 전환 유형과 다르면 화면이 바꾸기를 제안한다 */
  existingTransition: {
    id: string
    eventType: HistoricalTransitionEventType
    transitionScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  } | null
}

export interface HistoricalTransitionAssistResponseDto {
  candidates: HistoricalTransitionCandidateDto[]
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}
