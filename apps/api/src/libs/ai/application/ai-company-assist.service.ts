import { BadRequestException, Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  CompanyAssistAffiliation,
  CompanyAssistElsewhere,
  CompanyAssistEntityRef,
  CompanyAssistStatus,
  CompanyFormAssistRequestDto,
  CompanyFormAssistResponseDto,
} from '../domain/ai-company.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import {
  clipToSentence,
  COUNTRY_SYNONYM_FALLBACKS,
  extractSearchTokens,
  PolityReferenceCache,
  tryParseJson,
} from './ai-form-assist.shared'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { looksLikeRegularMilitaryUnit } from './event-military-unit-matching'
import {
  type EventPersonMatchRow,
  matchEventPersonCandidate,
  personSearchTokens,
} from './event-person-matching'

const COMPANY_STATUSES: readonly CompanyAssistStatus[] = [
  'ACTIVE',
  'DISSOLVED',
  'MERGED',
  'SUSPENDED',
  'OTHER',
]

const ELSEWHERE_TYPES: readonly CompanyAssistElsewhere[] = [
  'POLITICAL_PARTY',
  'GOVERNMENT_AGENCY',
  'MILITARY_UNIT',
  'INTERNATIONAL_ORG',
  'NGO',
]

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    belongsElsewhere: { type: 'STRING', enum: ELSEWHERE_TYPES, nullable: true },
    name: { type: 'STRING' },
    shortName: { type: 'STRING', nullable: true },
    localName: { type: 'STRING', nullable: true },
    status: { type: 'STRING', enum: COMPANY_STATUSES },
    foundedDate: { type: 'STRING', nullable: true },
    foundedYear: { type: 'INTEGER', nullable: true },
    dissolvedDate: { type: 'STRING', nullable: true },
    dissolvedYear: { type: 'INTEGER', nullable: true },
    websiteUrl: { type: 'STRING', nullable: true },
    affiliationKind: { type: 'STRING', enum: ['HISTORICAL', 'MODERN'], nullable: true },
    historicalCountryName: { type: 'STRING', nullable: true },
    countryName: { type: 'STRING', nullable: true },
    founderName: { type: 'STRING', nullable: true },
    founderOriginalName: { type: 'STRING', nullable: true },
    headquartersCityName: { type: 'STRING', nullable: true },
    headquartersCityLocalName: { type: 'STRING', nullable: true },
    description: { type: 'STRING' },
  },
  required: [
    'belongsElsewhere',
    'name',
    'shortName',
    'localName',
    'status',
    'foundedDate',
    'foundedYear',
    'dissolvedDate',
    'dissolvedYear',
    'websiteUrl',
    'affiliationKind',
    'historicalCountryName',
    'countryName',
    'founderName',
    'founderOriginalName',
    'headquartersCityName',
    'headquartersCityLocalName',
    'description',
  ],
}

interface RawCompanyAssistJson {
  belongsElsewhere?: unknown
  name?: unknown
  shortName?: unknown
  localName?: unknown
  status?: unknown
  foundedDate?: unknown
  foundedYear?: unknown
  dissolvedDate?: unknown
  dissolvedYear?: unknown
  websiteUrl?: unknown
  affiliationKind?: unknown
  historicalCountryName?: unknown
  countryName?: unknown
  founderName?: unknown
  founderOriginalName?: unknown
  headquartersCityName?: unknown
  headquartersCityLocalName?: unknown
  description?: unknown
}

/**
 * 이름 비교용 — 끝에 붙은 괄호 설명(기간·국가)을 떼고, 공백·가운뎃점·문장부호를 빼고 소문자로 정규화한다.
 */
export function normalizeCompanyAssistName(value: string): string {
  return value
    .replace(/\s*[(（][^()（）]*[)）]\s*$/, '')
    .toLowerCase()
    .replace(/[\s·・()（）[\]「」『』'"‘’“”.,-]/g, '')
    .trim()
}

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, maxLength) : null
}

