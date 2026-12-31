import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import {
  WEAPON_CATEGORY_VALUES,
  WEAPON_KINDS,
  type WeaponKind,
} from '../../military/weapon/weapon.dto'
import { requireActorId } from '../../shared/actor-context'
import type {
  EventWeaponsAssistRequestDto,
  EventWeaponsAssistResponseDto,
  EventWeaponSuggestionDto,
} from '../domain/ai-event-weapons-assist.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText } from './narrative-text-html'

const MAX_SUGGESTIONS = 14
const MAX_CATALOG_LINES = 150
const MAX_RECORD_CHARS = 14_000

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    weapons: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          sideRef: { type: 'STRING' },
          catalogRef: { type: 'STRING', nullable: true },
          name: { type: 'STRING' },
          kind: { type: 'STRING', enum: [...WEAPON_KINDS] },
          category: { type: 'STRING', nullable: true },
          makerRef: { type: 'STRING', nullable: true },
          introducedYear: { type: 'INTEGER', nullable: true },
          quantity: { type: 'INTEGER', nullable: true },
          lost: { type: 'INTEGER', nullable: true },
          role: { type: 'STRING', nullable: true },
          note: { type: 'STRING', nullable: true },
        },
        required: ['sideRef', 'name', 'kind'],
      },
    },
  },
  required: ['weapons'],
}

/** 모델이 돌려준 한 줄 — 모양을 믿지 않고 하나씩 거른다 */
export interface WeaponAiRow {
  sideRef?: unknown
  catalogRef?: unknown
  name?: unknown
  kind?: unknown
  category?: unknown
  makerRef?: unknown
  introducedYear?: unknown
  quantity?: unknown
  lost?: unknown
  role?: unknown
  note?: unknown
}

export interface WeaponCatalogRef {
  id: string
  kind: WeaponKind
  name: string
  category: string | null
  countryName: string | null
  introducedYear: number | null
  retiredYear: number | null
}

export interface WeaponSideRef {
  id: string
  name: string
  /** 이미 적힌 병기 — `종류:id` */
  usedKeys: ReadonlySet<string>
}

export interface WeaponMakerRef {
  countryId: string | null
  historicalCountryId: string | null
  name: string
}

export interface WeaponSuggestionContext {
  sides: readonly WeaponSideRef[]
  makers: readonly WeaponMakerRef[]
  catalog: readonly WeaponCatalogRef[]
  /** 사건이 끝난 해(기원전은 음수) — 이보다 늦게 나온 병기는 쓰였을 리 없다 */
  eventYear: number | null
}

/** 'S1' → 배열의 첫 번째 것 */
function pickByRef<Item>(items: readonly Item[], prefix: string, raw: unknown): Item | null {
  const matched = typeof raw === 'string' ? raw.trim().toUpperCase().match(/^([A-Z])(\d+)$/) : null
  return matched && matched[1] === prefix ? (items[Number(matched[2]) - 1] ?? null) : null
}

const normalizeName = (raw: string) =>
  raw
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·\-_.]/g, '')
    .toLowerCase()

/** '라 이트 소총'인데 분류는 화포 — 이름이나 분류 하나가 틀린 것이라 새로 올리면 안 된다 */
const RIFLE_NAME = /(소총|머스킷|니들건)$/
const RIFLE_CATEGORIES = ['RIFLE', 'SNIPER_RIFLE', 'ANTI_TANK', 'OTHER']
const isMisnamedRifle = (name: string, kind: WeaponKind, category: string | null) =>
  RIFLE_NAME.test(name.replace(/\([^)]*\)/g, '').trim()) &&
  (kind !== 'WEAPON' || (category !== null && !RIFLE_CATEGORIES.includes(category)))

function cleanText(raw: unknown, maxLength: number): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, maxLength) : null
}

function cleanCount(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 100_000_000
    ? Math.round(raw)
    : null
}

