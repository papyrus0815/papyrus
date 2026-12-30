import { getApiConnection } from './client'
import type { PersonRelationshipTag } from './person-human-relationships'
import type { TreatyEventLinkType, TreatyParticipationType } from './treaty'

export type DetectedDocumentKind = 'TREATY' | 'LAW' | 'HISTORICAL_SOURCE' | 'MIXED'

export interface ParsedClauseNode {
  index: number
  clauseCode: string
  chapterTitle: string | null
  articleNumber: number | null
  paragraphNumber: number | null
  title: string | null
  content: string
  isSecret: boolean
  kind: 'PREAMBLE' | 'ARTICLE' | 'PARAGRAPH' | 'SECTION' | 'SECRET_PROTOCOL'
}

export interface ParsedTableCandidate {
  index: number
  headers: string[]
  rows: string[][]
  rawText: string
}

export interface ParsedFootnoteCandidate {
  marker: string
  locator: string | null
  quote: string
}

export interface DocumentParseResponse {
  documentTitle: string
  detectedKind: DetectedDocumentKind
  charCount: number
  containsSecretClause: boolean
  promptInjectionDetected: boolean
  clauses: ParsedClauseNode[]
  tables: ParsedTableCandidate[]
  footnotes: ParsedFootnoteCandidate[]
  contextualChunks: Array<{
    chunkIndex: number
    contextHeader: string
    text: string
    isSecret: boolean
    locator: string | null
  }>
  piiSummary: {
    redactedCount: number
    categories: string[]
    maskedPreview: string
  }
  parseLatencyMs: number
}

export interface StructuredDateDraft {
  era: 'BC' | 'AD'
  year: number
  month: number | null
  day: number | null
}

export interface ExtractedEventDraft {
  title: string
  domain: string
  eventType: string | null
  summary: string
  location: string | null
  start: StructuredDateDraft | null
  end: StructuredDateDraft | null
  sections: Array<{ title: string; content: string; order: number }>
  participantCountries: Array<{
    name: string
    role: string
    matchedCountryId: string | null
    matchedHistoricalCountryId: string | null
  }>
  participantPersons: Array<{
    name: string
    role: string
    matchedPersonId: string | null
  }>
}

export interface ExtractedTreatyDraft {
  name: string
  alias: string | null
  treatyType: string
  signDateIso: string | null
  effectiveDateIso: string | null
  expiryDateIso: string | null
  violationDateIso: string | null
  violationReason: string | null
  location: string | null
  summary: string | null
  signatories: Array<{
    countryName: string
    personName: string | null
    role: string | null
    matchedCountryId: string | null
    matchedHistoricalCountryId: string | null
    matchedPersonId: string | null
  }>
  terms: Array<{
    order: number
    clauseCode: string
    title: string | null
    content: string
    isSecret: boolean
  }>
}

export interface ExtractedLawDraft {
  name: string
  articleNumber: number | null
  paragraphNumber: number | null
  summary: string
  startDateIso: string | null
  endDateIso: string | null
  yeas: number | null
  nays: number | null
  abstentions: number | null
}

export interface ExtractedObservationDraft {
  metricKey: string
  metricLabel: string
  value: string | null
  low: string | null
  high: string | null
  approx: boolean
  atLeast: boolean
  qualifier: string | null
  estimateRole: 'PREFERRED' | 'ALTERNATIVE' | 'DISPUTED' | null
  method: 'COUNTED' | 'ESTIMATED' | 'EXTRAPOLATED' | 'OFFICIAL_CLAIM' | null
  quote: string | null
  locator: string | null
}

export interface ExtractedSourceDraft {
  kind: string
  title: string
  authors: string | null
  publisher: string | null
  publishedYear: number | null
  tier: 'PRIMARY' | 'SECONDARY' | 'TERTIARY'
  perspective: string | null
  url: string | null
}

export interface EntityMatchCandidate {
  mention: string
  entityKind: string
  matchedId: string | null
  matchedName: string | null
  subtitle: string | null
  confidence: number
}

export interface ConsistencyWarningItem {
  severity: 'ERROR' | 'WARNING' | 'INFO'
  code: string
  subject: string
  message: string
  evidenceDetail: string
}

export interface AgentToolStepView {
  step: number
  toolName: string
  inputSummary: string
  outputSummary: string
  durationMs: number
}

export interface DraftExtractResponse {
  parseResult: DocumentParseResponse
  routeKind: 'GEMINI_CLOUD' | 'LOCAL_CONFIDENTIAL_LLM' | 'DETERMINISTIC_GUARD'
  modelName: string
  requestedModel?: string | null
  fallbackNotice?: string | null
  externalCallBlocked: boolean
  selfCorrectionRetries: number
  validationErrorsResolved: string[]
  source: ExtractedSourceDraft
  event: ExtractedEventDraft
  treaty: ExtractedTreatyDraft | null
  laws: ExtractedLawDraft[]
  observations: ExtractedObservationDraft[]
  entityMatches: EntityMatchCandidate[]
  consistencyWarnings: ConsistencyWarningItem[]
  agentSteps: AgentToolStepView[]
  telemetryPreview: {
    extractedFieldCount: number
    aiProcessingMs: number
    estimatedManualMs: number
    projectedTimeSavedRatio: number
  }
}