function cleanYear(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const year = Math.trunc(value)
  return year >= -9999 && year <= 9999 && year !== 0 ? year : null
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null
}

/**
 * 기업 설립·해산 부분 날짜 정리 — 'YYYY-MM-DD' · 'YYYY-MM' · 'YYYY' 중 아는 자릿수까지만 살린다.
 * 모르는 월·일을 01-01로 억지 채움하지 않는다(서버가 입력 모양에서 정밀도를 파생).
 * 1000년 이전·기원전은 날짜 칸이 담지 못하므로 ymd는 null로 두고 yearRaw만 돌려준다.
 */
export function cleanCompanyPartialDate(
  rawDate: unknown,
  rawYear: unknown,
): { ymd: string | null; yearRaw: number | null } {
  const explicitYear = cleanYear(rawYear)
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim()
    const bcMatch = /^(?:BC\s*|-)(\d{1,4})/i.exec(trimmed)
    if (bcMatch) {
      const bcYear = Number.parseInt(bcMatch[1], 10)
      return {
        ymd: null,
        yearRaw: explicitYear ?? (bcYear > 0 ? -bcYear : null),
      }
    }
    const match = /^(\d{1,4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(trimmed)
    if (match) {
      const yearNum = Number.parseInt(match[1], 10)
      if (yearNum > 0 && yearNum < 1000) {
        return { ymd: null, yearRaw: explicitYear ?? yearNum }
      }
      if (yearNum >= 1000 && yearNum <= 9999) {
        const yyyy = String(yearNum).padStart(4, '0')
        if (!match[2]) return { ymd: yyyy, yearRaw: yearNum }
        const monthNum = Number.parseInt(match[2], 10)
        if (monthNum < 1 || monthNum > 12) return { ymd: yyyy, yearRaw: yearNum }
        const mm = String(monthNum).padStart(2, '0')
        if (!match[3]) return { ymd: `${yyyy}-${mm}`, yearRaw: yearNum }
        const dayNum = Number.parseInt(match[3], 10)
        const probe = new Date(Date.UTC(yearNum, monthNum - 1, dayNum))
        if (probe.getUTCMonth() !== monthNum - 1 || probe.getUTCDate() !== dayNum) {
          return { ymd: `${yyyy}-${mm}`, yearRaw: yearNum }
        }
        const dd = String(dayNum).padStart(2, '0')
        return { ymd: `${yyyy}-${mm}-${dd}`, yearRaw: yearNum }
      }
    }
  }
  if (explicitYear != null) {
    if (explicitYear >= 1000 && explicitYear <= 9999) {
      return { ymd: String(explicitYear).padStart(4, '0'), yearRaw: explicitYear }
    }
    return { ymd: null, yearRaw: explicitYear }
  }
  return { ymd: null, yearRaw: null }
}

/** 정밀도가 다른 두 부분 날짜에서 해산일이 설립일보다 앞서는지 검사 (겹치는 자릿수까지만 비교) */
function isDissolvedBeforeFounded(founded: string, dissolved: string): boolean {
  const sharedLength = Math.min(founded.length, dissolved.length)
  return dissolved.slice(0, sharedLength) < founded.slice(0, sharedLength)
}

function cleanWebsiteUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 255) return null
  if (!/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(trimmed)) return null
  return trimmed
}

interface HistoricalPolityRow {
  id: string
  name: string
  enName: string | null
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
}

function signedYear(era: string | null, year: number | null): number | null {
  if (year == null) return null
  return era === 'BC' ? -year : year
}

function periodLabel(polity: HistoricalPolityRow): string {
  const format = (era: string | null, year: number | null) =>
    year == null ? '?' : era === 'BC' ? `BC ${year}` : String(year)
  return `${format(polity.startEra, polity.startYear)}–${format(polity.endEra, polity.endYear)}`
}

