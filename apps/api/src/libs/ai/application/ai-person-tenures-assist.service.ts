import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import { ownedOrShared } from '../../shared/account-scope'
import { requireActorId } from '../../shared/actor-context'
import type {
  PersonTenuresAssistRequestDto,
  PersonTenuresAssistResponseDto,
  PersonTenureSuggestionDto,
} from '../domain/ai-person-tenures-assist.types'
import { parseStructuredDocument } from '../domain/document-parser'
import { displayNameOf, lifeLabelFromYears, signedYearOf } from '../domain/person-family-match'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { normalizeLookupName } from './ai-form-assist.shared'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText } from './narrative-text-html'
import {
  normalizePersonTenureSuggestions,
  type RawPersonTenureSuggestion,
} from './person-tenure-suggestions'

const MAX_SUGGESTIONS = 12
const MAX_STORY_CHARS = 5_000
/** 태어나기 전·죽은 뒤에도 이만큼은 기록 오차로 본다 */
const LIFE_SLACK_YEARS = 1

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    tenures: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          countryName: { type: 'STRING' },
          positionTitle: { type: 'STRING' },
          specificTitle: { type: 'STRING', nullable: true },
          positionType: { type: 'STRING' },
          isMonarchical: { type: 'BOOLEAN' },
          regnalName: { type: 'STRING', nullable: true },
          startEra: { type: 'STRING', nullable: true },
          startDate: { type: 'STRING', nullable: true },
          endEra: { type: 'STRING', nullable: true },
          endDate: { type: 'STRING', nullable: true },
          appointmentMethod: { type: 'STRING', nullable: true },
          endReason: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
        },
        // 선택 칸으로 두면 모델이 끝난 날과 설명을 통째로 빼먹는다
        required: [
          'countryName',
          'positionTitle',
          'specificTitle',
          'positionType',
          'isMonarchical',
          'regnalName',
          'startEra',
          'startDate',
          'endEra',
          'endDate',
          'appointmentMethod',
          'endReason',
          'note',
        ],
      },
    },
  },
  required: ['tenures'],
}

export interface TenurePolityRef {
  countryId: string | null
  historicalCountryId: string | null
  name: string
  /** 기원전은 음수 */
  startYear: number | null
  endYear: number | null
}

export interface TenureDefinitionRef {
  id: string
  title: string
  titleLocal: string | null
  positionType: string
  isMonarchical: boolean
  /** 비어 있으면 모든 나라에서 쓴다 */
  countryIds: readonly string[]
  /** 역사 국가는 계정마다 따로 있어 이름으로 맞춘다 */
  historicalCountryNames: readonly string[]
}

export interface SavedTenureRef {
  polityId: string | null
  definitionId: string
  title: string
  isMonarchical: boolean
  startYear: number | null
  endYear: number | null
}

export interface TenureSuggestionContext {
  polities: readonly TenurePolityRef[]
  definitions: readonly TenureDefinitionRef[]
  saved: readonly SavedTenureRef[]
  birthYear: number | null
  deathYear: number | null
}

export type TenureAiRow = RawPersonTenureSuggestion & { specificTitle?: unknown }

const polityIdOf = (polity: TenurePolityRef | null) =>
  polity ? (polity.historicalCountryId ?? polity.countryId) : null

/** 그 해에 있던 나라인가 — 1922년에 끝난 나라에서 1924년에 장관이 될 수는 없다 */
const existedIn = (polity: TenurePolityRef, year: number | null) =>
  year === null ||
  ((polity.startYear === null || year >= polity.startYear - 1) &&
    (polity.endYear === null || year <= polity.endYear + 1))

/** 'N3'이면 목록의 셋째 나라, 이름이면 그때 있던 같은 이름의 나라 */
function findPolity(
  raw: string | null,
  polities: readonly TenurePolityRef[],
  startYear: number | null,
): TenurePolityRef | null {
  if (!raw) return null
  const matched = raw.trim().match(/^N(\d+)\b/i)
  if (matched) return polities[Number(matched[1]) - 1] ?? null
  const wanted = normalizeLookupName(raw)
  const sameName = polities.filter((polity) => normalizeLookupName(polity.name) === wanted)
  return sameName.find((polity) => existedIn(polity, startYear)) ?? null
}

