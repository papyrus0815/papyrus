/**
 * 역사국가 '계승' AI 찾기 — AI가 준 전신·후신을 DB 역사국가와 맞추고 상태를 붙이는 순수 로직.
 * 서비스(ai-historical-transition.service)가 DB를 읽어 넘기고, 여기서는 아무것도 쓰지 않는다.
 */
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
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
}

/** 이 나라와 이미 이어진 나라들 — 상태를 가르는 데 쓴다 */
export interface TransitionEgoContext {
  id: string
  predecessorIds: Set<string>
  successorIds: Set<string>
  /** 상위국·하위국(분국·속국 등) — 계승이 아니라 소속 관계 */
  membershipIds: Set<string>
}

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
export function searchNamesFor(mention: AiTransitionMention): string[] {
  return [
    ...new Set(
      [mention.name, coreCountryName(mention.name), mention.originalName]
        .map((value) => (value ?? '').trim())
        .filter((value) => value.length >= 2),
    ),
  ]
}

function periodDistance(mention: AiTransitionMention, row: TransitionCountryRow): number | null {
  const rowStart = signedCountryYear(row.startYear, row.startEra)
  const rowEnd = signedCountryYear(row.endYear, row.endEra)
  const gaps: number[] = []
  if (mention.startYear != null && rowStart != null) gaps.push(Math.abs(mention.startYear - rowStart))
  if (mention.endYear != null && rowEnd != null) gaps.push(Math.abs(mention.endYear - rowEnd))
  return gaps.length > 0 ? Math.max(...gaps) : null
}

/**
 * 이름이 맞는 DB 나라 — 정확한 이름(또는 영문명)이 먼저, 없으면 괄호를 뗀 핵심 이름.
 * 여럿이면 AI 연도와 존속기간이 가까운 것만 남긴다(같은 이름의 제1기·제2기 공국 등).
 */
export function matchingRowsFor(
  mention: AiTransitionMention,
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
 * LINKED — 이미 그 방향으로 이어져 있다
 * MATCHED — DB 나라 하나와 맞았고 이을 수 있다
 * AMBIGUOUS — 같은 이름이 여럿 — 화면에서 고른다
 * REVERSED — 반대 방향으로 이어져 있다(전신으로 찾았는데 후신으로 등록됨)
 * MEMBERSHIP — 상위국·하위국으로 이어져 있다 — 계승이 아니다
 * UNREGISTERED — DB에 없는 나라
 */
export function classifyTransitionCandidate(
  mention: AiTransitionMention,
  matches: TransitionCountryRow[],
  ego: TransitionEgoContext,
): { status: HistoricalTransitionCandidateStatus; matches: TransitionCountryRow[] } {
  if (matches.length === 0) return { status: 'UNREGISTERED', matches: [] }
  const sameDirectionIds = mention.direction === 'predecessor' ? ego.predecessorIds : ego.successorIds
  const oppositeIds = mention.direction === 'predecessor' ? ego.successorIds : ego.predecessorIds

  const alreadyLinked = matches.find((row) => sameDirectionIds.has(row.id))
  if (alreadyLinked) return { status: 'LINKED', matches: [alreadyLinked] }
  if (matches.length > 1) return { status: 'AMBIGUOUS', matches }

  const only = matches[0]
  if (oppositeIds.has(only.id)) return { status: 'REVERSED', matches }
  if (ego.membershipIds.has(only.id)) return { status: 'MEMBERSHIP', matches }
  return { status: 'MATCHED', matches }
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