/** 같은 이름의 역사 국가가 여럿이면 설립 연도에 존속했던 국가를 고른다 */
function pickHistoricalByYear(
  candidates: HistoricalPolityRow[],
  year: number | null,
): HistoricalPolityRow | null {
  if (candidates.length === 0) return null
  if (candidates.length === 1 || year == null) return candidates[0]
  const alive = candidates.find((polity) => {
    const start = signedYear(polity.startEra, polity.startYear)
    const end = signedYear(polity.endEra ?? polity.startEra, polity.endYear)
    return (start == null || start <= year) && (end == null || year <= end)
  })
  return alive ?? candidates[0]
}

function extractHistoricalNamesFromJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const names: string[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      names.push(item.trim())
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>
      if (typeof record.name === 'string' && record.name.trim()) {
        names.push(record.name.trim())
      }
    }
  }
  return names
}

/**
 * 기업 등록·수정 AI 도우미 — 기업명·티커·참고 원문으로 등록 양식 초안을 구성한다.
 * 저장은 하지 않고 초안만 돌려주며, 소속 국가·창립자·본사 도시는 DB 정본에 매칭된 것만 연결한다.
 */
@Injectable()
export class AiCompanyAssistService {
  private readonly logger = new Logger(AiCompanyAssistService.name)
  private readonly polityRefCache = new PolityReferenceCache()

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistCompanyForm(
    dto: CompanyFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<CompanyFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException('기업명이나 약칭·참고 설명을 입력해 주세요.')
    }

    const [polities, companies] = await Promise.all([
      // 나라는 요청 계정 소유에서만 맞춘다(국가는 계정별 소유). 기업 목록은 목록 API처럼 전체.
      this.polityRefCache.get(this.prisma, actorAccountId),
      this.prisma.company.findMany({
        select: {
          id: true,
          organization: {
            select: {
              name: true,
              shortName: true,
              localName: true,
              aliases: { select: { name: true } },
            },
          },
        },
      }),
    ])

    const historicalCountries = polities.historical
    const modernCountries = polities.modern

    const contextHistorical = dto.contextHistoricalCountryId
      ? historicalCountries.find((polity) => polity.id === dto.contextHistoricalCountryId)
      : undefined
    const contextModern = dto.contextCountryId
      ? modernCountries.find((polity) => polity.id === dto.contextCountryId)
      : undefined

