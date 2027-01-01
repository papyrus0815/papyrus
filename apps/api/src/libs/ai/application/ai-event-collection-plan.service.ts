import type { EventType } from '@prisma/client'
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import { requireActorId } from '../../shared/actor-context'
import type {
  CollectionPlanSourceDto,
  EventCollectionPlanRequestDto,
  EventCollectionPlanResponseDto,
  SuggestedChildEventDto,
  SuggestedEventPhaseDto,
} from '../domain/ai-event-collection-plan.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { clipToSentence, tryParseJson } from './ai-form-assist.shared'
import { normalizeMilitaryEventType } from './ai-event-form-assist.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText } from './narrative-text-html'
import {
  koreanToday,
  lookUpRecentChildren,
  recentChildrenBlock,
  recentSearchStart,
} from './recent-event-lookup'

const ALLOWED_CHILD_EVENT_TYPES = new Set([
  'WAR',
  'WAR_DECLARATION',
  'BATTLE',
  'UPRISING',
  'ATTACK',
  'PROTEST_VIOLENCE',
  'POLITICAL_VIOLENCE',
  'MOBILIZATION',
  'MILITARY_FORMATION',
  'TREATY',
  'SUMMIT',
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
])

/** 하위 사건 개요 상한 — 지시한 450자를 조금 넘겨도 문장이 잘리지 않게 여유를 둔다 */
const MAX_CHILD_SUMMARY_CHARS = 700

const CHILD_EVENT_TYPE_ALIASES: Record<string, string> = {
  SIEGE: 'BATTLE',
  OPERATION: 'BATTLE',
  CAMPAIGN: 'BATTLE',
  ARMISTICE: 'TREATY',
  ULTIMATUM: 'DECLARATION',
  COUP: 'UPRISING',
  REVOLUTION: 'UPRISING',
  REFORM: 'LAW_POLICY',
  LAW: 'LAW_POLICY',
  MASSACRE: 'ATTACK',
  ASSASSINATION: 'ATTACK',
}

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    phases: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          startEra: { type: 'STRING', enum: ['BC', 'AD'] },
          startYear: { type: 'INTEGER', nullable: true },
          startMonth: { type: 'INTEGER', nullable: true },
          startDay: { type: 'INTEGER', nullable: true },
          endEra: { type: 'STRING', enum: ['BC', 'AD'] },
          endYear: { type: 'INTEGER', nullable: true },
          endMonth: { type: 'INTEGER', nullable: true },
          endDay: { type: 'INTEGER', nullable: true },
          description: { type: 'STRING', nullable: true },
        },
        required: [
          'title',
          'startEra',
          'startYear',
          'startMonth',
          'startDay',
          'endEra',
          'endYear',
          'endMonth',
          'endDay',
          'description',
        ],
      },
    },
    childEvents: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          eventType: { type: 'STRING', nullable: true },
          startEra: { type: 'STRING', enum: ['BC', 'AD'] },
          startYear: { type: 'INTEGER', nullable: true },
          startMonth: { type: 'INTEGER', nullable: true },
          startDay: { type: 'INTEGER', nullable: true },
          endEra: { type: 'STRING', enum: ['BC', 'AD'] },
          endYear: { type: 'INTEGER', nullable: true },
          endMonth: { type: 'INTEGER', nullable: true },
          endDay: { type: 'INTEGER', nullable: true },
          summary: { type: 'STRING', nullable: true },
          location: { type: 'STRING', nullable: true },
          locationLatitude: { type: 'NUMBER', nullable: true },
          locationLongitude: { type: 'NUMBER', nullable: true },
          winnerSideRef: { type: 'STRING', nullable: true },
          suggestedPhaseIndex: { type: 'INTEGER', nullable: true },
        },
        required: [
          'title',
          'eventType',
          'startEra',
          'startYear',
          'startMonth',
          'startDay',
          'endEra',
          'endYear',
          'endMonth',
          'endDay',
          'summary',
          'location',
          'locationLatitude',
          'locationLongitude',
          'winnerSideRef',
          'suggestedPhaseIndex',
        ],
      },
    },
  },
  required: ['phases', 'childEvents'],
}