export function buildWeaponSuggestions(
  rows: readonly WeaponAiRow[],
  { sides, makers, catalog, eventYear }: WeaponSuggestionContext,
): EventWeaponSuggestionDto[] {
  const suggestions: EventWeaponSuggestionDto[] = []
  const seen = new Set<string>()

  for (const row of rows) {
    if (suggestions.length >= MAX_SUGGESTIONS) break
    const side = pickByRef(sides, 'S', row.sideRef)
    const rawName = cleanText(row.name, 100)
    if (!side || !rawName) continue

    const normalized = normalizeName(rawName)
    const rawKind = WEAPON_KINDS.find((candidate) => candidate === row.kind) ?? null
    const item =
      pickByRef(catalog, 'W', row.catalogRef) ??
      catalog.find(
        (candidate) =>
          candidate.kind === rawKind && normalizeName(candidate.name) === normalized,
      ) ??
      null
    const kind = item?.kind ?? rawKind
    if (!kind) continue

    const introducedYear =
      item?.introducedYear ??
      (typeof row.introducedYear === 'number' && Number.isInteger(row.introducedYear)
        ? row.introducedYear
        : null)
    if (eventYear !== null && introducedYear !== null && introducedYear > eventYear) continue

    const itemKey = item ? `${kind}:${item.id}` : `${kind}:${normalized}`
    const seenKey = `${side.id}|${itemKey}`
    if (side.usedKeys.has(itemKey) || seen.has(seenKey)) continue
    seen.add(seenKey)

    const similar =
      item || normalized.length < 3
        ? null
        : catalog.find((candidate) => {
            const other = normalizeName(candidate.name)
            return (
              candidate.kind === kind &&
              other.length >= 3 &&
              (other.includes(normalized) || normalized.includes(other))
            )
          })
    const maker = item ? null : pickByRef(makers, 'C', row.makerRef)
    const rawCategory = cleanText(row.category, 40)?.toUpperCase() ?? null
    // 이 종류에 없는 분류값은 모르는 것으로 본다
    const category =
      rawCategory && WEAPON_CATEGORY_VALUES[kind].includes(rawCategory) ? rawCategory : null
    if (!item && isMisnamedRifle(rawName, kind, category)) continue
    const quantity = cleanCount(row.quantity)
    const lost = cleanCount(row.lost)

    suggestions.push({
      suggestionKey: `wep-${suggestions.length + 1}`,
      sideId: side.id,
      sideName: side.name,
      kind,
      itemId: item?.id ?? null,
      name: item?.name ?? rawName,
      category: item ? item.category : category,
      countryId: maker?.countryId ?? null,
      historicalCountryId: maker?.historicalCountryId ?? null,
      countryName: item ? item.countryName : (maker?.name ?? null),
      introducedYear,
      quantity,
      // 끌고 온 것보다 더 잃을 수는 없다
      lost: quantity !== null && lost !== null && lost > quantity ? null : lost,
      role: cleanText(row.role, 60),
      note: cleanText(row.note, 200),
      similarName: similar?.name ?? null,
    })
  }
  return suggestions
}

function parseRows(rawText: string): WeaponAiRow[] | null {
  try {
    const parsed = JSON.parse(
      rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim(),
    ) as { weapons?: unknown } | null
    return Array.isArray(parsed?.weapons)
      ? parsed.weapons.filter(
          (row): row is WeaponAiRow => typeof row === 'object' && row !== null,
        )
      : null
  } catch {
    return null
  }
}

const COUNTRY_NAMES = {
  country: { select: { name: true } },
  historicalCountry: { select: { name: true } },
} as const