    const parsedDoc = parseStructuredDocument({
      title: dto.currentName,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-company-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: RawCompanyAssistJson | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')

      const systemInstruction = [
        '당신은 세계사·산업사 아카이브 Papyrus의 기업(Company) 등록 전문 어시스턴트입니다.',
        '사용자가 입력한 기업명, 약칭/티커, 또는 사료·설명 텍스트를 바탕으로 기업 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        '1. belongsElsewhere: 대상이 영리 기업·특허 회사(영국/네덜란드 동인도회사, 남해회사, 허드슨만 회사 등)·국책/공기업(남만주철도, 동양척식주식회사 등)·은행/상회(메디치 은행, 푸거 상회, 로스차일드 등)·재벌/그룹(미쓰비시, 스미토모, 삼성 등)·방산/조선/제조업체(크루프, 포르쉐, 록히드 마틴 등)라면 반드시 null로 두십시오. 반면 정당이면 POLITICAL_PARTY, 정부 부처·행정기관·중앙은행(행정기구 성격)이면 GOVERNMENT_AGENCY, 정규 군부대·사령부·함대면 MILITARY_UNIT, 정부 간 국제기구·군사동맹(UN, NATO, WTO 등)이면 INTERNATIONAL_ORG, 비영리 시민단체·학회·종교 기사단·노동조합이면 NGO로 두십시오.',
        '2. name: 표준 한국어 기업명(예: 영국 동인도회사, 네덜란드 동인도회사, 크루프, 미쓰비시, 엔비디아, 삼성전자).',
        '3. shortName: 널리 쓰이는 공식 약칭이나 대표 증시 티커(예: EIC, VOC, NVDA, TSMC, 005930). 마땅한 약칭·티커가 없으면 억지로 만들지 말고 null.',
        '4. localName: 현지어 또는 원어 공식 사명(예: East India Company, Vereenigde Oostindische Compagnie, Fried. Krupp AG, NVIDIA Corporation, 三菱). 한국 기업도 한자·영문 공식 표기가 있으면 적고 없으면 null.',
        '5. status: 지금 영업 중이면 ACTIVE, 청산·폐업·칙허 만료·해체로 소멸했으면 DISSOLVED, 다른 기업에 흡수·합병되어 독립 법인이 사라졌으면 MERGED(예: 크루프 → 티센크루프 합병은 MERGED), 국유화·전시 몰수·영업정지로 중단된 상태면 SUSPENDED, 그 밖은 OTHER.',
        '6. foundedDate(설립일)와 dissolvedDate(해산·합병 소멸일)는 확실히 아는 정밀도까지만 적으십시오: 연·월·일을 모두 알면 YYYY-MM-DD(예: 1600-12-31, 1993-04-05), 연·월만 알면 YYYY-MM, 연도만 알면 YYYY(예: 1811). 모르는 월·일을 01-01로 채우지 마십시오. 지금도 영업 중(ACTIVE)이면 dissolvedDate와 dissolvedYear는 반드시 null입니다. foundedYear·dissolvedYear에는 정수 연도(기원전은 음수, 예: 578, 1600)를 함께 적으십시오.',
        '7. websiteUrl: 현재 운영 중인 확실한 공식 웹사이트 주소(https://...)만 적고, 과거 역사 기업이거나 주소가 확실하지 않으면 절대 추측하지 말고 null로 두십시오.',
        '8. 소속 국가: 설립 당시의 정치체가 이미 소멸한 과거 왕조·제국·구 정권(예: 잉글랜드 왕국, 네덜란드 공화국, 프로이센 왕국, 독일 제국, 일본 제국, 조선, 청나라)이면 affiliationKind를 HISTORICAL로 두고 historicalCountryName에 그 역사 국가 이름을, countryName에 해당 본거지의 현대 국가 이름을 적으십시오. 현존 현대 국가 체제에서 설립된 기업(예: 미국, 대한민국, 대만, 일본(1947년 이후), 독일(1949년 서독 제외 현대 독일))이면 affiliationKind를 MODERN으로 두고 historicalCountryName은 null, countryName에 현대 국가 이름을 적으십시오. 아래 "등록된 역사 국가"·"등록된 현대 국가" 목록에 같은 나라가 있으면 반드시 그 이름 그대로(괄호 속 기간 제외) 쓰십시오.',
        '9. founderName: 대표 창립자 1명의 표준 한국어 이름(예: 프리드리히 크루프, 이와사키 야타로, 이병철, 젠슨 황, 모리스 창). 공동 창업이면 가장 대표적인 주창립자 1명을 적고, 특정 개인 창립자가 없는 특허 회사 등이면 null로 두십시오. founderOriginalName에는 창립자의 원어(라틴 문자 또는 한자, 예: Friedrich Krupp, 岩崎弥太郎, Jensen Huang)를 적으십시오.',
        '10. headquartersCityName: 본사(본점) 소재 도시의 표준 한국어 이름(예: 런던, 암스테르담, 에센, 도쿄, 산타클라라, 수원), headquartersCityLocalName에는 현지어/영문 도시명(예: London, Essen, Santa Clara)을 적으십시오.',
        '11. description: 백과사전 문체의 평문으로 3~5문장, 200~450자로 작성하십시오(HTML 태그·마크다운 금지). 설립 배경과 주체, 핵심 업종·주력 제품/교역 품목, 성장·전환점과 역사적·산업적 의의, 현재 상태(또는 해산·합병 경위)를 차례로 담고 확실하지 않은 사실은 지어내지 마십시오.',
        '12. 모든 필드를 빠짐없이 출력하고 해당 없거나 모르는 값은 null로 두십시오.',
      ].join('\n')

      const historicalLine = historicalCountries
        .map((polity) => `${polity.name}(${periodLabel(polity)})`)
        .join(', ')
      const modernLine = modernCountries.map((polity) => polity.name).join(', ')

      const userPrompt = [
        `등록된 역사 국가: ${historicalLine || '(없음)'}`,
        `등록된 현대 국가: ${modernLine || '(없음)'}`,
        contextHistorical || contextModern
          ? `등록 화면의 기준 국가(참고): ${[contextHistorical?.name, contextModern?.name].filter(Boolean).join(' / ')}`
          : '',
        dto.currentName ? `현재 입력된 기업명: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 기업(검증된 역사·산업 지식을 활용하여 전체 JSON을 정확히 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
          : wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10000)),
      ]
        .filter(Boolean)
        .join('\n')

      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          primaryTimeoutMs: 45_000,
          temperature: 0.1,
          preferredModel: dto.preferredModel,
        })
        const restored = restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap)
        rawJson = tryParseJson<RawCompanyAssistJson>(restored)
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudResponse.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudResponse.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistCompanyForm] Gemini 호출 실패: ${errorDetail}`)
        fallbackNotice = `AI 모델 호출 중 오류가 발생했습니다: ${errorDetail}`
        rawJson = null
      }
    } else if (parsedDoc.containsSecretClause) {
      errorDetail = '보안 표지가 있는 문서라 외부 AI 호출을 막았습니다.'
      fallbackNotice = errorDetail
    } else {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
      fallbackNotice = errorDetail
    }

