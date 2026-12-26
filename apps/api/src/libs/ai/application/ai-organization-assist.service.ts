import { BadRequestException, Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  OrganizationAssistCountryMembership,
  OrganizationAssistCountryRef,
  OrganizationAssistCountryRole,
  OrganizationAssistElsewhere,
  OrganizationAssistMember,
  OrganizationAssistScope,
  OrganizationAssistType,
  OrganizationFormAssistRequestDto,
  OrganizationFormAssistResponseDto,
} from '../domain/ai-organization.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { clipToSentence } from './ai-form-assist.shared'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { looksLikeRegularMilitaryUnit } from './event-military-unit-matching'

const ORGANIZATION_TYPES: OrganizationAssistType[] = [
  'MULTILATERAL_FORUM',
  'INTERGOVERNMENTAL_ORG',
  'MILITARY_ALLIANCE',
  'NGO',
  'TRADE_UNION',
  'BUSINESS_ASSOCIATION',
  'EDUCATION',
  'RELIGIOUS_ORG',
  'PARTY_ORGAN',
  'MASS_ORGANIZATION',
  'PARAMILITARY',
  'MEDIA',
  'POLITICAL_ALLIANCE',
  'OTHER',
]
const ELSEWHERE_TYPES: OrganizationAssistElsewhere[] = [
  'POLITICAL_PARTY',
  'GOVERNMENT_AGENCY',
  'COMPANY',
  'MILITARY_UNIT',
]
const SCOPES: OrganizationAssistScope[] = [
  'INTERNATIONAL',
  'SUPRANATIONAL',
  'REGIONAL',
  'NATIONAL',
  'SUBNATIONAL',
  'LOCAL',
]
const COUNTRY_ROLES: OrganizationAssistCountryRole[] = [
  'FOUNDER',
  'MEMBER',
  'OBSERVER',
  'DIALOGUE_PARTNER',
  'SECRETARIAT_HOST',
]

/** 회원국을 두는 유형 — 나머지는 소재 국가 하나 */
const INTERNATIONAL_TYPES: ReadonlySet<OrganizationAssistType> = new Set([
  'MULTILATERAL_FORUM',
  'INTERGOVERNMENTAL_ORG',
  'MILITARY_ALLIANCE',
])

const TYPE_LABEL: Record<OrganizationAssistType, string> = {
  MULTILATERAL_FORUM: '다자 협의체·국가 블록',
  INTERGOVERNMENTAL_ORG: '국제기구',
  MILITARY_ALLIANCE: '군사동맹',
  NGO: '비정부기구·시민결사',
  TRADE_UNION: '노동조합·연맹',
  BUSINESS_ASSOCIATION: '상공·직능단체',
  EDUCATION: '학술·교육·연구기관',
  RELIGIOUS_ORG: '종교단체·교단·기사단',
  PARTY_ORGAN: '당 기구',
  MASS_ORGANIZATION: '대중 조직',
  PARAMILITARY: '준군사조직',
  MEDIA: '언론·출판',
  POLITICAL_ALLIANCE: '정치 연합·인터내셔널',
  OTHER: '기타 민간·비국가 단체',
}

const MAX_MEMBERSHIPS = 40
const MAX_MEMBERS = 8

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    type: { type: 'STRING', enum: ORGANIZATION_TYPES },
    belongsElsewhere: { type: 'STRING', enum: ELSEWHERE_TYPES, nullable: true },
    name: { type: 'STRING' },
    shortName: { type: 'STRING', nullable: true },
    localName: { type: 'STRING', nullable: true },
    scope: { type: 'STRING', enum: SCOPES, nullable: true },
    foundedYear: { type: 'INTEGER', nullable: true },
    dissolvedYear: { type: 'INTEGER', nullable: true },
    description: { type: 'STRING' },
    seatHistoricalCountryName: { type: 'STRING', nullable: true },
    seatCountryName: { type: 'STRING', nullable: true },
    countryMemberships: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          kind: { type: 'STRING', enum: ['HISTORICAL', 'MODERN'] },
          role: { type: 'STRING', enum: COUNTRY_ROLES },
        },
        required: ['name', 'kind', 'role'],
      },
    },
    members: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          roleTitle: { type: 'STRING' },
        },
        required: ['name', 'roleTitle'],
      },
    },
  },
  required: [
    'type',
    'belongsElsewhere',
    'name',
    'shortName',
    'localName',
    'scope',
    'foundedYear',
    'dissolvedYear',
    'description',
    'seatHistoricalCountryName',
    'seatCountryName',
    'countryMemberships',
    'members',
  ],
}

