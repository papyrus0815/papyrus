import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common'
import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  CountryLawQaRequestDto,
  CountryLawQaResponseDto,
  CountryLawReferenceItemDto,
  DynastyFormAssistRequestDto,
  DynastyFormAssistResponseDto,
  HistoricalCountryFormAssistRequestDto,
  HistoricalCountryFormAssistResponseDto,
  LawBatchDraftItemDto,
  LawBatchParseRequestDto,
  LawBatchParseResponseDto,
  LawFormAssistRequestDto,
  LawFormAssistResponseDto,
  PersonFormAssistAffiliationDto,
  PersonFormAssistDateDto,
  PersonFormAssistFamilyMemberDto,
  PersonFormAssistNicknameDto,
  PersonFormAssistPlaceDto,
  PersonFormAssistRequestDto,
  PersonFormAssistRelationshipDto,
  PersonFormAssistResponseDto,
  PersonFormAssistSectionDto,
  PersonFormAssistSpouseDto,
  PersonFormAssistTenureDto,
  PiiCategory,
  TenureFormAssistDateDto,
  TenureFormAssistEventDto,
  TenureFormAssistPositionDefinitionDto,
  TenureFormAssistRequestDto,
  TenureFormAssistResponseDto,
  TreatyBatchParseRequestDto,
  TreatyBatchParseResponseDto,
  TreatyFormAssistEventLinkDto,
  TreatyFormAssistPartyDto,
  TreatyFormAssistRequestDto,
  TreatyFormAssistResponseDto,
  TreatyTermDraftItemDto,
} from '../domain/ai.types'
import { parseStructuredDocument } from '../domain/document-parser'
import { isNearSpelling } from './korean-name-similarity'
import {
  MAX_PERSON_TENURE_SUGGESTIONS,
  PERSON_TENURE_SUGGESTIONS_JSON_SCHEMA,
  normalizePersonTenureSuggestions,
  parseDateField,
} from './person-tenure-suggestions'
import {
  MAX_PERSON_RELATIONSHIP_SUGGESTIONS,
  PERSON_RELATIONSHIP_SUGGESTIONS_JSON_SCHEMA,
  type RelationshipCandidatePerson,
  normalizeInitialSound,
  normalizePersonRelationshipSuggestions,
  pickRelationshipCandidate,
} from './person-relationship-suggestions'
import { restorePseudonymsInText, wrapUntrustedDocumentBoundary } from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { QdrantVectorService } from '../infrastructure/qdrant-vector.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import {
  buildIsoFromParts,
  clipToSentence,
  normalizeLookupName,
  COUNTRY_SYNONYM_FALLBACKS,
  tryParseJson,
  extractSearchTokens,
  PolityReferenceCache,
} from './ai-form-assist.shared'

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
  // 모르면 null로라도 모두 출력하게 — 선택 칸은 모델이 통째로 빼먹는다
  required: [
    'name',
    'lawTypeName',
    'historicalCountryName',
    'startDateIso',
    'endDateIso',
    'articleNumber',
    'paragraphNumber',
    'yeas',
    'nays',
    'abstentions',
    'summary',
    'note',
  ],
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

const VALID_DEATH_TYPES = new Set([
  'NATURAL',
  'ILLNESS',
  'ASSASSINATION',
  'EXECUTION',
  'BATTLE',
  'ACCIDENT',
  'SUICIDE',
  'UNKNOWN',
  'OTHER',
] as const)

const VALID_NICKNAME_TYPES = new Set([
  'EPITHET',
  'PET_NAME',
  'HONORIFIC',
  'PEJORATIVE',
  'BIRTH_NAME',
  'CHILDHOOD_NAME',
  'COURTESY_NAME',
  'ART_NAME',
  'PEN_NAME',
  'POSTHUMOUS_NAME',
  'TEMPLE_NAME',
  'COURT_TITLE',
  'PSEUDONYM',
  'OTHER',
] as const)

const VALID_PERSON_AFFILIATION_TYPES = new Set([
  'BIRTH_PLACE',
  'DEATH_PLACE',
  'CITIZENSHIP',
  'PRIMARY_RESIDENCE',
  'SERVED',
  'EXILE',
  'OTHER',
] as const)

const VALID_MARRIAGE_RANKS = new Set([
  'PRIMARY',
  'SECONDARY',
  'CONCUBINE',
  'MORGANATIC',
  'COMMON_LAW',
  'OTHER',
] as const)

const VALID_MARRIAGE_END_REASONS = new Set([
  'DEATH',
  'DIVORCE',
  'DEPOSED',
  'ANNULMENT',
  'SEPARATION',
  'OTHER',
] as const)

const PERSON_ASSIST_JSON_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    surname: { type: 'STRING', nullable: true },
    name: { type: 'STRING' },
    middleName: { type: 'STRING', nullable: true },
    nameDisplayOrder: { type: 'STRING', nullable: true },
    originalName: { type: 'STRING', nullable: true },
    surnameMeaning: { type: 'STRING', nullable: true },
    nameMeaning: { type: 'STRING', nullable: true },
    middleNameMeaning: { type: 'STRING', nullable: true },
    gender: { type: 'STRING', nullable: true },
    primaryCountryName: { type: 'STRING', nullable: true },
    dynastyName: { type: 'STRING', nullable: true },
    religionName: { type: 'STRING', nullable: true },
    birthEra: { type: 'STRING', nullable: true },
    birthYear: { type: 'INTEGER', nullable: true },
    birthMonth: { type: 'INTEGER', nullable: true },
    birthDay: { type: 'INTEGER', nullable: true },
    isBirthDateUnknown: { type: 'BOOLEAN', nullable: true },
    isBirthDateApproximate: { type: 'BOOLEAN', nullable: true },
    birthNote: { type: 'STRING', nullable: true },
    isAlive: { type: 'BOOLEAN', nullable: true },
    deathEra: { type: 'STRING', nullable: true },
    deathYear: { type: 'INTEGER', nullable: true },
    deathMonth: { type: 'INTEGER', nullable: true },
    deathDay: { type: 'INTEGER', nullable: true },
    isDeathDateUnknown: { type: 'BOOLEAN', nullable: true },
    isDeathDateApproximate: { type: 'BOOLEAN', nullable: true },
    deathType: { type: 'STRING', nullable: true },
    deathCause: { type: 'STRING', nullable: true },
    deathNote: { type: 'STRING', nullable: true },
    floruitEra: { type: 'STRING', nullable: true },
    floruitStartYear: { type: 'INTEGER', nullable: true },
    floruitEndYear: { type: 'INTEGER', nullable: true },
    birthPlaceModern: { type: 'STRING', nullable: true },
    birthPlaceHistorical: { type: 'STRING', nullable: true },
    birthPlaceLatitude: { type: 'NUMBER', nullable: true },
    birthPlaceLongitude: { type: 'NUMBER', nullable: true },
    deathPlaceModern: { type: 'STRING', nullable: true },
    deathPlaceHistorical: { type: 'STRING', nullable: true },
    deathPlaceLatitude: { type: 'NUMBER', nullable: true },
    deathPlaceLongitude: { type: 'NUMBER', nullable: true },
    burialPlaceModern: { type: 'STRING', nullable: true },
    burialPlaceHistorical: { type: 'STRING', nullable: true },
    burialPlaceLatitude: { type: 'NUMBER', nullable: true },
    burialPlaceLongitude: { type: 'NUMBER', nullable: true },
    burialNote: { type: 'STRING', nullable: true },
    nicknames: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          nickname: { type: 'STRING' },
          type: { type: 'STRING' },
          reason: { type: 'STRING', nullable: true },
        },
        required: ['nickname', 'type'],
      },
    },
    countryAffiliations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          countryName: { type: 'STRING' },
          affiliationType: { type: 'STRING' },
          startDateIso: { type: 'STRING', nullable: true },
          endDateIso: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
        },
        required: ['countryName', 'affiliationType'],
      },
    },
    fatherName: { type: 'STRING', nullable: true },
    motherName: { type: 'STRING', nullable: true },
    adoptiveFatherName: { type: 'STRING', nullable: true },
    adoptiveMotherName: { type: 'STRING', nullable: true },
    spouses: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          marriageStartEra: { type: 'STRING', nullable: true },
          marriageStartYear: { type: 'INTEGER', nullable: true },
          marriageStartMonth: { type: 'INTEGER', nullable: true },
          marriageStartDay: { type: 'INTEGER', nullable: true },
          marriageEndEra: { type: 'STRING', nullable: true },
          marriageEndYear: { type: 'INTEGER', nullable: true },
          marriageEndMonth: { type: 'INTEGER', nullable: true },
          marriageEndDay: { type: 'INTEGER', nullable: true },
          marriageRank: { type: 'STRING', nullable: true },
          marriageEndReason: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
        },
        required: ['name'],
      },
    },
    illegitimate: { type: 'BOOLEAN', nullable: true },
    birthOrder: { type: 'INTEGER', nullable: true },
    genderBirthOrder: { type: 'INTEGER', nullable: true },
    influence: { type: 'INTEGER', nullable: true },
    biography: { type: 'STRING', nullable: true },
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
    tenures: PERSON_TENURE_SUGGESTIONS_JSON_SCHEMA,
    relationships: PERSON_RELATIONSHIP_SUGGESTIONS_JSON_SCHEMA,
  },
  required: [
    'surname',
    'name',
    'originalName',
    'gender',
    'primaryCountryName',
    'dynastyName',
    'religionName',
    'birthEra',
    'birthYear',
    'birthMonth',
    'birthDay',
    'isAlive',
    'deathEra',
    'deathYear',
    'deathMonth',
    'deathDay',
    'deathType',
    'deathCause',
    'birthPlaceModern',
    'birthPlaceHistorical',
    'deathPlaceModern',
    'deathPlaceHistorical',
    'burialPlaceModern',
    'burialPlaceHistorical',
    'nicknames',
    'fatherName',
    'motherName',
    'spouses',
    'biography',
    'sections',
    'tenures',
    'relationships',
  ],
}

interface RawPersonAssistJson {
  surname?: unknown
  name?: unknown
  middleName?: unknown
  nameDisplayOrder?: unknown
  originalName?: unknown
  surnameMeaning?: unknown
  nameMeaning?: unknown
  middleNameMeaning?: unknown
  gender?: unknown
  primaryCountryName?: unknown
  dynastyName?: unknown
  religionName?: unknown
  birthEra?: unknown
  birthYear?: unknown
  birthMonth?: unknown
  birthDay?: unknown
  isBirthDateUnknown?: unknown
  isBirthDateApproximate?: unknown
  birthNote?: unknown
  isAlive?: unknown
  deathEra?: unknown
  deathYear?: unknown
  deathMonth?: unknown
  deathDay?: unknown
  isDeathDateUnknown?: unknown
  isDeathDateApproximate?: unknown
  deathType?: unknown
  deathCause?: unknown
  deathNote?: unknown
  floruitEra?: unknown
  floruitStartYear?: unknown
  floruitEndYear?: unknown
  birthPlaceModern?: unknown
  birthPlaceHistorical?: unknown
  birthPlaceLatitude?: unknown
  birthPlaceLongitude?: unknown
  deathPlaceModern?: unknown
  deathPlaceHistorical?: unknown
  deathPlaceLatitude?: unknown
  deathPlaceLongitude?: unknown
  burialPlaceModern?: unknown
  burialPlaceHistorical?: unknown
  burialPlaceLatitude?: unknown
  burialPlaceLongitude?: unknown
  burialNote?: unknown
  nicknames?: Array<{
    nickname?: unknown
    type?: unknown
    reason?: unknown
  }>
  countryAffiliations?: Array<{
    countryName?: unknown
    affiliationType?: unknown
    startDateIso?: unknown
    endDateIso?: unknown
    note?: unknown
  }>
  /** 재위·재임 후보 — person-tenure-suggestions.ts가 정리 */
  tenures?: unknown
  /** 인간관계 후보 — person-relationship-suggestions.ts가 정리 */
  relationships?: unknown
  fatherName?: unknown
  motherName?: unknown
  adoptiveFatherName?: unknown
  adoptiveMotherName?: unknown
  spouses?: Array<{
    name?: unknown
    marriageStartEra?: unknown
    marriageStartYear?: unknown
    marriageStartMonth?: unknown
    marriageStartDay?: unknown
    marriageEndEra?: unknown
    marriageEndYear?: unknown
    marriageEndMonth?: unknown
    marriageEndDay?: unknown
    marriageRank?: unknown
    marriageEndReason?: unknown
    note?: unknown
  }>
  illegitimate?: unknown
  birthOrder?: unknown
  genderBirthOrder?: unknown
  influence?: unknown
  biography?: unknown
  sections?: Array<{
    title?: unknown
    content?: unknown
  }>
}

const VALID_TENURE_POSITION_TYPES = new Set<
  TenureFormAssistResponseDto['positionType']
>([
  'HEAD_OF_STATE',
  'HEAD_OF_GOVERNMENT',
  'DEPUTY_HEAD_OF_STATE',
  'HEIR_APPARENT',
  'REGENT',
  'CABINET_MINISTER',
  'VICE_MINISTER',
  'LEGISLATOR',
  'JUDICIARY',
  'LOCAL_GOVERNMENT',
  'SPECIAL_POSITION',
  'DIPLOMATIC_POST',
  'MILITARY_COMMANDER',
  'ROYAL_NOBLE_TITLE',
  'OTHER',
])

const VALID_TENURE_TRACKS = new Set<
  TenureFormAssistResponseDto['affiliationTrack']
>(['HEAD', 'DEPARTMENT', 'MILITARY', 'OTHER'])

const VALID_APPOINTMENT_METHODS = new Set<
  NonNullable<TenureFormAssistResponseDto['appointmentMethod']>
>([
  'DIRECT_ELECTION',
  'INDIRECT_ELECTION',
  'APPOINTMENT',
  'HEREDITARY',
  'COUP',
  'PARLIAMENTARY_ELECTION',
  'CONQUEST',
  'RESTORATION',
  'ELECTIVE_MONARCHY',
  'TREATY',
  'OTHER',
])

const VALID_TENURE_END_REASONS = new Set<
  NonNullable<TenureFormAssistResponseDto['endReason']>
>([
  'TERM_COMPLETED',
  'RESIGNATION',
  'ABDICATION',
  'SUCCESSION_TRANSFER',
  'REMOVAL',
  'IMPEACHMENT',
  'DEATH_IN_OFFICE',
  'OVERTHROWN',
  'WAR_DEFEAT',
  'STATE_DISSOLVED',
  'OTHER',
])

const TENURE_ASSIST_JSON_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    countryName: { type: 'STRING', nullable: true },
    affiliationTrack: { type: 'STRING' },
    isMonarchical: { type: 'BOOLEAN' },
    positionTitle: { type: 'STRING' },
    positionTitleEn: { type: 'STRING', nullable: true },
    specificTitle: { type: 'STRING', nullable: true },
    positionType: { type: 'STRING' },
    rankTitle: { type: 'STRING', nullable: true },
    departmentName: { type: 'STRING', nullable: true },
    militaryUnitName: { type: 'STRING', nullable: true },
    partyName: { type: 'STRING', nullable: true },
    chamberName: { type: 'STRING', nullable: true },
    cabinetName: { type: 'STRING', nullable: true },
    accessionEventHint: { type: 'STRING', nullable: true },
    // 날짜는 문자열 하나('1940-05-10'·'1940-05'·'1940') — 정수 연·월·일 칸은 연도에서 숫자가 폭주한다
    startEra: { type: 'STRING' },
    startDate: { type: 'STRING', nullable: true },
    isOngoing: { type: 'BOOLEAN' },
    endEra: { type: 'STRING' },
    endDate: { type: 'STRING', nullable: true },
    ordinal: { type: 'INTEGER', nullable: true },
    subTermNumber: { type: 'INTEGER', nullable: true },
    regnalName: { type: 'STRING', nullable: true },
    dynastyOrdinal: { type: 'INTEGER', nullable: true },
    appointmentMethod: { type: 'STRING', nullable: true },
    appointmentDetail: { type: 'STRING', nullable: true },
    endReason: { type: 'STRING', nullable: true },
    endReasonDetail: { type: 'STRING', nullable: true },
    notes: { type: 'STRING', nullable: true },
  },
  // 모르면 null로라도 모두 출력하게 — 선택 칸은 모델이 통째로 빼먹는다(정당·내각·경위 누락)
  required: [
    'countryName',
    'affiliationTrack',
    'isMonarchical',
    'positionTitle',
    'positionTitleEn',
    'specificTitle',
    'positionType',
    'rankTitle',
    'departmentName',
    'militaryUnitName',
    'partyName',
    'chamberName',
    'cabinetName',
    'accessionEventHint',
    'startEra',
    'startDate',
    'isOngoing',
    'endEra',
    'endDate',
    'ordinal',
    'subTermNumber',
    'regnalName',
    'dynastyOrdinal',
    'appointmentMethod',
    'appointmentDetail',
    'endReason',
    'endReasonDetail',
    'notes',
  ],
}

interface RawTenureAssistJson {
  /** 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' */
  startDate?: unknown
  endDate?: unknown
  countryName?: unknown
  affiliationTrack?: unknown
  isMonarchical?: unknown
  positionTitle?: unknown
  positionTitleEn?: unknown
  specificTitle?: unknown
  positionType?: unknown
  rankTitle?: unknown
  departmentName?: unknown
  militaryUnitName?: unknown
  partyName?: unknown
  chamberName?: unknown
  cabinetName?: unknown
  accessionEventHint?: unknown
  startEra?: unknown
  startYear?: unknown
  startMonth?: unknown
  startDay?: unknown
  isOngoing?: unknown
  endEra?: unknown
  endYear?: unknown
  endMonth?: unknown
  endDay?: unknown
  ordinal?: unknown
  subTermNumber?: unknown
  regnalName?: unknown
  dynastyOrdinal?: unknown
  appointmentMethod?: unknown
  appointmentDetail?: unknown
  endReason?: unknown
  endReasonDetail?: unknown
  notes?: unknown
}