    const name =
      cleanString(rawJson?.name, 100) ??
      cleanString(dto.currentName, 100) ??
      parsedDoc.documentTitle.slice(0, 100)
    const shortName = cleanString(rawJson?.shortName, 50)
    const localName = cleanString(rawJson?.localName, 200)

    const foundedParsed = cleanCompanyPartialDate(rawJson?.foundedDate, rawJson?.foundedYear)
    let dissolvedParsed = cleanCompanyPartialDate(rawJson?.dissolvedDate, rawJson?.dissolvedYear)

    if (
      foundedParsed.yearRaw != null &&
      dissolvedParsed.yearRaw != null &&
      dissolvedParsed.yearRaw < foundedParsed.yearRaw
    ) {
      dissolvedParsed = { ymd: null, yearRaw: null }
    }
    if (
      foundedParsed.ymd &&
      dissolvedParsed.ymd &&
      isDissolvedBeforeFounded(foundedParsed.ymd, dissolvedParsed.ymd)
    ) {
      dissolvedParsed = { ymd: null, yearRaw: null }
    }

    const status: CompanyAssistStatus =
      pickEnum(rawJson?.status, COMPANY_STATUSES) ??
      (dissolvedParsed.ymd || dissolvedParsed.yearRaw != null ? 'DISSOLVED' : 'ACTIVE')

    if (status === 'ACTIVE') {
      dissolvedParsed = { ymd: null, yearRaw: null }
    }

    const unmatchedNotes: string[] = []
    if (foundedParsed.yearRaw != null && !foundedParsed.ymd) {
      const yearLabel =
        foundedParsed.yearRaw < 0
          ? `기원전 ${-foundedParsed.yearRaw}년`
          : `${foundedParsed.yearRaw}년`
      unmatchedNotes.push(
        `설립 연도(${yearLabel})는 날짜 칸이 1000년 이후만 지원해 비워 두었습니다 — 소개에 남겨 두세요.`,
      )
    }
    if (dissolvedParsed.yearRaw != null && !dissolvedParsed.ymd) {
      const yearLabel =
        dissolvedParsed.yearRaw < 0
          ? `기원전 ${-dissolvedParsed.yearRaw}년`
          : `${dissolvedParsed.yearRaw}년`
      unmatchedNotes.push(
        `해산 연도(${yearLabel})는 날짜 칸이 1000년 이후만 지원해 비워 두었습니다.`,
      )
    }

    const referenceYear = foundedParsed.yearRaw ?? dissolvedParsed.yearRaw

