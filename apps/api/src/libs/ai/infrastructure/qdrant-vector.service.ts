import { Injectable, OnModuleInit } from '@nestjs/common'
import type { SourceTier } from '@prisma/client'
import * as crypto from 'crypto'
import { PrismaService } from '../../../../prisma/prisma.service'

import type { RagCitationItem, VectorSyncResponseDto } from '../domain/ai.types'
import {
  GeminiClientService,
  VECTOR_DIMENSION,
  computeLocalFeatureVector256,
} from './gemini.service'

const COLLECTION_NAME = 'papyrus_knowledge_v1'

export interface IndexedKnowledgeChunk {
  pointUuid: string
  chunkId: string
  docKind:
    | 'EVENT_SECTION'
    | 'TREATY_TERM'
    | 'LAW_ARTICLE'
    | 'CITATION_QUOTE'
    | 'OBSERVATION_METRIC'
  subjectId: string
  title: string
  locator: string | null
  rawBodyText: string
  contextualText: string
  ownerScope: string
  domain: string | null
  sourceTier: SourceTier | null
  isSecret: boolean
  signedStartYear: number | null
  signedEndYear: number | null
  yearLabel: string | null
  vector: number[]
  localVector: number[]
  naiveVector: number[]
  tokens: string[]
}

interface QdrantSearchHit {
  id: string
  score: number
  payload?: Record<string, unknown>
}

