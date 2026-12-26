import { Injectable, Optional } from '@nestjs/common'
import { PrismaService } from '../../../../prisma/prisma.service'

import type {
  EventFormGroundingCheckDto,
  EventFormGroundingRefDto,
  EventFormGroundingRequestDto,
  EventFormGroundingResponseDto,
} from '../domain/ai-event-form-grounding.types'
import type { RagCitationItem } from '../domain/ai.types'
import { QdrantVectorService } from '../infrastructure/qdrant-vector.service'

const MAX_REFS = 8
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

function stripHtmlTags(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatSignedSpan(
  startSigned: number | null,
  endSigned: number | null,
): string | null {
  const fmt = (val: number) => (val < 0 ? `기원전 ${Math.abs(val)}` : `${val}`)
  if (startSigned == null && endSigned == null) return null
  if (startSigned != null && endSigned != null && startSigned !== endSigned) {
    return `${fmt(startSigned)}–${fmt(endSigned)}`
  }
  return fmt(startSigned ?? endSigned!)
}

interface CandidateGroundingSource {
  dedupeId: string
  title: string
  locator: string | null
  docKind: string
  snippet: string
  yearLabel: string | null
  sourceTier: string | null
  /** 구조화된 생몰·존속 범위가 초안 연도를 포괄하는지(인물·역사국가 정본 보조 판정) */
  coversDraftYear?: boolean
}

@Injectable()
export class AiEventFormGroundingService {
  constructor(
    private readonly vectorService: QdrantVectorService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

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

    const [hits, dbSupplements] = await Promise.all([
      this.vectorService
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
        .catch((): RagCitationItem[] => []),
      this.loadDirectArchiveRecords({
        actorAccountId,
        persons,
        countries,
        draftSignedYear: draftYear
          ? (draftYear.isBc ? -1 : 1) * draftYear.year
          : null,
      }),
    ])

    const seenSourceIds = new Set<string>()
    const mergedSources: CandidateGroundingSource[] = []
    for (let idx = 0; idx < hits.length; idx++) {
      const hit = hits[idx]
      const dedupeId = `${hit.docKind}:${hit.subjectId}:${hit.chunkId}:${hit.title}:${idx}`
      seenSourceIds.add(`${hit.docKind}:${hit.subjectId}`)
      mergedSources.push({
        dedupeId,
        title: hit.title,
        locator: hit.locator,
        docKind: hit.docKind,
        snippet: hit.snippet,
        yearLabel: hit.yearLabel,
        sourceTier: hit.sourceTier ?? null,
      })
    }
    for (const sup of dbSupplements) {
      if (seenSourceIds.has(sup.dedupeId)) continue
      seenSourceIds.add(sup.dedupeId)
      mergedSources.push(sup)
    }

    const personKeys = persons.map((person) => ({ person, keys: nameKeys(person) }))
    const countryKeys = countries.map((country) => ({ country, keys: nameKeys(country) }))
    const tokens = titleTokens(title)
    const titleKey = nameKey(title)

    /*
     * 초안 항목이 실제로 나오는 기록만 근거로 친다 — 제목(전체 또는 낱말 둘 이상)·인물이 나오거나,
     * 연도와 참여국이 함께 나올 때(역사국가 정본의 존속 연대가 사건 연도를 포괄하는 경우 포함).
     * 참여국 이름 하나('미국')만으로는 근거가 되지 않는다.
     */
    const relevant = mergedSources
      .map((source) => {
        const raw = `${source.title} ${source.locator ?? ''} ${source.yearLabel ?? ''} ${source.snippet}`
        const key = nameKey(`${source.title} ${source.locator ?? ''} ${source.snippet}`)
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
        const mentionsDate = draftYear
          ? mentionsYear(raw, draftYear.year) || Boolean(source.coversDraftYear)
          : false
        const isRelevant =
          mentionsTitle ||
          mentionedPersons.length > 0 ||
          (mentionsDate && mentionedCountries.length > 0)
        return {
          source,
          mentionedPersons,
          mentionedCountries,
          mentionsDate,
          isRelevant,
        }
      })
      .filter((entry) => entry.isRelevant)
      .slice(0, MAX_REFS)
      .map((entry, index) => ({ ...entry, refKey: `G${index + 1}` }))

    const refs: EventFormGroundingRefDto[] = relevant.map(({ source, refKey }) => ({
      refKey,
      title: source.title,
      locator: source.locator,
      docKind: source.docKind,
      snippet: source.snippet.replace(/\s+/g, ' ').trim().slice(0, SNIPPET_CHARS),
      yearLabel: source.yearLabel,
      sourceTier: source.sourceTier,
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

  /**
   * Qdrant 코퍼스에 포함되지 않는 인물 전기(Person) 및 역사국가 정본(HistoricalCountry)을
   * 직접 대조해, 방금 등록한 인물·역사국가도 거짓 '근거 확인 필요'로 뜨지 않게 보완한다.
   *
   * 인물·국가는 계정별 소유다 — 요청 계정의 기록만 읽는다. 벡터 검색(PUBLIC + 내 계정 ACL)을 거치지 않는
   * 길이라, 여기서 거르지 않으면 남의 계정 전기·국가 서술이 근거로 그대로 노출된다. 계정을 모르면 읽지 않는다.
   */
  private async loadDirectArchiveRecords(params: {
    actorAccountId: string | undefined
    persons: string[]
    countries: string[]
    draftSignedYear: number | null
  }): Promise<CandidateGroundingSource[]> {
    if (!this.prisma || !params.actorAccountId) return []
    const accountId = params.actorAccountId
    const personSearchTerms = [
      ...new Set(
        params.persons
          .flatMap((person) =>
            person
              .replace(/\([^)]*\)/g, '')
              .split(/[\s·・]+/)
              .map((tok) => tok.trim())
              .filter((tok) => tok.length >= 2 && !/^\d/.test(tok)),
          )
          .slice(0, 12),
      ),
    ]
    const countrySearchTerms = [
      ...new Set(
        params.countries
          .map((country) => country.replace(/\([^)]*\)/g, '').trim())
          .filter((tok) => tok.length >= 2)
          .slice(0, 8),
      ),
    ]

    try {
      const [dbPersons, dbHistCountries] = await Promise.all([
        personSearchTerms.length > 0 &&
        typeof this.prisma.person?.findMany === 'function'
          ? this.prisma.person.findMany({
              where: {
                accountId,
                OR: personSearchTerms.flatMap((tok) => [
                  { name: { contains: tok } },
                  { surname: { contains: tok } },
                  { originalName: { contains: tok } },
                ]),
              },
              select: {
                id: true,
                name: true,
                surname: true,
                middleName: true,
                originalName: true,
                nameDisplayOrder: true,
                biography: true,
                birthEra: true,
                birthDate: true,
                deathEra: true,
                deathDate: true,
                floruitEra: true,
                floruitStartYear: true,
                floruitEndYear: true,
              },
              take: 24,
            })
          : Promise.resolve([]),
        countrySearchTerms.length > 0 &&
        typeof this.prisma.historicalCountry?.findMany === 'function'
          ? this.prisma.historicalCountry.findMany({
              where: {
                accountId,
                OR: countrySearchTerms.flatMap((tok) => [
                  { name: { contains: tok } },
                  { enName: { contains: tok } },
                ]),
              },
              select: {
                id: true,
                name: true,
                enName: true,
                description: true,
                history: true,
                startEra: true,
                startYear: true,
                endEra: true,
                endYear: true,
              },
              take: 16,
            })
          : Promise.resolve([]),
      ])

      const results: CandidateGroundingSource[] = []

      for (const p of dbPersons) {
        const displayName =
          p.nameDisplayOrder === 'western'
            ? [p.name, p.middleName, p.surname].filter(Boolean).join(' ')
            : `${p.surname ?? ''}${p.name}`.trim() || p.name
        const birthSigned = p.birthDate
          ? (p.birthEra === 'BC' ? -1 : 1) * p.birthDate.getUTCFullYear()
          : p.floruitStartYear != null
            ? (p.floruitEra === 'BC' ? -1 : 1) * p.floruitStartYear
            : null
        const deathSigned = p.deathDate
          ? (p.deathEra === 'BC' ? -1 : 1) * p.deathDate.getUTCFullYear()
          : p.floruitEndYear != null
            ? (p.floruitEra === 'BC' ? -1 : 1) * p.floruitEndYear
            : null
        if (params.draftSignedYear != null) {
          if (birthSigned != null && params.draftSignedYear < birthSigned - 5) {
            continue
          }
          if (deathSigned != null && params.draftSignedYear > deathSigned + 30) {
            continue
          }
        }
        const bioClean = stripHtmlTags(p.biography)
        const spanLabel = formatSignedSpan(birthSigned, deathSigned)
        const snippet =
          bioClean ||
          [displayName, p.originalName, spanLabel ? `생몰·활동 ${spanLabel}` : null]
            .filter(Boolean)
            .join(' · ')
        const coversDraftYear = Boolean(
          params.draftSignedYear != null &&
            birthSigned != null &&
            params.draftSignedYear >= birthSigned &&
            (deathSigned == null || params.draftSignedYear <= deathSigned),
        )
        results.push({
          dedupeId: `PERSON_RECORD:${p.id}`,
          title: displayName,
          locator: p.originalName || null,
          docKind: 'PERSON_RECORD',
          snippet,
          yearLabel: spanLabel,
          sourceTier: null,
          coversDraftYear,
        })
      }

      for (const hc of dbHistCountries) {
        const startSigned =
          hc.startYear != null
            ? (hc.startEra === 'BC' ? -1 : 1) * hc.startYear
            : null
        const endSigned =
          hc.endYear != null ? (hc.endEra === 'BC' ? -1 : 1) * hc.endYear : null
        const coversDraftYear = Boolean(
          params.draftSignedYear != null &&
            (startSigned != null || endSigned != null) &&
            (startSigned == null || params.draftSignedYear >= startSigned - 5) &&
            (endSigned == null || params.draftSignedYear <= endSigned + 5),
        )
        if (params.draftSignedYear != null && !coversDraftYear) {
          continue
        }
        const descClean =
          stripHtmlTags(hc.description) || stripHtmlTags(hc.history)
        const spanLabel = formatSignedSpan(startSigned, endSigned)
        results.push({
          dedupeId: `POLITY_RECORD:${hc.id}`,
          title: hc.name,
          locator: hc.enName || null,
          docKind: 'POLITY_RECORD',
          snippet:
            descClean ||
            [hc.name, hc.enName, spanLabel ? `존속 ${spanLabel}` : null]
              .filter(Boolean)
              .join(' · '),
          yearLabel: spanLabel,
          sourceTier: null,
          coversDraftYear,
        })
      }

      return results
    } catch {
      return []
    }
  }
}