export interface CommitDraftInput {
  documentTitle: string
  documentKind: DetectedDocumentKind
  documentCharCount: number
  parsedClauseCount: number
  extractedFieldCount: number
  acceptedFieldCount: number
  selfCorrectionRetries: number
  consistencyWarningsCount: number
  aiProcessingMs: number
  humanReviewMs: number
  includeEvent: boolean
  includeTreaty: boolean
  includeLaws: boolean
  includeObservations: boolean
  source: ExtractedSourceDraft
  event: ExtractedEventDraft
  treaty: ExtractedTreatyDraft | null
  laws: ExtractedLawDraft[]
  observations: ExtractedObservationDraft[]
}

export interface CommitDraftResponse {
  committedEventId: string | null
  committedTreatyId: string | null
  committedLawIds: string[]
  committedSourceId: string
  createdObservationCount: number
  createdCitationCount: number
  indexedVectorCount: number
  telemetry: {
    id: string
    aiProcessingMs: number
    humanReviewMs: number
    totalActualMs: number
    estimatedManualMs: number
    timeSavedRatio: number
    acceptanceRate: number
  }
}

export interface RagCitationItem {
  refKey: string
  chunkId: string
  docKind: 'EVENT_SECTION' | 'TREATY_TERM' | 'LAW_ARTICLE' | 'CITATION_QUOTE' | 'OBSERVATION_METRIC'
  subjectId: string
  title: string
  locator: string | null
  snippet: string
  sourceTier: 'PRIMARY' | 'SECONDARY' | 'TERTIARY' | null
  isSecret: boolean
  yearLabel: string | null
  score: number
  denseScore: number
  sparseScore: number
}

export interface RagQueryResponse {
  answer: string
  routeKind: 'GEMINI_CLOUD' | 'LOCAL_CONFIDENTIAL_LLM' | 'DETERMINISTIC_GUARD'
  modelName: string
  requestedModel?: string | null
  fallbackNotice?: string | null
  externalCallBlocked: boolean
  temporalCutoffApplied: string | null
  aclScopeSummary: string
  piiRedactedCount: number
  citations: RagCitationItem[]
  disputedMetrics: Array<{
    eventTitle: string
    metricName: string
    preferredValue: string | null
    disputedOrAltValues: string[]
    qualifierNote: string | null
  }>
  graphConnections: Array<{
    fromLabel: string
    relationLabel: string
    toLabel: string
    toKind: string
    toId: string
  }>
  latencyMs: number
}

export interface AgentReviewResponse {
  summaryReport: string
  routeKind: string
  modelName: string
  requestedModel?: string | null
  fallbackNotice?: string | null
  steps: AgentToolStepView[]
  warnings: ConsistencyWarningItem[]
  notificationCreated: boolean
  webhookDispatched: boolean
  latencyMs: number
}

export interface AiModelOption {
  id: string
  label: string
  series: 'GEMINI_4' | 'GEMINI_3'
  tierHint: 'FREE_AVAILABLE' | 'PAID_ONLY'
  speedLabel: string
  description: string
}

export interface AiSystemStatus {
  geminiConfigured: boolean
  geminiModel: string
  availableModels?: AiModelOption[]
  embeddingModel: string
  confidentialLocalLlmConfigured: boolean
  qdrantConnected: boolean
  qdrantUrl: string
  indexedChunkCount: number
  indexedBreakdown: Record<string, number>
  dbCounts: {
    events: number
    eventSections: number
    treaties: number
    treatyTerms: number
    laws: number
    sources: number
    citations: number
    observations: number
  }
  telemetrySummary: {
    totalRuns: number
    avgTimeSavedRatio: number
    avgAcceptanceRate: number
    totalMinutesSaved: number
  }
}

export interface BenchmarkRunResponse {
  id: string
  suiteName: string
  sampleSize: number
  configs: Array<{
    version: 'v0' | 'v1' | 'v2' | 'v3'
    label: string
    description: string
    recallAt5: number
    mrr: number
    citationPrecision: number
    avgLatencyMs: number
  }>
  schemaValidation: {
    initialPassRate: number
    afterSelfCorrectionPassRate: number
    sampleTested: number
  }
  sampleQueries: Array<{
    query: string
    expectedTitle: string
    v0Rank: number | null
    v1Rank: number | null
    v2Rank: number | null
    v3Rank: number | null
  }>
  createdAt: string
}

export interface AuditLogItem {
  id: string
  operation: string
  routeKind: string
  modelName: string
  containsSecretClause: boolean
  externalCallBlocked: boolean
  piiRedactedCount: number
  piiCategories: string[]
  promptInjectionDetected: boolean
  promptSha256: string
  latencyMs: number
  note: string | null
  createdAt: string
}