@Injectable()
export class AiFormAssistService {
  private readonly logger = new Logger(AiFormAssistService.name)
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
    let errorDetail: string | null = null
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
        '7. summary는 백과사전 문체로 4~6문장, 최소 300자(300~500자)로 쓰십시오 — 제정 배경과 취지, 규율 대상, 구성(편·장·조 수 등 알려진 경우), 핵심 조항의 구체적 내용, 시행 후 영향을 차례로 담으십시오. note에는 제헌·입법 경위, 가결·반포 주체, 폐지·개정 경위를 2~3문장, 120~180자로 적으십시오(180자를 넘기지 마십시오). 확실하지 않은 사실은 지어내지 마십시오.',
        '8. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null로 두십시오.',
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
          primaryTimeoutMs: 45_000,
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
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패 (응답 길이 ${cloudRes.text.length}자)`
          this.logger.warn(
            `[assistLawForm] ${errorDetail} | snippet=${cloudRes.text.slice(0, 200)}`,
          )
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답이 중간에 잘리거나 형식이 어긋나 기본값만 채웠습니다. Gemini 3 Flash 모델로 다시 시도해 주세요.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistLawForm] Gemini 호출 실패: ${errorDetail}`)
        fallbackNotice = `AI 모델 호출 실패로 규칙 기반 폴백만 적용했습니다: ${errorDetail}`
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

    // law.note는 VARCHAR(191)
    const note =
      typeof rawJson?.note === 'string' && rawJson.note.trim()
        ? clipToSentence(rawJson.note, 190)
        : null

    const latencyMs = Date.now() - startedAt
    const lawDiagnostics: string[] = [
      `처리 모델: ${modelName} (${latencyMs}ms)`,
    ]
    if (fallbackNotice) lawDiagnostics.push(fallbackNotice)
    if (errorDetail) lawDiagnostics.push(`오류 상세: ${errorDetail}`)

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
        ? `[법령 등록 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[법령 등록 도우미] ${name}`,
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
      errorDetail,
      diagnostics: lawDiagnostics,
      latencyMs,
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
        '4. 답변은 결론을 먼저 한두 문장으로 밝힌 뒤, 근거 법령별 내용과 서로의 관계(개정·대체·충돌)를 4~8문장, 300~700자로 구체적으로 설명하십시오. 근거가 부족하면 그 사실을 분명히 밝히십시오.',
        effectiveYear != null
          ? `5. 현재 ${effectiveYear}년 기준 유효 법령 필터가 켜져 있으므로 해당 시점의 규범 효력을 중심으로 서술하십시오.`
          : '',
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: piiSession.maskedText,
          temperature: 0.1,
          primaryTimeoutMs: 45_000,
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
   * 인물 등록·수정 모달/페이지/모바일 전용 AI 초안 채우기 도우미
   */
  async assistPersonForm(
    dto: PersonFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<PersonFormAssistResponseDto> {
    const startedAt = Date.now()
    const seedFullName = [dto.currentSurname, dto.currentName]
      .map((part) => (part ?? '').trim())
      .filter(Boolean)
      .join(' ')
    const baseText = (dto.promptOrText || seedFullName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '인물 이름이나 참고할 약력·사료 원문을 입력해 주세요.',
      )
    }

    const parsedDoc = parseStructuredDocument({
      title: seedFullName || undefined,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
      { skipLivingPersonNames: true },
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

    let modelName = 'papyrus-person-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: RawPersonAssistJson | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')
      const [positionCatalogTitles, dynastyCatalogNames] = await Promise.all([
        this.getPositionCatalogTitles(),
        this.getDynastyCatalogNames(),
      ])
      const systemInstruction = [
        '당신은 역사·국제관계·인물 아카이브 플랫폼 Papyrus의 인물 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 인물명, 한 줄 설명, 또는 백과/사료 원문을 분석하여 인물 등록 양식 전체 JSON을 한국어로 정확히 작성하십시오.',
        '사용자가 인물 이름만 단독으로 입력한 경우(예: "펠리페 4세", "카라 무스타파 파샤", "이순신")에도 검증된 세계사·한국사·인명사전 지식을 적극 활용하여 성별·원어명·국적·왕조/가문·종교·출생 및 사망 연월일·사인·출생지/사망지/묘소·대표 별칭·가족 관계·핵심 약력을 빠짐없이 채우십시오.',
        '필수 규칙:',
        '1. [성명 분리] 동양권 성명 인물(예: 이순신, 도쿠가와 이에야스, 제갈량)은 surname("이", "도쿠가와", "제갈")과 name("순신", "이에야스", "량")으로 분리하고 nameDisplayOrder는 "korean"으로 지정하십시오. 서양권 근현대·일반 성명 인물(예: 나폴레옹 보나파르트, 프랭클린 델러노 루스벨트)은 name("나폴레옹", "프랭클린"), middleName(있으면 "델러노", 없으면 null), surname("보나파르트", "루스벨트"), nameDisplayOrder: "western"으로 지정하십시오. 유럽 군주 칭호(예: 펠리페 4세, 루이 14세, 카를 5세, 레오폴트 1세), 오스만·이슬람권 관직/별호 결합 인물(예: 카라 무스타파 파샤, 메르지폰루 카라 무스타파 파샤, 쉴레이만 1세), 고대 단일명 인물(예: 소크라테스, 알렉산드로스 3세, 클레오파트라 7세)은 억지로 호칭이나 관직어("파샤", "칸", "4세")를 surname으로 쪼개지 말고 surname을 null로 둔 채 가장 널리 쓰이는 대표 통칭을 name에 적고(예: "펠리페 4세", "카라 무스타파 파샤"), 가문은 dynastyName(예: "합스부르크 가문", "쾨프륄뤼 가문")에, 이칭·출신지 호칭은 nicknames에 넣으십시오(조선·중국 군주처럼 본명 성씨가 명확한 동양 군주는 예: 세종 이도 → surname: "이", name: "도", nicknames TEMPLE_NAME: "세종"). name은 절대 비우지 마십시오.',
        '2. [원어·뜻·성별] originalName에는 한자(예: 李舜臣) 또는 현지 원어 표기(예: Felipe IV, Merzifonlu Kara Mustafa Paşa, Napoléon Bonaparte)를 적고, 한자 뜻이나 어원이 명확할 때만 surnameMeaning·nameMeaning을 40자 이내로 적으십시오(확실치 않으면 null). gender는 반드시 MALE 또는 FEMALE(미상이면 null).',
        '3. [국적·가문·종교] primaryCountryName에는 주 소속 국가(역사 인물이면 당대 역사국가명 우선, 예: 조선, 고려, 청나라, 프랑스 왕국, 프랑스 제1제국, 대영제국, 신성 로마 제국, 스페인 제국, 카스티야 왕국, 오스만 제국, 프로이센 왕국, 로마 제국; 현대 인물이면 대한민국, 미국 등)를 적으십시오. 왕실·귀족·명문가 출신이면 dynastyName(예: 합스부르크 가문, 부르봉-스파냐 가문, 보나파르트 가문, 오스만 왕조, 도쿠가와 가문; 한국 인물은 그 인물의 실제 본관+성씨 — 예시나 가장 유명한 본관으로 짐작하지 말 것, 본관이 확실하지 않으면 null), 종교가 명확하면 religionName(기독교, 가톨릭, 개신교, 정교회, 이슬람교, 불교, 유교, 유대교, 힌두교 등)을 적으십시오.' +
          (dynastyCatalogNames.length > 0
            ? ` dynastyName이 다음 Papyrus 가문 목록의 가문과 같은 가문이면 표기가 조금 달라도(예: 아르파드/아르파트, 왕조/가문) 목록의 이름을 글자 그대로 쓰십시오: ${dynastyCatalogNames.join(', ')}.`
            : ''),
        '4. [생몰·활동시기] 출생일(birthEra: AD/BC, birthYear, birthMonth, birthDay)과 사망일(deathEra: AD/BC, deathYear, deathMonth, deathDay)은 역사적 사실이 확실한 단위까지만 채우고 모르는 월/일은 null로 두십시오. 약(circa) 연도면 isBirthDateApproximate/isDeathDateApproximate를 true로, 완전 미상이면 isBirthDateUnknown/isDeathDateUnknown을 true로 두십시오. 현재 생존 인물이면 isAlive: true로 두고 사망 필드는 모두 null/false로 두십시오. 생몰년이 모두 미상인 고대·중세 인물만 floruitEra, floruitStartYear, floruitEndYear를 채우십시오.',
        '5. [사망 상세] 사망 인물의 deathType은 NATURAL(자연사), ILLNESS(병사), ASSASSINATION(암살), EXECUTION(처형), BATTLE(전사), ACCIDENT(사고사), SUICIDE(자살), UNKNOWN, OTHER 중 하나를 고르고, 구체적 사인(deathCause, 예: "노량해전 유탄 피격", "이질", "교살 처형")과 핵심 맥락 메모(birthNote, deathNote, 각 1문장 80자 이내)를 간결히 채우십시오.',
        '6. [공간·장소] 출생지·사망지·묘소/안장지는 현대 행정 지명(birthPlaceModern, deathPlaceModern, burialPlaceModern — 예: "스페인 바야돌리드", "세르비아 베오그라드", "서울특별시 중구 인현동")과 당대 역사 지명(birthPlaceHistorical, deathPlaceHistorical, burialPlaceHistorical — 예: "바야돌리드 왕궁", "엘에스코리알 수도원", "한성부 건천동")으로 나누어 적고, 위치가 명확하면 WGS84 위도·경도를 함께 적으십시오.',
        '7. [별칭·호칭] 자(COURTESY_NAME), 호(ART_NAME), 시호(POSTHUMOUS_NAME), 묘호(TEMPLE_NAME), 아명(CHILDHOOD_NAME), 출생명(BIRTH_NAME), 필명(PEN_NAME), 궁호·관명(COURT_TITLE), 세간의 별명·이칭(EPITHET, 예: "행성왕", "태양왕", "메르지폰루"), 존칭(HONORIFIC) 등 대표 별칭 1~4개를 nicknames에 유래(reason, 40자 이내)와 함께 넣으십시오.',
        '8. [추가 국가 소속·가족] 주 국적 외 겸임·통치·망명·타국 복무 이력이 있으면 countryAffiliations(최대 3개, startDateIso/endDateIso는 YYYY-MM-DD 형식만 허용)에 적으십시오. 주 국적과 같은 나라는 넣지 마십시오(자기 나라에서의 재위·재임은 tenures에 적습니다). 부모(fatherName, motherName), 양부모(adoptiveFatherName, adoptiveMotherName), 배우자(spouses 최대 3명: name, 혼인 연/월/일, marriageRank, marriageEndReason), 출생 서열(birthOrder, genderBirthOrder), 서출 여부(illegitimate)는 역사적으로 명확할 때만 채우십시오.',
        '9. [약력·단락] biography는 이 인물이 누구이며 왜 역사적으로 중요한지를 담은 4~6문장, 최소 350자(350~600자)의 객관적 백과사전 문체로 쓰십시오 — 출신·지위, 핵심 행적(연도 포함), 역사적 의의를 차례로. sections는 3~4개로, 생애를 시기·주제 흐름(예: "출생과 성장", "즉위와 권력 기반", "주요 업적·전쟁·정책", "말년과 평가")에 따라 나누고 각 단락은 구체적 사건·연도·인물·지명을 들어 3~5문장, 최소 250자(250~450자)로 쓰십시오. 한두 문장짜리 요약 단락은 쓰지 마십시오. 제목은 짧은 명사구, 단락끼리 내용이 겹치지 않게 하십시오. 정보가 적은 고대·전설적 인물은 확실한 만큼만 쓰고 단락 수를 줄이십시오. influence(0~100 정수)를 산정하십시오. 확실하지 않은 사실은 추측하지 말고 전승·추정은 그렇다고 밝히십시오.',
        `10. [재위·재임] 이 인물이 군주(국왕·황제·대공·칸·술탄 등)로 다스렸거나 국가원수·정부수반·섭정·각료·총독·국가 단위 군 최고지휘관 같은 국가 공직을 맡은 것이 역사적으로 분명하면 tenures(최대 ${MAX_PERSON_TENURE_SUGGESTIONS}개, 비중 큰 순)에 적으십시오. 부족장·귀족 작위·교회 직분·지방 영주처럼 국가 공직이 아니거나, 교수·연구자·기업 임원처럼 학술·민간 직위면 넣지 마십시오. 해당 없으면 빈 배열. positionTitle에는 그 사람이 실제로 맡은 직함을 정확히 적으십시오. 다음 Papyrus 직위 목록에 **같은 기관·같은 등급의 같은 직위**가 있을 때만 그 이름을 글자 그대로 쓰고(예: "수상"이 목록의 "총리"와 같은 직위면 "총리"), 비슷해 보이는 다른 직위로 바꾸지 마십시오 — 예를 들어 관영 제철소의 장관(長官)을 "총독"으로, 농상무성 광산국장을 "장관"으로 바꾸면 틀립니다. 일본·중국 관직의 장관(長官)은 기관장이라는 뜻으로 내각 장관(대신)이 아니니, 그런 직위는 "관영 야하타 제철소 장관"처럼 기관 이름을 붙인 당대 직함으로 적고 positionType은 OTHER로 두십시오. 직위 목록: ${positionCatalogTitles.join(', ')}. positionType은 HEAD_OF_STATE, HEAD_OF_GOVERNMENT, DEPUTY_HEAD_OF_STATE, HEIR_APPARENT, REGENT, CABINET_MINISTER, VICE_MINISTER, LEGISLATOR, JUDICIARY, LOCAL_GOVERNMENT, SPECIAL_POSITION, DIPLOMATIC_POST, MILITARY_COMMANDER, OTHER 중 하나, 군주직이면 isMonarchical true와 regnalName(재위명, 예: "루이 14세", "아르파드")·dynastyOrdinal(왕조 내 몇 번째)을 적으십시오. countryName은 그 직위를 맡은 당대 국가명(primaryCountryName과 같은 표기 규칙). ordinal은 그 나라에서 그 직위의 몇 대째인지가 확실할 때만. 재임 시작·종료는 startDate/endDate에 "YYYY-MM-DD"(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 문자열로 확실한 단위까지만 적고 기원전이면 startEra/endEra를 "BC"로 하며, 지금도 재임 중이면 isOngoing true. appointmentMethod(HEREDITARY, ELECTIVE_MONARCHY, APPOINTMENT, DIRECT_ELECTION, INDIRECT_ELECTION, PARLIAMENTARY_ELECTION, COUP, CONQUEST, RESTORATION, TREATY, OTHER)·endReason(DEATH_IN_OFFICE, ABDICATION, OVERTHROWN, RESIGNATION, REMOVAL, TERM_COMPLETED, SUCCESSION_TRANSFER, WAR_DEFEAT, STATE_DISSOLVED, IMPEACHMENT, OTHER)은 분명할 때만 적으십시오. 모든 칸을 빠짐없이 출력하고 모르는 값은 null로 두십시오. 끝난 재임이면 endDate를 반드시 적으십시오(예: "1945-07-26"). note에는 그 재위·재임 동안의 주요 정책·전쟁·업적을 구체적 연도와 함께 2~3문장(120~250자)으로 쓰십시오. 날짜나 대수를 지어내지 마십시오.`,
        `11. [인간관계] 가족(부모·양부모·배우자·자녀·형제자매·이복형제)과 사촌·숙질 같은 혈족을 뺀 사람 중, 이 인물과 생전에 직접 교류한 관계가 역사적으로 분명히 기록된 인물을 relationships(최대 ${MAX_PERSON_RELATIONSHIP_SUGGESTIONS}명, 비중 큰 순)에 적으십시오 — 스승·제자, 맹우·협력자, 후원자, 정적·원수, 라이벌, 절친, 연인 등. 해당 없으면 빈 배열. personName은 그 인물의 가장 널리 쓰이는 한국어 통칭(가족 이름과 같은 표기 규칙). 사제 관계는 생전에 직접 가르치고 배운 경우에만 relationshipType "MENTOR"와 subjectRole(이 인물이 가르친 쪽이면 "MENTOR", 배운 쪽이면 "STUDENT")로 적고, 저작을 통한 영향·사숙(私淑)·사후 계승은 사제로도 일반 관계로도 넣지 마십시오(만난 적 없는 선대 인물은 제외). 그 밖에는 relationshipType "GENERAL"과 subjectRole null. tags는 FRIEND(친구), CLOSE_FRIEND(절친), LOVER(연인), RIVAL(라이벌), ENEMY(정적·원수), ALLY(협력자·맹우), COLLEAGUE(동료), PATRON(이 인물을 후원한 사람), CLIENT(이 인물이 후원한 사람), RELATIVE(사돈·외척처럼 혼인으로 맺은 친척), OTHER 중 맞는 것 1~2개(사제 관계에는 PATRON·CLIENT를 쓰지 마십시오). affinityLevel은 관계의 우호도(-2 매우 적대, -1 적대, 0 중립, 1 우호, 2 매우 우호)로 사료상 분명할 때만, 모르면 null. 관계 시작·끝은 startDate/endDate에 "YYYY"(확실하면 "YYYY-MM")로, 기원전이면 startEra/endEra "BC". note에는 관계의 근거가 되는 사실을 연도와 함께 1~2문장(60~150자)으로 쓰십시오. 신뢰도나 권력 관계는 적지 마십시오. 관계를 지어내지 마십시오.`,
      ].join('\n')

      const contextHint = (dto.contextHint ?? '').trim().slice(0, 200)
      const userPrompt = [
        seedFullName ? `현재 입력된 인물명: ${seedFullName}` : '',
        countryContextLabel ? `현재 선택된 소속 국가 컨텍스트: ${countryContextLabel}` : '',
        contextHint
          ? `누구인지 가려내는 단서(이 인물이 관련된 사건·맥락): ${contextHint} — 이 단서는 동명이인을 구분하는 데만 쓰십시오. biography·sections·tenures·relationships는 이 사건이 아니라 인물의 생애 전체를 고르게 다루고, 이 사건은 생애의 한 대목으로 비중에 맞게만 언급하십시오.`
          : '',
        isBareQuery
          ? `분석 대상 인물(검증된 역사·인명사전 지식을 적극 활용하여 양식 전체 JSON을 빠짐없이 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: PERSON_ASSIST_JSON_SCHEMA,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
          // 약력·단락을 길게 쓰므로 기본 모델을 24초에 버리지 않는다(프론트 제한 75초 안)
          primaryTimeoutMs: 45_000,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<RawPersonAssistJson>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패 (응답 길이 ${cloudRes.text.length}자)`
          this.logger.warn(
            `[assistPersonForm] ${errorDetail} | snippet=${cloudRes.text.slice(0, 220)}`,
          )
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답이 중간에 잘리거나 형식이 깨져 항목을 추출하지 못했습니다. Gemini 3 Flash 모델로 다시 시도해 주세요.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistPersonForm] Gemini 호출 실패: ${errorDetail}`)
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    }

    // 1) 성명 정규화 (name 필수 보장)
    const cleanStr = (val: unknown, maxLen = 300): string | null => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed ? trimmed.slice(0, maxLen) : null
    }

    let surname = cleanStr(rawJson?.surname, 30) ?? cleanStr(dto.currentSurname, 30)
    let name =
      cleanStr(rawJson?.name, 30) ??
      cleanStr(dto.currentName, 30) ??
      cleanStr(parsedDoc.documentTitle, 30) ??
      baseText.slice(0, 30)
    const middleName = cleanStr(rawJson?.middleName, 50)

    if (!name && surname) {
      name = surname
      surname = null
    }
    if (surname && name === surname) {
      surname = null
    }

    const rawOrder = String(rawJson?.nameDisplayOrder ?? '').trim().toLowerCase()
    const nameDisplayOrder: 'korean' | 'western' | null =
      !surname && !middleName
        ? null
        : rawOrder === 'western'
          ? 'western'
          : rawOrder === 'korean'
            ? 'korean'
            : null

    const originalName = cleanStr(rawJson?.originalName, 100)
    const surnameMeaning = surname ? cleanStr(rawJson?.surnameMeaning, 300) : null
    const nameMeaning = cleanStr(rawJson?.nameMeaning, 300)
    const middleNameMeaning = middleName
      ? cleanStr(rawJson?.middleNameMeaning, 300)
      : null

    const rawGender = String(rawJson?.gender ?? '').trim().toUpperCase()
    const gender: 'MALE' | 'FEMALE' | null =
      rawGender === 'MALE' || rawGender === 'FEMALE' ? rawGender : null

    // 2) 생몰·활동시기 정규화 및 시계열 무결성 검증
    const now = new Date()
    const todayYmdKey =
      now.getUTCFullYear() * 10000 +
      (now.getUTCMonth() + 1) * 100 +
      now.getUTCDate()

    const parseLifeDate = (
      eraRaw: unknown,
      yearRaw: unknown,
      monthRaw: unknown,
      dayRaw: unknown,
      unknownRaw: unknown,
      approxRaw: unknown,
    ): PersonFormAssistDateDto & { signedYear: number | null; sortKey: number | null } => {
      const era: 'BC' | 'AD' =
        String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
      const yearNum =
        typeof yearRaw === 'number' &&
        Number.isFinite(yearRaw) &&
        yearRaw >= 1 &&
        yearRaw <= 9999
          ? Math.trunc(yearRaw)
          : null
      if (Boolean(unknownRaw) || yearNum == null) {
        return {
          era: 'AD',
          year: null,
          month: null,
          day: null,
          isUnknown: Boolean(unknownRaw) && yearNum == null,
          isApproximate: false,
          signedYear: null,
          sortKey: null,
        }
      }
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

      const candidateYmd =
        yearNum * 10000 + (monthNum ?? 1) * 100 + (dayNum ?? 1)
      if (era === 'AD' && candidateYmd > todayYmdKey) {
        return {
          era: 'AD',
          year: null,
          month: null,
          day: null,
          isUnknown: false,
          isApproximate: false,
          signedYear: null,
          sortKey: null,
        }
      }

      const signedYear = era === 'BC' ? -yearNum : yearNum
      const sortKey =
        signedYear * 10000 + (monthNum ?? 1) * 100 + (dayNum ?? 1)

      return {
        era,
        year: yearNum,
        month: monthNum,
        day: dayNum,
        isUnknown: false,
        isApproximate: Boolean(approxRaw),
        signedYear,
        sortKey,
      }
    }

    // 폴백 정규식 연도 추출 (예: "1545년 ~ 1598년", "1545.4.28~1598.12.16", "(1769-1821)")
    const lifespanRegexMatch =
      /(\d{3,4})\s*(?:년\s*)?(?:\d{1,2}\s*[월.\-/]\s*(?:\d{1,2}\s*일?\s*)?)?[~∼–—\-]\s*(\d{3,4})/.exec(
        parsedDoc.normalizedText,
      )
    const fallbackBirthYear = lifespanRegexMatch
      ? Number.parseInt(lifespanRegexMatch[1], 10)
      : null
    const fallbackDeathYear = lifespanRegexMatch
      ? Number.parseInt(lifespanRegexMatch[2], 10)
      : null

    const birthParsed = rawJson
      ? parseLifeDate(
          rawJson.birthEra,
          rawJson.birthYear,
          rawJson.birthMonth,
          rawJson.birthDay,
          rawJson.isBirthDateUnknown,
          rawJson.isBirthDateApproximate,
        )
      : parseLifeDate('AD', fallbackBirthYear, null, null, false, false)

    const isAlive = Boolean(rawJson?.isAlive)
    let deathParsed = isAlive
      ? {
          era: 'AD' as const,
          year: null,
          month: null,
          day: null,
          isUnknown: false,
          isApproximate: false,
          signedYear: null,
          sortKey: null,
        }
      : rawJson
        ? parseLifeDate(
            rawJson.deathEra,
            rawJson.deathYear,
            rawJson.deathMonth,
            rawJson.deathDay,
            rawJson.isDeathDateUnknown,
            rawJson.isDeathDateApproximate,
          )
        : parseLifeDate('AD', fallbackDeathYear, null, null, false, false)

    // 사망일 < 출생일 역전 시 사망일 무효화
    if (
      birthParsed.signedYear != null &&
      deathParsed.signedYear != null &&
      (deathParsed.signedYear < birthParsed.signedYear ||
        (deathParsed.signedYear === birthParsed.signedYear &&
          birthParsed.month != null &&
          deathParsed.month != null &&
          (deathParsed.month < birthParsed.month ||
            (deathParsed.month === birthParsed.month &&
              birthParsed.day != null &&
              deathParsed.day != null &&
              deathParsed.day < birthParsed.day))))
    ) {
      deathParsed = {
        era: 'AD',
        year: null,
        month: null,
        day: null,
        isUnknown: false,
        isApproximate: false,
        signedYear: null,
        sortKey: null,
      }
    }

    const rawDeathType = String(rawJson?.deathType ?? '').trim().toUpperCase()
    const deathType =
      !isAlive &&
      VALID_DEATH_TYPES.has(
        rawDeathType as PersonFormAssistResponseDto['deathType'] & string,
      )
        ? (rawDeathType as PersonFormAssistResponseDto['deathType'])
        : null
    const deathCause = !isAlive ? cleanStr(rawJson?.deathCause, 300) : null
    const deathNote = !isAlive ? cleanStr(rawJson?.deathNote, 1000) : null
    const birthNote = cleanStr(rawJson?.birthNote, 1000)

    // floruit (생몰 모두 미상일 때 활동시기)
    const rawFloruitEra: 'BC' | 'AD' =
      String(rawJson?.floruitEra ?? 'AD').trim().toUpperCase() === 'BC'
        ? 'BC'
        : 'AD'
    const rawFloruitStart =
      typeof rawJson?.floruitStartYear === 'number' &&
      rawJson.floruitStartYear >= 1 &&
      rawJson.floruitStartYear <= 9999
        ? Math.trunc(rawJson.floruitStartYear)
        : null
    let rawFloruitEnd =
      typeof rawJson?.floruitEndYear === 'number' &&
      rawJson.floruitEndYear >= 1 &&
      rawJson.floruitEndYear <= 9999
        ? Math.trunc(rawJson.floruitEndYear)
        : null
    if (
      rawFloruitStart != null &&
      rawFloruitEnd != null &&
      ((rawFloruitEra === 'AD' && rawFloruitEnd < rawFloruitStart) ||
        (rawFloruitEra === 'BC' && rawFloruitEnd > rawFloruitStart))
    ) {
      rawFloruitEnd = null
    }
    const useFloruit =
      birthParsed.year == null &&
      deathParsed.year == null &&
      !isAlive &&
      (rawFloruitStart != null || rawFloruitEnd != null)
    const floruitEra: 'BC' | 'AD' | null = useFloruit ? rawFloruitEra : null
    const floruitStartYear = useFloruit ? rawFloruitStart : null
    const floruitEndYear = useFloruit ? rawFloruitEnd : null

    const effectiveSignedStartYear =
      birthParsed.signedYear ??
      (floruitStartYear != null
        ? (floruitEra === 'BC' ? -1 : 1) * floruitStartYear
        : null)
    const effectiveSignedEndYear =
      deathParsed.signedYear ??
      (floruitEndYear != null
        ? (floruitEra === 'BC' ? -1 : 1) * floruitEndYear
        : null)

    // 3) 별칭 정규화
    const seenNicknames = new Set<string>()
    const nicknames: PersonFormAssistNicknameDto[] = Array.isArray(
      rawJson?.nicknames,
    )
      ? rawJson.nicknames
          .map((item) => {
            const nick = cleanStr(item?.nickname, 80)
            if (!nick) return null
            const key = normalizeLookupName(nick)
            if (!key || seenNicknames.has(key)) return null
            seenNicknames.add(key)
            const rawType = String(item?.type ?? 'OTHER').trim().toUpperCase()
            const type = VALID_NICKNAME_TYPES.has(rawType as 'EPITHET')
              ? rawType
              : 'OTHER'
            return {
              nickname: nick,
              type,
              reason: cleanStr(item?.reason, 300),
            }
          })
          .filter((item): item is PersonFormAssistNicknameDto => item !== null)
          .slice(0, 6)
      : []

    // 4) 서열·영향력·전기 단락 정규화
    const toPositiveOrder = (val: unknown): number | null =>
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val >= 1 &&
      val <= 99
        ? Math.trunc(val)
        : null

    const birthOrder = toPositiveOrder(rawJson?.birthOrder)
    const genderBirthOrder = toPositiveOrder(rawJson?.genderBirthOrder)
    const illegitimate = Boolean(rawJson?.illegitimate)

    const influence =
      typeof rawJson?.influence === 'number' && Number.isFinite(rawJson.influence)
        ? Math.min(100, Math.max(0, Math.round(rawJson.influence)))
        : null

    const displayFullLabel =
      nameDisplayOrder === 'western'
        ? [name, middleName, surname].filter(Boolean).join(' ')
        : `${surname ?? ''}${name}`

    const biography =
      cleanStr(rawJson?.biography, 2000) ||
      parsedDoc.clauses
        .slice(0, 2)
        .map((clause) => clause.content)
        .join(' ')
        .slice(0, 360) ||
      `${displayFullLabel}에 관한 인물 기록 초안입니다.`

    const sections: PersonFormAssistSectionDto[] = Array.isArray(
      rawJson?.sections,
    )
      ? rawJson.sections
          .map((sec) => {
            const secTitle = cleanStr(sec?.title, 120)
            const secContent = cleanStr(sec?.content, 4000)
            if (!secTitle || !secContent) return null
            return { title: secTitle, content: secContent }
          })
          .filter((sec): sec is PersonFormAssistSectionDto => sec !== null)
          .slice(0, 5)
      : []

    // 5) DB 정본 매칭 (국적 · 추가 국가 소속 · 가문 · 종교 · 장소 · 가족)
    const matchedEntities = await this.matchPersonFormEntities({
      actorAccountId,
      primaryCountryHint:
        cleanStr(rawJson?.primaryCountryName, 100) ||
        (countryContextLabel ? countryContextLabel : null),
      fallbackCountryId: dto.countryId ?? null,
      fallbackHistoricalCountryId: dto.historicalCountryId ?? null,
      dynastyHint: cleanStr(rawJson?.dynastyName, 100),
      religionHint: cleanStr(rawJson?.religionName, 100),
      rawAffiliations: Array.isArray(rawJson?.countryAffiliations)
        ? rawJson.countryAffiliations
        : [],
      rawPlaces: {
        birthModern: cleanStr(rawJson?.birthPlaceModern, 200),
        birthHistorical: cleanStr(rawJson?.birthPlaceHistorical, 200),
        birthLat: rawJson?.birthPlaceLatitude,
        birthLng: rawJson?.birthPlaceLongitude,
        deathModern: !isAlive ? cleanStr(rawJson?.deathPlaceModern, 200) : null,
        deathHistorical: !isAlive
          ? cleanStr(rawJson?.deathPlaceHistorical, 200)
          : null,
        deathLat: !isAlive ? rawJson?.deathPlaceLatitude : null,
        deathLng: !isAlive ? rawJson?.deathPlaceLongitude : null,
        burialModern: !isAlive ? cleanStr(rawJson?.burialPlaceModern, 200) : null,
        burialHistorical: !isAlive
          ? cleanStr(rawJson?.burialPlaceHistorical, 200)
          : null,
        burialLat: !isAlive ? rawJson?.burialPlaceLatitude : null,
        burialLng: !isAlive ? rawJson?.burialPlaceLongitude : null,
      },
      fatherHint: cleanStr(rawJson?.fatherName, 80),
      motherHint: cleanStr(rawJson?.motherName, 80),
      adoptiveFatherHint: cleanStr(rawJson?.adoptiveFatherName, 80),
      adoptiveMotherHint: cleanStr(rawJson?.adoptiveMotherName, 80),
      rawSpouses: Array.isArray(rawJson?.spouses) ? rawJson.spouses : [],
      excludePersonId: dto.excludePersonId ?? null,
      selfBirthSigned: birthParsed.signedYear,
      selfDeathSigned: deathParsed.signedYear,
      effectiveSignedStartYear,
      effectiveSignedEndYear,
    })

    const burialNote = !isAlive ? cleanStr(rawJson?.burialNote, 500) : null

    // 6) 재위·재임 후보 — 재임 도우미와 같은 매칭으로 직위 정의·국가를 DB 정본에 맞춘다
    const tenures = await this.matchPersonTenureSuggestions(rawJson?.tenures, {
      actorAccountId,
      countryId: matchedEntities.matchedCountryId,
      historicalCountryId: matchedEntities.matchedHistoricalCountryId,
    })

    // 7) 인간관계 후보 — 상대 인물을 DB에서 찾고(생애가 겹치는 사람만), 가족으로 이미 맞춘 사람은 뺀다
    const relationships = await this.matchPersonRelationshipSuggestions(
      rawJson?.relationships,
      {
        actorAccountId,
        selfNames: [displayFullLabel, name, originalName ?? ''],
        familyNames: [
          cleanStr(rawJson?.fatherName, 80) ?? '',
          cleanStr(rawJson?.motherName, 80) ?? '',
          cleanStr(rawJson?.adoptiveFatherName, 80) ?? '',
          cleanStr(rawJson?.adoptiveMotherName, 80) ?? '',
          ...(Array.isArray(rawJson?.spouses) ? rawJson.spouses : []).map(
            (spouse) => cleanStr(spouse?.name, 80) ?? '',
          ),
        ],
        familyPersonIds: [
          matchedEntities.father?.personId,
          matchedEntities.mother?.personId,
          matchedEntities.adoptiveFather?.personId,
          matchedEntities.adoptiveMother?.personId,
          ...matchedEntities.spouses.map((spouse) => spouse.person.personId),
        ].filter((id): id is string => Boolean(id)),
        parentPersonIds: [
          matchedEntities.father?.personId,
          matchedEntities.mother?.personId,
          matchedEntities.adoptiveFather?.personId,
          matchedEntities.adoptiveMother?.personId,
        ].filter((id): id is string => Boolean(id)),
        excludePersonId: dto.excludePersonId ?? null,
        selfStartSigned: birthParsed.signedYear ?? effectiveSignedStartYear,
        selfEndSigned:
          deathParsed.signedYear ??
          (isAlive ? new Date().getUTCFullYear() : effectiveSignedEndYear),
        dynastyId: matchedEntities.matchedDynastyId,
        countryId: matchedEntities.matchedCountryId,
        historicalCountryId: matchedEntities.matchedHistoricalCountryId,
      },
    )

    const suggestedCountryName = cleanStr(rawJson?.primaryCountryName, 100)
    const suggestedDynastyName = cleanStr(rawJson?.dynastyName, 100)
    const suggestedReligionName = cleanStr(rawJson?.religionName, 100)
    const fatherHintRaw = cleanStr(rawJson?.fatherName, 80)
    const motherHintRaw = cleanStr(rawJson?.motherName, 80)

    const latencyMs = Date.now() - startedAt
    const personDiagnostics: string[] = [
      `처리 모델: ${modelName} (${latencyMs}ms)`,
    ]
    if (!this.geminiClient.isConfigured()) {
      personDiagnostics.push(
        '서버에 GEMINI_API_KEY가 설정되지 않아 규칙 기반 폴백으로 동작했습니다.',
      )
    }
    if (fallbackNotice) personDiagnostics.push(fallbackNotice)
    if (errorDetail) personDiagnostics.push(`오류 상세: ${errorDetail}`)
    if (
      suggestedCountryName &&
      !matchedEntities.matchedCountryId &&
      !matchedEntities.matchedHistoricalCountryId
    ) {
      personDiagnostics.push(
        `AI 추천 국적 ‘${suggestedCountryName}’이(가) DB 국가 목록과 자동 일치하지 않아 국적 직접 선택이 필요합니다.`,
      )
    }
    if (suggestedDynastyName && !matchedEntities.matchedDynastyId) {
      personDiagnostics.push(
        `AI 추천 가문 ‘${suggestedDynastyName}’이(가) DB 가문 목록에 없어 자동 연결을 건너뛰었습니다.`,
      )
    }
    if (fatherHintRaw && !matchedEntities.father) {
      personDiagnostics.push(
        `부친 ‘${fatherHintRaw}’이(가) 아직 인물 DB에 등록되어 있지 않아 가족 연결을 건너뛰었습니다.`,
      )
    }
    if (motherHintRaw && !matchedEntities.mother) {
      personDiagnostics.push(
        `모친 ‘${motherHintRaw}’이(가) 아직 인물 DB에 등록되어 있지 않아 가족 연결을 건너뛰었습니다.`,
      )
    }
    const unmatchedRelationNames = relationships
      .filter((relationship) => !relationship.matchedPerson)
      .map((relationship) => `‘${relationship.personName}’`)
    if (unmatchedRelationNames.length > 0) {
      personDiagnostics.push(
        `인간관계 후보 ${unmatchedRelationNames.join(', ')}은(는) 아직 인물 DB에 없어 바로 연결할 수 없습니다(등록 4단계에서 직접 고를 수 있습니다).`,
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
        ? `[인물 등록 도우미 · 오류 폴백] ${displayFullLabel} · ${errorDetail.slice(0, 300)}`
        : `[인물 등록 도우미] ${displayFullLabel} · 국적:${matchedEntities.matchedCountryName ?? suggestedCountryName ?? '미상'} · 별칭 ${nicknames.length}건 · 가족 ${(matchedEntities.father ? 1 : 0) + (matchedEntities.mother ? 1 : 0) + matchedEntities.spouses.length}명 · 재위·재임 ${tenures.length}건 · 인간관계 ${relationships.length}건`,
    })

    return {
      name,
      surname,
      middleName,
      nameDisplayOrder,
      originalName,
      surnameMeaning,
      nameMeaning,
      middleNameMeaning,
      gender,
      matchedCountryId: matchedEntities.matchedCountryId,
      matchedHistoricalCountryId: matchedEntities.matchedHistoricalCountryId,
      matchedCountryName: matchedEntities.matchedCountryName,
      suggestedCountryName,
      matchedDynastyId: matchedEntities.matchedDynastyId,
      matchedDynastyName: matchedEntities.matchedDynastyName,
      suggestedDynastyName,
      matchedReligionId: matchedEntities.matchedReligionId,
      matchedReligionName: matchedEntities.matchedReligionName,
      suggestedReligionName,
      birth: {
        era: birthParsed.era,
        year: birthParsed.year,
        month: birthParsed.month,
        day: birthParsed.day,
        isUnknown: birthParsed.isUnknown,
        isApproximate: birthParsed.isApproximate,
      },
      birthNote,
      isAlive,
      death: {
        era: deathParsed.era,
        year: deathParsed.year,
        month: deathParsed.month,
        day: deathParsed.day,
        isUnknown: deathParsed.isUnknown,
        isApproximate: deathParsed.isApproximate,
      },
      deathType,
      deathCause,
      deathNote,
      floruitEra,
      floruitStartYear,
      floruitEndYear,
      birthPlace: matchedEntities.birthPlace,
      deathPlace: matchedEntities.deathPlace,
      burialPlace: matchedEntities.burialPlace,
      burialNote,
      nicknames,
      countryAffiliations: matchedEntities.countryAffiliations,
      tenures,
      relationships,
      father: matchedEntities.father,
      mother: matchedEntities.mother,
      suggestedFatherName: fatherHintRaw,
      suggestedMotherName: motherHintRaw,
      adoptiveFather: matchedEntities.adoptiveFather,
      adoptiveMother: matchedEntities.adoptiveMother,
      spouses: matchedEntities.spouses,
      illegitimate,
      birthOrder,
      genderBirthOrder,
      influence,
      biography,
      sections,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics: personDiagnostics,
      latencyMs,
    }
  }

  private matchSinglePolity(
    mentionRaw: string | null,
    signedStartYear: number | null,
    signedEndYear: number | null,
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
  ): {
    countryId: string | null
    historicalCountryId: string | null
    countryName: string | null
  } {
    const mention = (mentionRaw ?? '').trim()
    if (!mention) {
      return { countryId: null, historicalCountryId: null, countryName: null }
    }
    const norm = normalizeLookupName(mention)
    if (!norm) {
      return { countryId: null, historicalCountryId: null, countryName: null }
    }
    const searchNorms = [norm, ...(COUNTRY_SYNONYM_FALLBACKS[norm] ?? [])]
    const anchorYear = signedEndYear ?? signedStartYear
    const hasLifespanAnchor = signedStartYear != null || signedEndYear != null
    const mentionHasDependencyToken = norm.includes('령')

    const histCandidates = allHistorical.filter((hist) => {
      const histNorm = normalizeLookupName(hist.name)
      const enNorm = hist.enName ? normalizeLookupName(hist.enName) : ''
      return searchNorms.some((term) => {
        if (histNorm === term || (enNorm && enNorm === term)) return true
        // '스페인'·'오스만' 검색어로 '스페인령 네덜란드'·'오스만령 이집트' 같은 속령이 부분 매칭되는 오류 차단
        if (!mentionHasDependencyToken && histNorm.includes('령')) return false
        return (
          term.length >= 2 &&
          (histNorm.includes(term) || term.includes(histNorm))
        )
      })
    })

    const overlapsLifespan = (hist: (typeof allHistorical)[number]) => {
      if (!hasLifespanAnchor) return false
      const hStart =
        hist.startYear != null
          ? hist.startEra === 'BC'
            ? -hist.startYear
            : hist.startYear
          : -99999
      const hEnd =
        hist.endYear != null
          ? hist.endEra === 'BC'
            ? -hist.endYear
            : hist.endYear
          : 99999
      const pStart = signedStartYear ?? signedEndYear!
      const pEnd = signedEndYear ?? signedStartYear!
      return pEnd >= hStart - 10 && pStart <= hEnd + 10
    }

    if (histCandidates.length > 0) {
      // searchNorms 배열 순서(원래 명칭 → 동의어 우선순위)대로 정확 일치 후보 탐색
      const findBestExact = (pool: typeof allHistorical) => {
        for (const term of searchNorms) {
          const hit = pool.find(
            (hist) =>
              normalizeLookupName(hist.name) === term ||
              (hist.enName ? normalizeLookupName(hist.enName) === term : false),
          )
          if (hit) return hit
        }
        return null
      }

      const eraOverlappingPool = hasLifespanAnchor
        ? histCandidates.filter(overlapsLifespan)
        : []
      const eraHist =
        findBestExact(eraOverlappingPool) ?? eraOverlappingPool[0] ?? null
      const exactHist = findBestExact(histCandidates)

      // 연대 정보가 있으면 반드시 생몰년과 겹치는 역사국가를 최우선 선택 (1605~1665 인물에 1975 스페인 왕국이 매칭되는 오류 방지)
      if (eraHist && (anchorYear == null || anchorYear < 1948)) {
        return {
          countryId: null,
          historicalCountryId: eraHist.id,
          countryName: eraHist.name,
        }
      }
      // 연대 정보가 전혀 없을 때만 정확 일치 역사국가 허용
      if (!hasLifespanAnchor && exactHist) {
        return {
          countryId: null,
          historicalCountryId: exactHist.id,
          countryName: exactHist.name,
        }
      }
    }

    const modernExact = allModern.find((mod) => {
      const n1 = normalizeLookupName(mod.name)
      const n2 = mod.fullName ? normalizeLookupName(mod.fullName) : ''
      const n3 = mod.localName ? normalizeLookupName(mod.localName) : ''
      return searchNorms.some((term) => n1 === term || n2 === term || n3 === term)
    })
    const modernPartial =
      modernExact ??
      allModern.find((mod) => {
        const n1 = normalizeLookupName(mod.name)
        return searchNorms.some(
          (term) => term.length >= 2 && (n1.includes(term) || term.includes(n1)),
        )
      })
    if (modernPartial) {
      return {
        countryId: modernPartial.id,
        historicalCountryId: null,
        countryName: modernPartial.name,
      }
    }

    if (!hasLifespanAnchor && histCandidates.length > 0) {
      return {
        countryId: null,
        historicalCountryId: histCandidates[0].id,
        countryName: histCandidates[0].name,
      }
    }

    return { countryId: null, historicalCountryId: null, countryName: null }
  }

  private positionCatalogCache: { expiresAt: number; titles: string[] } | null =
    null

  /**
   * 모델에게 보여 줄 직위 이름 목록 — 고를 수 있는 구체 직책(일반 정의·부처·부대 전용 제외).
   * 이 이름을 그대로 쓰게 하면 재임 매칭이 정확 일치로 끝난다. 10분 캐시.
   */
  private async getPositionCatalogTitles(): Promise<string[]> {
    if (
      this.positionCatalogCache &&
      this.positionCatalogCache.expiresAt > Date.now()
    ) {
      return this.positionCatalogCache.titles
    }
    if (!this.prisma.governmentPositionDefinition?.findMany) return []
    const rows = await this.prisma.governmentPositionDefinition
      .findMany({
        where: {
          isGeneric: false,
          administrationDepartmentId: null,
          militaryUnitId: null,
        },
        select: { title: true },
        orderBy: [{ rank: 'asc' }, { title: 'asc' }],
        take: 400,
      })
      .catch(() => [] as Array<{ title: string }>)
    const titles = [...new Set(rows.map((row) => row.title.trim()).filter(Boolean))]
    this.positionCatalogCache = { expiresAt: Date.now() + 10 * 60 * 1000, titles }
    return titles
  }

  /**
   * 한 나라에 적용되는 직위를 기관별로 묶은 목록 — 모델에게 보여 줄 용도.
   * 전역 목록(getPositionCatalogTitles)은 부처에 묶인 직위를 빼므로 '정무총감'(조선총독부)·'체신대신'(체신성)
   * 같은 자리를 모델이 모르고 범용 '총독'·'장관'을 고르던 문제(야마가타 이사부로)를 막는다.
   * 반환 예: ['조선총독부: 조선총독, 정무총감', '체신성: 체신대신', '기관 없음: 내각총리대신']
   */
  private async getPolityPositionCatalogLines(polity: {
    countryId: string | null
    historicalCountryId: string | null
  }): Promise<string[]> {
    const scopeWhere = polity.historicalCountryId
      ? { historicalCountryId: polity.historicalCountryId }
      : polity.countryId
        ? { countryId: polity.countryId }
        : null
    if (!scopeWhere || !this.prisma.governmentPositionDefinition?.findMany) {
      return []
    }
    const rows = await this.prisma.governmentPositionDefinition
      .findMany({
        where: {
          isGeneric: false,
          isMonarchical: false,
          scopes: { some: scopeWhere },
        },
        select: {
          title: true,
          administrationDepartment: { select: { name: true } },
          militaryUnit: { select: { name: true } },
        },
        orderBy: [{ rank: 'asc' }, { title: 'asc' }],
        take: 200,
      })
      .catch(
        () =>
          [] as Array<{
            title: string
            administrationDepartment: { name: string } | null
            militaryUnit: { name: string } | null
          }>,
      )
    const titlesByOrgan = new Map<string, string[]>()
    for (const row of rows) {
      const organ =
        row.administrationDepartment?.name?.trim() ||
        row.militaryUnit?.name?.trim() ||
        '기관 없음'
      const title = row.title.trim()
      if (!title) continue
      const titles = titlesByOrgan.get(organ) ?? []
      if (!titles.includes(title)) titles.push(title)
      titlesByOrgan.set(organ, titles)
    }
    return [...titlesByOrgan.entries()].map(
      ([organ, titles]) => `${organ}: ${titles.join(', ')}`,
    )
  }

  /**
   * 모델에게 보여 줄 가문 이름 목록 — 같은 가문을 다른 표기로 적어 중복 생성되는 것을 막는다.
   * 가문은 빠른 생성으로 수시로 늘어나므로 캐시하지 않는다(수십~수백 행).
   */
  private async getDynastyCatalogNames(): Promise<string[]> {
    if (!this.prisma.dynasty?.findMany) return []
    const rows = await this.prisma.dynasty
      .findMany({ select: { name: true }, orderBy: { name: 'asc' }, take: 500 })
      .catch(() => [] as Array<{ name: string }>)
    return [
      ...new Set(
        rows.map((row) => (row.name ?? '').trim()).filter(Boolean),
      ),
    ]
  }

  /**
   * 인물 초안의 재위·재임 후보 → DB 정본 매칭.
   *
   * 국가는 후보가 적은 국가명으로만 맞춘다. 국가명을 아예 안 적었을 때만 인물의 주 국적으로 대신한다 —
   * 적었는데 못 맞춘 것을 주 국적으로 메우면 엉뚱한 나라의 직위가 된다(빈칸으로 두고 화면에서 고르게).
   */
  private async matchPersonTenureSuggestions(
    raw: unknown,
    personPolity: {
      /** 요청 계정 — 재임 국가도 이 계정 나라에서만 맞춘다 */
      actorAccountId: string | undefined
      countryId: string | null
      historicalCountryId: string | null
    },
  ): Promise<PersonFormAssistTenureDto[]> {
    const normalized = normalizePersonTenureSuggestions(raw)
    const result: PersonFormAssistTenureDto[] = []
    for (const suggestion of normalized) {
      const usePersonPolity = !suggestion.countryName
      const matched = await this.matchTenureFormEntities({
        actorAccountId: personPolity.actorAccountId,
        countryHint: suggestion.countryName,
        fallbackCountryId: usePersonPolity ? personPolity.countryId : null,
        fallbackHistoricalCountryId: usePersonPolity
          ? personPolity.historicalCountryId
          : null,
        positionTitle: suggestion.positionTitle,
        positionTitleEn: suggestion.positionTitleEn,
        requestedPositionType: suggestion.positionType,
        requestedIsMonarchical: suggestion.isMonarchical,
        departmentHint: null,
        militaryUnitHint: null,
        partyHint: null,
        chamberHint: null,
        cabinetHint: null,
        accessionEventHint: null,
        signedStartYear: suggestion.signedStartYear,
        signedEndYear: suggestion.signedEndYear,
      }).catch((error: unknown) => {
        this.logger.warn(
          `[assistPersonForm] 재위·재임 후보 매칭 실패: ${error instanceof Error ? error.message : String(error)}`,
        )
        return null
      })
      const definition =
        matched?.matchedPositionDefinition &&
        !matched.matchedPositionDefinition.isGeneric
          ? matched.matchedPositionDefinition
          : null
      const isMonarchical = definition
        ? definition.isMonarchical
        : suggestion.isMonarchical
      result.push({
        positionTitle: suggestion.positionTitle,
        positionType: (definition?.positionType ??
          suggestion.positionType) as PersonFormAssistTenureDto['positionType'],
        isMonarchical,
        matchedPositionDefinition: definition,
        countryName: suggestion.countryName,
        matchedCountryId: matched?.matchedHistoricalCountryId
          ? null
          : (matched?.matchedCountryId ?? null),
        matchedHistoricalCountryId: matched?.matchedHistoricalCountryId ?? null,
        matchedCountryName: matched?.matchedCountryName ?? null,
        regnalName: isMonarchical ? suggestion.regnalName : null,
        ordinal: suggestion.ordinal,
        dynastyOrdinal: isMonarchical ? suggestion.dynastyOrdinal : null,
        start: suggestion.start,
        end: suggestion.end,
        isOngoing: suggestion.isOngoing,
        appointmentMethod: suggestion.appointmentMethod,
        endReason: suggestion.endReason,
        note: suggestion.note,
      })
    }
    return result
  }

  /**
   * 인물 초안의 인간관계 후보 → 상대 인물을 DB에서 찾아 붙인다. 못 찾은 후보도 버리지 않는다(화면에 '미등록').
   * 가족 매칭(findBestPerson)과 같은 이름 점수를 쓰되, 부모·배우자 규칙 대신 '생애가 겹치는가'만 본다.
   */
  private async matchPersonRelationshipSuggestions(
    raw: unknown,
    context: {
      /** 요청 계정 — 상대 인물은 이 계정 인물에서만 찾는다 */
      actorAccountId: string | undefined
      selfNames: string[]
      familyNames: string[]
      familyPersonIds: string[]
      /** 등록 대상의 부모(가족 매칭 결과) — 부모가 같은 인물은 형제자매라 뺀다 */
      parentPersonIds: string[]
      excludePersonId: string | null
      selfStartSigned: number | null
      selfEndSigned: number | null
      dynastyId: string | null
      countryId: string | null
      historicalCountryId: string | null
    },
  ): Promise<PersonFormAssistRelationshipDto[]> {
    const normalized = normalizePersonRelationshipSuggestions(raw, {
      selfNames: context.selfNames,
      excludeNames: context.familyNames,
    })
    if (normalized.length === 0) return []

    const blockedIds = [
      ...context.familyPersonIds,
      ...(context.excludePersonId ? [context.excludePersonId] : []),
    ]
    const tokens = extractSearchTokens(
      normalized.map((suggestion) => suggestion.personName),
    )
    const rows =
      tokens.length > 0
        ? await this.prisma.person
            .findMany({
              where: {
                ...(context.actorAccountId ? { accountId: context.actorAccountId } : {}),
                ...(blockedIds.length > 0 ? { id: { notIn: blockedIds } } : {}),
                OR: tokens.flatMap((token) => [
                  { name: { contains: token } },
                  { surname: { contains: token } },
                  { originalName: { contains: token } },
                  { nicknames: { some: { nickname: { contains: token } } } },
                  // 군주는 왕호로 불린다(알렉산드르 1세 = 로마노프|알렉산드르) — 재위 기록의 왕호로도 찾는다
                  { GovernmentTenures: { some: { regnalName: { contains: token } } } },
                ]),
              },
              select: {
                id: true,
                name: true,
                middleName: true,
                surname: true,
                originalName: true,
                nameDisplayOrder: true,
                gender: true,
                birthEra: true,
                birthDate: true,
                deathEra: true,
                deathDate: true,
                dynastyId: true,
                countryId: true,
                historicalCountryId: true,
                fatherId: true,
                motherId: true,
                adoptiveFatherId: true,
                adoptiveMotherId: true,
                nicknames: { select: { nickname: true } },
                GovernmentTenures: {
                  where: { regnalName: { not: null } },
                  select: { regnalName: true },
                },
              },
              take: 100,
            })
            .catch((error: unknown) => {
              this.logger.warn(
                `[assistPersonForm] 인간관계 후보 인물 조회 실패: ${error instanceof Error ? error.message : String(error)}`,
              )
              return []
            })
        : []

    const signedYearOf = (date: Date | null, era: string | null) => {
      if (!date) return null
      const year = date.getUTCFullYear()
      return era === 'BC' ? -year : year
    }
    const rowsById = new Map(rows.map((row) => [row.id, row]))
    const candidates: RelationshipCandidatePerson[] = rows.map((row) => ({
      id: row.id,
      names: [
        `${row.surname ?? ''}${row.name}`,
        [row.name, row.middleName, row.surname].filter(Boolean).join(' '),
        `${row.surname ?? ''} ${row.name}`.trim(),
        !row.surname ? row.name : '',
        row.originalName ?? '',
        ...row.nicknames.map((nickname) => nickname.nickname),
        ...row.GovernmentTenures.map((tenure) => tenure.regnalName ?? ''),
      ],
      parentIds: [
        row.fatherId,
        row.motherId,
        row.adoptiveFatherId,
        row.adoptiveMotherId,
      ].filter((id): id is string => Boolean(id)),
      signedBirth: signedYearOf(row.birthDate, row.birthEra),
      signedDeath: signedYearOf(row.deathDate, row.deathEra),
      dynastyId: row.dynastyId ?? null,
      countryId: row.countryId ?? null,
      historicalCountryId: row.historicalCountryId ?? null,
    }))

    const usedIds = new Set<string>(blockedIds)
    return normalized.map((suggestion) => {
      const picked = pickRelationshipCandidate(suggestion.personName, candidates, {
        selfStartSigned: context.selfStartSigned,
        selfEndSigned: context.selfEndSigned,
        dynastyId: context.dynastyId,
        countryId: context.countryId,
        historicalCountryId: context.historicalCountryId,
        usedIds,
        selfId: context.excludePersonId,
        selfParentIds: new Set(context.parentPersonIds),
      })
      const row = picked ? rowsById.get(picked.id) : undefined
      if (row) usedIds.add(row.id)
      const matchedPerson: PersonFormAssistFamilyMemberDto | null = row
        ? {
            personId: row.id,
            name:
              row.nameDisplayOrder === 'western'
                ? [row.name, row.middleName, row.surname].filter(Boolean).join(' ') ||
                  row.name
                : `${row.surname ?? ''}${row.name}` || row.name,
            surname: row.surname ?? null,
            gender: row.gender ?? null,
            birthEra: row.birthEra === 'BC' ? 'BC' : row.birthDate ? 'AD' : null,
            birthYear: row.birthDate ? row.birthDate.getUTCFullYear() : null,
            deathEra: row.deathEra === 'BC' ? 'BC' : row.deathDate ? 'AD' : null,
            deathYear: row.deathDate ? row.deathDate.getUTCFullYear() : null,
            dynastyId: row.dynastyId ?? null,
            countryId: row.countryId ?? null,
            historicalCountryId: row.historicalCountryId ?? null,
          }
        : null
      return {
        personName: suggestion.personName,
        matchedPerson,
        relationshipType: suggestion.relationshipType,
        subjectIsMentor: suggestion.subjectIsMentor,
        tags: suggestion.tags,
        affinityLevel: suggestion.affinityLevel,
        start: suggestion.start,
        end: suggestion.end,
        note: suggestion.note,
      }
    })
  }

  private async matchPersonFormEntities(params: {
    /** 요청 계정 — 나라·인물(가족)은 이 계정 소유에서만 맞춘다 */
    actorAccountId: string | undefined
    primaryCountryHint: string | null
    fallbackCountryId: string | null
    fallbackHistoricalCountryId: string | null
    dynastyHint: string | null
    religionHint: string | null
    rawAffiliations: Array<{
      countryName?: unknown
      affiliationType?: unknown
      startDateIso?: unknown
      endDateIso?: unknown
      note?: unknown
    }>
    rawPlaces: {
      birthModern: string | null
      birthHistorical: string | null
      birthLat: unknown
      birthLng: unknown
      deathModern: string | null
      deathHistorical: string | null
      deathLat: unknown
      deathLng: unknown
      burialModern: string | null
      burialHistorical: string | null
      burialLat: unknown
      burialLng: unknown
    }
    fatherHint: string | null
    motherHint: string | null
    adoptiveFatherHint: string | null
    adoptiveMotherHint: string | null
    rawSpouses: Array<{
      name?: unknown
      marriageStartEra?: unknown
      marriageStartYear?: unknown
      marriageStartMonth?: unknown
      marriageStartDay?: unknown
      marriageEndEra?: unknown
      marriageEndYear?: unknown
      marriageEndMonth?: unknown
      marriageEndDay?: unknown
      marriageRank?: unknown
      marriageEndReason?: unknown
      note?: unknown
    }>
    excludePersonId: string | null
    selfBirthSigned: number | null
    selfDeathSigned: number | null
    effectiveSignedStartYear: number | null
    effectiveSignedEndYear: number | null
  }): Promise<{
    matchedCountryId: string | null
    matchedHistoricalCountryId: string | null
    matchedCountryName: string | null
    matchedDynastyId: string | null
    matchedDynastyName: string | null
    matchedReligionId: string | null
    matchedReligionName: string | null
    countryAffiliations: PersonFormAssistAffiliationDto[]
    birthPlace: PersonFormAssistPlaceDto | null
    deathPlace: PersonFormAssistPlaceDto | null
    burialPlace: PersonFormAssistPlaceDto | null
    father: PersonFormAssistFamilyMemberDto | null
    mother: PersonFormAssistFamilyMemberDto | null
    adoptiveFather: PersonFormAssistFamilyMemberDto | null
    adoptiveMother: PersonFormAssistFamilyMemberDto | null
    spouses: PersonFormAssistSpouseDto[]
  }> {
    const familyMentions = [
      params.fatherHint ?? '',
      params.motherHint ?? '',
      params.adoptiveFatherHint ?? '',
      params.adoptiveMotherHint ?? '',
      ...params.rawSpouses.map((sp) =>
        typeof sp.name === 'string' ? sp.name : '',
      ),
    ].filter(Boolean)
    const familyTokens = extractSearchTokens(familyMentions)

    const placeMentions = [
      params.rawPlaces.birthModern ?? '',
      params.rawPlaces.birthHistorical ?? '',
      params.rawPlaces.deathModern ?? '',
      params.rawPlaces.deathHistorical ?? '',
      params.rawPlaces.burialModern ?? '',
      params.rawPlaces.burialHistorical ?? '',
    ].filter(Boolean)
    const placeTokens = extractSearchTokens(placeMentions)

    const [polityRefs, allDynasties, allReligions, candidatePlaces, candidatePersons] =
      await Promise.all([
        this.getPolityReferenceLists(params.actorAccountId),
        params.dynastyHint
          ? this.prisma.dynasty.findMany({
              select: {
                id: true,
                name: true,
                originPlace: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
              },
            })
          : Promise.resolve([]),
        params.religionHint
          ? this.prisma.religion.findMany({
              select: { id: true, name: true },
            })
          : Promise.resolve([]),
        placeTokens.length > 0
          ? this.prisma.place.findMany({
              where: {
                OR: placeTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { localName: { contains: tok } },
                  { names: { some: { name: { contains: tok } } } },
                ]),
              },
              select: {
                id: true,
                name: true,
                localName: true,
                modernAddress: true,
                latitude: true,
                longitude: true,
                legacyCityId: true,
                administrativeDivisionId: true,
                names: { select: { name: true } },
              },
              take: 60,
            })
          : Promise.resolve([]),
        familyTokens.length > 0
          ? this.prisma.person.findMany({
              where: {
                ...(params.actorAccountId ? { accountId: params.actorAccountId } : {}),
                ...(params.excludePersonId
                  ? { id: { not: params.excludePersonId } }
                  : {}),
                OR: familyTokens.flatMap((tok) => [
                  { name: { contains: tok } },
                  { surname: { contains: tok } },
                  { originalName: { contains: tok } },
                  { nicknames: { some: { nickname: { contains: tok } } } },
                  // 군주 부모·배우자는 왕호로 불린다(선조 = 이|연) — 재위 기록의 왕호로도 찾는다
                  { GovernmentTenures: { some: { regnalName: { contains: tok } } } },
                ]),
              },
              select: {
                id: true,
                name: true,
                middleName: true,
                surname: true,
                originalName: true,
                nameDisplayOrder: true,
                gender: true,
                birthEra: true,
                birthDate: true,
                deathEra: true,
                deathDate: true,
                floruitEra: true,
                floruitStartYear: true,
                floruitEndYear: true,
                dynastyId: true,
                countryId: true,
                historicalCountryId: true,
                fatherId: true,
                motherId: true,
                adoptiveFatherId: true,
                adoptiveMotherId: true,
                nicknames: { select: { nickname: true } },
                GovernmentTenures: {
                  where: { regnalName: { not: null } },
                  select: { regnalName: true },
                },
              },
              take: 100,
            })
          : Promise.resolve([]),
      ])

    // 1) 주 국적 매칭
    let primaryMatched = this.matchSinglePolity(
      params.primaryCountryHint,
      params.effectiveSignedStartYear,
      params.effectiveSignedEndYear,
      polityRefs.modern,
      polityRefs.historical,
    )
    if (!primaryMatched.countryId && !primaryMatched.historicalCountryId) {
      if (params.fallbackHistoricalCountryId) {
        const foundHist = polityRefs.historical.find(
          (h) => h.id === params.fallbackHistoricalCountryId,
        )
        if (foundHist) {
          primaryMatched = {
            countryId: null,
            historicalCountryId: foundHist.id,
            countryName: foundHist.name,
          }
        }
      } else if (params.fallbackCountryId) {
        const foundMod = polityRefs.modern.find(
          (m) => m.id === params.fallbackCountryId,
        )
        if (foundMod) {
          primaryMatched = {
            countryId: foundMod.id,
            historicalCountryId: null,
            countryName: foundMod.name,
          }
        }
      }
    }

    // 2) 가문(Dynasty) 매칭
    let matchedDynastyId: string | null = null
    let matchedDynastyName: string | null = null
    if (params.dynastyHint && allDynasties.length > 0) {
      const stripDynastySuffix = (val: string) =>
        normalizeLookupName(val).replace(/(왕실|왕조|왕가|가문|가|황실|씨족|씨)$/g, '')
      const hintNorm = normalizeLookupName(params.dynastyHint)
      const hintCore = stripDynastySuffix(params.dynastyHint)

      const exactDyn = allDynasties.find((dyn) => {
        const dynNorm = normalizeLookupName(dyn.name)
        const dynCore = stripDynastySuffix(dyn.name)
        return (
          dynNorm === hintNorm ||
          (hintCore.length >= 2 && dynCore === hintCore)
        )
      })
      const partialDyn =
        exactDyn ??
        allDynasties.find((dyn) => {
          const dynNorm = normalizeLookupName(dyn.name)
          const dynCore = stripDynastySuffix(dyn.name)
          return (
            hintCore.length >= 2 &&
            dynCore.length >= 2 &&
            (dynNorm.includes(hintCore) || hintNorm.includes(dynCore))
          )
        })
      // 표기 흔들림(아르파드/아르파트) — 자모 한 개 차이까지, 그런 가문이 하나뿐일 때만
      const nearDyns = partialDyn
        ? []
        : allDynasties.filter((dyn) =>
            isNearSpelling(stripDynastySuffix(dyn.name), hintCore),
          )
      const resolvedDyn =
        partialDyn ?? (nearDyns.length === 1 ? nearDyns[0] : undefined)
      if (resolvedDyn) {
        matchedDynastyId = resolvedDyn.id
        matchedDynastyName = resolvedDyn.name
      }
    }

    // 3) 종교(Religion) 매칭
    let matchedReligionId: string | null = null
    let matchedReligionName: string | null = null
    if (params.religionHint && allReligions.length > 0) {
      const REL_SYNONYMS: Record<string, string[]> = {
        천주교: ['가톨릭', '로마가톨릭', '기독교'],
        가톨릭: ['천주교', '로마가톨릭', '기독교'],
        로마가톨릭: ['가톨릭', '천주교', '기독교'],
        개신교: ['프로테스탄트', '기독교'],
        정교회: ['동방정교회', '기독교'],
        이슬람: ['이슬람교'],
        회교: ['이슬람교', '이슬람'],
        유학: ['유교', '성리학'],
        성리학: ['유교'],
      }
      const relNorm = normalizeLookupName(params.religionHint)
      const relTerms = [relNorm, ...(REL_SYNONYMS[relNorm] ?? [])]
      const foundRel =
        allReligions.find((rel) =>
          relTerms.includes(normalizeLookupName(rel.name)),
        ) ??
        allReligions.find((rel) => {
          const rNorm = normalizeLookupName(rel.name)
          return relTerms.some(
            (term) =>
              term.length >= 2 &&
              (rNorm.includes(term) || term.includes(rNorm)),
          )
        })
      if (foundRel) {
        matchedReligionId = foundRel.id
        matchedReligionName = foundRel.name
      }
    }

    // 4) 추가 국가 소속(countryAffiliations) 매칭
    const primaryKey = primaryMatched.historicalCountryId
      ? `h:${primaryMatched.historicalCountryId}`
      : primaryMatched.countryId
        ? `m:${primaryMatched.countryId}`
        : ''
    const seenAffKeys = new Set<string>()
    const countryAffiliations: PersonFormAssistAffiliationDto[] = []
    for (const rawAff of params.rawAffiliations.slice(0, 5)) {
      const cName =
        typeof rawAff.countryName === 'string' ? rawAff.countryName.trim() : ''
      if (!cName) continue
      const rawType = String(
        rawAff.affiliationType ?? 'OTHER',
      ).trim().toUpperCase()
      const affiliationType = VALID_PERSON_AFFILIATION_TYPES.has(
        rawType as PersonFormAssistAffiliationDto['affiliationType'],
      )
        ? (rawType as PersonFormAssistAffiliationDto['affiliationType'])
        : 'OTHER'

      const startDate = normalizeYmd(rawAff.startDateIso)
      const rawEndDate = normalizeYmd(rawAff.endDateIso)
      const endDate =
        startDate && rawEndDate && rawEndDate < startDate ? null : rawEndDate

      const affStartYear = startDate
        ? Number.parseInt(startDate.slice(0, 4), 10)
        : params.effectiveSignedStartYear
      const affEndYear = endDate
        ? Number.parseInt(endDate.slice(0, 4), 10)
        : params.effectiveSignedEndYear

      const matched = this.matchSinglePolity(
        cName,
        affStartYear,
        affEndYear,
        polityRefs.modern,
        polityRefs.historical,
      )
      if (!matched.countryId && !matched.historicalCountryId) continue

      const polKey = matched.historicalCountryId
        ? `h:${matched.historicalCountryId}`
        : `m:${matched.countryId}`
      // 주 국적과 같은 나라는 추가 소속이 아니다 — 세종의 '조선 · 기타 · 제4대 국왕으로 재위'처럼
      // 재위·재임을 소속으로 다시 적은 것이 2단계에 중복으로 들어갔다(재위는 tenures가 3단계로 넘긴다)
      if (primaryKey && polKey === primaryKey) continue
      const dedupeKey = `${polKey}:${affiliationType}:${startDate ?? ''}`
      if (seenAffKeys.has(dedupeKey)) continue
      seenAffKeys.add(dedupeKey)

      countryAffiliations.push({
        affiliationType,
        countryName: matched.countryName ?? cName,
        matchedCountryId: matched.countryId,
        matchedHistoricalCountryId: matched.historicalCountryId,
        startDate,
        endDate,
        note:
          typeof rawAff.note === 'string' && rawAff.note.trim()
            ? rawAff.note.trim().slice(0, 200)
            : null,
      })
    }

    // 5) 출생지·사망지·묘소 정본 Place 매칭
    const buildPlaceDto = (
      modernRaw: string | null,
      histRaw: string | null,
      latRaw: unknown,
      lngRaw: unknown,
    ): PersonFormAssistPlaceDto | null => {
      if (!modernRaw && !histRaw) return null
      const latNum =
        typeof latRaw === 'number' && Number.isFinite(latRaw) ? latRaw : null
      const lngNum =
        typeof lngRaw === 'number' && Number.isFinite(lngRaw) ? lngRaw : null
      const validCoords =
        latNum != null &&
        lngNum != null &&
        latNum >= -90 &&
        latNum <= 90 &&
        lngNum >= -180 &&
        lngNum <= 180 &&
        !(Math.abs(latNum) < 0.001 && Math.abs(lngNum) < 0.001)

      const lookupTargets = [modernRaw, histRaw]
        .filter((v): v is string => Boolean(v))
        .map(normalizeLookupName)
        .filter((v) => v.length >= 2)

      let bestPlace: (typeof candidatePlaces)[number] | null = null
      let bestScore = 0
      for (const placeRow of candidatePlaces) {
        const placeNames = [
          placeRow.name,
          placeRow.localName ?? '',
          ...placeRow.names.map((n) => n.name),
        ]
          .map(normalizeLookupName)
          .filter((n) => n.length >= 2)
        let score = 0
        if (
          lookupTargets.some((target) =>
            placeNames.some((pName) => pName === target),
          )
        ) {
          score = 100
        } else if (
          lookupTargets.some(
            (target) =>
              target.length >= 3 &&
              placeNames.some(
                (pName) =>
                  pName.length >= 3 &&
                  (pName.includes(target) || target.includes(pName)),
              ),
          )
        ) {
          score = 65
        }
        if (score > bestScore) {
          bestScore = score
          bestPlace = placeRow
        }
      }

      const dbLat =
        bestPlace?.latitude != null ? Number(bestPlace.latitude) : null
      const dbLng =
        bestPlace?.longitude != null ? Number(bestPlace.longitude) : null

      return {
        modernName: bestPlace?.name ?? modernRaw ?? histRaw,
        historicalLabel: histRaw,
        latitude:
          dbLat ?? (validCoords ? Number(latNum.toFixed(6)) : null),
        longitude:
          dbLng ?? (validCoords ? Number(lngNum.toFixed(6)) : null),
        modernAddress: bestPlace?.modernAddress ?? modernRaw ?? null,
        matchedPlaceId: bestPlace?.id ?? null,
        matchedCityId: bestPlace?.legacyCityId ?? null,
        matchedAdminDivisionId: bestPlace?.administrativeDivisionId ?? null,
      }
    }

    const birthPlace = buildPlaceDto(
      params.rawPlaces.birthModern,
      params.rawPlaces.birthHistorical,
      params.rawPlaces.birthLat,
      params.rawPlaces.birthLng,
    )
    const deathPlace = buildPlaceDto(
      params.rawPlaces.deathModern,
      params.rawPlaces.deathHistorical,
      params.rawPlaces.deathLat,
      params.rawPlaces.deathLng,
    )
    const burialPlace = buildPlaceDto(
      params.rawPlaces.burialModern,
      params.rawPlaces.burialHistorical,
      params.rawPlaces.burialLat,
      params.rawPlaces.burialLng,
    )

    // 6) 가족 인물 매칭 (생몰년·성별·직계/형제 충돌 검증 포함)
    const getCandidateLifespan = (
      p: (typeof candidatePersons)[number],
    ): {
      birthYear: number | null
      deathYear: number | null
      signedBirth: number | null
      signedDeath: number | null
    } => {
      const bYear = p.birthDate ? p.birthDate.getUTCFullYear() : null
      const dYear = p.deathDate ? p.deathDate.getUTCFullYear() : null
      const signedBirth =
        bYear != null ? (p.birthEra === 'BC' ? -bYear : bYear) : null
      const signedDeath =
        dYear != null ? (p.deathEra === 'BC' ? -dYear : dYear) : null
      return { birthYear: bYear, deathYear: dYear, signedBirth, signedDeath }
    }

    const toFamilyDto = (
      p: (typeof candidatePersons)[number],
    ): PersonFormAssistFamilyMemberDto => {
      const life = getCandidateLifespan(p)
      const westernFull = [p.name, p.middleName, p.surname]
        .filter(Boolean)
        .join(' ')
      const koreanFull = `${p.surname ?? ''}${p.name}`
      const displayName =
        p.nameDisplayOrder === 'western'
          ? westernFull || p.name
          : koreanFull || p.name
      return {
        personId: p.id,
        name: displayName,
        surname: p.surname ?? null,
        gender: p.gender ?? null,
        birthEra: p.birthEra === 'BC' ? 'BC' : p.birthDate ? 'AD' : null,
        birthYear: life.birthYear,
        deathEra: p.deathEra === 'BC' ? 'BC' : p.deathDate ? 'AD' : null,
        deathYear: life.deathYear,
        dynastyId: p.dynastyId ?? null,
        countryId: p.countryId ?? null,
        historicalCountryId: p.historicalCountryId ?? null,
      }
    }

    const usedFamilyIds = new Set<string>(
      params.excludePersonId ? [params.excludePersonId] : [],
    )

    const findBestPerson = (
      mentionRaw: string | null,
      roleKind:
        | 'bioFather'
        | 'bioMother'
        | 'adoptiveFather'
        | 'adoptiveMother'
        | 'spouse',
      parentIdSetForSpouse?: Set<string>,
    ): (typeof candidatePersons)[number] | null => {
      const mention = (mentionRaw ?? '').trim()
      if (mention.length < 2 || candidatePersons.length === 0) return null
      const targetNorm = normalizeLookupName(mention)
      if (!targetNorm) return null

      const scored = candidatePersons
        .map((p) => {
          if (usedFamilyIds.has(p.id)) return null

          // 성별 정합성 검증
          const pGender = (p.gender ?? '').toUpperCase()
          if (
            (roleKind === 'bioFather' || roleKind === 'adoptiveFather') &&
            pGender === 'FEMALE'
          ) {
            return null
          }
          if (
            (roleKind === 'bioMother' || roleKind === 'adoptiveMother') &&
            pGender === 'MALE'
          ) {
            return null
          }

          const life = getCandidateLifespan(p)

          // 친부모 출생·사망 연도 무결성 검증 (PersonRegisterView 검증 규칙과 동일)
          if (
            (roleKind === 'bioFather' || roleKind === 'bioMother') &&
            params.selfBirthSigned != null
          ) {
            if (
              life.signedBirth != null &&
              life.signedBirth >= params.selfBirthSigned
            ) {
              return null
            }
            if (
              roleKind === 'bioMother' &&
              life.signedDeath != null &&
              life.signedDeath < params.selfBirthSigned
            ) {
              return null
            }
            if (
              roleKind === 'bioFather' &&
              life.signedDeath != null &&
              life.signedDeath + 1 < params.selfBirthSigned
            ) {
              return null
            }
            // 너무 먼 고대/후대 동명이인 배제 (120년 초과 격차)
            if (
              life.signedBirth != null &&
              params.selfBirthSigned - life.signedBirth > 110
            ) {
              return null
            }
          }

          if (roleKind === 'spouse') {
            // 형제자매(부모 공유) 배우자 배제
            if (parentIdSetForSpouse && parentIdSetForSpouse.size > 0) {
              const pParents = [
                p.fatherId,
                p.motherId,
                p.adoptiveFatherId,
                p.adoptiveMotherId,
              ].filter((pid): pid is string => Boolean(pid))
              if (pParents.some((pid) => parentIdSetForSpouse.has(pid))) {
                return null
              }
            }
            if (
              params.selfBirthSigned != null &&
              life.signedBirth != null &&
              Math.abs(params.selfBirthSigned - life.signedBirth) > 85
            ) {
              return null
            }
            if (
              params.selfBirthSigned != null &&
              life.signedDeath != null &&
              life.signedDeath < params.selfBirthSigned + 10
            ) {
              return null
            }
            if (
              params.selfDeathSigned != null &&
              life.signedBirth != null &&
              life.signedBirth > params.selfDeathSigned - 10
            ) {
              return null
            }
          }

          const westernFull = [p.name, p.middleName, p.surname]
            .filter(Boolean)
            .join(' ')
          const koreanFull = `${p.surname ?? ''}${p.name}`
          const candidateNames = [
            koreanFull,
            westernFull,
            `${p.surname ?? ''} ${p.name}`.trim(),
            `${p.name} ${p.surname ?? ''}`.trim(),
            !p.surname ? p.name : '',
            p.originalName ?? '',
            ...p.nicknames.map((n) => n.nickname),
            ...p.GovernmentTenures.map((tenure) => tenure.regnalName ?? ''),
          ]
            .map(normalizeLookupName)
            .filter((s) => s.length >= 2)

          let score = 0
          if (candidateNames.some((cn) => cn === targetNorm)) {
            score = 100
          } else if (
            candidateNames.some(
              (cn) => normalizeInitialSound(cn) === normalizeInitialSound(targetNorm),
            )
          ) {
            // 류성룡 ↔ 유성룡 — 같은 사람의 두음법칙 표기
            score = 90
          } else if (
            targetNorm.length >= 3 &&
            candidateNames.some(
              (cn) =>
                cn.length >= 3 &&
                (cn.includes(targetNorm) || targetNorm.includes(cn)),
            )
          ) {
            score = 72
          }
          if (score === 0) return null

          // 같은 가문·국적 가산점
          if (matchedDynastyId && p.dynastyId === matchedDynastyId) {
            score += 20
          }
          if (
            (primaryMatched.historicalCountryId &&
              p.historicalCountryId === primaryMatched.historicalCountryId) ||
            (primaryMatched.countryId && p.countryId === primaryMatched.countryId)
          ) {
            score += 12
          }

          return { p, score }
        })
        .filter(
          (entry): entry is { p: (typeof candidatePersons)[number]; score: number } =>
            entry !== null,
        )
        .sort((a, b) => b.score - a.score)

      const picked = scored[0]?.p ?? null
      if (picked) usedFamilyIds.add(picked.id)
      return picked
    }

    const fatherRow = findBestPerson(params.fatherHint, 'bioFather')
    const motherRow = findBestPerson(params.motherHint, 'bioMother')
    const adoptiveFatherRow = findBestPerson(
      params.adoptiveFatherHint,
      'adoptiveFather',
    )
    const adoptiveMotherRow = findBestPerson(
      params.adoptiveMotherHint,
      'adoptiveMother',
    )

    // 아버지 가문이 있고 아직 가문 매칭이 안 된 경우 가문 자동 보완
    if (!matchedDynastyId && fatherRow?.dynastyId) {
      matchedDynastyId = fatherRow.dynastyId
    }

    const parentIds = new Set<string>(
      [
        fatherRow?.id,
        motherRow?.id,
        adoptiveFatherRow?.id,
        adoptiveMotherRow?.id,
      ].filter((id): id is string => Boolean(id)),
    )

    const parseMarriageBound = (
      eraRaw: unknown,
      yearRaw: unknown,
      monthRaw: unknown,
      dayRaw: unknown,
    ): {
      era: 'BC' | 'AD'
      year: number
      month: number | null
      day: number | null
      signedYear: number
    } | null => {
      if (
        typeof yearRaw !== 'number' ||
        !Number.isFinite(yearRaw) ||
        yearRaw < 1 ||
        yearRaw > 9999
      ) {
        return null
      }
      const era: 'BC' | 'AD' =
        String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
      const year = Math.trunc(yearRaw)
      const month =
        typeof monthRaw === 'number' && monthRaw >= 1 && monthRaw <= 12
          ? Math.trunc(monthRaw)
          : null
      const day =
        month != null &&
        typeof dayRaw === 'number' &&
        dayRaw >= 1 &&
        dayRaw <= 31
          ? Math.trunc(dayRaw)
          : null
      return {
        era,
        year,
        month,
        day,
        signedYear: era === 'BC' ? -year : year,
      }
    }

    const spouses: PersonFormAssistSpouseDto[] = []
    for (const rawSp of params.rawSpouses.slice(0, 5)) {
      const spName = typeof rawSp.name === 'string' ? rawSp.name.trim() : ''
      if (!spName) continue
      const spRow = findBestPerson(spName, 'spouse', parentIds)
      if (!spRow) continue
      const spLife = getCandidateLifespan(spRow)

      let mStart = parseMarriageBound(
        rawSp.marriageStartEra,
        rawSp.marriageStartYear,
        rawSp.marriageStartMonth,
        rawSp.marriageStartDay,
      )
      let mEnd = parseMarriageBound(
        rawSp.marriageEndEra,
        rawSp.marriageEndYear,
        rawSp.marriageEndMonth,
        rawSp.marriageEndDay,
      )

      const minAllowedYear = Math.max(
        params.selfBirthSigned ?? -99999,
        spLife.signedBirth ?? -99999,
      )
      const maxAllowedYear = Math.min(
        params.selfDeathSigned ?? 99999,
        spLife.signedDeath ?? 99999,
      )
      if (
        mStart &&
        (mStart.signedYear < minAllowedYear || mStart.signedYear > maxAllowedYear)
      ) {
        mStart = null
      }
      if (
        mEnd &&
        (mEnd.signedYear < minAllowedYear ||
          mEnd.signedYear > maxAllowedYear ||
          (mStart && mEnd.signedYear < mStart.signedYear))
      ) {
        mEnd = null
      }

      const rawRank = String(rawSp.marriageRank ?? '').trim().toUpperCase()
      const marriageRank = VALID_MARRIAGE_RANKS.has(rawRank as 'PRIMARY')
        ? rawRank
        : null
      const rawEndReason = String(
        rawSp.marriageEndReason ?? '',
      ).trim().toUpperCase()
      const marriageEndReason = VALID_MARRIAGE_END_REASONS.has(
        rawEndReason as 'DEATH',
      )
        ? rawEndReason
        : null

      spouses.push({
        person: toFamilyDto(spRow),
        marriageStart: mStart
          ? {
              era: mStart.era,
              year: mStart.year,
              month: mStart.month,
              day: mStart.day,
            }
          : null,
        marriageEnd: mEnd
          ? {
              era: mEnd.era,
              year: mEnd.year,
              month: mEnd.month,
              day: mEnd.day,
            }
          : null,
        marriageRank,
        marriageEndReason,
        note:
          typeof rawSp.note === 'string' && rawSp.note.trim()
            ? rawSp.note.trim().slice(0, 300)
            : null,
      })
    }

    return {
      matchedCountryId: primaryMatched.countryId,
      matchedHistoricalCountryId: primaryMatched.historicalCountryId,
      matchedCountryName: primaryMatched.countryName,
      matchedDynastyId,
      matchedDynastyName,
      matchedReligionId,
      matchedReligionName,
      countryAffiliations,
      birthPlace,
      deathPlace,
      burialPlace,
      father: fatherRow ? toFamilyDto(fatherRow) : null,
      mother: motherRow ? toFamilyDto(motherRow) : null,
      adoptiveFather: adoptiveFatherRow ? toFamilyDto(adoptiveFatherRow) : null,
      adoptiveMother: adoptiveMotherRow ? toFamilyDto(adoptiveMotherRow) : null,
      spouses,
    }
  }

  /**
   * 인물 재임·재위 등록 모달(TenureRegisterPanel) 전용 AI 초안 생성기
   * - 공직 재임(국가원수·수반·각료·의원·외교관·군 지휘관 등) 및 군주 재위(국왕·황제·천황·교황 등) 전 영역 지원
   * - 대상 인물 컨텍스트(생몰년·소속 국가·가문·기존 재임 이력)를 조회하여 정합성을 맞추고 DB 정본 엔티티와 연결
   */
  async assistTenureForm(
    dto: TenureFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<TenureFormAssistResponseDto> {
    const startedAt = Date.now()

    // 1) 대상 인물 컨텍스트 조회 (personId가 주어진 경우)
    const personContext =
      dto.personId && this.prisma.person?.findUnique
        ? await this.prisma.person
            .findUnique({
              where: { id: dto.personId },
              select: {
                id: true,
                name: true,
                surname: true,
                middleName: true,
                originalName: true,
                nameDisplayOrder: true,
                birthEra: true,
                birthDate: true,
                deathEra: true,
                deathDate: true,
                isAlive: true,
                countryId: true,
                historicalCountryId: true,
                country: { select: { name: true } },
                historicalCountry: { select: { name: true } },
                dynasty: { select: { name: true } },
                GovernmentTenures: {
                  select: {
                    title: true,
                    regnalName: true,
                    ordinal: true,
                    subTermNumber: true,
                    startEra: true,
                    startYear: true,
                    endEra: true,
                    endYear: true,
                    positionDefinition: {
                      select: { title: true, isMonarchical: true },
                    },
                  },
                  orderBy: { startYear: 'asc' },
                  take: 8,
                },
              },
            })
            .catch(() => null)
        : null

    const resolvedPersonName = (() => {
      if (dto.personName?.trim()) return dto.personName.trim()
      if (!personContext) return null
      const western = [
        personContext.name,
        personContext.middleName,
        personContext.surname,
      ]
        .filter(Boolean)
        .join(' ')
      const korean = `${personContext.surname ?? ''}${personContext.name}`
      return personContext.nameDisplayOrder === 'western'
        ? western || personContext.name
        : korean || personContext.name
    })()

    const baseText = (
      dto.promptOrText?.trim() ||
      (resolvedPersonName
        ? `${resolvedPersonName}${dto.monarchicalHint ? ' 재위' : ' 대표 재임·재위'}`
        : '')
    ).trim()
    if (!baseText) {
      throw new BadRequestException(
        '재임·재위 키워드나 설명·참고 원문을 입력해 주세요.',
      )
    }

    const parsedDoc = parseStructuredDocument({
      title: resolvedPersonName ?? undefined,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
      { skipLivingPersonNames: true },
    )

    // 현재 선택된 국가·역사국가 힌트 라벨 조회
    let countryContextLabel = ''
    if (dto.historicalCountryId) {
      const hc = await this.prisma.historicalCountry
        ?.findUnique?.({
          where: { id: dto.historicalCountryId },
          select: { name: true },
        })
        .catch(() => null)
      if (hc?.name) countryContextLabel = hc.name
    } else if (dto.countryId) {
      const mc = await this.prisma.country
        ?.findUnique?.({
          where: { id: dto.countryId },
          select: { name: true },
        })
        .catch(() => null)
      if (mc?.name) countryContextLabel = mc.name
    } else if (personContext?.historicalCountry?.name) {
      countryContextLabel = personContext.historicalCountry.name
    } else if (personContext?.country?.name) {
      countryContextLabel = personContext.country.name
    }

    const personBirthYear = personContext?.birthDate
      ? personContext.birthDate.getUTCFullYear()
      : null
    const personDeathYear = personContext?.deathDate
      ? personContext.deathDate.getUTCFullYear()
      : null
    const personLifespanLabel = (() => {
      if (personBirthYear == null && personDeathYear == null) return ''
      const bStr =
        personBirthYear != null
          ? `${personContext?.birthEra === 'BC' ? 'BC ' : ''}${personBirthYear}`
          : '?'
      const dStr = personContext?.isAlive
        ? '생존'
        : personDeathYear != null
          ? `${personContext?.deathEra === 'BC' ? 'BC ' : ''}${personDeathYear}`
          : '?'
      return `${bStr} ~ ${dStr}`
    })()

    const existingTenuresText =
      personContext?.GovernmentTenures &&
      personContext.GovernmentTenures.length > 0
        ? personContext.GovernmentTenures.map((t) => {
            const tTitle =
              t.positionDefinition?.title || t.title || '직책 미상'
            const sLabel =
              t.startYear != null
                ? `${t.startEra === 'BC' ? 'BC ' : ''}${t.startYear}`
                : '?'
            const eLabel =
              t.endYear != null
                ? `${t.endEra === 'BC' ? 'BC ' : ''}${t.endYear}`
                : '현재/미상'
            const ordLabel = t.ordinal != null ? ` 제${t.ordinal}대` : ''
            const regLabel = t.regnalName ? ` (왕호:${t.regnalName})` : ''
            return `${tTitle}${ordLabel}${regLabel} [${sLabel}~${eLabel}]`
          }).join('; ')
        : ''

    let modelName = 'papyrus-tenure-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: RawTenureAssistJson | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const [positionCatalogTitles, polityPositionLines] = await Promise.all([
        this.getPositionCatalogTitles(),
        // 모달에서 고른 국가가 있으면 그것, 없으면 인물의 국가 (역사국가가 있으면 그쪽을 쓴다)
        this.getPolityPositionCatalogLines(
          dto.historicalCountryId || dto.countryId
            ? {
                countryId: dto.countryId ?? null,
                historicalCountryId: dto.historicalCountryId ?? null,
              }
            : {
                countryId: personContext?.countryId ?? null,
                historicalCountryId: personContext?.historicalCountryId ?? null,
              },
        ),
      ])
      const systemInstruction = [
        '당신은 역사·정치·군사 아카이브 플랫폼 Papyrus의 인물 재임·재위 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 재임·재위 키워드, 인물명+직책, 또는 사료·백과 원문을 분석하여 GovernmentPositionTenure 전체 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. [군주 재위 vs 공직·군직 재임 구분] 국왕·황제·천황·여왕·차르·술탄·파라오·칸·교황 등 세습·주권 군주 재위이면 isMonarchical=true, affiliationTrack="HEAD", positionType="HEAD_OF_STATE"로 설정하고 regnalName(왕호·묘호·연호칭·교황명, 예: "세종", "루이 14세", "강희제", "요한 바오로 2세")과 dynastyOrdinal(그 왕조 안에서 몇 번째 군주인지, 확실할 때만 양의 정수 — 나라 전체 통산 대수인 ordinal과 다르다. 예: 루이 14세는 부르봉 왕조 3번째라 dynastyOrdinal 3, 세종은 조선 4대이자 전주 이씨 왕조 4번째라 둘 다 4)을 채우십시오. 대통령·총리·수상·영의정·장관·장군·의원 등 비군주 공직이면 isMonarchical=false로 두고 regnalName과 dynastyOrdinal은 null로 두십시오.',
        '2. [소속 트랙(affiliationTrack)] 국가원수·정부수반·군주는 "HEAD", 중앙부처·행정기관 소속(장관·판서·차관·청장 등)은 "DEPARTMENT", 군사 사령부·부대 지휘관(참모총장·사령관·통제사·원수 등)은 "MILITARY", 의회 의원·외교관·법관·지방장관·왕족/귀족 작위·기타는 "OTHER"를 지정하십시오.',
        '3. [직위 분류(positionType) 및 명칭] positionType은 반드시 다음 중 하나만 사용: HEAD_OF_STATE, HEAD_OF_GOVERNMENT, DEPUTY_HEAD_OF_STATE, HEIR_APPARENT, REGENT, CABINET_MINISTER, VICE_MINISTER, LEGISLATOR, JUDICIARY, LOCAL_GOVERNMENT, SPECIAL_POSITION, DIPLOMATIC_POST, MILITARY_COMMANDER, ROYAL_NOBLE_TITLE, OTHER. positionTitle에는 표준 직위명(예: "국왕", "황제", "대통령", "내각총리대신", "국무총리", "영의정", "외무장관", "국방부 장관", "삼도수군통제사", "상원의원", "대사")을 적고, 대사·부대장처럼 주재지나 세부 보직 표기가 따로 필요할 때만 specificTitle(예: "주영국 대사")을 적으십시오.' +
          (positionCatalogTitles.length > 0
            ? ` 국가원수·정부수반·군주·국가 단위 직위라면 positionTitle은 다음 Papyrus 직위 목록에 같은 직위가 있을 때 그 이름을 글자 그대로 쓰십시오(예: "수상"·"국무총리"가 목록의 "총리"와 같은 직위면 "총리"): ${positionCatalogTitles.join(', ')}. 겸직이면 대표 직위 하나만 positionTitle에 적고 나머지는 notes에 적으십시오. 목록에 같은 직위가 없으면 비슷해 보이는 다른 직위로 바꾸지 말고 실제 직함을 그대로 적으십시오 — 일본·중국 관직의 장관(長官)은 기관장(예: "관영 야하타 제철소 장관")이지 내각 장관(대신)이나 총독이 아닙니다.`
            : '') +
          (polityPositionLines.length > 0
            ? ` 이 나라(${countryContextLabel || '선택한 국가'})에 등록된 기관별 직위는 다음과 같습니다(기관: 직위): ${polityPositionLines.join(' / ')}. 이 인물의 직위가 여기 있으면 위 전역 목록의 범용 직위("장관"·"총독" 등)보다 이것을 우선해 positionTitle에 직위 이름만 글자 그대로 적고(예: "정무총감", "체신대신"), 기관 이름은 departmentName에 적으십시오(예: "조선총독부", "체신성").`
            : ''),
        '4. [국가·기관·정당·의회·사건 힌트] countryName에는 재임 당시의 역사국가명 우선(예: "조선", "고려", "프로이센 왕국", "독일 제국", "프랑스 제1제국", "소비에트 연방"; 현대면 "대한민국", "미국", "영국")으로 적으십시오. 해당 시 departmentName(소속 부처명, 나라 이름 제외, 예: "외무부", "병조", "국무부"), militaryUnitName(사령부·부대명, 예: "삼도수군통제영", "합동참모본부"), rankTitle(군사·관직 계급, 예: "원수", "육군 대장", "정1품"), partyName(재임 당시 소속 정당·붕당), chamberName(의원일 때 상원/하원/국회 명칭), cabinetName(각료일 때 소속 내각명; 수반은 null), accessionEventHint(즉위·취임과 직결된 정변·대관식·혁명 사건명, 확실할 때만)를 채우십시오.',
        '5. [기간 및 대수·기수] 시작일은 startDate, 종료일은 endDate에 "YYYY-MM-DD" 문자열로(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 역사적 사실대로 적고, 기원은 startEra/endEra에 "AD" 또는 "BC"로 적으십시오. 현직 재임·재위 중이면 isOngoing=true 및 endDate=null로 두십시오. 종료일은 반드시 시작일 이후여야 합니다. ordinal에는 그 나라에서 그 직위의 통산 대수(예: 조선 제4대 국왕 → 4, 미국 제32대 대통령 → 32)를 널리 인정되는 번호가 있을 때만, subTermNumber에는 연임·기수 구분이 명확할 때만 기수(예: 1, 2)를 넣으십시오.',
        '6. [취임·퇴임 경위 및 비고] appointmentMethod는 DIRECT_ELECTION, INDIRECT_ELECTION, APPOINTMENT, HEREDITARY, COUP, PARLIAMENTARY_ELECTION, CONQUEST, RESTORATION, ELECTIVE_MONARCHY, TREATY, OTHER 중 하나(모르면 null), endReason은 현직이 아닐 때 TERM_COMPLETED, RESIGNATION, ABDICATION, SUCCESSION_TRANSFER, REMOVAL, IMPEACHMENT, DEATH_IN_OFFICE, OVERTHROWN, WAR_DEFEAT, STATE_DISSOLVED, OTHER 중 하나를 선택하십시오. appointmentDetail(즉위·취임 경위 상세), endReasonDetail(퇴위·퇴임 경위 상세), notes(재임 핵심 업적·특이사항)는 각각 객관적 백과사전 문체로 구체적 사건·연도·인물을 들어 3~4문장, 각각 최소 150자(150~400자)로 작성하십시오. 한두 문장짜리 짧은 설명은 쓰지 마십시오. 경위는 누가 어떤 상황에서 어떻게 즉위·취임/퇴위·퇴임했는지, notes는 재임 중 주요 정책·전쟁·업적과 그 결과를 쓰십시오. 확실하지 않은 사실은 지어내지 마십시오.',
        '7. 사용자가 인물명만 입력했거나 짧은 설명만 준 경우, 주어진 대상 인물의 가장 대표적이고 역사적 비중이 큰 재임·재위 기록(이미 등록된 재임 목록과 겹치지 않는 대표 임기 우선, 등록 이력이 없으면 최우선 대표 직위)을 선택해 작성하십시오. 확실하지 않은 날짜나 대수는 절대 지어내지 말고 null로 두십시오.',
        '8. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null로 두십시오. 정당이 있던 정치인이면 partyName을 꼭 적으십시오.',
      ].join('\n')

      const userPrompt = [
        resolvedPersonName ? `대상 인물: ${resolvedPersonName}` : '',
        personLifespanLabel ? `대상 인물 생몰년: ${personLifespanLabel}` : '',
        personContext?.dynasty?.name
          ? `대상 인물 가문·왕조: ${personContext.dynasty.name}`
          : '',
        countryContextLabel
          ? dto.historicalCountryId || dto.countryId
            ? `사용자가 선택한 국가(고정): ${countryContextLabel} — countryName은 이 국가로 쓰고 이 국가의 직위 기준으로 작성하십시오. 대상 인물이 이 국가에서 그 직위에 오른 적이 없다고 판단되면 다른 국가로 바꾸지 말고 notes 첫 문장에 그 사실을 분명히 밝히십시오.`
            : `현재 국가 맥락 힌트: ${countryContextLabel}`
          : '',
        dto.monarchicalHint != null
          ? `등록 모드 힌트: ${dto.monarchicalHint ? '군주 재위(isMonarchical=true 우선)' : '관직·공직 재임'}`
          : '',
        existingTenuresText
          ? `이미 등록된 재임·재위 이력(중복 참고용): ${existingTenuresText}`
          : '',
        wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: TENURE_ASSIST_JSON_SCHEMA,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
          primaryTimeoutMs: 45_000,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<RawTenureAssistJson>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패 (응답 길이 ${cloudRes.text.length}자)`
          this.logger.warn(
            `[assistTenureForm] ${errorDetail} | snippet=${cloudRes.text.slice(0, 220)}`,
          )
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답이 중간에 잘리거나 형식이 깨져 규칙 기반 폴백만 적용했습니다. Gemini 3 Flash 모델로 다시 시도해 주세요.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistTenureForm] Gemini 호출 실패: ${errorDetail}`)
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    }

    const cleanStr = (val: unknown, maxLen = 300): string | null => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed ? trimmed.slice(0, maxLen) : null
    }

    // 2) 폴백 규칙 추출 (Gemini 미설정·실패·기밀 차단 시)
    const fallbackRangeMatch =
      /(\d{3,4})\s*(?:년\s*)?(?:\d{1,2}\s*[월.\-/]\s*(?:\d{1,2}\s*일?\s*)?)?[~∼–—\-]\s*(\d{3,4}|현재|현직)?/.exec(
        parsedDoc.normalizedText,
      )
    const fallbackStartYear = fallbackRangeMatch
      ? Number.parseInt(fallbackRangeMatch[1], 10)
      : null
    const fallbackOngoing =
      fallbackRangeMatch?.[2] === '현재' || fallbackRangeMatch?.[2] === '현직'
    const fallbackEndYear =
      fallbackRangeMatch?.[2] && /^\d{3,4}$/.test(fallbackRangeMatch[2])
        ? Number.parseInt(fallbackRangeMatch[2], 10)
        : null
    const fallbackOrdinalMatch = /제\s*(\d{1,3})\s*대/.exec(
      parsedDoc.normalizedText,
    )
    const fallbackOrdinal = fallbackOrdinalMatch
      ? Number.parseInt(fallbackOrdinalMatch[1], 10)
      : null
    const fallbackSubTermMatch = /(?:제\s*)?(\d{1,2})\s*기/.exec(
      parsedDoc.normalizedText,
    )
    const fallbackSubTerm = fallbackSubTermMatch
      ? Number.parseInt(fallbackSubTermMatch[1], 10)
      : null

    const monarchicalRegex =
      /국왕|황제|천황|여왕|차르|술탄|파라오|칸|교황|태황|재위|즉위|묘호|시호/
    const fallbackIsMonarchical =
      Boolean(dto.monarchicalHint) ||
      monarchicalRegex.test(parsedDoc.normalizedText)

    const fallbackTitleDetect = (): {
      title: string
      type: TenureFormAssistResponseDto['positionType']
      track: TenureFormAssistResponseDto['affiliationTrack']
    } => {
      const txt = parsedDoc.normalizedText
      const patterns: Array<{
        re: RegExp
        title: string
        type: TenureFormAssistResponseDto['positionType']
        track: TenureFormAssistResponseDto['affiliationTrack']
      }> = [
        { re: /황제/, title: '황제', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /천황/, title: '천황', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /여왕/, title: '여왕', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /교황/, title: '교황', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /국왕|(?<![가-힣])왕(?![가-힣])/, title: '국왕', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /부통령/, title: '부통령', type: 'DEPUTY_HEAD_OF_STATE', track: 'OTHER' },
        { re: /대통령/, title: '대통령', type: 'HEAD_OF_STATE', track: 'HEAD' },
        { re: /내각총리대신/, title: '내각총리대신', type: 'HEAD_OF_GOVERNMENT', track: 'HEAD' },
        { re: /국무총리/, title: '국무총리', type: 'HEAD_OF_GOVERNMENT', track: 'HEAD' },
        { re: /총리|수상/, title: '총리', type: 'HEAD_OF_GOVERNMENT', track: 'HEAD' },
        { re: /영의정/, title: '영의정', type: 'HEAD_OF_GOVERNMENT', track: 'HEAD' },
        { re: /삼도수군통제사/, title: '삼도수군통제사', type: 'MILITARY_COMMANDER', track: 'MILITARY' },
        { re: /참모총장|사령관|통제사|제독|장군/, title: '군 지휘관', type: 'MILITARY_COMMANDER', track: 'MILITARY' },
        { re: /장관|대신|판서/, title: '장관', type: 'CABINET_MINISTER', track: 'DEPARTMENT' },
        { re: /차관|참판/, title: '차관', type: 'VICE_MINISTER', track: 'DEPARTMENT' },
        { re: /상원의원/, title: '상원의원', type: 'LEGISLATOR', track: 'OTHER' },
        { re: /하원의원/, title: '하원의원', type: 'LEGISLATOR', track: 'OTHER' },
        { re: /국회의원|의원/, title: '국회의원', type: 'LEGISLATOR', track: 'OTHER' },
        { re: /대사|공사|영사/, title: '대사', type: 'DIPLOMATIC_POST', track: 'OTHER' },
        { re: /대법원장|대법관|법관/, title: '대법관', type: 'JUDICIARY', track: 'OTHER' },
        { re: /도지사|시장|관찰사|총독/, title: '도지사', type: 'LOCAL_GOVERNMENT', track: 'OTHER' },
        { re: /왕세자|황태자/, title: '왕세자', type: 'HEIR_APPARENT', track: 'OTHER' },
        { re: /섭정/, title: '섭정', type: 'REGENT', track: 'OTHER' },
      ]
      for (const p of patterns) {
        if (p.re.test(txt)) return { title: p.title, type: p.type, track: p.track }
      }
      if (fallbackIsMonarchical) {
        return { title: '국왕', type: 'HEAD_OF_STATE', track: 'HEAD' }
      }
      return { title: '대통령', type: 'HEAD_OF_STATE', track: 'HEAD' }
    }

    const fallbackDetected = fallbackTitleDetect()

    // 3) 날짜 파싱 및 정합성 검증 (end >= start 보장)
    const nowUtc = new Date()
    const todayYmdKey =
      nowUtc.getUTCFullYear() * 10000 +
      (nowUtc.getUTCMonth() + 1) * 100 +
      nowUtc.getUTCDate()

    const parseTenureDate = (
      eraRaw: unknown,
      yearRaw: unknown,
      monthRaw: unknown,
      dayRaw: unknown,
    ): TenureFormAssistDateDto & {
      signedYear: number | null
      sortKey: number | null
    } => {
      const era: 'BC' | 'AD' =
        String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
      const yearNum =
        typeof yearRaw === 'number' &&
        Number.isFinite(yearRaw) &&
        yearRaw >= 1 &&
        yearRaw <= 9999
          ? Math.trunc(yearRaw)
          : null
      if (yearNum == null) {
        return {
          era: 'AD',
          year: null,
          month: null,
          day: null,
          signedYear: null,
          sortKey: null,
        }
      }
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

      const candidateYmd =
        yearNum * 10000 + (monthNum ?? 1) * 100 + (dayNum ?? 1)
      if (era === 'AD' && candidateYmd > todayYmdKey + 10000) {
        // 명백히 미래로 환각된 연도(내년 이후)만 배제 (예정 임기 만료일과 구분 위해 시작일 검증은 별도 처리)
      }

      const signedYear = era === 'BC' ? -yearNum : yearNum
      const sortKey =
        signedYear * 10000 + (monthNum ?? 1) * 100 + (dayNum ?? 1)

      return {
        era,
        year: yearNum,
        month: monthNum,
        day: dayNum,
        signedYear,
        sortKey,
      }
    }

    // 'YYYY-MM-DD' 문자열(없으면 예전 정수 칸)을 연·월·일로 풀어 기존 검증에 넘긴다
    const startPieces = rawJson
      ? parseDateField(rawJson.startEra, rawJson.startDate, {
          year: rawJson.startYear,
          month: rawJson.startMonth,
          day: rawJson.startDay,
        })
      : null
    const endPieces = rawJson
      ? parseDateField(rawJson.endEra, rawJson.endDate, {
          year: rawJson.endYear,
          month: rawJson.endMonth,
          day: rawJson.endDay,
        })
      : null
    let startParsed = startPieces
      ? parseTenureDate(
          startPieces.era,
          startPieces.year,
          startPieces.month,
          startPieces.day,
        )
      : parseTenureDate('AD', fallbackStartYear, null, null)

    // 시작일이 오늘보다 미래이면 무효화
    if (
      startParsed.era === 'AD' &&
      startParsed.year != null &&
      startParsed.year * 10000 +
        (startParsed.month ?? 1) * 100 +
        (startParsed.day ?? 1) >
        todayYmdKey
    ) {
      startParsed = {
        era: 'AD',
        year: null,
        month: null,
        day: null,
        signedYear: null,
        sortKey: null,
      }
    }

    const isOngoing = rawJson ? Boolean(rawJson.isOngoing) : fallbackOngoing
    let endParsed = isOngoing
      ? {
          era: 'AD' as const,
          year: null,
          month: null,
          day: null,
          signedYear: null,
          sortKey: null,
        }
      : endPieces
        ? parseTenureDate(
            endPieces.era,
            endPieces.year,
            endPieces.month,
            endPieces.day,
          )
        : parseTenureDate('AD', fallbackEndYear, null, null)

    // 종료일 < 시작일 역전 방지 (DB chk_gov_tenure_period_order 준수)
    if (
      startParsed.sortKey != null &&
      endParsed.sortKey != null &&
      endParsed.sortKey < startParsed.sortKey
    ) {
      endParsed = {
        era: 'AD',
        year: null,
        month: null,
        day: null,
        signedYear: null,
        sortKey: null,
      }
    }

    const toPositiveInt = (val: unknown, max = 999): number | null =>
      typeof val === 'number' &&
      Number.isFinite(val) &&
      val >= 1 &&
      val <= max
        ? Math.trunc(val)
        : null

    const ordinal = rawJson
      ? toPositiveInt(rawJson.ordinal, 999)
      : fallbackOrdinal
    const subTermNumber = rawJson
      ? toPositiveInt(rawJson.subTermNumber, 99)
      : fallbackSubTerm

    const rawPosTitle =
      cleanStr(rawJson?.positionTitle, 100) || fallbackDetected.title
    const rawPosTitleEn = cleanStr(rawJson?.positionTitleEn, 100)
    const rawSpecificTitle = cleanStr(rawJson?.specificTitle, 120)

    const rawPosTypeStr = String(rawJson?.positionType ?? '')
      .trim()
      .toUpperCase()
    const requestedPositionType: TenureFormAssistResponseDto['positionType'] =
      VALID_TENURE_POSITION_TYPES.has(
        rawPosTypeStr as TenureFormAssistResponseDto['positionType'],
      )
        ? (rawPosTypeStr as TenureFormAssistResponseDto['positionType'])
        : fallbackDetected.type

    const requestedIsMonarchical = rawJson
      ? Boolean(rawJson.isMonarchical)
      : fallbackIsMonarchical

    // 4) DB 정본 매칭 (국가·역사국가, 직위 정의, 중앙부처, 군부대, 정당, 의회 원, 내각, 즉위/취임 사건)
    const matchedEntities = await this.matchTenureFormEntities({
      actorAccountId,
      countryHint:
        cleanStr(rawJson?.countryName, 100) ||
        (countryContextLabel ? countryContextLabel : null),
      fallbackCountryId:
        dto.countryId ?? personContext?.countryId ?? null,
      fallbackHistoricalCountryId:
        dto.historicalCountryId ?? personContext?.historicalCountryId ?? null,
      pinnedCountryId: dto.countryId ?? null,
      pinnedHistoricalCountryId: dto.historicalCountryId ?? null,
      positionTitle: rawPosTitle,
      positionTitleEn: rawPosTitleEn,
      specificTitle: rawSpecificTitle,
      requestedPositionType,
      requestedIsMonarchical,
      departmentHint: cleanStr(rawJson?.departmentName, 100),
      militaryUnitHint: cleanStr(rawJson?.militaryUnitName, 100),
      partyHint: cleanStr(rawJson?.partyName, 100),
      chamberHint: cleanStr(rawJson?.chamberName, 100),
      cabinetHint: cleanStr(rawJson?.cabinetName, 120),
      accessionEventHint: cleanStr(rawJson?.accessionEventHint, 150),
      signedStartYear: startParsed.signedYear,
      signedEndYear: endParsed.signedYear ?? startParsed.signedYear,
    })

    const matchedDef = matchedEntities.matchedPositionDefinition
    const effectiveIsMonarchical =
      matchedDef && !matchedDef.isGeneric
        ? matchedDef.isMonarchical
        : requestedIsMonarchical

    const effectivePositionType: TenureFormAssistResponseDto['positionType'] =
      matchedDef &&
      VALID_TENURE_POSITION_TYPES.has(
        matchedDef.positionType as TenureFormAssistResponseDto['positionType'],
      )
        ? (matchedDef.positionType as TenureFormAssistResponseDto['positionType'])
        : effectiveIsMonarchical
          ? 'HEAD_OF_STATE'
          : requestedPositionType

    const rawTrackStr = String(rawJson?.affiliationTrack ?? '')
      .trim()
      .toUpperCase()
    const requestedTrack: TenureFormAssistResponseDto['affiliationTrack'] =
      VALID_TENURE_TRACKS.has(
        rawTrackStr as TenureFormAssistResponseDto['affiliationTrack'],
      )
        ? (rawTrackStr as TenureFormAssistResponseDto['affiliationTrack'])
        : fallbackDetected.track

    const affiliationTrack: TenureFormAssistResponseDto['affiliationTrack'] =
      effectiveIsMonarchical ||
      effectivePositionType === 'HEAD_OF_STATE' ||
      effectivePositionType === 'HEAD_OF_GOVERNMENT'
        ? 'HEAD'
        : effectivePositionType === 'MILITARY_COMMANDER' ||
            Boolean(matchedEntities.matchedMilitaryUnitId)
          ? 'MILITARY'
          : effectivePositionType === 'CABINET_MINISTER' ||
              effectivePositionType === 'VICE_MINISTER' ||
              matchedEntities.matchedDefinitionIsDepartmentBound
            ? 'DEPARTMENT'
            : requestedTrack === 'HEAD'
              ? 'OTHER'
              : requestedTrack

    const isHeadType =
      effectivePositionType === 'HEAD_OF_STATE' ||
      effectivePositionType === 'HEAD_OF_GOVERNMENT'

    // customTitle 결정: 정식 비일반 정의에 매칭됐으면 specificTitle이 별도로 있을 때만 오버라이드, 미매칭·일반 정의면 직함 텍스트 전달
    const customTitle = (() => {
      if (matchedDef && !matchedDef.isGeneric) {
        const specificNorm = rawSpecificTitle
          ? normalizeLookupName(rawSpecificTitle)
          : ''
        const defTitleNorm = normalizeLookupName(matchedDef.title)
        // '조선총독부 정무총감'처럼 소속 부처 이름 + 직위 이름뿐이면 부처 칸이 이미 말해 주니 따로 적지 않는다
        const isDepartmentPlusTitle =
          Boolean(matchedEntities.matchedDepartmentName) &&
          specificNorm ===
            normalizeLookupName(matchedEntities.matchedDepartmentName ?? '') +
              defTitleNorm
        if (specificNorm && specificNorm !== defTitleNorm && !isDepartmentPlusTitle) {
          return rawSpecificTitle
        }
        return null
      }
      return rawSpecificTitle || rawPosTitle || null
    })()

    const customTitleEn =
      matchedDef && !matchedDef.isGeneric
        ? matchedDef.titleEn ?? rawPosTitleEn
        : rawPosTitleEn

    const regnalName = effectiveIsMonarchical
      ? cleanStr(rawJson?.regnalName, 100) ||
        (resolvedPersonName &&
        /세종|태조|태종|세조|성종|중종|선조|광해군|인조|효종|숙종|영조|정조|고종|순종|\d+세|강희제|건륭제|옹정제|시황제/.test(
          resolvedPersonName,
        )
          ? resolvedPersonName
          : null)
      : null

    const dynastyOrdinal = effectiveIsMonarchical
      ? toPositiveInt(rawJson?.dynastyOrdinal, 999)
      : null

    const rankTitle = !effectiveIsMonarchical
      ? cleanStr(rawJson?.rankTitle, 80)
      : null

    const rawAppMethod = String(rawJson?.appointmentMethod ?? '')
      .trim()
      .toUpperCase()
    const appointmentMethod = VALID_APPOINTMENT_METHODS.has(
      rawAppMethod as NonNullable<
        TenureFormAssistResponseDto['appointmentMethod']
      >,
    )
      ? (rawAppMethod as NonNullable<
          TenureFormAssistResponseDto['appointmentMethod']
        >)
      : effectiveIsMonarchical
        ? 'HEREDITARY'
        : null

    const rawEndReason = String(rawJson?.endReason ?? '')
      .trim()
      .toUpperCase()
    const endReason =
      !isOngoing &&
      VALID_TENURE_END_REASONS.has(
        rawEndReason as NonNullable<TenureFormAssistResponseDto['endReason']>,
      )
        ? (rawEndReason as NonNullable<
            TenureFormAssistResponseDto['endReason']
          >)
        : null

    const appointmentDetail = cleanStr(rawJson?.appointmentDetail, 1000)
    const endReasonDetail = !isOngoing
      ? cleanStr(rawJson?.endReasonDetail, 1000)
      : null
    const notes = cleanStr(rawJson?.notes, 1500)

    const latencyMs = Date.now() - startedAt
    const tenureDiagnostics: string[] = [
      `처리 모델: ${modelName} (${latencyMs}ms)`,
    ]
    if (fallbackNotice) tenureDiagnostics.push(fallbackNotice)
    if (errorDetail) tenureDiagnostics.push(`오류 상세: ${errorDetail}`)
    if (matchedEntities.overriddenAiPolityName) {
      tenureDiagnostics.push(
        `AI는 이 재임을 '${matchedEntities.overriddenAiPolityName}' 소속으로 판단했지만, 선택한 '${matchedEntities.matchedCountryName ?? '국가'}'를 유지했습니다 — 이 인물이 실제로 이 국가에서 재임했는지 확인해 주세요.`,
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
        ? `[재임·재위 등록 도우미 · 오류 폴백] ${resolvedPersonName ?? '인물'} · ${errorDetail.slice(0, 300)}`
        : `[재임·재위 등록 도우미] ${resolvedPersonName ?? '인물'} · ${matchedDef?.title ?? customTitle ?? effectivePositionType} (${effectiveIsMonarchical ? '재위' : '재임'})`,
    })

    return {
      matchedCountryId: matchedEntities.matchedCountryId,
      matchedHistoricalCountryId: matchedEntities.matchedHistoricalCountryId,
      matchedCountryName: matchedEntities.matchedCountryName,
      suggestedCountryName: cleanStr(rawJson?.countryName, 100),
      affiliationTrack,
      isMonarchical: effectiveIsMonarchical,
      matchedPositionDefinition: matchedDef,
      positionType: effectivePositionType,
      customTitle,
      customTitleEn,
      rankTitle,
      matchedDepartmentId: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedDepartmentId,
      matchedDepartmentName: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedDepartmentName,
      suggestedDepartmentName: effectiveIsMonarchical
        ? null
        : cleanStr(rawJson?.departmentName, 100),
      matchedMilitaryUnitId: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedMilitaryUnitId,
      matchedMilitaryUnitName: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedMilitaryUnitName,
      suggestedMilitaryUnitName: effectiveIsMonarchical
        ? null
        : cleanStr(rawJson?.militaryUnitName, 100),
      matchedPartyId: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedPartyId,
      matchedPartyName: effectiveIsMonarchical
        ? null
        : matchedEntities.matchedPartyName,
      matchedChamberId:
        !effectiveIsMonarchical && effectivePositionType === 'LEGISLATOR'
          ? matchedEntities.matchedChamberId
          : null,
      matchedChamberName:
        !effectiveIsMonarchical && effectivePositionType === 'LEGISLATOR'
          ? matchedEntities.matchedChamberName
          : null,
      matchedCabinetId:
        !effectiveIsMonarchical && !isHeadType
          ? matchedEntities.matchedCabinetId
          : null,
      matchedCabinetName:
        !effectiveIsMonarchical && !isHeadType
          ? matchedEntities.matchedCabinetName
          : null,
      matchedAccessionEvent: matchedEntities.matchedAccessionEvent,
      start: {
        era: startParsed.era,
        year: startParsed.year,
        month: startParsed.month,
        day: startParsed.day,
      },
      end: {
        era: endParsed.era,
        year: endParsed.year,
        month: endParsed.month,
        day: endParsed.day,
      },
      isOngoing,
      ordinal,
      subTermNumber,
      regnalName,
      dynastyOrdinal,
      appointmentMethod,
      appointmentDetail,
      endReason,
      endReasonDetail,
      notes,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics: tenureDiagnostics,
      latencyMs,
    }
  }

  private async matchTenureFormEntities(params: {
    /** 요청 계정 — 나라·즉위 사건은 이 계정 것에서만 맞춘다 */
    actorAccountId: string | undefined
    countryHint: string | null
    fallbackCountryId: string | null
    fallbackHistoricalCountryId: string | null
    /** 사용자가 모달에서 고른 국가·역사국가 — 있으면 AI 판단보다 우선한다 */
    pinnedCountryId?: string | null
    pinnedHistoricalCountryId?: string | null
    positionTitle: string
    positionTitleEn: string | null
    /** 기관 이름까지 붙은 실제 직함(예: '조선총독부 정무총감') — 부처 소속 직위를 가려내는 데 쓴다 */
    specificTitle?: string | null
    requestedPositionType: TenureFormAssistResponseDto['positionType']
    requestedIsMonarchical: boolean
    departmentHint: string | null
    militaryUnitHint: string | null
    partyHint: string | null
    chamberHint: string | null
    cabinetHint: string | null
    accessionEventHint: string | null
    signedStartYear: number | null
    signedEndYear: number | null
  }): Promise<{
    matchedCountryId: string | null
    matchedHistoricalCountryId: string | null
    matchedCountryName: string | null
    matchedPositionDefinition: TenureFormAssistPositionDefinitionDto | null
    matchedDepartmentId: string | null
    matchedDepartmentName: string | null
    matchedMilitaryUnitId: string | null
    matchedMilitaryUnitName: string | null
    matchedPartyId: string | null
    matchedPartyName: string | null
    matchedChamberId: string | null
    matchedChamberName: string | null
    matchedCabinetId: string | null
    matchedCabinetName: string | null
    matchedAccessionEvent: TenureFormAssistEventDto | null
    /** 선택한 국가를 지키느라 버린 AI 판단 국가 이름 — 진단 메시지로 알린다 */
    overriddenAiPolityName: string | null
    /** 고른 직위 정의가 부처에 묶인 자리이고 그 부처까지 맞췄는가 — 소속 트랙을 '중앙부처'로 둔다 */
    matchedDefinitionIsDepartmentBound: boolean
  }> {
    const polityRefs = await this.getPolityReferenceLists(params.actorAccountId)

    // 1) 국가·역사국가 정본 매칭
    let polityMatched = this.matchSinglePolity(
      params.countryHint,
      params.signedStartYear,
      params.signedEndYear,
      polityRefs.modern,
      polityRefs.historical,
    )
    if (
      !polityMatched.countryId &&
      !polityMatched.historicalCountryId &&
      (params.fallbackHistoricalCountryId || params.fallbackCountryId)
    ) {
      if (params.fallbackHistoricalCountryId) {
        const hc = polityRefs.historical.find(
          (row) => row.id === params.fallbackHistoricalCountryId,
        )
        polityMatched = {
          countryId: null,
          historicalCountryId: params.fallbackHistoricalCountryId,
          countryName: hc?.name ?? null,
        }
      } else if (params.fallbackCountryId) {
        const mc = polityRefs.modern.find(
          (row) => row.id === params.fallbackCountryId,
        )
        polityMatched = {
          countryId: params.fallbackCountryId,
          historicalCountryId: null,
          countryName: mc?.name ?? null,
        }
      }
    }

    // 사용자가 고른 국가가 있으면 그대로 쓴다 — AI가 자기 지식으로 다른 국가(예: 오토네 오르세올로 → 베네치아)를 골라도
    // 조용히 바꾸지 않고, 버린 판단은 진단 메시지로 알린다
    let overriddenAiPolityName: string | null = null
    if (params.pinnedHistoricalCountryId || params.pinnedCountryId) {
      const pinnedHc = params.pinnedHistoricalCountryId
        ? polityRefs.historical.find(
            (row) => row.id === params.pinnedHistoricalCountryId,
          )
        : undefined
      const pinnedMc =
        !pinnedHc && params.pinnedCountryId
          ? polityRefs.modern.find((row) => row.id === params.pinnedCountryId)
          : undefined
      if (pinnedHc || pinnedMc) {
        const aiDisagrees =
          (polityMatched.historicalCountryId || polityMatched.countryId) &&
          (polityMatched.historicalCountryId ?? null) !== (pinnedHc?.id ?? null) &&
          (polityMatched.countryId ?? null) !== (pinnedMc?.id ?? null)
        if (aiDisagrees) overriddenAiPolityName = polityMatched.countryName
        polityMatched = pinnedHc
          ? { countryId: null, historicalCountryId: pinnedHc.id, countryName: pinnedHc.name }
          : { countryId: pinnedMc!.id, historicalCountryId: null, countryName: pinnedMc!.name }
      }
    }

    const resolvedCountryId = polityMatched.countryId
    const resolvedHistoricalCountryId = polityMatched.historicalCountryId
    const hasPolity = Boolean(resolvedCountryId || resolvedHistoricalCountryId)

    const scopeWhere = resolvedHistoricalCountryId
      ? { historicalCountryId: resolvedHistoricalCountryId }
      : resolvedCountryId
        ? { countryId: resolvedCountryId }
        : undefined

    const eventTokens = params.accessionEventHint
      ? extractSearchTokens([params.accessionEventHint])
      : []

    const [
      candidateDefs,
      candidateDepts,
      candidateUnits,
      candidateParties,
      candidateChambers,
      candidateCabinets,
      candidateEvents,
    ] = await Promise.all([
      this.prisma.governmentPositionDefinition?.findMany
        ? this.prisma.governmentPositionDefinition
            .findMany({
              where: scopeWhere
                ? {
                    OR: [
                      { scopes: { none: {} } },
                      { scopes: { some: scopeWhere } },
                    ],
                  }
                : { scopes: { none: {} } },
              select: {
                id: true,
                title: true,
                titleEn: true,
                titleLocal: true,
                positionType: true,
                isMonarchical: true,
                isGeneric: true,
                administrationDepartmentId: true,
                militaryUnitId: true,
                scopes: {
                  select: { countryId: true, historicalCountryId: true },
                },
              },
              take: 300,
            })
            .catch(() => [])
        : Promise.resolve([]),
      hasPolity && this.prisma.administrationDepartment?.findMany
        ? this.prisma.administrationDepartment
            .findMany({
              where: resolvedHistoricalCountryId
                ? { historicalCountryId: resolvedHistoricalCountryId }
                : {
                    countryId: resolvedCountryId!,
                    historicalCountryId: null,
                  },
              select: {
                id: true,
                name: true,
                nameLocal: true,
                nameEn: true,
                abbreviation: true,
              },
              take: 120,
            })
            .catch(() => [])
        : Promise.resolve([]),
      hasPolity && this.prisma.militaryUnit?.findMany
        ? this.prisma.militaryUnit
            .findMany({
              where: resolvedHistoricalCountryId
                ? { historicalCountryId: resolvedHistoricalCountryId }
                : {
                    countryId: resolvedCountryId!,
                    historicalCountryId: null,
                  },
              select: {
                id: true,
                name: true,
                nameLocal: true,
                nameEn: true,
                abbreviation: true,
              },
              take: 120,
            })
            .catch(() => [])
        : Promise.resolve([]),
      hasPolity && this.prisma.politicalParty?.findMany
        ? this.prisma.politicalParty
            .findMany({
              where: resolvedHistoricalCountryId
                ? { historicalCountryId: resolvedHistoricalCountryId }
                : {
                    countryId: resolvedCountryId!,
                    historicalCountryId: null,
                  },
              select: {
                id: true,
                name: true,
                shortName: true,
                localName: true,
              },
              take: 120,
            })
            .catch(() => [])
        : Promise.resolve([]),
      hasPolity && this.prisma.chamber?.findMany
        ? this.prisma.chamber
            .findMany({
              where: resolvedHistoricalCountryId
                ? { historicalCountryId: resolvedHistoricalCountryId }
                : {
                    countryId: resolvedCountryId!,
                    historicalCountryId: null,
                  },
              select: {
                id: true,
                name: true,
                shortName: true,
                localName: true,
                role: true,
              },
              take: 40,
            })
            .catch(() => [])
        : Promise.resolve([]),
      hasPolity &&
      !params.requestedIsMonarchical &&
      params.requestedPositionType !== 'HEAD_OF_STATE' &&
      params.requestedPositionType !== 'HEAD_OF_GOVERNMENT' &&
      this.prisma.cabinet?.findMany
        ? this.prisma.cabinet
            .findMany({
              where: resolvedHistoricalCountryId
                ? { historicalCountryId: resolvedHistoricalCountryId }
                : {
                    countryId: resolvedCountryId!,
                    historicalCountryId: null,
                  },
              select: {
                id: true,
                name: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
              },
              take: 80,
            })
            .catch(() => [])
        : Promise.resolve([]),
      eventTokens.length > 0 && this.prisma.event?.findMany
        ? this.prisma.event
            .findMany({
              where: {
                ...(params.actorAccountId ? { createdById: params.actorAccountId } : {}),
                OR: eventTokens
                  .slice(0, 5)
                  .map((tok) => ({ title: { contains: tok } })),
              },
              select: {
                id: true,
                title: true,
                startEra: true,
                startDate: true,
              },
              take: 30,
            })
            .catch(() => [])
        : Promise.resolve([]),
    ])

    // 2) 직위 정의(GovernmentPositionDefinition) 매칭
    const POSITION_SYNONYMS: Record<string, string[]> = {
      국왕: ['왕', '국왕'],
      왕: ['국왕', '왕'],
      수상: ['총리', '내각총리대신', '연방수상', '제국수상'],
      총리: ['국무총리', '내각총리대신', '수상'],
      국무총리: ['총리', '내각총리대신'],
      외무장관: ['외교부장관', '외무대신', '외무성대신', '국무장관'],
      외교부장관: ['외무장관', '외무대신'],
      국방장관: ['국방부장관', '전쟁장관', '육군장관', '병조판서'],
      국방부장관: ['국방장관'],
      재무장관: ['재무부장관', '대장대신', '재무성대신'],
    }
    const targetPosNorm = normalizeLookupName(params.positionTitle)
    const targetPosEnNorm = params.positionTitleEn
      ? normalizeLookupName(params.positionTitleEn)
      : ''
    const posLookupTerms = Array.from(
      new Set(
        [
          targetPosNorm,
          ...(POSITION_SYNONYMS[targetPosNorm] ?? []).map(normalizeLookupName),
        ].filter((t) => t.length >= 1),
      ),
    )

    // 부처 소속 직위 판별용 — 직함 문구(예: '조선총독부 정무총감')가 그 직위 이름으로 끝나고
    // 소속 기관 이름이 직함 문구나 departmentName에 나오면 같은 자리다
    const departmentNamesById = new Map(
      candidateDepts.map((dept) => [
        dept.id,
        [dept.name, dept.nameLocal ?? '', dept.nameEn ?? '', dept.abbreviation ?? '']
          .map(normalizeLookupName)
          .filter((name) => name.length >= 2),
      ]),
    )
    const departmentHintNorm = params.departmentHint
      ? normalizeLookupName(params.departmentHint)
      : ''
    const titleContextTexts = [params.specificTitle, params.positionTitle]
      .filter((text): text is string => Boolean(text))
      .map(normalizeLookupName)
      .filter((text) => text.length >= 2)

    let matchedPositionDefinition: TenureFormAssistPositionDefinitionDto | null =
      null
    if (candidateDefs.length > 0 && posLookupTerms.length > 0) {
      const scoredDefs = candidateDefs
        .map((def) => {
          if (def.isGeneric) return null
          // 군주직 여부가 정반대이면 오매칭 차단
          if (Boolean(def.isMonarchical) !== params.requestedIsMonarchical) {
            return null
          }
          const defTerms = [
            def.title,
            def.titleLocal ?? '',
            def.titleEn ?? '',
          ]
            .map(normalizeLookupName)
            .filter((t) => t.length >= 1)

          let score = 0
          if (defTerms[0] === targetPosNorm) {
            score = 100
          } else if (
            targetPosEnNorm &&
            def.titleEn &&
            normalizeLookupName(def.titleEn) === targetPosEnNorm
          ) {
            score = 94
          } else if (
            posLookupTerms.some((term) => defTerms.some((dt) => dt === term))
          ) {
            score = 88
          } else if (
            targetPosNorm.length >= 3 &&
            defTerms[0].length >= 2 &&
            (defTerms[0].includes(targetPosNorm) ||
              targetPosNorm.includes(defTerms[0])) &&
            // 포함 관계는 덧붙은 말이 짧을 때만 같은 직위다 — '조선총독'⊃'총독', '영국해군장관'⊃'해군장관'은
            // 나라 이름이 붙은 같은 자리지만, '관영야하타제철소장관'⊃'장관'·'농상무성광산국장'⊃'국장'은
            // 기관장(長官)·국장이라 내각 장관과 다른 자리다(와다 쓰나시로가 '장관'으로 등록되던 문제)
            Math.abs(targetPosNorm.length - defTerms[0].length) <= 4
          ) {
            score = 68
          }
          // 부처 소속 직위가 기관 이름과 함께 지목됐으면 범용 직위('총독'·'장관')의 정확 일치보다 앞세운다 —
          // 모델이 positionTitle을 '총독'으로, specificTitle을 '조선총독부 정무총감'으로 줘도 정무총감을 고른다
          if (def.administrationDepartmentId && defTerms[0].length >= 2) {
            const departmentNames =
              departmentNamesById.get(def.administrationDepartmentId) ?? []
            const departmentNamed = departmentNames.some(
              (name) =>
                name === departmentHintNorm ||
                titleContextTexts.some((text) => text.includes(name)),
            )
            const titleNamed = titleContextTexts.some((text) =>
              text.endsWith(defTerms[0]),
            )
            if (departmentNamed && titleNamed) score = Math.max(score, 106)
          }
          if (score === 0) return null

          if (def.positionType === params.requestedPositionType) {
            score += 12
          }
          const isCountryScoped =
            Array.isArray(def.scopes) &&
            def.scopes.some(
              (sc) =>
                (resolvedHistoricalCountryId &&
                  sc.historicalCountryId === resolvedHistoricalCountryId) ||
                (resolvedCountryId && sc.countryId === resolvedCountryId),
            )
          if (isCountryScoped) {
            score += 15
          }
          return { def, score }
        })
        .filter(
          (
            item,
          ): item is { def: (typeof candidateDefs)[number]; score: number } =>
            item !== null,
        )
        .sort((a, b) => b.score - a.score)

      const bestDef = scoredDefs[0]?.def ?? null
      if (bestDef) {
        matchedPositionDefinition = {
          id: bestDef.id,
          title: bestDef.title,
          titleEn: bestDef.titleEn ?? null,
          positionType: bestDef.positionType,
          isMonarchical: Boolean(bestDef.isMonarchical),
          isGeneric: Boolean(bestDef.isGeneric),
        }
      }
    }

    // 3) 중앙부처(AdministrationDepartment) 매칭
    let matchedDepartmentId: string | null = null
    let matchedDepartmentName: string | null = null
    const defLinkedDeptId =
      matchedPositionDefinition && candidateDefs.length > 0
        ? (candidateDefs.find((d) => d.id === matchedPositionDefinition?.id)
            ?.administrationDepartmentId ?? null)
        : null
    if (defLinkedDeptId) {
      const linkedDept = candidateDepts.find((d) => d.id === defLinkedDeptId)
      if (linkedDept) {
        matchedDepartmentId = linkedDept.id
        matchedDepartmentName = linkedDept.name
      }
    }
    if (!matchedDepartmentId && params.departmentHint && candidateDepts.length > 0) {
      const deptNorm = normalizeLookupName(params.departmentHint)
      const foundDept =
        candidateDepts.find((d) =>
          [d.name, d.nameLocal ?? '', d.nameEn ?? '', d.abbreviation ?? '']
            .map(normalizeLookupName)
            .includes(deptNorm),
        ) ??
        candidateDepts.find((d) => {
          const n = normalizeLookupName(d.name)
          return (
            deptNorm.length >= 2 &&
            n.length >= 2 &&
            (n.includes(deptNorm) || deptNorm.includes(n))
          )
        })
      if (foundDept) {
        matchedDepartmentId = foundDept.id
        matchedDepartmentName = foundDept.name
      }
    }

    // 4) 군사 사령부·부대(MilitaryUnit) 매칭
    let matchedMilitaryUnitId: string | null = null
    let matchedMilitaryUnitName: string | null = null
    const defLinkedUnitId =
      matchedPositionDefinition && candidateDefs.length > 0
        ? (candidateDefs.find((d) => d.id === matchedPositionDefinition?.id)
            ?.militaryUnitId ?? null)
        : null
    if (defLinkedUnitId) {
      const linkedUnit = candidateUnits.find((u) => u.id === defLinkedUnitId)
      if (linkedUnit) {
        matchedMilitaryUnitId = linkedUnit.id
        matchedMilitaryUnitName = linkedUnit.name
      }
    }
    if (
      !matchedMilitaryUnitId &&
      params.militaryUnitHint &&
      candidateUnits.length > 0
    ) {
      const unitNorm = normalizeLookupName(params.militaryUnitHint)
      const foundUnit =
        candidateUnits.find((u) =>
          [u.name, u.nameLocal ?? '', u.nameEn ?? '', u.abbreviation ?? '']
            .map(normalizeLookupName)
            .includes(unitNorm),
        ) ??
        candidateUnits.find((u) => {
          const n = normalizeLookupName(u.name)
          return (
            unitNorm.length >= 2 &&
            n.length >= 2 &&
            (n.includes(unitNorm) || unitNorm.includes(n))
          )
        })
      if (foundUnit) {
        matchedMilitaryUnitId = foundUnit.id
        matchedMilitaryUnitName = foundUnit.name
      }
    }

    // 5) 소속 정당(PoliticalParty) 매칭
    let matchedPartyId: string | null = null
    let matchedPartyName: string | null = null
    if (params.partyHint && candidateParties.length > 0) {
      const partyNorm = normalizeLookupName(params.partyHint)
      const foundParty =
        candidateParties.find((pt) =>
          [pt.name, pt.shortName ?? '', pt.localName ?? '']
            .map(normalizeLookupName)
            .includes(partyNorm),
        ) ??
        candidateParties.find((pt) => {
          const n = normalizeLookupName(pt.name)
          return (
            partyNorm.length >= 2 &&
            n.length >= 2 &&
            (n.includes(partyNorm) || partyNorm.includes(n))
          )
        })
      if (foundParty) {
        matchedPartyId = foundParty.id
        matchedPartyName = foundParty.name
      }
    }
    /*
     * 정당은 국가가 바뀌어도 이어진다 — 영국 보수당이 1801~1922 연합왕국에 등록돼 있으면 1940년 '영국' 범위에선 안 보인다.
     * 범위 안에서 못 찾았으면 이름이 정확히 같은 정당이 DB 전체에 하나뿐일 때만 그것으로 잇는다.
     */
    if (
      !matchedPartyId &&
      params.partyHint &&
      this.prisma.politicalParty?.findMany
    ) {
      const exactParties = await this.prisma.politicalParty
        .findMany({
          where: {
            OR: [
              { name: params.partyHint },
              { shortName: params.partyHint },
              { localName: params.partyHint },
            ],
          },
          select: { id: true, name: true },
          take: 2,
        })
        .catch(() => [] as Array<{ id: string; name: string }>)
      if (exactParties.length === 1) {
        matchedPartyId = exactParties[0].id
        matchedPartyName = exactParties[0].name
      }
    }

    // 6) 소속 의회 원(Chamber) 매칭
    let matchedChamberId: string | null = null
    let matchedChamberName: string | null = null
    if (candidateChambers.length > 0) {
      const chamberTarget = params.chamberHint || params.positionTitle
      const chNorm = normalizeLookupName(chamberTarget)
      const wantUpper = /상원|참의원|귀족원|원로원/.test(chamberTarget)
      const wantLower = /하원|중의원|서민원|대의원|민의원/.test(chamberTarget)
      const foundChamber =
        candidateChambers.find((ch) =>
          [ch.name, ch.shortName ?? '', ch.localName ?? '']
            .map(normalizeLookupName)
            .includes(chNorm),
        ) ??
        (wantUpper
          ? candidateChambers.find((ch) => ch.role === 'UPPER')
          : wantLower
            ? candidateChambers.find((ch) => ch.role === 'LOWER')
            : candidateChambers.length === 1
              ? candidateChambers[0]
              : undefined)
      if (foundChamber) {
        matchedChamberId = foundChamber.id
        matchedChamberName = foundChamber.name
      }
    }

    // 7) 소속 내각(Cabinet) 매칭 (수반·군주는 제외)
    let matchedCabinetId: string | null = null
    let matchedCabinetName: string | null = null
    if (params.cabinetHint && candidateCabinets.length > 0) {
      const cabNorm = normalizeLookupName(params.cabinetHint)
      const foundCab = candidateCabinets.find((cab) => {
        const n = normalizeLookupName(cab.name ?? '')
        if (!n) return false
        return n === cabNorm || n.includes(cabNorm) || cabNorm.includes(n)
      })
      if (foundCab) {
        matchedCabinetId = foundCab.id
        matchedCabinetName = foundCab.name ?? null
      }
    } else if (
      params.signedStartYear != null &&
      params.signedStartYear >= 1000 &&
      candidateCabinets.length > 0
    ) {
      // 시작 연도와 정확히 겹치는 단일 내각이 있을 때만 보수적으로 매칭
      const overlapping = candidateCabinets.filter((cab) => {
        const sy =
          cab.startYear != null
            ? (cab.startEra === 'BC' ? -1 : 1) * cab.startYear
            : null
        const ey =
          cab.endYear != null
            ? (cab.endEra === 'BC' ? -1 : 1) * cab.endYear
            : 9999
        return (
          sy != null &&
          sy <= params.signedStartYear! &&
          params.signedStartYear! <= ey
        )
      })
      if (overlapping.length === 1) {
        matchedCabinetId = overlapping[0].id
        matchedCabinetName = overlapping[0].name ?? null
      }
    }

    // 8) 즉위·취임 사건(Event) 매칭
    let matchedAccessionEvent: TenureFormAssistEventDto | null = null
    if (params.accessionEventHint && candidateEvents.length > 0) {
      const evNorm = normalizeLookupName(params.accessionEventHint)
      const scoredEvents = candidateEvents
        .map((ev) => {
          const titleNorm = normalizeLookupName(ev.title)
          let score = 0
          if (titleNorm === evNorm) score = 100
          else if (
            evNorm.length >= 3 &&
            (titleNorm.includes(evNorm) || evNorm.includes(titleNorm))
          ) {
            score = 75
          }
          if (score === 0) return null
          if (params.signedStartYear != null && ev.startDate) {
            const evYear =
              (ev.startEra === 'BC' ? -1 : 1) * ev.startDate.getUTCFullYear()
            const diff = Math.abs(evYear - params.signedStartYear)
            if (diff > 5) return null
            if (diff <= 1) score += 20
          }
          return { ev, score }
        })
        .filter(
          (
            row,
          ): row is { ev: (typeof candidateEvents)[number]; score: number } =>
            row !== null,
        )
        .sort((a, b) => b.score - a.score)
      if (scoredEvents[0]) {
        matchedAccessionEvent = {
          id: scoredEvents[0].ev.id,
          title: scoredEvents[0].ev.title,
        }
      }
    }

    return {
      matchedCountryId: resolvedCountryId,
      matchedHistoricalCountryId: resolvedHistoricalCountryId,
      matchedCountryName: polityMatched.countryName,
      matchedPositionDefinition,
      matchedDepartmentId,
      matchedDepartmentName,
      matchedMilitaryUnitId,
      matchedMilitaryUnitName,
      matchedPartyId,
      matchedPartyName,
      matchedChamberId,
      matchedChamberName,
      matchedCabinetId,
      matchedCabinetName,
      matchedAccessionEvent,
      overriddenAiPolityName,
      matchedDefinitionIsDepartmentBound: Boolean(
        defLinkedDeptId && matchedDepartmentId === defLinkedDeptId,
      ),
    }
  }

  /**
   * 조약 등록·수정 모달 전용 AI 초안 채우기 도우미
   */
  async assistTreatyForm(
    dto: TreatyFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<TreatyFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '조약명이나 참고할 설명·조문 원문을 입력해 주세요.',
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

    const schema: Record<string, unknown> = {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        alias: { type: 'STRING', nullable: true },
        treatyType: { type: 'STRING' },
        location: { type: 'STRING', nullable: true },
        // 날짜는 문자열 하나('1648-10-24'·'1648-10'·'1648') — 정수 연·월·일 칸은 연도에서 숫자가 폭주한다
        signEra: { type: 'STRING', nullable: true },
        signDate: { type: 'STRING', nullable: true },
        effectiveEra: { type: 'STRING', nullable: true },
        effectiveDate: { type: 'STRING', nullable: true },
        expiryEra: { type: 'STRING', nullable: true },
        expiryDate: { type: 'STRING', nullable: true },
        violationEra: { type: 'STRING', nullable: true },
        violationDate: { type: 'STRING', nullable: true },
        violationReason: { type: 'STRING', nullable: true },
        summary: { type: 'STRING' },
        parties: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              countryName: { type: 'STRING' },
              participationType: { type: 'STRING', nullable: true },
              role: { type: 'STRING', nullable: true },
              note: { type: 'STRING', nullable: true },
            },
            required: ['countryName', 'participationType', 'role', 'note'],
          },
        },
        relatedEventHints: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              linkType: { type: 'STRING', nullable: true },
            },
            required: ['title', 'linkType'],
          },
        },
      },
      // 모르면 null로라도 모두 출력하게 — 선택 칸은 모델이 통째로 빼먹는다
      required: [
        'name',
        'alias',
        'treatyType',
        'location',
        'signEra',
        'signDate',
        'effectiveEra',
        'effectiveDate',
        'expiryEra',
        'expiryDate',
        'violationEra',
        'violationDate',
        'violationReason',
        'summary',
        'parties',
        'relatedEventHints',
      ],
    }

    let modelName = 'papyrus-treaty-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: Record<string, unknown> | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')
      const systemInstruction = [
        '당신은 외교사·국제법 아카이브 플랫폼 Papyrus의 조약 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 조약명, 한 줄 설명, 또는 사료/조문 원문을 분석하여 조약 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '사용자가 조약명만 단독으로 입력한 경우(예: "베스트팔렌 조약", "피레네 조약", "난징 조약", "카를로비츠 조약")에도 검증된 외교사 지식을 활용하여 체결일·발효일·장소·체결 당사국·핵심 약정 요지·관련 전쟁/사건명을 풍부하게 채우십시오.',
        '필수 규칙:',
        '1. treatyType은 반드시 다음 중 하나만 선택: PEACE(강화·평화), ALLIANCE(동맹·상호방위), NON_AGGRESSION(불가침·중립), TRADE(통상·수호·경제), TERRITORIAL(영토 할양·병합), BORDER(국경 획정), FRIENDSHIP(우호·친선), DISARMAMENT(군축·비확산), MULTILATERAL(다자 협약·헌장), SECRET(비밀 협약·밀약), OTHER.',
        '2. 날짜(signDate 체결·effectiveDate 발효·expiryDate 만료·violationDate 파기)는 "YYYY-MM-DD" 문자열로(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 확인된 단위까지만 적고 미상이면 null, 기원은 같은 접두의 Era 칸(signEra 등)에 "AD" 또는 "BC"로 적으십시오. 파기·위반·폐기된 조약일 때만 violationDate와 violationReason을 채우고, violationReason에는 누가 어떤 이유와 행동으로 조약을 깨뜨렸고 그 결과가 무엇이었는지를 2~3문장(120~250자)으로 쓰십시오.',
        '3. parties에는 서명·체결 당사국 2~8개를 당대 역사국가명 우선(예: 스페인 제국, 프랑스 왕국, 신성 로마 제국, 오스만 제국, 청나라, 대영제국, 조선; 현대면 대한민국, 미국 등)으로 넣고, 양자 조약이면 participationType="BILATERAL_PARTY", 다자 조약이면 "SIGNATORY"(기탁국이면 "DEPOSITARY"), role에는 전권대표·입장 요약(예: "승전국 · 알자스 영유권 확보", "패전국 · 영토 할양")을 35자 이내로, note에는 그 당사국이 얻거나 잃은 것·서명한 전권대표·비준 여부를 1~2문장(40~120자)으로 적으십시오(확실하지 않으면 null).',
        '4. summary는 백과사전 문체로 4~6문장, 최소 300자(300~500자)로 쓰십시오 — 체결 배경(어떤 전쟁·분쟁을 매듭지었는지), 핵심 약정 조항(영토·배상·통상·군사 제한 등 구체적으로), 당사국별 득실, 역사적 의의·영향을 차례로 담고, 확실하지 않은 수치는 추측하지 마십시오.',
        '5. relatedEventHints에는 체결 배경 전쟁·강화회의·파기 사건 1~3개를 linkType(SIGNING, BACKGROUND, RATIFICATION, VIOLATION, EXPIRY 중 하나)과 함께 적으십시오.',
        '6. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null(배열은 빈 배열)로 두십시오.',
      ].join('\n')

      const userPrompt = [
        dto.currentName ? `현재 입력된 조약명: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 조약(검증된 외교사 지식을 적극 활용하여 전체 JSON을 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: schema,
          primaryTimeoutMs: 45_000,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<Record<string, unknown>>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistTreatyForm] Gemini 호출 실패: ${errorDetail}`)
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    }

    const cleanStr = (val: unknown, maxLen = 300): string | null => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed ? trimmed.slice(0, maxLen) : null
    }

    const VALID_TREATY_TYPES = new Set<TreatyFormAssistResponseDto['treatyType']>([
      'PEACE',
      'ALLIANCE',
      'NON_AGGRESSION',
      'TRADE',
      'TERRITORIAL',
      'BORDER',
      'FRIENDSHIP',
      'DISARMAMENT',
      'MULTILATERAL',
      'SECRET',
      'OTHER',
    ])
    // 모델은 양자 당사국·기탁국·가입국처럼 더 잘게 답한다. 저장하는 값은 DB 열거형뿐이라 여기서 바꿔 담는다
    // (예전엔 AI 어휘를 그대로 돌려줘 초안을 그대로 저장하면 거절됐다)
    const PARTICIPATION_FROM_AI: Record<
      string,
      TreatyFormAssistPartyDto['participationType']
    > = {
      BILATERAL_PARTY: 'SIGNATORY',
      DEPOSITARY: 'SIGNATORY',
      SIGNATORY: 'SIGNATORY',
      ACCEDING: 'RATIFIER',
      RATIFIER: 'RATIFIER',
      GUARANTOR: 'GUARANTOR',
      MEDIATOR: 'MEDIATOR',
      OBSERVER: 'OBSERVER',
    }
    const EVENT_LINK_FROM_AI: Record<
      string,
      TreatyFormAssistEventLinkDto['linkType']
    > = {
      SIGNING: 'SIGNING',
      RATIFICATION: 'RATIFICATION',
      VIOLATION: 'VIOLATION',
      BACKGROUND: 'RELATED',
      EXPIRY: 'RELATED',
      RELATED: 'RELATED',
    }

    const name =
      cleanStr(rawJson?.name, 160) ??
      cleanStr(dto.currentName, 160) ??
      parsedDoc.documentTitle
    const alias = cleanStr(rawJson?.alias, 160)
    const rawType = String(rawJson?.treatyType ?? '')
      .trim()
      .toUpperCase() as TreatyFormAssistResponseDto['treatyType']
    const treatyType: TreatyFormAssistResponseDto['treatyType'] =
      VALID_TREATY_TYPES.has(rawType) ? rawType : 'PEACE'
    const location = cleanStr(rawJson?.location, 160)

    /** 'YYYY-MM-DD' 문자열(없으면 예전 정수 칸) → ISO 날짜 */
    const buildTreatyDate = (prefix: string, eraFallback?: unknown) => {
      const parts = parseDateField(
        rawJson?.[`${prefix}Era`] ?? eraFallback,
        rawJson?.[`${prefix}Date`],
        {
          year: rawJson?.[`${prefix}Year`],
          month: rawJson?.[`${prefix}Month`],
          day: rawJson?.[`${prefix}Day`],
        },
      )
      return buildIsoFromParts(parts.era, parts.year, parts.month, parts.day)
    }
    const signBuilt = buildTreatyDate('sign')
    const effectiveBuilt = buildTreatyDate('effective', rawJson?.signEra)
    const expiryBuilt = buildTreatyDate('expiry')
    const violationBuilt = buildTreatyDate('violation')

    const violationReason = violationBuilt.date
      ? cleanStr(rawJson?.violationReason, 500)
      : null
    const summary =
      cleanStr(rawJson?.summary, 1500) ?? `${name}의 주요 약정 요약입니다.`

    const rawParties = Array.isArray(rawJson?.parties)
      ? (rawJson.parties as Array<Record<string, unknown>>)
      : []
    const rawEvents = Array.isArray(rawJson?.relatedEventHints)
      ? (rawJson.relatedEventHints as Array<Record<string, unknown>>)
      : []

    const eventTokens = extractSearchTokens([
      name,
      ...rawEvents.map((ev) => (typeof ev.title === 'string' ? ev.title : '')),
    ])

    const [polityRefs, candidateEvents] = await Promise.all([
      this.getPolityReferenceLists(actorAccountId),
      eventTokens.length > 0
        ? this.prisma.event.findMany({
            where: {
              createdById: actorAccountId,
              deletedAt: null,
              OR: eventTokens.flatMap((tok) => [
                { title: { contains: tok } },
                { subtitle: { contains: tok } },
              ]),
            },
            select: {
              id: true,
              title: true,
              startEra: true,
              startYear: true,
              startDate: true,
            },
            take: 50,
          })
        : Promise.resolve([]),
    ])

    const parties: TreatyFormAssistPartyDto[] = []
    const unmatchedPartyNames: string[] = []
    const seenPartyKeys = new Set<string>()
    const defaultParticipation: TreatyFormAssistPartyDto['participationType'] =
      'SIGNATORY'

    for (const rp of rawParties.slice(0, 8)) {
      const cName = cleanStr(rp.countryName, 100)
      if (!cName) continue
      const matched = this.matchSinglePolity(
        cName,
        signBuilt.signedYear,
        signBuilt.signedYear,
        polityRefs.modern,
        polityRefs.historical,
      )
      if (!matched.countryId && !matched.historicalCountryId) {
        unmatchedPartyNames.push(cName)
        continue
      }
      const key = matched.historicalCountryId
        ? `h:${matched.historicalCountryId}`
        : `m:${matched.countryId}`
      if (seenPartyKeys.has(key)) continue
      seenPartyKeys.add(key)
      const pTypeRaw = String(rp.participationType ?? '')
        .trim()
        .toUpperCase()
      parties.push({
        countryId: matched.countryId,
        historicalCountryId: matched.historicalCountryId,
        countryName: matched.countryName ?? cName,
        isHistorical: Boolean(matched.historicalCountryId),
        participationType: PARTICIPATION_FROM_AI[pTypeRaw] ?? defaultParticipation,
        role: cleanStr(rp.role, 120),
        note: cleanStr(rp.note, 200),
      })
    }

    const relatedEvents: TreatyFormAssistEventLinkDto[] = []
    const seenEventIds = new Set<string>()
    for (const re of rawEvents.slice(0, 4)) {
      const evHint = cleanStr(re.title, 120)
      if (!evHint) continue
      const hNorm = normalizeLookupName(evHint)
      const found = candidateEvents.find((ev) => {
        if (seenEventIds.has(ev.id)) return false
        const tNorm = normalizeLookupName(ev.title)
        return (
          tNorm === hNorm ||
          (hNorm.length >= 3 && (tNorm.includes(hNorm) || hNorm.includes(tNorm)))
        )
      })
      if (!found) continue
      seenEventIds.add(found.id)
      const evYear =
        found.startYear ??
        (found.startDate ? found.startDate.getUTCFullYear() : null)
      const yearLabel =
        evYear != null
          ? `${found.startEra === 'BC' ? '기원전 ' : ''}${evYear}년`
          : ''
      const lTypeRaw = String(re.linkType ?? 'SIGNING')
        .trim()
        .toUpperCase()
      relatedEvents.push({
        eventId: found.id,
        title: found.title,
        yearLabel,
        linkType: EVENT_LINK_FROM_AI[lTypeRaw] ?? 'SIGNING',
        note: null,
      })
    }

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)
    if (unmatchedPartyNames.length > 0) {
      diagnostics.push(
        `DB 미매칭 당사국 후보: ${unmatchedPartyNames.join(', ')}`,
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
        ? `[조약 등록 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[조약 등록 도우미] ${name} · 당사국 ${parties.length}개국`,
    })

    return {
      name,
      alias,
      treatyType,
      location,
      signDate: signBuilt.date,
      effectiveDate: effectiveBuilt.date,
      expiryDate: expiryBuilt.date,
      violationDate: violationBuilt.date,
      violationReason,
      summary,
      parties,
      relatedEvents,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }

  /**
   * 역사적 국가 등록·수정 모달 전용 AI 초안 채우기 도우미
   */
  async assistHistoricalCountryForm(
    dto: HistoricalCountryFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<HistoricalCountryFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '역사국가 명칭이나 참고할 설명을 입력해 주세요.',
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

    const schema: Record<string, unknown> = {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        enName: { type: 'STRING', nullable: true },
        stateType: { type: 'STRING' },
        entityKind: { type: 'STRING', nullable: true },
        // 날짜는 문자열 하나('918-07-25'·'918-07'·'918') — 정수 연·월·일 칸은 연도에서 숫자가 폭주한다
        startEra: { type: 'STRING', nullable: true },
        startDate: { type: 'STRING', nullable: true },
        isOngoing: { type: 'BOOLEAN' },
        endEra: { type: 'STRING', nullable: true },
        endDate: { type: 'STRING', nullable: true },
        nameOrigin: { type: 'STRING', nullable: true },
        description: { type: 'STRING', nullable: true },
        history: { type: 'STRING', nullable: true },
        modernCountryNames: { type: 'ARRAY', items: { type: 'STRING' } },
        successorHistoricalCountryNames: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
        transitionEventType: { type: 'STRING', nullable: true },
        transitionScope: { type: 'STRING', nullable: true },
        // 상위국(종주국) — 이 나라가 '안에' 들어 있던 나라. 후신(뒤를 이은 나라)과 다르다
        suzerainHistoricalCountryName: { type: 'STRING', nullable: true },
        suzerainRole: { type: 'STRING', nullable: true },
      },
      // 모르면 null로라도 모두 출력하게 — 선택 칸은 모델이 통째로 빼먹는다
      required: [
        'name',
        'enName',
        'stateType',
        'entityKind',
        'startEra',
        'startDate',
        'isOngoing',
        'endEra',
        'endDate',
        'nameOrigin',
        'description',
        'history',
        'modernCountryNames',
        'successorHistoricalCountryNames',
        'transitionEventType',
        'transitionScope',
        'suzerainHistoricalCountryName',
        'suzerainRole',
      ],
    }

    let modelName = 'papyrus-hist-country-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: Record<string, unknown> | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')
      const systemInstruction = [
        '당신은 세계사·정치체제 아카이브 플랫폼 Papyrus의 역사적 국가 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 역사적 국가/정권/유목제국 명칭이나 사료 설명을 바탕으로 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. stateType은 반드시 다음 중 하나만 선택: EMPIRE(제국), KINGDOM(왕국), DYNASTY(왕조), PRINCIPALITY(공국), ELECTORATE(선제후국), MARGRAVIATE(변경백령), CALIPHATE(칼리프국), SULTANATE(술탄국), PERSONAL_UNION(동군연합), REPUBLIC(공화국), FEDERATION(연방), CONFEDERATION(연합), CITY_STATE(도시국가), THEOCRACY(신정국가), SHOGUNATE(막부), HEREDITARY(세습정치체), KHANATE(칸국·카간국), NOMADIC_EMPIRE(유목제국), TRIBAL_STATE(부족국가/연맹), OTHER.',
        '2. entityKind는 주권 국가이면 "STATE", 막부·군정처럼 정권 단위면 "REGIME", 시대 구분이면 "PERIOD", 이동기 부족·민족 집단이면 "PEOPLE" 중 하나를 선택하십시오.',
        '3. 건국·성립 시점은 startDate, 멸망·해체 시점은 endDate에 "YYYY-MM-DD" 문자열로(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 확실한 단위까지만 적고, 기원은 startEra/endEra에 "AD" 또는 "BC"로 적으십시오. 현존 정체이면 isOngoing: true, endDate: null로 두십시오.',
        '4. enName에는 학술 영문 표기(예: Khazar Khaganate, Kingdom of Castile, Joseon)를 적으십시오. 아래 서술은 모두 객관적 백과사전 문체로, 구체적 연도·인물·지명을 들어 쓰고 확실하지 않은 사실은 지어내지 마십시오. nameOrigin(국호 유래)은 국호의 어원·뜻과 그 이름이 붙은 경위를 2~3문장(80~200자)으로. description(개요)은 정체의 성격, 수도, 최대 영역, 통치 구조, 주민·언어·종교, 경제 기반을 4~6문장, 최소 300자(300~500자)로. history(역사)는 건국 배경 → 성장과 전성기 → 주요 전쟁·사건 → 쇠퇴와 멸망 → 역사적 유산을 시간 순서대로 6~10문장, 최소 600자(600~1000자)로 쓰십시오.',
        '5. modernCountryNames에는 이 역사국가의 핵심 영역에 해당하는 오늘날의 현대 국가 한국어 명칭 1~4개(예: ["러시아", "우크라이나"], ["스페인"], ["대한민국"], ["튀르키예"])를 적고, 직접 계승한 후임 역사국가가 명확하면 successorHistoricalCountryNames(예: ["고려"], ["스페인 왕국 (부르봉)"])와 transitionEventType(SUCCESSION, CONQUEST, UNIFICATION, UNION, SPLIT, DISSOLVED, TREATY 중 하나)을 적으십시오.',
        '6. transitionScope는 후임이 있을 때만: 주권 단위가 바뀌면 "STATE_SUCCESSION"(신라→고려, 정복·통일·분열), 같은 나라 안에서 정권·시대만 바뀌면 "REGIME_CHANGE"(무로마치 막부→에도 막부). 후임이 없으면 null.',
        '7. [상위국과 후신을 구분] 이 정체가 존속 내내 다른 나라 안의 공작령·제후국·속국·보호국·식민지·연방 구성국이었다면 그 상위국을 suzerainHistoricalCountryName에, 관계를 suzerainRole(VASSAL_STATE 속국·제후국·공작령, PROTECTORATE 보호국, COLONY 식민지, DOMINION 자치령, CONFEDERATION_MEMBER 연방·연합 구성국, FOEDERATUS 동맹부족, PARTITION 분국 — 한 왕국을 왕가 상속으로 나눠 다스린 하위 왕국(프랑크 왕국의 아우스트라시아·네우스트리아·아키텐 분국), OTHER 중 하나)에 적으십시오. 그런 상위국이 없으면 둘 다 null.',
        '8. 후신(successorHistoricalCountryNames)은 "이 나라가 끝난 뒤 그 주권·영역을 이어받은 별개의 나라"만입니다. 상위국 안의 공작령·속국이 공작위 소멸·직할 편입으로 끝났다면 그것은 멸망 후 계승이 아니므로 상위국을 후신에 넣지 말고 successorHistoricalCountryNames는 빈 배열로 두십시오(예: 튀링겐 공국(631~719)의 상위국은 프랑크 왕국이며 후신이 아니다). 반대로 독립국이 외부 세력에 정복·병합된 경우(예: 프리슬란트 왕국 → 프랑크 왕국, CONQUEST)는 후신으로 적습니다.',
        '9. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null(배열은 빈 배열)로 두십시오.',
      ].join('\n')

      const userPrompt = [
        dto.currentName ? `현재 입력된 국가명: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 역사적 국가(검증된 세계사 지식을 적극 활용하여 전체 JSON을 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: schema,
          primaryTimeoutMs: 45_000,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<Record<string, unknown>>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(
          `[assistHistoricalCountryForm] Gemini 호출 실패: ${errorDetail}`,
        )
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    }

    const cleanStr = (val: unknown, maxLen = 300): string | null => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed ? trimmed.slice(0, maxLen) : null
    }

    const VALID_STATE_TYPES = new Set([
      'EMPIRE',
      'KINGDOM',
      'DYNASTY',
      'PRINCIPALITY',
      'ELECTORATE',
      'MARGRAVIATE',
      'CALIPHATE',
      'SULTANATE',
      'PERSONAL_UNION',
      'REPUBLIC',
      'FEDERATION',
      'CONFEDERATION',
      'CITY_STATE',
      'THEOCRACY',
      'SHOGUNATE',
      'HEREDITARY',
      'KHANATE',
      'NOMADIC_EMPIRE',
      'TRIBAL_STATE',
      'OTHER',
    ])
    const VALID_ENTITY_KINDS = new Set(['STATE', 'REGIME', 'PERIOD', 'PEOPLE'])
    const VALID_SUZERAIN_ROLES = new Set([
      'VASSAL_STATE',
      'PROTECTORATE',
      'COLONY',
      'DOMINION',
      'CONFEDERATION_MEMBER',
      'FOEDERATUS',
      'PARTITION',
      'OTHER',
    ])
    const VALID_TRANSITIONS = new Set<
      HistoricalCountryFormAssistResponseDto['transitionEventType']
    >([
      'FOUNDED',
      'CONQUEST',
      'TREATY',
      'INDEPENDENCE',
      'UNIFICATION',
      'UNION',
      'DISSOLVED',
      'SUCCESSION',
      'SECULARIZATION',
      'SPLIT',
      'OTHER',
    ])

    const name =
      cleanStr(rawJson?.name, 100) ??
      cleanStr(dto.currentName, 100) ??
      parsedDoc.documentTitle
    const enName = cleanStr(rawJson?.enName, 140)
    const rawStateType = String(rawJson?.stateType ?? '')
      .trim()
      .toUpperCase()
    const stateType = VALID_STATE_TYPES.has(rawStateType)
      ? rawStateType
      : /제국/.test(name)
        ? 'EMPIRE'
        : /카간국|칸국/.test(name)
          ? 'KHANATE'
          : /공국/.test(name)
            ? 'PRINCIPALITY'
            : /공화국/.test(name)
              ? 'REPUBLIC'
              : /막부/.test(name)
                ? 'SHOGUNATE'
                : 'KINGDOM'

    const rawKind = String(rawJson?.entityKind ?? '')
      .trim()
      .toUpperCase()
    const entityKind = VALID_ENTITY_KINDS.has(rawKind)
      ? (rawKind as 'STATE' | 'REGIME' | 'PERIOD' | 'PEOPLE')
      : 'STATE'

    const toDateStruct = (
      eraRaw: unknown,
      yRaw: unknown,
      mRaw: unknown,
      dRaw: unknown,
    ) => {
      const era: 'BC' | 'AD' =
        String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
      const year =
        typeof yRaw === 'number' && yRaw >= 1 && yRaw <= 9999
          ? Math.trunc(yRaw)
          : null
      const month =
        year != null && typeof mRaw === 'number' && mRaw >= 1 && mRaw <= 12
          ? Math.trunc(mRaw)
          : null
      const day =
        month != null && typeof dRaw === 'number' && dRaw >= 1 && dRaw <= 31
          ? Math.trunc(dRaw)
          : null
      return { era, year, month, day }
    }

    // 'YYYY-MM-DD' 문자열(없으면 예전 정수 칸)을 연·월·일로 풀어 기존 검증에 넘긴다
    const startPieces = parseDateField(rawJson?.startEra, rawJson?.startDate, {
      year: rawJson?.startYear,
      month: rawJson?.startMonth,
      day: rawJson?.startDay,
    })
    const endPieces = parseDateField(rawJson?.endEra, rawJson?.endDate, {
      year: rawJson?.endYear,
      month: rawJson?.endMonth,
      day: rawJson?.endDay,
    })
    const start = toDateStruct(
      startPieces.era,
      startPieces.year,
      startPieces.month,
      startPieces.day,
    )
    const isOngoing = Boolean(rawJson?.isOngoing)
    let end = isOngoing
      ? { era: 'AD' as const, year: null, month: null, day: null }
      : toDateStruct(
          endPieces.era,
          endPieces.year,
          endPieces.month,
          endPieces.day,
        )

    if (start.year != null && end.year != null) {
      const sSigned = start.era === 'BC' ? -start.year : start.year
      const eSigned = end.era === 'BC' ? -end.year : end.year
      if (eSigned < sSigned) {
        end = { era: 'AD', year: null, month: null, day: null }
      }
    }

    const polityRefs = await this.getPolityReferenceLists(actorAccountId)
    const rawModNames = Array.isArray(rawJson?.modernCountryNames)
      ? rawJson.modernCountryNames
      : []
    const matchedModernCountries: Array<{ id: string; name: string }> = []
    const seenModIds = new Set<string>()
    for (const mRaw of rawModNames.slice(0, 5)) {
      const mText = cleanStr(mRaw, 80)
      if (!mText) continue
      const mNorm = normalizeLookupName(mText)
      const searchTerms = [mNorm, ...(COUNTRY_SYNONYM_FALLBACKS[mNorm] ?? [])]
      const foundMod =
        polityRefs.modern.find((mod) => {
          const n1 = normalizeLookupName(mod.name)
          const n2 = mod.fullName ? normalizeLookupName(mod.fullName) : ''
          return searchTerms.some((t) => n1 === t || n2 === t)
        }) ??
        polityRefs.modern.find((mod) => {
          const n1 = normalizeLookupName(mod.name)
          return searchTerms.some(
            (t) => t.length >= 2 && (n1.includes(t) || t.includes(n1)),
          )
        })
      if (foundMod && !seenModIds.has(foundMod.id)) {
        seenModIds.add(foundMod.id)
        matchedModernCountries.push({ id: foundMod.id, name: foundMod.name })
      }
    }

    const selfNorm = normalizeLookupName(name)
    const rawSuccNames = Array.isArray(rawJson?.successorHistoricalCountryNames)
      ? rawJson.successorHistoricalCountryNames
      : []
    const matchedSuccessorHistoricalCountries: Array<{
      id: string
      name: string
    }> = []
    const seenHistIds = new Set<string>()
    for (const sRaw of rawSuccNames.slice(0, 3)) {
      const sText = cleanStr(sRaw, 100)
      if (!sText) continue
      const sNorm = normalizeLookupName(sText)
      if (!sNorm || sNorm === selfNorm) continue
      const foundHist = polityRefs.historical.find(
        (hc) => normalizeLookupName(hc.name) === sNorm,
      )
      if (foundHist && !seenHistIds.has(foundHist.id)) {
        seenHistIds.add(foundHist.id)
        matchedSuccessorHistoricalCountries.push({
          id: foundHist.id,
          name: foundHist.name,
        })
      }
    }

    // 상위국(종주국) — 등록된 역사 국가와 이름이 정확히 맞을 때만 연결
    const suzerainText = cleanStr(rawJson?.suzerainHistoricalCountryName, 100)
    const suzerainNorm = suzerainText ? normalizeLookupName(suzerainText) : ''
    const suzerainHit =
      suzerainNorm && suzerainNorm !== selfNorm
        ? polityRefs.historical.find(
            (hc) => normalizeLookupName(hc.name) === suzerainNorm,
          )
        : undefined
    const matchedSuzerainHistoricalCountry = suzerainHit
      ? { id: suzerainHit.id, name: suzerainHit.name }
      : null
    const rawSuzerainRole = String(rawJson?.suzerainRole ?? '')
      .trim()
      .toUpperCase()
    const suzerainRole: HistoricalCountryFormAssistResponseDto['suzerainRole'] =
      matchedSuzerainHistoricalCountry
        ? VALID_SUZERAIN_ROLES.has(rawSuzerainRole)
          ? (rawSuzerainRole as NonNullable<
              HistoricalCountryFormAssistResponseDto['suzerainRole']
            >)
          : 'VASSAL_STATE'
        : null
    // 상위국은 '뒤를 이은 나라'가 아니다 — 모델이 같은 나라를 후신에도 넣었으면 후신에서 뺀다
    // (튀링겐 공국 → 프랑크 왕국 '멸망' 같은 잘못된 계승이 그렇게 생겼다)
    if (matchedSuzerainHistoricalCountry) {
      const suzerainIndex = matchedSuccessorHistoricalCountries.findIndex(
        (hc) => hc.id === matchedSuzerainHistoricalCountry.id,
      )
      if (suzerainIndex >= 0) {
        matchedSuccessorHistoricalCountries.splice(suzerainIndex, 1)
      }
    }

    const rawTrans = String(rawJson?.transitionEventType ?? 'SUCCESSION')
      .trim()
      .toUpperCase() as HistoricalCountryFormAssistResponseDto['transitionEventType']
    const transitionEventType = VALID_TRANSITIONS.has(rawTrans)
      ? rawTrans
      : 'SUCCESSION'
    const rawScope = String(rawJson?.transitionScope ?? '').trim().toUpperCase()
    const transitionScope: HistoricalCountryFormAssistResponseDto['transitionScope'] =
      matchedSuccessorHistoricalCountries.length > 0 &&
      (rawScope === 'STATE_SUCCESSION' || rawScope === 'REGIME_CHANGE')
        ? rawScope
        : null

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)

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
        ? `[역사국가 등록 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[역사국가 등록 도우미] ${name} (${stateType}) · 현대국가 ${matchedModernCountries.length}개 연결`,
    })

    return {
      name,
      enName,
      stateType,
      entityKind,
      start,
      end,
      isOngoing,
      nameOrigin: cleanStr(rawJson?.nameOrigin, 500),
      description: cleanStr(rawJson?.description, 1500),
      history: cleanStr(rawJson?.history, 2000),
      matchedModernCountries,
      matchedSuccessorHistoricalCountries,
      transitionEventType,
      transitionScope,
      matchedSuzerainHistoricalCountry,
      suzerainRole,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }

  /**
   * 가문·왕조 등록·수정 모달 전용 AI 초안 채우기 도우미
   */
  async assistDynastyForm(
    dto: DynastyFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<DynastyFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException(
        '가문·왕조 명칭이나 참고할 설명을 입력해 주세요.',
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

    const schema: Record<string, unknown> = {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        description: { type: 'STRING' },
        // 날짜는 문자열 하나('1613-02-21'·'1613-02'·'1613') — 정수 연·월·일 칸은 연도에서 숫자가 폭주한다
        startEra: { type: 'STRING', nullable: true },
        startDate: { type: 'STRING', nullable: true },
        isOngoing: { type: 'BOOLEAN' },
        endEra: { type: 'STRING', nullable: true },
        endDate: { type: 'STRING', nullable: true },
        startReason: { type: 'STRING', nullable: true },
        endReason: { type: 'STRING', nullable: true },
        originPlace: { type: 'STRING', nullable: true },
        founderText: { type: 'STRING', nullable: true },
        motto: { type: 'STRING', nullable: true },
      },
      required: [
        'name',
        'description',
        'startEra',
        'startDate',
        'isOngoing',
        'endEra',
        'endDate',
        'startReason',
        'endReason',
        'originPlace',
        'founderText',
        'motto',
      ],
    }

    let modelName = 'papyrus-dynasty-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: Record<string, unknown> | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')
      const systemInstruction = [
        '당신은 세계 왕실·귀족·씨족 계보 아카이브 Papyrus의 가문(Dynasty) 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 가문·왕조·성씨 본관 명칭이나 사료 설명을 바탕으로 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. name에는 표준 한국어 가문·왕조 명칭(예: 합스부르크 가문, 쾨프륄뤼 가문, 카페 왕조, 오스만 왕조, 전주 이씨, 도쿠가와 가문)을 적으십시오.',
        '2. 성립 시점은 startDate, 단절 시점은 endDate에 "YYYY-MM-DD" 문자열로(월·일을 모르면 "YYYY-MM" 또는 "YYYY") 확인된 단위까지만 적고, 기원은 startEra/endEra에 "AD" 또는 "BC"로 적으십시오. 현재까지 후손·가계가 존속 중이면 isOngoing: true 및 endDate: null로 두십시오.',
        '3. startReason(성립 경위)에는 누가 언제 어떤 계기로 가문·왕조를 일으켰는지, endReason(단절 경위, 존속 중이면 null)에는 언제 어떤 사건으로 가계·왕통이 끊겼는지를 각각 1~2문장, 60~180자로 적으십시오(예: "1613년 젬스키 소보르가 미하일 로마노프를 차르로 선출하며 왕조가 시작되었다.").',
        '4. originPlace에는 발상지·본관(예: "스위스 아르가우주 합스부르크", "아나톨리아 메르지폰·쾨프뤼", "전라도 전주"), founderText에는 시조·창시자 이름(예: "라트보트", "쾨프륄뤼 메흐메트 파샤", "이한"), motto에는 공식 가훈·문장 표어가 실제로 전해질 때만(예: "A.E.I.O.U.", 없으면 null) 적으십시오.',
        '5. description은 백과사전 문체로 4~6문장, 최소 300자(300~500자)로 쓰십시오 — 기원과 발상지, 시조, 배출한 주요 군주·재상·인물(연도 포함), 분가와 통치 영역, 역사적 위상, 단절 경위 또는 현재 상황을 차례로 담고, 확실하지 않은 사실은 지어내지 마십시오.',
        '6. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null로 두십시오.',
      ].join('\n')

      const userPrompt = [
        dto.currentName ? `현재 입력된 가문명: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 가문·왕조(검증된 세계사·계보학 지식을 적극 활용하여 전체 JSON을 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: schema,
          primaryTimeoutMs: 45_000,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(
          cloudRes.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<Record<string, unknown>>(restored)
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudRes.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudRes.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(
          `[assistDynastyForm] Gemini 호출 실패: ${errorDetail}`,
        )
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    }

    const cleanStr = (val: unknown, maxLen = 300): string | null => {
      if (typeof val !== 'string') return null
      const trimmed = val.trim()
      return trimmed ? trimmed.slice(0, maxLen) : null
    }

    const toDateStruct = (
      eraRaw: unknown,
      yRaw: unknown,
      mRaw: unknown,
      dRaw: unknown,
    ) => {
      const era: 'BC' | 'AD' =
        String(eraRaw ?? 'AD').trim().toUpperCase() === 'BC' ? 'BC' : 'AD'
      const year =
        typeof yRaw === 'number' && yRaw >= 1 && yRaw <= 9999
          ? Math.trunc(yRaw)
          : null
      const month =
        year != null && typeof mRaw === 'number' && mRaw >= 1 && mRaw <= 12
          ? Math.trunc(mRaw)
          : null
      const day =
        month != null && typeof dRaw === 'number' && dRaw >= 1 && dRaw <= 31
          ? Math.trunc(dRaw)
          : null
      return { era, year, month, day }
    }

    const name =
      cleanStr(rawJson?.name, 100) ??
      cleanStr(dto.currentName, 100) ??
      parsedDoc.documentTitle
    const isOngoing = rawJson ? Boolean(rawJson.isOngoing) : true
    // 'YYYY-MM-DD' 문자열(없으면 예전 정수 칸)을 연·월·일로 풀어 기존 검증에 넘긴다
    const startPieces = parseDateField(rawJson?.startEra, rawJson?.startDate, {
      year: rawJson?.startYear,
      month: rawJson?.startMonth,
      day: rawJson?.startDay,
    })
    const endPieces = parseDateField(rawJson?.endEra, rawJson?.endDate, {
      year: rawJson?.endYear,
      month: rawJson?.endMonth,
      day: rawJson?.endDay,
    })
    const start = toDateStruct(
      startPieces.era,
      startPieces.year,
      startPieces.month,
      startPieces.day,
    )
    let end = isOngoing
      ? { era: 'AD' as const, year: null, month: null, day: null }
      : toDateStruct(
          endPieces.era,
          endPieces.year,
          endPieces.month,
          endPieces.day,
        )

    if (start.year != null && end.year != null) {
      const sSigned = start.era === 'BC' ? -start.year : start.year
      const eSigned = end.era === 'BC' ? -end.year : end.year
      if (eSigned < sSigned) {
        end = { era: 'AD', year: null, month: null, day: null }
      }
    }

    const description =
      cleanStr(rawJson?.description, 1500) ?? `${name}에 관한 가문 기록입니다.`

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)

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
        ? `[가문 등록 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[가문 등록 도우미] ${name} · 발상지:${cleanStr(rawJson?.originPlace, 40) ?? '미상'}`,
    })

    return {
      name,
      description,
      start,
      end,
      isOngoing,
      // start_reason·end_reason은 VARCHAR(200)
      startReason: clipToSentence(cleanStr(rawJson?.startReason, 400), 200),
      endReason: isOngoing
        ? null
        : clipToSentence(cleanStr(rawJson?.endReason, 400), 200),
      originPlace: cleanStr(rawJson?.originPlace, 160),
      founderText: cleanStr(rawJson?.founderText, 120),
      motto: cleanStr(rawJson?.motto, 200),
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }
}
