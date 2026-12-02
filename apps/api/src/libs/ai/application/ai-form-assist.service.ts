import { BadRequestException, Injectable } from '@nestjs/common'
import type { EventDomain, EventType } from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'

import type {
  AssistParticipantRole,
  CountryLawQaRequestDto,
  CountryLawQaResponseDto,
  CountryLawReferenceItemDto,
  EventFormAssistOrgDto,
  EventFormAssistParentEventDto,
  EventFormAssistParticipantDto,
  EventFormAssistPersonDto,
  EventFormAssistRelatedEventDto,
  EventFormAssistRequestDto,
  EventFormAssistResponseDto,
  EventFormAssistSidesDto,
  EventFormAssistTreatyDto,
  EventNarrativeAssistRequestDto,
  EventNarrativeAssistResponseDto,
  EventNarrativeGroundedRefDto,
  EventNarrativeQaRequestDto,
  EventNarrativeQaResponseDto,
  EventNarrativeSectionItemDto,
  LawBatchDraftItemDto,
  LawBatchParseRequestDto,
  LawBatchParseResponseDto,
  LawFormAssistRequestDto,
  LawFormAssistResponseDto,
  PiiCategory,
  TreatyBatchParseRequestDto,
  TreatyBatchParseResponseDto,
  TreatyTermDraftItemDto,
} from '../domain/ai.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import {
  QdrantVectorService,
  toSignedYear,
} from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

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
    domain: { type: 'STRING' },
    eventType: { type: 'STRING', nullable: true },
    kind: { type: 'STRING' },
    startEra: { type: 'STRING', nullable: true },
    startYear: { type: 'INTEGER', nullable: true },
    startMonth: { type: 'INTEGER', nullable: true },
    startDay: { type: 'INTEGER', nullable: true },
    endEra: { type: 'STRING', nullable: true },
    endYear: { type: 'INTEGER', nullable: true },
    endMonth: { type: 'INTEGER', nullable: true },
    endDay: { type: 'INTEGER', nullable: true },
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
          role: { type: 'STRING' },
          roleDescription: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
        },
        required: ['name', 'role'],
      },
    },
    sideAName: { type: 'STRING', nullable: true },
    sideBName: { type: 'STRING', nullable: true },
    sideAOutcome: { type: 'STRING', nullable: true },
    sideBOutcome: { type: 'STRING', nullable: true },
    persons: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          role: { type: 'STRING', nullable: true },
          side: { type: 'STRING', nullable: true },
          isPowerHolder: { type: 'BOOLEAN', nullable: true },
        },
        required: ['name'],
      },
    },
    treatyName: { type: 'STRING', nullable: true },
    organizations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          role: { type: 'STRING', nullable: true },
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
  required: [
    'title',
    'domain',
    'kind',
    'description',
    'keywords',
    'participants',
  ],
}

const LAW_ASSIST_JSON_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    lawTypeName: { type: 'STRING', nullable: true },
    historicalCountryName: { type: 'STRING', nullable: true },
    startDateIso: { type: 'STRING', nullable: true },
    endDateIso: { type: 'STRING', nullable: true },
    articleNumber: { type: 'INTEGER', nullable: true },
    paragraphNumber: { type: 'INTEGER', nullable: true },
    yeas: { type: 'INTEGER', nullable: true },
    nays: { type: 'INTEGER', nullable: true },
    abstentions: { type: 'INTEGER', nullable: true },
    summary: { type: 'STRING' },
    note: { type: 'STRING', nullable: true },
  },
  required: ['name', 'summary'],
}

interface RawEventAssistJson {
  title?: unknown
  subtitle?: unknown
  domain?: unknown
  eventType?: unknown
  kind?: unknown
  startEra?: unknown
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
    role?: unknown
    roleDescription?: unknown
    side?: unknown
  }>
  sideAName?: unknown
  sideBName?: unknown
  sideAOutcome?: unknown
  sideBOutcome?: unknown
  persons?: Array<{
    name?: unknown
    role?: unknown
    side?: unknown
    isPowerHolder?: unknown
  }>
  treatyName?: unknown
  organizations?: Array<{
    name?: unknown
    role?: unknown
    side?: unknown
  }>
  parentEventHint?: unknown
  relatedEventHints?: Array<{
    title?: unknown
    relationRole?: unknown
    description?: unknown
  }>
}

interface RawLawAssistJson {
  name?: unknown
  lawTypeName?: unknown
  historicalCountryName?: unknown
  startDateIso?: unknown
  endDateIso?: unknown
  articleNumber?: unknown
  paragraphNumber?: unknown
  yeas?: unknown
  nays?: unknown
  abstentions?: unknown
  summary?: unknown
  note?: unknown
}

function buildIsoFromParts(
  eraRaw: unknown,
  yearRaw: unknown,
  monthRaw: unknown,
  dayRaw: unknown,
): { date: string | null; precision: 'year' | 'month' | 'day'; signedYear: number | null } {
  const yearNum =
    typeof yearRaw === 'number' && Number.isFinite(yearRaw) && yearRaw > 0
      ? Math.trunc(yearRaw)
      : null
  if (!yearNum) {
    return { date: null, precision: 'day', signedYear: null }
  }
  const isBc = String(eraRaw ?? 'AD').toUpperCase() === 'BC'
  const signedYear = isBc ? -yearNum : yearNum
  const monthNum =
    typeof monthRaw === 'number' && monthRaw >= 1 && monthRaw <= 12
      ? Math.trunc(monthRaw)
      : null
  const dayNum =
    monthNum != null &&
    typeof dayRaw === 'number' &&
    dayRaw >= 1 &&
    dayRaw <= 31
      ? Math.trunc(dayRaw)
      : null

  const precision: 'year' | 'month' | 'day' =
    monthNum == null ? 'year' : dayNum == null ? 'month' : 'day'
  const paddedYear = String(yearNum).padStart(4, '0')
  const paddedMonth = String(monthNum ?? 1).padStart(2, '0')
  const paddedDay = String(dayNum ?? 1).padStart(2, '0')
  const isoStr = `${isBc ? '-' : ''}${paddedYear}-${paddedMonth}-${paddedDay}`

  return { date: isoStr, precision, signedYear }
}