@Injectable()
export class QdrantVectorService implements OnModuleInit {
  private chunksByUuid = new Map<string, IndexedKnowledgeChunk>()
  private docFreq = new Map<string, number>()
  private avgDocLen = 1
  private qdrantAvailable = false
  private indexUsesCloudEmbedding = false
  private lastSyncedAt: Date | null = null
  private lastFreshCheckMs = 0
  private syncInFlight: Promise<VectorSyncResponseDto> | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
  ) {}

  async onModuleInit(): Promise<void> {
    // 서버 기동 시 비동기로 초기 코퍼스 색인 수행 (기동 블로킹 방지)
    setTimeout(() => {
      void this.syncAllFromDatabase({ useCloudEmbedding: false }).catch(() => {
        // 초기 백그라운드 색인 실패는 무시하고 수동/온디맨드 색인 허용
      })
    }, 1500)
  }

  getQdrantUrl(): string {
    return process.env.QDRANT_URL?.trim() || 'http://localhost:6333'
  }

  async checkQdrantHealth(): Promise<boolean> {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 1500)
      const res = await fetch(`${this.getQdrantUrl()}/collections`, {
        signal: controller.signal,
      })
      clearTimeout(timer)
      this.qdrantAvailable = res.ok
      return res.ok
    } catch {
      this.qdrantAvailable = false
      return false
    }
  }

  getIndexStats(): {
    total: number
    breakdown: Record<string, number>
    qdrantConnected: boolean
  } {
    const breakdown: Record<string, number> = {
      EVENT_SECTION: 0,
      TREATY_TERM: 0,
      LAW_ARTICLE: 0,
      CITATION_QUOTE: 0,
      OBSERVATION_METRIC: 0,
    }
    for (const chunk of this.chunksByUuid.values()) {
      breakdown[chunk.docKind] = (breakdown[chunk.docKind] ?? 0) + 1
    }
    return {
      total: this.chunksByUuid.size,
      breakdown,
      qdrantConnected: this.qdrantAvailable,
    }
  }

  async ensureReady(): Promise<void> {
    if (this.chunksByUuid.size === 0 || !this.lastSyncedAt) {
      await this.runDedupedSync({ useCloudEmbedding: false })
      return
    }
    const now = Date.now()
    if (now - this.lastFreshCheckMs < 2500) return
    this.lastFreshCheckMs = now
    const since = this.lastSyncedAt
    try {
      const [freshEvent, freshTreaty, freshLaw] = await Promise.all([
        typeof this.prisma.event?.findFirst === 'function'
          ? this.prisma.event.findFirst({
              where: { deletedAt: null, updatedAt: { gt: since } },
              select: { id: true },
            })
          : null,
        typeof this.prisma.treaty?.findFirst === 'function'
          ? this.prisma.treaty.findFirst({
              where: { updatedAt: { gt: since } },
              select: { id: true },
            })
          : null,
        typeof this.prisma.law?.findFirst === 'function'
          ? this.prisma.law.findFirst({
              where: { updatedAt: { gt: since } },
              select: { id: true },
            })
          : null,
      ])
      if (freshEvent || freshTreaty || freshLaw) {
        await this.runDedupedSync({
          useCloudEmbedding: this.indexUsesCloudEmbedding,
        })
      }
    } catch {
      // 변경 감지 실패 시 기존 메모리 색인으로 계속 응답
    }
  }

  private async runDedupedSync(options?: {
    useCloudEmbedding?: boolean
  }): Promise<VectorSyncResponseDto> {
    if (this.syncInFlight) return this.syncInFlight
    const promise = this.syncAllFromDatabase(options).finally(() => {
      if (this.syncInFlight === promise) {
        this.syncInFlight = null
      }
    })
    this.syncInFlight = promise
    return promise
  }

  /**
   * MySQL 정본(사건·단락, 조약·조항, 법령, 사료 인용, 정량 측정값)을 읽어
   * 문맥 헤더 주입 전처리 후 Qdrant 벡터 DB 및 BM25 역색인에 동기화한다.
   */
  async syncAllFromDatabase(options?: {
    useCloudEmbedding?: boolean
  }): Promise<VectorSyncResponseDto> {
    const startedAt = Date.now()

    const [events, treaties, laws, citations, observations] = await Promise.all([
      this.prisma.event.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          title: true,
          subtitle: true,
          description: true,
          background: true,
          aftermath: true,
          domain: true,
          startEra: true,
          startYear: true,
          endEra: true,
          endYear: true,
          createdById: true,
          eventSections: {
            select: { id: true, title: true, content: true, order: true },
            orderBy: { order: 'asc' },
          },
        },
        take: 600,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.treaty.findMany({
        select: {
          id: true,
          name: true,
          alias: true,
          type: true,
          signDate: true,
          effectiveDate: true,
          expiryDate: true,
          violationDate: true,
          summary: true,
          background: true,
          accountId: true,
          terms: {
            select: {
              id: true,
              order: true,
              title: true,
              content: true,
              isSecret: true,
            },
            orderBy: { order: 'asc' },
          },
        },
      }),
      this.prisma.law.findMany({
        select: {
          id: true,
          name: true,
          articleNumber: true,
          paragraphNumber: true,
          summary: true,
          note: true,
          startDate: true,
          endDate: true,
          lawType: { select: { name: true } },
          country: { select: { name: true } },
          historicalCountry: { select: { name: true } },
        },
      }),
      this.prisma.citation.findMany({
        select: {
          id: true,
          targetType: true,
          targetId: true,
          locator: true,
          quote: true,
          note: true,
          source: {
            select: {
              id: true,
              title: true,
              authors: true,
              publishedYear: true,
              tier: true,
              perspective: true,
            },
          },
        },
        take: 400,
      }),
      this.prisma.observation.findMany({
        select: {
          id: true,
          subjectType: true,
          subjectId: true,
          value: true,
          low: true,
          high: true,
          approx: true,
          qualifier: true,
          estimateRole: true,
          method: true,
          startEra: true,
          startYear: true,
          metric: { select: { name: true, unit: true, domain: true } },
        },
        take: 300,
      }),
    ])

    const eventTitleMap = new Map<string, { title: string; owner: string }>()
    for (const evt of events) {
      eventTitleMap.set(evt.id, {
        title: evt.title,
        owner: evt.createdById || 'PUBLIC',
      })
    }

    const draftChunks: Array<
      Omit<
        IndexedKnowledgeChunk,
        'vector' | 'localVector' | 'naiveVector' | 'tokens'
      >
    > = []

    // 1) 사건 개요 및 단락(EventSection)
    for (const evt of events) {
      const signedStart = toSignedYear(evt.startEra, evt.startYear)
      const signedEnd = toSignedYear(evt.endEra, evt.endYear) ?? signedStart
      const yearLabel = formatSignedYearRange(evt.startEra, evt.startYear, evt.endEra, evt.endYear)
      const ownerScope = evt.createdById || 'PUBLIC'

      const overviewParts = [
        evt.subtitle ? `부제: ${evt.subtitle}` : '',
        stripHtml(evt.description ?? ''),
        evt.background ? `배경: ${stripHtml(evt.background)}` : '',
        evt.aftermath ? `여파: ${stripHtml(evt.aftermath)}` : '',
      ]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()

      if (overviewParts.length > 0 || evt.eventSections.length === 0) {
        const body = overviewParts || evt.title
        const chunkId = `event_overview:${evt.id}`
        const contextHeader = `[사건개요 | 사건:${evt.title} | 분야:${evt.domain} | 시점:${yearLabel ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'EVENT_SECTION',
          subjectId: evt.id,
          title: evt.title,
          locator: '개요·배경',
          rawBodyText: body.slice(0, 1800),
          contextualText: `${contextHeader}\n${body.slice(0, 1800)}`,
          ownerScope,
          domain: evt.domain,
          sourceTier: 'SECONDARY',
          isSecret: false,
          signedStartYear: signedStart,
          signedEndYear: signedEnd,
          yearLabel,
        })
      }

      for (const sec of evt.eventSections) {
        const cleanSec = stripHtml(sec.content)
        if (!cleanSec) continue
        const chunkId = `event_section:${sec.id}`
        const locator = sec.title || `단락 ${sec.order + 1}`
        const contextHeader = `[사건단락 | 사건:${evt.title} | 단락:${locator} | 분야:${evt.domain} | 시점:${yearLabel ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'EVENT_SECTION',
          subjectId: evt.id,
          title: evt.title,
          locator,
          rawBodyText: cleanSec.slice(0, 1800),
          contextualText: `${contextHeader}\n${cleanSec.slice(0, 1800)}`,
          ownerScope,
          domain: evt.domain,
          sourceTier: 'SECONDARY',
          isSecret: false,
          signedStartYear: signedStart,
          signedEndYear: signedEnd,
          yearLabel,
        })
      }
    }

    // 2) 조약 개요 및 조항(TreatyTerm — 비밀의정서 isSecret 지원)
    for (const tr of treaties) {
      const signYear = tr.signDate ? tr.signDate.getUTCFullYear() : null
      const endDateRef = tr.violationDate ?? tr.expiryDate
      const endYear = endDateRef ? endDateRef.getUTCFullYear() : null
      const yearLabel = signYear
        ? `${signYear}${endYear ? `~${endYear}` : ''}`
        : null
      const ownerScope = tr.accountId || 'PUBLIC'

      const overviewBody = [
        tr.alias ? `별칭: ${tr.alias}` : '',
        stripHtml(tr.summary ?? ''),
        stripHtml(tr.background ?? ''),
      ]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()

      if (overviewBody.length > 0 || tr.terms.length === 0) {
        const chunkId = `treaty_overview:${tr.id}`
        const contextHeader = `[조약전문 | 조약:${tr.name} | 유형:${tr.type} | 서명연도:${signYear ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'TREATY_TERM',
          subjectId: tr.id,
          title: tr.name,
          locator: '전문·개요',
          rawBodyText: (overviewBody || tr.name).slice(0, 1800),
          contextualText: `${contextHeader}\n${(overviewBody || tr.name).slice(0, 1800)}`,
          ownerScope,
          domain: 'DIPLOMACY',
          sourceTier: 'PRIMARY',
          isSecret: false,
          signedStartYear: signYear,
          signedEndYear: endYear,
          yearLabel,
        })
      }

      for (const term of tr.terms) {
        const chunkId = `treaty_term:${term.id}`
        const locator = term.title
          ? `제${term.order + 1}조 (${term.title})`
          : `제${term.order + 1}조`
        const contextHeader = `[조약조항 | 조약:${tr.name} | 조항:${locator} | 서명:${signYear ?? '미상'} | 기밀:${term.isSecret ? '비밀조항' : '공개'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'TREATY_TERM',
          subjectId: tr.id,
          title: tr.name,
          locator,
          rawBodyText: stripHtml(term.content).slice(0, 1800),
          contextualText: `${contextHeader}\n${stripHtml(term.content).slice(0, 1800)}`,
          ownerScope,
          domain: 'DIPLOMACY',
          sourceTier: 'PRIMARY',
          isSecret: term.isSecret,
          signedStartYear: signYear,
          signedEndYear: endYear,
          yearLabel,
        })
      }
    }

    // 3) 법령(Law — 제N조·제M항·시행/폐지일)
    for (const law of laws) {
      const startYear = law.startDate ? law.startDate.getUTCFullYear() : null
      const endYear = law.endDate ? law.endDate.getUTCFullYear() : null
      const polity =
        law.country?.name || law.historicalCountry?.name || '국가미상'
      const articleLocator = [
        law.articleNumber ? `제${law.articleNumber}조` : null,
        law.paragraphNumber ? `제${law.paragraphNumber}항` : null,
      ]
        .filter(Boolean)
        .join(' ')
      const body = [stripHtml(law.summary ?? ''), stripHtml(law.note ?? '')]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()

      const chunkId = `law:${law.id}`
      const contextHeader = `[법령규범 | 국가:${polity} | 법령:${law.name} | 분류:${law.lawType?.name ?? '법령'} | 조항:${articleLocator || '전문'} | 시행:${startYear ?? '미상'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'LAW_ARTICLE',
        subjectId: law.id,
        title: law.name,
        locator: articleLocator || '법령 본문',
        rawBodyText: (body || law.name).slice(0, 1800),
        contextualText: `${contextHeader}\n${(body || law.name).slice(0, 1800)}`,
        ownerScope: 'PUBLIC',
        domain: 'POLITICS',
        sourceTier: 'PRIMARY',
        isSecret: false,
        signedStartYear: startYear,
        signedEndYear: endYear,
        yearLabel: startYear ? `${startYear}${endYear ? `~${endYear}` : ''}` : null,
      })
    }

    // 4) 사료 인용(Citation + Source)
    for (const cit of citations) {
      const quoteText = [cit.quote ?? '', cit.note ?? '']
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .join(' — ')
      if (!quoteText && !cit.source.title) continue

      const chunkId = `citation:${cit.id}`
      const contextHeader = `[사료인용 | 출처:${cit.source.title} | 저자:${cit.source.authors ?? '미상'} | 층위:${cit.source.tier ?? 'SECONDARY'} | 위치:${cit.locator ?? '본문'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'CITATION_QUOTE',
        subjectId: cit.source.id,
        title: cit.source.title,
        locator: cit.locator ?? '인용 구절',
        rawBodyText: quoteText || `${cit.source.title} (${cit.locator ?? ''})`,
        contextualText: `${contextHeader}\n${quoteText || cit.source.title}`,
        ownerScope: 'PUBLIC',
        domain: null,
        sourceTier: cit.source.tier ?? 'SECONDARY',
        isSecret: false,
        signedStartYear: cit.source.publishedYear ?? null,
        signedEndYear: cit.source.publishedYear ?? null,
        yearLabel: cit.source.publishedYear
          ? String(cit.source.publishedYear)
          : null,
      })
    }

    // 5) 정량 측정값(Observation)
    for (const obs of observations) {
      const eventInfo =
        obs.subjectType === 'EVENT' ? eventTitleMap.get(obs.subjectId) : undefined
      const subjectTitle = eventInfo?.title ?? `${obs.subjectType}`
      const ownerScope = eventInfo?.owner ?? 'PUBLIC'
      const valText = formatObservationNumeric(obs)
      const signedStart = toSignedYear(obs.startEra, obs.startYear)

      const chunkId = `observation:${obs.id}`
      const body = `${subjectTitle} — ${obs.metric.name}: ${valText}${obs.qualifier ? ` (${obs.qualifier})` : ''}${obs.estimateRole ? ` [${obs.estimateRole}]` : ''}`
      const contextHeader = `[정량측정값 | 대상:${subjectTitle} | 지표:${obs.metric.name} | 학설지위:${obs.estimateRole ?? '단일'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'OBSERVATION_METRIC',
        subjectId: obs.subjectId,
        title: `${subjectTitle} · ${obs.metric.name}`,
        locator: obs.metric.name,
        rawBodyText: body,
        contextualText: `${contextHeader}\n${body}`,
        ownerScope,
        domain: obs.metric.domain.toUpperCase(),
        sourceTier: 'SECONDARY',
        isSecret: false,
        signedStartYear: signedStart,
        signedEndYear: signedStart,
        yearLabel: obs.startYear
          ? `${obs.startEra === 'BC' ? 'BC ' : ''}${obs.startYear}`
          : null,
      })
    }

    // 기밀 청크는 외부 임베딩 API 전송에서 제외한다.
    let cloudVectors: number[][] | null = null
    if (options?.useCloudEmbedding && this.geminiClient.isConfigured()) {
      const safeTexts = draftChunks.map((chunk) =>
        chunk.isSecret ? '[CONFIDENTIAL_LOCAL_ONLY]' : chunk.contextualText,
      )
      const embedRes = await this.geminiClient.embedTexts(safeTexts)
      if (embedRes.usedCloudEmbedding) {
        cloudVectors = embedRes.vectors
      }
    }

    this.indexUsesCloudEmbedding = Boolean(cloudVectors)
    this.chunksByUuid.clear()
    this.docFreq.clear()
    let totalTokenLen = 0

    const finalizedChunks: IndexedKnowledgeChunk[] = draftChunks.map(
      (draft, idx) => {
        const localVec = computeLocalFeatureVector256(draft.contextualText)
        const denseVec =
          !draft.isSecret && cloudVectors && cloudVectors[idx]
            ? cloudVectors[idx]
            : localVec
        const naiveVec = computeLocalFeatureVector256(
          draft.rawBodyText.slice(0, 350),
        )
        const tokens = tokenizeForBm25(draft.contextualText)
        totalTokenLen += tokens.length

        const uniqueTokens = new Set(tokens)
        for (const tok of uniqueTokens) {
          this.docFreq.set(tok, (this.docFreq.get(tok) ?? 0) + 1)
        }

        const fullChunk: IndexedKnowledgeChunk = {
          ...draft,
          vector: denseVec,
          localVector: localVec,
          naiveVector: naiveVec,
          tokens,
        }
        this.chunksByUuid.set(draft.pointUuid, fullChunk)
        return fullChunk
      },
    )

    this.avgDocLen =
      finalizedChunks.length > 0 ? totalTokenLen / finalizedChunks.length : 1

    const qdrantOk = await this.syncToQdrantServer(finalizedChunks)
    const stats = this.getIndexStats()

    return {
      qdrantConnected: qdrantOk,
      storageBackend: qdrantOk ? 'QDRANT_HYBRID' : 'LOCAL_MEMORY_HYBRID',
      indexedTotal: stats.total,
      breakdown: stats.breakdown,
      durationMs: Date.now() - startedAt,
    }
  }

  /**
   * 단건·소량 변경 엔티티(사건·조약·법령·출처)만 골라 청크를 증분 갱신(Incremental Upsert)한다.
   * 전체 DB 재색인(syncAllFromDatabase) 없이도 새로 생성·수정된 기록이 즉시 RAG 검색에 반영된다.
   */
  async syncIncrementalEntities(targets: {
    eventIds?: string[]
    treatyIds?: string[]
    lawIds?: string[]
    sourceIds?: string[]
  }): Promise<VectorSyncResponseDto> {
    if (this.chunksByUuid.size === 0) {
      return this.syncAllFromDatabase({ useCloudEmbedding: false })
    }

    const startedAt = Date.now()
    const eventIdSet = new Set((targets.eventIds ?? []).filter(Boolean))
    const treatyIdSet = new Set((targets.treatyIds ?? []).filter(Boolean))
    const lawIdSet = new Set((targets.lawIds ?? []).filter(Boolean))
    const sourceIdSet = new Set((targets.sourceIds ?? []).filter(Boolean))

    if (
      eventIdSet.size === 0 &&
      treatyIdSet.size === 0 &&
      lawIdSet.size === 0 &&
      sourceIdSet.size === 0
    ) {
      const stats = this.getIndexStats()
      return {
        qdrantConnected: this.qdrantAvailable,
        storageBackend: this.qdrantAvailable
          ? 'QDRANT_HYBRID'
          : 'LOCAL_MEMORY_HYBRID',
        indexedTotal: stats.total,
        breakdown: stats.breakdown,
        durationMs: 0,
      }
    }

    // 1) 변경 대상 엔티티의 기존 청크 제거
    for (const [uuid, existing] of this.chunksByUuid.entries()) {
      if (
        (existing.docKind === 'EVENT_SECTION' &&
          eventIdSet.has(existing.subjectId)) ||
        (existing.docKind === 'OBSERVATION_METRIC' &&
          eventIdSet.has(existing.subjectId)) ||
        (existing.docKind === 'TREATY_TERM' &&
          treatyIdSet.has(existing.subjectId)) ||
        (existing.docKind === 'LAW_ARTICLE' &&
          lawIdSet.has(existing.subjectId)) ||
        (existing.docKind === 'CITATION_QUOTE' &&
          sourceIdSet.has(existing.subjectId))
      ) {
        this.chunksByUuid.delete(uuid)
      }
    }

    // 2) 변경 대상 레코드만 타겟 조회
    const [events, treaties, laws, citations, observations] = await Promise.all([
      eventIdSet.size > 0
        ? this.prisma.event.findMany({
            where: { id: { in: [...eventIdSet] }, deletedAt: null },
            select: {
              id: true,
              title: true,
              subtitle: true,
              description: true,
              background: true,
              aftermath: true,
              domain: true,
              startEra: true,
              startYear: true,
              endEra: true,
              endYear: true,
              createdById: true,
              eventSections: {
                select: { id: true, title: true, content: true, order: true },
                orderBy: { order: 'asc' },
              },
            },
          })
        : Promise.resolve([]),
      treatyIdSet.size > 0
        ? this.prisma.treaty.findMany({
            where: { id: { in: [...treatyIdSet] } },
            select: {
              id: true,
              name: true,
              alias: true,
              type: true,
              signDate: true,
              effectiveDate: true,
              expiryDate: true,
              violationDate: true,
              summary: true,
              background: true,
              accountId: true,
              terms: {
                select: {
                  id: true,
                  order: true,
                  title: true,
                  content: true,
                  isSecret: true,
                },
                orderBy: { order: 'asc' },
              },
            },
          })
        : Promise.resolve([]),
      lawIdSet.size > 0
        ? this.prisma.law.findMany({
            where: { id: { in: [...lawIdSet] } },
            select: {
              id: true,
              name: true,
              articleNumber: true,
              paragraphNumber: true,
              summary: true,
              note: true,
              startDate: true,
              endDate: true,
              lawType: { select: { name: true } },
              country: { select: { name: true } },
              historicalCountry: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      sourceIdSet.size > 0
        ? this.prisma.citation.findMany({
            where: { sourceId: { in: [...sourceIdSet] } },
            select: {
              id: true,
              locator: true,
              quote: true,
              note: true,
              source: {
                select: {
                  id: true,
                  title: true,
                  authors: true,
                  publishedYear: true,
                  tier: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      eventIdSet.size > 0
        ? this.prisma.observation.findMany({
            where: {
              subjectType: 'EVENT',
              subjectId: { in: [...eventIdSet] },
            },
            select: {
              id: true,
              subjectType: true,
              subjectId: true,
              value: true,
              low: true,
              high: true,
              approx: true,
              qualifier: true,
              estimateRole: true,
              startEra: true,
              startYear: true,
              metric: { select: { name: true, unit: true, domain: true } },
            },
          })
        : Promise.resolve([]),
    ])

    const draftChunks: Array<
      Omit<
        IndexedKnowledgeChunk,
        'vector' | 'localVector' | 'naiveVector' | 'tokens'
      >
    > = []
    const eventTitleMap = new Map<string, { title: string; owner: string }>()

    for (const evt of events) {
      const signedStart = toSignedYear(evt.startEra, evt.startYear)
      const signedEnd = toSignedYear(evt.endEra, evt.endYear) ?? signedStart
      const yearLabel = formatSignedYearRange(
        evt.startEra,
        evt.startYear,
        evt.endEra,
        evt.endYear,
      )
      const ownerScope = evt.createdById || 'PUBLIC'
      eventTitleMap.set(evt.id, { title: evt.title, owner: ownerScope })

      const overviewParts = [
        evt.subtitle ? `부제: ${evt.subtitle}` : '',
        stripHtml(evt.description ?? ''),
        evt.background ? `배경: ${stripHtml(evt.background)}` : '',
        evt.aftermath ? `여파: ${stripHtml(evt.aftermath)}` : '',
      ]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()

      if (overviewParts.length > 0 || evt.eventSections.length === 0) {
        const body = overviewParts || evt.title
        const chunkId = `event_overview:${evt.id}`
        const contextHeader = `[사건개요 | 사건:${evt.title} | 분야:${evt.domain} | 시점:${yearLabel ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'EVENT_SECTION',
          subjectId: evt.id,
          title: evt.title,
          locator: '개요·배경',
          rawBodyText: body.slice(0, 1800),
          contextualText: `${contextHeader}\n${body.slice(0, 1800)}`,
          ownerScope,
          domain: evt.domain,
          sourceTier: 'SECONDARY',
          isSecret: false,
          signedStartYear: signedStart,
          signedEndYear: signedEnd,
          yearLabel,
        })
      }

      for (const sec of evt.eventSections) {
        const cleanSec = stripHtml(sec.content)
        if (!cleanSec) continue
        const chunkId = `event_section:${sec.id}`
        const locator = sec.title || `단락 ${sec.order + 1}`
        const contextHeader = `[사건단락 | 사건:${evt.title} | 단락:${locator} | 분야:${evt.domain} | 시점:${yearLabel ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'EVENT_SECTION',
          subjectId: evt.id,
          title: evt.title,
          locator,
          rawBodyText: cleanSec.slice(0, 1800),
          contextualText: `${contextHeader}\n${cleanSec.slice(0, 1800)}`,
          ownerScope,
          domain: evt.domain,
          sourceTier: 'SECONDARY',
          isSecret: false,
          signedStartYear: signedStart,
          signedEndYear: signedEnd,
          yearLabel,
        })
      }
    }

    for (const tr of treaties) {
      const signYear = tr.signDate ? tr.signDate.getUTCFullYear() : null
      const endDateRef = tr.violationDate ?? tr.expiryDate
      const endYear = endDateRef ? endDateRef.getUTCFullYear() : null
      const yearLabel = signYear
        ? `${signYear}${endYear ? `~${endYear}` : ''}`
        : null
      const ownerScope = tr.accountId || 'PUBLIC'
      const overviewBody = [
        tr.alias ? `별칭: ${tr.alias}` : '',
        stripHtml(tr.summary ?? ''),
        stripHtml(tr.background ?? ''),
      ]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()

      if (overviewBody.length > 0 || tr.terms.length === 0) {
        const chunkId = `treaty_overview:${tr.id}`
        const contextHeader = `[조약전문 | 조약:${tr.name} | 유형:${tr.type} | 서명연도:${signYear ?? '미상'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'TREATY_TERM',
          subjectId: tr.id,
          title: tr.name,
          locator: '전문·개요',
          rawBodyText: (overviewBody || tr.name).slice(0, 1800),
          contextualText: `${contextHeader}\n${(overviewBody || tr.name).slice(0, 1800)}`,
          ownerScope,
          domain: 'DIPLOMACY',
          sourceTier: 'PRIMARY',
          isSecret: false,
          signedStartYear: signYear,
          signedEndYear: endYear,
          yearLabel,
        })
      }

      for (const term of tr.terms) {
        const chunkId = `treaty_term:${term.id}`
        const locator = term.title
          ? `제${term.order + 1}조 (${term.title})`
          : `제${term.order + 1}조`
        const contextHeader = `[조약조항 | 조약:${tr.name} | 조항:${locator} | 서명:${signYear ?? '미상'} | 기밀:${term.isSecret ? '비밀조항' : '공개'}]`
        draftChunks.push({
          pointUuid: deterministicUuid(chunkId),
          chunkId,
          docKind: 'TREATY_TERM',
          subjectId: tr.id,
          title: tr.name,
          locator,
          rawBodyText: stripHtml(term.content).slice(0, 1800),
          contextualText: `${contextHeader}\n${stripHtml(term.content).slice(0, 1800)}`,
          ownerScope,
          domain: 'DIPLOMACY',
          sourceTier: 'PRIMARY',
          isSecret: term.isSecret,
          signedStartYear: signYear,
          signedEndYear: endYear,
          yearLabel,
        })
      }
    }

    for (const law of laws) {
      const startYear = law.startDate ? law.startDate.getUTCFullYear() : null
      const endYear = law.endDate ? law.endDate.getUTCFullYear() : null
      const polity =
        law.country?.name || law.historicalCountry?.name || '국가미상'
      const articleLocator = [
        law.articleNumber ? `제${law.articleNumber}조` : null,
        law.paragraphNumber ? `제${law.paragraphNumber}항` : null,
      ]
        .filter(Boolean)
        .join(' ')
      const body = [stripHtml(law.summary ?? ''), stripHtml(law.note ?? '')]
        .filter((part) => part.length > 0)
        .join(' ')
        .trim()
      const chunkId = `law:${law.id}`
      const contextHeader = `[법령규범 | 국가:${polity} | 법령:${law.name} | 분류:${law.lawType?.name ?? '법령'} | 조항:${articleLocator || '전문'} | 시행:${startYear ?? '미상'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'LAW_ARTICLE',
        subjectId: law.id,
        title: law.name,
        locator: articleLocator || '법령 본문',
        rawBodyText: (body || law.name).slice(0, 1800),
        contextualText: `${contextHeader}\n${(body || law.name).slice(0, 1800)}`,
        ownerScope: 'PUBLIC',
        domain: 'POLITICS',
        sourceTier: 'PRIMARY',
        isSecret: false,
        signedStartYear: startYear,
        signedEndYear: endYear,
        yearLabel: startYear ? `${startYear}${endYear ? `~${endYear}` : ''}` : null,
      })
    }

    for (const cit of citations) {
      const quoteText = [cit.quote ?? '', cit.note ?? '']
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .join(' — ')
      if (!quoteText && !cit.source.title) continue
      const chunkId = `citation:${cit.id}`
      const contextHeader = `[사료인용 | 출처:${cit.source.title} | 저자:${cit.source.authors ?? '미상'} | 층위:${cit.source.tier ?? 'SECONDARY'} | 위치:${cit.locator ?? '본문'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'CITATION_QUOTE',
        subjectId: cit.source.id,
        title: cit.source.title,
        locator: cit.locator ?? '인용 구절',
        rawBodyText: quoteText || `${cit.source.title} (${cit.locator ?? ''})`,
        contextualText: `${contextHeader}\n${quoteText || cit.source.title}`,
        ownerScope: 'PUBLIC',
        domain: null,
        sourceTier: cit.source.tier ?? 'SECONDARY',
        isSecret: false,
        signedStartYear: cit.source.publishedYear ?? null,
        signedEndYear: cit.source.publishedYear ?? null,
        yearLabel: cit.source.publishedYear
          ? String(cit.source.publishedYear)
          : null,
      })
    }

    for (const obs of observations) {
      const eventInfo = eventTitleMap.get(obs.subjectId)
      const subjectTitle = eventInfo?.title ?? `${obs.subjectType}`
      const ownerScope = eventInfo?.owner ?? 'PUBLIC'
      const valText = formatObservationNumeric(obs)
      const signedStart = toSignedYear(obs.startEra, obs.startYear)
      const chunkId = `observation:${obs.id}`
      const body = `${subjectTitle} — ${obs.metric.name}: ${valText}${obs.qualifier ? ` (${obs.qualifier})` : ''}${obs.estimateRole ? ` [${obs.estimateRole}]` : ''}`
      const contextHeader = `[정량측정값 | 대상:${subjectTitle} | 지표:${obs.metric.name} | 학설지위:${obs.estimateRole ?? '단일'}]`
      draftChunks.push({
        pointUuid: deterministicUuid(chunkId),
        chunkId,
        docKind: 'OBSERVATION_METRIC',
        subjectId: obs.subjectId,
        title: `${subjectTitle} · ${obs.metric.name}`,
        locator: obs.metric.name,
        rawBodyText: body,
        contextualText: `${contextHeader}\n${body}`,
        ownerScope,
        domain: obs.metric.domain.toUpperCase(),
        sourceTier: 'SECONDARY',
        isSecret: false,
        signedStartYear: signedStart,
        signedEndYear: signedStart,
        yearLabel: obs.startYear
          ? `${obs.startEra === 'BC' ? 'BC ' : ''}${obs.startYear}`
          : null,
      })
    }

    let cloudVectors: number[][] | null = null
    if (
      draftChunks.length > 0 &&
      this.indexUsesCloudEmbedding &&
      this.geminiClient.isConfigured()
    ) {
      const safeTexts = draftChunks.map((chunk) =>
        chunk.isSecret ? '[CONFIDENTIAL_LOCAL_ONLY]' : chunk.contextualText,
      )
      const embedRes = await this.geminiClient.embedTexts(safeTexts)
      if (embedRes.usedCloudEmbedding) {
        cloudVectors = embedRes.vectors
      }
    }

    const addedChunks: IndexedKnowledgeChunk[] = draftChunks.map(
      (draft, idx) => {
        const localVec = computeLocalFeatureVector256(draft.contextualText)
        const denseVec =
          !draft.isSecret && cloudVectors && cloudVectors[idx]
            ? cloudVectors[idx]
            : localVec
        const naiveVec = computeLocalFeatureVector256(
          draft.rawBodyText.slice(0, 350),
        )
        const tokens = tokenizeForBm25(draft.contextualText)
        const fullChunk: IndexedKnowledgeChunk = {
          ...draft,
          vector: denseVec,
          localVector: localVec,
          naiveVector: naiveVec,
          tokens,
        }
        this.chunksByUuid.set(draft.pointUuid, fullChunk)
        return fullChunk
      },
    )

    // BM25 역색인 빈도 재계산
    this.docFreq.clear()
    let totalTokenLen = 0
    for (const chunk of this.chunksByUuid.values()) {
      totalTokenLen += chunk.tokens.length
      const uniq = new Set(chunk.tokens)
      for (const tok of uniq) {
        this.docFreq.set(tok, (this.docFreq.get(tok) ?? 0) + 1)
      }
    }
    this.avgDocLen =
      this.chunksByUuid.size > 0 ? totalTokenLen / this.chunksByUuid.size : 1

    const qdrantOk =
      addedChunks.length > 0
        ? await this.syncToQdrantServer(addedChunks)
        : this.qdrantAvailable
    this.lastSyncedAt = new Date(startedAt)
    this.lastFreshCheckMs = Date.now()
    const stats = this.getIndexStats()

    return {
      qdrantConnected: qdrantOk,
      storageBackend: qdrantOk ? 'QDRANT_HYBRID' : 'LOCAL_MEMORY_HYBRID',
      indexedTotal: stats.total,
      breakdown: stats.breakdown,
      durationMs: Date.now() - startedAt,
    }
  }

  private async syncToQdrantServer(
    chunks: IndexedKnowledgeChunk[],
  ): Promise<boolean> {
    const healthy = await this.checkQdrantHealth()
    if (!healthy) return false

    const baseUrl = this.getQdrantUrl()
    try {
      const colCheck = await fetch(`${baseUrl}/collections/${COLLECTION_NAME}`)
      if (colCheck.status === 404) {
        const createRes = await fetch(
          `${baseUrl}/collections/${COLLECTION_NAME}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              vectors: {
                size: VECTOR_DIMENSION,
                distance: 'Cosine',
              },
            }),
          },
        )
        if (!createRes.ok) return false
      }

      const batchSize = 150
      for (let offset = 0; offset < chunks.length; offset += batchSize) {
        const slice = chunks.slice(offset, offset + batchSize)
        const points = slice.map((chunk) => ({
          id: chunk.pointUuid,
          vector: chunk.vector,
          payload: {
            chunkId: chunk.chunkId,
            docKind: chunk.docKind,
            subjectId: chunk.subjectId,
            title: chunk.title,
            locator: chunk.locator,
            ownerScope: chunk.ownerScope,
            domain: chunk.domain,
            sourceTier: chunk.sourceTier,
            isSecret: chunk.isSecret,
            signedStartYear: chunk.signedStartYear,
          },
        }))

        const upsertRes = await fetch(
          `${baseUrl}/collections/${COLLECTION_NAME}/points?wait=true`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ points }),
          },
        )
        if (!upsertRes.ok) return false
      }
      this.qdrantAvailable = true
      return true
    } catch {
      this.qdrantAvailable = false
      return false
    }
  }

  /**
   * Zero-Trust ACL 사전 필터 + 시점 제한(Temporal Cutoff) + Dense(Qdrant) + BM25 Sparse RRF + Reranker 검색.
   */
  async searchHybrid(params: {
    query: string
    actorAccountId: string | undefined
    includeSecretClauses: boolean
    signedCutoffYear: number | null
    domainFilter?: string | null
    topK: number
    mode?: 'v0' | 'v1' | 'v2' | 'v3'
  }): Promise<RagCitationItem[]> {
    await this.ensureReady()

    const mode = params.mode ?? 'v3'
    const allowedScopes = new Set<string>(['PUBLIC'])
    if (params.actorAccountId) {
      allowedScopes.add(params.actorAccountId)
    }

    const passesPreFilter = (chunk: IndexedKnowledgeChunk): boolean => {
      if (!allowedScopes.has(chunk.ownerScope)) return false
      if (!params.includeSecretClauses && chunk.isSecret) return false
      if (
        params.signedCutoffYear !== null &&
        chunk.signedStartYear !== null &&
        chunk.signedStartYear > params.signedCutoffYear
      ) {
        return false
      }
      if (
        params.domainFilter &&
        chunk.domain &&
        chunk.domain !== params.domainFilter
      ) {
        return false
      }
      return true
    }

    const queryTextForDense =
      mode === 'v3' ? expandQueryWithDomainHints(params.query) : params.query
    const localQueryVec = computeLocalFeatureVector256(queryTextForDense)

    // 클라우드 임베딩으로 색인된 상태라면(기밀 조회가 아닐 때) 질의도 동일한 클라우드 임베딩 공간에서 계산해 벡터 공간 불일치를 막는다.
    let cloudQueryVec: number[] | null = null
    if (
      mode !== 'v0' &&
      this.indexUsesCloudEmbedding &&
      !params.includeSecretClauses &&
      this.geminiClient.isConfigured()
    ) {
      const embedRes = await this.geminiClient.embedTexts([queryTextForDense])
      if (embedRes.usedCloudEmbedding && embedRes.vectors[0]) {
        cloudQueryVec = embedRes.vectors[0]
      }
    }

    const activeQdrantQueryVec = cloudQueryVec ?? localQueryVec

    // 1) Dense 점수 산출 (v1~v3는 Qdrant 서버사이드 ACL 필터 우선 호출, v0 또는 벡터 공간 전환 시 인메모리 정합 비교)
    const denseScores = new Map<string, number>()
    const canUseQdrantDirectly =
      mode !== 'v0' &&
      this.qdrantAvailable &&
      (!this.indexUsesCloudEmbedding || cloudQueryVec !== null)

    if (canUseQdrantDirectly) {
      const qdrantHits = await this.queryQdrantWithAclFilter({
        vector: activeQdrantQueryVec,
        allowedScopes: [...allowedScopes],
        includeSecretClauses: params.includeSecretClauses,
        signedCutoffYear: params.signedCutoffYear,
        limit: Math.max(params.topK * 4, 30),
      })
      if (qdrantHits) {
        for (const hit of qdrantHits) {
          const chunk = this.chunksByUuid.get(hit.id)
          if (chunk && passesPreFilter(chunk)) {
            const alignedScore =
              chunk.isSecret && cloudQueryVec !== null
                ? cosineSimilarity(localQueryVec, chunk.localVector)
                : hit.score
            denseScores.set(hit.id, alignedScore)
          }
        }
      }
    }

    if (denseScores.size === 0) {
      for (const chunk of this.chunksByUuid.values()) {
        if (!passesPreFilter(chunk)) continue
        if (mode === 'v0') {
          denseScores.set(
            chunk.pointUuid,
            cosineSimilarity(localQueryVec, chunk.naiveVector),
          )
        } else if (cloudQueryVec !== null && !chunk.isSecret) {
          denseScores.set(
            chunk.pointUuid,
            cosineSimilarity(cloudQueryVec, chunk.vector),
          )
        } else {
          denseScores.set(
            chunk.pointUuid,
            cosineSimilarity(localQueryVec, chunk.localVector),
          )
        }
      }
    }

    const denseRanked = [...denseScores.entries()].sort(
      (left, right) => right[1] - left[1],
    )

    if (mode === 'v0' || mode === 'v1') {
      return denseRanked.slice(0, params.topK).map(([uuid, score], idx) => {
        const chunk = this.chunksByUuid.get(uuid)!
        return toRagCitationItem(chunk, idx + 1, score, score, 0)
      })
    }

    // 2) BM25 Sparse 점수 산출 (조항 번호 제N조 · 법령/조약 고유명사 정확 매칭)
    const queryTokens = tokenizeForBm25(queryTextForDense)
    const sparseScores = new Map<string, number>()
    const corpusSize = Math.max(this.chunksByUuid.size, 1)

    for (const chunk of this.chunksByUuid.values()) {
      if (!passesPreFilter(chunk)) continue
      const bm25 = computeBm25Score(
        queryTokens,
        chunk.tokens,
        this.docFreq,
        corpusSize,
        this.avgDocLen,
      )
      if (bm25 > 0) {
        sparseScores.set(chunk.pointUuid, bm25)
      }
    }

    const sparseRanked = [...sparseScores.entries()].sort(
      (left, right) => right[1] - left[1],
    )

    // 3) Reciprocal Rank Fusion (RRF) + Cross-Feature Reranker
    const rrfK = 60
    const fusedScores = new Map<string, number>()

    denseRanked.slice(0, 80).forEach(([uuid], rankIdx) => {
      fusedScores.set(
        uuid,
        (fusedScores.get(uuid) ?? 0) + 1 / (rrfK + rankIdx + 1),
      )
    })
    sparseRanked.slice(0, 80).forEach(([uuid], rankIdx) => {
      fusedScores.set(
        uuid,
        (fusedScores.get(uuid) ?? 0) + 1.25 / (rrfK + rankIdx + 1),
      )
    })

    const normalizedQuery = params.query.trim().toLowerCase()
    const articleMentionMatch = /제\s*(\d+)\s*조/.exec(normalizedQuery)

    const reranked = [...fusedScores.entries()]
      .map(([uuid, rrfScore]) => {
        const chunk = this.chunksByUuid.get(uuid)!
        let boost = 0
        if (chunk.title.toLowerCase().includes(normalizedQuery)) {
          boost += 0.025
        } else if (
          normalizedQuery.includes(chunk.title.toLowerCase()) &&
          chunk.title.length >= 2
        ) {
          boost += 0.022
        }
        if (
          articleMentionMatch &&
          chunk.locator?.includes(`제${articleMentionMatch[1]}조`)
        ) {
          boost += 0.035
        }
        if (mode === 'v3') {
          if (chunk.sourceTier === 'PRIMARY') boost += 0.008
          if (
            /(조약|협정|조항|비준)/.test(normalizedQuery) &&
            chunk.docKind === 'TREATY_TERM'
          ) {
            boost += 0.012
          }
          if (
            /(법률|법령|헌법|개정|가결)/.test(normalizedQuery) &&
            chunk.docKind === 'LAW_ARTICLE'
          ) {
            boost += 0.012
          }
          if (
            /(사상자|전사자|병력|피해|수치|규모|의석)/.test(normalizedQuery) &&
            chunk.docKind === 'OBSERVATION_METRIC'
          ) {
            boost += 0.014
          }
        }
        return { uuid, finalScore: rrfScore + boost }
      })
      .sort((left, right) => right.finalScore - left.finalScore)

    return reranked.slice(0, params.topK).map((entry, idx) => {
      const chunk = this.chunksByUuid.get(entry.uuid)!
      return toRagCitationItem(
        chunk,
        idx + 1,
        Number(entry.finalScore.toFixed(4)),
        Number((denseScores.get(entry.uuid) ?? 0).toFixed(4)),
        Number((sparseScores.get(entry.uuid) ?? 0).toFixed(4)),
      )
    })
  }

  getSampleChunksForBenchmark(limit: number): IndexedKnowledgeChunk[] {
    const candidates: IndexedKnowledgeChunk[] = []
    for (const chunk of this.chunksByUuid.values()) {
      if (
        chunk.ownerScope === 'PUBLIC' ||
        chunk.rawBodyText.length >= 25
      ) {
        candidates.push(chunk)
      }
    }
    // 조약·법령·사료·단락 골고루 샘플링
    const byKind = new Map<string, IndexedKnowledgeChunk[]>()
    for (const item of candidates) {
      const list = byKind.get(item.docKind) ?? []
      list.push(item)
      byKind.set(item.docKind, list)
    }
    const picked: IndexedKnowledgeChunk[] = []
    let cursor = 0
    const kinds = [...byKind.keys()]
    while (picked.length < limit && kinds.length > 0) {
      let addedInRound = false
      for (const kind of kinds) {
        const list = byKind.get(kind) ?? []
        if (cursor < list.length && picked.length < limit) {
          picked.push(list[cursor])
          addedInRound = true
        }
      }
      if (!addedInRound) break
      cursor += 1
    }
    return picked
  }

  private async queryQdrantWithAclFilter(params: {
    vector: number[]
    allowedScopes: string[]
    includeSecretClauses: boolean
    signedCutoffYear: number | null
    limit: number
  }): Promise<QdrantSearchHit[] | null> {
    const mustClauses: Array<Record<string, unknown>> = [
      {
        key: 'ownerScope',
        match: { any: params.allowedScopes },
      },
    ]
    if (!params.includeSecretClauses) {
      mustClauses.push({
        key: 'isSecret',
        match: { value: false },
      })
    }

    try {
      const res = await fetch(
        `${this.getQdrantUrl()}/collections/${COLLECTION_NAME}/points/search`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vector: params.vector,
            filter: { must: mustClauses },
            limit: params.limit,
            with_payload: false,
          }),
        },
      )
      if (!res.ok) return null
      const json = (await res.json()) as { result?: QdrantSearchHit[] }
      return json.result ?? null
    } catch {
      return null
    }
  }
}

function toRagCitationItem(
  chunk: IndexedKnowledgeChunk,
  rankOrder: number,
  score: number,
  denseScore: number,
  sparseScore: number,
): RagCitationItem {
  return {
    refKey: `C${rankOrder}`,
    chunkId: chunk.chunkId,
    docKind: chunk.docKind,
    subjectId: chunk.subjectId,
    title: chunk.title,
    locator: chunk.locator,
    snippet: chunk.rawBodyText.slice(0, 320),
    sourceTier: chunk.sourceTier,
    isSecret: chunk.isSecret,
    yearLabel: chunk.yearLabel,
    score,
    denseScore,
    sparseScore,
  }
}

function deterministicUuid(seed: string): string {
  const hex = crypto.createHash('sha256').update(seed, 'utf8').digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function stripHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function toSignedYear(
  era: string | null | undefined,
  year: number | null | undefined,
): number | null {
  if (year == null) return null
  return era === 'BC' ? -Math.abs(year) : Math.abs(year)
}

function formatSignedYearRange(
  startEra: string | null | undefined,
  startYear: number | null | undefined,
  endEra: string | null | undefined,
  endYear: number | null | undefined,
): string | null {
  if (!startYear && !endYear) return null
  const left = startYear
    ? `${startEra === 'BC' ? 'BC ' : ''}${startYear}`
    : ''
  const right = endYear ? `${endEra === 'BC' ? 'BC ' : ''}${endYear}` : ''
  if (left && right && left !== right) return `${left}~${right}`
  return left || right
}

function formatObservationNumeric(obs: {
  value: unknown
  low: unknown
  high: unknown
  approx: boolean
  metric: { unit: string | null }
}): string {
  const prefix = obs.approx ? '약 ' : ''
  const unit = obs.metric.unit ? ` ${obs.metric.unit}` : ''
  if (obs.value != null) return `${prefix}${String(obs.value)}${unit}`
  if (obs.low != null && obs.high != null) {
    return `${prefix}${String(obs.low)}~${String(obs.high)}${unit}`
  }
  if (obs.low != null) return `${prefix}${String(obs.low)} 이상${unit}`
  return '수치 기록'
}

function tokenizeForBm25(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []

  const rawWords = cleaned.split(' ')
  const expanded: string[] = []
  for (const word of rawWords) {
    if (word.length < 1) continue
    expanded.push(word)
    // 한국어 복합어/조사 부착 대응을 위한 어두 2~3글자 서브토큰 추가
    if (/^[가-힣]{3,}$/.test(word)) {
      expanded.push(word.slice(0, 2))
      expanded.push(word.slice(0, 3))
    }
  }
  return expanded
}

function computeBm25Score(
  queryTokens: string[],
  docTokens: string[],
  docFreq: Map<string, number>,
  corpusSize: number,
  avgDocLen: number,
): number {
  if (queryTokens.length === 0 || docTokens.length === 0) return 0
  const termCounts = new Map<string, number>()
  for (const tok of docTokens) {
    termCounts.set(tok, (termCounts.get(tok) ?? 0) + 1)
  }

  const k1 = 1.5
  const bParam = 0.75
  const docLen = docTokens.length
  let totalScore = 0

  const uniqueQuery = [...new Set(queryTokens)]
  for (const qTok of uniqueQuery) {
    const freq = termCounts.get(qTok) ?? 0
    if (freq === 0) continue
    const df = docFreq.get(qTok) ?? 1
    const idf = Math.log(1 + (corpusSize - df + 0.5) / (df + 0.5))
    const numerator = freq * (k1 + 1)
    const denominator = freq + k1 * (1 - bParam + bParam * (docLen / avgDocLen))
    totalScore += idf * (numerator / denominator)
  }
  return totalScore
}

function cosineSimilarity(vecA: number[], vecB: number[]): number {
  let dot = 0
  const len = Math.min(vecA.length, vecB.length)
  for (let idx = 0; idx < len; idx += 1) {
    dot += vecA[idx] * vecB[idx]
  }
  return dot
}

function expandQueryWithDomainHints(query: string): string {
  const hints: string[] = [query]
  if (/(위반|파기|불이행)/.test(query)) hints.push('조약 파기 위반 사유 조항')
  if (/(비밀|밀약|의정서)/.test(query)) hints.push('비밀의정서 비밀조항')
  if (/(피해|사망|전사|사상|병력)/.test(query)) {
    hints.push('정량측정값 전사자 사상자 병력 학설')
  }
  if (/(법|헌법|개헌|시행|조항)/.test(query)) {
    hints.push('법령규범 제정 개정 시행 조항')
  }
  return hints.join(' ')
}
