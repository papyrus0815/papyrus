import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  EthnicityCountriesAssistRequestDto,
  EthnicityCountriesAssistResponseDto,
  EthnicityCountryCandidateDto,
  EthnicityFormAssistRequestDto,
  EthnicityFormAssistResponseDto,
  EthnicityPresenceDraftDto,
  EthnicityPresencesAssistRequestDto,
  EthnicityPresencesAssistResponseDto,
} from '../domain/ai-ethnicity-assist.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  type AiEthnicityCountryMention,
  type AiEthnicityForm,
  classifyEthnicityCountry,
  findEthnicityByName,
  parseAiEthnicityCountries,
  parseAiEthnicityForm,
  selfAndDescendantIds,
} from '../domain/ethnicity-assist-match'
import {
  periodLabelFromYears,
  searchNamesFor,
  toTransitionMatchDto,
  type TransitionCountryRow,
} from '../domain/historical-transition-match'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import {
  comparePresences,
  normalizePresence,
  signedYearOf,
} from '../../ethnicity/domain/ethnicity-presence'
import { AiSecurityAuditService } from './ai-security-audit.service'

const FORM_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    nameLocal: { type: 'STRING', nullable: true },
    description: { type: 'STRING' },
    parentName: { type: 'STRING', nullable: true },
  },
  required: ['name', 'description'],
}

const PRESENCES_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    languageFamily: { type: 'STRING', nullable: true },
    legacyNote: { type: 'STRING', nullable: true },
    presences: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['ORIGIN', 'HOMELAND', 'MIGRATION', 'SETTLEMENT'] },
          startYear: { type: 'INTEGER', nullable: true },
          endYear: { type: 'INTEGER', nullable: true },
          regionLabel: { type: 'STRING' },
          latitude: { type: 'NUMBER', nullable: true },
          longitude: { type: 'NUMBER', nullable: true },
          radiusKm: { type: 'INTEGER', nullable: true },
          path: {
            type: 'ARRAY',
            nullable: true,
            items: { type: 'ARRAY', items: { type: 'NUMBER' } },
          },
          note: { type: 'STRING' },
        },
        // 선택 값도 required로 — 빼면 모델이 좌표·경로를 아예 생략한다 (값이 없으면 null)
        required: ['kind', 'startYear', 'endYear', 'regionLabel', 'latitude', 'longitude', 'radiusKm', 'path', 'note'],
        propertyOrdering: ['kind', 'startYear', 'endYear', 'regionLabel', 'latitude', 'longitude', 'radiusKm', 'path', 'note'],
      },
    },
  },
  required: ['languageFamily', 'legacyNote', 'presences'],
}

const MAX_PRESENCE_DRAFTS = 12

const normalizeRegion = (label: string) => label.toLowerCase().replace(/[\s·,.()-]/g, '')

const COUNTRIES_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    countries: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['historical', 'modern'] },
          name: { type: 'STRING' },
          originalName: { type: 'STRING', nullable: true },
          startYear: { type: 'INTEGER', nullable: true },
          endYear: { type: 'INTEGER', nullable: true },
          role: { type: 'STRING', enum: ['FOUNDER', 'MAJOR'] },
          evidence: { type: 'STRING' },
        },
        required: ['kind', 'name', 'role', 'evidence'],
      },
    },
  },
  required: ['countries'],
}

const HISTORICAL_ROW_SELECT = {
  id: true,
  name: true,
  enName: true,
  startEra: true,
  startYear: true,
  endEra: true,
  endYear: true,
} as const

const MAX_INPUT_CHARS = 1_500