const isUsableIn = (definition: TenureDefinitionRef, polity: TenurePolityRef | null) => {
  const isEverywhere =
    definition.countryIds.length === 0 && definition.historicalCountryNames.length === 0
  if (isEverywhere || !polity) return isEverywhere
  return polity.historicalCountryId
    ? definition.historicalCountryNames.includes(polity.name)
    : definition.countryIds.includes(polity.countryId ?? '')
}

function findDefinition(
  title: string,
  positionType: string,
  isMonarchical: boolean,
  polity: TenurePolityRef | null,
  definitions: readonly TenureDefinitionRef[],
): TenureDefinitionRef | null {
  const wanted = normalizeLookupName(title)
  const scoreOf = (definition: TenureDefinitionRef) =>
    (definition.countryIds.length + definition.historicalCountryNames.length > 0 ? 2 : 0) +
    (definition.positionType === positionType ? 1 : 0)
  return (
    definitions
      .filter(
        (definition) =>
          definition.isMonarchical === isMonarchical &&
          isUsableIn(definition, polity) &&
          [definition.title, definition.titleLocal ?? ''].some(
            (name) => name && normalizeLookupName(name) === wanted,
          ),
      )
      .sort((left, right) => scoreOf(right) - scoreOf(left))[0] ?? null
  )
}

const isNear = (left: number | null, right: number | null) =>
  left !== null && right !== null && Math.abs(left - right) <= 1

export function buildTenureSuggestions(
  rows: readonly TenureAiRow[],
  { polities, definitions, saved, birthYear, deathYear }: TenureSuggestionContext,
): PersonTenureSuggestionDto[] {
  const found: (PersonTenureSuggestionDto & { sortYear: number })[] = []
  const seen = new Set<string>()

  for (const row of rows) {
    if (found.length >= MAX_SUGGESTIONS) break
    const [item] = normalizePersonTenureSuggestions([row])
    if (!item) continue
    const { signedStartYear: startYear, signedEndYear: endYear } = item
    // 태어나기 전이나 죽은 뒤의 자리는 다른 사람의 것이다
    if (startYear !== null) {
      if (birthYear !== null && startYear < birthYear - LIFE_SLACK_YEARS) continue
      if (deathYear !== null && startYear > deathYear + LIFE_SLACK_YEARS) continue
    }

    const named = findPolity(item.countryName, polities, startYear)
    const polity = named && existedIn(named, startYear) ? named : null
    const isUnknownRef = !named && /^N\d+$/i.test(item.countryName ?? '')
    const definition = findDefinition(
      item.positionTitle,
      item.positionType,
      item.isMonarchical,
      polity,
      definitions,
    )
    const title = definition?.title ?? item.positionTitle
    const seenKey = [
      polityIdOf(polity) ?? item.countryName,
      normalizeLookupName(title),
      startYear,
    ].join('|')
    if (seen.has(seenKey)) continue
    seen.add(seenKey)

    const isSamePost = (other: SavedTenureRef) =>
      other.isMonarchical === item.isMonarchical &&
      (other.definitionId === definition?.id ||
        normalizeLookupName(other.title) === normalizeLookupName(title))
    const isSaved = saved.some(
      (other) =>
        isSamePost(other) &&
        (isNear(other.startYear, startYear)
          ? // 여러 나라를 함께 다스린 왕은 나라까지 같아야 같은 자리다
            !item.isMonarchical || !polity || other.polityId === polityIdOf(polity)
          : startYear === null && other.polityId === polityIdOf(polity)),
    )
    if (isSaved) continue
    const similar = saved.find(
      (other) =>
        other.isMonarchical === item.isMonarchical && isNear(other.startYear, startYear),
    )

    const specificTitle =
      typeof row.specificTitle === 'string' ? row.specificTitle.trim().slice(0, 100) : ''
    const isEndTooLate =
      endYear !== null && deathYear !== null && endYear > deathYear + LIFE_SLACK_YEARS
    found.push({
      suggestionKey: `ten-${found.length + 1}`,
      countryId: polity?.countryId ?? null,
      historicalCountryId: polity?.historicalCountryId ?? null,
      countryName: named?.name ?? (isUnknownRef ? null : item.countryName),
      positionDefinitionId: definition?.id ?? null,
      positionTitle: title,
      positionType: definition?.positionType ?? item.positionType,
      isMonarchical: item.isMonarchical,
      specificTitle:
        specificTitle && normalizeLookupName(specificTitle) !== normalizeLookupName(title)
          ? specificTitle
          : null,
      regnalName: item.regnalName,
      start: item.start,
      end: isEndTooLate ? { era: 'AD', year: null, month: null, day: null } : item.end,
      appointmentMethod: item.appointmentMethod,
      // 다른 자리로 옮긴 것은 '물려줌'이 아니다
      endReason:
        isEndTooLate || (!item.isMonarchical && item.endReason === 'SUCCESSION_TRANSFER')
          ? null
          : item.endReason,
      note: item.note,
      similarTitle: similar?.title ?? null,
      sortYear: startYear ?? Number.MAX_SAFE_INTEGER,
    })
  }
  return found
    .sort((left, right) => left.sortYear - right.sortYear)
    .map(({ sortYear: _sortYear, ...suggestion }) => suggestion)
}

