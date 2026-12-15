/**
 * 등록 표기 맞추기 — AI가 검색·일반 지식에서 가져온 외래어 표기('킬데베르트')를 DB에 등록된 표기('힐데베르트')로.
 *
 * 같은 원어를 한글로 옮길 때 흔들리는 자리만 다룬다(전부 바꾸면 다른 사람 이름까지 건드린다).
 *  - 첫 글자 힐 ↔ 킬 : Chil- (Childebert·Chilperic·Childeric)
 *  - 핵심 이름 끝 리크 ↔ 리히 : -ric (Theuderic·Childeric)
 * 등록 이름마다 다른 표기를 만들어 두고, AI 글에서 그 표기를 찾아 등록 표기로 바꾼다.
 * 다른 표기가 다른 등록 인물의 이름이거나 두 등록 이름으로 갈리면 바꾸지 않는다.
 */
import { Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'

/** 서수 꼬리 — '힐데베르트 1세'의 ' 1세' */
const ORDINAL_TAIL = /(\s*제?\d{1,3}세)$/

const LEADING_PAIRS: ReadonlyArray<readonly [string, string]> = [['힐', '킬']]
const TRAILING_PAIRS: ReadonlyArray<readonly [string, string]> = [['리크', '리히']]

function splitOrdinalTail(name: string): { core: string; tail: string } {
  const match = ORDINAL_TAIL.exec(name)
  if (!match) return { core: name, tail: '' }
  return { core: name.slice(0, match.index), tail: match[1] }
}

/** 표기 흔들림을 한쪽으로 접은 비교용 이름 — '킬데베르트1세' → '힐데베르트1세', '테우데리히' → '테우데리크' */
export function foldNameSpelling(name: string): string {
  const { core, tail } = splitOrdinalTail(name)
  let folded = core
  for (const [canonical, variant] of LEADING_PAIRS) {
    if (folded.startsWith(variant)) folded = canonical + folded.slice(variant.length)
  }
  for (const [canonical, variant] of TRAILING_PAIRS) {
    if (folded.endsWith(variant)) folded = folded.slice(0, -variant.length) + canonical
  }
  return folded + tail
}

/** 등록 이름의 다른 표기들(자기 자신 제외) — '힐데리크 3세' → ['킬데리크 3세', '힐데리히 3세', '킬데리히 3세'] */
export function spellingVariants(name: string): string[] {
  const { core, tail } = splitOrdinalTail(name.trim())
  if ([...core].filter((char) => /[가-힣]/.test(char)).length < 3) return []
  let cores = [core]
  for (const pair of LEADING_PAIRS) {
    const [left, right] = pair
    const from = core.startsWith(left) ? left : core.startsWith(right) ? right : null
    if (!from) continue
    const to = from === left ? right : left
    cores = cores.flatMap((value) => [value, to + value.slice(from.length)])
  }
  for (const pair of TRAILING_PAIRS) {
    const [left, right] = pair
    const from = core.endsWith(left) ? left : core.endsWith(right) ? right : null
    if (!from) continue
    const to = from === left ? right : left
    cores = cores.flatMap((value) => [value, value.slice(0, -from.length) + to])
  }
  return [...new Set(cores.map((value) => value + tail))].filter((value) => value !== name.trim())
}

export interface SpellingReplacement {
  variant: string
  canonical: string
}

/**
 * 등록 이름들 → 바꿀 표 — 서수 붙은 이름과 서수 없는 핵심 이름 둘 다.
 * 다른 표기가 그 자체로 등록 이름이거나, 두 등록 이름으로 갈리면 뺀다. 긴 표기부터(부분 겹침 방지).
 */
export function buildSpellingReplacements(registeredNames: ReadonlyArray<string>): SpellingReplacement[] {
  const registered = new Set(registeredNames.map((name) => name.trim()).filter(Boolean))
  const registeredCores = new Set([...registered].map((name) => splitOrdinalTail(name).core))
  const targets = new Map<string, Set<string>>()
  const add = (variant: string, canonical: string) => {
    if (registered.has(variant) || registeredCores.has(variant)) return
    const set = targets.get(variant) ?? new Set<string>()
    set.add(canonical)
    targets.set(variant, set)
  }
  for (const name of registered) {
    for (const variant of spellingVariants(name)) add(variant, name)
    const { core, tail } = splitOrdinalTail(name)
    if (tail) for (const variant of spellingVariants(core)) add(variant, core)
  }
  return [...targets.entries()]
    .filter(([, canonicals]) => canonicals.size === 1)
    .map(([variant, canonicals]) => ({ variant, canonical: [...canonicals][0] }))
    .sort((left, right) => right.variant.length - left.variant.length)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** AI 글의 다른 표기를 등록 표기로 — 앞이 한글이면(다른 낱말의 일부) 건드리지 않는다 */
export function alignRegisteredSpellings(text: string, replacements: ReadonlyArray<SpellingReplacement>): string {
  let result = text
  for (const { variant, canonical } of replacements) {
    if (!result.includes(variant)) continue
    result = result.replace(new RegExp(`(?<![가-힣])${escapeRegExp(variant)}`, 'g'), canonical)
  }
  return result
}

const CACHE_MS = 10 * 60_000

/** 등록 인물 이름으로 만든 바꿀 표 — 10분 캐시(인물 수가 적고, 이름은 자주 안 바뀐다) */
@Injectable()
export class RegisteredNameSpellingService {
  private readonly logger = new Logger(RegisteredNameSpellingService.name)
  private cache: { at: number; replacements: SpellingReplacement[] } | null = null

  constructor(private readonly prisma: PrismaService) {}

  async replacements(): Promise<SpellingReplacement[]> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.replacements
    try {
      const persons = await this.prisma.person.findMany({ select: { name: true } })
      const replacements = buildSpellingReplacements(persons.map((person) => person.name))
      this.cache = { at: Date.now(), replacements }
      return replacements
    } catch (error) {
      this.logger.warn(`등록 표기 표를 만들지 못했습니다: ${error instanceof Error ? error.message : String(error)}`)
      return this.cache?.replacements ?? []
    }
  }

  async align(text: string): Promise<string> {
    if (!text) return text
    return alignRegisteredSpellings(text, await this.replacements())
  }
}
