import type {
  EstimateMethod,
  EstimateRole,
  EventDomain,
  EventType,
  SourceKind,
  SourceTier,
} from '@prisma/client'

export type DetectedDocumentKind = 'TREATY' | 'LAW' | 'HISTORICAL_SOURCE' | 'MIXED'

export type PiiCategory =
  | 'RRN'
  | 'PHONE'
  | 'EMAIL'
  | 'FINANCIAL'
  | 'ADDRESS'
  | 'LIVING_PERSON'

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

export interface ContextualChunkItem {
  chunkIndex: number
  contextHeader: string
  text: string
  isSecret: boolean
  locator: string | null
}

export interface PiiRedactionSummary {
  redactedCount: number
  categories: PiiCategory[]
  maskedPreview: string
}

export interface DocumentParseRequestDto {
  title?: string
  rawText?: string
  sourceUrl?: string
  pdfBase64?: string
  forceSecret?: boolean
}

export interface DocumentParseResponseDto {
  documentTitle: string
  detectedKind: DetectedDocumentKind
  charCount: number
  containsSecretClause: boolean
  promptInjectionDetected: boolean
  clauses: ParsedClauseNode[]
  tables: ParsedTableCandidate[]
  footnotes: ParsedFootnoteCandidate[]
  contextualChunks: ContextualChunkItem[]
  piiSummary: PiiRedactionSummary
  parseLatencyMs: number
}

export interface StructuredDateDraft {
  era: 'BC' | 'AD'
  year: number
  month: number | null
  day: number | null
}

export interface EntityMatchCandidate {
  mention: string
  entityKind:
    | 'person'
    | 'country'
    | 'historicalCountry'
    | 'treaty'
    | 'law'
    | 'politicalParty'
    | 'organization'
  matchedId: string | null
  matchedName: string | null
  subtitle: string | null
  confidence: number
}

export interface ExtractedSectionDraft {
  title: string
  content: string
  order: number
}