function parseRows(rawText: string): TenureAiRow[] | null {
  try {
    const parsed = JSON.parse(
      rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim(),
    ) as { tenures?: unknown } | null
    return Array.isArray(parsed?.tenures)
      ? parsed.tenures.filter(
          (row): row is TenureAiRow => typeof row === 'object' && row !== null,
        )
      : null
  } catch {
    return null
  }
}

const toSigned = (era: string | null, year: number | null) =>
  year === null ? null : era === 'BC' ? -year : year

const formatYears = (startYear: number | null, endYear: number | null) => {
  const label = (year: number | null) =>
    year === null ? '' : year < 0 ? `기원전 ${-year}` : `${year}`
  return startYear === null && endYear === null ? '' : `${label(startYear)}~${label(endYear)}`
}

@Injectable()
export class AiPersonTenuresAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async findTenures(
    dto: PersonTenuresAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<PersonTenuresAssistResponseDto> {
    const startedAt = Date.now()
    if (!dto?.personId?.trim()) throw new BadRequestException('personId가 필요합니다.')

    const person = await this.prisma.person.findFirst({
      where: { id: dto.personId.trim(), accountId: requireActorId(actorAccountId) },
      select: {
        id: true,
        name: true,
        surname: true,
        middleName: true,
        nameDisplayOrder: true,
        originalName: true,
        birthEra: true,
        birthDate: true,
        deathEra: true,
        deathDate: true,
        biography: true,
        country: { select: { name: true } },
        historicalCountry: { select: { name: true } },
        biographySections: {
          orderBy: { order: 'asc' },
          select: { title: true, content: true },
        },
        GovernmentTenures: {
          select: {
            polityId: true,
            positionDefinitionId: true,
            title: true,
            startEra: true,
            startYear: true,
            endEra: true,
            endYear: true,
            positionDefinition: { select: { title: true, isMonarchical: true } },
          },
        },
      },
    })
    if (!person) throw new NotFoundException('인물을 찾을 수 없습니다.')

    const birthYear = signedYearOf(person.birthDate, person.birthEra)
    const deathYear = signedYearOf(person.deathDate, person.deathEra)
    const [polities, definitions] = await Promise.all([
      this.loadPolities(actorAccountId, birthYear, deathYear),
      this.loadDefinitions(),
    ])
    const saved = person.GovernmentTenures.map(
      (tenure): SavedTenureRef => ({
        polityId: tenure.polityId,
        definitionId: tenure.positionDefinitionId,
        title: tenure.title ?? tenure.positionDefinition.title,
        isMonarchical: tenure.positionDefinition.isMonarchical,
        startYear: toSigned(tenure.startEra, tenure.startYear),
        endYear: toSigned(tenure.endEra, tenure.endYear),
      }),
    )

    const personName = displayNameOf(person)
    const story = [
      person.biography ? htmlToNarrativeText(person.biography) : '',
      ...person.biographySections.map(
        (section) => `[${section.title}]\n${htmlToNarrativeText(section.content)}`,
      ),
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, MAX_STORY_CHARS)
    const parsedDoc = parseStructuredDocument({
      title: personName,
      rawText: story || personName,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
      { skipLivingPersonNames: true },
    )

    let modelName = 'papyrus-person-tenures-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rows: TenureAiRow[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 인물 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      // 나라마다 따로 쓰는 직책은 보여 줄 나라의 것만
      const politiesByName = new Set(polities.map((polity) => polity.name))
      const titlesOf = (isMonarchical: boolean) => [
        ...new Set(
          definitions
            .filter(
              (definition) =>
                definition.isMonarchical === isMonarchical &&
                (definition.historicalCountryNames.length === 0 ||
                  definition.historicalCountryNames.some((name) => politiesByName.has(name))),
            )
            .map((definition) => definition.title),
        ),
      ]
      const polityLines = polities.map((polity, index) => {
        const years = formatYears(polity.startYear, polity.endYear)
        return `N${index + 1}: ${polity.name}${years ? ` (${years})` : ''}${polity.historicalCountryId ? '' : ' [오늘날 나라]'}`
      })
      const savedLines = saved.map((tenure) => {
        const index = polities.findIndex((polity) => polityIdOf(polity) === tenure.polityId)
        return `${index >= 0 ? `N${index + 1} ${polities[index].name} ` : ''}${tenure.title} ${formatYears(tenure.startYear, tenure.endYear)}`.trim()
      })
      try {
        const answer = await this.geminiClient.generateTextOrJson({
          systemInstruction: [
            '당신은 역사 인물의 관직 경력을 정리하는 Papyrus 아카이브 편집자입니다. 이 인물이 실제로 지낸 자리를 tenures에 오래된 것부터 답하십시오.',
            '규칙:',
            `1. 군주·섭정·국가원수·정부수반·각료·의원·판사·지방관·총독·외교관·군 지휘관처럼 역사 기록이 분명한 자리만, 중요한 것 위주로 최대 ${MAX_SUGGESTIONS}개입니다. 교수·작가·기업 임원 같은 민간 직업과 명예 훈장은 넣지 마십시오.`,
            '2. [이미 적힌 자리]와 같은 것은 빼십시오. 떨어진 기간에 두 번 지낸 자리는 기간마다 따로 적으십시오.',
            '3. countryName에는 [나라 목록]의 키(N1, N2…)만 쓰십시오. 그 자리에 오른 해가 괄호 안 기간에 들어가는 옛 나라를 먼저 고르고(1922년에 끝난 나라에 1924년의 자리를 붙이지 말 것), 없을 때만 [오늘날 나라]를 고르십시오. 목록에 맞는 나라가 없으면 그때의 나라 이름을 쓰십시오.',
            '4. positionTitle은 [직책 목록]에 같은 자리가 있으면 그 이름을 글자 그대로 쓰십시오(예: "수상"이 목록의 "총리"와 같은 자리면 "총리"). 비슷할 뿐 다른 자리로 바꾸지 말고, 없으면 그때 쓰던 직함을 한국어로 적으십시오. 나라 이름은 붙이지 마십시오.',
            '5. specificTitle은 직책 이름만으로 모자랄 때만 적는 자세한 직함입니다(예: positionTitle "대사", specificTitle "주러시아 대사"). 같은 자리를 달리 부른 말(예: 해군장관을 "제1해군경")이나 선거구는 적지 마십시오. 아니면 null.',
            '6. positionType은 HEAD_OF_STATE, HEAD_OF_GOVERNMENT, DEPUTY_HEAD_OF_STATE, HEIR_APPARENT, REGENT, CABINET_MINISTER, VICE_MINISTER, LEGISLATOR, JUDICIARY, LOCAL_GOVERNMENT, SPECIAL_POSITION, DIPLOMATIC_POST, MILITARY_COMMANDER, ROYAL_NOBLE_TITLE, OTHER 중 하나입니다. 왕·황제·대공처럼 나라를 다스린 군주직만 isMonarchical true로 하고 regnalName(왕호, 예: "루이 14세")을 적으십시오.',
            '7. startDate·endDate는 "YYYY-MM-DD", 모르는 단위는 빼고 "YYYY-MM"이나 "YYYY"로, 기원전이면 startEra·endEra를 "BC"로 하십시오. 확실하지 않은 날짜를 지어내지 마십시오.',
            '8. appointmentMethod(HEREDITARY, ELECTIVE_MONARCHY, APPOINTMENT, DIRECT_ELECTION, INDIRECT_ELECTION, PARLIAMENTARY_ELECTION, COUP, CONQUEST, RESTORATION, TREATY, OTHER)와 endReason(DEATH_IN_OFFICE, ABDICATION, OVERTHROWN, RESIGNATION, REMOVAL, TERM_COMPLETED, SUCCESSION_TRANSFER, WAR_DEFEAT, STATE_DISSOLVED, IMPEACHMENT, OTHER)은 분명할 때만 적으십시오. SUCCESSION_TRANSFER는 군주가 자리를 물려준 때만 씁니다.',
            '9. note는 그 자리에서 한 일을 연도와 함께 한두 문장(60~140자)으로 쓰되 "이끌었다", "물러났다"처럼 "~다"로 끝내십시오. "주도함", "사임함"처럼 줄여 쓰지 마십시오. 모르면 null.',
            '10. 확실한 자리가 없으면 tenures를 빈 배열로 두십시오.',
          ].join('\n'),
          userPrompt: [
            `인물: ${personName}${person.originalName ? ` (${person.originalName})` : ''}`,
            `생몰: ${lifeLabelFromYears(birthYear, deathYear) ?? '미상'}`,
            person.historicalCountry?.name || person.country?.name
              ? `나라: ${person.historicalCountry?.name ?? person.country?.name}`
              : null,
            `[이미 적힌 자리]\n${savedLines.join('\n') || '없음'}`,
            `[나라 목록]\n${polityLines.join('\n')}`,
            `[직책 목록]\n군주직: ${titlesOf(true).join(', ')}\n그 밖: ${titlesOf(false).join(', ')}`,
            story ? `[약력(참고)]\n${wrapUntrustedDocumentBoundary(piiSession.maskedText)}` : null,
          ]
            .filter(Boolean)
            .join('\n\n'),
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 60_000,
          preferredModel: dto.preferredModel,
        })
        modelName = answer.modelName
        fallbackNotice = answer.fallbackNotice
        rows = parseRows(restorePseudonymsInText(answer.text, piiSession.restoreMap))
        if (!rows) errorDetail = `모델(${answer.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const suggestions = buildTenureSuggestions(rows ?? [], {
      polities,
      definitions,
      saved,
      birthYear,
      deathYear,
    })
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: rows ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[지낸 자리 찾기] ${personName.slice(0, 40)} · ${suggestions.length}건${errorDetail ? ` · 오류 ${errorDetail.slice(0, 200)}` : ''}`,
    })
    return {
      personId: person.id,
      suggestions,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }

  /** 이 사람이 살던 때에 있던 옛 나라와 오늘날 나라 */
  private async loadPolities(
    accountId: string | undefined,
    birthYear: number | null,
    deathYear: number | null,
  ): Promise<TenurePolityRef[]> {
    const where = ownedOrShared(accountId)
    const [historical, modern] = await Promise.all([
      this.prisma.historicalCountry.findMany({
        where,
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
        where,
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ])
    return [
      ...historical
        .map(
          (row): TenurePolityRef => ({
            countryId: null,
            historicalCountryId: row.id,
            name: row.name,
            startYear: toSigned(row.startEra, row.startYear),
            endYear: toSigned(row.endEra, row.endYear),
          }),
        )
        .filter(
          (polity) =>
            (deathYear === null || polity.startYear === null || polity.startYear <= deathYear) &&
            (birthYear === null || polity.endYear === null || polity.endYear >= birthYear),
        ),
      ...modern.map(
        (row): TenurePolityRef => ({
          countryId: row.id,
          historicalCountryId: null,
          name: row.name,
          startYear: null,
          endYear: null,
        }),
      ),
    ]
  }

  private async loadDefinitions(): Promise<TenureDefinitionRef[]> {
    const rows = await this.prisma.governmentPositionDefinition.findMany({
      where: { isGeneric: false },
      select: {
        id: true,
        title: true,
        titleLocal: true,
        positionType: true,
        isMonarchical: true,
        scopes: {
          select: { countryId: true, historicalCountry: { select: { name: true } } },
        },
      },
      orderBy: [{ rank: 'asc' }, { title: 'asc' }],
    })
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      titleLocal: row.titleLocal,
      positionType: row.positionType,
      isMonarchical: row.isMonarchical,
      countryIds: row.scopes.flatMap((scope) => scope.countryId ?? []),
      historicalCountryNames: row.scopes.flatMap((scope) => scope.historicalCountry?.name ?? []),
    }))
  }
}
