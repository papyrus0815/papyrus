import { Injectable } from '@nestjs/common'
import type { AiModelRouteKind, AiOperationType } from '@prisma/client'
import { PrismaService } from '../../../../prisma/prisma.service'
import { displayPersonName } from '../../shared/person-display-name'

import type { AuditLogItemDto, PiiCategory } from '../domain/ai.types'
import {
  type PiiRedactionSession,
  computePromptSha256,
  redactPiiWithPseudonyms,
} from '../domain/pii-security-guardrail'

@Injectable()
export class AiSecurityAuditService {
  private cachedLivingNames: {
    key: string
    expiresAt: number
    names: string[]
  } | null = null

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 현재 행위자 범위 내 생존 인물(1925년 이후 출생 · 사망 기록 없음) 명단을 조회해
   * 외부 클라우드 LLM 전송 전 개인정보 가명처리에 반영한다.
   */
  async preparePiiSession(
    rawText: string,
    actorAccountId: string | undefined,
    options?: { skipLivingPersonNames?: boolean },
  ): Promise<PiiRedactionSession> {
    const livingNames = options?.skipLivingPersonNames
      ? []
      : await this.getLivingPersonNames(actorAccountId)
    return redactPiiWithPseudonyms(rawText, livingNames)
  }

  private async getLivingPersonNames(
    actorAccountId: string | undefined,
  ): Promise<string[]> {
    const cacheKey = actorAccountId ?? 'ANON'
    if (
      this.cachedLivingNames &&
      this.cachedLivingNames.key === cacheKey &&
      this.cachedLivingNames.expiresAt > Date.now()
    ) {
      return this.cachedLivingNames.names
    }

    const cutoffBirth = new Date(Date.UTC(1925, 0, 1))
    const rows = await this.prisma.person.findMany({
      where: {
        ...(actorAccountId ? { accountId: actorAccountId } : {}),
        birthEra: 'AD',
        birthDate: { gte: cutoffBirth },
        deathDate: null,
        isDeathDateUnknown: false,
      },
      select: {
        name: true,
        surname: true,
        middleName: true,
        nameDisplayOrder: true,
        country: { select: { defaultNameDisplayOrder: true } },
      },
      take: 250,
    })

    const names = rows
      .map((person) => displayPersonName(person).trim())
      .filter((label) => label.length >= 2)

    this.cachedLivingNames = {
      key: cacheKey,
      expiresAt: Date.now() + 60_000,
      names,
    }
    return names
  }

  async recordAudit(params: {
    accountId: string | undefined
    operation: AiOperationType
    routeKind: AiModelRouteKind
    modelName: string
    containsSecretClause: boolean
    externalCallBlocked: boolean
    piiRedactedCount: number
    piiCategories: PiiCategory[]
    promptInjectionDetected: boolean
    promptSourceForHash: string
    latencyMs: number
    referencedEntityIds?: string[]
    note?: string
  }): Promise<void> {
    const promptSha256 = computePromptSha256(params.promptSourceForHash)
    await this.prisma.aiAuditLog.create({
      data: {
        accountId: params.accountId ?? null,
        operation: params.operation,
        routeKind: params.routeKind,
        modelName: params.modelName,
        containsSecretClause: params.containsSecretClause,
        externalCallBlocked: params.externalCallBlocked,
        piiRedactedCount: params.piiRedactedCount,
        piiCategoriesJson:
          params.piiCategories.length > 0
            ? JSON.stringify(params.piiCategories)
            : null,
        promptInjectionDetected: params.promptInjectionDetected,
        promptSha256,
        latencyMs: Math.max(0, Math.round(params.latencyMs)),
        referencedEntityIdsJson:
          params.referencedEntityIds && params.referencedEntityIds.length > 0
            ? JSON.stringify(params.referencedEntityIds.slice(0, 30))
            : null,
        note: params.note ? params.note.slice(0, 490) : null,
      },
    })
  }

  async listRecentAuditLogs(
    actorAccountId: string | undefined,
    limit = 30,
  ): Promise<AuditLogItemDto[]> {
    const rows = await this.prisma.aiAuditLog.findMany({
      where: actorAccountId
        ? { OR: [{ accountId: actorAccountId }, { accountId: null }] }
        : {},
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    })

    return rows.map((row) => {
      let categories: string[] = []
      if (row.piiCategoriesJson) {
        try {
          const parsed = JSON.parse(row.piiCategoriesJson) as unknown
          if (Array.isArray(parsed)) {
            categories = parsed.map((entry) => String(entry))
          }
        } catch {
          categories = []
        }
      }
      return {
        id: row.id,
        operation: row.operation,
        routeKind: row.routeKind,
        modelName: row.modelName,
        containsSecretClause: row.containsSecretClause,
        externalCallBlocked: row.externalCallBlocked,
        piiRedactedCount: row.piiRedactedCount,
        piiCategories: categories,
        promptInjectionDetected: row.promptInjectionDetected,
        promptSha256: row.promptSha256,
        latencyMs: row.latencyMs,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      }
    })
  }
}