@Injectable()
export class AiEventWeaponsAssistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async assistEventWeapons(
    dto: EventWeaponsAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventWeaponsAssistResponseDto> {
    const startedAt = Date.now()
    if (!dto?.eventId?.trim()) throw new BadRequestException('eventId가 필요합니다.')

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
        description: true,
        background: true,
        aftermath: true,
        location: true,
        startEra: true,
        startYear: true,
        endEra: true,
        endYear: true,
        eventSections: {
          orderBy: { order: 'asc' },
          select: { title: true, content: true },
        },
        countryRelations: {
          orderBy: { sortOrder: 'asc' },
          select: { countryId: true, historicalCountryId: true, ...COUNTRY_NAMES },
        },
        sides: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            participants: { select: COUNTRY_NAMES },
            deployedUnits: { select: { militaryUnit: { select: { name: true } } } },
            weaponsUsed: {
              select: {
                weaponId: true,
                groundVehicleId: true,
                aircraftId: true,
                navalVesselId: true,
              },
            },
          },
        },
      },
    })
    if (!event) throw new NotFoundException('사건을 찾을 수 없습니다.')

    const respond = (
      extra: Partial<EventWeaponsAssistResponseDto>,
    ): EventWeaponsAssistResponseDto => ({
      eventId: event.id,
      suggestions: [],
      isEmpty: true,
      modelName: 'papyrus-event-weapons-guard',
      fallbackNotice: null,
      errorDetail: null,
      latencyMs: Date.now() - startedAt,
      ...extra,
    })
    if (event.sides.length === 0) {
      return respond({ errorDetail: '병기는 진영마다 적습니다. 진영부터 나눠 주세요.' })
    }

    const toSigned = (era: string | null, year: number | null) =>
      year === null ? null : era === 'BC' ? -year : year
    const startYear = toSigned(event.startEra, event.startYear)
    const eventYear = toSigned(event.endEra, event.endYear) ?? startYear

    const catalog = await this.loadCatalog(startYear, eventYear)
    const makers = event.countryRelations.flatMap((relation): WeaponMakerRef[] => {
      const name = relation.historicalCountry?.name ?? relation.country?.name
      return name
        ? [
            {
              countryId: relation.historicalCountryId ? null : relation.countryId,
              historicalCountryId: relation.historicalCountryId,
              name,
            },
          ]
        : []
    })
    const sides = event.sides.map(
      (side): WeaponSideRef => ({
        id: side.id,
        name: side.name,
        usedKeys: new Set(
          side.weaponsUsed.flatMap((row) => [
            ...(row.weaponId ? [`WEAPON:${row.weaponId}`] : []),
            ...(row.groundVehicleId ? [`GROUND_VEHICLE:${row.groundVehicleId}`] : []),
            ...(row.aircraftId ? [`AIRCRAFT:${row.aircraftId}`] : []),
            ...(row.navalVesselId ? [`NAVAL_VESSEL:${row.navalVesselId}`] : []),
          ]),
        ),
      }),
    )

    const sideLines = event.sides.map((side, index) => {
      const members = side.participants
        .flatMap((row) => row.historicalCountry?.name ?? row.country?.name ?? [])
        .join(', ')
      const units = side.deployedUnits.map((row) => row.militaryUnit.name).join(', ')
      const used = catalog
        .filter((item) => sides[index]?.usedKeys.has(`${item.kind}:${item.id}`))
        .map((item) => item.name)
        .join(', ')
      return [
        `S${index + 1}: ${side.name}`,
        members ? `참여국 ${members}` : null,
        units ? `부대 ${units}` : null,
        used ? `이미 적힌 병기 ${used}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    })
    const formatYear = (year: number) => (year < 0 ? `기원전 ${-year}년` : `${year}년`)
    const recordText = [
      `사건명: ${event.title}`,
      event.subtitle ? `부제: ${event.subtitle}` : '',
      startYear !== null
        ? `시점: ${formatYear(startYear)}${eventYear !== null && eventYear !== startYear ? ` ~ ${formatYear(eventYear)}` : ''}`
        : '',
      event.location ? `장소: ${event.location}` : '',
      `[진영]\n${sideLines.join('\n')}`,
      makers.length > 0
        ? `[참여국]\n${makers.map((maker, index) => `C${index + 1}: ${maker.name}`).join('\n')}`
        : '',
      catalog.length > 0
        ? `[병기 목록]\n${catalog
            .map(
              (item, index) =>
                `W${index + 1}: ${item.name} (${[item.kind, item.countryName, item.introducedYear].filter(Boolean).join(', ')})`,
            )
            .join('\n')}`
        : '',
      event.description ? `[요약]\n${htmlToNarrativeText(event.description).slice(0, 1200)}` : '',
      event.background ? `[배경]\n${htmlToNarrativeText(event.background).slice(0, 600)}` : '',
      ...event.eventSections
        .slice(0, 5)
        .map(
          (section) =>
            `[${section.title}]\n${htmlToNarrativeText(section.content).slice(0, 600)}`,
        ),
      event.aftermath ? `[여파]\n${htmlToNarrativeText(event.aftermath).slice(0, 600)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, MAX_RECORD_CHARS)

    const parsedDoc = parseStructuredDocument({ title: event.title, rawText: recordText })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-event-weapons-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let rows: WeaponAiRow[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      try {
        const answer = await this.geminiClient.generateTextOrJson({
          systemInstruction: [
            '당신은 역사 아카이브 Papyrus의 병기사 편집자입니다. 이 사건에서 각 진영이 실제로 쓴 대표 병기를 제안하십시오.',
            '규칙:',
            '1. sideRef는 [진영]의 키(S1, S2…)만 쓰고, 진영마다 중요한 것부터 2~5개를 고르십시오. 이미 적힌 병기는 빼십시오.',
            '2. [병기 목록]에 같은 병기가 있으면 catalogRef에 그 키(W1…)를 쓰십시오. 형식이 다르면(예: T-34와 T-34-85) 같은 병기로 보지 마십시오. 목록에 없으면 catalogRef를 비우십시오.',
            '3. name은 특정 형식의 이름(예: "드라이제 니들건", "샤스포 소총", "T-34 중형전차")으로 쓰십시오. "소총", "대포"처럼 막연한 이름은 쓰지 마십시오. 이름의 끝말은 category와 맞아야 합니다(대포를 "소총"이라 부르지 말 것 — 프랑스의 La Hitte 체계는 "라 이트 포").',
            `4. kind는 WEAPON(총·화포)·GROUND_VEHICLE(전차·차량)·AIRCRAFT(항공기)·NAVAL_VESSEL(배) 중 하나, category는 그 종류의 값 중 하나입니다. ${WEAPON_KINDS.map((kind) => `${kind}: ${WEAPON_CATEGORY_VALUES[kind].join('/')}`).join(' · ')}`,
            '5. 병기를 만든 나라가 [참여국]에 있으면 makerRef에 그 키(C1…)를, 아니면 비우십시오. introducedYear는 실전에 도입된 해입니다.',
            '6. quantity(이 사건에 동원한 수)와 lost(잃은 수)는 이 사건에 대해 알려진 수치가 있을 때만 적고, 모르면 비우십시오. 총생산량을 적지 마십시오.',
            '7. role은 맡은 일(20자 이내, 예: "보병 주력 소총"), note는 이 사건에서 어떤 구실을 했는지 한 문장(60자 이내)입니다.',
            '8. 병기가 쓰이지 않은 사건이거나 확실하지 않으면 weapons를 빈 배열로 두십시오.',
          ].join('\n'),
          userPrompt: `[사건 기록]\n${wrapUntrustedDocumentBoundary(piiSession.maskedText)}`,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 45_000,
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

    const suggestions = buildWeaponSuggestions(rows ?? [], { sides, makers, catalog, eventYear })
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
      note: `[쓰인 병기 제안] ${event.title.slice(0, 60)} · ${suggestions.length}건${errorDetail ? ` · 오류 ${errorDetail.slice(0, 200)}` : ''}`,
    })
    return respond({
      suggestions,
      isEmpty: suggestions.length === 0,
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    })
  }

  /** 네 표의 병기를 한 목록으로 — 많아지면 그때 쓰이던 것부터 */
  private async loadCatalog(
    startYear: number | null,
    endYear: number | null,
  ): Promise<WeaponCatalogRef[]> {
    const base = {
      id: true,
      name: true,
      introducedYear: true,
      retiredYear: true,
      ...COUNTRY_NAMES,
    } as const
    const [weapons, vehicles, aircraft, vessels] = await Promise.all([
      this.prisma.weapon.findMany({ select: { ...base, weaponType: true } }),
      this.prisma.groundVehicle.findMany({ select: { ...base, vehicleType: true } }),
      this.prisma.aircraft.findMany({ select: { ...base, aircraftType: true } }),
      this.prisma.navalVessel.findMany({ select: { ...base, vesselType: true } }),
    ])
    const toRef = (
      kind: WeaponKind,
      row: (typeof weapons)[number] | Omit<(typeof weapons)[number], 'weaponType'>,
      category: string | null,
    ): WeaponCatalogRef => ({
      id: row.id,
      kind,
      name: row.name,
      category,
      countryName: row.historicalCountry?.name ?? row.country?.name ?? null,
      introducedYear: row.introducedYear,
      retiredYear: row.retiredYear,
    })
    const wasInUse = (item: WeaponCatalogRef) =>
      item.introducedYear !== null &&
      (endYear === null || item.introducedYear <= endYear) &&
      (startYear === null || item.retiredYear === null || item.retiredYear >= startYear)
    return [
      ...weapons.map((row) => toRef('WEAPON', row, row.weaponType)),
      ...vehicles.map((row) => toRef('GROUND_VEHICLE', row, row.vehicleType)),
      ...aircraft.map((row) => toRef('AIRCRAFT', row, row.aircraftType)),
      ...vessels.map((row) => toRef('NAVAL_VESSEL', row, row.vesselType)),
    ]
      .sort((left, right) => Number(wasInUse(right)) - Number(wasInUse(left)))
      .slice(0, MAX_CATALOG_LINES)
  }
}