interface RawCollectionPlanJson {
  phases?: Array<Record<string, unknown>>
  childEvents?: Array<Record<string, unknown>>
}

function normalizeTitleKey(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·\-–—,'"`‘’“”]/g, '')
    .trim()
}

function cleanText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  return trimmed.slice(0, maxLen)
}

function cleanDatePoint(
  eraRaw: unknown,
  yearRaw: unknown,
  monthRaw: unknown,
  dayRaw: unknown,
): {
  era: 'BC' | 'AD'
  year: number | null
  month: number | null
  day: number | null
} {
  let era: 'BC' | 'AD' = eraRaw === 'BC' ? 'BC' : 'AD'
  let yearNum: number | null = null
  if (typeof yearRaw === 'number' && Number.isFinite(yearRaw) && yearRaw !== 0) {
    const truncated = Math.trunc(yearRaw)
    if (truncated < 0) {
      era = 'BC'
      yearNum = Math.abs(truncated)
    } else if (truncated <= 3000) {
      yearNum = truncated
    }
  }
  const monthNum =
    yearNum != null &&
    typeof monthRaw === 'number' &&
    Number.isInteger(monthRaw) &&
    monthRaw >= 1 &&
    monthRaw <= 12
      ? monthRaw
      : null
  const dayNum =
    monthNum != null &&
    typeof dayRaw === 'number' &&
    Number.isInteger(dayRaw) &&
    dayRaw >= 1 &&
    dayRaw <= 31
      ? dayRaw
      : null
  return { era, year: yearNum, month: monthNum, day: dayNum }
}

function signedDateKey(
  era: string | null | undefined,
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
  isEnd = false,
): number | null {
  if (year == null) return null
  const signedYear = era === 'BC' ? -year : year
  const resolvedMonth = month ?? (isEnd ? 12 : 1)
  const resolvedDay = day ?? (isEnd ? 31 : 1)
  return signedYear < 0
    ? signedYear * 10000 - (1231 - (resolvedMonth * 100 + resolvedDay))
    : signedYear * 10000 + resolvedMonth * 100 + resolvedDay
}

function formatPointLabel(
  era?: string | null,
  year?: number | null,
  month?: number | null,
  day?: number | null,
): string {
  if (year == null) return ''
  const head = era === 'BC' ? `BC ${year}` : `${year}`
  return [head, month, month != null ? day : null]
    .filter((part) => part != null)
    .join('.')
}

function childStartKey(child: SuggestedChildEventDto): number {
  return (
    signedDateKey(
      child.startEra,
      child.startYear,
      child.startMonth,
      child.startDay,
    ) ?? Number.POSITIVE_INFINITY
  )
}