    // 1) 소속 국가 매칭 (한 칸 규약: 역사 국가 또는 현대 국가 중 하나만)
    const historicalByNorm = new Map<string, HistoricalPolityRow[]>()
    for (const polity of historicalCountries) {
      for (const candidateName of [polity.name, polity.enName]) {
        if (!candidateName) continue
        const key = normalizeCompanyAssistName(candidateName)
        if (!key) continue
        historicalByNorm.set(key, [...(historicalByNorm.get(key) ?? []), polity])
      }
    }
    const modernByNorm = new Map<string, { id: string; name: string }>()
    for (const polity of modernCountries) {
      for (const candidateName of [polity.name, polity.fullName, polity.localName]) {
        if (!candidateName) continue
        const key = normalizeCompanyAssistName(candidateName)
        if (key && !modernByNorm.has(key)) {
          modernByNorm.set(key, { id: polity.id, name: polity.name })
        }
      }
    }

    const findHistorical = (rawCountryName: string | null): HistoricalPolityRow | null => {
      if (!rawCountryName) return null
      const norm = normalizeCompanyAssistName(rawCountryName)
      const direct = historicalByNorm.get(norm)
      if (direct && direct.length > 0) return pickHistoricalByYear(direct, referenceYear)
      const synonyms = COUNTRY_SYNONYM_FALLBACKS[norm] ?? []
      for (const synonym of synonyms) {
        const synList = historicalByNorm.get(normalizeCompanyAssistName(synonym))
        if (synList && synList.length > 0) return pickHistoricalByYear(synList, referenceYear)
      }
      return null
    }

    const findModern = (rawCountryName: string | null): { id: string; name: string } | null => {
      if (!rawCountryName) return null
      const norm = normalizeCompanyAssistName(rawCountryName)
      const direct = modernByNorm.get(norm)
      if (direct) return direct
      const synonyms = COUNTRY_SYNONYM_FALLBACKS[norm] ?? []
      for (const synonym of synonyms) {
        const synFound = modernByNorm.get(normalizeCompanyAssistName(synonym))
        if (synFound) return synFound
      }
      return null
    }

    const rawHistoricalName = cleanString(rawJson?.historicalCountryName, 100)
    const rawModernName = cleanString(rawJson?.countryName, 100)
    const preferHistorical =
      rawJson?.affiliationKind === 'HISTORICAL' || Boolean(rawHistoricalName)

    const matchedHistorical =
      findHistorical(rawHistoricalName) ??
      (preferHistorical ? findHistorical(rawModernName) : null)
    const matchedModern =
      findModern(rawModernName) ?? findModern(rawHistoricalName)

    let affiliation: CompanyAssistAffiliation | null = null
    if (preferHistorical) {
      if (matchedHistorical) {
        affiliation = {
          countryId: null,
          historicalCountryId: matchedHistorical.id,
          name: matchedHistorical.name,
        }
      } else if (matchedModern) {
        affiliation = {
          countryId: matchedModern.id,
          historicalCountryId: null,
          name: matchedModern.name,
        }
        if (rawHistoricalName) {
          unmatchedNotes.push(
            `설립 당시 역사 국가 "${rawHistoricalName}"가 등록되어 있지 않아 현대 국가 "${matchedModern.name}"로 대신 골랐습니다.`,
          )
        }
      } else if (rawHistoricalName || rawModernName) {
        unmatchedNotes.push(
          `소속 국가 "${rawHistoricalName ?? rawModernName}"가 등록되어 있지 않아 비워 두었습니다.`,
        )
      }
    } else if (matchedModern) {
      affiliation = {
        countryId: matchedModern.id,
        historicalCountryId: null,
        name: matchedModern.name,
      }
    } else if (matchedHistorical) {
      affiliation = {
        countryId: null,
        historicalCountryId: matchedHistorical.id,
        name: matchedHistorical.name,
      }
    } else if (rawModernName || rawHistoricalName) {
      unmatchedNotes.push(
        `소속 국가 "${rawModernName ?? rawHistoricalName}"가 등록되어 있지 않아 비워 두었습니다.`,
      )
    }