function normalizeYmd(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const match = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(trimmed)
  if (!match) return null
  const yearNum = Number.parseInt(match[1], 10)
  if (!Number.isFinite(yearNum) || yearNum < 1000 || yearNum > 2100) return null
  const monthNum = match[2]
    ? Math.min(12, Math.max(1, Number.parseInt(match[2], 10)))
    : 1
  const dayNum = match[3]
    ? Math.min(31, Math.max(1, Number.parseInt(match[3], 10)))
    : 1
  return `${String(yearNum).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
}

function normalizeLookupName(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/[()（）·\-]/g, '').toLowerCase()
}

const COUNTRY_SYNONYM_FALLBACKS: Record<string, string[]> = {
  대영제국: ['영국', '그레이트브리튼'],
  영국제국: ['영국'],
  대일본제국: ['일본제국', '일본'],
  일제: ['일본제국', '일본'],
  나치독일: ['독일제3제국', '독일'],
  독일제국: ['프로이센', '독일'],
  바이마르공화국: ['독일'],
  프랑스제3공화국: ['프랑스'],
  프랑스제1제국: ['프랑스'],
  소련: ['소비에트연방', '소비에트사회주의공화국연방', '러시아'],
  소비에트연방: ['소련', '러시아'],
  러시아제국: ['러시아'],
  미합중국: ['미국'],
  중화인민공화국: ['중국'],
  중화민국: ['대만', '중국'],
}

function tryParseJson<T>(text: string): T | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    return null
  }
}

function extractSearchTokens(rawMentions: string[]): string[] {
  const tokens = new Set<string>()
  for (const mention of rawMentions) {
    const trimmed = mention.trim()
    if (trimmed.length >= 2) {
      tokens.add(trimmed)
    }
    const parts = trimmed
      .replace(/[()[\]「」『』·,.:]/g, ' ')
      .split(/\s+/)
      .map((part) => part.trim())
      .filter(
        (part) =>
          part.length >= 2 &&
          !/^(제?\d+[차세조년]|조약|협정|전쟁|전투|사건|공화국|제국|왕국)$/.test(
            part,
          ),
      )
    for (const part of parts) {
      tokens.add(part)
      if (/^[가-힣]{3,5}$/.test(part)) {
        tokens.add(part.slice(1))
      }
    }
  }
  return [...tokens].slice(0, 18)
}

@Injectable()
export class AiFormAssistService {
  private polityRefCache: {
    expiresAt: number
    modern: Array<{
      id: string
      name: string
      fullName: string | null
      localName: string | null
    }>
    historical: Array<{
      id: string
      name: string
      enName: string | null
      startEra: string | null
      startYear: number | null
      endEra: string | null
      endYear: number | null
    }>
  } | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly vectorService: QdrantVectorService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  private async getPolityReferenceLists() {
    if (this.polityRefCache && this.polityRefCache.expiresAt > Date.now()) {
      return this.polityRefCache
    }
    const [modern, historical] = await Promise.all([
      this.prisma.country.findMany({
        select: { id: true, name: true, fullName: true, localName: true },
      }),
      this.prisma.historicalCountry.findMany({
        select: {
          id: true,
          name: true,
          enName: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
      }),
    ])
    this.polityRefCache = {
      expiresAt: Date.now() + 5 * 60_000,
      modern,
      historical,
    }
    return this.polityRefCache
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
    let fallbackNotice: string | null = null
    let rawJson: RawEventAssistJson | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const systemInstruction = [
        '당신은 역사·국제관계·법제 아카이브 플랫폼 Papyrus의 사건 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 사건명, 한 줄 설명, 또는 사료/백과 원문을 분석하여 3단계(기본·참여국)와 4단계(진영·인물·조약·상위/연관 사건·위치 좌표) 전체 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. domain은 반드시 다음 9개 중 하나만 사용: POLITICS, DIPLOMACY, MILITARY, ECONOMY, SOCIETY, CULTURE, RELIGION, SCIENCE, OTHER.',
        '2. eventType은 다음 중 가장 알맞은 하나를 선택(없으면 null): WAR, BATTLE, UPRISING, ATTACK, PROTEST_VIOLENCE, POLITICAL_VIOLENCE, MOBILIZATION, MILITARY_FORMATION, TREATY, SUMMIT, WAR_DECLARATION, DECLARATION, VISIT, CRISIS, EXPANSION, STATEHOOD, TERRITORY, POWER_CHANGE, POWER_STRUGGLE, ELECTION, LAW_POLICY, INSTITUTION, INCIDENT, MOVEMENT, PARTY_RALLY, JUSTICE, ARREST_DETENTION, CRIME, COMPANY, MARKET, PRODUCT, CONSTRUCTION, DISASTER, DISCOVERY, CREATION, PRESS_PUBLICATION, CONVERSION, MIGRATION, PERSONAL.',
        '3. kind는 전쟁·장기 위기·연속 캠페인처럼 하위 사건을 거느리는 큰 사건이면 COLLECTION, 단일 전투·조약·법령·회담·사건이면 SINGLE.',
        '4. 날짜는 역사적 사실에 부합하는 연(startYear)·월(startMonth, 모르면 null)·일(startDay, 모르면 null)과 기원(startEra: AD 또는 BC)을 채우십시오. 당일 사건이면 endYear는 null로 두십시오.',
        '5. participants에는 핵심 관련 국가(당대 역사 국가명 우선, 예: 청나라, 조선, 대영제국, 트란실바니아 공국, 신성 로마 제국, 스웨덴 제국, 바이마르 공화국 등; 현대 사건이면 대한민국, 미국 등)를 1~6개 넣고, role은 INITIATOR, TARGET, PARTICIPANT, ALLY, ADVERSARY, MEDIATOR, FOUNDED, DISSOLVED 중 하나, roleDescription에는 핵심 행동(20~50자), 대립 구도가 있는 사건이면 side에 A(주도·공격·동맹 제1진영) 또는 B(방어·대상·상대 제2진영)를 지정하십시오.',
        '6. [4단계 진영] 전쟁·전투·봉기·내분·위기 등 양측 대립 구도가 있는 사건이면 sideAName(1편 진영명, 예: 반합스부르크 동맹군)과 sideBName(2편 진영명, 예: 합스부르크 제국군), 그리고 역사적 결말이 명확할 때 sideAOutcome·sideBOutcome(VICTORY, DEFEAT, DRAW, WITHDRAWAL 중 하나, 미정이면 null)을 채우십시오.',
        '7. [4단계 인물·조약·조직] persons에는 사건의 핵심 인물 1~5명을 한국어 통용 표기(예: 라코치 죄르지 1세, 페르디난트 3세, 임칙서, 이순신)로 넣고 role(주도, 지휘관, 국가원수, 협상 대표, 집권, 반대파, 숙청·처형, 피살, 전사, 중재 중 하나), side(A/B/null), 즉위·취임·집권 당사자 여부(isPowerHolder)를 적으십시오. 체결된 조약·화약이 있으면 treatyName(예: 린츠 평화조약, 난징 조약)을 적고, 핵심 동맹·국제기구·정당·기업이 있으면 organizations(role은 PRINCIPAL, FOUNDED, DISSOLVED, PARTICIPANT, BENEFICIARY, VICTIM, OTHER 중 하나)에 적으십시오.',
        '8. [4단계 상위·연관 사건 및 위치 좌표] 이 사건을 포괄하는 상위 전쟁·대사건이 있으면 parentEventHint(예: 30년 전쟁, 제1차 아편전쟁, 제2차 세계 대전; 본 사건 자체가 최상위 대사건이면 null)에 적고, 직접 연결되는 선행 원인(CAUSE)·배경(BACKGROUND)·후속 결과(EFFECT)·동시대(CONCURRENT) 사건 1~4개를 relatedEventHints에 관계 설명(description, 20~50자)과 함께 적으십시오.',
        '9. location에는 대표 발생·체결 지명(예: 린츠, 난징, 베르사유 궁전)을 적고, 실제 지리 좌표가 명확한 도시·유적이면 WGS84 위도(locationLatitude)·경도(locationLongitude)와 현 행정구역·세부 장소 메모(locationNote, 15~50자)를 함께 채우십시오.',
        '10. description은 백과사전처럼 객관적·중립적 문체로 2~4문장(120~280자)으로 요약하고, 확실하지 않은 수치는 추측하지 마십시오.',
      ].join('\n')

      const userPrompt = [
        dto.currentTitle ? `현재 입력된 사건명: ${dto.currentTitle}` : '',
        dto.currentDomain ? `현재 선택된 분야 힌트: ${dto.currentDomain}` : '',
        wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: EVENT_ASSIST_JSON_SCHEMA,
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
      } catch {
        rawJson = null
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

    const rawType = String(rawJson?.eventType || '').toUpperCase() as EventType
    const eventType: EventType | null = VALID_EVENT_TYPES.has(rawType)
      ? rawType
      : parsedDoc.detectedKind === 'TREATY'
        ? 'TREATY'
        : parsedDoc.detectedKind === 'LAW'
          ? 'LAW_POLICY'
          : null

    const kind: 'SINGLE' | 'COLLECTION' =
      rawJson?.kind === 'COLLECTION' || eventType === 'WAR' || eventType === 'CRISIS'
        ? 'COLLECTION'
        : 'SINGLE'

    const startBuilt = rawJson
      ? buildIsoFromParts(
          rawJson.startEra,
          rawJson.startYear,
          rawJson.startMonth,
          rawJson.startDay,
        )
      : fallbackYear
        ? buildIsoFromParts('AD', fallbackYear, null, null)
        : { date: null, precision: 'day' as const, signedYear: null }

    const endBuilt = rawJson
      ? buildIsoFromParts(
          rawJson.endEra,
          rawJson.endYear,
          rawJson.endMonth,
          rawJson.endDay,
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

    const sides: EventFormAssistSidesDto = {
      sideAName:
        typeof rawJson?.sideAName === 'string' && rawJson.sideAName.trim()
          ? rawJson.sideAName.trim().slice(0, 80)
          : null,
      sideBName:
        typeof rawJson?.sideBName === 'string' && rawJson.sideBName.trim()
          ? rawJson.sideBName.trim().slice(0, 80)
          : null,
      sideAOutcome: normalizeOutcome(rawJson?.sideAOutcome),
      sideBOutcome: normalizeOutcome(rawJson?.sideBOutcome),
    }

    const [participants, step4Matched] = await Promise.all([
      this.matchParticipantCountries(
        Array.isArray(rawJson?.participants) ? rawJson.participants : [],
        startBuilt.signedYear,
      ),
      this.matchEventStep4Entities({
        title,
        description,
        kind,
        eventType,
        signedEventYear: startBuilt.signedYear,
        rawPersons: Array.isArray(rawJson?.persons) ? rawJson.persons : [],
        rawTreatyName:
          typeof rawJson?.treatyName === 'string' && rawJson.treatyName.trim()
            ? rawJson.treatyName.trim()
            : null,
        rawOrganizations: Array.isArray(rawJson?.organizations)
          ? rawJson.organizations
          : [],
        parentEventHint:
          typeof rawJson?.parentEventHint === 'string' &&
          rawJson.parentEventHint.trim()
            ? rawJson.parentEventHint.trim()
            : null,
        relatedEventHints: Array.isArray(rawJson?.relatedEventHints)
          ? rawJson.relatedEventHints
          : [],
      }),
    ])

    const latencyMs = Date.now() - startedAt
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
      note: `[사건 등록 도우미] ${title} · 참여국 ${participants.length}건 · 인물 ${step4Matched.persons.length}명`,
    })

    return {
      title,
      subtitle,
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
      treaty: step4Matched.treaty,
      organizations: step4Matched.organizations,
      parentEvent: step4Matched.parentEvent,
      relatedEvents: step4Matched.relatedEvents,
      modelName,
      fallbackNotice,
      latencyMs,
    }
  }

  /**
   * 법령 등록 모달 전용 AI 초안 채우기 도우미
   */
  async assistLawForm(
    dto: LawFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<LawFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '법령 명칭이나 조문·설명 원문을 입력해 주세요.',
      )
    }

    const parsedDoc = parseStructuredDocument({
      title: dto.currentName,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let countryContextLabel = ''
    if (dto.historicalCountryId) {
      const hist = await this.prisma.historicalCountry.findUnique({
        where: { id: dto.historicalCountryId },
        select: { name: true },
      })
      if (hist) countryContextLabel = hist.name
    } else if (dto.countryId) {
      const modern = await this.prisma.country.findUnique({
        where: { id: dto.countryId },
        select: { name: true, fullName: true },
      })
      if (modern) countryContextLabel = modern.fullName || modern.name
    }

    const lawTypeOptions = dto.availableLawTypes ?? []
    const histOptions = dto.availableHistoricalCountries ?? []

    let modelName = 'papyrus-law-assist-fallback'
    let fallbackNotice: string | null = null
    let rawJson: RawLawAssistJson | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const systemInstruction = [
        '당신은 법제사·헌정사 아카이브 Papyrus의 법령 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 법령명, 조문, 또는 설명 텍스트를 바탕으로 법령 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. name: 공식적이거나 통용되는 명확한 법령 명칭(예: 바이마르 공화국 헌법, 경국대전, 권리장전, 국가보안법 등). 특정 조문만 등록하는 요청이어도 name에는 법령명을 적고 조·항 번호는 articleNumber/paragraphNumber에 분리하십시오.',
        lawTypeOptions.length > 0
          ? `2. lawTypeName: 가능한 한 현재 국가에 등록된 법 분류 목록 [${lawTypeOptions.map((lt) => lt.name).join(', ')}] 중 가장 알맞은 이름을 그대로 선택하고, 목록에 적절한 것이 없으면 표준 분류명(헌법, 법률, 칙령, 율령, 대통령령, 조례 중 하나)을 적으십시오.`
          : '2. lawTypeName: 헌법, 법률, 칙령, 율령, 대통령령, 시행령, 조례 중 가장 알맞은 분류명을 적으십시오.',
        histOptions.length > 0
          ? `3. historicalCountryName: 과거 왕조·정권 시기에 제정된 법령이라면 다음 역사 국가 목록 [${histOptions.map((hc) => hc.name).join(', ')}] 중 해당하는 이름을 정확히 고르고, 현대 국가 시기이면 null로 두십시오.`
          : '3. historicalCountryName: 해당 없으면 null.',
        '4. startDateIso(제정·시행일)와 endDateIso(폐지·실효일, 현행이거나 미상이면 null)는 YYYY-MM-DD 형식(1000년 이후만, 월·일 미상이면 YYYY-01-01)으로 작성하십시오.',
        '5. 특정 조·항을 다룰 때만 articleNumber(1 이상 정수), paragraphNumber(조 번호가 있을 때만 1 이상 정수)를 채우고, 법령 전체 등록이면 둘 다 null로 두십시오.',
        '6. 의회 표결 찬성(yeas)·반대(nays)·기권(abstentions) 의석수는 원문에 명시되었거나 역사적으로 명확히 확인된 경우에만 정수로 적고, 불확실하면 절대 추측하지 말고 null로 두십시오.',
        '7. summary에는 제정 취지·규율 대상·핵심 조항 내용을 2~4문장으로 정리하고, note에는 제헌/입법 경위·가결 의회·역사적 영향을 1~3문장으로 적으십시오.',
      ].join('\n')

      const userPrompt = [
        countryContextLabel ? `소속 국가 맥락: ${countryContextLabel}` : '',
        dto.currentName ? `현재 입력된 법령명: ${dto.currentName}` : '',
        wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: LAW_ASSIST_JSON_SCHEMA,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<RawLawAssistJson>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
      } catch {
        rawJson = null
      }
    }

    const firstArticleClause = parsedDoc.clauses.find(
      (clause) => clause.articleNumber != null,
    )
    const name =
      (typeof rawJson?.name === 'string' && rawJson.name.trim()) ||
      dto.currentName?.trim() ||
      parsedDoc.documentTitle

    const suggestedLawTypeName =
      typeof rawJson?.lawTypeName === 'string' && rawJson.lawTypeName.trim()
        ? rawJson.lawTypeName.trim()
        : /헌법|장전/.test(name)
          ? '헌법'
          : /대전|율령/.test(name)
            ? '율령'
            : /칙령|령$/.test(name)
              ? '칙령'
              : '법률'

    let matchedLawTypeId: string | null = null
    if (suggestedLawTypeName && lawTypeOptions.length > 0) {
      const targetNorm = normalizeLookupName(suggestedLawTypeName)
      const exact = lawTypeOptions.find(
        (opt) => normalizeLookupName(opt.name) === targetNorm,
      )
      const partial =
        exact ??
        lawTypeOptions.find(
          (opt) =>
            normalizeLookupName(opt.name).includes(targetNorm) ||
            targetNorm.includes(normalizeLookupName(opt.name)),
        )
      matchedLawTypeId = partial?.id ?? null
    }

    let matchedHistoricalCountryId: string | null = null
    if (
      typeof rawJson?.historicalCountryName === 'string' &&
      rawJson.historicalCountryName.trim() &&
      histOptions.length > 0
    ) {
      const histNorm = normalizeLookupName(rawJson.historicalCountryName)
      const foundHist =
        histOptions.find(
          (opt) => normalizeLookupName(opt.name) === histNorm,
        ) ??
        histOptions.find(
          (opt) =>
            normalizeLookupName(opt.name).includes(histNorm) ||
            histNorm.includes(normalizeLookupName(opt.name)),
        )
      matchedHistoricalCountryId = foundHist?.id ?? null
    }

    const startDate = normalizeYmd(rawJson?.startDateIso)
    const rawEndDate = normalizeYmd(rawJson?.endDateIso)
    const endDate =
      startDate && rawEndDate && rawEndDate < startDate ? null : rawEndDate

    const articleNumber =
      typeof rawJson?.articleNumber === 'number' && rawJson.articleNumber >= 1
        ? Math.trunc(rawJson.articleNumber)
        : (firstArticleClause?.articleNumber ?? null)
    const paragraphNumber =
      articleNumber != null &&
      typeof rawJson?.paragraphNumber === 'number' &&
      rawJson.paragraphNumber >= 1
        ? Math.trunc(rawJson.paragraphNumber)
        : articleNumber != null
          ? (firstArticleClause?.paragraphNumber ?? null)
          : null

    const toVoteInt = (val: unknown): number | null =>
      typeof val === 'number' && Number.isFinite(val) && val >= 0
        ? Math.trunc(val)
        : null

    const summary =
      (typeof rawJson?.summary === 'string' && rawJson.summary.trim()) ||
      parsedDoc.clauses
        .slice(0, 3)
        .map((clause) => clause.content)
        .join('\n')
        .slice(0, 600) ||
      `${name}의 주요 내용 요약입니다.`

    const note =
      typeof rawJson?.note === 'string' && rawJson.note.trim()
        ? rawJson.note.trim()
        : null

    const latencyMs = Date.now() - startedAt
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
      note: `[법령 등록 도우미] ${name}`,
    })

    return {
      name,
      matchedLawTypeId,
      suggestedLawTypeName,
      matchedHistoricalCountryId,
      startDate,
      endDate,
      articleNumber,
      paragraphNumber,
      yeas: toVoteInt(rawJson?.yeas),
      nays: toVoteInt(rawJson?.nays),
      abstentions: toVoteInt(rawJson?.abstentions),
      summary,
      note,
      modelName,
      fallbackNotice,
      latencyMs,
    }
  }

  private async matchParticipantCountries(
    rawItems: Array<{
      name?: unknown
      role?: unknown
      roleDescription?: unknown
      side?: unknown
    }>,
    signedEventYear: number | null,
  ): Promise<EventFormAssistParticipantDto[]> {
    if (rawItems.length === 0) return []

    const { modern: allModern, historical: allHistorical } =
      await this.getPolityReferenceLists()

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
      const side: 'A' | 'B' | null =
        rawSide === 'A' || rawSide === 'B' ? rawSide : null

      const norm = normalizeLookupName(mention)
      const searchNorms = [norm, ...(COUNTRY_SYNONYM_FALLBACKS[norm] ?? [])]

      // 1) 역사 국가 우선 탐색 (특히 1945년 이전이거나 역사 국가명이 정확히 일치할 때)
      const histCandidates = allHistorical.filter((hist) => {
        const histNorm = normalizeLookupName(hist.name)
        const enNorm = hist.enName ? normalizeLookupName(hist.enName) : ''
        return searchNorms.some(
          (term) =>
            histNorm === term ||
            (enNorm && enNorm === term) ||
            (term.length >= 2 &&
              (histNorm.includes(term) || term.includes(histNorm))),
        )
      })

      let pickedHistId: string | null = null
      if (histCandidates.length > 0) {
        // 사건 연도와 존속 기간이 겹치는 역사 국가 우선
        const exactMatch = histCandidates.find((hist) =>
          searchNorms.includes(normalizeLookupName(hist.name)),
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

      results.push({
        name: mention,
        role,
        roleDescription,
        side,
        matchedCountryId: pickedModernId,
        matchedHistoricalCountryId: pickedHistId,
      })
    }

    return results
  }

  /**
   * 사건 등록 모달 4단계(진영 · 인물 · 조약 · 조직/정당 · 상위 사건 · 연관 사건) DB 정본 매칭
   */
  private async matchEventStep4Entities(params: {
    title: string
    description: string
    kind: 'SINGLE' | 'COLLECTION'
    eventType: EventType | null
    signedEventYear: number | null
    rawPersons: Array<{
      name?: unknown
      role?: unknown
      side?: unknown
      isPowerHolder?: unknown
    }>
    rawTreatyName: string | null
    rawOrganizations: Array<{
      name?: unknown
      role?: unknown
      side?: unknown
    }>
    parentEventHint: string | null
    relatedEventHints: Array<{
      title?: unknown
      relationRole?: unknown
      description?: unknown
    }>
  }): Promise<{
    persons: EventFormAssistPersonDto[]
    treaty: EventFormAssistTreatyDto
    organizations: EventFormAssistOrgDto[]
    parentEvent: EventFormAssistParentEventDto | null
    relatedEvents: EventFormAssistRelatedEventDto[]
  }> {
    const personTokens = extractSearchTokens(
      params.rawPersons
        .map((item) => (typeof item.name === 'string' ? item.name : ''))
        .filter(Boolean),
    )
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

    const [allPersons, allTreaties, allOrgs, allParties, allEvents] =
      await Promise.all([
        needPersons
          ? this.prisma.person.findMany({
              where: {
                OR: personTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { surname: { contains: tok } },
                  { originalName: { contains: tok } },
                  { nicknames: { some: { nickname: { contains: tok } } } },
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
                floruitEra: true,
                floruitStartYear: true,
                floruitEndYear: true,
                countryId: true,
                historicalCountryId: true,
                nicknames: { select: { nickname: true } },
              },
              take: 80,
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

    const parseSide = (val: unknown): 'A' | 'B' | null => {
      const sideText = String(val ?? '').trim().toUpperCase()
      return sideText === 'A' || sideText === 'B' ? sideText : null
    }

    // 1) 인물 매칭 (생몰년·활동시기 시계열 검증 포함)
    const matchedPersons: EventFormAssistPersonDto[] = []
    const seenPersonIds = new Set<string>()
    for (const rawP of params.rawPersons.slice(0, 6)) {
      const mention = typeof rawP.name === 'string' ? rawP.name.trim() : ''
      if (mention.length < 2) continue
      const targetNorm = normalizeLookupName(mention)
      if (!targetNorm) continue

      const scoredCandidates = allPersons
        .map((personRow) => {
          const westernFull = [
            personRow.name,
            personRow.middleName,
            personRow.surname,
          ]
            .filter(Boolean)
            .join(' ')
          const koreanFull = `${personRow.surname ?? ''}${personRow.name}`
          const displayName =
            personRow.nameDisplayOrder === 'western'
              ? westernFull || personRow.name
              : koreanFull || personRow.name

          const candidateStrings = [
            displayName,
            koreanFull,
            westernFull,
            `${personRow.surname ?? ''} ${personRow.name}`.trim(),
            `${personRow.name} ${personRow.surname ?? ''}`.trim(),
            !personRow.surname ? personRow.name : '',
            personRow.originalName ?? '',
            ...personRow.nicknames.map((nickRow) => nickRow.nickname),
          ]
            .map((rawStr) => normalizeLookupName(rawStr))
            .filter((normStr) => normStr.length >= 2)

          let nameScore = 0
          if (candidateStrings.some((candNorm) => candNorm === targetNorm)) {
            nameScore = 100
          } else if (
            targetNorm.length >= 3 &&
            candidateStrings.some(
              (candNorm) =>
                candNorm.length >= 3 &&
                (candNorm.includes(targetNorm) || targetNorm.includes(candNorm)),
            )
          ) {
            nameScore = 70
          }
          if (nameScore === 0) return null

          // 시계열 생몰년 호환성 점수
          const birthYear = personRow.birthDate
            ? (personRow.birthEra === 'BC' ? -1 : 1) *
              personRow.birthDate.getUTCFullYear()
            : personRow.floruitStartYear != null
              ? (personRow.floruitEra === 'BC' ? -1 : 1) *
                personRow.floruitStartYear
              : null
          const deathYear = personRow.deathDate
            ? (personRow.deathEra === 'BC' ? -1 : 1) *
              personRow.deathDate.getUTCFullYear()
            : personRow.floruitEndYear != null
              ? (personRow.floruitEra === 'BC' ? -1 : 1) *
                personRow.floruitEndYear
              : null

          if (params.signedEventYear != null) {
            const ey = params.signedEventYear
            if (birthYear != null && birthYear > ey + 2) return null
            if (deathYear != null && deathYear < ey - 25) return null
            if (
              (birthYear != null && ey >= birthYear) ||
              (deathYear != null && ey <= deathYear)
            ) {
              nameScore += 25
            }
          }

          return { person: personRow, displayName, score: nameScore }
        })
        .filter(
          (item): item is NonNullable<typeof item> =>
            item !== null && !seenPersonIds.has(item.person.id),
        )
        .sort((left, right) => right.score - left.score)

      const best = scoredCandidates[0]
      if (!best) continue
      seenPersonIds.add(best.person.id)
      matchedPersons.push({
        personId: best.person.id,
        name: best.displayName,
        role:
          typeof rawP.role === 'string' && rawP.role.trim()
            ? rawP.role.trim().slice(0, 40)
            : null,
        side: parseSide(rawP.side),
        isPowerHolder: Boolean(rawP.isPowerHolder),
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
        }
      }
    }

    // 3) 조직 · 정당 매칭
    const matchedOrgs: EventFormAssistOrgDto[] = []
    const seenOrgKeys = new Set<string>()
    for (const rawOrg of params.rawOrganizations.slice(0, 5)) {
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

    const relatedEvents: EventFormAssistRelatedEventDto[] = []
    const seenRelatedIds = new Set<string>(
      parentEvent ? [parentEvent.id] : [],
    )

    for (const rawRel of params.relatedEventHints.slice(0, 5)) {
      const relTitle =
        typeof rawRel.title === 'string' ? rawRel.title.trim() : ''
      if (relTitle.length < 2) continue
      const rNorm = normalizeLookupName(relTitle)
      if (!rNorm || rNorm === selfNorm) continue

      const bestRel = allEvents
        .map((ev) => {
          if (seenRelatedIds.has(ev.id)) return null
          const evNorm = normalizeLookupName(ev.title)
          if (evNorm === selfNorm) return null
          const subNorm = ev.subtitle ? normalizeLookupName(ev.subtitle) : ''
          let score = 0
          if (evNorm === rNorm || (subNorm && subNorm === rNorm)) {
            score = 100
          } else if (
            rNorm.length >= 4 &&
            evNorm.length >= 4 &&
            (evNorm.includes(rNorm) || rNorm.includes(evNorm))
          ) {
            score = 76
          }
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

      if (!bestRel) continue
      seenRelatedIds.add(bestRel.ev.id)

      const roleUpper = String(rawRel.relationRole ?? 'CAUSE')
        .trim()
        .toUpperCase()
      let relationType: EventFormAssistRelatedEventDto['relationType'] = 'LED_TO'
      let direction: EventFormAssistRelatedEventDto['direction'] = 'incoming'

      if (roleUpper === 'BACKGROUND') {
        relationType = 'INFLUENCED'
        direction = 'incoming'
      } else if (roleUpper === 'EFFECT') {
        relationType = 'LED_TO'
        direction = 'outgoing'
      } else if (roleUpper === 'CONCURRENT') {
        relationType = 'CONCURRENT'
        direction = 'outgoing'
      } else if (
        bestRel.sy != null &&
        params.signedEventYear != null &&
        bestRel.sy > params.signedEventYear
      ) {
        relationType = 'LED_TO'
        direction = 'outgoing'
      }

      relatedEvents.push({
        relatedEventId: bestRel.ev.id,
        title: bestRel.ev.title,
        dateLabel: formatEventSpanLabel(bestRel.ev),
        startYear: bestRel.sy,
        relationType,
        direction,
        description:
          typeof rawRel.description === 'string' && rawRel.description.trim()
            ? rawRel.description.trim().slice(0, 160)
            : '',
      })
    }

    return {
      persons: matchedPersons,
      treaty,
      organizations: matchedOrgs,
      parentEvent,
      relatedEvents,
    }
  }

  /**
   * 국가 상세 › 법령 탭 전용: 시행 시점(Point-in-Time) 필터 + 조문 번호/키워드 가중치 기반 법령 근거 질의응답
   */
  async assistCountryLawQa(
    dto: CountryLawQaRequestDto,
    actorAccountId: string | undefined,
  ): Promise<CountryLawQaResponseDto> {
    const startedAt = Date.now()
    const question = dto.question?.trim() ?? ''
    if (!question) {
      throw new BadRequestException('질문을 입력해 주세요.')
    }

    const parsedPrompt = parseStructuredDocument({ rawText: question })
    const whereClause = dto.historicalCountryId
      ? { historicalCountryId: dto.historicalCountryId }
      : dto.countryId
        ? {
            OR: [
              { countryId: dto.countryId },
              {
                historicalCountry: {
                  modernConnections: {
                    some: { modernCountryId: dto.countryId },
                  },
                },
              },
            ],
          }
        : {}

    const rawLaws = await this.prisma.law.findMany({
      where: {
        ...whereClause,
        ...(dto.lawTypeId ? { lawTypeId: dto.lawTypeId } : {}),
      },
      include: {
        lawType: { select: { id: true, name: true } },
        historicalCountry: { select: { id: true, name: true } },
        passedChamber: { select: { id: true, name: true, shortName: true } },
        politicalSystemsAsConstitution: { select: { id: true, name: true } },
      },
      orderBy: { startDate: 'asc' },
    })

    const effectiveYear =
      typeof dto.effectiveYear === 'number' &&
      Number.isFinite(dto.effectiveYear)
        ? Math.trunc(dto.effectiveYear)
        : null

    const filteredLaws =
      effectiveYear != null
        ? rawLaws.filter((row) => {
            const startYr = row.startDate ? row.startDate.getUTCFullYear() : null
            const endYr = row.endDate ? row.endDate.getUTCFullYear() : null
            if (startYr != null && startYr > effectiveYear) return false
            if (endYr != null && endYr < effectiveYear) return false
            return true
          })
        : rawLaws

    const qTokens = question
      .toLowerCase()
      .split(/[\s,·.?!()「」『』]+/)
      .filter((tok) => tok.length >= 2)
    const articleMatch = /제\s*(\d+)\s*조/.exec(question)
    const targetArticle = articleMatch
      ? Number.parseInt(articleMatch[1], 10)
      : null

    const scoredLaws = filteredLaws
      .map((row) => {
        const hay = [
          row.name,
          row.lawType?.name ?? '',
          row.historicalCountry?.name ?? '',
          row.summary ?? '',
          row.note ?? '',
          row.articleNumber != null ? `제${row.articleNumber}조` : '',
        ]
          .join(' ')
          .toLowerCase()

        let score = 0.2
        for (const tok of qTokens) {
          if (hay.includes(tok)) {
            score += row.name.toLowerCase().includes(tok) ? 0.38 : 0.18
          }
          for (let subIdx = 0; subIdx <= tok.length - 2; subIdx += 1) {
            const sub = tok.slice(subIdx, subIdx + 2)
            if (hay.includes(sub)) score += 0.04
          }
        }
        if (targetArticle != null && row.articleNumber === targetArticle) {
          score += 0.65
        }
        if (/헌법|기본법/.test(row.lawType?.name ?? '')) {
          score += 0.08
        }
        return { row, score }
      })
      .sort((left, right) => right.score - left.score)
      .slice(0, 8)

    const referencedLaws: CountryLawReferenceItemDto[] = scoredLaws.map(
      ({ row, score }, idx) => {
        const clauseLabel =
          row.articleNumber != null && row.paragraphNumber != null
            ? `제${row.articleNumber}조 제${row.paragraphNumber}항`
            : row.articleNumber != null
              ? `제${row.articleNumber}조`
              : null
        const startStr = row.startDate
          ? row.startDate.toISOString().slice(0, 10)
          : null
        const endStr = row.endDate
          ? row.endDate.toISOString().slice(0, 10)
          : null
        const dateLabel =
          startStr && endStr
            ? `${startStr} ~ ${endStr}`
            : startStr
              ? `${startStr} 시행`
              : null
        return {
          refKey: `L${idx + 1}`,
          lawId: row.id,
          name: row.name,
          lawTypeName: row.lawType?.name ?? null,
          historicalCountryName: row.historicalCountry?.name ?? null,
          clauseLabel,
          dateLabel,
          summarySnippet: (row.summary || row.note || '요약 정보 없음').slice(
            0,
            220,
          ),
          score: Number(score.toFixed(3)),
        }
      },
    )

    let answer = ''
    let modelName = 'papyrus-law-ledger-guard'
    let fallbackNotice: string | null = null
    let piiRedactedCount = 0
    let piiCategories: PiiCategory[] = []
    const hasSecretLawNote = scoredLaws.some(({ row }) =>
      /(비밀\s*부칙|비밀\s*조항|기밀|대외비|secret\s+clause)/i.test(
        `${row.summary ?? ''} ${row.note ?? ''}`,
      ),
    )
    const containsSecretClause = Boolean(
      parsedPrompt.containsSecretClause || hasSecretLawNote,
    )
    let externalCallBlocked = false

    const buildLocalDeterministicLawAnswer = (secretBanner: boolean): string => {
      const header = secretBanner
        ? '🔒 **[보안 정책 안내]** 질의 또는 참조 법령에 **기밀·비밀부칙 표지**가 감지되어 외부 클라우드 LLM 전송을 차단하고 서버 내부 보안 합성 모드로 응답했습니다.\n\n'
        : ''
      const bullets = referencedLaws
        .map(
          (ref) =>
            `• **${ref.name}**${ref.clauseLabel ? ` (${ref.clauseLabel})` : ''}${ref.dateLabel ? ` [${ref.dateLabel}]` : ''}: ${ref.summarySnippet} [${ref.refKey}]`,
        )
        .join('\n')
      return `${header}${bullets}`
    }

    if (referencedLaws.length === 0) {
      answer =
        effectiveYear != null
          ? `${effectiveYear}년 시점에 시행 중이던 등록 법령 중 질문과 일치하는 조문·법령을 찾지 못했습니다. 연도 제한을 해제하거나 먼저 관련 법령을 등록해 주세요.`
          : '현재 이 국가에 등록된 법령 중 질문과 관련된 항목이 없습니다.'
    } else if (containsSecretClause) {
      externalCallBlocked = true
      const contextLines = scoredLaws.map(({ row }, idx) => {
        const refKey = `L${idx + 1}`
        const clause =
          row.articleNumber != null
            ? `제${row.articleNumber}조${row.paragraphNumber != null ? ` 제${row.paragraphNumber}항` : ''}`
            : '전체'
        return `[${refKey}] 법령명: ${row.name} | 조문: ${clause}\n요약: ${row.summary ?? '없음'}\n경위/비고: ${row.note ?? '없음'}`
      })
      const localRes = await this.geminiClient.generateConfidentialLocal({
        systemInstruction:
          '등록 법령 목록에 근거하여 한국어로 답변하고 각 문장 끝에 [L1] 형태의 근거 번호를 표기하십시오.',
        userPrompt: `질문: ${parsedPrompt.normalizedText}\n\n${contextLines.join('\n\n')}`,
      })
      if (localRes) {
        answer = localRes.text
        modelName = localRes.modelName
      } else {
        answer = buildLocalDeterministicLawAnswer(true)
        modelName = 'confidential-law-ledger-guard'
      }
    } else if (this.geminiClient.isConfigured()) {
      const contextLines = scoredLaws.map(({ row }, idx) => {
        const refKey = `L${idx + 1}`
        const clause =
          row.articleNumber != null
            ? `제${row.articleNumber}조${row.paragraphNumber != null ? ` 제${row.paragraphNumber}항` : ''}`
            : '전체'
        const dates = [
          row.startDate
            ? `시행일:${row.startDate.toISOString().slice(0, 10)}`
            : '',
          row.endDate
            ? `폐지일:${row.endDate.toISOString().slice(0, 10)}`
            : '현행/폐지미기재',
        ]
          .filter(Boolean)
          .join(', ')
        const voteStr =
          row.yeas != null || row.nays != null
            ? `표결: 찬성 ${row.yeas ?? '-'} / 반대 ${row.nays ?? '-'}`
            : ''
        return `[${refKey}] 법령명: ${row.name} | 분류: ${row.lawType?.name ?? '미분류'} | 정권: ${row.historicalCountry?.name ?? '현대'} | 조문: ${clause} | ${dates} ${voteStr}\n요약: ${row.summary ?? '없음'}\n경위/비고: ${row.note ?? '없음'}`
      })

      const piiSession = await this.securityAudit.preparePiiSession(
        `질문: ${parsedPrompt.normalizedText}\n\n[등록 법령 근거 목록]\n${contextLines.join('\n\n')}`,
        actorAccountId,
      )
      piiRedactedCount = piiSession.redactedCount
      piiCategories = piiSession.categories

      const systemInstruction = [
        '당신은 국가별 법제·헌정 아카이브의 법령 분석 도우미입니다.',
        '반드시 아래 [등록 법령 근거 목록]에 포함된 법령 사실만을 바탕으로 한국어로 명확하게 답변하십시오.',
        '규칙:',
        '1. 핵심 설명 문장 끝마다 근거가 된 법령 번호를 [L1], [L1][L2] 형태로 반드시 표기하십시오.',
        '2. 법령의 시행일·폐지일·조문 번호·제정 경위 및 헌정 체제상 의미를 구분해 서술하십시오.',
        '3. 등록된 법령 목록에 없는 조문이나 수치는 추측하지 말고 등록 기록 기준으로만 설명하십시오.',
        effectiveYear != null
          ? `4. 현재 ${effectiveYear}년 기준 유효 법령 필터가 켜져 있으므로 해당 시점의 규범 효력을 중심으로 서술하십시오.`
          : '',
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: piiSession.maskedText,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        answer = restorePseudonymsInText(cloudRes.text, piiSession.restoreMap)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
      } catch {
        answer = buildLocalDeterministicLawAnswer(false)
      }
    } else {
      answer = buildLocalDeterministicLawAnswer(false)
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'RAG_QUERY',
      routeKind: modelName.startsWith('local:')
        ? 'LOCAL_CONFIDENTIAL_LLM'
        : modelName.startsWith('gemini')
          ? 'GEMINI_CLOUD'
          : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause,
      externalCallBlocked,
      piiRedactedCount,
      piiCategories,
      promptInjectionDetected: parsedPrompt.promptInjectionDetected,
      promptSourceForHash: `${question}::${referencedLaws.map((ref) => ref.lawId).join(',')}`,
      latencyMs,
      referencedEntityIds: referencedLaws.map((ref) => ref.lawId),
      note: `[국가 법령 질의] 후보 ${filteredLaws.length}건 중 참조 ${referencedLaws.length}건${effectiveYear ? ` (${effectiveYear}년 기준)` : ''}`,
    })

    return {
      answer,
      referencedLaws,
      effectiveYearApplied: effectiveYear,
      totalCandidateCount: filteredLaws.length,
      piiRedactedCount,
      containsSecretClause,
      externalCallBlocked,
      modelName,
      fallbackNotice,
      latencyMs,
    }
  }

  /**
   * 국가 상세 › 법령 탭 전용: 다중 조문(제1조, 제2조, 비밀부칙 등) 법령 원문 파싱 및 일괄 등록 초안 생성
   */
  async parseStatuteBatchDraft(
    dto: LawBatchParseRequestDto,
    actorAccountId: string | undefined,
  ): Promise<LawBatchParseResponseDto> {
    const startedAt = Date.now()
    const rawText = dto.rawText?.trim() ?? ''
    if (!rawText) {
      throw new BadRequestException('분석할 법령 원문을 입력해 주세요.')
    }

    const parsedDoc = parseStructuredDocument({
      title: dto.defaultLawName,
      rawText,
      forceSecret: dto.forceLocalOnly,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    const lawTypeOptions = dto.availableLawTypes ?? []
    const histOptions = dto.availableHistoricalCountries ?? []
    const baseTitle =
      dto.defaultLawName?.trim() || parsedDoc.documentTitle || '신규 법령'

    const inferredTypeName = /헌법|기본법|장전/.test(baseTitle)
      ? '헌법'
      : /율령|대전|법전/.test(baseTitle)
        ? '율령'
        : /칙령|시행령|명령/.test(baseTitle)
          ? '칙령'
          : '법률'

    const resolveLawTypeId = (typeNameRaw: string | null | undefined) => {
      if (!typeNameRaw || lawTypeOptions.length === 0) return null
      const norm = normalizeLookupName(typeNameRaw)
      const found =
        lawTypeOptions.find((lt) => normalizeLookupName(lt.name) === norm) ??
        lawTypeOptions.find(
          (lt) =>
            normalizeLookupName(lt.name).includes(norm) ||
            norm.includes(normalizeLookupName(lt.name)),
        )
      return found?.id ?? null
    }

    const resolveHistId = (histNameRaw: string | null | undefined) => {
      if (!histNameRaw || histOptions.length === 0) return null
      const norm = normalizeLookupName(histNameRaw)
      const found =
        histOptions.find((hc) => normalizeLookupName(hc.name) === norm) ??
        histOptions.find(
          (hc) =>
            normalizeLookupName(hc.name).includes(norm) ||
            norm.includes(normalizeLookupName(hc.name)),
        )
      return found?.id ?? null
    }

    const dateInHeader =
      /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(rawText)
    const fallbackStartDate = dateInHeader
      ? `${dateInHeader[1]}-${String(Number(dateInHeader[2])).padStart(2, '0')}-${String(Number(dateInHeader[3])).padStart(2, '0')}`
      : null

    let items: LawBatchDraftItemDto[] = parsedDoc.clauses
      .slice(0, 12)
      .map((clause, idx) => ({
        tempId: `clause-${idx + 1}`,
        name: baseTitle,
        matchedLawTypeId: resolveLawTypeId(inferredTypeName),
        suggestedLawTypeName: inferredTypeName,
        matchedHistoricalCountryId: null,
        articleNumber: clause.articleNumber,
        paragraphNumber:
          clause.articleNumber != null ? clause.paragraphNumber : null,
        startDate: fallbackStartDate,
        endDate: null,
        summary: clause.title
          ? `[${clause.title}] ${clause.content}`
          : clause.content,
        note: clause.chapterTitle ?? null,
        isSecret: clause.isSecret,
      }))

    let modelName = 'papyrus-ast-statute-parser'
    let fallbackNotice: string | null = null
    const externalCallBlocked = Boolean(
      parsedDoc.containsSecretClause || dto.forceLocalOnly,
    )

    if (!externalCallBlocked && this.geminiClient.isConfigured()) {
      const batchSchema: Record<string, unknown> = {
        type: 'OBJECT',
        properties: {
          lawName: { type: 'STRING' },
          lawTypeName: { type: 'STRING', nullable: true },
          historicalCountryName: { type: 'STRING', nullable: true },
          startDateIso: { type: 'STRING', nullable: true },
          endDateIso: { type: 'STRING', nullable: true },
          clauses: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                articleNumber: { type: 'INTEGER', nullable: true },
                paragraphNumber: { type: 'INTEGER', nullable: true },
                summary: { type: 'STRING' },
                note: { type: 'STRING', nullable: true },
              },
              required: ['summary'],
            },
          },
        },
        required: ['lawName', 'clauses'],
      }

      const systemInstruction = [
        '당신은 법령 원문을 조·항 단위 정형 레코드로 분해하는 전문 파서입니다.',
        '입력된 법령 원문에서 각 조문(제N조, 제M항)을 빠짐없이 분리하여 요약하고, 공통 법령명·시행일·폐지일·분류·역사국가를 추출하십시오.',
        lawTypeOptions.length > 0
          ? `가능한 법 분류 목록: [${lawTypeOptions.map((lt) => lt.name).join(', ')}]`
          : '',
        histOptions.length > 0
          ? `가능한 역사 국가 목록: [${histOptions.map((hc) => hc.name).join(', ')}]`
          : '',
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: wrapUntrustedDocumentBoundary(
            piiSession.maskedText.slice(0, 12000),
          ),
          responseJsonSchema: batchSchema,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        const parsedBatch = tryParseJson<{
          lawName?: string
          lawTypeName?: string | null
          historicalCountryName?: string | null
          startDateIso?: string | null
          endDateIso?: string | null
          clauses?: Array<{
            articleNumber?: number | null
            paragraphNumber?: number | null
            summary?: string
            note?: string | null
          }>
        }>(restored)

        if (
          parsedBatch &&
          Array.isArray(parsedBatch.clauses) &&
          parsedBatch.clauses.length > 0
        ) {
          const resolvedName = parsedBatch.lawName?.trim() || baseTitle
          const suggestedType =
            parsedBatch.lawTypeName?.trim() || inferredTypeName
          const matchedTypeId = resolveLawTypeId(suggestedType)
          const matchedHistId = resolveHistId(parsedBatch.historicalCountryName)
          const startDate =
            normalizeYmd(parsedBatch.startDateIso) ?? fallbackStartDate
          const rawEnd = normalizeYmd(parsedBatch.endDateIso)
          const endDate =
            startDate && rawEnd && rawEnd < startDate ? null : rawEnd

          items = parsedBatch.clauses.slice(0, 15).map((cl, idx) => {
            const art =
              typeof cl.articleNumber === 'number' && cl.articleNumber >= 1
                ? Math.trunc(cl.articleNumber)
                : (parsedDoc.clauses[idx]?.articleNumber ?? null)
            const par =
              art != null &&
              typeof cl.paragraphNumber === 'number' &&
              cl.paragraphNumber >= 1
                ? Math.trunc(cl.paragraphNumber)
                : null
            return {
              tempId: `clause-${idx + 1}`,
              name: resolvedName,
              matchedLawTypeId: matchedTypeId,
              suggestedLawTypeName: suggestedType,
              matchedHistoricalCountryId: matchedHistId,
              articleNumber: art,
              paragraphNumber: par,
              startDate,
              endDate,
              summary:
                cl.summary?.trim() ||
                parsedDoc.clauses[idx]?.content ||
                `${resolvedName} 조문 요약`,
              note: cl.note?.trim() || null,
              isSecret: Boolean(parsedDoc.clauses[idx]?.isSecret),
            }
          })
          modelName = cloudRes.modelName
          fallbackNotice = cloudRes.fallbackNotice
        }
      } catch {
        // fallback to AST items already built above
      }
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DOCUMENT_PARSE',
      routeKind: externalCallBlocked
        ? 'DETERMINISTIC_GUARD'
        : modelName.startsWith('gemini')
          ? 'GEMINI_CLOUD'
          : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[법령 원문 다중 조문 파싱] ${baseTitle} · 조문 ${items.length}건`,
    })

    return {
      detectedTitle: items[0]?.name || baseTitle,
      items,
      piiRedactedCount: piiSession.redactedCount,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked,
      modelName,
      fallbackNotice,
      latencyMs,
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

    const toHtmlParagraphs = (rawText: string): string => {
      const blocks = rawText
        .split(/\n{2,}|\r\n\r\n/)
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0)
      if (blocks.length === 0) return ''
      return blocks
        .map((block) => {
          const escaped = block
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br/>')
          return `<p>${escaped}</p>`
        })
        .join('')
    }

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
              '1. leadSummary(배경 개괄 요약, 150~260자 1문단): 이미 상단에 있는 사건 개요(description)의 첫 문장을 절대 그대로 반복하지 말고, 사건이 터지기 직전의 시대적·구조적 모순과 당사국 간 핵심 갈등 구도, 직접적 촉발 원인을 집약해 서술하십시오.',
              '2. sections(세부 배경 단락, 2~3개): 시간·주제 흐름에 따라 (1) 구조적·제도적 배경 및 선행 갈등의 누적, (2) 당사국·세력 간 외교·군사·정치적 이해관계 충돌, (3) 사건 발발 직전의 직접적 도화선 순으로 나누어 작성하십시오.',
              '3. 각 단락의 title에는 핵심 소제목과 해당 배경 시기를 괄호로 함께 적으면 타임라인에 자동 표시됩니다 (예: "제국 내 종교·영방 갈등의 심화 (1618-1635)", "동맹 교섭과 개전 직전의 위기 (1643)"). 시기가 불명확하면 제목만 깔끔하게 적으십시오.',
              '4. 각 단락의 content는 백과사전·사학 개설서처럼 중립적이고 밀도 있는 한국어 산문(220~420자, 필요 시 문단 구분은 빈 줄 \\n\\n 사용)으로 작성하고, 확인되지 않은 추측 수치는 적지 마십시오.',
            ].join('\n')
          : targetKind === 'narrative'
            ? [
                '작성 대상: 이 사건의 [전개 (Development)] 번호 단락입니다.',
                '1. leadSummary는 전체 전개 흐름을 한두 문장으로 요약하십시오.',
                '2. sections(2~4개)는 발단 → 주요 국면 전환 → 결정적 분수령 및 결말 순으로 시간순 정리하고, title 끝에 시점/연도를 괄호로 표기하십시오.',
              ].join('\n')
            : [
                '작성 대상: 이 사건의 [여파 (Aftermath)] 섹션입니다.',
                '1. leadSummary(150~260자 1문단)에는 사건 종결 직후의 직접적 결과와 세력 균형·제도 변화를 개괄하십시오.',
                '2. sections(2~3개)에는 단기적 전후 처리·조약 이행과 중장기적 정치·외교·사회적 파장을 나누어 서술하십시오.',
              ].join('\n')

      const systemInstruction = [
        '당신은 역사·국가·법제 지식 아카이브 플랫폼 Papyrus의 사건 서사 편찬 어시스턴트입니다.',
        '등록된 사건 메타데이터와 연결된 국가·인물·상위/선행 사건 맥락을 바탕으로 정확하고 품격 있는 한국어 아카이브 본문을 작성하십시오.',
        roleSpecificGuide,
      ].join('\n')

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
   * 조약 상세 전용: 조약 전문·조항(제1조, 제2조, 비밀의정서/비밀부칙 등) 원문을 분리하여
   * 일괄 등록 초안 배열(isSecret 자동 감지 포함)을 생성한다.
   */
  async parseTreatyTermsBatch(
    dto: TreatyBatchParseRequestDto,
    actorAccountId: string | undefined,
  ): Promise<TreatyBatchParseResponseDto> {
    const startedAt = Date.now()
    const rawText = dto.rawText?.trim() ?? ''
    if (!rawText) {
      throw new BadRequestException('분석할 조약 원문을 입력해 주세요.')
    }

    const parsedDoc = parseStructuredDocument({
      title: dto.treatyName,
      rawText,
      forceSecret: dto.forceLocalOnly,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    const baseTitle =
      dto.treatyName?.trim() || parsedDoc.documentTitle || '조약 조문'
    let suggestedSummary: string | null = null

    let items: TreatyTermDraftItemDto[] = parsedDoc.clauses
      .slice(0, 20)
      .map((clause, idx) => {
        const defaultHeading =
          clause.articleNumber != null
            ? clause.title
              ? `제${clause.articleNumber}조 (${clause.title})`
              : `제${clause.articleNumber}조`
            : clause.title || clause.clauseCode || `제${idx + 1}조`
        return {
          tempId: `term-${idx + 1}`,
          order: idx,
          title: defaultHeading.slice(0, 180),
          content: clause.content.trim(),
          isSecret: Boolean(clause.isSecret),
        }
      })
      .filter((item) => item.content.length > 0)

    let modelName = 'papyrus-ast-treaty-parser'
    let fallbackNotice: string | null = null
    const externalCallBlocked = Boolean(
      parsedDoc.containsSecretClause || dto.forceLocalOnly,
    )

    if (!externalCallBlocked && this.geminiClient.isConfigured()) {
      const treatySchema: Record<string, unknown> = {
        type: 'OBJECT',
        properties: {
          treatyTitle: { type: 'STRING' },
          summary: { type: 'STRING', nullable: true },
          terms: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                title: { type: 'STRING' },
                content: { type: 'STRING' },
                isSecret: { type: 'BOOLEAN', nullable: true },
              },
              required: ['title', 'content'],
            },
          },
        },
        required: ['treatyTitle', 'terms'],
      }

      const systemInstruction = [
        '당신은 국제 조약·협약·강화조약 원문을 조항(TreatyTerm) 단위로 정밀 분해하는 법률·외교 문서 파서입니다.',
        '입력된 조약 원문에서 각 조항(제1조, 제2조, 부속 의정서 등)을 빠짐없이 분리하십시오.',
        '규칙:',
        '1. 각 조항의 title은 "제1조 (평화 회복)", "제2조 (영토 할양)", "비밀부칙 제1조"처럼 조항 번호와 핵심 표제를 함께 적으십시오.',
        '2. content에는 원문 의미를 훼손하지 않고 조항 본문을 명확한 한국어 문장으로 정리하십시오.',
        '3. 비밀의정서·비밀부칙·비공개 합의에 해당하는 조항은 isSecret=true로 표시하십시오.',
        '4. summary에는 조약 전체의 핵심 약정 요지를 1~2문장(80~180자)으로 요약하십시오.',
      ].join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: wrapUntrustedDocumentBoundary(
            piiSession.maskedText.slice(0, 12000),
          ),
          responseJsonSchema: treatySchema,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        const parsedBatch = tryParseJson<{
          treatyTitle?: string
          summary?: string | null
          terms?: Array<{
            title?: string
            content?: string
            isSecret?: boolean | null
          }>
        }>(restored)

        if (
          parsedBatch &&
          Array.isArray(parsedBatch.terms) &&
          parsedBatch.terms.length > 0
        ) {
          suggestedSummary = parsedBatch.summary?.trim() || null
          items = parsedBatch.terms
            .slice(0, 20)
            .map((termItem, idx) => ({
              tempId: `term-${idx + 1}`,
              order: idx,
              title:
                (termItem.title?.trim() || `제${idx + 1}조`).slice(0, 180),
              content: (termItem.content ?? '').trim(),
              isSecret: Boolean(
                termItem.isSecret || parsedDoc.clauses[idx]?.isSecret,
              ),
            }))
            .filter((item) => item.content.length > 0)
          modelName = cloudRes.modelName
          fallbackNotice = cloudRes.fallbackNotice
        }
      } catch {
        // fallback to AST clauses already built above
      }
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DOCUMENT_PARSE',
      routeKind: externalCallBlocked
        ? 'DETERMINISTIC_GUARD'
        : modelName.startsWith('gemini')
          ? 'GEMINI_CLOUD'
          : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[조약 원문 조항 파싱] ${baseTitle} · 조항 ${items.length}건`,
    })

    return {
      detectedTitle: baseTitle,
      suggestedSummary,
      items,
      piiRedactedCount: piiSession.redactedCount,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked,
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

    const toHtmlParagraphs = (rawText: string): string => {
      const blocks = rawText
        .split(/\n{2,}|\r\n\r\n/)
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0)
      if (blocks.length === 0) return ''
      return blocks
        .map((block) => {
          const escaped = block
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br/>')
          return `<p>${escaped}</p>`
        })
        .join('')
    }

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
                `Q${idx + 1}: ${turn.question}\nA${idx + 1}: ${turn.answer.slice(0, 350)}`,
            ),
          ].join('\n')
        : ''

    const focusParagraphRawTitle =
      dto.paragraphTitle?.trim() ||
      (dto.targetSectionIndex != null &&
      effectiveSections[dto.targetSectionIndex]
        ? effectiveSections[dto.targetSectionIndex].title.trim()
        : '')
    const focusParagraphPlain = stripTags(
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
        `사용자가 사건 「${eventRecord.title}」의 [${kindKorLabel}] 내 특정 단락에 적혀 있는 내용을 읽다가 궁금한 점을 질문하고, 그 단락 자체를 더 탄탄하게 업그레이드하려 합니다.`,
        '반드시 다음 결과물들을 한국어 JSON으로 작성하십시오:',
        '1. answer (궁금증 해소용 해설, 180~450자): 이 단락에 적힌 내용 및 질문에 대해 구체적인 역사적·제도적·외교적 배경과 인과관계를 명쾌하게 설명하십시오. 아카이브 근거([C1] 등)가 부합하면 문장 끝에 [C1]을 표기하고, 불확실한 수치는 추측하지 마십시오.',
        '2. upgradedTitle + upgradedContent (해당 단락 자체의 통합 업그레이드본 — 핵심!): **[업그레이드 대상 현재 단락]에 이미 적혀 있는 모든 핵심 사실·흐름을 빠뜨리지 않고 그대로 유지하면서**, 방금 질문·해설을 통해 보충된 구체적 원인·경위·제도·당사자 맥락을 문장 흐름 속에 매끄럽게 녹여 **이 단락 전체를 한 단계 더 깊이 있고 완성도 높은 백과사전식 아카이브 산문(240~520자, 필요 시 문단 구분 \\n\\n)으로 업그레이드**하십시오. 구어체("네, ~입니다")는 절대 쓰지 말고, 다른 인접 단락에 이미 있는 내용은 중복하지 마십시오.',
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