export interface ExtractedEventDraft {
  title: string
  domain: EventDomain
  eventType: EventType | null
  summary: string
  location: string | null
  start: StructuredDateDraft | null
  end: StructuredDateDraft | null
  sections: ExtractedSectionDraft[]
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

export interface ExtractedTreatyTermDraft {
  order: number
  clauseCode: string
  title: string | null
  content: string
  isSecret: boolean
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
  terms: ExtractedTreatyTermDraft[]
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
  matchedCountryId?: string | null
  matchedHistoricalCountryId?: string | null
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
  estimateRole: EstimateRole | null
  method: EstimateMethod | null
  quote: string | null
  locator: string | null
}

export interface ExtractedSourceDraft {
  kind: SourceKind
  title: string
  authors: string | null
  publisher: string | null
  publishedYear: number | null
  tier: SourceTier
  perspective: string | null
  url: string | null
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

export interface DraftExtractRequestDto {
  title?: string
  rawText?: string
  sourceUrl?: string
  pdfBase64?: string
  forceSecret?: boolean
  notifyInternalChannel?: boolean
  preferredModel?: string
}

export interface DraftExtractResponseDto {
  parseResult: DocumentParseResponseDto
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

export interface CommitDraftRequestDto {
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

export interface CommitDraftResponseDto {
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

export interface RagQueryRequestDto {
  question: string
  cutoffEra?: 'BC' | 'AD' | null
  cutoffYear?: number | null
  includeSecretClauses?: boolean
  domainFilter?: string | null
  topK?: number
  preferredModel?: string
}

export interface RagCitationItem {
  refKey: string
  chunkId: string
  docKind: 'EVENT_SECTION' | 'TREATY_TERM' | 'LAW_ARTICLE' | 'CITATION_QUOTE' | 'OBSERVATION_METRIC'
  subjectId: string
  title: string
  locator: string | null
  snippet: string
  sourceTier: SourceTier | null
  isSecret: boolean
  yearLabel: string | null
  score: number
  denseScore: number
  sparseScore: number
}

export interface RagDisputedMetricRow {
  eventTitle: string
  metricName: string
  preferredValue: string | null
  disputedOrAltValues: string[]
  qualifierNote: string | null
}

export interface RagGraphEdgeSummary {
  fromLabel: string
  relationLabel: string
  toLabel: string
  toKind: string
  toId: string
}

export interface RagQueryResponseDto {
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
  disputedMetrics: RagDisputedMetricRow[]
  graphConnections: RagGraphEdgeSummary[]
  latencyMs: number
}

export interface AgentReviewRequestDto {
  instruction: string
  targetEventId?: string
  targetTreatyId?: string
  sendInternalAlert?: boolean
  preferredModel?: string
}

export interface AgentReviewResponseDto {
  summaryReport: string
  routeKind: 'GEMINI_CLOUD' | 'LOCAL_CONFIDENTIAL_LLM' | 'DETERMINISTIC_GUARD'
  modelName: string
  requestedModel?: string | null
  fallbackNotice?: string | null
  steps: AgentToolStepView[]
  warnings: ConsistencyWarningItem[]
  notificationCreated: boolean
  webhookDispatched: boolean
  latencyMs: number
}

export interface AiModelOptionDto {
  id: string
  label: string
  series: 'GEMINI_4' | 'GEMINI_3'
  tierHint: 'FREE_AVAILABLE' | 'PAID_ONLY'
  speedLabel: string
  description: string
}

export interface AiSystemStatusResponseDto {
  geminiConfigured: boolean
  geminiModel: string
  availableModels: AiModelOptionDto[]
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

export interface VectorSyncResponseDto {
  qdrantConnected: boolean
  storageBackend: 'QDRANT_HYBRID' | 'LOCAL_MEMORY_HYBRID'
  indexedTotal: number
  breakdown: Record<string, number>
  durationMs: number
}

export interface BenchmarkConfigMetric {
  version: 'v0' | 'v1' | 'v2' | 'v3'
  label: string
  description: string
  recallAt5: number
  mrr: number
  citationPrecision: number
  avgLatencyMs: number
}

export interface BenchmarkRunResponseDto {
  id: string
  suiteName: string
  sampleSize: number
  configs: BenchmarkConfigMetric[]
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

export interface AuditLogItemDto {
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

export type AssistParticipantRole =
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

export type EventFormAssistSideSlot = 'A' | 'B' | 'C' | 'D'

export interface EventFormAssistRequestDto {
  promptOrText: string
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
}

/** DB와 바로 맞지 않은 참여국과 표기만 비슷한 기존 국가 — 같은 나라인지 사용자가 고른다 */
export interface EventFormAssistPossibleCountryMatchDto {
  id: string
  name: string
  isHistorical: boolean
  /** 역사 국가 존속 기간('833–906') */
  periodLabel: string | null
}

export interface EventFormAssistParticipantDto {
  name: string
  role: AssistParticipantRole
  roleDescription: string | null
  side?: EventFormAssistSideSlot | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  /** 못 맞춘 참여국일 때만 — 이미 등록된 나라일 수 있는 후보(최대 3개) */
  possibleMatches?: EventFormAssistPossibleCountryMatchDto[]
}

export interface EventFormAssistSidesDto {
  sideAName: string | null
  sideBName: string | null
  sideCName?: string | null
  sideDName?: string | null
  sideAOutcome: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideBOutcome: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideCOutcome?: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
  sideDOutcome?: 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null
}

export interface EventFormAssistPersonDto {
  personId: string
  name: string
  role: string | null
  /** 사건에서의 구체적 행적·경위 서술(1~2문장) — 사건 상세 및 인물 연보에 수록 */
  note?: string | null
  side: EventFormAssistSideSlot | null
  isPowerHolder: boolean
  countryId: string | null
  historicalCountryId: string | null
}

export type EventFormAssistTreatyDto =
  | { mode: 'none' }
  | { mode: 'link'; treatyId: string; treatyName: string }
  | { mode: 'create'; name: string; summary?: string | null }

export interface EventFormAssistOrgDto {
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

export interface EventFormAssistParentEventDto {
  id: string
  title: string
}

export interface EventFormAssistRelatedEventDto {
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

export interface EventFormAssistUnmatchedRelatedEventDto {
  title: string
  relationType: EventFormAssistRelatedEventDto['relationType']
  direction: EventFormAssistRelatedEventDto['direction']
  description: string
  possibleMatches?: Array<{
    id: string
    title: string
    dateLabel?: string
  }>
}

/** 미등록 후보와 표기만 비슷한 기존 인물 — 같은 사람인지 사용자가 고른다 */
export interface EventFormAssistPossiblePersonMatchDto {
  personId: string
  name: string
  originalName: string | null
  /** '875–915' 같은 생몰(활동) 표시 */
  lifeLabel: string | null
  countryId: string | null
  historicalCountryId: string | null
}

/** DB에서 못 찾은 조직·정당·기업 — 표기만 비슷한 기존 조직이 있으면 함께 */
export interface EventFormAssistUnmatchedOrgDto {
  name: string
  role: EventFormAssistOrgDto['role']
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

/** DB 정본 군부대·사령부(MilitaryUnit)와 매칭된 참전 부대 */
export interface EventFormAssistMilitaryUnitDto {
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

/** 미등록 군부대 후보와 표기만 비슷한 기존 군부대 */
export interface EventFormAssistPossibleMilitaryUnitMatchDto {
  militaryUnitId: string
  name: string
  unitType: AssistMilitaryUnitType | null
  branch: AssistMilitaryBranch | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
}

/** DB에서 못 찾은 군부대·사령부 — 조직(Organization)과 분리해 군부대 정본으로 안내·생성 */
export interface EventFormAssistUnmatchedMilitaryUnitDto {
  /** 나라 접두어를 뗀 정본 부대·사령부명 (예: '흑해 함대', '루프트바페') */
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
  possibleMatches: EventFormAssistPossibleMilitaryUnitMatchDto[]
}

export interface EventFormAssistUnmatchedPersonDto {
  name: string
  /** AI가 준 원어(라틴 문자) 이름 */
  originalName?: string | null
  role: string | null
  /** 사건에서의 구체적 행적·경위 서술(1~2문장) */
  note?: string | null
  side: EventFormAssistSideSlot | null
  isPowerHolder: boolean
  /** 이미 등록된 인물일 수 있는 후보(최대 3명) — 비어 있으면 새 인물로 보인다 */
  possibleMatches?: EventFormAssistPossiblePersonMatchDto[]
}

export interface EventFormAssistResponseDto {
  title: string
  subtitle: string | null
  originalTitle?: string | null
  domain: EventDomain
  eventType: EventType | null
  kind: 'SINGLE' | 'COLLECTION'
  startDate: string | null
  startDatePrecision: 'year' | 'month' | 'day'
  endDate: string | null
  endDatePrecision: 'year' | 'month' | 'day'
  location: string | null
  locationLatitude: number | null
  locationLongitude: number | null
  locationNote: string | null
  description: string
  keywords: string[]
  participants: EventFormAssistParticipantDto[]
  sides: EventFormAssistSidesDto
  persons: EventFormAssistPersonDto[]
  unmatchedPersons?: EventFormAssistUnmatchedPersonDto[]
  treaty: EventFormAssistTreatyDto
  organizations: EventFormAssistOrgDto[]
  /** DB에서 못 찾은 조직·정당·기업 */
  unmatchedOrganizations?: EventFormAssistUnmatchedOrgDto[]
  /** DB 정본 군부대·사령부(MilitaryUnit)와 매칭된 참전 부대 */
  militaryUnits?: EventFormAssistMilitaryUnitDto[]
  /** DB에서 못 찾은 군부대·사령부 — 조직과 분리해 군부대 도메인으로 안내·생성 */
  unmatchedMilitaryUnits?: EventFormAssistUnmatchedMilitaryUnitDto[]
  election?: { id: string; name: string } | null
  parentEvent: EventFormAssistParentEventDto | null
  relatedEvents: EventFormAssistRelatedEventDto[]
  unmatchedRelatedEvents?: EventFormAssistUnmatchedRelatedEventDto[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  /** 최근 일이라 인터넷에서 확인했는지 — 오래된 사건이면 null */
  webCheck?: 'checked' | 'notFound' | 'failed' | null
  /** 확인할 때 본 곳 */
  webSources?: { title: string; uri: string }[]
  diagnostics?: string[]
  latencyMs: number
}

export interface LawFormAssistRequestDto {
  promptOrText: string
  currentName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  availableLawTypes?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{ id: string; name: string }>
  preferredModel?: string
}

export interface LawFormAssistResponseDto {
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

export interface CountryLawQaRequestDto {
  question: string
  countryId?: string | null
  historicalCountryId?: string | null
  effectiveYear?: number | null
  lawTypeId?: string | null
  preferredModel?: string
}

export interface CountryLawReferenceItemDto {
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

export interface CountryLawQaResponseDto {
  answer: string
  referencedLaws: CountryLawReferenceItemDto[]
  effectiveYearApplied: number | null
  totalCandidateCount: number
  piiRedactedCount: number
  containsSecretClause?: boolean
  externalCallBlocked?: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export interface LawBatchParseRequestDto {
  rawText: string
  defaultLawName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  availableLawTypes?: Array<{ id: string; name: string }>
  availableHistoricalCountries?: Array<{ id: string; name: string }>
  forceLocalOnly?: boolean
  preferredModel?: string
}

export interface LawBatchDraftItemDto {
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

export interface LawBatchParseResponseDto {
  detectedTitle: string
  items: LawBatchDraftItemDto[]
  piiRedactedCount: number
  containsSecretClause: boolean
  externalCallBlocked: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export interface EventNarrativeAssistRequestDto {
  eventId: string
  targetKind?: 'background' | 'narrative' | 'aftermath'
  focusPrompt?: string
  preferredModel?: string
  /** 작성 양식 — prose(산문, 기본) | outline(요약 문단 + '항목: 내용' 목록) */
  format?: 'prose' | 'outline'
}

export interface EventNarrativeSectionItemDto {
  title: string
  contentHtml: string
}

export interface EventNarrativeGroundedRefDto {
  refKey: string
  title: string
  locator: string | null
  docKind: string
}

export interface EventNarrativeAssistResponseDto {
  targetKind: 'background' | 'narrative' | 'aftermath'
  leadSummaryHtml: string
  sections: EventNarrativeSectionItemDto[]
  groundedRefs?: EventNarrativeGroundedRefDto[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

/** 인물 상세 '전기' AI — write = 전기 전체를 새로, enrich = 기존 단락에 없는 측면만 새 단락으로 */
export interface PersonBiographyAssistRequestDto {
  personId: string
  mode?: 'write' | 'enrich'
  /** 더 다룰 내용(예: '임진왜란 시기를 자세히') */
  focusPrompt?: string
  preferredModel?: string
}

export interface PersonBiographyAssistSectionDto {
  title: string
  /** 문단 HTML(<p>…</p>) — 전기 단락 본문에 그대로 넣는다 */
  contentHtml: string
  sectionType: 'life' | 'achievement' | 'evaluation' | 'anecdote' | 'narrative'
}

export interface PersonBiographyAssistResponseDto {
  mode: 'write' | 'enrich'
  sections: PersonBiographyAssistSectionDto[]
  modelName: string
  fallbackNotice?: string | null
  /** 단락을 못 받았을 때 그 까닭(호출 실패·해석 실패·덧붙일 것 없음) */
  errorDetail?: string | null
  latencyMs: number
}

export interface TreatyBatchParseRequestDto {
  rawText: string
  treatyName?: string
  forceLocalOnly?: boolean
  preferredModel?: string
}

export interface TreatyTermDraftItemDto {
  tempId: string
  order: number
  title: string
  content: string
  isSecret: boolean
}

export interface TreatyBatchParseResponseDto {
  detectedTitle: string
  suggestedSummary: string | null
  items: TreatyTermDraftItemDto[]
  piiRedactedCount: number
  containsSecretClause: boolean
  externalCallBlocked: boolean
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export interface EventNarrativeQaHistoryTurnDto {
  question: string
  answer: string
}

export interface EventNarrativeQaRequestDto {
  eventId: string
  targetKind?: 'background' | 'narrative' | 'aftermath'
  question: string
  selectedExcerpt?: string | null
  targetSectionIndex?: number | null
  paragraphTitle?: string | null
  paragraphContentHtml?: string | null
  currentLeadHtml?: string | null
  currentSections?: Array<{ title: string; contentHtml: string }>
  history?: EventNarrativeQaHistoryTurnDto[]
  preferredModel?: string
}

export interface EventNarrativeQaResponseDto {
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
  groundedRefs: EventNarrativeGroundedRefDto[]
  modelName: string
  fallbackNotice?: string | null
  latencyMs: number
}

export interface PersonFormAssistRequestDto {
  promptOrText: string
  currentName?: string
  currentSurname?: string
  countryId?: string | null
  historicalCountryId?: string | null
  excludePersonId?: string | null
  preferredModel?: string
  /**
   * 누구인지 가려내는 단서(예: 사건 AI에서 부를 때 그 사건 제목).
   * 동명이인 구분에만 쓰고 약력은 인물 생애 전체로 쓴다 — promptOrText에 섞으면 약력이 그 사건 위주가 된다.
   */
  contextHint?: string | null
}

export interface PersonFormAssistDateDto {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
  isUnknown: boolean
  isApproximate: boolean
}

export interface PersonFormAssistPlaceDto {
  modernName: string | null
  historicalLabel: string | null
  latitude: number | null
  longitude: number | null
  modernAddress: string | null
  matchedPlaceId: string | null
  matchedCityId: string | null
  matchedAdminDivisionId: string | null
}

export interface PersonFormAssistNicknameDto {
  nickname: string
  type: string
  reason: string | null
}

export interface PersonFormAssistAffiliationDto {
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

export interface PersonFormAssistFamilyMemberDto {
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

export interface PersonFormAssistSpouseDto {
  person: PersonFormAssistFamilyMemberDto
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

export interface PersonFormAssistSectionDto {
  title: string
  content: string
}

export interface PersonFormAssistResponseDto {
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
  birth: PersonFormAssistDateDto
  birthNote: string | null
  isAlive: boolean
  death: PersonFormAssistDateDto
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
  birthPlace: PersonFormAssistPlaceDto | null
  deathPlace: PersonFormAssistPlaceDto | null
  burialPlace: PersonFormAssistPlaceDto | null
  burialNote: string | null
  nicknames: PersonFormAssistNicknameDto[]
  countryAffiliations: PersonFormAssistAffiliationDto[]
  /** 재위·재임 후보(최대 3) — 인물을 저장한 뒤 재임 기록으로 등록한다 */
  tenures: PersonFormAssistTenureDto[]
  /** 인간관계 후보(최대 5, 가족 제외) — 인물을 저장한 뒤 등록 4단계에서 확인·조정해 등록한다 */
  relationships: PersonFormAssistRelationshipDto[]
  father: PersonFormAssistFamilyMemberDto | null
  mother: PersonFormAssistFamilyMemberDto | null
  suggestedFatherName?: string | null
  suggestedMotherName?: string | null
  adoptiveFather: PersonFormAssistFamilyMemberDto | null
  adoptiveMother: PersonFormAssistFamilyMemberDto | null
  spouses: PersonFormAssistSpouseDto[]
  illegitimate: boolean
  birthOrder: number | null
  genderBirthOrder: number | null
  influence: number | null
  biography: string | null
  sections: PersonFormAssistSectionDto[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

/** 인간관계 세분화 태그 — Prisma PersonRelationshipTag와 같은 값 */
export type PersonFormAssistRelationshipTag =
  | 'FRIEND'
  | 'CLOSE_FRIEND'
  | 'LOVER'
  | 'RIVAL'
  | 'ENEMY'
  | 'ALLY'
  | 'COLLEAGUE'
  | 'PATRON'
  | 'CLIENT'
  | 'RELATIVE'
  | 'OTHER'

export interface PersonFormAssistRelationshipDateDto {
  era: 'BC' | 'AD'
  year: number
  month: number | null
  day: number | null
}

/**
 * 인물 초안의 인간관계 후보 한 건. 상대 인물을 DB에서 찾았으면 matchedPerson, 못 찾았으면 null(화면에 '미등록').
 * AI는 태그·친밀도·사제 방향까지만 채운다 — 신뢰도·권력·격식은 사람이 조정한다.
 */
export interface PersonFormAssistRelationshipDto {
  /** 모델이 쓴 상대 이름 */
  personName: string
  matchedPerson: PersonFormAssistFamilyMemberDto | null
  relationshipType: 'MENTOR' | 'GENERAL'
  /** MENTOR 전용 — true면 등록 대상이 스승. GENERAL이면 null */
  subjectIsMentor: boolean | null
  tags: PersonFormAssistRelationshipTag[]
  /** 친밀도 -2..+2, 모르면 null */
  affinityLevel: number | null
  start: PersonFormAssistRelationshipDateDto | null
  end: PersonFormAssistRelationshipDateDto | null
  /** 관계의 근거 한두 문장 */
  note: string | null
}

/**
 * 인물 초안의 재위·재임 후보 한 건 — 재임 도우미(TenureFormAssistResponseDto)와 같은 매칭을 거친 값.
 * matchedPositionDefinition·국가가 모두 맞으면 그대로 재임 기록을 만들 수 있다.
 */
export interface PersonFormAssistTenureDto {
  /** 모델이 쓴 직위명 — 정의에 못 맞췄을 때 화면에 그대로 보인다 */
  positionTitle: string
  positionType: TenureFormAssistResponseDto['positionType']
  isMonarchical: boolean
  matchedPositionDefinition: TenureFormAssistPositionDefinitionDto | null
  /** 모델이 쓴 국가명 */
  countryName: string | null
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  regnalName: string | null
  ordinal: number | null
  dynastyOrdinal: number | null
  start: TenureFormAssistDateDto
  end: TenureFormAssistDateDto
  isOngoing: boolean
  appointmentMethod: TenureFormAssistResponseDto['appointmentMethod']
  endReason: TenureFormAssistResponseDto['endReason']
  note: string | null
}

export interface TenureFormAssistRequestDto {
  promptOrText: string
  personId?: string | null
  personName?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  monarchicalHint?: boolean | null
  preferredModel?: string
}

export interface TenureFormAssistDateDto {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
}

export interface TenureFormAssistPositionDefinitionDto {
  id: string
  title: string
  titleEn: string | null
  positionType: string
  isMonarchical: boolean
  isGeneric: boolean
}

export interface TenureFormAssistEventDto {
  id: string
  title: string
}

export interface TenureFormAssistResponseDto {
  matchedCountryId: string | null
  matchedHistoricalCountryId: string | null
  matchedCountryName: string | null
  suggestedCountryName: string | null
  affiliationTrack: 'HEAD' | 'DEPARTMENT' | 'MILITARY' | 'OTHER'
  isMonarchical: boolean
  matchedPositionDefinition: TenureFormAssistPositionDefinitionDto | null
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
  matchedAccessionEvent: TenureFormAssistEventDto | null
  start: TenureFormAssistDateDto
  end: TenureFormAssistDateDto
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

export interface TreatyFormAssistRequestDto {
  promptOrText: string
  currentName?: string
  countryId?: string | null
  historicalCountryId?: string | null
  preferredModel?: string
}

export interface TreatyFormAssistPartyDto {
  countryId: string | null
  historicalCountryId: string | null
  countryName: string
  isHistorical: boolean
  /** DB TreatyParticipationType 값만 — AI 어휘(양자 당사국·기탁국·가입국)는 서버에서 바꿔 담는다 */
  participationType: 'SIGNATORY' | 'GUARANTOR' | 'MEDIATOR' | 'RATIFIER' | 'OBSERVER'
  role: string | null
  note: string | null
}

export interface TreatyFormAssistEventLinkDto {
  eventId: string
  title: string
  yearLabel: string
  /** DB TreatyEventLinkType 값만 — 배경·만료는 RELATED로 담는다 */
  linkType: 'SIGNING' | 'RATIFICATION' | 'VIOLATION' | 'RELATED'
  note: string | null
}

export interface TreatyFormAssistResponseDto {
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
  parties: TreatyFormAssistPartyDto[]
  relatedEvents: TreatyFormAssistEventLinkDto[]
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export interface HistoricalCountryFormAssistRequestDto {
  promptOrText: string
  currentName?: string
  preferredModel?: string
}

export interface HistoricalCountryFormAssistResponseDto {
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
  /** 후임이 있을 때 전환 성격 — 국가 계승 vs 같은 나라 안의 정권 교체. 모르면 null */
  transitionScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  /**
   * 상위국(종주국) — 이 나라가 존속 내내 '안에' 들어 있던 나라(공작령·속국·보호국 등의 상위).
   * 후신(뒤를 이은 나라)과 다르다: 튀링겐 공국의 상위국은 프랑크 왕국이고 후신은 없다.
   */
  matchedSuzerainHistoricalCountry: { id: string; name: string } | null
  /** 상위국과의 관계 — matchedSuzerainHistoricalCountry가 있을 때만 값이 있다 */
  suzerainRole:
    | 'VASSAL_STATE'
    | 'PROTECTORATE'
    | 'COLONY'
    | 'DOMINION'
    | 'CONFEDERATION_MEMBER'
    | 'FOEDERATUS'
    | 'PARTITION'
    | 'OTHER'
    | null
  modelName: string
  fallbackNotice?: string | null
  errorDetail?: string | null
  diagnostics?: string[]
  latencyMs: number
}

export interface DynastyFormAssistRequestDto {
  promptOrText: string
  currentName?: string
  preferredModel?: string
}

export interface DynastyFormAssistResponseDto {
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