function tryParseJson(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed: unknown = JSON.parse(cleaned)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * 이름 비교용 — 끝에 붙은 괄호 설명(기간)을 떼고, 공백·가운뎃점·괄호를 빼고 소문자로.
 * 모델이 후보 목록의 "프랑스 제1공화국(1792–1804)" 표기를 그대로 돌려줘도 맞도록.
 */
export function normalizeOrganizationAssistName(value: string): string {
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

interface HistoricalCandidate {
  id: string
  name: string
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
}

function signedYear(era: string | null, year: number | null): number | null {
  if (year == null) return null
  return era === 'BC' ? -year : year
}

function periodLabel(country: HistoricalCandidate): string {
  const format = (era: string | null, year: number | null) =>
    year == null ? '?' : era === 'BC' ? `BC ${year}` : String(year)
  return `${format(country.startEra, country.startYear)}–${format(country.endEra, country.endYear)}`
}

/** 이름이 같은 역사 국가가 여럿이면 그해에 있던 것을 고른다 */
function pickHistoricalByYear(
  candidates: HistoricalCandidate[],
  year: number | null,
): HistoricalCandidate | null {
  if (candidates.length === 0) return null
  if (candidates.length === 1 || year == null) return candidates[0]
  const alive = candidates.find((country) => {
    const start = signedYear(country.startEra, country.startYear)
    const end = signedYear(country.endEra ?? country.startEra, country.endYear)
    return (start == null || start <= year) && (end == null || year <= end)
  })
  return alive ?? candidates[0]
}

/** 이름만 보고 유형을 짐작 — 모델이 실패했을 때의 바닥값 */
function guessTypeFromName(name: string): OrganizationAssistType | null {
  if (/조약기구|동맹|alliance|pact/i.test(name)) return 'MILITARY_ALLIANCE'
  if (/노동조합|노조|총연맹|union/i.test(name)) return 'TRADE_UNION'
  if (/기사단|수도회|교단|order of/i.test(name)) return 'RELIGIOUS_ORG'
  if (/인터내셔널|international$/i.test(name)) return 'POLITICAL_ALLIANCE'
  if (/신문|일보|통신|타임스|프라우다|press|times/i.test(name)) return 'MEDIA'
  if (/학회|대학|학교|연구소|아카데미|academy|university/i.test(name)) return 'EDUCATION'
  return null
}

/**
 * 기구·협의체·조직 등록 AI 도우미 — 이름·참고 원문으로 등록 양식 초안을 만든다.
 * 저장하지 않는다: 폼이 빈 칸에 채워 보여 주고 사람이 확인해 저장한다.
 * 소재 국가·회원국·인물은 DB에 있는 것에만 잇고, 못 맞춘 이름은 알려 준다.
 */
@Injectable()
export class AiOrganizationAssistService {
  private readonly logger = new Logger(AiOrganizationAssistService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistOrganizationForm(
    dto: OrganizationFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<OrganizationFormAssistResponseDto> {
    const startedAt = Date.now()
    const baseText = (dto.promptOrText || dto.currentName || '').trim()
    if (!baseText) {
      throw new BadRequestException('기구·조직 이름이나 참고할 설명을 입력해 주세요.')
    }

    // 나라·인물은 계정별 소유 — 요청 계정 것에서만 맞춘다. 조직은 목록 API처럼 전체.
    const ownedWhere = actorAccountId ? { accountId: actorAccountId } : undefined
    const [historicalCountries, modernCountries, organizations] = await Promise.all([
      this.prisma.historicalCountry.findMany({
        where: ownedWhere,
        select: {
          id: true,
          name: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.country.findMany({
        where: ownedWhere,
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.organization.findMany({
        select: {
          id: true,
          name: true,
          shortName: true,
          aliases: { select: { name: true } },
        },
      }),
    ])

    const contextHistorical = dto.contextHistoricalCountryId
      ? historicalCountries.find((country) => country.id === dto.contextHistoricalCountryId)
      : undefined
    const contextModern = dto.contextCountryId
      ? modernCountries.find((country) => country.id === dto.contextCountryId)
      : undefined

    const parsedDoc = parseStructuredDocument({
      title: dto.currentName,
      rawText: baseText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-organization-assist-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: Record<string, unknown> | null = null

    if (!parsedDoc.containsSecretClause && this.geminiClient.isConfigured()) {
      const isBareQuery =
        parsedDoc.normalizedText.length <= 120 &&
        !parsedDoc.normalizedText.includes('\n')

      const systemInstruction = [
        '당신은 세계사 아카이브 Papyrus의 기구·협의체·조직 등록 전문 어시스턴트입니다.',
        '사용자가 준 이름이나 사료를 바탕으로 등록 양식 JSON을 한국어로 정확히 작성하십시오.',
        '필수 규칙:',
        `1. type은 다음 중 하나입니다: ${ORGANIZATION_TYPES.map((type) => `${type}(${TYPE_LABEL[type]})`).join(', ')}. 국가들이 회원인 상설 기구는 INTERGOVERNMENTAL_ORG, 상설 사무국 없는 정상·장관 협의체나 국가 블록은 MULTILATERAL_FORUM, 상호 방위 조약 동맹은 MILITARY_ALLIANCE입니다.`,
        '2. 대상이 정당이면 belongsElsewhere: POLITICAL_PARTY, 정부 부처·행정기관·의회·위원회 같은 국가 기관이면 GOVERNMENT_AGENCY, 영리 기업이면 COMPANY, 정규군 군종(육·해·공군·루프트바페·크릭스마리네)·최고사령부(OKW·스타프카·대본영)·함대(흑해 함대·연합함대)·집단군·전선군·군단·사단 같은 군부대이면 MILITARY_UNIT로 두고 type에는 가장 가까운 값을 넣으십시오. 아니면 belongsElsewhere는 null입니다.',
        '3. name은 표준 한국어 명칭(예: 북대서양조약기구, 동남아시아국가연합, 성전기사단), shortName은 널리 쓰는 약칭(예: NATO, ASEAN) — 없으면 null, localName은 공식 원어·영문 명칭(예: North Atlantic Treaty Organization, Comité de salut public)입니다.',
        '4. scope: 전 세계 대상이면 INTERNATIONAL, 주권 일부를 넘겨받는 초국가 블록(EU 등)이면 SUPRANATIONAL, 특정 권역(아태·동남아·유럽·북대서양 등)이면 REGIONAL, 한 나라 안이면 NATIONAL, 주·도 단위면 SUBNATIONAL, 도시·지역이면 LOCAL.',
        '5. foundedYear(설립·출범)와 dissolvedYear(해산·소멸)는 정수 연도로, 기원전은 음수로 적으십시오. 지금도 있으면 dissolvedYear는 null. 확실하지 않으면 null.',
        '6. 국제형(INTERGOVERNMENTAL_ORG·MULTILATERAL_FORUM·MILITARY_ALLIANCE)이면 countryMemberships에 회원국·참여국을 적으십시오. 창립 회원국은 role: FOUNDER, 뒤에 가입한 나라는 MEMBER, 옵서버는 OBSERVER, 대화 상대국은 DIALOGUE_PARTNER, 사무국 소재국은 SECRETARIAT_HOST(창립국이기도 하면 FOUNDER 하나만). 그 시기에 존재한 나라를 적고, 이미 없어진 나라(예: 서독, 소련)는 kind: HISTORICAL, 지금 있는 나라는 kind: MODERN입니다.',
        '7. 국제형이 아니면 countryMemberships는 비우고, seatHistoricalCountryName에 활동 당시의 역사 국가(예: 프랑스 제1공화국, 조선), seatCountryName에 그 땅의 현대 국가(예: 프랑스, 대한민국)를 적으십시오.',
        '8. 나라 이름은 아래 "등록된 역사 국가"·"등록된 현대 국가"에 같은 나라가 있으면 반드시 그 이름 그대로(괄호 속 기간은 빼고) 쓰십시오. 목록에 없는 나라도 적어도 됩니다 — 시스템이 못 맞춘 것으로 알려 줍니다.',
        `9. members에는 창립자·초대 수장·대표 지도자 등 이 조직의 핵심 인물을 많아야 ${MAX_MEMBERS}명, roleTitle(예: 초대 사무총장, 의장, 총장, 창립자)과 함께 표준 한국어 이름으로 적으십시오. 모르면 비우십시오.`,
        '10. description은 백과사전 문체로 3~5문장, 200~450자로 쓰십시오 — 설립 배경과 주체, 목적·성격, 조직 구성·본부, 주요 활동과 역사적 의미, 해산 또는 현재 상황을 차례로 담고, 확실하지 않은 사실은 지어내지 마십시오.',
        '11. 모든 칸을 빠짐없이 출력하고 해당 없거나 모르는 값은 null(목록은 빈 배열)로 두십시오.',
      ].join('\n')

      const historicalLine = historicalCountries
        .map((country) => `${country.name}(${periodLabel(country)})`)
        .join(', ')
      const modernLine = modernCountries.map((country) => country.name).join(', ')

      const userPrompt = [
        `등록된 역사 국가: ${historicalLine || '(없음)'}`,
        `등록된 현대 국가: ${modernLine || '(없음)'}`,
        dto.currentType
          ? `사용자가 고른 유형(참고): ${TYPE_LABEL[dto.currentType] ?? dto.currentType}`
          : '',
        contextHistorical || contextModern
          ? `등록 화면의 기준 국가(참고): ${[contextHistorical?.name, contextModern?.name].filter(Boolean).join(' / ')}`
          : '',
        dto.currentName ? `현재 입력된 이름: ${dto.currentName}` : '',
        isBareQuery
          ? `분석 대상 기구·조직(검증된 역사 지식을 적극 활용하여 전체 JSON을 작성하시오): ${piiSession.maskedText.slice(0, 500)}`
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
        rawJson = tryParseJson(restored)
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        if (!rawJson) {
          errorDetail = `모델(${cloudResponse.modelName}) 응답 JSON 파싱 실패`
          fallbackNotice = `AI 모델(${cloudResponse.modelName}) 응답 파싱에 실패했습니다.`
        }
      } catch (err) {
        errorDetail = err instanceof Error ? err.message : String(err)
        this.logger.error(`[assistOrganizationForm] Gemini 호출 실패: ${errorDetail}`)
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
      cleanString(rawJson?.name, 200) ??
      cleanString(dto.currentName, 200) ??
      parsedDoc.documentTitle.slice(0, 200)

    const type: OrganizationAssistType =
      pickEnum(rawJson?.type, ORGANIZATION_TYPES) ??
      guessTypeFromName(name) ??
      dto.currentType ??
      'OTHER'
    const isInternational = INTERNATIONAL_TYPES.has(type)

    const foundedYear = cleanYear(rawJson?.foundedYear)
    let dissolvedYear = cleanYear(rawJson?.dissolvedYear)
    if (foundedYear != null && dissolvedYear != null && dissolvedYear < foundedYear) {
      dissolvedYear = null
    }
    // 나라를 고를 때 기준 해 — 설립 해, 모르면 해산 해
    const referenceYear = foundedYear ?? dissolvedYear

    const unmatchedNotes: string[] = []
    const historicalByName = new Map<string, HistoricalCandidate[]>()
    for (const country of historicalCountries) {
      const key = normalizeOrganizationAssistName(country.name)
      historicalByName.set(key, [...(historicalByName.get(key) ?? []), country])
    }
    const modernByName = new Map(
      modernCountries.map((country) => [normalizeOrganizationAssistName(country.name), country]),
    )
    const findHistorical = (rawName: string) =>
      pickHistoricalByYear(
        historicalByName.get(normalizeOrganizationAssistName(rawName)) ?? [],
        referenceYear,
      )
    const findModern = (rawName: string) =>
      modernByName.get(normalizeOrganizationAssistName(rawName)) ?? null

    // 회원국 — 적힌 종류에서 먼저, 없으면 다른 종류에서 찾는다
    const countryMemberships: OrganizationAssistCountryMembership[] = []
    const unmatchedCountries: string[] = []
    if (isInternational) {
      const seen = new Set<string>()
      const rawMemberships = Array.isArray(rawJson?.countryMemberships)
        ? (rawJson.countryMemberships as unknown[])
        : []
      for (const entry of rawMemberships.slice(0, MAX_MEMBERSHIPS * 2)) {
        if (!entry || typeof entry !== 'object') continue
        const record = entry as Record<string, unknown>
        const countryName = cleanString(record.name, 100)
        if (!countryName) continue
        const role = pickEnum(record.role, COUNTRY_ROLES) ?? 'MEMBER'
        const preferHistorical = record.kind === 'HISTORICAL'
        const historical = findHistorical(countryName)
        const modern = findModern(countryName)
        const matched = preferHistorical
          ? historical
            ? { historical, modern: null }
            : modern
              ? { historical: null, modern }
              : null
          : modern
            ? { historical: null, modern }
            : historical
              ? { historical, modern: null }
              : null
        if (!matched) {
          unmatchedCountries.push(countryName)
          continue
        }
        const key = matched.historical ? `H:${matched.historical.id}` : `C:${matched.modern!.id}`
        if (seen.has(key)) continue
        seen.add(key)
        countryMemberships.push({
          countryId: matched.modern?.id ?? null,
          historicalCountryId: matched.historical?.id ?? null,
          name: matched.historical?.name ?? matched.modern!.name,
          role,
        })
        if (countryMemberships.length >= MAX_MEMBERSHIPS) break
      }
      if (unmatchedCountries.length > 0) {
        unmatchedNotes.push(
          `등록되지 않은 회원국 ${unmatchedCountries.length}곳은 넣지 않았습니다: ${unmatchedCountries.slice(0, 12).join(', ')}${unmatchedCountries.length > 12 ? ' 외' : ''}`,
        )
      }
    }

    // 소재 국가 — 국내형일 때만
    let seatHistoricalCountry: OrganizationAssistCountryRef | null = null
    let seatCountry: OrganizationAssistCountryRef | null = null
    if (!isInternational) {
      const seatHistoricalName = cleanString(rawJson?.seatHistoricalCountryName, 100)
      const seatModernName = cleanString(rawJson?.seatCountryName, 100)
      const historical = seatHistoricalName ? findHistorical(seatHistoricalName) : null
      const modern = seatModernName ? findModern(seatModernName) : null
      seatHistoricalCountry = historical ? { id: historical.id, name: historical.name } : null
      seatCountry = modern ? { id: modern.id, name: modern.name } : null
      if (seatHistoricalName && !historical) {
        unmatchedNotes.push(`소재 역사 국가 "${seatHistoricalName}"가 등록되어 있지 않아 비워 두었습니다.`)
      }
      if (seatModernName && !modern) {
        unmatchedNotes.push(`소재 현대 국가 "${seatModernName}"가 등록되어 있지 않아 비워 두었습니다.`)
      }
    }

    // 인물 — 같은 이름이 하나뿐인 인물에만 잇는다
    const members: OrganizationAssistMember[] = []
    const rawMembers = Array.isArray(rawJson?.members) ? (rawJson.members as unknown[]) : []
    const memberDrafts = rawMembers
      .slice(0, MAX_MEMBERS)
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null
        const record = entry as Record<string, unknown>
        const personName = cleanString(record.name, 30)
        if (!personName) return null
        return { name: personName, roleTitle: cleanString(record.roleTitle, 50) ?? '위원' }
      })
      .filter((draft): draft is { name: string; roleTitle: string } => draft != null)
    if (memberDrafts.length > 0) {
      const persons = await this.prisma.person.findMany({
        where: { ...ownedWhere, name: { in: memberDrafts.map((draft) => draft.name) } },
        select: { id: true, name: true },
      })
      const unmatchedPersons: string[] = []
      const ambiguousPersons: string[] = []
      for (const draft of memberDrafts) {
        const sameName = persons.filter(
          (person) =>
            normalizeOrganizationAssistName(person.name) ===
            normalizeOrganizationAssistName(draft.name),
        )
        if (sameName.length === 1) {
          if (!members.some((member) => member.personId === sameName[0].id)) {
            members.push({ personId: sameName[0].id, name: sameName[0].name, roleTitle: draft.roleTitle })
          }
        } else if (sameName.length > 1) {
          ambiguousPersons.push(draft.name)
        } else {
          unmatchedPersons.push(`${draft.name}(${draft.roleTitle})`)
        }
      }
      if (unmatchedPersons.length > 0) {
        unmatchedNotes.push(`등록되지 않은 인물은 넣지 않았습니다: ${unmatchedPersons.join(', ')}`)
      }
      if (ambiguousPersons.length > 0) {
        unmatchedNotes.push(`같은 이름의 인물이 여럿이라 직접 골라 주세요: ${ambiguousPersons.join(', ')}`)
      }
    }

    // 이미 등록된 같은 기구 — 이름·약칭·별칭 비교
    const shortName = cleanString(rawJson?.shortName, 50)
    const localName = cleanString(rawJson?.localName, 200)
    const ownKeys = new Set(
      [name, shortName, localName]
        .filter((value): value is string => !!value)
        .map(normalizeOrganizationAssistName)
        .filter((key) => key.length >= 2),
    )
    const duplicate = organizations.find((organization) =>
      [organization.name, organization.shortName, ...organization.aliases.map((alias) => alias.name)]
        .filter((value): value is string => !!value)
        .some((value) => ownKeys.has(normalizeOrganizationAssistName(value))),
    )

    const belongsElsewhere =
      pickEnum(rawJson?.belongsElsewhere, ELSEWHERE_TYPES) ??
      (!duplicate && looksLikeRegularMilitaryUnit(name) ? 'MILITARY_UNIT' : null)

    const latencyMs = Date.now() - startedAt
    const diagnostics: string[] = [`처리 모델: ${modelName} (${latencyMs}ms)`]
    if (fallbackNotice) diagnostics.push(fallbackNotice)
    if (errorDetail) diagnostics.push(`오류 상세: ${errorDetail}`)
    if (duplicate) diagnostics.push(`이미 등록된 "${duplicate.name}"와 같은 기구일 수 있습니다.`)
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
        ? `[기구·조직 도우미 · 오류 폴백] ${name} · ${errorDetail.slice(0, 300)}`
        : `[기구·조직 도우미] ${name} (${TYPE_LABEL[type]})`,
    })

    return {
      type,
      belongsElsewhere,
      name,
      shortName,
      localName,
      scope: pickEnum(rawJson?.scope, SCOPES),
      foundedYear,
      dissolvedYear,
      description: clipToSentence(cleanString(rawJson?.description, 2000), 1200),
      seatHistoricalCountry,
      seatCountry,
      countryMemberships,
      members,
      duplicateOf: duplicate ? { id: duplicate.id, name: duplicate.name } : null,
      unmatchedNotes,
      modelName,
      fallbackNotice,
      errorDetail,
      diagnostics,
      latencyMs,
    }
  }
}