async function failure(res: Response): Promise<Error> {
  const text = await res.text()
  try {
    const parsed = JSON.parse(text) as {
      message?: unknown
      error?: { message?: unknown }
    }
    const message = parsed.error?.message ?? parsed.message
    if (typeof message === 'string') return new Error(message)
    if (Array.isArray(message)) return new Error(message.join(', '))
  } catch {
    // non-json error body
  }
  return new Error(text || `AI 요청 실패 (${res.status})`)
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const conn = getApiConnection()
  const fetchImpl = conn.fetch ?? fetch
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer =
    controller != null
      ? globalThis.setTimeout(() => controller.abort(), 75_000)
      : null
  try {
    const res = await fetchImpl(`${conn.host}${path}`, {
      method,
      headers: {
        ...conn.headers,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      } as HeadersInit,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!res.ok) throw await failure(res)
    if (res.status === 204) return undefined as T
    const data = (await res.json()) as { data?: T } & T
    return (data?.data ?? data) as T
  } catch (err) {
    if (controller?.signal.aborted) {
      throw new Error(
        'AI 서버 응답 시간이 초과되었습니다(75초). 상단 모델 선택에서 빠른 모델(Gemini 3 Flash)로 전환 후 다시 시도해 주세요.',
      )
    }
    throw err
  } finally {
    if (timer != null) globalThis.clearTimeout(timer)
  }
}

export const getAiSystemStatus = () =>
  request<AiSystemStatus>('GET', '/ai/status')

export const syncAiVectors = (useCloudEmbedding = false) =>
  request<{
    qdrantConnected: boolean
    storageBackend: string
    indexedTotal: number
    breakdown: Record<string, number>
    durationMs: number
  }>('POST', '/ai/index/sync', { useCloudEmbedding })

export const syncAiVectorsIncremental = (targets: {
  eventIds?: string[]
  treatyIds?: string[]
  lawIds?: string[]
  sourceIds?: string[]
}) =>
  request<{
    qdrantConnected: boolean
    storageBackend: string
    indexedTotal: number
    breakdown: Record<string, number>
    durationMs: number
  }>('POST', '/ai/index/sync-incremental', targets)

export const extractAiDraft = (input: {
  title?: string
  rawText?: string
  sourceUrl?: string
  pdfBase64?: string
  forceSecret?: boolean
  notifyInternalChannel?: boolean
  preferredModel?: string
}) => request<DraftExtractResponse>('POST', '/ai/extract-draft', input)

export const commitAiDraft = (input: CommitDraftInput) =>
  request<CommitDraftResponse>('POST', '/ai/commit-draft', input)

export const queryAiRag = (input: {
  question: string
  cutoffEra?: 'BC' | 'AD' | null
  cutoffYear?: number | null
  includeSecretClauses?: boolean
  domainFilter?: string | null
  topK?: number
  preferredModel?: string
}) => request<RagQueryResponse>('POST', '/ai/rag/query', input)

export const runAiAgentReview = (input: {
  instruction: string
  targetEventId?: string
  targetTreatyId?: string
  sendInternalAlert?: boolean
  preferredModel?: string
}) => request<AgentReviewResponse>('POST', '/ai/agent/review', input)

export const runAiBenchmark = (sampleLimit = 28) =>
  request<BenchmarkRunResponse>('POST', '/ai/benchmark/run', { sampleLimit })

export const getLatestAiBenchmark = () =>
  request<BenchmarkRunResponse | null>('GET', '/ai/benchmark/latest')

export const listAiAuditLogs = (limit = 30) =>
  request<AuditLogItem[]>('GET', `/ai/audit-logs?limit=${limit}`)

import {
  PREFERRED_AI_MODEL_STORAGE_KEY,
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

export {
  PREFERRED_AI_MODEL_STORAGE_KEY,
  getSavedPreferredAiModel,
  savePreferredAiModel,
}

export type EventFormAssistSideSlot = 'A' | 'B' | 'C' | 'D'

export interface EventFormAssistParticipant {
  name: string
  role:
    | 'INITIATOR'
    | 'TARGET'
    | 'PARTICIPANT'
    | 'ALLY'
    | 'ADVERSARY'
    | 'MEDIATOR'
    | 'OBSERVER'
    | 'VICTIM'
    | 'BENEFICIARY'
    | 'FOUNDED'
    | 'DISSOLVED'
    | 'OTHER'
  roleDescription: string | null
  side?: EventFormAssistSideSlot | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  /** 못 맞춘 참여국일 때만 — 이미 등록된 나라일 수 있는 후보(최대 3개) */
  possibleMatches?: EventFormAssistPossibleCountryMatch[]
}

/** 못 맞춘 참여국과 표기만 비슷한 기존 나라 */
export interface EventFormAssistPossibleCountryMatch {
  id: string
  name: string
  isHistorical: boolean
  /** 역사 국가 존속 기간('833–906') */
  periodLabel: string | null
}

export interface EventFormAssistSides {
  sideAName: string | null
  sideBName: string | null
  sideCName?: string | null
  sideDName?: string | null
  sideAOutcome: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideBOutcome: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideCOutcome?: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideDOutcome?: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
}

export interface EventFormAssistPerson {
  personId: string
  name: string
  role: string | null
  note?: string | null
  side: EventFormAssistSideSlot | null
  isPowerHolder: boolean
  countryId: string | null
  historicalCountryId: string | null
}

export type EventFormAssistTreaty =
  | { mode: 'none' }
  | { mode: 'link'; treatyId: string; treatyName: string }
  | { mode: 'create'; name: string; summary?: string | null }

export interface EventFormAssistOrganization {
  id: string
  name: string
  role:
    | 'PRINCIPAL'
    | 'FOUNDED'
    | 'DISSOLVED'
    | 'ACQUIRER'
    | 'ACQUIRED'
    | 'PARTICIPANT'
    | 'CONTRACTOR'
    | 'BENEFICIARY'
    | 'VICTIM'
    | 'OTHER'
  side: EventFormAssistSideSlot | null
  isPoliticalParty: boolean
}

/** DB에서 못 찾은 조직·정당·기업 — 표기만 비슷한 기존 조직이 있으면 함께 */
export interface EventFormAssistUnmatchedOrganization {
  name: string
  role: EventFormAssistOrganization['role']
  side: EventFormAssistSideSlot | null
  kindHint?: 'ORGANIZATION' | 'POLITICAL_PARTY' | 'COMPANY'
  possibleMatches: Array<{
    id: string
    name: string
    isPoliticalParty: boolean
  }>
}

export type AssistMilitaryUnitType =
  | 'SUPREME_COMMAND'
  | 'GENERAL_STAFF'
  | 'SERVICE_HQ'
  | 'THEATER'
  | 'ARMY_GROUP'
  | 'FRONT'
  | 'MILITARY_DISTRICT'
  | 'FIELD_ARMY'
  | 'CORPS'
  | 'DIVISION'
  | 'BRIGADE'
  | 'REGIMENT'
  | 'BATTALION'
  | 'COMPANY'
  | 'PLATOON'
  | 'SQUAD'
  | 'FLEET'
  | 'SQUADRON'
  | 'AIR_FLEET'
  | 'AIR_CORPS'
  | 'WING'
  | 'SPECIAL_FORCES'
  | 'DETACHMENT'
  | 'OTHER'

export type AssistMilitaryBranch =
  | 'ARMY'
  | 'NAVY'
  | 'AIR_FORCE'
  | 'MARINE_CORPS'
  | 'COAST_GUARD'
  | 'SPACE_FORCE'
  | 'JOINT'
  | 'OTHER'

export type AssistSideUnitRole =
  | 'MAIN_EFFORT'
  | 'SUPPORTING'
  | 'RESERVE'
  | 'DEFENSE'
  | 'OTHER'

export interface EventFormAssistMilitaryUnit {
  militaryUnitId: string
  name: string
  unitType: AssistMilitaryUnitType | null
  branch: AssistMilitaryBranch | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  side: EventFormAssistSideSlot | null
  role: AssistSideUnitRole | null
  note: string | null
}

export interface EventFormAssistPossibleMilitaryUnitMatch {
  militaryUnitId: string
  name: string
  unitType: AssistMilitaryUnitType | null
  branch: AssistMilitaryBranch | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
}

export interface EventFormAssistUnmatchedMilitaryUnit {
  name: string
  originalName: string | null
  abbreviation: string | null
  unitType: AssistMilitaryUnitType | null
  branch: AssistMilitaryBranch | null
  side: EventFormAssistSideSlot | null
  role: AssistSideUnitRole | null
  note: string | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  countryName: string | null
  possibleMatches: EventFormAssistPossibleMilitaryUnitMatch[]
}

export interface EventFormAssistRelatedEvent {
  relatedEventId: string
  title: string
  dateLabel?: string
  startYear: number | null
  relationType:
    | 'LED_TO'
    | 'INFLUENCED'
    | 'RESPONSE_TO'
    | 'CONCURRENT'
    | 'RELATED'
  direction: 'incoming' | 'outgoing'
  description: string
}

export interface EventFormAssistUnmatchedRelatedEvent {
  title: string
  relationType: EventFormAssistRelatedEvent['relationType']
  direction: EventFormAssistRelatedEvent['direction']
  description: string
  possibleMatches?: Array<{
    id: string
    title: string
    dateLabel?: string
  }>
}

/** 미등록 후보와 표기만 비슷한 기존 인물 — 같은 사람인지 사용자가 고른다 */
export interface EventFormAssistPossiblePersonMatch {
  personId: string
  name: string
  originalName: string | null
  /** '875–915' 같은 생몰(활동) 표시 */
  lifeLabel: string | null
  countryId: string | null
  historicalCountryId: string | null
}

export interface EventFormAssistUnmatchedPerson {
  name: string
  /** AI가 준 원어(라틴 문자) 이름 */
  originalName?: string | null
  role: string | null
  note?: string | null
  side: EventFormAssistSideSlot | null
  isPowerHolder: boolean
  /** 이미 등록된 인물일 수 있는 후보(최대 3명) */
  possibleMatches?: EventFormAssistPossiblePersonMatch[]
}

export interface EventFormAssistResponse {
  title: string
  subtitle: string | null
  originalTitle?: string | null
  domain: string
  eventType: string | null
  kind: 'SINGLE' | 'COLLECTION'
  startDate: string | null
  startDatePrecision: 'year' | 'month' | 'day'
  endDate: string | null
  endDatePrecision: 'year' | 'month' | 'day'
  location: string | null
  locationLatitude?: number | null
  locationLongitude?: number | null
  locationNote?: string | null
  description: string
  keywords: string[]
  participants: EventFormAssistParticipant[]
  sides?: EventFormAssistSides
  persons?: EventFormAssistPerson[]
  unmatchedPersons?: EventFormAssistUnmatchedPerson[]
  treaty?: EventFormAssistTreaty
  organizations?: EventFormAssistOrganization[]
  unmatchedOrganizations?: EventFormAssistUnmatchedOrganization[]
  militaryUnits?: EventFormAssistMilitaryUnit[]
  unmatchedMilitaryUnits?: EventFormAssistUnmatchedMilitaryUnit[]
  election?: { id: string; name: string } | null
  parentEvent?: { id: string; title: string } | null
  relatedEvents?: EventFormAssistRelatedEvent[]
  unmatchedRelatedEvents?: EventFormAssistUnmatchedRelatedEvent[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export const assistEventForm = (input: {
  promptOrText: string
  scope?: 'basic' | 'full'
  currentTitle?: string
  currentDomain?: string
  currentEventType?: string | null
  parentEventContext?: {
    id?: string
    title: string
    dateLabel?: string | null
  } | null
  participantHints?: string[]
  seriesContext?: {
    title: string
    edition?: number | null
    editionLabel?: string | null
  } | null
  preferredModel?: string
}) =>
  request<EventFormAssistResponse>('POST', '/ai/assist/event-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface LawFormAssistResponse {
  name: string
  matchedLawTypeId: string | null
  suggestedLawTypeName: string | null
  matchedHistoricalCountryId: string | null
  startDate: string | null
  endDate: string | null
  articleNumber: number | null
  paragraphNumber: number | null
  yeas: number | null
  nays: number | null
  abstentions: number | null
  summary: string
  note: string | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export const assistLawForm = (input: {
  promptOrText: string
  currentName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  availableLawTypes?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{ id: string; name: string }>
  preferredModel?: string
}) =>
  request<LawFormAssistResponse>('POST', '/ai/assist/law-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface CountryLawReferenceItem {
  refKey: string
  lawId: string
  name: string
  lawTypeName: string | null
  historicalCountryName: string | null
  clauseLabel: string | null
  dateLabel: string | null
  summarySnippet: string
  score: number
}

export interface CountryLawQaResponse {
  answer: string
  referencedLaws: CountryLawReferenceItem[]
  effectiveYearApplied: number | null
  totalCandidateCount: number
  piiRedactedCount: number
  containsSecretClause?: boolean
  externalCallBlocked?: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export const queryCountryLawQa = (input: {
  question: string
  countryId?: string | null
  historicalCountryId?: string | null
  effectiveYear?: number | null
  lawTypeId?: string | null
  preferredModel?: string
}) =>
  request<CountryLawQaResponse>('POST', '/ai/laws/country-qa', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface LawBatchDraftItem {
  tempId: string
  name: string
  matchedLawTypeId: string | null
  suggestedLawTypeName: string | null
  matchedHistoricalCountryId: string | null
  articleNumber: number | null
  paragraphNumber: number | null
  startDate: string | null
  endDate: string | null
  summary: string
  note: string | null
  isSecret: boolean
}

export interface LawBatchParseResponse {
  detectedTitle: string
  items: LawBatchDraftItem[]
  piiRedactedCount: number
  containsSecretClause: boolean
  externalCallBlocked: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export const parseStatuteBatch = (input: {
  rawText: string
  defaultLawName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  availableLawTypes?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{ id: string; name: string }>
  forceLocalOnly?: boolean
  preferredModel?: string
}) =>
  request<LawBatchParseResponse>('POST', '/ai/laws/parse-batch', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface EventNarrativeSectionDraft {
  title: string
  contentHtml: string
}

export interface EventNarrativeGroundedRef {
  refKey: string
  title: string
  locator: string | null
  docKind: string
}

export interface EventNarrativeAssistResponse {
  targetKind: 'background' | 'narrative' | 'aftermath'
  leadSummaryHtml: string
  sections: EventNarrativeSectionDraft[]
  groundedRefs?: EventNarrativeGroundedRef[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export const assistEventNarrative = (input: {
  eventId: string
  targetKind?: 'background' | 'narrative' | 'aftermath'
  focusPrompt?: string
  preferredModel?: string
  /** 작성 양식 — prose(산문, 기본) | outline(요약 문단 + '항목: 내용' 목록) */
  format?: 'prose' | 'outline'
}) =>
  request<EventNarrativeAssistResponse>('POST', '/ai/assist/event-narrative', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

/** 인물 상세 '전기' AI — write = 전기 전체를 새로, enrich = 기존 단락에 없는 측면만 */
export type PersonBiographyAssistMode = 'write' | 'enrich'

export interface PersonBiographyDraftSection {
  title: string
  /** 문단 HTML(<p>…</p>) */
  contentHtml: string
  sectionType: 'life' | 'achievement' | 'evaluation' | 'anecdote' | 'narrative'
}

export interface PersonBiographyAssistResponse {
  mode: PersonBiographyAssistMode
  sections: PersonBiographyDraftSection[]
  modelName: string
  fallbackNotice?: string | null
  /** 단락을 못 받았을 때 그 까닭 */
  errorDetail?: string | null
  latencyMs: number
}

export const assistPersonBiography = (input: {
  personId: string
  mode: PersonBiographyAssistMode
  focusPrompt?: string
  preferredModel?: string
}) =>
  request<PersonBiographyAssistResponse>('POST', '/ai/assist/person-biography', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface TreatyTermDraftItem {
  tempId: string
  order: number
  title: string
  content: string
  isSecret: boolean
}

export interface TreatyBatchParseResponse {
  detectedTitle: string
  suggestedSummary: string | null
  items: TreatyTermDraftItem[]
  piiRedactedCount: number
  containsSecretClause: boolean
  externalCallBlocked: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export const parseTreatyTermsBatch = (input: {
  rawText: string
  treatyName?: string
  forceLocalOnly?: boolean
  preferredModel?: string
}) =>
  request<TreatyBatchParseResponse>('POST', '/ai/treaties/parse-terms', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface EventNarrativeQaHistoryTurn {
  question: string
  answer: string
}

export interface EventNarrativeQaResponse {
  targetKind: 'background' | 'narrative' | 'aftermath'
  answer: string
  upgradedParagraph: {
    title: string
    contentHtml: string
  }
  appendDraft: {
    title: string
    contentHtml: string
  }
  followUpSuggestions: string[]
  groundedRefs: EventNarrativeGroundedRef[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export const askEventNarrativeQa = (input: {
  eventId: string
  targetKind?: 'background' | 'narrative' | 'aftermath'
  question: string
  selectedExcerpt?: string | null
  targetSectionIndex?: number | null
  paragraphTitle?: string | null
  paragraphContentHtml?: string | null
  currentLeadHtml?: string | null
  currentSections?: Array<{ title: string; contentHtml: string }>
  history?: EventNarrativeQaHistoryTurn[]
  preferredModel?: string
}) =>
  request<EventNarrativeQaResponse>('POST', '/ai/assist/event-narrative-qa', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface PersonFormAssistDate {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
  isUnknown: boolean
  isApproximate: boolean
}

export interface PersonFormAssistPlace {
  modernName: string | null
  historicalLabel: string | null
  latitude: number | null
  longitude: number | null
  modernAddress: string | null
  matchedPlaceId: string | null
  matchedCityId: string | null
  matchedAdminDivisionId: string | null
}

export interface PersonFormAssistNickname {
  nickname: string
  type: string
  reason: string | null
}

export interface PersonFormAssistAffiliation {
  affiliationType:
    | 'BIRTH_PLACE'
    | 'DEATH_PLACE'
    | 'CITIZENSHIP'
    | 'PRIMARY_RESIDENCE'
    | 'SERVED'
    | 'EXILE'
    | 'OTHER'
  countryName: string
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  startDate: string | null
  endDate: string | null
  note: string | null
}

export interface PersonFormAssistFamilyMember {
  personId: string
  name: string
  surname: string | null
  gender: string | null
  birthEra: 'BC' | 'AD' | null
  birthYear: number | null
  deathEra: 'BC' | 'AD' | null
  deathYear: number | null
  dynastyId: string | null
  countryId: string | null
  historicalCountryId: string | null
}

export interface PersonFormAssistSpouse {
  person: PersonFormAssistFamilyMember
  marriageStart: {
    era: 'BC' | 'AD'
    year: number
    month: number | null
    day: number | null
  } | null
  marriageEnd: {
    era: 'BC' | 'AD'
    year: number
    month: number | null
    day: number | null
  } | null
  marriageRank: string | null
  marriageEndReason: string | null
  note: string | null
}

export interface PersonFormAssistResponse {
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: 'korean' | 'western' | null
  originalName: string | null
  surnameMeaning: string | null
  nameMeaning: string | null
  middleNameMeaning: string | null
  gender: 'MALE' | 'FEMALE' | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  suggestedCountryName: string | null
  matchedDynastyId: string | null
  matchedDynastyName: string | null
  suggestedDynastyName: string | null
  matchedReligionId: string | null
  matchedReligionName: string | null
  suggestedReligionName: string | null
  birth: PersonFormAssistDate
  birthNote: string | null
  isAlive: boolean
  death: PersonFormAssistDate
  deathType:
    | 'NATURAL'
    | 'ILLNESS'
    | 'ASSASSINATION'
    | 'EXECUTION'
    | 'BATTLE'
    | 'ACCIDENT'
    | 'SUICIDE'
    | 'UNKNOWN'
    | 'OTHER'
    | null
  deathCause: string | null
  deathNote: string | null
  floruitEra: 'BC' | 'AD' | null
  floruitStartYear: number | null
  floruitEndYear: number | null
  birthPlace: PersonFormAssistPlace | null
  deathPlace: PersonFormAssistPlace | null
  burialPlace: PersonFormAssistPlace | null
  burialNote: string | null
  nicknames: PersonFormAssistNickname[]
  countryAffiliations: PersonFormAssistAffiliation[]
  /** 재위·재임 후보(최대 3) — 인물 저장 뒤 재임 기록으로 등록. 예전 서버 응답엔 없을 수 있다 */
  tenures?: PersonFormAssistTenure[]
  /** 인간관계 후보(최대 5, 가족 제외) — 인물을 저장한 뒤 등록 4단계에서 확인·조정해 등록한다 */
  relationships?: PersonFormAssistRelationship[]
  father: PersonFormAssistFamilyMember | null
  mother: PersonFormAssistFamilyMember | null
  suggestedFatherName?: string | null
  suggestedMotherName?: string | null
  adoptiveFather: PersonFormAssistFamilyMember | null
  adoptiveMother: PersonFormAssistFamilyMember | null
  spouses: PersonFormAssistSpouse[]
  illegitimate: boolean
  birthOrder: number | null
  genderBirthOrder: number | null
  influence: number | null
  biography: string | null
  sections: Array<{ title: string; content: string }>
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export const assistPersonForm = (input: {
  promptOrText: string
  currentName?: string
  currentSurname?: string
  countryId?: string | null
  historicalCountryId?: string | null
  excludePersonId?: string | null
  preferredModel?: string
  /** 누구인지 가려내는 단서(관련 사건·관계) — 동명이인 구분에만 쓰이고 약력은 생애 전체로 쓰인다 */
  contextHint?: string | null
}) =>
  request<PersonFormAssistResponse>('POST', '/ai/assist/person-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface TenureFormAssistDate {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
}

export interface TenureFormAssistPositionDefinition {
  id: string
  title: string
  titleEn: string | null
  positionType: string
  isMonarchical: boolean
  isGeneric: boolean
}

/**
 * 인물 초안의 재위·재임 후보 — 서버가 재임 도우미와 같은 매칭으로 직위 정의·국가를 맞춘 값.
 * 직위 정의·국가·시작 연도가 다 있으면 그대로 재임 기록을 만들 수 있다(person-ai-draft.ts).
 */
export interface PersonFormAssistRelationshipDate {
  era: 'BC' | 'AD'
  year: number
  month: number | null
  day: number | null
}

/**
 * 인물 초안의 인간관계 후보 한 건. 상대를 인물 DB에서 찾았으면 matchedPerson, 못 찾았으면 null('미등록').
 * AI는 태그·친밀도·사제 방향까지만 채운다 — 신뢰도·권력·격식은 사람이 조정한다.
 */
export interface PersonFormAssistRelationship {
  /** 모델이 쓴 상대 이름 */
  personName: string
  matchedPerson: PersonFormAssistFamilyMember | null
  relationshipType: 'MENTOR' | 'GENERAL'
  /** MENTOR 전용 — true면 등록 대상이 스승 */
  subjectIsMentor: boolean | null
  tags: PersonRelationshipTag[]
  /** 친밀도 -2..+2, 모르면 null */
  affinityLevel: number | null
  start: PersonFormAssistRelationshipDate | null
  end: PersonFormAssistRelationshipDate | null
  /** 관계의 근거 한두 문장 */
  note: string | null
}

export interface PersonFormAssistTenure {
  /** 모델이 쓴 직위명 — 정의에 못 맞췄을 때 그대로 보인다 */
  positionTitle: string
  positionType: TenureFormAssistResponse['positionType']
  isMonarchical: boolean
  matchedPositionDefinition: TenureFormAssistPositionDefinition | null
  /** 모델이 쓴 국가명 */
  countryName: string | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  regnalName: string | null
  ordinal: number | null
  dynastyOrdinal: number | null
  start: TenureFormAssistDate
  end: TenureFormAssistDate
  isOngoing: boolean
  appointmentMethod: TenureFormAssistResponse['appointmentMethod']
  endReason: TenureFormAssistResponse['endReason']
  note: string | null
}

export interface TenureFormAssistResponse {
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  suggestedCountryName: string | null
  affiliationTrack: 'HEAD' | 'DEPARTMENT' | 'MILITARY' | 'OTHER'
  isMonarchical: boolean
  matchedPositionDefinition: TenureFormAssistPositionDefinition | null
  positionType:
    | 'HEAD_OF_STATE'
    | 'HEAD_OF_GOVERNMENT'
    | 'DEPUTY_HEAD_OF_STATE'
    | 'HEIR_APPARENT'
    | 'REGENT'
    | 'CABINET_MINISTER'
    | 'VICE_MINISTER'
    | 'LEGISLATOR'
    | 'JUDICIARY'
    | 'LOCAL_GOVERNMENT'
    | 'SPECIAL_POSITION'
    | 'DIPLOMATIC_POST'
    | 'MILITARY_COMMANDER'
    | 'ROYAL_NOBLE_TITLE'
    | 'OTHER'
  customTitle: string | null
  customTitleEn: string | null
  rankTitle: string | null
  matchedDepartmentId: string | null
  matchedDepartmentName: string | null
  suggestedDepartmentName: string | null
  matchedMilitaryUnitId: string | null
  matchedMilitaryUnitName: string | null
  suggestedMilitaryUnitName: string | null
  matchedPartyId: string | null
  matchedPartyName: string | null
  matchedChamberId: string | null
  matchedChamberName: string | null
  matchedCabinetId: string | null
  matchedCabinetName: string | null
  matchedAccessionEvent: { id: string; title: string } | null
  start: TenureFormAssistDate
  end: TenureFormAssistDate
  isOngoing: boolean
  ordinal: number | null
  subTermNumber: number | null
  regnalName: string | null
  dynastyOrdinal: number | null
  appointmentMethod:
    | 'DIRECT_ELECTION'
    | 'INDIRECT_ELECTION'
    | 'APPOINTMENT'
    | 'HEREDITARY'
    | 'COUP'
    | 'PARLIAMENTARY_ELECTION'
    | 'CONQUEST'
    | 'RESTORATION'
    | 'ELECTIVE_MONARCHY'
    | 'TREATY'
    | 'OTHER'
    | null
  appointmentDetail: string | null
  endReason:
    | 'TERM_COMPLETED'
    | 'RESIGNATION'
    | 'ABDICATION'
    | 'SUCCESSION_TRANSFER'
    | 'REMOVAL'
    | 'IMPEACHMENT'
    | 'DEATH_IN_OFFICE'
    | 'OVERTHROWN'
    | 'WAR_DEFEAT'
    | 'STATE_DISSOLVED'
    | 'OTHER'
    | null
  endReasonDetail: string | null
  notes: string | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export const assistTenureForm = (input: {
  promptOrText: string
  personId?: string | null
  personName?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  monarchicalHint?: boolean | null
  preferredModel?: string
}) =>
  request<TenureFormAssistResponse>('POST', '/ai/assist/tenure-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface TreatyFormAssistParty {
  countryId: string | null
  historicalCountryId: string | null
  countryName: string
  isHistorical: boolean
  /** 서버가 DB 값으로 바꿔 담아 준다 — 그대로 저장 가능 */
  participationType: TreatyParticipationType
  role: string | null
  note: string | null
}

export interface TreatyFormAssistEventLink {
  eventId: string
  title: string
  yearLabel: string
  linkType: TreatyEventLinkType
  note: string | null
}

export interface TreatyFormAssistResponse {
  name: string
  alias: string | null
  treatyType:
    | 'PEACE'
    | 'ALLIANCE'
    | 'NON_AGGRESSION'
    | 'TRADE'
    | 'TERRITORIAL'
    | 'BORDER'
    | 'FRIENDSHIP'
    | 'DISARMAMENT'
    | 'MULTILATERAL'
    | 'SECRET'
    | 'OTHER'
  location: string | null
  signDate: string | null
  effectiveDate: string | null
  expiryDate: string | null
  violationDate: string | null
  violationReason: string | null
  summary: string
  parties: TreatyFormAssistParty[]
  relatedEvents: TreatyFormAssistEventLink[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export const assistTreatyForm = (input: {
  promptOrText: string
  currentName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  preferredModel?: string
}) =>
  request<TreatyFormAssistResponse>('POST', '/ai/assist/treaty-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export interface HistoricalCountryFormAssistResponse {
  name: string
  enName: string | null
  stateType: string
  entityKind: 'STATE' | 'REGIME' | 'PERIOD' | 'PEOPLE' | null
  start: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
  }
  end: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
  }
  isOngoing: boolean
  nameOrigin: string | null
  description: string | null
  history: string | null
  matchedModernCountries: Array<{ id: string; name: string }>
  matchedSuccessorHistoricalCountries: Array<{ id: string; name: string }>
  transitionEventType:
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
  /** 후임이 있을 때 전환 성격 — 모르면 null */
  transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  /** 상위국(종주국) — 존속 내내 '안에' 들어 있던 나라. 후신과 다르다(튀링겐 공국 → 상위국 프랑크 왕국) */
  matchedSuzerainHistoricalCountry?: { id: string; name: string } | null
  suzerainRole?: SuzerainMembershipRole | null
  /** 이미 등록된 유사·동일 역사국가 의심 항목 */
  duplicateOf?: { id: string; name: string } | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

/** 상위국과의 소속 관계 — HistoricalMembershipRole 중 상위국 지정에 쓰는 값 */
export type SuzerainMembershipRole =
  | 'VASSAL_STATE'
  | 'PROTECTORATE'
  | 'COLONY'
  | 'DOMINION'
  | 'CONFEDERATION_MEMBER'
  | 'FOEDERATUS'
  | 'PARTITION'
  | 'OTHER'

export const assistHistoricalCountryForm = (input: {
  promptOrText: string
  currentName?: string
  editingHistoricalCountryId?: string
  preferredModel?: string
}) =>
  request<HistoricalCountryFormAssistResponse>(
    'POST',
    '/ai/assist/historical-country-form',
    {
      ...input,
      preferredModel: input.preferredModel || getSavedPreferredAiModel(),
    },
  )

export interface DynastyFormAssistResponse {
  name: string
  description: string
  start: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
  }
  end: {
    era: 'BC' | 'AD'
    year: number | null
    month: number | null
    day: number | null
  }
  isOngoing: boolean
  startReason: string | null
  endReason: string | null
  originPlace: string | null
  founderText: string | null
  motto: string | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export interface EventOverviewAssistRequest {
  eventId?: string | null
  title?: string | null
  subtitle?: string | null
  domain?: string | null
  eventType?: string | null
  kind?: 'SINGLE' | 'COLLECTION' | null
  startDate?: string | null
  endDate?: string | null
  location?: string | null
  participantNames?: string[]
  sideNames?: string[]
  parentEventTitle?: string | null
  currentDescription?: string | null
  mode?: 'write' | 'polish'
  focusPrompt?: string | null
  preferredModel?: string
}

export interface EventOverviewAssistResponse {
  overview: string
  mode: 'write' | 'polish'
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export const assistEventOverview = (input: EventOverviewAssistRequest) =>
  request<EventOverviewAssistResponse>('POST', '/ai/assist/event-overview', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

export const assistDynastyForm = (input: {
  promptOrText: string
  currentName?: string
  preferredModel?: string
}) =>
  request<DynastyFormAssistResponse>('POST', '/ai/assist/dynasty-form', {
    ...input,
    preferredModel: input.preferredModel || getSavedPreferredAiModel(),
  })