@Injectable()
export class AiEventCollectionPlanService {
  private readonly logger = new Logger(AiEventCollectionPlanService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistEventCollectionPlan(
    dto: EventCollectionPlanRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventCollectionPlanResponseDto> {
    const startedAt = Date.now()
    if (!dto.eventId?.trim()) {
      throw new BadRequestException('eventId가 필요합니다.')
    }
    const mode = dto.mode ?? 'both'

    const event = await this.prisma.event.findFirst({
      where: {
        id: dto.eventId.trim(),
        createdById: requireActorId(actorAccountId),
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        subtitle: true,
        domain: true,
        type: true,
        description: true,
        background: true,
        aftermath: true,
        startEra: true,
        startYear: true,
        startMonth: true,
        startDay: true,
        endEra: true,
        endYear: true,
        endMonth: true,
        endDay: true,
        countryRelations: {
          select: {
            country: { select: { name: true } },
            historicalCountry: { select: { name: true } },
          },
        },
        sides: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
          },
        },
        phases: {
          select: {
            id: true,
            title: true,
            order: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
          },
          orderBy: { order: 'asc' },
        },
        childEvents: {
          where: { deletedAt: null },
          select: {
            id: true,
            title: true,
            startEra: true,
            startYear: true,
            startMonth: true,
            startDay: true,
            endEra: true,
            endYear: true,
            endMonth: true,
            endDay: true,
          },
          orderBy: [{ startYear: 'asc' }, { startMonth: 'asc' }],
        },
      },
    })

    if (!event) {
      throw new NotFoundException('사건을 찾을 수 없습니다.')
    }

    const startLabel = formatPointLabel(
      event.startEra,
      event.startYear,
      event.startMonth,
      event.startDay,
    )
    const endLabel = formatPointLabel(
      event.endEra,
      event.endYear,
      event.endMonth,
      event.endDay,
    )
    const countriesLine = event.countryRelations
      .map(
        (relation) =>
          relation.historicalCountry?.name ?? relation.country?.name ?? null,
      )
      .filter((name): name is string => Boolean(name))
      .join(', ')

    const sideByRef = new Map<string, { id: string; name: string }>()
    const sidesPromptLine = event.sides
      .map((sideRow, sideIdx) => {
        const refKey = `S${sideIdx + 1}`
        sideByRef.set(refKey, { id: sideRow.id, name: sideRow.name })
        return `${refKey}: ${sideRow.name}`
      })
      .join(', ')

    const existingPhasesLine = event.phases
      .map(
        (phaseItem, phaseIdx) =>
          `${phaseIdx + 1}국면: ${phaseItem.title} (${formatPointLabel(phaseItem.startEra, phaseItem.startYear, phaseItem.startMonth, phaseItem.startDay)}~${formatPointLabel(phaseItem.endEra, phaseItem.endYear, phaseItem.endMonth, phaseItem.endDay)})`,
      )
      .join('\n')

    const existingChildrenLine = event.childEvents
      .map(
        (childItem) =>
          `- ${childItem.title} (${formatPointLabel(childItem.startEra, childItem.startYear, childItem.startMonth, childItem.startDay)})`,
      )
      .join('\n')

    const excludedTitles = (
      Array.isArray(dto.excludeTitles) ? dto.excludeTitles : []
    )
      .map((title) => cleanText(title, 200))
      .filter((title): title is string => title !== null)
      .slice(0, 40)

    const narrativeContext = [
      event.description ? htmlToNarrativeText(event.description).slice(0, 800) : '',
      event.background ? htmlToNarrativeText(event.background).slice(0, 600) : '',
      event.aftermath ? htmlToNarrativeText(event.aftermath).slice(0, 500) : '',
    ]
      .filter(Boolean)
      .join('\n')

    const sourceText = [
      `상위 묶음 사건: ${event.title}${event.subtitle ? ` (${event.subtitle})` : ''}`,
      `기간: ${startLabel || '?'} ~ ${endLabel || '?'}`,
      countriesLine ? `참여 국가: ${countriesLine}` : '',
      sidesPromptLine ? `상위 대립 진영: ${sidesPromptLine}` : '',
      existingPhasesLine ? `현재 등록된 국면:\n${existingPhasesLine}` : '',
      existingChildrenLine ? `이미 등록된 하위 사건:\n${existingChildrenLine}` : '',
      excludedTitles.length > 0
        ? `이미 제안한 하위 사건(이름만 바꿔 다시 넣지 말 것):\n${excludedTitles.map((title) => `- ${title}`).join('\n')}`
        : '',
      narrativeContext ? `사건 설명:\n${narrativeContext}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    const parsedDoc = parseStructuredDocument({
      title: event.title,
      rawText: sourceText,
    })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-collection-plan-fallback'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rawJson: RawCollectionPlanJson | null = null
    let sources: CollectionPlanSourceDto[] = []

    if (parsedDoc.containsSecretClause) {
      errorDetail = '보안 표지가 있는 문서라 외부 AI 호출을 막았습니다.'
      fallbackNotice = errorDetail
    } else if (this.geminiClient.isConfigured()) {
      const isAfterChrist = (era: string | null) => era !== 'BC'
      const searchFrom =
        mode === 'phases' || event.startEra === 'BC'
          ? null
          : recentSearchStart({
              startYear: event.startYear,
              endYear: isAfterChrist(event.endEra) ? event.endYear : 0,
              knownYears: [...event.phases, ...event.childEvents]
                .flatMap((row) => [
                  isAfterChrist(row.startEra) ? row.startYear : null,
                  isAfterChrist(row.endEra) ? row.endYear : null,
                ])
                .filter((year): year is number => year !== null),
            })
      const recent =
        searchFrom === null
          ? null
          : await lookUpRecentChildren(this.geminiClient, {
              title: event.title,
              fromYear: searchFrom,
              untilYear: event.endYear,
              context: piiSession.maskedText.slice(0, 5_000),
              preferredModel: dto.preferredModel,
            })
      const systemInstruction = [
        '당신은 세계사 아카이브 Papyrus의 전쟁·혁명·연속 사건 구조화 전문 어시스턴트입니다.',
        `오늘은 ${koreanToday().label}(한국 시간)입니다. 당신이 배운 지식은 이보다 오래됐습니다. 아직 이어지는 사건이면 오늘까지 일어난 일을 모두 살피고, 아직 일어나지 않은 일은 넣지 마십시오.`,
        '주어진 상위 묶음 사건(전쟁·혁명·위기·개혁 등)을 시간 흐름에 따른 시기 구분(phases)과 핵심 세부 하위 사건(childEvents)으로 정확히 정리하십시오.',
        '필수 규칙:',
        mode === 'children'
          ? '1. phases는 빈 배열([])로 두고 childEvents만 작성하십시오.'
          : '1. phases(시기 구분): 전체 사건의 전개 흐름을 2~5개의 시기(장·국면)로 시간순 분할하십시오. 각 국면의 기간이 서로 겹치지 않게 작성하고, 확실히 아는 연·월·일만 적고 모르는 월·일은 null로 두십시오(억지 1월 1일 채움 금지). description은 한 문장(40~110자)으로 요약하십시오.',
        mode === 'phases'
          ? '2. childEvents는 빈 배열([])로 두고 phases만 작성하십시오.'
          : '2. childEvents(빠진 핵심 하위 사건): 이 상위 사건을 구성하는 역사적으로 검증된 주요 전투·포위전·작전·선전포고·회담·휴전·강화조약을 시간순으로 3~8건 제안하십시오. 단, "이미 등록된 하위 사건"과 동일하거나 중복되는 사건은 절대 다시 넣지 마십시오! 이름이 달라도(작전명·별칭) 날짜와 내용이 같으면 같은 사건입니다. 날짜는 확실히 아는 연·월·일만 적고 모르는 월·일은 null로 두십시오(1월 1일로 채우지 말 것). "이미 제안한 하위 사건"도 마찬가지이며, 더 넣을 만한 사건이 없으면 빈 배열로 두십시오.',
        '3. childEvents.eventType은 BATTLE, WAR_DECLARATION, MOBILIZATION, TREATY, SUMMIT, DECLARATION, CRISIS, TERRITORY, UPRISING, ATTACK, POWER_CHANGE, LAW_POLICY, ELECTION, INCIDENT 중 가장 알맞은 값 또는 null로 적으십시오. 전투·포위·포격·상륙·요새 공략은 BATTLE이고, ATTACK은 암살·학살·테러에만 씁니다. 요새 건설처럼 맞는 값이 없으면 null로 두십시오.',
        // 등록하면 그대로 사건 개요가 된다 — 사건 등록 AI의 개요 기준(3~5문장, 250~450자)과 맞춘다
        '4. childEvents.summary는 그대로 이 하위 사건의 개요가 됩니다. 백과사전처럼 객관적인 평문 한 단락("~했다", "~이다"체, 존댓말 금지)으로 건마다 3~5문장, 최소 250자(250~450자)로 쓰십시오 — 언제·어디서·누가(지휘관·서명자 등 실명) 무엇을 했는지, 벌어진 까닭과 핵심 경과, 결과와 상위 사건에서 갖는 의미를 차례로 담으십시오. 뒤쪽 항목이라고 짧게 줄이지 마십시오. 분량을 채우려고 같은 말을 되풀이하거나 확실하지 않은 사실·날짜·수치를 지어내지 말고, 어느 쪽이 공격하고 어느 쪽이 막았는지·누가 이겼는지를 검색으로 확인해 winnerSideRef와 어긋나지 않게 쓰십시오. 출처 번호나 링크도 적지 마십시오.',
        '5. childEvents.location에는 실제 교전·체결 지명(예: "그룬발트", "마리엔부르크 성", "토룬")을 적고, 정확한 WGS84 위도(locationLatitude)·경도(locationLongitude)를 숫자로 함께 채우십시오(위치가 불명확하면 null).',
        '6. 상위 대립 진영(S1, S2...)이 제공된 경우, 전투·공성·교전 하위 사건에서 승리(또는 방어 성공)한 진영 키를 winnerSideRef에 "S1" 또는 "S2"로 적고, 무승부면 "DRAW", 조약·동원·선언 등 승패 대상이 아닌 사건이면 null로 두십시오.',
      ].join('\n')

      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt: [
            wrapUntrustedDocumentBoundary(piiSession.maskedText.slice(0, 10_000)),
            recent?.brief ? recentChildrenBlock(recent.brief) : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
          responseJsonSchema: RESPONSE_SCHEMA,
          // 개요가 길어진 만큼 사실은 검색으로 확인하고, 느려진 만큼 더 기다린다
          // 최근 일을 이미 찾아 왔으면 또 검색하지 않는다 — 시간을 넘겨 가벼운 모델로 떨어진다
          useGoogleSearch: mode !== 'phases' && !recent?.brief,
          primaryTimeoutMs: recent?.brief ? 40_000 : mode === 'phases' ? 45_000 : 75_000,
          temperature: 0.15,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        // 찾지 못한 것(notFound)은 최근에 더 벌어진 일이 없다는 뜻일 수 있어 알리지 않는다
        if (recent && recent.missedPeriods.length > 0) {
          fallbackNotice = [
            `${recent.missedPeriods.join(', ')}의 일은 인터넷에서 확인하지 못했어요. 빠진 것이 있을 수 있어요.`,
            fallbackNotice,
          ]
            .filter(Boolean)
            .join(' ')
        }
        sources = [...(recent?.sources ?? []), ...cloudResponse.groundingSources]
          .slice(0, 10)
          .map(({ title, uri }) => ({ title, uri }))
        const restored = restorePseudonymsInText(
          cloudResponse.text,
          piiSession.restoreMap,
        )
        rawJson = tryParseJson<RawCollectionPlanJson>(restored)
        if (!rawJson) {
          errorDetail = 'AI 응답 JSON 해석에 실패했습니다.'
        }
      } catch (err) {
        errorDetail =
          err instanceof Error
            ? err.message
            : 'AI 시기·하위 사건 구성 중 오류가 발생했습니다.'
        this.logger.warn(
          `[assistEventCollectionPlan] Gemini 호출 실패: ${errorDetail}`,
        )
      }
    } else {
      errorDetail = 'Gemini API 키가 설정되지 않았습니다.'
    }

    const suggestedPhases: SuggestedEventPhaseDto[] =
      mode === 'children'
        ? []
        : (Array.isArray(rawJson?.phases) ? rawJson!.phases! : [])
            .map((rawPhase): SuggestedEventPhaseDto | null => {
              const phaseTitle = cleanText(rawPhase?.title, 180)
              if (!phaseTitle) return null
              const startPt = cleanDatePoint(
                rawPhase?.startEra,
                rawPhase?.startYear,
                rawPhase?.startMonth,
                rawPhase?.startDay,
              )
              const endPt = cleanDatePoint(
                rawPhase?.endEra,
                rawPhase?.endYear,
                rawPhase?.endMonth,
                rawPhase?.endDay,
              )
              return {
                title: phaseTitle,
                startEra: startPt.era,
                startYear: startPt.year,
                startMonth: startPt.month,
                startDay: startPt.day,
                endEra: endPt.era,
                endYear: endPt.year,
                endMonth: endPt.month,
                endDay: endPt.day,
                description: clipToSentence(
                  cleanText(rawPhase?.description, 400),
                  220,
                ),
              }
            })
            .filter((item): item is SuggestedEventPhaseDto => item !== null)
            .slice(0, 7)

    const existingChildKeys = new Set(
      [...event.childEvents.map((child) => child.title), ...excludedTitles]
        .map((title) => normalizeTitleKey(title))
        .filter(Boolean),
    )
    const seenSuggestedKeys = new Set<string>()

    const existingPhaseWindows = event.phases.map((phaseRow, idx) => {
      const fromKey =
        signedDateKey(
          phaseRow.startEra,
          phaseRow.startYear,
          phaseRow.startMonth,
          phaseRow.startDay,
          false,
        ) ?? Number.NEGATIVE_INFINITY
      const nextPhase = event.phases[idx + 1]
      const nextStartKey = nextPhase
        ? signedDateKey(
            nextPhase.startEra,
            nextPhase.startYear,
            nextPhase.startMonth,
            nextPhase.startDay,
            false,
          )
        : null
      const toKey =
        signedDateKey(
          phaseRow.endEra,
          phaseRow.endYear,
          phaseRow.endMonth,
          phaseRow.endDay,
          true,
        ) ?? (nextStartKey != null ? nextStartKey - 1 : Number.POSITIVE_INFINITY)
      return { id: phaseRow.id, fromKey, toKey }
    })

    const suggestedChildEvents: SuggestedChildEventDto[] =
      mode === 'phases'
        ? []
        : (Array.isArray(rawJson?.childEvents) ? rawJson!.childEvents! : [])
            .map((rawChild): SuggestedChildEventDto | null => {
              const childTitle = cleanText(rawChild?.title, 200)
              if (!childTitle) return null
              const normKey = normalizeTitleKey(childTitle)
              if (
                !normKey ||
                existingChildKeys.has(normKey) ||
                seenSuggestedKeys.has(normKey)
              ) {
                return null
              }
              seenSuggestedKeys.add(normKey)

              const startPt = cleanDatePoint(
                rawChild?.startEra,
                rawChild?.startYear,
                rawChild?.startMonth,
                rawChild?.startDay,
              )
              if (startPt.year == null) return null
              const endPt = cleanDatePoint(
                rawChild?.endEra,
                rawChild?.endYear,
                rawChild?.endMonth,
                rawChild?.endDay,
              )
              const rawType = cleanText(rawChild?.eventType, 40)?.toUpperCase() ?? null
              const normalizedType = rawType
                ? (CHILD_EVENT_TYPE_ALIASES[rawType] ?? rawType)
                : null
              // 하위 사건은 상위 분야를 물려받는다 — 군사 공격이 '습격·테러'로 들어가지 않게 등록 AI와 같은 규칙으로 고친다
              const eventType = normalizeMilitaryEventType({
                domain: event.domain,
                eventType:
                  normalizedType && ALLOWED_CHILD_EVENT_TYPES.has(normalizedType)
                    ? (normalizedType as EventType)
                    : null,
                title: childTitle,
                contextText: cleanText(rawChild?.summary, 1500),
              })

              const childKey = signedDateKey(
                startPt.era,
                startPt.year,
                startPt.month,
                startPt.day,
                false,
              )
              const matchedPhase =
                childKey != null
                  ? existingPhaseWindows.find(
                      (win) => childKey >= win.fromKey && childKey <= win.toKey,
                    )
                  : undefined

              const rawPhaseIdx = rawChild?.suggestedPhaseIndex
              const suggestedPhaseIndex =
                typeof rawPhaseIdx === 'number' &&
                Number.isInteger(rawPhaseIdx) &&
                rawPhaseIdx >= 0
                  ? rawPhaseIdx
                  : null

              const location = cleanText(rawChild?.location, 150)
              const rawLat = Number(rawChild?.locationLatitude)
              const rawLng = Number(rawChild?.locationLongitude)
              const hasValidCoords =
                Number.isFinite(rawLat) &&
                Number.isFinite(rawLng) &&
                rawLat >= -85 &&
                rawLat <= 85 &&
                rawLng >= -180 &&
                rawLng <= 180 &&
                !(Math.abs(rawLat) < 0.0001 && Math.abs(rawLng) < 0.0001)

              const rawWinnerRef = cleanText(rawChild?.winnerSideRef, 60)?.toUpperCase() ?? null
              let winnerSideId: string | null = null
              let winnerSideName: string | null = null
              let battleOutcomeKind: 'SIDE_VICTORY' | 'DRAW' | null = null

              if (rawWinnerRef === 'DRAW') {
                battleOutcomeKind = 'DRAW'
              } else if (rawWinnerRef) {
                const byCode = sideByRef.get(rawWinnerRef)
                if (byCode) {
                  winnerSideId = byCode.id
                  winnerSideName = byCode.name
                  battleOutcomeKind = 'SIDE_VICTORY'
                } else {
                  const normTarget = normalizeTitleKey(rawWinnerRef)
                  for (const sideInfo of sideByRef.values()) {
                    const sideNorm = normalizeTitleKey(sideInfo.name)
                    if (
                      normTarget &&
                      sideNorm &&
                      (sideNorm === normTarget ||
                        sideNorm.includes(normTarget) ||
                        normTarget.includes(sideNorm))
                    ) {
                      winnerSideId = sideInfo.id
                      winnerSideName = sideInfo.name
                      battleOutcomeKind = 'SIDE_VICTORY'
                      break
                    }
                  }
                }
              }

              return {
                title: childTitle,
                eventType,
                startEra: startPt.era,
                startYear: startPt.year,
                startMonth: startPt.month,
                startDay: startPt.day,
                endEra: endPt.era,
                endYear: endPt.year,
                endMonth: endPt.month,
                endDay: endPt.day,
                summary: clipToSentence(
                  cleanText(rawChild?.summary, 1500),
                  MAX_CHILD_SUMMARY_CHARS,
                ),
                location,
                locationLatitude: hasValidCoords
                  ? Number(rawLat.toFixed(5))
                  : null,
                locationLongitude: hasValidCoords
                  ? Number(rawLng.toFixed(5))
                  : null,
                winnerSideId,
                winnerSideName,
                battleOutcomeKind,
                matchedPhaseId: matchedPhase?.id ?? null,
                suggestedPhaseIndex,
              }
            })
            .filter((item): item is SuggestedChildEventDto => item !== null)
            .sort((left, right) => childStartKey(left) - childStartKey(right))
            .slice(0, 10)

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
      note: errorDetail
        ? `[묶음 사건 구성 · 오류] ${event.title} · ${errorDetail.slice(0, 250)}`
        : `[묶음 사건 구성] ${event.title} (국면 ${suggestedPhases.length} · 하위 ${suggestedChildEvents.length})`,
    })

    return {
      suggestedPhases,
      suggestedChildEvents,
      sources,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }
}
