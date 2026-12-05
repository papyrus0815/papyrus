import { Injectable } from '@nestjs/common'

import type {
  EventFormGroundingCheckDto,
  EventFormGroundingRefDto,
  EventFormGroundingRequestDto,
  EventFormGroundingResponseDto,
} from '../domain/ai-event-form-grounding.types'
import type { RagCitationItem } from '../domain/ai.types'
import { QdrantVectorService } from '../infrastructure/qdrant-vector.service'

const MAX_REFS = 6
const MAX_PERSONS = 12
const MAX_COUNTRIES = 8
const SNIPPET_CHARS = 220

/** 이름 대조용 — 괄호 속 원어·띄어쓰기·가운뎃점 차이는 같은 이름으로 본다 */
export function nameKey(value: string): string {
  return value
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·・.\-]/g, '')
    .toLowerCase()
}

/** 'YYYY-…' · '-YYYY-…'(기원전) → { year, isBc } */
export function parseDraftYear(
  startDate: string | null | undefined,
): { year: number; isBc: boolean } | null {
  const match = /^(-?)(\d{1,4})/.exec(startDate?.trim() ?? '')
  if (!match) return null
  const year = Number(match[2])
  if (!year) return null
  return { year, isBc: match[1] === '-' }
}

function uniqueNames(names: string[] | undefined, limit: number): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of names ?? []) {
    const name = raw?.trim()
    if (!name) continue
    const key = nameKey(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(name)
    if (result.length >= limit) break
  }
  return result
}

/** 이름의 대조 키들 — 전체 이름, 그리고 여러 낱말이면 마지막 낱말('해리 S. 트루먼' → '트루먼', 숫자 낱말 제외) */
export function nameKeys(name: string): string[] {
  const keys = [nameKey(name)]
  const tokens = name
    .replace(/\([^)]*\)/g, '')
    .split(/[\s·・]+/)
    .map((token) => token.replace(/[.\-]/g, ''))
    .filter(Boolean)
  const last = tokens[tokens.length - 1]
  // '표트르 1세'의 '1세'처럼 숫자가 든 낱말은 다른 군주와 겹친다 — 글자로만 된 두 글자 이상일 때만
  if (tokens.length > 1 && last && last.length >= 2 && !/\d/.test(last)) {
    keys.push(last.toLowerCase())
  }
  return [...new Set(keys.filter(Boolean))]
}

/** 제목의 낱말 — 조사('의'·'과' 등 한 글자)는 빼고 두 글자 이상만 */
function titleTokens(title: string): string[] {
  return title
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s·,:–—\-]+/)
    .map((token) => nameKey(token.replace(/(의|과|와|및)$/, '')))
    .filter((token) => token.length >= 2)
}

/** 연도가 근거에 나오나 — 1876이 18760에 걸리지 않게 앞뒤가 숫자가 아닐 때만 */
function mentionsYear(text: string, year: number): boolean {
  return new RegExp(`(^|[^0-9])${year}([^0-9]|$)`).test(text)
}

@Injectable()
export class AiEventFormGroundingService {
  constructor(private readonly vectorService: QdrantVectorService) {}

  async findGrounding(
    dto: EventFormGroundingRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventFormGroundingResponseDto> {
    const startedAt = Date.now()
    const title = dto.title?.trim() ?? ''
    const persons = uniqueNames(dto.personNames, MAX_PERSONS)
    const countries = uniqueNames(dto.countryNames, MAX_COUNTRIES)
    const draftYear = parseDraftYear(dto.startDate)
    if (!title) return { refs: [], checks: [], latencyMs: Date.now() - startedAt }

    const query = [
      title,
      draftYear ? `${draftYear.isBc ? '기원전 ' : ''}${draftYear.year}년` : '',
      persons.slice(0, 6).join(' '),
      countries.join(' '),
    ]
      .filter(Boolean)
      .join(' ')

    const hits: RagCitationItem[] = await this.vectorService
      .searchHybrid({
        query,
        actorAccountId,
        includeSecretClauses: false,
        // 등록 단계라 후대 기록도 근거가 된다(조약 이후 연구·평가 등) — 연도 컷오프 없음
        signedCutoffYear: null,
        // 검색은 낱말 겹침에 기대 느슨한 결과가 섞인다 — 넉넉히 받아 초안 항목이 실제로 나오는 것만 남긴다
        topK: MAX_REFS * 2,
        mode: 'v3',
      })
      .catch(() => [])

    const personKeys = persons.map((person) => ({ person, keys: nameKeys(person) }))
    const countryKeys = countries.map((country) => ({ country, keys: nameKeys(country) }))
    const tokens = titleTokens(title)
    const titleKey = nameKey(title)

    /*
     * 초안 항목이 실제로 나오는 기록만 근거로 친다 — 제목(전체 또는 낱말 둘 이상)·인물이 나오거나,
     * 연도와 참여국이 함께 나올 때. 참여국 이름 하나('미국')만으로는 근거가 되지 않는다.
     */
    const relevant = hits
      .map((hit) => {
        const raw = `${hit.title} ${hit.locator ?? ''} ${hit.yearLabel ?? ''} ${hit.snippet}`
        const key = nameKey(`${hit.title} ${hit.locator ?? ''} ${hit.snippet}`)
        const matchedTitleTokens = tokens.filter((token) => key.includes(token)).length
        const mentionsTitle =
          key.includes(titleKey) ||
          matchedTitleTokens >= Math.min(2, Math.max(tokens.length, 1))
        const mentionedPersons = personKeys
          .filter((entry) => entry.keys.some((candidate) => key.includes(candidate)))
          .map((entry) => entry.person)
        const mentionedCountries = countryKeys
          .filter((entry) => entry.keys.some((candidate) => key.includes(candidate)))
          .map((entry) => entry.country)
        const mentionsDate = draftYear ? mentionsYear(raw, draftYear.year) : false
        const isRelevant =
          mentionsTitle ||
          mentionedPersons.length > 0 ||
          (mentionsDate && mentionedCountries.length > 0)
        return { hit, mentionedPersons, mentionedCountries, mentionsDate, isRelevant }
      })
      .filter((entry) => entry.isRelevant)
      .slice(0, MAX_REFS)
      .map((entry, index) => ({ ...entry, refKey: `G${index + 1}` }))

    const refs: EventFormGroundingRefDto[] = relevant.map(({ hit, refKey }) => ({
      refKey,
      title: hit.title,
      locator: hit.locator,
      docKind: hit.docKind,
      snippet: hit.snippet.replace(/\s+/g, ' ').trim().slice(0, SNIPPET_CHARS),
      yearLabel: hit.yearLabel,
      sourceTier: hit.sourceTier ?? null,
    }))

    const checks: EventFormGroundingCheckDto[] = []
    if (draftYear) {
      checks.push({
        kind: 'date',
        label: `${draftYear.isBc ? '기원전 ' : ''}${draftYear.year}년`,
        refKeys: relevant.filter((entry) => entry.mentionsDate).map((entry) => entry.refKey),
      })
    }
    for (const person of persons) {
      checks.push({
        kind: 'person',
        label: person,
        refKeys: relevant
          .filter((entry) => entry.mentionedPersons.includes(person))
          .map((entry) => entry.refKey),
      })
    }
    for (const country of countries) {
      checks.push({
        kind: 'country',
        label: country,
        refKeys: relevant
          .filter((entry) => entry.mentionedCountries.includes(country))
          .map((entry) => entry.refKey),
      })
    }

    return { refs, checks, latencyMs: Date.now() - startedAt }
  }
}
