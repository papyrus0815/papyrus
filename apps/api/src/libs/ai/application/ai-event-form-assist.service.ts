import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common'
import type { EventDomain, EventType } from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  AssistParticipantRole,
  EventFormAssistMilitaryUnitDto,
  EventFormAssistOrgDto,
  EventFormAssistParentEventDto,
  EventFormAssistParticipantDto,
  EventFormAssistPersonDto,
  EventFormAssistRelatedEventDto,
  EventFormAssistRequestDto,
  EventFormAssistResponseDto,
  EventFormAssistSideSlot,
  EventFormAssistSidesDto,
  EventFormAssistTreatyDto,
  EventFormAssistUnmatchedMilitaryUnitDto,
  EventFormAssistUnmatchedPersonDto,
  EventFormAssistUnmatchedOrgDto,
  EventFormAssistUnmatchedRelatedEventDto,
  EventFormAssistPossibleCountryMatchDto,
  EventNarrativeAssistRequestDto,
  EventNarrativeAssistResponseDto,
  EventNarrativeGroundedRefDto,
  EventNarrativeQaRequestDto,
  EventNarrativeQaResponseDto,
  EventNarrativeSectionItemDto,
} from '../domain/ai.types'
import {
  type MilitaryUnitDbRow,
  type RawAssistMilitaryUnitInput,
  looksLikeRegularMilitaryUnit,
  matchEventMilitaryUnits,
} from './event-military-unit-matching'
import { parseStructuredDocument } from '../domain/document-parser'
import { READABLE_PROSE_RULE } from '../domain/readable-prose-rule'
import {
  formatPolityPeriod,
  looseEnglishPolityDistance,
  looseEntityNameDistance,
  normalizeEnglishPolityName,
  sharedCorePrefixDistance,
} from './entity-name-matching'
import {
  type EventDatePoint,
  type EventPersonMatchRow,
  type PersonRoleContextSnapshot,
  formatLifeLabel,
  matchEventPersonCandidate,
  personSearchTokens,
  refineEventPersonRole,
} from './event-person-matching'
import { parseDateField } from './person-tenure-suggestions'
import {
  draftNeedsLookup,
  guessRecency,
  koreanToday,
  lookUpRecentEvent,
  UNCHECKED_BLOCK,
  WEB_CHECK_NOTICE,
  type WebCheck,
  webBriefBlock,
} from './recent-event-lookup'
import { restorePseudonymsInText, wrapUntrustedDocumentBoundary } from '../domain/pii-security-guardrail'
import {
  GeminiClientService,
  type GeminiGroundingSource,
} from '../infrastructure/gemini.service'
import { QdrantVectorService, toSignedYear } from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText, narrativeTextToHtml } from './narrative-text-html'
import {
  buildIsoFromParts,
  clipToSentence,
  normalizeLookupName,
  COUNTRY_SYNONYM_FALLBACKS,
  tryParseJson,
  extractSearchTokens,
  PolityReferenceCache,
} from './ai-form-assist.shared'

const VALID_DOMAINS = new Set<EventDomain>([
  'POLITICS',
  'DIPLOMACY',
  'MILITARY',
  'ECONOMY',
  'SOCIETY',
  'CULTURE',
  'RELIGION',
  'SCIENCE',
  'OTHER',
])

const VALID_EVENT_TYPES = new Set<EventType>([
  'WAR',
  'BATTLE',
  'UPRISING',
  'ATTACK',
  'PROTEST_VIOLENCE',
  'POLITICAL_VIOLENCE',
  'MOBILIZATION',
  'MILITARY_FORMATION',
  'TREATY',
  'SUMMIT',
  'WAR_DECLARATION',
  'DECLARATION',
  'VISIT',
  'CRISIS',
  'EXPANSION',
  'STATEHOOD',
  'TERRITORY',
  'POWER_CHANGE',
  'POWER_STRUGGLE',
  'ELECTION',
  'LAW_POLICY',
  'INSTITUTION',
  'INCIDENT',
  'MOVEMENT',
  'PARTY_RALLY',
  'JUSTICE',
  'ARREST_DETENTION',
  'CRIME',
  'COMPANY',
  'MARKET',
  'PRODUCT',
  'CONSTRUCTION',
  'DISASTER',
  'DISCOVERY',
  'CREATION',
  'PRESS_PUBLICATION',
  'CONVERSION',
  'MIGRATION',
  'PERSONAL',
])

const VALID_ROLES = new Set<AssistParticipantRole>([
  'INITIATOR',
  'TARGET',
  'PARTICIPANT',
  'ALLY',
  'ADVERSARY',
  'MEDIATOR',
  'OBSERVER',
  'VICTIM',
  'BENEFICIARY',
  'FOUNDED',
  'DISSOLVED',
  'OTHER',
])

const VALID_OUTCOMES = new Set(['VICTORY', 'DEFEAT', 'DRAW', 'WITHDRAWAL'] as const)

const VALID_ORG_ROLES = new Set([
  'PRINCIPAL',
  'FOUNDED',
  'DISSOLVED',
  'ACQUIRER',
  'ACQUIRED',
  'PARTICIPANT',
  'CONTRACTOR',
  'BENEFICIARY',
  'VICTIM',
  'OTHER',
] as const)

const EVENT_ASSIST_JSON_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    subtitle: { type: 'STRING', nullable: true },
    originalTitle: { type: 'STRING', nullable: true },
    domain: { type: 'STRING' },
    eventType: { type: 'STRING', nullable: true },
    kind: { type: 'STRING' },
    // 날짜는 문자열 하나('1597-10-26'·'1597-10'·'1597') — 정수 칸으로 나누면 연도 칸에서 숫자가 폭주한다
    startEra: { type: 'STRING', nullable: true },
    startDate: { type: 'STRING', nullable: true },
    endEra: { type: 'STRING', nullable: true },
    endDate: { type: 'STRING', nullable: true },
    location: { type: 'STRING', nullable: true },
    locationLatitude: { type: 'NUMBER', nullable: true },
    locationLongitude: { type: 'NUMBER', nullable: true },
    locationNote: { type: 'STRING', nullable: true },
    description: { type: 'STRING' },
    keywords: { type: 'ARRAY', items: { type: 'STRING' } },
    participants: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          enName: { type: 'STRING', nullable: true },
          role: { type: 'STRING' },
          roleDescription: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
        },
        required: ['name', 'role'],
      },
    },
    sideAName: { type: 'STRING', nullable: true },
    sideBName: { type: 'STRING', nullable: true },
    sideCName: { type: 'STRING', nullable: true },
    sideDName: { type: 'STRING', nullable: true },
    sideAOutcome: { type: 'STRING', nullable: true },
    sideBOutcome: { type: 'STRING', nullable: true },
    sideCOutcome: { type: 'STRING', nullable: true },
    sideDOutcome: { type: 'STRING', nullable: true },
    persons: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          originalName: { type: 'STRING', nullable: true },
          role: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
          isPowerHolder: { type: 'BOOLEAN', nullable: true },
        },
        required: ['name', 'role', 'note'],
      },
    },
    treatyName: { type: 'STRING', nullable: true },
    treatySummary: { type: 'STRING', nullable: true },
    electionHint: { type: 'STRING', nullable: true },
    organizations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          role: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
          kind: { type: 'STRING', nullable: true },
        },
        required: ['name'],
      },
    },
    militaryUnits: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          originalName: { type: 'STRING', nullable: true },
          abbreviation: { type: 'STRING', nullable: true },
          countryName: { type: 'STRING', nullable: true },
          unitType: { type: 'STRING', nullable: true },
          branch: { type: 'STRING', nullable: true },
          role: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
        },
        required: ['name'],
      },
    },
    parentEventHint: { type: 'STRING', nullable: true },
    relatedEventHints: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          relationRole: { type: 'STRING' },
          description: { type: 'STRING', nullable: true },
        },
        required: ['title', 'relationRole'],
      },
    },
  },
  // 모르면 null로라도 모두 출력하게 — 선택 칸은 모델이 통째로 빼먹는다(진영·인물·상위 사건 누락)
  required: [
    'title',
    'subtitle',
    'originalTitle',
    'domain',
    'eventType',
    'kind',
    'startEra',
    'startDate',
    'endEra',
    'endDate',
    'location',
    'locationLatitude',
    'locationLongitude',
    'locationNote',
    'description',
    'keywords',
    'participants',
    'sideAName',
    'sideBName',
    'sideCName',
    'sideDName',
    'sideAOutcome',
    'sideBOutcome',
    'sideCOutcome',
    'sideDOutcome',
    'persons',
    'treatyName',
    'treatySummary',
    'electionHint',
    'organizations',
    'militaryUnits',
    'parentEventHint',
    'relatedEventHints',
  ],
}

interface RawEventAssistJson {
  title?: unknown
  subtitle?: unknown
  originalTitle?: unknown
  domain?: unknown
  eventType?: unknown
  kind?: unknown
  startEra?: unknown
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' */
  startDate?: unknown
  endDate?: unknown
  /** 예전 형식(정수 칸) — 이전 응답 호환 */
  startYear?: unknown
  startMonth?: unknown
  startDay?: unknown
  endEra?: unknown
  endYear?: unknown
  endMonth?: unknown
  endDay?: unknown
  location?: unknown
  locationLatitude?: unknown
  locationLongitude?: unknown
  locationNote?: unknown
  description?: unknown
  keywords?: unknown
  participants?: Array<{
    name?: unknown
    enName?: unknown
    role?: unknown
    roleDescription?: unknown
    side?: unknown
  }>
  sideAName?: unknown
  sideBName?: unknown
  sideCName?: unknown
  sideDName?: unknown
  sideAOutcome?: unknown
  sideBOutcome?: unknown
  sideCOutcome?: unknown
  sideDOutcome?: unknown
  persons?: Array<{
    name?: unknown
    originalName?: unknown
    role?: unknown
    note?: unknown
    side?: unknown
    isPowerHolder?: unknown
  }>
  treatyName?: unknown
  treatySummary?: unknown
  electionHint?: unknown
  organizations?: Array<{
    name?: unknown
    role?: unknown
    side?: unknown
    kind?: unknown
  }>
  militaryUnits?: Array<RawAssistMilitaryUnitInput>
  parentEventHint?: unknown
  relatedEventHints?: Array<{
    title?: unknown
    relationRole?: unknown
    description?: unknown
  }>
}

/** 사건 제목 비교에서 뺄 일반어 — '사라예보 사건'이 '사라예보 암살 사건'에, '베르사유 조약'이 '베르사유 강화조약 체결'에 닿게 */
const EVENT_TITLE_GENERIC_WORDS = new Set([
  '사건',
  '체결',
  '발발',
  '및',
  '의',
  // 같은 일을 달리 부르는 동작어 — '국제 연맹 창설'이 '국제연맹 공식 출범'에 닿게
  '창설',
  '출범',
  '공식',
  '선포',
  '수립',
  '개최',
  '성립',
  '발생',
])

/**
 * AI가 쓴 연관 사건 이름(hint)과 DB 사건 제목이 얼마나 같은지 0~100.
 * 100: 정규화한 제목이 같음. 그 밖에는 hint의 핵심 낱말이 모두 제목에 들어 있을 때(또는 그 반대)만 점수를 주고,
 * 두 제목 길이가 비슷할수록 높게(60~90) — 짧은 이름이 긴 제목 한구석에 들어 있는 것만으로는 낮게 본다.
 */
