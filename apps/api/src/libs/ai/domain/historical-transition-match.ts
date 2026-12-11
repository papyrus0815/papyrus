/**
 * 역사국가 '계승' AI 찾기 — AI가 준 전신·후신을 DB 역사국가와 맞추고 상태를 붙이는 순수 로직.
 * 서비스(ai-historical-transition.service)가 DB를 읽어 넘기고, 여기서는 아무것도 쓰지 않는다.
 */
import { outlivesOrEndsWithSuzerain } from '../../historical-country/domain/suzerain-successor-guard'
import type {
  HistoricalTransitionCandidateStatus,
  HistoricalTransitionDirection,
  HistoricalTransitionEventType,
  HistoricalTransitionMatchDto,
} from './ai-historical-transition.types'

export const TRANSITION_EVENT_TYPES: readonly HistoricalTransitionEventType[] = [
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
]

/** 나라 이름 매칭에 필요한 것만 — 민족 '관련 국가' 찾기도 같은 매칭을 쓴다 */
export type CountryNameMention = Pick<AiTransitionMention, 'name' | 'originalName' | 'startYear' | 'endYear'>

export interface AiTransitionMention {
  direction: HistoricalTransitionDirection
  name: string
  originalName: string | null
  startYear: number | null
  endYear: number | null
  eventType: HistoricalTransitionEventType
  transitionScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  evidence: string | null
}

export interface TransitionCountryRow {
  id: string
  name: string
  enName: string | null
  startEra: 'BC' | 'AD' | null
  startYear: number | null
  endEra: 'BC' | 'AD' | null
  endYear: number | null
}

/** 이미 걸린 계승 한 건 — 이 나라 쪽에서 본 상대 나라 기준 */
export interface ExistingTransitionRef {
  id: string
  eventType: HistoricalTransitionEventType
  transitionScope: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
}

/** 이 나라와 이미 이어진 나라들 — 상태를 가르는 데 쓴다 */
export interface TransitionEgoContext {
  id: string
  endEra: 'BC' | 'AD' | null
  endYear: number | null
  /** 상대 나라 id → 이 나라의 전신으로 걸린 계승 */
  predecessors: Map<string, ExistingTransitionRef>
  /** 상대 나라 id → 이 나라의 후신으로 걸린 계승 */
  successors: Map<string, ExistingTransitionRef>
  /** 상위국 id → 소속 종류들 (이 나라가 그 안에 있었다) */
  parentRoles: Map<string, Set<string>>
  /** 하위국 id → 소속 종류들 (그 나라가 이 나라 안에 있었다) */
  memberRoles: Map<string, Set<string>>
}

/** 상위국이 하위국을 끝내고 이어받은 경우에만 쓰는 전환 유형 — 등록 화면·서버 검사와 같은 규칙 */
export const SUZERAIN_ANNEXATION_EVENT_TYPES: readonly HistoricalTransitionEventType[] = [
  'CONQUEST',
  'UNION',
  'TREATY',
]

const MAX_PER_DIRECTION = 8
/** AI 연도와 DB 존속기간이 이만큼 어긋나도 같은 나라로 본다 */
const PERIOD_TOLERANCE_YEARS = 30

export function signedCountryYear(year: number | null, era: string | null): number | null {
  if (year == null) return null
  return era === 'BC' ? -year : year
}

function yearText(signed: number): string {
  return signed < 0 ? `기원전 ${-signed}` : String(signed)
}

export function periodLabelFromYears(start: number | null, end: number | null): string | null {
  if (start == null && end == null) return null
  return `${start != null ? yearText(start) : '?'}–${end != null ? yearText(end) : ''}`
}