    // 2) 창립자 매칭 — 성·이름 분리 컬럼, 원어(라틴·한자), 생몰 시기를 모두 검증
    const rawFounderName = cleanString(rawJson?.founderName, 80)
    const rawFounderOriginal = cleanString(rawJson?.founderOriginalName, 120)
    let founder: CompanyAssistEntityRef | null = null
    let unmatchedFounderName: string | null = null

    if (rawFounderName) {
      const founderMention = {
        name: rawFounderName,
        originalName: rawFounderOriginal,
      }
      const founderTokens = personSearchTokens([founderMention])
      const candidatePersons =
        founderTokens.length > 0
          ? await this.prisma.person.findMany({
              where: {
                ...(actorAccountId ? { accountId: actorAccountId } : {}),
                OR: founderTokens.flatMap((token) => [
                  { name: { contains: token } },
                  { surname: { contains: token } },
                  { originalName: { contains: token } },
                  { nicknames: { some: { nickname: { contains: token } } } },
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
                nicknames: { select: { nickname: true } },
              },
              take: 60,
            })
          : []

      const toSignedPersonYear = (
        era: string | null,
        dateVal: Date | null,
        fallbackYear: number | null,
        fallbackEra: string | null,
      ): number | null => {
        if (dateVal) return (era === 'BC' ? -1 : 1) * dateVal.getUTCFullYear()
        if (fallbackYear != null) return (fallbackEra === 'BC' ? -1 : 1) * fallbackYear
        return null
      }

      const confidentMatches: Array<{ id: string; displayName: string; score: number }> = []
      for (const personRow of candidatePersons) {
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
          regnalNames: [],
          birthYear: toSignedPersonYear(
            personRow.birthEra,
            personRow.birthDate,
            personRow.floruitStartYear,
            personRow.floruitEra,
          ),
          deathYear: toSignedPersonYear(
            personRow.deathEra,
            personRow.deathDate,
            personRow.floruitEndYear,
            personRow.floruitEra,
          ),
        }
        const verdict = matchEventPersonCandidate(founderMention, matchRow, referenceYear)
        if (verdict?.kind === 'confident') {
          confidentMatches.push({
            id: personRow.id,
            displayName,
            score: verdict.score,
          })
        }
      }

      confidentMatches.sort((left, right) => right.score - left.score)
      const topFounder = confidentMatches[0]
      const secondFounder = confidentMatches[1]
      if (topFounder && (!secondFounder || topFounder.score > secondFounder.score)) {
        founder = { id: topFounder.id, name: topFounder.displayName }
      } else if (confidentMatches.length > 1) {
        unmatchedFounderName = rawFounderName
        unmatchedNotes.push(
          `창립자 "${rawFounderName}"와 같은 이름의 인물이 여럿이라 자동 연결하지 않았습니다 — 창립자 칸에서 직접 골라 주세요.`,
        )
      } else {
        unmatchedFounderName = rawFounderName
        unmatchedNotes.push(
          `창립자 "${rawFounderName}"가 아직 인물에 등록되어 있지 않아 비워 두었습니다.`,
        )
      }
    }

    // 3) 본사 도시 매칭 — 소속 국가가 있으면 해당 국가 소속 도시를 우선 선택
    const rawCityName = cleanString(rawJson?.headquartersCityName, 100)
    const rawCityLocalName = cleanString(rawJson?.headquartersCityLocalName, 100)
    let headquartersCity: CompanyAssistEntityRef | null = null
    let unmatchedCityName: string | null = null

    if (rawCityName || rawCityLocalName) {
      const cityTokens = extractSearchTokens(
        [rawCityName ?? '', rawCityLocalName ?? ''].filter(Boolean),
      )
      const candidateCities =
        cityTokens.length > 0
          ? await this.prisma.city.findMany({
              where: {
                OR: cityTokens.flatMap((token) => [
                  { name: { contains: token } },
                  { localName: { contains: token } },
                ]),
              },
              select: {
                id: true,
                name: true,
                localName: true,
                historicalNames: true,
                countryId: true,
                historicalCountryId: true,
              },
              take: 60,
            })
          : []

      const targetCityNorms = new Set(
        [rawCityName, rawCityLocalName]
          .filter((val): val is string => Boolean(val))
          .map(normalizeCompanyAssistName)
          .filter((norm) => norm.length >= 2),
      )

      const exactCities = candidateCities.filter((cityRow) => {
        const rowNames = [
          cityRow.name,
          cityRow.localName,
          ...extractHistoricalNamesFromJson(cityRow.historicalNames),
        ]
        return rowNames.some(
          (candidate) =>
            Boolean(candidate) && targetCityNorms.has(normalizeCompanyAssistName(candidate!)),
        )
      })

      const targetModernCountryId = matchedModern?.id ?? contextModern?.id ?? null
      const targetHistoricalCountryId = matchedHistorical?.id ?? contextHistorical?.id ?? null

      const scopedCities = exactCities.filter(
        (cityRow) =>
          (targetHistoricalCountryId && cityRow.historicalCountryId === targetHistoricalCountryId) ||
          (targetModernCountryId && cityRow.countryId === targetModernCountryId),
      )

      const chosenPool = scopedCities.length > 0 ? scopedCities : exactCities
      if (chosenPool.length === 1) {
        headquartersCity = { id: chosenPool[0].id, name: chosenPool[0].name }
      } else {
        const displayCity = rawCityName ?? rawCityLocalName!
        unmatchedCityName = displayCity
        if (chosenPool.length > 1) {
          unmatchedNotes.push(
            `본사 도시 "${displayCity}"와 같은 이름의 도시가 여럿이라 본사 도시 칸에서 직접 골라 주세요.`,
          )
        } else {
          unmatchedNotes.push(
            `본사 도시 "${displayCity}"가 등록되어 있지 않아 비워 두었습니다.`,
          )
        }
      }
    }

    // 4) 중복 기업 검사 (수정 대상 자신은 제외)
    const ownKeys = new Set(
      [name, shortName, localName]
        .filter((val): val is string => Boolean(val))
        .map(normalizeCompanyAssistName)
        .filter((key) => key.length >= 2),
    )
    const duplicate = companies.find((companyRow) => {
      if (dto.editingCompanyId && companyRow.id === dto.editingCompanyId) return false
      const org = companyRow.organization
      return [org.name, org.shortName, org.localName, ...org.aliases.map((alias) => alias.name)]
        .filter((val): val is string => Boolean(val))
        .some((val) => ownKeys.has(normalizeCompanyAssistName(val)))
    })

    const belongsElsewhere =
      pickEnum(rawJson?.belongsElsewhere, ELSEWHERE_TYPES) ??
      (!duplicate && looksLikeRegularMilitaryUnit(name) ? 'MILITARY_UNIT' : null)

    const websiteUrl = cleanWebsiteUrl(rawJson?.websiteUrl)
    const description = clipToSentence(cleanString(rawJson?.description, 2000), 1200)

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)
    if (duplicate) {
      diagnostics.push(`이미 등록된 "${duplicate.organization.name}"와 같은 기업일 수 있습니다.`)
    }
    diagnostics.push(...unmatchedNotes)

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
        ? `[기업 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[기업 도우미] ${name} (${status})`,
    })

    return {
      belongsElsewhere,
      name,
      shortName,
      localName,
      status,
      foundedAt: foundedParsed.ymd,
      foundedYearRaw: foundedParsed.yearRaw,
      dissolvedAt: dissolvedParsed.ymd,
      dissolvedYearRaw: dissolvedParsed.yearRaw,
      websiteUrl,
      affiliation,
      founder,
      unmatchedFounderName,
      headquartersCity,
      unmatchedCityName,
      description,
      duplicateOf: duplicate
        ? { id: duplicate.id, name: duplicate.organization.name }
        : null,
      unmatchedNotes,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }
}