export function scoreEventTitleMatch(hint: string, title: string): number {
  const hintNorm = normalizeLookupName(hint)
  const titleNorm = normalizeLookupName(title)
  if (!hintNorm || !titleNorm) return 0
  if (hintNorm === titleNorm) return 100
  const coreTokens = (raw: string) =>
    raw
      .replace(/[()[\]「」『』‘’“”'"·,.:~-]/g, ' ')
      .split(/\s+/)
      .map((part) => normalizeLookupName(part))
      // 소유격 '의'를 뗀다 — '러시아의 총동원령'이 '러시아 총동원령 (1914)'에 닿게
      .map((part) => (part.length >= 3 && part.endsWith('의') ? part.slice(0, -1) : part))
      .filter((part) => part.length >= 1 && !EVENT_TITLE_GENERIC_WORDS.has(part))
  const covers = (tokens: string[], targetNorm: string) =>
    tokens.length > 0 &&
    tokens.join('').length >= 3 &&
    tokens.every((tok) => targetNorm.includes(tok))
  const hintTokens = coreTokens(hint)
  const titleTokens = coreTokens(title)
  if (covers(hintTokens, titleNorm)) {
    return 60 + Math.round((30 * Math.min(hintNorm.length, titleNorm.length)) / Math.max(hintNorm.length, titleNorm.length))
  }
  if (covers(titleTokens, hintNorm)) {
    return 60 + Math.round((30 * Math.min(hintNorm.length, titleNorm.length)) / Math.max(hintNorm.length, titleNorm.length))
  }
  return 0
}

/**
 * 영어 `ATTACK`은 Papyrus 분류표에서 '암살·학살'(특정 인물 살해·민간인 학살) 전용이다.
 * 군사 분야(MILITARY)의 공습·폭격·포격·기뢰 부설·기습·교전이 ATTACK으로 오면 BATTLE(전투·작전)로 바로잡는다.
 */
export function normalizeMilitaryEventType(params: {
  domain: EventDomain
  eventType: EventType | null
  title: string
  contextText?: string | null
}): EventType | null {
  const { domain, eventType, title, contextText } = params
  if (eventType !== 'ATTACK' || domain !== 'MILITARY') {
    return eventType
  }
  if (/암살|학살|처형|독살|저격|사살|숙청/.test(title)) {
    return eventType
  }
  const combined = `${title} ${contextText ?? ''}`
  if (
    /공습|폭격|포격|기뢰|기습|작전|전투|해전|항공전|공방전|포위|상륙|교전|격침|초계|봉쇄|타격|침공|강습|돌파/.test(
      combined,
    )
  ) {
    return 'BATTLE'
  }
  return eventType
}

/**
 * 사건 AI — 사건 등록 폼 초안(assistEventForm)과 사건 상세 서술 초안·질의응답.
 * ai-form-assist.service.ts에서 떼어 냈다(동작 변화 없음).
 */
@Injectable()
export class AiEventFormAssistService {
  private readonly logger = new Logger(AiEventFormAssistService.name)
  private readonly polityRefCache = new PolityReferenceCache()

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly vectorService: QdrantVectorService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  /** 요청 계정 소유 나라만 — 화면의 국가 목록과 같은 범위(국가는 계정별 소유) */
  private async getPolityReferenceLists(accountId: string | undefined) {
    return this.polityRefCache.get(this.prisma, accountId)
  }

  /**
   * 사건 등록 모달·페이지 전용 AI 초안 채우기 도우미
   */
  async assistEventForm(
    dto: EventFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentTitle || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '사건명이나 참고할 설명·원문을 입력해 주세요.',
      )
    }

    const parsedDoc = parseStructuredDocument({
      title: dto.currentTitle,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-event-assist-fallback'
    let fallbackNotice = null as string | null
    let errorDetail = null as string | null
    let rawJson = null as RawEventAssistJson | null
    let webCheck = null as WebCheck | null
    let webSources: GeminiGroundingSource[] = []

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      let webBrief = null as string | null
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')
      const systemInstruction = [
        '당신은 역사·국제관계·법제 아카이브 플랫폼 Papyrus의 사건 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 사건명, 한 줄 설명, 또는 사료/백과 원문을 분석하여 3단계(기본·참여국)와 4단계(진영·인물·조약·상위/연관 사건·위치 좌표) 전체 양식 JSON을 한국어로 정확히 작성하십시오.',
        '사용자가 사건명만 단독으로 입력한 경우에도 검증된 역사·국제관계 지식을 적극 활용하여 연월일·참여국·진영·핵심 인물·위치·설명을 풍부하게 채우십시오.',
        `오늘은 ${koreanToday().label}(한국 시간)입니다. 당신이 배운 지식은 이보다 오래됐습니다. 오늘보다 앞선 날짜의 일은 이미 일어난 일로 쓰고, "예정"이라고 쓰지 마십시오.`,
        '필수 규칙:',
        '1. domain은 반드시 다음 9개 중 하나만 사용: POLITICS, DIPLOMACY, MILITARY, ECONOMY, SOCIETY, CULTURE, RELIGION, SCIENCE, OTHER.',
        '2. eventType은 다음 중 가장 알맞은 하나를 선택(없으면 null): WAR, BATTLE, UPRISING, ATTACK, PROTEST_VIOLENCE, POLITICAL_VIOLENCE, MOBILIZATION, MILITARY_FORMATION, TREATY, SUMMIT, WAR_DECLARATION, DECLARATION, VISIT, CRISIS, EXPANSION, STATEHOOD, TERRITORY, POWER_CHANGE, POWER_STRUGGLE, ELECTION, LAW_POLICY, INSTITUTION, INCIDENT, MOVEMENT, PARTY_RALLY, JUSTICE, ARREST_DETENTION, CRIME, COMPANY, MARKET, PRODUCT, CONSTRUCTION, DISASTER, DISCOVERY, CREATION, PRESS_PUBLICATION, CONVERSION, MIGRATION, PERSONAL. ⚠️ 주의: ATTACK은 영어 단어 뜻과 달리 "특정 인물 암살·민간인 학살"(예: 사라예보 암살, 9월 학살) 전용입니다! 군사 공습·폭격·포격·기뢰 투하·군항 기습·해전·포위전·상륙작전·교전(예: 세바스토폴 항구 기뢰 투하 및 공습, 진주만 기습, 런던 대공습)은 절대 ATTACK으로 쓰지 말고 반드시 BATTLE(전투·작전)을 선택하십시오(비군사 폭탄 테러·사보타주는 POLITICAL_VIOLENCE).',
        '3. kind는 전쟁·장기 위기·연속 캠페인처럼 하위 사건을 거느리는 큰 사건이면 COLLECTION, 단일 전투·조약·법령·회담·사건이면 SINGLE.',
        '4. 날짜는 역사적 사실에 부합하는 시작일을 startDate에 "YYYY-MM-DD" 문자열로(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 적고 기원은 startEra(AD 또는 BC)에 적으십시오. 여러 날에 걸친 사건이면 종료일을 endDate·endEra에 같은 형식으로 적고, 당일 사건이면 endDate는 null로 두십시오.',
        '5. originalTitle에는 당대·현지의 공식/통용 원어 사건명(예: Westfälischer Friede, Schlacht auf dem Lechfeld, 壬辰倭亂, Treaty of Nanjing; 현대 한국 단독 사건이면 null)을 적으십시오.',
        '6. participants에는 핵심 관련 국가(당대 역사 국가명 우선, 예: 청나라, 조선, 대영제국, 트란실바니아 공국, 신성 로마 제국, 스페인 제국, 오스만 제국, 스웨덴 제국, 바이마르 공화국 등; 현대 사건이면 대한민국, 미국 등)를 1~6개 넣고, role은 INITIATOR, TARGET, PARTICIPANT, ALLY, ADVERSARY, MEDIATOR, FOUNDED, DISSOLVED 중 하나, roleDescription에는 핵심 행동(20~50자), 대립·다자 구도가 있는 사건이면 side에 A·B(다자 내전·3자 이상 구도일 때만 C·D 추가)를 지정하십시오. enName에는 그 나라의 통용 영문명(예: Ottoman Empire, Byzantine Empire, Kingdom of the Franks)을 넣으십시오 — DB의 같은 나라를 찾는 데 씁니다.',
        '7. [4단계 진영] 전쟁·전투·봉기·내분·위기 등 대립 구도가 있는 사건이면 sideAName(1편 진영명, 예: 반합스부르크 동맹군)과 sideBName(2편 진영명, 예: 합스부르크 제국군), 3·4진영이 실재하는 다자 사건이면 sideCName·sideDName(없으면 null), 그리고 역사적 결말이 명확할 때 각 진영의 Outcome(VICTORY, DEFEAT, DRAW, WITHDRAWAL 중 하나, 미정이면 null)을 채우십시오.',
        '8. [4단계 인물·조약·선거·조직] persons에는 사건의 핵심 인물 1~5명을 한국어 통용 표기(예: 라코치 죄르지 1세, 페르디난트 3세, 임칙서, 이순신)로 넣고, originalName에는 그 인물의 원어 이름을 적되 라틴 문자권 인물은 라틴 문자 표기로(예: Rákóczi György I, Ferdinand III, Spytihněv I), 한국·중국·일본 등 한자권 인물은 한자 표기로(예: 袁世凱, 伊藤博文, 李舜臣 — 한글 표기가 한자음·원지음으로 갈려도 등록된 인물과 맞추는 근거가 됨, 확실하지 않으면 null) 적은 뒤 role(구체적 배역 구절, 10~45자 내외), note(사건 내 구체적 행적 서술, 1~2문장 45~160자), side(A/B/C/D/null), 즉위·취임·집권 당사자 여부(isPowerHolder)를 적으십시오. 이때 role에는 "지휘관", "주도", "국가원수"처럼 한 단어 단답을 쓰지 말고 **당시 직책·지위 + 이 사건에서 수행하거나 겪은 구체적 역할/사유**가 한눈에 읽히는 구절(예: "프랑크 원정군 총지휘 · 다뉴브 친정", "프리울리 공작 · 795년 아바르 링 함락 선봉", "청나라 흠차대신 · 광저우 아편 몰수 주도", "조선 전권대관 · 강화도 회담 수석대표", "프랑크 공동 국왕 즉위 · 노용 대관", "직전 선왕 사망 · 왕국 분할 승계의 계기")로 적고, note에는 그 인물이 이 사건에서 실제로 내린 결정·작전·협상·결말을 1~2문장으로 구체적으로 서술하십시오(사건 상세 행적 및 인물 연보에 그대로 수록됨). 특히 즉위·취임·권력 승계(POWER_CHANGE 등) 사건에서 병사·자연사·붕어하여 승계 원인이 된 선왕·전임자(예: 카롤루스 1세 즉위에서의 피핀 3세)는 사건 당시 이미 숨졌으므로 현직 국왕·국가원수처럼 적지 말고 반드시 role에 사망(암살은 피살, 처형은 숙청·처형, 전사는 전사, 양위·퇴위·폐위·해임은 퇴위·실각) 사실이 명시된 구절(예: "직전 선왕 사망 · 왕국 분할 유언", isPowerHolder: false)로 적으며, 새로 즉위·취임한 당사자는 즉위·취임 구절과 isPowerHolder: true로 적으십시오. 체결된 조약·화약이 있으면 treatyName(예: 린츠 평화조약, 난징 조약)과 핵심 약정 요지 treatySummary(2~3문장, 120~240자, 조약 사건이 아니면 null)를 적고, 선거 사건(ELECTION)이면 electionHint에 공식 선거명(예: 1932년 7월 독일 국가의회 선거, 대한민국 제13대 대통령 선거; 아니면 null)을 적으십시오. 핵심 국제기구·다자협의체·군사동맹(NATO·바르샤바 조약기구 등 국가 간 동맹)·정당·기업·시민단체·정당 산하 준군사조직(검은 셔츠단·SA·자유군단 등)이 있으면 organizations(role은 PRINCIPAL, FOUNDED, DISSOLVED, PARTICIPANT, BENEFICIARY, VICTIM, OTHER 중 하나, kind는 ORGANIZATION·POLITICAL_PARTY·COMPANY 중 하나)에 적되, **정규군 군종(육군·해군·공군·루프트바페·크릭스마리네·붉은 군대)·사령부(OKW·스타프카·대본영·삼도수군통제영)·함대(흑해 함대·연합함대)·집단군·전선군·군단·사단 같은 군부대나 국가 행정부처는 절대 organizations에 넣지 마십시오.**',
        '8-2. [4단계 군부대·사령부] 전쟁·전투·봉기·군사 작전·부대 창설 사건에서 핵심 정규 군종·최고사령부·함대·집단군·전선군·야전군·군단·사단이 있으면 militaryUnits(1~6개, 비군사 사건이면 빈 배열 [])에 적으십시오. 이때 name에는 반드시 **나라 이름을 뺀 순수 부대·군종·사령부명**(예: "소련 흑해 함대"가 아니라 "흑해 함대", "독일 루프트바페"가 아니라 "루프트바페", "중부집단군", "제6군", "삼도수군통제영", "최고사령부 스타프카")을 적고, countryName에 소속 국가명(당대 역사 국가 우선, 예: "소비에트 연방", "나치 독일", "조선"), originalName에 원어·영문 명칭(예: "Luftwaffe", "Черноморский флот", "Heeresgruppe Mitte", 모르면 null), abbreviation에 공식 약칭(예: "OKW", "OKL", "STAVKA", 없으면 null), unitType(SUPREME_COMMAND, GENERAL_STAFF, SERVICE_HQ, THEATER, ARMY_GROUP, FRONT, MILITARY_DISTRICT, FIELD_ARMY, CORPS, DIVISION, BRIGADE, REGIMENT, FLEET, SQUADRON, AIR_FLEET, AIR_CORPS, WING, SPECIAL_FORCES, DETACHMENT, OTHER 중 하나), branch(ARMY, NAVY, AIR_FORCE, MARINE_CORPS, COAST_GUARD, SPACE_FORCE, JOINT, OTHER 중 하나), role(MAIN_EFFORT, SUPPORTING, RESERVE, DEFENSE, OTHER 중 하나), side(A/B/C/D/null), note(이 사건·작전에서의 핵심 임무 15~55자)를 적으십시오.',
        '9. [4단계 상위·연관 사건 및 위치 좌표] 이 사건을 포괄하는 상위 전쟁·대사건이 있으면 parentEventHint(예: 30년 전쟁, 제1차 아편전쟁, 제2차 세계 대전; 본 사건 자체가 최상위 대사건이면 null)에 적고, 직접 연결되는 선행 원인(CAUSE)·배경(BACKGROUND)·후속 결과(EFFECT)·동시대(CONCURRENT) 사건 1~4개를 relatedEventHints에 관계 설명(description, 20~50자)과 함께 적으십시오.',
        '10. location에는 대표 발생·체결 지명(예: 린츠, 난징, 베르사유 궁전)을 적고, 실제 지리 좌표가 명확한 도시·유적이면 WGS84 위도(locationLatitude)·경도(locationLongitude)와 현 행정구역·세부 장소 메모(locationNote, 15~50자)를 함께 채우십시오.',
        '11. description은 백과사전처럼 객관적·중립적 문체로 3~5문장, 최소 250자(250~450자)로 쓰십시오 — 언제·어디서·누가 무엇을 했는지, 핵심 경과, 결과와 역사적 의의를 차례로 담고, 확실하지 않은 수치는 추측하지 마십시오.',
        '12. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null(배열은 빈 배열)로 두십시오.',
        // description·roleDescription·인물 note 같은 설명 칸이 참여 탭·개요에 그대로 읽힌다
        READABLE_PROSE_RULE,
      ].join('\n')

      const parentCtxLine = dto.parentEventContext?.title?.trim()
        ? `현재 고정된 상위 대사건 맥락(동명 사건 구분 시 이 대사건의 연대·전역에 해당하는 사건으로 해석할 것): ${dto.parentEventContext.title.trim()}${dto.parentEventContext.dateLabel ? ` (${dto.parentEventContext.dateLabel})` : ''}`
        : ''
      const participantHintLine =
        dto.participantHints && dto.participantHints.length > 0
          ? `현재 미리 선택된 참여국 힌트: ${dto.participantHints.slice(0, 6).join(', ')}`
          : ''
      const seriesCtxLine = dto.seriesContext?.title?.trim()
        ? `연결된 정기 회의·시리즈 맥락: ${dto.seriesContext.title.trim()}${dto.seriesContext.editionLabel ? ` · ${dto.seriesContext.editionLabel}` : dto.seriesContext.edition ? ` · 제${dto.seriesContext.edition}회` : ''}`
        : ''

      const buildUserPrompt = () => [
        dto.currentTitle ? `현재 입력된 사건명: ${dto.currentTitle}` : '',
        dto.currentDomain ? `현재 선택된 분야 힌트: ${dto.currentDomain}` : '',
        dto.currentEventType
          ? `현재 선택된 세부 분야 힌트: ${dto.currentEventType}`
          : '',
        parentCtxLine,
        participantHintLine,
        seriesCtxLine,
        webBrief ? webBriefBlock(webBrief) : webCheck ? UNCHECKED_BLOCK : '',
        isBareQuery
          ? `분석 대상 사건 키워드(검증된 역사 지식을 적극 활용하여 양식 전체를 채우시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      const writeDraft = async () => {
        try {
          const cloudRes = await this.geminiClient.generateTextOrJson({
            systemInstruction,
            userPrompt: buildUserPrompt(),
            responseJsonSchema: EVENT_ASSIST_JSON_SCHEMA,
            primaryTimeoutMs: 45_000,
            temperature: 0.1,
            preferredModel: dto.preferredModel,
          })
          const restored = restorePseudonymsInText(
            cloudRes.text,
            piiSession.restoreMap,
          )
          rawJson = tryParseJson<RawEventAssistJson>(restored)
          modelName = cloudRes.modelName
          fallbackNotice = cloudRes.fallbackNotice
          if (!rawJson) {
            errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패 (응답 길이 ${cloudRes.text.length}자)`
            this.logger.warn(
              `[assistEventForm] ${errorDetail} | snippet=${cloudRes.text.slice(0, 200)}`,
            )
            fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답이 중간에 잘리거나 형식이 어긋나 기본값만 채웠습니다. Gemini 3 Flash 모델로 다시 시도해 주세요.`
          }
        } catch (err) {
          errorDetail = err instanceof Error ? err.message : String(err)
          this.logger.error(`[assistEventForm] Gemini 호출 실패: ${errorDetail}`)
          fallbackNotice = `AI 모델 호출 실패로 규칙 기반 폴백만 적용했습니다: ${errorDetail}`
          rawJson = null
        }
      }

      const checkWeb = async () => {
        const found = await lookUpRecentEvent(this.geminiClient, {
          query: [piiSession.maskedText.slice(0, 500), parentCtxLine, seriesCtxLine]
            .filter(Boolean)
            .join('\n'),
          preferredModel: dto.preferredModel,
        })
        webCheck = found.status
        webSources = found.sources
        webBrief = found.brief
      }

      const recency = guessRecency(parsedDoc.normalizedText)
      if (recency === 'recent') await checkWeb()
      await writeDraft()
      // 연도를 적지 않은 이름은 초안의 날짜를 보고서야 최근 일인지 안다
      if (recency === 'unknown' && isBareQuery && draftNeedsLookup(rawJson)) {
        const firstDraft = rawJson
        await checkWeb()
        if (webCheck !== 'failed') {
          await writeDraft()
          if (!rawJson && firstDraft) {
            rawJson = firstDraft
            errorDetail = null
            fallbackNotice = null
            webCheck = 'failed'
            webSources = []
          }
        }
      }
    }

    const fallbackYearMatch = /(\d{3,4})\s*년/.exec(parsedDoc.normalizedText)
    const fallbackYear = fallbackYearMatch
      ? Number.parseInt(fallbackYearMatch[1], 10)
      : null

    const title =
      (typeof rawJson?.title === 'string' && rawJson.title.trim()) ||
      dto.currentTitle?.trim() ||
      parsedDoc.documentTitle
    const subtitle =
      typeof rawJson?.subtitle === 'string' && rawJson.subtitle.trim()
        ? rawJson.subtitle.trim()
        : null
    const rawOriginalTitle =
      typeof rawJson?.originalTitle === 'string' && rawJson.originalTitle.trim()
        ? rawJson.originalTitle.trim().slice(0, 300)
        : null
    const originalTitle =
      rawOriginalTitle && rawOriginalTitle !== title ? rawOriginalTitle : null

    const rawDomain = String(
      rawJson?.domain || dto.currentDomain || '',
    ).toUpperCase() as EventDomain
    const domain: EventDomain = VALID_DOMAINS.has(rawDomain)
      ? rawDomain
      : parsedDoc.detectedKind === 'TREATY'
        ? 'DIPLOMACY'
        : parsedDoc.detectedKind === 'LAW'
          ? 'POLITICS'
          : 'POLITICS'

    const rawType = String(
      rawJson?.eventType || dto.currentEventType || '',
    ).toUpperCase() as EventType
    const initialEventType: EventType | null = VALID_EVENT_TYPES.has(rawType)
      ? rawType
      : parsedDoc.detectedKind === 'TREATY'
        ? 'TREATY'
        : parsedDoc.detectedKind === 'LAW'
          ? 'LAW_POLICY'
          : null
    const eventType: EventType | null = normalizeMilitaryEventType({
      domain,
      eventType: initialEventType,
      title,
      contextText:
        typeof rawJson?.description === 'string'
          ? rawJson.description
          : baseText,
    })

    const kind: 'SINGLE' | 'COLLECTION' =
      rawJson?.kind === 'COLLECTION' || eventType === 'WAR' || eventType === 'CRISIS'
        ? 'COLLECTION'
        : 'SINGLE'

    const startParts = rawJson
      ? parseDateField(rawJson.startEra, rawJson.startDate, {
          year: rawJson.startYear,
          month: rawJson.startMonth,
          day: rawJson.startDay,
        })
      : null
    const endParts = rawJson
      ? parseDateField(rawJson.endEra, rawJson.endDate, {
          year: rawJson.endYear,
          month: rawJson.endMonth,
          day: rawJson.endDay,
        })
      : null
    const startBuilt = startParts
      ? buildIsoFromParts(
          startParts.era,
          startParts.year,
          startParts.month,
          startParts.day,
        )
      : fallbackYear
        ? buildIsoFromParts('AD', fallbackYear, null, null)
        : { date: null, precision: 'day' as const, signedYear: null }

    const endBuilt = endParts
      ? buildIsoFromParts(
          endParts.era,
          endParts.year,
          endParts.month,
          endParts.day,
        )
      : { date: null, precision: 'day' as const, signedYear: null }

    const validEndDate =
      startBuilt.date &&
      endBuilt.date &&
      endBuilt.date !== startBuilt.date &&
      (endBuilt.signedYear ?? 99999) >= (startBuilt.signedYear ?? -99999)
        ? endBuilt.date
        : null

    const location =
      typeof rawJson?.location === 'string' && rawJson.location.trim()
        ? rawJson.location.trim()
        : null

    const rawLat =
      typeof rawJson?.locationLatitude === 'number' &&
      Number.isFinite(rawJson.locationLatitude)
        ? rawJson.locationLatitude
        : null
    const rawLng =
      typeof rawJson?.locationLongitude === 'number' &&
      Number.isFinite(rawJson.locationLongitude)
        ? rawJson.locationLongitude
        : null
    const hasValidCoords =
      rawLat != null &&
      rawLng != null &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180 &&
      !(Math.abs(rawLat) < 0.001 && Math.abs(rawLng) < 0.001)
    const locationLatitude = hasValidCoords ? Number(rawLat.toFixed(6)) : null
    const locationLongitude = hasValidCoords ? Number(rawLng.toFixed(6)) : null
    const locationNote =
      typeof rawJson?.locationNote === 'string' && rawJson.locationNote.trim()
        ? rawJson.locationNote.trim().slice(0, 200)
        : null

    const description =
      (typeof rawJson?.description === 'string' && rawJson.description.trim()) ||
      parsedDoc.clauses
        .slice(0, 2)
        .map((clause) => clause.content)
        .join(' ')
        .slice(0, 320) ||
      `${title}에 관한 기록 초안입니다.`

    const keywords = Array.isArray(rawJson?.keywords)
      ? rawJson.keywords
          .map((kw) => String(kw ?? '').trim())
          .filter((kw) => kw.length > 0)
          .slice(0, 6)
      : []

    const normalizeOutcome = (
      val: unknown,
    ): 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL' | null => {
      const upper = String(val ?? '').trim().toUpperCase()
      return VALID_OUTCOMES.has(upper as 'VICTORY')
        ? (upper as 'VICTORY' | 'DEFEAT' | 'DRAW' | 'WITHDRAWAL')
        : null
    }

    const cleanSideName = (val: unknown): string | null =>
      typeof val === 'string' && val.trim() ? val.trim().slice(0, 80) : null

    const sides: EventFormAssistSidesDto = {
      sideAName: cleanSideName(rawJson?.sideAName),
      sideBName: cleanSideName(rawJson?.sideBName),
      sideCName: cleanSideName(rawJson?.sideCName),
      sideDName: cleanSideName(rawJson?.sideDName),
      sideAOutcome: normalizeOutcome(rawJson?.sideAOutcome),
      sideBOutcome: normalizeOutcome(rawJson?.sideBOutcome),
      sideCOutcome: normalizeOutcome(rawJson?.sideCOutcome),
      sideDOutcome: normalizeOutcome(rawJson?.sideDOutcome),
    }

    const participants = await this.matchParticipantCountries(
      Array.isArray(rawJson?.participants) ? rawJson.participants : [],
      startBuilt.signedYear,
      actorAccountId,
    )
    const step4Matched = await this.matchEventStep4Entities({
      actorAccountId,
      title,
      description,
      kind,
      eventType,
      signedEventYear: startBuilt.signedYear,
      startPoint:
        startBuilt.signedYear != null
          ? {
              signedYear: startBuilt.signedYear,
              month: startParts?.month ?? null,
              day: startParts?.day ?? null,
            }
          : null,
      endPoint:
        validEndDate && endBuilt.signedYear != null
          ? {
              signedYear: endBuilt.signedYear,
              month: endParts?.month ?? null,
              day: endParts?.day ?? null,
            }
          : null,
      matchedCountryIds: participants
        .map((part) => part.matchedCountryId)
        .filter((id): id is string => Boolean(id)),
      matchedHistoricalCountryIds: participants
        .map((part) => part.matchedHistoricalCountryId)
        .filter((id): id is string => Boolean(id)),
      participants,
      rawPersons: Array.isArray(rawJson?.persons) ? rawJson.persons : [],
      rawTreatyName:
        typeof rawJson?.treatyName === 'string' && rawJson.treatyName.trim()
          ? rawJson.treatyName.trim()
          : null,
      rawTreatySummary:
        typeof rawJson?.treatySummary === 'string' &&
        rawJson.treatySummary.trim()
          ? rawJson.treatySummary.trim().slice(0, 600)
          : null,
      rawElectionHint:
        typeof rawJson?.electionHint === 'string' && rawJson.electionHint.trim()
          ? rawJson.electionHint.trim()
          : null,
      rawOrganizations: Array.isArray(rawJson?.organizations)
        ? rawJson.organizations
        : [],
      rawMilitaryUnits: Array.isArray(rawJson?.militaryUnits)
        ? rawJson.militaryUnits
        : [],
      parentEventHint:
        (typeof rawJson?.parentEventHint === 'string' &&
        rawJson.parentEventHint.trim()
          ? rawJson.parentEventHint.trim()
          : null) ??
        dto.parentEventContext?.title?.trim() ??
        null,
      relatedEventHints: Array.isArray(rawJson?.relatedEventHints)
        ? rawJson.relatedEventHints
        : [],
    })

    const latencyMs = Date.now() - startedAt
    const eventDiagnostics: string[] = [
      `처리 모델: ${modelName} (${latencyMs}ms)`,
    ]
    if (webCheck && webCheck !== 'checked') {
      fallbackNotice = [WEB_CHECK_NOTICE[webCheck], fallbackNotice]
        .filter(Boolean)
        .join(' ')
    }
    if (webSources.length > 0) {
      eventDiagnostics.push(
        `인터넷에서 확인한 곳: ${webSources.map((source) => source.title).join(', ')}`,
      )
    }
    if (fallbackNotice) eventDiagnostics.push(fallbackNotice)
    if (errorDetail) eventDiagnostics.push(`오류 상세: ${errorDetail}`)
    if (step4Matched.unmatchedRelatedHints.length > 0) {
      eventDiagnostics.push(
        `DB에서 못 찾은 연관 사건 ${step4Matched.unmatchedRelatedHints.length}건(${step4Matched.unmatchedRelatedHints.join(', ')}) — 먼저 등록하면 다음부터 연결됩니다.`,
      )
    }
    const unmatchedParticipants = participants.filter(
      (part) => !part.matchedCountryId && !part.matchedHistoricalCountryId,
    )
    if (unmatchedParticipants.length > 0) {
      eventDiagnostics.push(
        `DB에서 못 찾은 참여국 ${unmatchedParticipants.length}건(${unmatchedParticipants.map((part) => part.name).join(', ')}) — 아래 미등록 후보에서 비슷한 나라에 잇거나 역사 국가로 등록할 수 있습니다.`,
      )
    }
    if (step4Matched.unmatchedOrganizations.length > 0) {
      eventDiagnostics.push(
        `DB에서 못 찾은 조직·정당 ${step4Matched.unmatchedOrganizations.length}건(${step4Matched.unmatchedOrganizations.map((org) => org.name).join(', ')}) — 비슷한 조직이 있으면 아래에서 잇고, 없으면 조직 메뉴에서 먼저 등록하세요.`,
      )
    }
    const matchedMilitaryUnits = step4Matched.militaryUnits ?? []
    const unmatchedMilitaryUnits = step4Matched.unmatchedMilitaryUnits ?? []
    if (unmatchedMilitaryUnits.length > 0) {
      eventDiagnostics.push(
        `DB 미등록 군부대·사령부 ${unmatchedMilitaryUnits.length}건(${unmatchedMilitaryUnits.map((unitItem) => unitItem.name).join(', ')}) — 아래 군부대 후보에서 기존 부대에 잇거나 군부대로 바로 등록·연결할 수 있습니다.`,
      )
    }
    if (step4Matched.unmatchedPersons.length > 0) {
      eventDiagnostics.push(
        `DB 미등록 핵심 인물 후보 ${step4Matched.unmatchedPersons.length}명(${step4Matched.unmatchedPersons.map((up) => up.name).join(', ')}) — 하단 빠른 생성 버튼으로 즉시 등록·연결할 수 있습니다.`,
      )
    }

    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: rawJson ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: errorDetail
        ? `[사건 등록 도우미 · 오류 폴백] ${title} · ${errorDetail.slice(0, 300)}`
        : `[사건 등록 도우미] ${title} · 참여국 ${participants.length}건 · 인물 ${step4Matched.persons.length}명`,
    })

    return {
      title,
      subtitle,
      originalTitle,
      domain,
      eventType,
      kind,
      startDate: startBuilt.date,
      startDatePrecision: startBuilt.precision,
      endDate: validEndDate,
      endDatePrecision: validEndDate ? endBuilt.precision : 'day',
      location,
      locationLatitude,
      locationLongitude,
      locationNote,
      description,
      keywords,
      participants,
      sides,
      persons: step4Matched.persons,
      unmatchedPersons: step4Matched.unmatchedPersons,
      treaty: step4Matched.treaty,
      organizations: step4Matched.organizations,
      unmatchedOrganizations: step4Matched.unmatchedOrganizations,
      militaryUnits: matchedMilitaryUnits,
      unmatchedMilitaryUnits,
      election: step4Matched.election,
      parentEvent: step4Matched.parentEvent,
      relatedEvents: step4Matched.relatedEvents,
      unmatchedRelatedEvents: step4Matched.unmatchedRelatedEvents,
      modelName,
      fallbackNotice,
      errorDetail,
      webCheck,
      webSources,
      diagnostics: eventDiagnostics,
      latencyMs,
    }
  }

  private async matchParticipantCountries(
    rawItems: Array<{
      name?: unknown
      enName?: unknown
      role?: unknown
      roleDescription?: unknown
      side?: unknown
    }>,
    signedEventYear: number | null,
    actorAccountId: string | undefined,
  ): Promise<EventFormAssistParticipantDto[]> {
    if (rawItems.length === 0) return []

    const { modern: allModern, historical: allHistorical } =
      await this.getPolityReferenceLists(actorAccountId)

    const seenKeys = new Set<string>()
    const results: EventFormAssistParticipantDto[] = []

    for (const raw of rawItems.slice(0, 6)) {
      const mention = typeof raw.name === 'string' ? raw.name.trim() : ''
      if (!mention) continue

      const rawRole = String(raw.role ?? 'PARTICIPANT').toUpperCase() as AssistParticipantRole
      const role: AssistParticipantRole = VALID_ROLES.has(rawRole)
        ? rawRole
        : 'PARTICIPANT'
      const roleDescription =
        typeof raw.roleDescription === 'string' && raw.roleDescription.trim()
          ? raw.roleDescription.trim()
          : null
      const rawSide = String(raw.side ?? '').trim().toUpperCase()
      const side: EventFormAssistSideSlot | null =
        rawSide === 'A' || rawSide === 'B' || rawSide === 'C' || rawSide === 'D'
          ? rawSide
          : null

      const norm = normalizeLookupName(mention)
      const searchNorms = [norm, ...(COUNTRY_SYNONYM_FALLBACKS[norm] ?? [])]
      // AI가 준 영문명 — 한글 표기가 조금 달라도 DB 영문명과 그대로 같으면 같은 나라다
      const enMention =
        typeof raw.enName === 'string' ? raw.enName.trim() : ''
      const enMentionKey = normalizeEnglishPolityName(enMention)
      const sameEnglishName = (enName: string | null) =>
        enMentionKey.length >= 3 &&
        Boolean(enName) &&
        normalizeEnglishPolityName(enName as string) === enMentionKey

      // 1) 역사 국가 우선 탐색 (특히 1945년 이전이거나 역사 국가명이 정확히 일치할 때)
      const histCandidates = allHistorical.filter((hist) => {
        const histNorm = normalizeLookupName(hist.name)
        const enNorm = hist.enName ? normalizeLookupName(hist.enName) : ''
        return (
          sameEnglishName(hist.enName) ||
          searchNorms.some(
            (term) =>
              histNorm === term ||
              (enNorm && enNorm === term) ||
              (term.length >= 2 &&
                (histNorm.includes(term) || term.includes(histNorm))),
          )
        )
      })

      let pickedHistId: string | null = null
      if (histCandidates.length > 0) {
        // 사건 연도와 존속 기간이 겹치는 역사 국가 우선
        const exactMatch = histCandidates.find(
          (hist) =>
            searchNorms.includes(normalizeLookupName(hist.name)) ||
            sameEnglishName(hist.enName),
        )
        const eraMatched =
          signedEventYear != null
            ? histCandidates.find((hist) => {
                const startSigned =
                  hist.startYear != null
                    ? hist.startEra === 'BC'
                      ? -hist.startYear
                      : hist.startYear
                    : -99999
                const endSigned =
                  hist.endYear != null
                    ? hist.endEra === 'BC'
                      ? -hist.endYear
                      : hist.endYear
                    : 99999
                return (
                  signedEventYear >= startSigned - 5 &&
                  signedEventYear <= endSigned + 5
                )
              })
            : null

        if (exactMatch && (signedEventYear == null || signedEventYear < 1948 || eraMatched)) {
          pickedHistId = (eraMatched ?? exactMatch).id
        } else if (eraMatched && (signedEventYear == null || signedEventYear < 1945)) {
          pickedHistId = eraMatched.id
        }
      }

      let pickedModernId: string | null = null
      if (!pickedHistId) {
        const modernExact = allModern.find((mod) => {
          const n1 = normalizeLookupName(mod.name)
          const n2 = mod.fullName ? normalizeLookupName(mod.fullName) : ''
          const n3 = mod.localName ? normalizeLookupName(mod.localName) : ''
          return searchNorms.some(
            (term) => n1 === term || n2 === term || n3 === term,
          )
        })
        const modernPartial =
          modernExact ??
          allModern.find((mod) => {
            const n1 = normalizeLookupName(mod.name)
            return searchNorms.some(
              (term) => term.length >= 2 && (n1.includes(term) || term.includes(n1)),
            )
          })
        pickedModernId = modernPartial?.id ?? null

        // 현대 국가도 못 찾았는데 역사 국가 후보가 있으면 역사 국가 채택
        if (!pickedModernId && histCandidates.length > 0) {
          pickedHistId = histCandidates[0].id
        }
      }

      const dedupeKey = pickedHistId
        ? `h:${pickedHistId}`
        : pickedModernId
          ? `m:${pickedModernId}`
          : `raw:${norm}`
      if (seenKeys.has(dedupeKey)) continue
      seenKeys.add(dedupeKey)

      // 못 맞춘 참여국 — 표기만 비슷한 기존 나라를 '이미 등록된 나라일 수 있음'으로 붙인다(자동 연결은 안 함)
      const possibleMatches =
        pickedHistId || pickedModernId
          ? undefined
          : this.findPossibleCountryMatches(
              mention,
              enMention,
              allModern,
              allHistorical,
              signedEventYear,
            )

      results.push({
        name: mention,
        role,
        roleDescription,
        side,
        matchedCountryId: pickedModernId,
        matchedHistoricalCountryId: pickedHistId,
        ...(possibleMatches ? { possibleMatches } : {}),
      })
    }

    return results
  }

  /** 못 맞춘 참여국과 표기만 비슷한 기존 나라(최대 3개) — 사건 연도에 존속한 역사 국가를 앞에 */
  private findPossibleCountryMatches(
    mention: string,
    enMention: string,
    allModern: Array<{
      id: string
      name: string
      fullName: string | null
      localName: string | null
    }>,
    allHistorical: Array<{
      id: string
      name: string
      enName: string | null
      startEra: string | null
      startYear: number | null
      endEra: string | null
      endYear: number | null
    }>,
    signedEventYear: number | null,
  ): EventFormAssistPossibleCountryMatchDto[] {
    // 한글 표기 비교 → 음역만 다른 앞 음절 비교 → AI 영문명과 DB 영문명 비교 중 가장 가까운 것
    const bestDistance = (
      names: Array<string | null>,
      enName: string | null = null,
    ) => {
      let best: number | null = null
      const consider = (distance: number | null) => {
        if (distance != null && (best == null || distance < best)) best = distance
      }
      for (const name of names) {
        if (!name) continue
        consider(looseEntityNameDistance(mention, name))
        consider(sharedCorePrefixDistance(mention, name))
      }
      if (enMention && enName) {
        consider(looseEnglishPolityDistance(enMention, enName))
      }
      return best
    }
    const signedYear = (era: string | null, year: number | null) =>
      year == null ? null : era === 'BC' ? -year : year

    const candidates: Array<
      EventFormAssistPossibleCountryMatchDto & { rank: number }
    > = []
    for (const hist of allHistorical) {
      const distance = bestDistance([hist.name], hist.enName)
      if (distance == null) continue
      const start = signedYear(hist.startEra, hist.startYear)
      const end = signedYear(hist.endEra, hist.endYear)
      const outOfEra =
        signedEventYear != null &&
        ((start != null && signedEventYear < start - 5) ||
          (end != null && signedEventYear > end + 5))
      candidates.push({
        id: hist.id,
        name: hist.name,
        isHistorical: true,
        periodLabel: formatPolityPeriod(
          { era: hist.startEra, year: hist.startYear },
          { era: hist.endEra, year: hist.endYear },
        ),
        rank: distance + (outOfEra ? 10 : 0),
      })
    }
    for (const modern of allModern) {
      const distance = bestDistance([
        modern.name,
        modern.fullName,
        modern.localName,
      ])
      if (distance == null) continue
      candidates.push({
        id: modern.id,
        name: modern.name,
        isHistorical: false,
        periodLabel: null,
        // 1945년 이전 사건이면 현대 국가는 뒤로
        rank: distance + (signedEventYear != null && signedEventYear < 1945 ? 5 : 0),
      })
    }
    return candidates
      .sort((left, right) => left.rank - right.rank)
      .slice(0, 3)
      .map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        isHistorical: candidate.isHistorical,
        periodLabel: candidate.periodLabel,
      }))
  }

  /**
   * 사건 등록 모달 4단계(진영 · 인물 · 조약 · 조직/정당 · 상위 사건 · 연관 사건) DB 정본 매칭
   */
  private async matchEventStep4Entities(params: {
    /** 요청 계정 — 군부대의 소속 나라도 이 계정 나라에서만 맞춘다 */
    actorAccountId: string | undefined
    title: string
    description: string
    kind: 'SINGLE' | 'COLLECTION'
    eventType: EventType | null
    signedEventYear: number | null
    startPoint?: EventDatePoint | null
    endPoint?: EventDatePoint | null
    matchedCountryIds?: string[]
    matchedHistoricalCountryIds?: string[]
    participants?: EventFormAssistParticipantDto[]
    rawPersons: Array<{
      name?: unknown
      originalName?: unknown
      role?: unknown
      note?: unknown
      side?: unknown
      isPowerHolder?: unknown
    }>
    rawTreatyName: string | null
    rawTreatySummary?: string | null
    rawElectionHint?: string | null
    rawOrganizations: Array<{
      name?: unknown
      role?: unknown
      side?: unknown
      kind?: unknown
    }>
    rawMilitaryUnits?: RawAssistMilitaryUnitInput[]
    parentEventHint: string | null
    relatedEventHints: Array<{
      title?: unknown
      relationRole?: unknown
      description?: unknown
    }>
  }): Promise<{
    persons: EventFormAssistPersonDto[]
    unmatchedPersons: EventFormAssistUnmatchedPersonDto[]
    treaty: EventFormAssistTreatyDto
    organizations: EventFormAssistOrgDto[]
    unmatchedOrganizations: EventFormAssistUnmatchedOrgDto[]
    militaryUnits: EventFormAssistMilitaryUnitDto[]
    unmatchedMilitaryUnits: EventFormAssistUnmatchedMilitaryUnitDto[]
    election: { id: string; name: string } | null
    parentEvent: EventFormAssistParentEventDto | null
    relatedEvents: EventFormAssistRelatedEventDto[]
    unmatchedRelatedEvents: EventFormAssistUnmatchedRelatedEventDto[]
    /** DB에서 못 찾은 연관 사건 이름 — 진단 메시지로 보여 준다 */
    unmatchedRelatedHints: string[]
  }> {
    const personMentions = params.rawPersons
      .slice(0, 6)
      .map((item) => ({
        name: typeof item.name === 'string' ? item.name.trim() : '',
        originalName:
          typeof item.originalName === 'string' && item.originalName.trim()
            ? item.originalName.trim().slice(0, 100)
            : null,
      }))
      .filter((mention) => mention.name.length >= 2)
    const personTokens = personSearchTokens(personMentions)
    const treatyTokens = extractSearchTokens(
      [params.rawTreatyName ?? '', params.title].filter(Boolean),
    )
    const orgTokens = extractSearchTokens(
      params.rawOrganizations
        .map((item) => (typeof item.name === 'string' ? item.name : ''))
        .filter(Boolean),
    )
    const eventTokens = extractSearchTokens([
      params.parentEventHint ?? '',
      params.title,
      ...params.relatedEventHints.map((item) =>
        typeof item.title === 'string' ? item.title : '',
      ),
    ])

    const needPersons = personTokens.length > 0
    const needTreaties = Boolean(
      (params.rawTreatyName || params.eventType === 'TREATY') &&
        treatyTokens.length > 0,
    )
    const needOrgs = orgTokens.length > 0
    const needEvents = Boolean(
      params.parentEventHint ||
        params.relatedEventHints.length > 0 ||
        params.kind === 'SINGLE',
    )

    // 인물은 계정별 소유, 사건은 작성자별 — 화면 목록(GET /persons · /events)과 같은 범위에서만 맞춘다.
    // 조약·조직·정당은 목록 API도 전체를 주므로 그대로 둔다.
    const actorAccountId = params.actorAccountId
    const [allPersons, allTreaties, allOrgs, allParties, allEvents] =
      await Promise.all([
        needPersons
          ? this.prisma.person.findMany({
              where: {
                ...(actorAccountId ? { accountId: actorAccountId } : {}),
                OR: personTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { surname: { contains: tok } },
                  { originalName: { contains: tok } },
                  { nicknames: { some: { nickname: { contains: tok } } } },
                  // 재위 왕호('스피티흐네프 1세')로만 불리는 인물
                  {
                    GovernmentTenures: {
                      some: { regnalName: { contains: tok } },
                    },
                  },
                ]),
              },
              select: {
                id: true,
                name: true,
                middleName: true,
                surname: true,
                originalName: true,
                nameDisplayOrder: true,
                birthEra: true,
                birthDate: true,
                deathEra: true,
                deathDate: true,
                deathDatePrecision: true,
                deathType: true,
                floruitEra: true,
                floruitStartYear: true,
                floruitEndYear: true,
                countryId: true,
                historicalCountryId: true,
                nicknames: { select: { nickname: true } },
                GovernmentTenures: {
                  select: {
                    regnalName: true,
                    endEra: true,
                    endYear: true,
                    endReason: true,
                  },
                },
              },
              take: 150,
            })
          : Promise.resolve([]),
        needTreaties
          ? this.prisma.treaty.findMany({
              where: {
                OR: treatyTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { alias: { contains: tok } },
                ]),
              },
              select: {
                id: true,
                name: true,
                alias: true,
                signDate: true,
              },
              take: 40,
            })
          : Promise.resolve([]),
        needOrgs
          ? this.prisma.organization.findMany({
              where: {
                OR: orgTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { shortName: { contains: tok } },
                  { localName: { contains: tok } },
                ]),
              },
              select: {
                id: true,
                name: true,
                shortName: true,
                localName: true,
              },
              take: 40,
            })
          : Promise.resolve([]),
        needOrgs
          ? this.prisma.politicalParty.findMany({
              where: {
                OR: orgTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { shortName: { contains: tok } },
                  { localName: { contains: tok } },
                ]),
              },
              select: {
                id: true,
                name: true,
                shortName: true,
                localName: true,
              },
              take: 40,
            })
          : Promise.resolve([]),
        needEvents
          ? this.prisma.event.findMany({
              where: {
                ...(actorAccountId ? { createdById: actorAccountId } : {}),
                deletedAt: null,
                ...(eventTokens.length > 0
                  ? {
                      OR: [
                        ...eventTokens.flatMap((tok) => [
                          { title: { contains: tok } },
                          { subtitle: { contains: tok } },
                        ]),
                        ...(params.kind === 'SINGLE' &&
                        params.signedEventYear != null
                          ? [
                              {
                                kind: 'COLLECTION' as const,
                                startYear: {
                                  lte: Math.abs(params.signedEventYear) + 5,
                                },
                              },
                            ]
                          : []),
                      ],
                    }
                  : {}),
              },
              select: {
                id: true,
                title: true,
                subtitle: true,
                kind: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
                startDate: true,
                endDate: true,
              },
              take: 120,
            })
          : Promise.resolve([]),
      ])

    const parseSide = (val: unknown): EventFormAssistSideSlot | null => {
      const sideText = String(val ?? '').trim().toUpperCase()
      return sideText === 'A' ||
        sideText === 'B' ||
        sideText === 'C' ||
        sideText === 'D'
        ? sideText
        : null
    }

    const inferOrgKindHint = (
      mention: string,
      rawKind: unknown,
    ): 'ORGANIZATION' | 'POLITICAL_PARTY' | 'COMPANY' => {
      const upper = String(rawKind ?? '').trim().toUpperCase()
      if (upper === 'COMPANY') return 'COMPANY'
      if (upper === 'POLITICAL_PARTY' || upper === 'PARTY') {
        return 'POLITICAL_PARTY'
      }
      if (
        /동인도\s*회사|남해\s*회사|주식회사|유한회사|컴퍼니|코퍼레이션|상회|은행|그룹|재벌|\b(Inc|Corp|Corporation|Company|Ltd|PLC|AG|GmbH)\b/i.test(
          mention,
        )
      ) {
        return 'COMPANY'
      }
      if (/정당|당파|국민당|노동당|공산당|민주당|보수당|자유당|사회당|공화당/.test(mention) || /[^가-힣]?[가-힣]{2,}당$/.test(mention)) {
        return 'POLITICAL_PARTY'
      }
      return 'ORGANIZATION'
    }

    // 1) 인물 매칭 — 확실하면 잇고, 표기만 비슷한 기존 인물은 미등록 후보에 '이미 등록된 인물일 수 있음'으로 붙인다
    //    (규칙은 event-person-matching.ts: 서수 분리·이름만·별칭·재위 왕호·원어 이름·표기 흔들림)
    const signedYearOf = (
      era: string | null,
      date: Date | null,
      fallbackYear: number | null,
      fallbackEra: string | null,
    ): number | null => {
      if (date) return (era === 'BC' ? -1 : 1) * date.getUTCFullYear()
      if (fallbackYear != null) return (fallbackEra === 'BC' ? -1 : 1) * fallbackYear
      return null
    }
    const personPool = allPersons.map((personRow) => {
      const westernFull = [personRow.name, personRow.middleName, personRow.surname]
        .filter(Boolean)
        .join(' ')
      const koreanFull = `${personRow.surname ?? ''}${personRow.name}`
      const displayName =
        personRow.nameDisplayOrder === 'western'
          ? westernFull || personRow.name
          : koreanFull || personRow.name
      const matchRow: EventPersonMatchRow = {
        name: personRow.name,
        middleName: personRow.middleName,
        surname: personRow.surname,
        originalName: personRow.originalName,
        nameDisplayOrder: personRow.nameDisplayOrder,
        nicknames: personRow.nicknames.map((nickRow) => nickRow.nickname),
        regnalNames: personRow.GovernmentTenures.map(
          (tenureRow) => tenureRow.regnalName ?? '',
        ).filter(Boolean),
        birthYear: signedYearOf(
          personRow.birthEra,
          personRow.birthDate,
          personRow.floruitStartYear,
          personRow.floruitEra,
        ),
        deathYear: signedYearOf(
          personRow.deathEra,
          personRow.deathDate,
          personRow.floruitEndYear,
          personRow.floruitEra,
        ),
      }
      const roleSnapshot: PersonRoleContextSnapshot = {
        deathPoint: personRow.deathDate
          ? {
              signedYear:
                (personRow.deathEra === 'BC' ? -1 : 1) *
                personRow.deathDate.getUTCFullYear(),
              month:
                personRow.deathDatePrecision === 'year'
                  ? null
                  : personRow.deathDate.getUTCMonth() + 1,
              day:
                personRow.deathDatePrecision === 'year' ||
                personRow.deathDatePrecision === 'month'
                  ? null
                  : personRow.deathDate.getUTCDate(),
            }
          : null,
        deathType: personRow.deathType ?? null,
        tenures: personRow.GovernmentTenures.map((tenureRow) => ({
          signedEndYear:
            tenureRow.endYear != null
              ? (tenureRow.endEra === 'BC' ? -1 : 1) * tenureRow.endYear
              : null,
          endReason: tenureRow.endReason ?? null,
        })),
      }
      return { person: personRow, displayName, matchRow, roleSnapshot }
    })

    const effectiveEventStart: EventDatePoint | null =
      params.startPoint ??
      (params.signedEventYear != null
        ? { signedYear: params.signedEventYear, month: null, day: null }
        : null)
    const effectiveEventEnd: EventDatePoint | null = params.endPoint ?? null

    const matchedPersons: EventFormAssistPersonDto[] = []
    const unmatchedPersons: EventFormAssistUnmatchedPersonDto[] = []
    const seenPersonIds = new Set<string>()
    const seenUnmatchedNames = new Set<string>()
    for (const rawP of params.rawPersons.slice(0, 6)) {
      const mention = typeof rawP.name === 'string' ? rawP.name.trim() : ''
      if (mention.length < 2) continue
      const targetNorm = normalizeLookupName(mention)
      if (!targetNorm) continue
      const mentionOriginalName =
        typeof rawP.originalName === 'string' && rawP.originalName.trim()
          ? rawP.originalName.trim().slice(0, 100)
          : null

      const scoredCandidates = personPool
        .filter((entry) => !seenPersonIds.has(entry.person.id))
        .map((entry) => ({
          ...entry,
          verdict: matchEventPersonCandidate(
            { name: mention, originalName: mentionOriginalName },
            entry.matchRow,
            params.signedEventYear,
          ),
        }))
        .filter(
          (entry): entry is typeof entry & {
            verdict: NonNullable<typeof entry.verdict>
          } => entry.verdict !== null,
        )
        .sort((left, right) => right.verdict.score - left.verdict.score)

      const best = scoredCandidates.find(
        (entry) => entry.verdict.kind === 'confident',
      )
      const isPowerHolder = Boolean(rawP.isPowerHolder)
      const rawRole =
        typeof rawP.role === 'string' && rawP.role.trim()
          ? rawP.role.trim().slice(0, 95)
          : null
      const cleanNote =
        typeof rawP.note === 'string' && rawP.note.trim()
          ? clipToSentence(rawP.note.trim(), 280)
          : null
      const cleanRole = refineEventPersonRole({
        rawRole,
        isPowerHolder,
        mentionName: mention,
        matchedDisplayName: best?.displayName ?? null,
        eventTitle: params.title,
        eventDescription: params.description,
        eventType: params.eventType,
        eventStart: effectiveEventStart,
        eventEnd: effectiveEventEnd,
        personSnapshot: best?.roleSnapshot ?? null,
      })
      if (!best) {
        if (!seenUnmatchedNames.has(targetNorm)) {
          seenUnmatchedNames.add(targetNorm)
          const possibleMatches = scoredCandidates
            .filter((entry) => entry.verdict.kind === 'possible')
            .slice(0, 3)
            .map((entry) => ({
              personId: entry.person.id,
              name: entry.displayName,
              originalName: entry.person.originalName ?? null,
              lifeLabel: formatLifeLabel(
                entry.matchRow.birthYear,
                entry.matchRow.deathYear,
              ),
              countryId: entry.person.countryId ?? null,
              historicalCountryId: entry.person.historicalCountryId ?? null,
            }))
          unmatchedPersons.push({
            name: mention.slice(0, 60),
            originalName: mentionOriginalName,
            role: cleanRole,
            note: cleanNote,
            side: parseSide(rawP.side),
            isPowerHolder,
            possibleMatches,
          })
        }
        continue
      }
      seenPersonIds.add(best.person.id)
      matchedPersons.push({
        personId: best.person.id,
        name: best.displayName,
        role: cleanRole,
        note: cleanNote,
        side: parseSide(rawP.side),
        isPowerHolder,
        countryId: best.person.countryId ?? null,
        historicalCountryId: best.person.historicalCountryId ?? null,
      })
    }

    // 2) 조약 매칭 (기존 정본 조약 연결 또는 신규 생성 초안)
    let treaty: EventFormAssistTreatyDto = { mode: 'none' }
    const treatyQuery =
      params.rawTreatyName ||
      (params.eventType === 'TREATY' &&
      /조약|협정|협약|강화|화약|휴전|의정서/.test(params.title)
        ? params.title
        : null)
    if (treatyQuery) {
      const tNorm = normalizeLookupName(treatyQuery)
      const matchedTreaty = allTreaties
        .map((tr) => {
          const nNorm = normalizeLookupName(tr.name)
          const aNorm = tr.alias ? normalizeLookupName(tr.alias) : ''
          let score = 0
          if (nNorm === tNorm || (aNorm && aNorm === tNorm)) score = 100
          else if (
            tNorm.length >= 3 &&
            (nNorm.includes(tNorm) ||
              tNorm.includes(nNorm) ||
              (aNorm.length >= 3 &&
                (aNorm.includes(tNorm) || tNorm.includes(aNorm))))
          ) {
            score = 75
          }
          if (score === 0) return null
          if (params.signedEventYear != null && tr.signDate) {
            const trYear = tr.signDate.getUTCFullYear()
            const diff = Math.abs(trYear - params.signedEventYear)
            if (diff > 12) return null
            score += Math.max(0, 20 - diff * 2)
          }
          return { tr, score }
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort((left, right) => right.score - left.score)[0]

      if (matchedTreaty) {
        treaty = {
          mode: 'link',
          treatyId: matchedTreaty.tr.id,
          treatyName: matchedTreaty.tr.name,
        }
      } else if (
        params.eventType === 'TREATY' ||
        /조약|협정|협약|강화|화약|휴전|의정서/.test(treatyQuery)
      ) {
        treaty = {
          mode: 'create',
          name: treatyQuery.slice(0, 120),
          ...(params.rawTreatySummary
            ? { summary: params.rawTreatySummary }
            : {}),
        }
      }
    }

    // 3) 조직 · 정당 매칭 — 정규 군부대·사령부가 organizations에 잘못 들어온 경우는 군부대 파이프라인으로 구출하고,
    //    진짜 조직·정당·기업 중 못 찾은 것만 unmatchedOrganizations로 남긴다
    const matchedOrgs: EventFormAssistOrgDto[] = []
    let unmatchedOrganizations: EventFormAssistUnmatchedOrgDto[] = []
    const rescuedMilitaryUnits: RawAssistMilitaryUnitInput[] = []
    const seenOrgKeys = new Set<string>()
    for (const rawOrg of params.rawOrganizations.slice(0, 6)) {
      const mention = typeof rawOrg.name === 'string' ? rawOrg.name.trim() : ''
      if (mention.length < 2) continue
      const oNorm = normalizeLookupName(mention)
      const rawRole = String(rawOrg.role ?? 'PARTICIPANT')
        .trim()
        .toUpperCase()
      const role = VALID_ORG_ROLES.has(rawRole as 'PRINCIPAL')
        ? (rawRole as EventFormAssistOrgDto['role'])
        : 'PARTICIPANT'
      const side = parseSide(rawOrg.side)

      const foundOrg =
        allOrgs.find((org) => {
          const n1 = normalizeLookupName(org.name)
          const n2 = org.shortName ? normalizeLookupName(org.shortName) : ''
          const n3 = org.localName ? normalizeLookupName(org.localName) : ''
          return n1 === oNorm || n2 === oNorm || n3 === oNorm
        }) ??
        allOrgs.find((org) => {
          const n1 = normalizeLookupName(org.name)
          return oNorm.length >= 3 && (n1.includes(oNorm) || oNorm.includes(n1))
        })

      if (foundOrg) {
        const key = `org:${foundOrg.id}`
        if (!seenOrgKeys.has(key)) {
          seenOrgKeys.add(key)
          matchedOrgs.push({
            id: foundOrg.id,
            name: foundOrg.name,
            role,
            side,
            isPoliticalParty: false,
          })
        }
        continue
      }

      const foundParty =
        allParties.find((pt) => {
          const n1 = normalizeLookupName(pt.name)
          const n2 = pt.shortName ? normalizeLookupName(pt.shortName) : ''
          const n3 = pt.localName ? normalizeLookupName(pt.localName) : ''
          return n1 === oNorm || n2 === oNorm || n3 === oNorm
        }) ??
        allParties.find((pt) => {
          const n1 = normalizeLookupName(pt.name)
          return oNorm.length >= 3 && (n1.includes(oNorm) || oNorm.includes(n1))
        })

      if (foundParty) {
        const key = `party:${foundParty.id}`
        if (!seenOrgKeys.has(key)) {
          seenOrgKeys.add(key)
          matchedOrgs.push({
            id: foundParty.id,
            name: foundParty.name,
            role,
            side,
            isPoliticalParty: true,
          })
        }
        continue
      }

      if (looksLikeRegularMilitaryUnit(mention, rawOrg.kind)) {
        rescuedMilitaryUnits.push({
          name: mention,
          side: rawOrg.side,
        })
        continue
      }

      const unmatchedKey = `raw:${oNorm}`
      if (seenOrgKeys.has(unmatchedKey)) continue
      seenOrgKeys.add(unmatchedKey)
      unmatchedOrganizations.push({
        name: mention.slice(0, 80),
        role,
        side,
        kindHint: inferOrgKindHint(mention, rawOrg.kind),
        possibleMatches: [],
      })
    }

    // 3-2) 군부대·사령부(MilitaryUnit) 정본 매칭 (직접 추출된 militaryUnits + organizations에서 구출한 부대 + DB 군부대 대조)
    const combinedRawMilitaryUnits: RawAssistMilitaryUnitInput[] = [
      ...(params.rawMilitaryUnits ?? []),
      ...rescuedMilitaryUnits,
    ]
    const shouldQueryMilitaryUnits =
      combinedRawMilitaryUnits.length > 0 || unmatchedOrganizations.length > 0
    const dbMilitaryUnits: MilitaryUnitDbRow[] =
      shouldQueryMilitaryUnits && this.prisma.militaryUnit?.findMany
        ? await this.prisma.militaryUnit
            .findMany({
              select: {
                id: true,
                name: true,
                nameLocal: true,
                nameEn: true,
                abbreviation: true,
                nickname: true,
                unitType: true,
                branch: true,
                countryId: true,
                historicalCountryId: true,
                country: { select: { name: true } },
                historicalCountry: { select: { name: true } },
              },
              take: 3000,
            })
            .catch(() => [])
        : []

    // 패턴에 안 걸렸더라도 DB MilitaryUnit에 이미 정확히 등록되어 있는 부대명이면 unmatchedOrganizations에서 구출
    if (unmatchedOrganizations.length > 0 && dbMilitaryUnits.length > 0) {
      const dbUnitNameSet = new Set(
        dbMilitaryUnits.flatMap((unitRow) =>
          [
            unitRow.name,
            unitRow.nameLocal,
            unitRow.nameEn,
            unitRow.abbreviation,
            unitRow.nickname,
          ]
            .filter((val): val is string => Boolean(val && val.trim().length >= 2))
            .map((val) => normalizeLookupName(val)),
        ),
      )
      const stillOrganizations: EventFormAssistUnmatchedOrgDto[] = []
      for (const unmatchedOrg of unmatchedOrganizations) {
        if (dbUnitNameSet.has(normalizeLookupName(unmatchedOrg.name))) {
          combinedRawMilitaryUnits.push({
            name: unmatchedOrg.name,
            side: unmatchedOrg.side,
          })
        } else {
          stillOrganizations.push(unmatchedOrg)
        }
      }
      unmatchedOrganizations = stillOrganizations
    }

    let matchedMilitaryUnits: EventFormAssistMilitaryUnitDto[] = []
    let unmatchedMilitaryUnits: EventFormAssistUnmatchedMilitaryUnitDto[] = []
    if (combinedRawMilitaryUnits.length > 0) {
      const { modern: allModern, historical: allHistorical } =
        await this.getPolityReferenceLists(params.actorAccountId)
      const unitMatchResult = matchEventMilitaryUnits({
        rawUnits: combinedRawMilitaryUnits,
        dbUnits: dbMilitaryUnits,
        participants: params.participants ?? [],
        allModern,
        allHistorical,
        signedEventYear: params.signedEventYear,
      })
      matchedMilitaryUnits = unitMatchResult.militaryUnits
      unmatchedMilitaryUnits = unitMatchResult.unmatchedMilitaryUnits
    }

    // 못 찾은 조직 — 표기만 비슷한 기존 조직·정당을 후보로. 검색어 포함 검색으로는 표기 흔들림이
    // 안 걸리므로 전체 목록(수십 건)을 받아 비교한다
    if (unmatchedOrganizations.length > 0) {
      const [everyOrg, everyParty] = await Promise.all([
        this.prisma.organization.findMany({
          select: { id: true, name: true, shortName: true, localName: true },
          take: 3000,
        }),
        this.prisma.politicalParty.findMany({
          select: { id: true, name: true, shortName: true, localName: true },
          take: 3000,
        }),
      ])
      for (const unmatched of unmatchedOrganizations) {
        const nearest = (names: Array<string | null>) =>
          names.reduce<number | null>((best, name) => {
            if (!name) return best
            const distance = looseEntityNameDistance(unmatched.name, name)
            return distance != null && (best == null || distance < best)
              ? distance
              : best
          }, null)
        unmatched.possibleMatches = [
          ...everyOrg.map((org) => ({
            id: org.id,
            name: org.name,
            isPoliticalParty: false,
            distance: nearest([org.name, org.shortName, org.localName]),
          })),
          ...everyParty.map((party) => ({
            id: party.id,
            name: party.name,
            isPoliticalParty: true,
            distance: nearest([party.name, party.shortName, party.localName]),
          })),
        ]
          .filter((candidate) => candidate.distance != null)
          .sort((left, right) => (left.distance ?? 0) - (right.distance ?? 0))
          .slice(0, 3)
          .map((candidate) => ({
            id: candidate.id,
            name: candidate.name,
            isPoliticalParty: candidate.isPoliticalParty,
          }))
      }
    }

    // 4) 상위 사건(COLLECTION) 및 연관 사건(원인·배경·결과·동시대) 정본 매칭
    const selfNorm = normalizeLookupName(params.title)
    const eventSignedStart = (ev: (typeof allEvents)[number]): number | null => {
      if (ev.startYear != null) {
        return ev.startEra === 'BC' ? -ev.startYear : ev.startYear
      }
      if (ev.startDate) return ev.startDate.getUTCFullYear()
      return null
    }
    const eventSignedEnd = (ev: (typeof allEvents)[number]): number | null => {
      if (ev.endYear != null) {
        return ev.endEra === 'BC' ? -ev.endYear : ev.endYear
      }
      if (ev.endDate) return ev.endDate.getUTCFullYear()
      return eventSignedStart(ev)
    }
    const formatEventSpanLabel = (
      ev: (typeof allEvents)[number],
    ): string | undefined => {
      const sy = eventSignedStart(ev)
      if (sy == null) return undefined
      const fmt = (yearNum: number) =>
        yearNum < 0 ? `기원전 ${Math.abs(yearNum)}년` : `${yearNum}`
      const ey = eventSignedEnd(ev)
      return ey != null && ey !== sy ? `${fmt(sy)} ~ ${fmt(ey)}` : fmt(sy)
    }

    let parentEvent: EventFormAssistParentEventDto | null = null
    if (params.kind === 'SINGLE') {
      const collectionPool = allEvents.filter(
        (ev) =>
          ev.kind === 'COLLECTION' && normalizeLookupName(ev.title) !== selfNorm,
      )
      const hintNorm = params.parentEventHint
        ? normalizeLookupName(params.parentEventHint)
        : ''
      const textNorm = normalizeLookupName(
        `${params.title} ${params.description}`,
      )

      const bestParent = collectionPool
        .map((ev) => {
          const evTitleNorm = normalizeLookupName(ev.title)
          const evSubNorm = ev.subtitle ? normalizeLookupName(ev.subtitle) : ''
          let score = 0
          if (hintNorm) {
            if (evTitleNorm === hintNorm || (evSubNorm && evSubNorm === hintNorm)) {
              score = 100
            } else if (
              hintNorm.length >= 3 &&
              (evTitleNorm.includes(hintNorm) || hintNorm.includes(evTitleNorm))
            ) {
              score = 80
            }
          }
          if (
            score === 0 &&
            evTitleNorm.length >= 3 &&
            textNorm.includes(evTitleNorm)
          ) {
            score = 72
          }
          if (score === 0) return null

          const sy = eventSignedStart(ev)
          const ey = eventSignedEnd(ev)
          if (params.signedEventYear != null && sy != null) {
            const upper = ey ?? sy
            if (
              params.signedEventYear < sy - 4 ||
              params.signedEventYear > upper + 4
            ) {
              return null
            }
            score += 20
          }
          return { ev, score }
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort((left, right) => right.score - left.score)[0]

      if (bestParent) {
        parentEvent = {
          id: bestParent.ev.id,
          title: bestParent.ev.title,
        }
      }
    }

    // 3-b) 선거(ELECTION) 정본 매칭 — 국가·투표 연도(±1년)·명칭 유사도로 자동 연결
    let election: { id: string; name: string } | null = null
    const electionQueryText =
      params.rawElectionHint ||
      (params.eventType === 'ELECTION' ? params.title : null)
    if (
      electionQueryText &&
      typeof this.prisma.election?.findMany === 'function'
    ) {
      const countryIds = params.matchedCountryIds ?? []
      const histCountryIds = params.matchedHistoricalCountryIds ?? []
      const electionOr: Array<Record<string, unknown>> = []
      if (countryIds.length > 0) {
        electionOr.push({ countryId: { in: countryIds } })
      }
      if (histCountryIds.length > 0) {
        electionOr.push({ historicalCountryId: { in: histCountryIds } })
      }
      for (const tok of extractSearchTokens([electionQueryText, params.title])) {
        electionOr.push({ name: { contains: tok } })
        electionOr.push({ shortName: { contains: tok } })
      }
      const candidateElections =
        electionOr.length > 0
          ? await this.prisma.election
              .findMany({
                where: { OR: electionOr },
                select: {
                  id: true,
                  name: true,
                  shortName: true,
                  pollDate: true,
                  countryId: true,
                  historicalCountryId: true,
                },
                take: 40,
              })
              .catch(() => [])
          : []
      const targetNorm = normalizeLookupName(electionQueryText)
      const titleNorm = normalizeLookupName(params.title)
      const bestElection = candidateElections
        .map((el) => {
          const nNorm = normalizeLookupName(el.name)
          const sNorm = el.shortName ? normalizeLookupName(el.shortName) : ''
          let score = 0
          if (
            nNorm === targetNorm ||
            nNorm === titleNorm ||
            (sNorm && (sNorm === targetNorm || sNorm === titleNorm))
          ) {
            score = 100
          } else if (
            (targetNorm.length >= 3 &&
              (nNorm.includes(targetNorm) || targetNorm.includes(nNorm))) ||
            (titleNorm.length >= 3 &&
              (nNorm.includes(titleNorm) || titleNorm.includes(nNorm)))
          ) {
            score = 75
          }
          const pollYear = el.pollDate ? el.pollDate.getUTCFullYear() : null
          const countryMatched =
            (el.countryId != null && countryIds.includes(el.countryId)) ||
            (el.historicalCountryId != null &&
              histCountryIds.includes(el.historicalCountryId))
          if (params.signedEventYear != null && pollYear != null) {
            const diff = Math.abs(pollYear - params.signedEventYear)
            if (diff > 2) return null
            if (diff === 0 && countryMatched && score === 0 && params.eventType === 'ELECTION') {
              score = 65
            } else if (diff <= 1) {
              score += 20 - diff * 10
            }
          }
          if (countryMatched) score += 15
          return score >= 65 ? { el, score } : null
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort((left, right) => right.score - left.score)[0]
      if (bestElection) {
        election = {
          id: bestElection.el.id,
          name: bestElection.el.name,
        }
      }
    }

    const relatedEvents: EventFormAssistRelatedEventDto[] = []
    const unmatchedRelatedEvents: EventFormAssistUnmatchedRelatedEventDto[] = []
    const unmatchedRelatedHints: string[] = []
    const seenRelatedIds = new Set<string>(
      parentEvent ? [parentEvent.id] : [],
    )
    const resolveRelationRole = (
      rawRoleValue: unknown,
      candidateYear?: number | null,
    ): {
      relationType: EventFormAssistRelatedEventDto['relationType']
      direction: EventFormAssistRelatedEventDto['direction']
    } => {
      const roleUpper = String(rawRoleValue ?? 'CAUSE')
        .trim()
        .toUpperCase()
      if (roleUpper === 'BACKGROUND') {
        return { relationType: 'INFLUENCED', direction: 'incoming' }
      }
      if (roleUpper === 'EFFECT') {
        return { relationType: 'LED_TO', direction: 'outgoing' }
      }
      if (roleUpper === 'CONCURRENT') {
        return { relationType: 'CONCURRENT', direction: 'outgoing' }
      }
      if (
        candidateYear != null &&
        params.signedEventYear != null &&
        candidateYear > params.signedEventYear
      ) {
        return { relationType: 'LED_TO', direction: 'outgoing' }
      }
      return { relationType: 'LED_TO', direction: 'incoming' }
    }

    for (const rawRel of params.relatedEventHints.slice(0, 5)) {
      const relTitle =
        typeof rawRel.title === 'string' ? rawRel.title.trim() : ''
      if (relTitle.length < 2) continue
      const rNorm = normalizeLookupName(relTitle)
      if (!rNorm || rNorm === selfNorm) continue
      const cleanRelDesc =
        typeof rawRel.description === 'string' && rawRel.description.trim()
          ? rawRel.description.trim().slice(0, 160)
          : ''

      const bestRel = allEvents
        .map((ev) => {
          if (seenRelatedIds.has(ev.id)) return null
          const evNorm = normalizeLookupName(ev.title)
          if (evNorm === selfNorm) return null
          let score = Math.max(
            scoreEventTitleMatch(relTitle, ev.title),
            ev.subtitle ? scoreEventTitleMatch(relTitle, ev.subtitle) : 0,
          )
          if (score === 0) return null

          const sy = eventSignedStart(ev)
          if (params.signedEventYear != null && sy != null) {
            const diff = Math.abs(sy - params.signedEventYear)
            if (diff > 80) return null
            score += Math.max(0, 20 - Math.floor(diff / 4))
          }
          return { ev, sy, score }
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort((left, right) => right.score - left.score)[0]

      if (!bestRel) {
        unmatchedRelatedHints.push(relTitle)
        const { relationType, direction } = resolveRelationRole(
          rawRel.relationRole,
        )
        const looseMatches = allEvents
          .map((ev) => {
            if (seenRelatedIds.has(ev.id)) return null
            const evNorm = normalizeLookupName(ev.title)
            if (evNorm === selfNorm) return null
            const distance = Math.min(
              looseEntityNameDistance(relTitle, ev.title) ?? 99,
              ev.subtitle
                ? (looseEntityNameDistance(relTitle, ev.subtitle) ?? 99)
                : 99,
            )
            if (distance >= 99) return null
            const sy = eventSignedStart(ev)
            if (
              params.signedEventYear != null &&
              sy != null &&
              Math.abs(sy - params.signedEventYear) > 80
            ) {
              return null
            }
            return { ev, distance }
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
          .sort((left, right) => left.distance - right.distance)
          .slice(0, 3)
          .map(({ ev }) => ({
            id: ev.id,
            title: ev.title,
            dateLabel: formatEventSpanLabel(ev),
          }))
        unmatchedRelatedEvents.push({
          title: relTitle.slice(0, 100),
          relationType,
          direction,
          description: cleanRelDesc,
          ...(looseMatches.length > 0 ? { possibleMatches: looseMatches } : {}),
        })
        continue
      }
      seenRelatedIds.add(bestRel.ev.id)

      const { relationType, direction } = resolveRelationRole(
        rawRel.relationRole,
        bestRel.sy,
      )

      relatedEvents.push({
        relatedEventId: bestRel.ev.id,
        title: bestRel.ev.title,
        dateLabel: formatEventSpanLabel(bestRel.ev),
        startYear: bestRel.sy,
        relationType,
        direction,
        description: cleanRelDesc,
      })
    }

    return {
      persons: matchedPersons,
      unmatchedPersons,
      treaty,
      organizations: matchedOrgs,
      unmatchedOrganizations,
      militaryUnits: matchedMilitaryUnits,
      unmatchedMilitaryUnits,
      election,
      parentEvent,
      relatedEvents,
      unmatchedRelatedEvents,
      unmatchedRelatedHints,
    }
  }

  /**
   * 사건 상세 페이지 전용: 사건의 정본 데이터(참여국·인물·상위 사건·연관 사건·조약)를 바탕으로
   * 배경(background)·전개(narrative)·여파(aftermath) 개괄 요약과 번호 단락 초안을 생성한다.
   */
  async assistEventNarrative(
    dto: EventNarrativeAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventNarrativeAssistResponseDto> {
    const startedAt = Date.now()
    const eventId = dto.eventId?.trim() ?? ''
    if (!eventId) {
      throw new BadRequestException('대상 사건 ID가 필요합니다.')
    }

    const targetKind: 'background' | 'narrative' | 'aftermath' =
      dto.targetKind === 'narrative' || dto.targetKind === 'aftermath'
        ? dto.targetKind
        : 'background'

    const eventRecord = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        parentEvent: { select: { title: true, description: true } },
        childEvents: {
          select: { title: true, startYear: true },
          orderBy: { startYear: 'asc' },
          take: 10,
        },
        countryRelations: {
          include: {
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
          take: 10,
        },
        persons: {
          include: {
            person: {
              select: {
                surname: true,
                middleName: true,
                name: true,
                nameDisplayOrder: true,
              },
            },
          },
          take: 10,
        },
        treatyLinks: {
          include: {
            treaty: { select: { name: true, summary: true } },
          },
          take: 5,
        },
        relatedByEvents: {
          include: {
            event: { select: { title: true, startYear: true } },
          },
          take: 6,
        },
        relatedEvents: {
          include: {
            relatedEvent: { select: { title: true, startYear: true } },
          },
          take: 6,
        },
        sides: {
          select: { name: true, outcome: true },
          orderBy: { sortOrder: 'asc' },
          take: 4,
        },
      },
    })

    if (!eventRecord) {
      throw new BadRequestException('사건 정보를 찾을 수 없습니다.')
    }

    const focusRaw = dto.focusPrompt?.trim() ?? ''
    const parsedFocus = parseStructuredDocument({
      title: eventRecord.title,
      rawText: focusRaw || eventRecord.title,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedFocus.normalizedText,
      actorAccountId,
    )

    const formatYearPart = (
      era: string | null,
      yearVal: number | null,
      monthVal: number | null,
      dayVal: number | null,
    ): string | null => {
      if (yearVal == null) return null
      const prefix = era === 'BC' ? '기원전 ' : ''
      const mPart = monthVal != null ? ` ${monthVal}월` : ''
      const dPart = dayVal != null ? ` ${dayVal}일` : ''
      return `${prefix}${yearVal}년${mPart}${dPart}`
    }

    const startLabel = formatYearPart(
      eventRecord.startEra,
      eventRecord.startYear,
      eventRecord.startMonth,
      eventRecord.startDay,
    )
    const endLabel = formatYearPart(
      eventRecord.endEra,
      eventRecord.endYear,
      eventRecord.endMonth,
      eventRecord.endDay,
    )
    const periodLine =
      startLabel && endLabel && startLabel !== endLabel
        ? `${startLabel} ~ ${endLabel}`
        : (startLabel ?? '연대 미상')

    const countryLines = eventRecord.countryRelations
      .map((rel) => {
        const cname = rel.historicalCountry?.name ?? rel.country?.name ?? ''
        if (!cname) return null
        const roleInfo = [rel.role, rel.roleDescription]
          .filter(Boolean)
          .join(' — ')
        return roleInfo ? `${cname} (${roleInfo})` : cname
      })
      .filter((line): line is string => Boolean(line))

    const personLines = eventRecord.persons
      .map((rel) => {
        const pr = rel.person
        if (!pr) return null
        const fullName =
          pr.nameDisplayOrder === 'western'
            ? [pr.name, pr.middleName, pr.surname].filter(Boolean).join(' ')
            : `${pr.surname ?? ''}${pr.name}`
        return rel.role ? `${fullName} (${rel.role})` : fullName
      })
      .filter((line): line is string => Boolean(line))

    const sideLines = eventRecord.sides.map((sideItem) =>
      sideItem.outcome ? `${sideItem.name} [${sideItem.outcome}]` : sideItem.name,
    )

    const priorEventLines = eventRecord.relatedByEvents.map((edge) =>
      edge.relationDescription
        ? `${edge.event.title}: ${edge.relationDescription}`
        : edge.event.title,
    )

    const followEventLines = eventRecord.relatedEvents.map((edge) =>
      edge.relationDescription
        ? `${edge.relatedEvent.title}: ${edge.relationDescription}`
        : edge.relatedEvent.title,
    )

    const treatyLines = eventRecord.treatyLinks.map((tl) =>
      tl.treaty.summary
        ? `${tl.treaty.name} (${tl.treaty.summary.slice(0, 120)})`
        : tl.treaty.name,
    )

    // 내부 Hybrid RAG 코퍼스(사료 인용·조약 조항·선행/관련 사건 단락·정량 측정값) 검색 결합
    const signedStartForCutoff = toSignedYear(
      eventRecord.startEra,
      eventRecord.startYear,
    )
    const ragQueryTerms = [
      eventRecord.title,
      targetKind === 'background'
        ? eventRecord.relatedByEvents.map((rel) => rel.event.title).join(' ')
        : targetKind === 'aftermath'
          ? [
              ...eventRecord.treatyLinks.map((tl) => tl.treaty.name),
              ...eventRecord.relatedEvents.map(
                (rel) => rel.relatedEvent.title,
              ),
            ].join(' ')
          : eventRecord.childEvents.map((ch) => ch.title).join(' '),
      focusRaw.slice(0, 200),
    ]
      .filter(Boolean)
      .join(' ')

    const [ragHits, eventObservations] = await Promise.all([
      this.vectorService
        .searchHybrid({
          query: ragQueryTerms,
          actorAccountId,
          includeSecretClauses: false,
          // 배경 작성 시에는 해당 사건 발발 연도 이후의 후대 스포일러 청크 유입 방지
          signedCutoffYear:
            targetKind === 'background' ? signedStartForCutoff : null,
          topK: 6,
          mode: 'v3',
        })
        .catch(() => []),
      this.prisma.observation.findMany({
        where: { subjectType: 'EVENT', subjectId: eventId },
        include: { metric: { select: { name: true, unit: true } } },
        take: 8,
      }),
    ])

    const relevantRagHits = ragHits
      .filter(
        (hit) =>
          !(hit.docKind === 'EVENT_SECTION' &&
            hit.subjectId === eventId &&
            hit.locator === '개요·배경'),
      )
      .slice(0, 5)

    const groundedRefs: EventNarrativeGroundedRefDto[] = relevantRagHits.map(
      (hit, idx) => ({
        refKey: `C${idx + 1}`,
        title: hit.title,
        locator: hit.locator,
        docKind: hit.docKind,
      }),
    )

    const ragContextBlock =
      relevantRagHits.length > 0
        ? [
            '[아카이브 등록 사료·조약·연관 기록 근거 (작성 시 최우선 반영)]',
            ...relevantRagHits.map(
              (hit, idx) =>
                `- [C${idx + 1}] (${hit.docKind}) ${hit.title}${hit.locator ? ` · ${hit.locator}` : ''}: ${hit.snippet}`,
            ),
          ].join('\n')
        : ''

    const observationBlock =
      eventObservations.length > 0
        ? [
            '[등록된 정량 지표 정본 (추측 대신 아래 수치만 인용)]',
            ...eventObservations.map((obs) => {
              const unitStr = obs.metric.unit ? ` ${obs.metric.unit}` : ''
              const valStr =
                obs.value != null
                  ? `${obs.approx ? '약 ' : ''}${String(obs.value)}${unitStr}`
                  : obs.low != null && obs.high != null
                    ? `${String(obs.low)}~${String(obs.high)}${unitStr}`
                    : '기록값'
              return `- ${obs.metric.name}: ${valStr}${obs.estimateRole ? ` [${obs.estimateRole}]` : ''}${obs.qualifier ? ` (${obs.qualifier})` : ''}`
            }),
          ].join('\n')
        : ''

    /* 줄 맨 앞 '* 항목: 내용'은 굵은 항목 목록으로, 나머지는 빈 줄로 문단을 나눈다(narrative-text-html) */
    const toHtmlParagraphs = narrativeTextToHtml

    const kindKorLabel =
      targetKind === 'background'
        ? '배경'
        : targetKind === 'narrative'
          ? '전개'
          : '여파'

    let modelName = 'papyrus-narrative-assist-fallback'
    let fallbackNotice: string | null = null
    let leadSummaryHtml = ''
    let sections: EventNarrativeSectionItemDto[] = []

    if (!parsedFocus.containsSecretClause && this.geminiClient.isConfigured()) {
      const narrativeSchema: Record<string, unknown> = {
        type: 'OBJECT',
        properties: {
          leadSummary: { type: 'STRING' },
          sections: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                title: { type: 'STRING' },
                content: { type: 'STRING' },
              },
              required: ['title', 'content'],
            },
          },
        },
        required: ['leadSummary', 'sections'],
      }

      const roleSpecificGuide =
        targetKind === 'background'
          ? [
              '작성 대상: 이 사건의 [배경 (Background)] 섹션입니다.',
              '1. leadSummary(배경 개괄 요약, 200~350자 1문단): 이미 상단에 있는 사건 개요(description)의 첫 문장을 절대 그대로 반복하지 말고, 사건이 터지기 직전의 시대적·구조적 모순과 당사국 간 핵심 갈등 구도, 직접적 촉발 원인을 집약해 서술하십시오.',
              '2. sections(세부 배경 단락, 3개): 시간·주제 흐름에 따라 (1) 구조적·제도적 배경 및 선행 갈등의 누적, (2) 당사국·세력 간 외교·군사·정치적 이해관계 충돌, (3) 사건 발발 직전의 직접적 도화선 순으로 나누어 작성하십시오.',
              '3. 각 단락의 title에는 핵심 소제목과 해당 배경 시기를 괄호로 함께 적으면 타임라인에 자동 표시됩니다 (예: "제국 내 종교·영방 갈등의 심화 (1618-1635)", "동맹 교섭과 개전 직전의 위기 (1643)"). 시기가 불명확하면 제목만 깔끔하게 적으십시오.',
              '4. 각 단락의 content는 백과사전·사학 개설서처럼 중립적이고 밀도 있는 한국어 산문(4~6문장, 최소 300자 — 300~500자, 필요 시 문단 구분은 빈 줄 \\n\\n 사용)으로 작성하고, 확인되지 않은 추측 수치는 적지 마십시오.',
            ].join('\n')
          : targetKind === 'narrative'
            ? [
                '작성 대상: 이 사건의 [전개 (Development)] 번호 단락입니다.',
                '1. leadSummary(200~350자 1문단)에는 사건이 어떻게 시작해 어떤 국면을 거쳐 어떻게 끝났는지 전체 흐름을 요약하십시오. 사건 개요(description)의 문장을 되풀이하지 마십시오.',
                '2. sections(3~4개)는 발단 → 주요 국면 전환 → 결정적 분수령 및 결말 순으로 시간순 정리하고, title 끝에 시점/연도를 괄호로 표기하십시오(예: "도나우강 도하와 기습 (907년 7월 4일)").',
                '3. 각 단락의 content는 누가·언제·어디서·어떻게 움직였는지 구체적 날짜·지명·인물·부대·수치를 들어 4~6문장, 최소 300자(300~500자)의 중립적 한국어 산문으로 쓰고, 확인되지 않은 수치는 적지 마십시오.',
              ].join('\n')
            : [
                '작성 대상: 이 사건의 [여파 (Aftermath)] 섹션입니다.',
                '1. leadSummary(200~350자 1문단)에는 사건 종결 직후의 직접적 결과와 세력 균형·제도 변화를 개괄하십시오.',
                '2. sections(3개)에는 (1) 단기적 전후 처리·조약 이행, (2) 중기적 정치·외교·군사적 재편, (3) 장기적 사회·문화적 파장과 역사적 평가를 나누어 서술하고, title 끝에 해당 시기를 괄호로 표기하십시오.',
                '3. 각 단락의 content는 구체적 연도·인물·조약·제도를 들어 4~6문장, 최소 300자(300~500자)의 중립적 한국어 산문으로 쓰고, 확인되지 않은 추측은 적지 마십시오.',
              ].join('\n')

      /* 사용자가 고른 작성 양식 — '요약+항목'이면 단락 본문을 요약 문단 + '* 항목: 내용' 목록으로 */
      const outlineGuide =
        dto.format === 'outline'
          ? [
              '[작성 양식: 요약+항목 — 위의 "4~6문장 산문" 지시보다 이 양식을 우선합니다]',
              '각 단락의 content는 다음 순서로 쓰십시오: (1) 그 단락의 핵심을 2~3문장(120~250자)으로 요약한 문단 하나, (2) 이어서 줄마다 "* 항목명: 내용" 형식의 목록 3~5줄.',
              '항목명은 2~12자의 명사구(예: "묵살 표기", "소련 참전")로 쓰고, 내용은 구체적 날짜·인물·지명·수치를 담은 1~2문장으로 쓰십시오. 목록 줄은 반드시 줄 맨 앞 "* "로 시작하고 항목명 뒤에 ": "를 붙이십시오.',
              'leadSummary는 목록 없이 한 문단 산문으로 쓰십시오.',
            ].join('\n')
          : ''

      const systemInstruction = [
        '당신은 역사·국가·법제 지식 아카이브 플랫폼 Papyrus의 사건 서사 편찬 어시스턴트입니다.',
        '등록된 사건 메타데이터와 연결된 국가·인물·상위/선행 사건 맥락을 바탕으로 정확하고 품격 있는 한국어 아카이브 본문을 작성하십시오.',
        roleSpecificGuide,
        outlineGuide,
      ]
        .filter(Boolean)
        .join('\n')

      const contextLines = [
        `사건명: ${eventRecord.title}${eventRecord.subtitle ? ` (${eventRecord.subtitle})` : ''}`,
        `시기: ${periodLine}`,
        eventRecord.location
          ? `장소: ${eventRecord.location}${eventRecord.locationNote ? ` (${eventRecord.locationNote})` : ''}`
          : '',
        eventRecord.parentEvent
          ? `소속 상위 사건: ${eventRecord.parentEvent.title}`
          : '',
        eventRecord.description
          ? `현재 사건 개요(중복 회피 참고용): ${eventRecord.description}`
          : '',
        countryLines.length > 0
          ? `참여 국가 및 역할: ${countryLines.join(', ')}`
          : '',
        sideLines.length > 0 ? `대립 진영: ${sideLines.join(' vs ')}` : '',
        personLines.length > 0 ? `관련 인물: ${personLines.join(', ')}` : '',
        priorEventLines.length > 0
          ? `연결된 선행·배경 사건: ${priorEventLines.join(' / ')}`
          : '',
        followEventLines.length > 0
          ? `연결된 후속·관련 사건: ${followEventLines.join(' / ')}`
          : '',
        treatyLines.length > 0 ? `관련 조약: ${treatyLines.join(' / ')}` : '',
        eventRecord.childEvents.length > 0
          ? `하위 사건 목록: ${eventRecord.childEvents.map((ch) => ch.title).join(', ')}`
          : '',
        ragContextBlock,
        observationBlock,
        focusRaw
          ? `사용자 추가 작성 요청·참고 메모:\n${wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 8000))}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: contextLines,
          responseJsonSchema: narrativeSchema,
          temperature: 0.2,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        const parsedJson = tryParseJson<{
          leadSummary?: string
          sections?: Array<{ title?: string; content?: string }>
        }>(restored)

        if (parsedJson) {
          if (
            typeof parsedJson.leadSummary === 'string' &&
            parsedJson.leadSummary.trim()
          ) {
            leadSummaryHtml = toHtmlParagraphs(parsedJson.leadSummary.trim())
          }
          if (Array.isArray(parsedJson.sections)) {
            sections = parsedJson.sections
              .slice(0, 5)
              .map((sec) => ({
                title: typeof sec.title === 'string' ? sec.title.trim() : '',
                contentHtml:
                  typeof sec.content === 'string'
                    ? toHtmlParagraphs(sec.content.trim())
                    : '',
              }))
              .filter(
                (sec) => sec.title.length > 0 && sec.contentHtml.length > 0,
              )
          }
          modelName = cloudRes.modelName
          fallbackNotice = cloudRes.fallbackNotice
        }
      } catch {
        // fallback handled below
      }
    }

    if (!leadSummaryHtml && sections.length === 0) {
      const fallbackActors =
        countryLines.length > 0
          ? `${countryLines.slice(0, 3).join(', ')} 등 주요 당사국 간 이해관계가 맞물린 가운데 `
          : ''
      leadSummaryHtml = toHtmlParagraphs(
        `${eventRecord.title} 이전 시기에는 ${fallbackActors}선행 정세 변화와 제도·외교적 갈등이 누적되며 사건의 직접적인 배경이 형성되었습니다.`,
      )
      sections = [
        {
          title: '선행 정세와 갈등 구도',
          contentHtml: toHtmlParagraphs(
            focusRaw ||
              `${periodLine} 무렵 ${eventRecord.parentEvent ? `${eventRecord.parentEvent.title}의 전개 속에서 ` : ''}당사국 간 정치·외교적 긴장이 누적되었습니다.`,
          ),
        },
      ]
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: modelName.startsWith('gemini')
        ? 'GEMINI_CLOUD'
        : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedFocus.containsSecretClause,
      externalCallBlocked: parsedFocus.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedFocus.promptInjectionDetected,
      promptSourceForHash: `${eventRecord.title}:${focusRaw}`.slice(0, 2000),
      latencyMs,
      note: `[사건 ${kindKorLabel} AI 초안] ${eventRecord.title} · 단락 ${sections.length}건`,
    })

    return {
      targetKind,
      leadSummaryHtml,
      sections,
      groundedRefs,
      modelName,
      fallbackNotice,
      latencyMs,
    }
  }

  /**
   * 사건 상세 본문(배경·전개·여파)에 이미 적혀 있는 내용을 읽다가 궁금한 구절이나 맥락을 질문하면,
   * 1) 이해를 돕는 상세 해설(answer)과
   * 2) 기존 본문과 중복 없이 바로 이어 달 수 있는 아카이브 산문체 보충 문단(appendDraft)을 함께 생성한다.
   */
  async assistEventNarrativeQa(
    dto: EventNarrativeQaRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventNarrativeQaResponseDto> {
    const startedAt = Date.now()
    const eventId = dto.eventId?.trim() ?? ''
    const questionRaw = dto.question?.trim() ?? ''
    if (!eventId) {
      throw new BadRequestException('대상 사건 ID가 필요합니다.')
    }
    if (!questionRaw) {
      throw new BadRequestException('궁금한 질문을 입력해 주세요.')
    }

    const targetKind: 'background' | 'narrative' | 'aftermath' =
      dto.targetKind === 'narrative' || dto.targetKind === 'aftermath'
        ? dto.targetKind
        : 'background'

    const eventRecord = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        parentEvent: { select: { title: true } },
        countryRelations: {
          include: {
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
          take: 10,
        },
        persons: {
          include: {
            person: {
              select: {
                surname: true,
                middleName: true,
                name: true,
                nameDisplayOrder: true,
              },
            },
          },
          take: 10,
        },
        treatyLinks: {
          include: {
            treaty: { select: { name: true, summary: true } },
          },
          take: 6,
        },
        relatedByEvents: {
          include: {
            event: { select: { title: true } },
          },
          take: 6,
        },
        relatedEvents: {
          include: {
            relatedEvent: { select: { title: true } },
          },
          take: 6,
        },
        eventSections: {
          orderBy: { order: 'asc' },
        },
      },
    })

    if (!eventRecord) {
      throw new BadRequestException('사건 정보를 찾을 수 없습니다.')
    }

    const stripTags = (html: string | null | undefined): string =>
      (html ?? '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    /* 줄 맨 앞 '* 항목: 내용'은 굵은 항목 목록으로, 나머지는 빈 줄로 문단을 나눈다(narrative-text-html) */
    const toHtmlParagraphs = narrativeTextToHtml

    const kindKorLabel =
      targetKind === 'background'
        ? '배경'
        : targetKind === 'narrative'
          ? '전개'
          : '여파'

    const leadSourceHtml =
      dto.currentLeadHtml !== undefined
        ? dto.currentLeadHtml
        : targetKind === 'background'
          ? eventRecord.background
          : targetKind === 'aftermath'
            ? eventRecord.aftermath
            : null

    const dbFilteredSections = eventRecord.eventSections.filter((sec) => {
      const normalizedType = (sec.sectionType ?? '').toLowerCase()
      if (targetKind === 'background') return normalizedType === 'background'
      if (targetKind === 'aftermath') return normalizedType === 'aftermath'
      return normalizedType !== 'background' && normalizedType !== 'aftermath'
    })

    const effectiveSections =
      dto.currentSections && dto.currentSections.length > 0
        ? dto.currentSections
        : dbFilteredSections.map((sec) => ({
            title: sec.title ?? '',
            contentHtml: sec.content ?? '',
          }))

    const leadPlain = stripTags(leadSourceHtml)
    const sectionPlainLines = effectiveSections
      .map((sec, idx) => {
        const cleanBody = stripTags(sec.contentHtml)
        if (!cleanBody && !sec.title.trim()) return ''
        return `[${idx + 1}단락: ${sec.title.trim() || '제목 없음'}] ${cleanBody}`
      })
      .filter(Boolean)

    const existingProseBlock = [
      leadPlain ? `[현재 ${kindKorLabel} 개괄 요약]\n${leadPlain}` : '',
      sectionPlainLines.length > 0
        ? `[현재 작성된 ${kindKorLabel} 단락 목록]\n${sectionPlainLines.join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    const selectedExcerpt = dto.selectedExcerpt?.trim() || null
    const parsedInput = parseStructuredDocument({
      title: eventRecord.title,
      rawText: [questionRaw, selectedExcerpt ?? ''].filter(Boolean).join('\n'),
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      [
        `질문: ${parsedInput.normalizedText}`,
        existingProseBlock ? `\n${existingProseBlock.slice(0, 5000)}` : '',
      ].join('\n'),
      actorAccountId,
    )

    const signedStart = toSignedYear(
      eventRecord.startEra,
      eventRecord.startYear,
    )
    const ragQuery = [
      eventRecord.title,
      selectedExcerpt ?? '',
      questionRaw,
    ]
      .filter(Boolean)
      .join(' ')

    const ragHits = await this.vectorService
      .searchHybrid({
        query: ragQuery,
        actorAccountId,
        includeSecretClauses: false,
        signedCutoffYear: targetKind === 'background' ? signedStart : null,
        topK: 5,
        mode: 'v3',
      })
      .catch(() => [])

    const groundedRefs: EventNarrativeGroundedRefDto[] = ragHits.map(
      (hit, idx) => ({
        refKey: `C${idx + 1}`,
        title: hit.title,
        locator: hit.locator,
        docKind: hit.docKind,
      }),
    )

    const ragPromptLines =
      ragHits.length > 0
        ? [
            '[아카이브 내 연관 사료·조약·사건 근거]',
            ...ragHits.map(
              (hit, idx) =>
                `- [C${idx + 1}] (${hit.docKind}) ${hit.title}${hit.locator ? ` · ${hit.locator}` : ''}: ${hit.snippet}`,
            ),
          ].join('\n')
        : ''

    const countrySummary = eventRecord.countryRelations
      .map(
        (rel) =>
          rel.historicalCountry?.name ?? rel.country?.name ?? '',
      )
      .filter(Boolean)
      .join(', ')

    const historyTurns = (dto.history ?? []).slice(-3)
    const historyBlock =
      historyTurns.length > 0
        ? [
            '[이전 문답 맥락]',
            ...historyTurns.map(
              (turn, idx) =>
                `Q${idx + 1}: ${turn.question}\nA${idx + 1}: ${turn.answer.slice(0, 800)}`,
            ),
          ].join('\n')
        : ''

    const focusParagraphRawTitle =
      dto.paragraphTitle?.trim() ||
      (dto.targetSectionIndex != null &&
      effectiveSections[dto.targetSectionIndex]
        ? effectiveSections[dto.targetSectionIndex].title.trim()
        : '')
    // 목록은 '* 항목: 내용' 줄로 남겨 보여 준다 — 업그레이드본이 같은 양식을 이어 쓰게
    const focusParagraphPlain = htmlToNarrativeText(
      dto.paragraphContentHtml ??
        (dto.targetSectionIndex != null &&
        effectiveSections[dto.targetSectionIndex]
          ? effectiveSections[dto.targetSectionIndex].contentHtml
          : leadSourceHtml),
    )

    let modelName = 'papyrus-narrative-qa-guard'
    let fallbackNotice: string | null = null
    let answer = ''
    let upgradedTitle = focusParagraphRawTitle || `${kindKorLabel} 단락`
    let upgradedContentHtml = ''
    let appendTitle = `${kindKorLabel} 보충`
    let appendContentHtml = ''
    let followUpSuggestions: string[] = []

    if (!parsedInput.containsSecretClause && this.geminiClient.isConfigured()) {
      const qaSchema: Record<string, unknown> = {
        type: 'OBJECT',
        properties: {
          answer: { type: 'STRING' },
          upgradedTitle: { type: 'STRING' },
          upgradedContent: { type: 'STRING' },
          appendContent: { type: 'STRING' },
          followUpSuggestions: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: [
          'answer',
          'upgradedTitle',
          'upgradedContent',
          'appendContent',
          'followUpSuggestions',
        ],
      }

      const targetHint = focusParagraphPlain
        ? [
            `=== [업그레이드 대상 현재 단락 (기준 원문)] ===`,
            `현재 단락 제목: ${focusParagraphRawTitle || '(제목 없음)'}`,
            `현재 단락 본문:\n${focusParagraphPlain}`,
          ].join('\n')
        : ''

      const systemInstruction = [
        '당신은 역사·국가·법제 지식 아카이브 Papyrus의 단락 심화 해설 및 문장 업그레이드 어시스턴트입니다.',
        `사용자가 사건 「${eventRecord.title}」의 [${kindKorLabel}] 내 특정 단락에 적혀 있는 내용을 읽다가 궁금한 점을 질문하고, 그 단락 자체를 더 탄탄하게 업그레이드하려 합니다. 가장 중요한 결과물은 사용자의 궁금증을 충분히 풀어 주는 해설(answer)입니다 — 짧게 요약하고 넘어가지 마십시오.`,
        '반드시 다음 결과물들을 한국어 JSON으로 작성하십시오:',
        '1. answer (궁금증 해소용 해설 — 핵심!, 최소 500자 · 500~1000자, 6~12문장): 질문(과 지목 구절)에 대해 역사 개설서를 처음 읽는 사람도 이해할 수 있게 충분히 풀어 설명하십시오. 다음 흐름을 따르되 각 덩어리 사이는 빈 줄(\\n\\n)로 나누어 2~4문단으로 쓰십시오: ① 질문에 대한 결론을 첫 한두 문장에서 바로 밝히고, ② 그렇게 된 배경·구조적 원인(제도·경제·종교·외교 등)을, ③ 구체적 경위(누가·언제·어디서·무엇을 했는지, 연도·인물·지명·조약 등)를, ④ 그 결과와 이 사건 흐름 속에서의 의미를 설명하십시오. 단락이나 질문에 나오는 낯선 제도·관직·용어가 있으면 한 문장으로 뜻을 풀어 주십시오. 단락 원문을 그대로 되풀이하지 말고 원문에 없는 설명을 보태십시오. 아카이브 근거([C1] 등)가 부합하면 해당 문장 끝에 [C1]을 표기하고, 불확실한 수치·날짜는 추측하지 말고 학계 견해가 갈리면 그렇다고 밝히십시오. 해설체(~이다/~였다)로 쓰고 "네," 같은 맞장구로 시작하지 마십시오.',
        '2. upgradedTitle + upgradedContent (해당 단락 자체의 통합 업그레이드본): **[업그레이드 대상 현재 단락]에 이미 적혀 있는 모든 핵심 사실·흐름을 빠뜨리지 않고 그대로 유지하면서**, 방금 질문·해설을 통해 보충된 구체적 원인·경위·제도·당사자 맥락을 문장 흐름 속에 매끄럽게 녹여 **이 단락 전체를 한 단계 더 깊이 있고 완성도 높은 백과사전식 아카이브 산문(240~520자, 필요 시 문단 구분 \\n\\n)으로 업그레이드**하십시오. 현재 단락에 "* 항목: 내용" 목록 줄이 있으면 산문으로 풀지 말고 같은 목록 양식(줄 맨 앞 "* ", 항목명 뒤 ": ")을 그대로 유지하며 항목을 보강하십시오. 구어체("네, ~입니다")는 절대 쓰지 말고, 다른 인접 단락에 이미 있는 내용은 중복하지 마십시오.',
        '3. upgradedTitle은 기존 단락 제목의 주제와 시기 표기(예: "광저우 공행 무역과 은 유출 위기 (1757-1838)")를 유지하거나 보강된 내용에 맞게 더 정확히 다듬으십시오.',
        '4. appendContent (보충 문단만 따로 뗀 1~2문장 요약): 기존 단락 원문을 유지한 채 맨 끝에만 짧게 덧붙이고 싶을 때 쓸 수 있는 보충 문장(100~200자)을 작성하십시오.',
        '5. followUpSuggestions: 이 단락을 읽는 사용자가 이어서 물어보거나 추가로 보강할 만한 짧은 심화 질문 2~3개를 작성하십시오.',
      ].join('\n')

      const userPrompt = [
        `사건명: ${eventRecord.title}${eventRecord.subtitle ? ` (${eventRecord.subtitle})` : ''}`,
        eventRecord.startYear
          ? `사건 연도: ${eventRecord.startEra === 'BC' ? '기원전 ' : ''}${eventRecord.startYear}년`
          : '',
        countrySummary ? `참여국: ${countrySummary}` : '',
        eventRecord.description ? `사건 요약: ${eventRecord.description}` : '',
        targetHint,
        selectedExcerpt
          ? `사용자가 이 단락에서 드래그해 지목한 구절: “${selectedExcerpt}”`
          : '',
        historyBlock,
        ragPromptLines,
        wrapUntrustedDocumentBoundary(piiSession.maskedText),
      ]
        .filter(Boolean)
        .join('\n\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: qaSchema,
          temperature: 0.15,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        const parsedQa = tryParseJson<{
          answer?: string
          upgradedTitle?: string
          upgradedContent?: string
          appendContent?: string
          followUpSuggestions?: string[]
        }>(restored)

        if (parsedQa && parsedQa.answer?.trim()) {
          answer = parsedQa.answer.trim()
          upgradedTitle =
            parsedQa.upgradedTitle?.trim().slice(0, 120) ||
            focusParagraphRawTitle ||
            `${kindKorLabel} 단락`
          upgradedContentHtml = toHtmlParagraphs(
            parsedQa.upgradedContent?.trim() ||
              [focusParagraphPlain, parsedQa.appendContent?.trim() ?? '']
                .filter(Boolean)
                .join('\n\n'),
          )
          appendTitle = upgradedTitle
          appendContentHtml = toHtmlParagraphs(
            parsedQa.appendContent?.trim() || parsedQa.answer.trim(),
          )
          followUpSuggestions = Array.isArray(parsedQa.followUpSuggestions)
            ? parsedQa.followUpSuggestions
                .map((item) => String(item ?? '').trim())
                .filter((item) => item.length > 0)
                .slice(0, 3)
            : []
          modelName = cloudRes.modelName
          fallbackNotice = cloudRes.fallbackNotice
        }
      } catch {
        // fallback below
      }
    }

    if (!answer) {
      const refSummary =
        ragHits.length > 0
          ? ragHits
              .slice(0, 3)
              .map(
                (hit, idx) =>
                  `• ${hit.title}${hit.locator ? ` (${hit.locator})` : ''}: ${hit.snippet} [C${idx + 1}]`,
              )
              .join('\n')
          : `${eventRecord.title}의 등록된 ${kindKorLabel} 및 연관 사건 기록을 바탕으로 추가 사료 대조가 필요한 항목입니다.`
      answer = selectedExcerpt
        ? `선택하신 구절(“${selectedExcerpt.slice(0, 60)}”)과 관련하여 등록된 아카이브 근거는 다음과 같습니다.\n${refSummary}`
        : `질문하신 내용과 관련된 아카이브 근거 요약입니다.\n${refSummary}`
      const extraNote =
        ragHits[0]?.snippet ||
        `${questionRaw}에 관한 세부 경위가 함께 검토된다.`
      upgradedTitle = focusParagraphRawTitle || `${kindKorLabel} 단락`
      upgradedContentHtml = toHtmlParagraphs(
        [focusParagraphPlain, extraNote].filter(Boolean).join('\n\n'),
      )
      appendTitle = upgradedTitle
      appendContentHtml = toHtmlParagraphs(extraNote)
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'RAG_QUERY',
      routeKind: modelName.startsWith('gemini')
        ? 'GEMINI_CLOUD'
        : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedInput.containsSecretClause,
      externalCallBlocked: parsedInput.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedInput.promptInjectionDetected,
      promptSourceForHash: `${eventId}:${questionRaw}:${selectedExcerpt ?? ''}`.slice(
        0,
        2000,
      ),
      latencyMs,
      referencedEntityIds: [eventId, ...ragHits.map((hit) => hit.subjectId)],
      note: `[단락 질문·업그레이드] ${eventRecord.title} · 근거 ${groundedRefs.length}건`,
    })

    return {
      targetKind,
      answer,
      upgradedParagraph: {
        title: upgradedTitle,
        contentHtml: upgradedContentHtml,
      },
      appendDraft: {
        title: appendTitle,
        contentHtml: appendContentHtml,
      },
      followUpSuggestions,
      groundedRefs,
      modelName,
      fallbackNotice,
      latencyMs,
    }
  }
}