/** 비교용 — 공백·문장부호를 없애고 소문자로 */
export function normalizeCountryName(raw: string | null | undefined): string {
  return (raw ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·・\-–—_.,'"“”‘’()[\]{}]/g, '')
}

/** 괄호 설명을 뗀 핵심 이름 — '아키텐 분국 (메로빙거)' → '아키텐 분국' */
export function coreCountryName(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim()
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed.slice(0, maxLength) : null
}

function cleanYear(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const rounded = Math.round(value)
  return rounded === 0 || Math.abs(rounded) > 3000 ? null : rounded
}

/** 모델 응답(JSON 문자열) → 전신·후신 언급. 읽지 못하면 null */
export function parseAiTransitions(text: string): AiTransitionMention[] | null {
  let parsed: unknown
  try {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
    parsed = JSON.parse((fenced ? fenced[1] : text).trim())
  } catch {
    return null
  }
  const rawItems = (parsed as { transitions?: unknown })?.transitions
  if (!Array.isArray(rawItems)) return null

  const mentions: AiTransitionMention[] = []
  const seen = new Set<string>()
  const perDirection = { predecessor: 0, successor: 0 }
  for (const rawItem of rawItems) {
    const item = (rawItem ?? {}) as Record<string, unknown>
    const direction = item.direction
    if (direction !== 'predecessor' && direction !== 'successor') continue
    const name = cleanText(item.name, 80)
    if (!name) continue
    const dedupeKey = `${direction}:${normalizeCountryName(name)}`
    if (seen.has(dedupeKey) || perDirection[direction] >= MAX_PER_DIRECTION) continue
    seen.add(dedupeKey)
    perDirection[direction] += 1
    const rawEventType = String(item.eventType ?? '').trim().toUpperCase()
    const rawScope = String(item.transitionScope ?? '').trim().toUpperCase()
    mentions.push({
      direction,
      name,
      originalName: cleanText(item.originalName, 80),
      startYear: cleanYear(item.startYear),
      endYear: cleanYear(item.endYear),
      eventType: (TRANSITION_EVENT_TYPES as readonly string[]).includes(rawEventType)
        ? (rawEventType as HistoricalTransitionEventType)
        : 'SUCCESSION',
      transitionScope:
        rawScope === 'STATE_SUCCESSION' || rawScope === 'REGIME_CHANGE' ? rawScope : null,
      evidence: cleanText(item.evidence, 240),
    })
  }
  return mentions
}

/** DB 검색어 — 이름과 괄호를 뗀 핵심 이름 */
export function searchNamesFor(mention: CountryNameMention): string[] {
  return [
    ...new Set(
      [mention.name, coreCountryName(mention.name), mention.originalName]
        .map((value) => (value ?? '').trim())
        .filter((value) => value.length >= 2),
    ),
  ]
}

function periodDistance(mention: CountryNameMention, row: TransitionCountryRow): number | null {
  const rowStart = signedCountryYear(row.startYear, row.startEra)
  const rowEnd = signedCountryYear(row.endYear, row.endEra)
  const gaps: number[] = []
  if (mention.startYear != null && rowStart != null) gaps.push(Math.abs(mention.startYear - rowStart))
  if (mention.endYear != null && rowEnd != null) gaps.push(Math.abs(mention.endYear - rowEnd))
  return gaps.length > 0 ? Math.max(...gaps) : null
}

/** 같은 이름이라도 이만큼 시작·끝이 모두 어긋나면 다른 나라로 본다 */
const SAME_COUNTRY_MAX_GAP_YEARS = 100

/**
 * AI가 말한 나라와 DB 나라가 같은 시기의 나라인가 — 이름만 같은 다른 시기 나라를 걸러 낸다.
 * (폴란드 입헌왕국 → '폴란드 왕국(1916–1918)'을 DB 폴란드 왕국(1025–1569)에 잇던 문제)
 * 존속기간이 겹치지 않거나, 아는 시작·끝 연도가 모두 100년 넘게 어긋나면 다른 나라다.
 * 연도를 모르면 판단하지 않고 같은 나라로 둔다.
 */
export function isPeriodCompatible(mention: CountryNameMention, row: TransitionCountryRow): boolean {
  const rowStart = signedCountryYear(row.startYear, row.startEra)
  const rowEnd = signedCountryYear(row.endYear, row.endEra)
  const mentionStart = mention.startYear
  const mentionEnd = mention.endYear
  if (mentionStart == null && mentionEnd == null) return true
  if (rowStart == null && rowEnd == null) return true

  const overlaps =
    (mentionStart == null || rowEnd == null || mentionStart <= rowEnd) &&
    (rowStart == null || mentionEnd == null || rowStart <= mentionEnd)
  if (!overlaps) return false

  const knownGaps: number[] = []
  if (mentionStart != null && rowStart != null) knownGaps.push(Math.abs(mentionStart - rowStart))
  if (mentionEnd != null && rowEnd != null) knownGaps.push(Math.abs(mentionEnd - rowEnd))
  return knownGaps.length === 0 || Math.min(...knownGaps) <= SAME_COUNTRY_MAX_GAP_YEARS
}

/**
 * 이름이 맞는 DB 나라 — 정확한 이름(또는 영문명)이 먼저, 없으면 괄호를 뗀 핵심 이름.
 * 여럿이면 AI 연도와 존속기간이 가까운 것만 남긴다(같은 이름의 제1기·제2기 공국 등).
 */
export function matchingRowsFor(
  mention: CountryNameMention,
  rows: TransitionCountryRow[],
  egoId: string,
): TransitionCountryRow[] {
  const candidates = rows.filter((row) => row.id !== egoId)
  const exactKeys = new Set(
    [mention.name, mention.originalName].map(normalizeCountryName).filter(Boolean),
  )
  let matched = candidates.filter(
    (row) => exactKeys.has(normalizeCountryName(row.name)) || exactKeys.has(normalizeCountryName(row.enName)),
  )
  if (matched.length === 0) {
    const coreKey = normalizeCountryName(coreCountryName(mention.name))
    matched = coreKey
      ? candidates.filter((row) => normalizeCountryName(coreCountryName(row.name)) === coreKey)
      : []
  }
  if (matched.length <= 1) return matched

  const withDistance = matched.map((row) => ({ row, distance: periodDistance(mention, row) }))
  const close = withDistance.filter(
    (item) => item.distance != null && item.distance <= PERIOD_TOLERANCE_YEARS,
  )
  if (close.length === 0) return matched.slice(0, 3)
  const best = Math.min(...close.map((item) => item.distance ?? 0))
  const nearest = close.filter((item) => item.distance === best)
  return (nearest.length === 1 ? nearest : close).map((item) => item.row).slice(0, 3)
}

/**
 * 소속 관계로 이어진 나라를 계승으로 이을 수 있나.
 * 상위국이 하위국을 정복·합병·조약으로 끝내고 이어받은 경우(아키텐 공국 1453 → 프랑스 왕국)만 된다 —
 * 하위국이 상위국과 함께(또는 더 오래) 존속했거나, 분국(왕가 상속으로 나눈 하위 왕국)이면 소속일 뿐이다.
 * 서버 저장 검사(assertSuccessorsAreNotEnclosingSuzerain)와 같은 기간 규칙을 쓴다.
 */
function canAnnexAcrossMembership(
  roles: Set<string>,
  member: Pick<TransitionCountryRow, 'endEra' | 'endYear'>,
  suzerain: Pick<TransitionCountryRow, 'endEra' | 'endYear'>,
  eventType: HistoricalTransitionEventType,
): boolean {
  if (roles.has('PARTITION')) return false
  if (!SUZERAIN_ANNEXATION_EVENT_TYPES.includes(eventType)) return false
  return !outlivesOrEndsWithSuzerain(member, suzerain)
}

export interface ClassifiedTransitionCandidate {
  status: HistoricalTransitionCandidateStatus
  matches: TransitionCountryRow[]
  /** 상위국·하위국 사이의 병합 — 전환 유형은 정복·합병·조약만 */
  suzerainAnnexation: boolean
  /** LINKED일 때 이미 걸린 계승 */
  existing: ExistingTransitionRef | null
}

/**
 * LINKED — 이미 그 방향으로 이어져 있다
 * MATCHED — DB 나라 하나와 맞았고 이을 수 있다 (상위국 병합이면 suzerainAnnexation)
 * AMBIGUOUS — 같은 이름이 여럿 — 화면에서 고른다
 * REVERSED — 반대 방향으로 이어져 있다(전신으로 찾았는데 후신으로 등록됨)
 * MEMBERSHIP — 상위국·하위국으로 이어져 있고 병합도 아니다 — 계승이 아니다
 * UNREGISTERED — DB에 없는 나라
 */
export function classifyTransitionCandidate(
  mention: AiTransitionMention,
  matches: TransitionCountryRow[],
  ego: TransitionEgoContext,
): ClassifiedTransitionCandidate {
  const result = (
    status: HistoricalTransitionCandidateStatus,
    rows: TransitionCountryRow[],
    extra: Partial<Pick<ClassifiedTransitionCandidate, 'suzerainAnnexation' | 'existing'>> = {},
  ): ClassifiedTransitionCandidate => ({
    status,
    matches: rows,
    suzerainAnnexation: extra.suzerainAnnexation ?? false,
    existing: extra.existing ?? null,
  })
  if (matches.length === 0) return result('UNREGISTERED', [])
  const sameDirection = mention.direction === 'predecessor' ? ego.predecessors : ego.successors
  const opposite = mention.direction === 'predecessor' ? ego.successors : ego.predecessors

  // 이미 걸린 계승은 AI 연도가 어긋나도 그대로 알아본다
  const alreadyLinked = matches.find((row) => sameDirection.has(row.id))
  if (alreadyLinked) {
    return result('LINKED', [alreadyLinked], { existing: sameDirection.get(alreadyLinked.id) ?? null })
  }
  // 이름만 같은 다른 시기 나라는 버린다 — 남는 게 없으면 그 나라는 아직 등록되지 않은 것
  const samePeriod = matches.filter((row) => isPeriodCompatible(mention, row))
  if (samePeriod.length === 0) return result('UNREGISTERED', [])
  if (samePeriod.length > 1) return result('AMBIGUOUS', samePeriod)

  const only = samePeriod[0]
  if (opposite.has(only.id)) return result('REVERSED', samePeriod)

  // 이 나라 → 상위국(후신) 또는 하위국 → 이 나라(전신): 상위국 병합일 때만
  const annexRoles =
    mention.direction === 'successor' ? ego.parentRoles.get(only.id) : ego.memberRoles.get(only.id)
  if (annexRoles) {
    const member = mention.direction === 'successor' ? ego : only
    const suzerain = mention.direction === 'successor' ? only : ego
    return canAnnexAcrossMembership(annexRoles, member, suzerain, mention.eventType)
      ? result('MATCHED', samePeriod, { suzerainAnnexation: true })
      : result('MEMBERSHIP', samePeriod)
  }
  // 상위국을 전신으로, 하위국을 후신으로 — 소속일 뿐 계승이 아니다
  if (ego.parentRoles.has(only.id) || ego.memberRoles.has(only.id)) return result('MEMBERSHIP', samePeriod)
  return result('MATCHED', samePeriod)
}

export function toTransitionMatchDto(row: TransitionCountryRow): HistoricalTransitionMatchDto {
  return {
    historicalCountryId: row.id,
    name: row.name,
    periodLabel: periodLabelFromYears(
      signedCountryYear(row.startYear, row.startEra),
      signedCountryYear(row.endYear, row.endEra),
    ),
  }
}
