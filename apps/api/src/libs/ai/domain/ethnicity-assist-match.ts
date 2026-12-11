/**
 * 민족 페이지 AI — 응답 읽기와 DB 매칭(순수 로직). 서비스가 DB를 읽어 넘긴다.
 */
import type {
  EthnicityCountryKind,
  EthnicityCountryRole,
  EthnicityCountryStatus,
} from './ai-ethnicity-assist.types'
import {
  type CountryNameMention,
  isPeriodCompatible,
  matchingRowsFor,
  normalizeCountryName,
  type TransitionCountryRow,
} from './historical-transition-match'

export interface EthnicityRow {
  id: string
  name: string
  nameLocal: string | null
  parentId: string | null
}

export interface AiEthnicityForm {
  name: string | null
  nameLocal: string | null
  description: string | null
  parentName: string | null
}

export interface AiEthnicityCountryMention extends CountryNameMention {
  kind: EthnicityCountryKind
  role: EthnicityCountryRole
  evidence: string | null
}

const MAX_COUNTRIES = 12

function parseJson(text: string): unknown {
  try {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
    return JSON.parse((fenced ? fenced[1] : text).trim())
  } catch {
    return null
  }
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

/** 비교용 민족 이름 — '게르만족'·'게르만인'·'게르만'을 같게 본다 */
export function normalizeEthnicityName(raw: string | null | undefined): string {
  return normalizeCountryName(raw).replace(/(민족|족|인|people|peoples)$/u, '')
}

export function parseAiEthnicityForm(text: string): AiEthnicityForm | null {
  const parsed = parseJson(text) as Record<string, unknown> | null
  if (!parsed || typeof parsed !== 'object') return null
  return {
    name: cleanText(parsed.name, 100),
    nameLocal: cleanText(parsed.nameLocal, 100),
    description: cleanText(parsed.description, 600),
    parentName: cleanText(parsed.parentName, 100),
  }
}

/** 이 민족과 그 아래(하위의 하위까지) — 상위 민족 후보에서 뺀다(순환 방지) */
export function selfAndDescendantIds(rows: EthnicityRow[], rootId: string | null | undefined): Set<string> {
  const excluded = new Set<string>()
  if (!rootId) return excluded
  const queue = [rootId]
  while (queue.length > 0) {
    const current = queue.shift() as string
    if (excluded.has(current)) continue
    excluded.add(current)
    rows.filter((row) => row.parentId === current).forEach((row) => queue.push(row.id))
  }
  return excluded
}

/** 이름(또는 원어명)이 같은 등록 민족 */
export function findEthnicityByName(
  rows: EthnicityRow[],
  name: string | null | undefined,
  excludedIds: Set<string> = new Set(),
): EthnicityRow | null {
  const key = normalizeEthnicityName(name)
  if (!key) return null
  return (
    rows.find(
      (row) =>
        !excludedIds.has(row.id) &&
        (normalizeEthnicityName(row.name) === key || normalizeEthnicityName(row.nameLocal) === key),
    ) ?? null
  )
}

export function parseAiEthnicityCountries(text: string): AiEthnicityCountryMention[] | null {
  const parsed = parseJson(text) as { countries?: unknown } | null
  if (!parsed || !Array.isArray(parsed.countries)) return null
  const mentions: AiEthnicityCountryMention[] = []
  const seen = new Set<string>()
  for (const rawItem of parsed.countries) {
    const item = (rawItem ?? {}) as Record<string, unknown>
    const kind = item.kind
    if (kind !== 'historical' && kind !== 'modern') continue
    const name = cleanText(item.name, 80)
    if (!name) continue
    const dedupeKey = `${kind}:${normalizeCountryName(name)}`
    if (seen.has(dedupeKey) || mentions.length >= MAX_COUNTRIES) continue
    seen.add(dedupeKey)
    mentions.push({
      kind,
      name,
      originalName: cleanText(item.originalName, 80),
      startYear: kind === 'historical' ? cleanYear(item.startYear) : null,
      endYear: kind === 'historical' ? cleanYear(item.endYear) : null,
      role: item.role === 'FOUNDER' ? 'FOUNDER' : 'MAJOR',
      evidence: cleanText(item.evidence, 240),
    })
  }
  return mentions
}

/**
 * 이름이 맞는 DB 나라를 고르고 상태를 붙인다.
 * 역사 국가는 같은 이름이라도 시기가 어긋나면 다른 나라로 본다(계승 찾기와 같은 규칙).
 */
export function classifyEthnicityCountry(
  mention: AiEthnicityCountryMention,
  rows: TransitionCountryRow[],
  linkedIds: Set<string>,
): { status: EthnicityCountryStatus; matches: TransitionCountryRow[] } {
  const named = matchingRowsFor(mention, rows, '')
  const alreadyLinked = named.find((row) => linkedIds.has(row.id))
  if (alreadyLinked) return { status: 'LINKED', matches: [alreadyLinked] }
  const samePeriod =
    mention.kind === 'historical' ? named.filter((row) => isPeriodCompatible(mention, row)) : named
  if (samePeriod.length === 0) return { status: 'UNREGISTERED', matches: [] }
  if (samePeriod.length > 1) return { status: 'AMBIGUOUS', matches: samePeriod.slice(0, 3) }
  return { status: 'MATCHED', matches: samePeriod }
}