@Injectable()
export class AiEthnicityAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  /** 등록 폼 — 이름·원어명·설명·상위 민족을 채운다 */
  async assistForm(
    dto: EthnicityFormAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EthnicityFormAssistResponseDto> {
    const startedAt = Date.now()
    const ethnicities = await this.prisma.ethnicity.findMany({
      select: { id: true, name: true, nameLocal: true, parentId: true },
      orderBy: { name: 'asc' },
    })
    const excludedParents = selfAndDescendantIds(ethnicities, dto.editingEthnicityId)
    const inputText = (dto.promptOrText ?? '').trim().slice(0, MAX_INPUT_CHARS)
    const parsedDoc = parseStructuredDocument({ title: dto.currentName ?? '민족', rawText: inputText || '민족' })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId, {
      skipLivingPersonNames: true,
    })

    let modelName = 'papyrus-ethnicity-form-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let form: AiEthnicityForm | null = null

    if (!inputText) {
      errorDetail = '민족 이름이나 설명을 넣어 주세요.'
    } else if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 글은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 속 민족·종족 집단을 정리하는 Papyrus 아카이브 편집자입니다. 주어진 민족 하나를 JSON으로 답하십시오.',
        'name: 가장 널리 쓰이는 한국어 이름(예: 동게르만족, 고트족, 슬라브족, 훈족). 입력이 설명 글이면 그 글이 다루는 민족 하나.',
        'nameLocal: 영어 학술명(예: East Germanic peoples, Goths). 모르면 null.',
        'description: 2~3문장, 80~200자. 언어 계통, 주된 거주지·이동, 세운 나라나 후손을 연도와 함께. 학설이 갈리면 그렇다고 쓰십시오.',
        'parentName: 이 민족을 포함하는 바로 위 민족 갈래(예: 고트족 → 동게르만족, 동게르만족 → 게르만족). 가장 큰 갈래이면 null. 아래 [등록된 민족]에 맞는 갈래가 있으면 그 이름 그대로 쓰십시오.',
        '확실하지 않은 사실은 쓰지 마십시오.',
      ].join('\n')
      const userPrompt = [
        dto.currentName ? `폼의 이름: ${dto.currentName}` : null,
        `[등록된 민족] ${ethnicities.map((row) => row.name).join(', ') || '없음'}`,
        '[입력]',
        wrapUntrustedDocumentBoundary(piiSession.maskedText),
      ]
        .filter(Boolean)
        .join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: FORM_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 35_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        form = parseAiEthnicityForm(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!form) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const matchedParent = form ? findEthnicityByName(ethnicities, form.parentName, excludedParents) : null
    const duplicate = form
      ? findEthnicityByName(ethnicities, form.name, new Set(dto.editingEthnicityId ? [dto.editingEthnicityId] : []))
      : null
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: form ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[민족 등록] ${(form?.name ?? inputText).slice(0, 40)}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return {
      name: form?.name ?? null,
      nameLocal: form?.nameLocal ?? null,
      description: form?.description ?? null,
      parentName: form?.parentName ?? null,
      matchedParent: matchedParent ? { id: matchedParent.id, name: matchedParent.name } : null,
      duplicateOf: duplicate ? { id: duplicate.id, name: duplicate.name } : null,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }

  /** 상세 패널 — 이 민족이 세웠거나 주요 구성 민족이었던 나라를 찾아 DB 나라와 맞춘다 */
  async findCountries(
    dto: EthnicityCountriesAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EthnicityCountriesAssistResponseDto> {
    const startedAt = Date.now()
    const ethnicity = await this.prisma.ethnicity.findUnique({
      where: { id: dto.ethnicityId },
      select: {
        id: true,
        name: true,
        nameLocal: true,
        description: true,
        parent: { select: { name: true } },
        countries: { select: { id: true, name: true } },
        historicalCountries: { select: { id: true, name: true } },
      },
    })
    if (!ethnicity) throw new NotFoundException('민족을 찾을 수 없습니다.')
    // 하위 갈래(그 아래까지) — 그 갈래가 세운 나라는 하위 갈래 쪽에 잇는다
    const allEthnicities = await this.prisma.ethnicity.findMany({
      select: { id: true, name: true, nameLocal: true, parentId: true },
    })
    const descendantNames = allEthnicities
      .filter((row) => row.id !== ethnicity.id && selfAndDescendantIds(allEthnicities, ethnicity.id).has(row.id))
      .map((row) => row.name)

    const description = (ethnicity.description ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    const parsedDoc = parseStructuredDocument({
      title: ethnicity.name,
      rawText: description.slice(0, MAX_INPUT_CHARS) || ethnicity.name,
    })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId, {
      skipLivingPersonNames: true,
    })

    let modelName = 'papyrus-ethnicity-countries-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let mentions: AiEthnicityCountryMention[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const linkedNames = [...ethnicity.historicalCountries, ...ethnicity.countries].map((row) => row.name)
      const systemInstruction = [
        '당신은 역사 속 민족과 나라의 관계를 정리하는 Papyrus 아카이브 편집자입니다. 주어진 민족이 세웠거나 주요 구성 민족이었던 나라를 countries 배열로 답하십시오(최대 12).',
        'kind: historical(지금은 없는 역사 국가 — 예: 서고트 왕국, 프랑크 왕국, 키예프 루스) 또는 modern(지금 있는 나라 — 예: 독일, 폴란드).',
        'name: 가장 널리 쓰이는 한국어 나라 이름. originalName: 영어 이름. historical이면 startYear·endYear(존속기간, 기원전은 음수)를 반드시 채우십시오 — 같은 이름의 나라를 가려내는 데 씁니다. modern이면 null.',
        'role: FOUNDER(이 민족이 세운 나라) 또는 MAJOR(세우지는 않았지만 인구·지배층의 주요 구성 민족이었던 나라).',
        'evidence: 그 관계를 보여 주는 사실 한 문장(연도 포함, 40~120자).',
        '규칙: 소수 민족으로 잠깐 살았던 나라, 정복당해 지배받기만 한 나라는 넣지 마십시오. 확실한 것만, 지어내지 마십시오. 지역 이름·학술 용어(예: 게르마니아)는 나라가 아니니 넣지 마십시오.',
        '[하위 갈래]에 적힌 민족이 세웠거나 주로 이룬 나라(예: 게르만족이면 고트족의 서고트 왕국)는 그 하위 갈래에 잇는 것이 맞으니 넣지 마십시오. 이 민족 이름으로 직접 이어지는 나라만 넣으십시오.',
        '이미 연결된 나라도 맞으면 그대로 넣으십시오(확인용).',
      ].join('\n')
      const userPrompt = [
        `민족: ${ethnicity.name}${ethnicity.nameLocal ? ` (${ethnicity.nameLocal})` : ''}`,
        ethnicity.parent ? `상위 갈래: ${ethnicity.parent.name}` : null,
        descendantNames.length > 0 ? `[하위 갈래] ${descendantNames.join(', ')}` : null,
        `지금 연결된 나라: ${linkedNames.join(', ') || '없음'}`,
        description ? '[설명(참고)]' : null,
        description ? wrapUntrustedDocumentBoundary(piiSession.maskedText) : null,
      ]
        .filter(Boolean)
        .join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: COUNTRIES_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 35_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        mentions = parseAiEthnicityCountries(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!mentions) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const candidates = mentions
      ? await this.matchCountries(actorAccountId, mentions, {
          historical: new Set(ethnicity.historicalCountries.map((row) => row.id)),
          modern: new Set(ethnicity.countries.map((row) => row.id)),
        })
      : []
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: mentions ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[민족 관련 국가] ${ethnicity.name.slice(0, 40)} · 후보 ${candidates.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return { candidates, modelName, fallbackNotice, errorDetail, latencyMs }
  }

  /**
   * 기원지·거주지·이동·정착 초안 + 언어 계통·이후.
   * 이어진 역사 국가의 연도·위치를 알려 주어 지도에서 나라 점과 어긋나지 않게 한다. 저장은 화면에서 고른 것만.
   */
  async draftPresences(
    dto: EthnicityPresencesAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EthnicityPresencesAssistResponseDto> {
    const startedAt = Date.now()
    const ethnicity = await this.prisma.ethnicity.findUnique({
      where: { id: dto.ethnicityId },
      select: {
        id: true,
        name: true,
        nameLocal: true,
        description: true,
        languageFamily: true,
        parent: { select: { name: true } },
        historicalCountries: {
          select: {
            name: true,
            startYear: true,
            startEra: true,
            endYear: true,
            endEra: true,
            latitude: true,
            longitude: true,
          },
        },
        presences: { select: { kind: true, regionLabel: true, startYear: true, endYear: true } },
      },
    })
    if (!ethnicity) throw new NotFoundException('민족을 찾을 수 없습니다.')

    const description = (ethnicity.description ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    const parsedDoc = parseStructuredDocument({
      title: ethnicity.name,
      rawText: description.slice(0, MAX_INPUT_CHARS) || ethnicity.name,
    })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId, {
      skipLivingPersonNames: true,
    })

    let modelName = 'papyrus-ethnicity-presences-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let parsed: { languageFamily: string | null; legacyNote: string | null; presences: unknown[] } | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const yearLabel = (year: number | null) => (year == null ? '?' : year < 0 ? `기원전 ${-year}` : String(year))
      const countryLines = ethnicity.historicalCountries
        .map((country) => ({
          name: country.name,
          start: signedYearOf(country.startYear, country.startEra),
          end: signedYearOf(country.endYear, country.endEra),
          latitude: country.latitude,
          longitude: country.longitude,
        }))
        .sort((left, right) => (left.start ?? Infinity) - (right.start ?? Infinity))
        .map(
          (country) =>
            `- ${country.name} (${yearLabel(country.start)}–${yearLabel(country.end)})${
              country.latitude != null ? ` @ ${String(country.latitude)}, ${String(country.longitude)}` : ''
            }`,
        )
      const recordedLines = ethnicity.presences.map(
        (presence) => `- ${presence.kind} ${presence.regionLabel} (${yearLabel(presence.startYear)}–${yearLabel(presence.endYear)})`,
      )
      const systemInstruction = [
        '당신은 민족의 기원과 이동을 지도로 정리하는 Papyrus 아카이브 편집자입니다. 주어진 민족이 어디서 왔고, 시기별로 어디에 살았고, 언제 어디로 옮겨 어디에 정착했는지 presences 배열로 답하십시오(4~10개, 시간 순).',
        'kind: ORIGIN(기원지 — 처음 나타난 곳, 1개), HOMELAND(주 거주지 — 한 시기에 주로 살던 지역), MIGRATION(이동 — 어디서 어디로), SETTLEMENT(정착 — 이동을 마치고 자리 잡은 곳).',
        'startYear·endYear: 그 상태의 시작·끝 연도. 기원전은 음수(기원전 500년 = -500). 모르면 null — 지어내지 마십시오. 이동은 이동한 해(또는 기간).',
        'regionLabel: 한국어 지역 이름(예: 비스와강 하류, 흑해 북안, 판노니아, 이베리아 반도). 현대 나라 이름보다 그 시대의 지역 이름을 쓰십시오.',
        'ORIGIN·HOMELAND·SETTLEMENT: latitude·longitude는 그 지역의 대략적인 중심(소수점 한두 자리), radiusKm는 그 지역을 덮는 대략의 반경(50~1500).',
        'MIGRATION: path에 [위도, 경도] 점 2~6개를 출발지부터 도착지까지 실제 이동 순서대로. latitude·longitude·radiusKm는 null.',
        'note: 그 기록의 근거가 되는 사실 한 문장(연도 포함, 40~120자).',
        'languageFamily: 언어 계통을 큰 것부터 › 로 이어서(예: 인도유럽어족 › 게르만어파 › 동게르만어군). 모르면 null.',
        'legacyNote: 이 민족이 이후 어떻게 됐는지 — 동화·소멸·후손 민족을 1~2문장으로.',
        '[이어진 나라]의 연도·위치와 어긋나지 않게 하십시오(정착지는 그 나라 근처). [이미 있는 기록]과 같은 것은 다시 넣지 말고 빠진 것만 넣으십시오. 학계에서 논쟁 중인 기원은 가장 널리 받아들여지는 설로 쓰고 note에 "설"이라고 밝히십시오.',
      ].join('\n')
      const userPrompt = [
        `민족: ${ethnicity.name}${ethnicity.nameLocal ? ` (${ethnicity.nameLocal})` : ''}`,
        ethnicity.parent ? `상위 갈래: ${ethnicity.parent.name}` : null,
        ethnicity.languageFamily ? `언어 계통(등록됨): ${ethnicity.languageFamily}` : null,
        countryLines.length > 0 ? `[이어진 나라]\n${countryLines.join('\n')}` : null,
        recordedLines.length > 0 ? `[이미 있는 기록]\n${recordedLines.join('\n')}` : null,
        description ? '[설명(참고)]' : null,
        description ? wrapUntrustedDocumentBoundary(piiSession.maskedText) : null,
      ]
        .filter(Boolean)
        .join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: PRESENCES_SCHEMA,
          temperature: 0.15,
          primaryTimeoutMs: 40_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        parsed = parsePresenceDraft(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!parsed) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const recordedKeys = new Set(
      ethnicity.presences.map((presence) => `${presence.kind}:${normalizeRegion(presence.regionLabel)}`),
    )
    const presences: EthnicityPresenceDraftDto[] = (parsed?.presences ?? [])
      .map(normalizePresence)
      .filter((presence): presence is NonNullable<typeof presence> => presence != null)
      .slice(0, MAX_PRESENCE_DRAFTS)
      .sort(comparePresences)
      .map((presence) => ({
        ...presence,
        alreadyRecorded: recordedKeys.has(`${presence.kind}:${normalizeRegion(presence.regionLabel)}`),
      }))
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: parsed ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[민족 기원·이동] ${ethnicity.name.slice(0, 40)} · 초안 ${presences.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return {
      languageFamily: parsed?.languageFamily ?? null,
      legacyNote: parsed?.legacyNote ?? null,
      presences,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }

  private async matchCountries(
    /** 요청 계정 — 나라는 계정별 소유라 이 계정 나라에서만 맞춘다 */
    actorAccountId: string | undefined,
    mentions: AiEthnicityCountryMention[],
    linked: { historical: Set<string>; modern: Set<string> },
  ): Promise<EthnicityCountryCandidateDto[]> {
    const namesOf = (kind: 'historical' | 'modern') => [
      ...new Set(mentions.filter((mention) => mention.kind === kind).flatMap((mention) => searchNamesFor(mention))),
    ]
    const historicalNames = namesOf('historical')
    const modernNames = namesOf('modern')
    const [historicalRows, modernRows] = await Promise.all([
      historicalNames.length > 0
        ? this.prisma.historicalCountry.findMany({
            where: {
              ...(actorAccountId ? { accountId: actorAccountId } : {}),
              OR: historicalNames.flatMap((searchName) => [
                { name: { contains: searchName } },
                { enName: { contains: searchName } },
              ]),
            },
            select: HISTORICAL_ROW_SELECT,
            take: 600,
          })
        : Promise.resolve([] as TransitionCountryRow[]),
      modernNames.length > 0
        ? this.prisma.country.findMany({
            where: {
              ...(actorAccountId ? { accountId: actorAccountId } : {}),
              OR: modernNames.map((searchName) => ({ name: { contains: searchName } })),
            },
            select: { id: true, name: true },
            take: 300,
          })
        : Promise.resolve([] as Array<{ id: string; name: string }>),
    ])
    const modernAsRows: TransitionCountryRow[] = modernRows.map((row) => ({
      id: row.id,
      name: row.name,
      enName: null,
      startEra: null,
      startYear: null,
      endEra: null,
      endYear: null,
    }))

    return mentions
      .map((mention) => {
        const { status, matches } = classifyEthnicityCountry(
          mention,
          mention.kind === 'historical' ? historicalRows : modernAsRows,
          mention.kind === 'historical' ? linked.historical : linked.modern,
        )
        return {
          kind: mention.kind,
          name: mention.name,
          periodLabel: periodLabelFromYears(mention.startYear, mention.endYear),
          role: mention.role,
          evidence: mention.evidence,
          status,
          matches: matches.map((row) => {
            const dto = toTransitionMatchDto(row)
            return { id: dto.historicalCountryId, name: dto.name, periodLabel: dto.periodLabel }
          }),
        }
      })
      .sort((left, right) => (left.kind === right.kind ? 0 : left.kind === 'historical' ? -1 : 1))
  }
}

/** AI 응답 JSON → 초안 (모양만 확인 — 값 확인은 normalizePresence) */
export function parsePresenceDraft(
  text: string,
): { languageFamily: string | null; legacyNote: string | null; presences: unknown[] } | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try {
    const value = JSON.parse(trimmed) as Record<string, unknown>
    if (!value || typeof value !== 'object' || !Array.isArray(value.presences)) return null
    const textOrNull = (raw: unknown, max: number) =>
      typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, max) : null
    return {
      languageFamily: textOrNull(value.languageFamily, 200),
      legacyNote: textOrNull(value.legacyNote, 1000),
      presences: value.presences,
    }
  } catch {
    return null
  }
}
