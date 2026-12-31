import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  PersonFamilyAssistRequestDto,
  PersonFamilyAssistResponseDto,
  PersonFamilyCandidateDto,
} from '../domain/ai-person-family.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  type AiFamilyMention,
  classifyCandidate,
  displayNameOf,
  type EgoFamilyContext,
  type FamilyPersonRow,
  lifeLabelFromYears,
  matchingRowsFor,
  parseAiFamily,
  searchClausesFor,
  signedYearOf,
  toMatchDto,
} from '../domain/person-family-match'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'

const MEMBER_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    role: {
      type: 'STRING',
      enum: ['father', 'mother', 'adoptiveFather', 'adoptiveMother', 'spouse', 'child', 'sibling'],
    },
    name: { type: 'STRING' },
    surname: { type: 'STRING', nullable: true },
    originalName: { type: 'STRING', nullable: true },
    aliases: { type: 'ARRAY', items: { type: 'STRING' } },
    birthYear: { type: 'INTEGER', nullable: true },
    deathYear: { type: 'INTEGER', nullable: true },
    gender: { type: 'STRING', enum: ['MALE', 'FEMALE'], nullable: true },
    marriageYear: { type: 'INTEGER', nullable: true },
    marriageRank: { type: 'STRING', nullable: true },
    siblingLineage: { type: 'STRING', nullable: true },
    isAdoptive: { type: 'BOOLEAN', nullable: true },
    evidence: { type: 'STRING' },
  },
  // 선택 칸으로 두면 모델이 생몰년과 성별을 통째로 빼먹는다
  required: ['role', 'name', 'surname', 'birthYear', 'deathYear', 'gender', 'marriageYear', 'evidence'],
}

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: { members: { type: 'ARRAY', items: MEMBER_SCHEMA } },
  required: ['members'],
}

const FAMILY_ROW_SELECT = {
  id: true,
  name: true,
  surname: true,
  middleName: true,
  nameDisplayOrder: true,
  originalName: true,
  gender: true,
  birthEra: true,
  birthDate: true,
  deathEra: true,
  deathDate: true,
  fatherId: true,
  motherId: true,
  adoptiveFatherId: true,
  adoptiveMotherId: true,
  nicknames: { select: { nickname: true } },
  GovernmentTenures: { select: { regnalName: true } },
} as const

const ROLE_LABEL: Record<AiFamilyMention['role'], string> = {
  father: '아버지',
  mother: '어머니',
  adoptiveFather: '양부',
  adoptiveMother: '양모',
  spouse: '배우자',
  child: '자녀',
  sibling: '형제자매',
}

const MAX_BIOGRAPHY_CHARS = 1_500

@Injectable()
export class AiPersonFamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async findFamily(
    dto: PersonFamilyAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<PersonFamilyAssistResponseDto> {
    const startedAt = Date.now()
    const ego = await this.prisma.person.findUnique({
      where: { id: dto.personId },
      select: {
        ...FAMILY_ROW_SELECT,
        biography: true,
        country: { select: { name: true } },
        historicalCountry: { select: { name: true } },
        dynasty: { select: { name: true } },
        spouseRelationsAsPerson: { select: { spouseId: true } },
        spouseRelationsAsSpouse: { select: { personId: true } },
        childrenFromFather: { select: { id: true } },
        childrenFromMother: { select: { id: true } },
        adoptedChildrenAsFather: { select: { id: true } },
        adoptedChildrenAsMother: { select: { id: true } },
      },
    })
    if (!ego) throw new NotFoundException('인물을 찾을 수 없습니다.')

    const parentIds = [ego.fatherId, ego.motherId].filter((id): id is string => Boolean(id))
    const siblings =
      parentIds.length > 0
        ? await this.prisma.person.findMany({
            where: {
              ...(actorAccountId ? { accountId: actorAccountId } : {}),
              id: { not: ego.id },
              OR: [
                ...(ego.fatherId ? [{ fatherId: ego.fatherId }] : []),
                ...(ego.motherId ? [{ motherId: ego.motherId }] : []),
              ],
            },
            select: { id: true },
            take: 200,
          })
        : []

    const egoContext: EgoFamilyContext = {
      id: ego.id,
      gender: ego.gender,
      birthSigned: signedYearOf(ego.birthDate, ego.birthEra),
      deathSigned: signedYearOf(ego.deathDate, ego.deathEra),
      fatherId: ego.fatherId,
      motherId: ego.motherId,
      adoptiveFatherId: ego.adoptiveFatherId,
      adoptiveMotherId: ego.adoptiveMotherId,
      spouseIds: new Set([
        ...ego.spouseRelationsAsPerson.map((relation) => relation.spouseId),
        ...ego.spouseRelationsAsSpouse.map((relation) => relation.personId),
      ]),
      childIds: new Set(
        [
          ...ego.childrenFromFather,
          ...ego.childrenFromMother,
          ...ego.adoptedChildrenAsFather,
          ...ego.adoptedChildrenAsMother,
        ].map((child) => child.id),
      ),
      siblingIds: new Set(siblings.map((sibling) => sibling.id)),
    }

    const linkedFamilyIds = [
      ego.fatherId,
      ego.motherId,
      ego.adoptiveFatherId,
      ego.adoptiveMotherId,
      ...egoContext.spouseIds,
      ...egoContext.childIds,
      ...egoContext.siblingIds,
    ].filter((id): id is string => Boolean(id))
    const linkedFamily =
      linkedFamilyIds.length > 0
        ? await this.prisma.person.findMany({
            where: { id: { in: linkedFamilyIds.slice(0, 80) } },
            select: FAMILY_ROW_SELECT,
          })
        : []
    const linkedLine = (label: string, ids: Array<string | null>) => {
      const names = ids
        .map((id): FamilyPersonRow | undefined => linkedFamily.find((row) => row.id === id))
        .filter((row): row is FamilyPersonRow => Boolean(row))
        .map((row) => displayNameOf(row))
      return names.length > 0 ? `${label}: ${names.join(', ')}` : null
    }

    const egoName = displayNameOf(ego)
    const biography = (ego.biography ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    const parsedDoc = parseStructuredDocument({
      title: egoName,
      rawText: biography.slice(0, MAX_BIOGRAPHY_CHARS) || egoName,
    })
    const piiSession = await this.securityAudit.preparePiiSession(parsedDoc.normalizedText, actorAccountId, {
      skipLivingPersonNames: true,
    })

    let modelName = 'papyrus-person-family-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let mentions: AiFamilyMention[] | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 인물 기록은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 인물의 가계를 정리하는 Papyrus 아카이브 편집자입니다. 주어진 인물의 가족을 members 배열로 답하십시오.',
        'role: father·mother(친부모), adoptiveFather·adoptiveMother(입양·출계로 모신 부모), spouse(배우자, 최대 8), child(자녀, 최대 15), sibling(형제자매, 최대 10).',
        'name: 그 사람의 가장 널리 쓰이는 한국어 통칭. 군주는 묘호·왕호(예: 세종, 루이 14세), 왕비·후궁은 시호나 작호(예: 소헌왕후). surname: name에 들어 있는 성만 그대로(예: 윈스턴 처칠 → 처칠), 성이 안 들어 있으면 null. originalName: 원어 또는 한자 이름, 모르면 null. aliases: 한국어로 달리 쓰는 표기·별칭 최대 3개(예: 카를 2세 → 샤를 2세, 대머리왕 샤를), 없으면 빈 배열.',
        'birthYear·deathYear: 알려진 경우만, 기원전은 음수. 모르면 null. gender: MALE 또는 FEMALE. spouse의 marriageYear: 혼인한 해, 모르면 null.',
        'spouse의 marriageRank: PRIMARY(정실·정비·첫 정식 배우자), SECONDARY(계비·재혼한 정식 배우자), CONCUBINE(후궁·첩), MORGANATIC(귀천상혼), COMMON_LAW(사실혼), OTHER. 모르면 null.',
        'sibling의 siblingLineage: FULL(부모가 같음), PATERNAL_HALF(아버지만 같음), MATERNAL_HALF(어머니만 같음), ADOPTIVE(입양 형제). child가 양자녀면 isAdoptive true.',
        'evidence: 그 관계를 보여 주는 사실 한 문장(연도 포함, 40~120자, "~다"로 끝낼 것).',
        '규칙: 역사 기록에 분명히 남은 가족만 넣으십시오. 확실하지 않거나 이름이 전해지지 않는 사람(예: 이름 미상의 딸)은 넣지 마십시오. 사람이나 관계를 지어내지 마십시오.',
        '이미 연결된 가족도 기록에 맞으면 그대로 넣으십시오(확인용). 기록과 다르면 기록대로 쓰십시오.',
      ].join('\n')
      const facts = [
        `인물: ${egoName}${ego.originalName ? ` (${ego.originalName})` : ''}`,
        ego.gender ? `성별: ${ego.gender === 'FEMALE' ? '여성' : ego.gender === 'MALE' ? '남성' : ego.gender}` : null,
        `생몰: ${lifeLabelFromYears(egoContext.birthSigned, egoContext.deathSigned) ?? '미상'}`,
        ego.dynasty?.name ? `가문·왕조: ${ego.dynasty.name}` : null,
        ego.historicalCountry?.name || ego.country?.name
          ? `국적: ${ego.historicalCountry?.name ?? ego.country?.name}`
          : null,
        '[지금 연결된 가족]',
        linkedLine('아버지', [ego.fatherId]),
        linkedLine('어머니', [ego.motherId]),
        linkedLine('양부', [ego.adoptiveFatherId]),
        linkedLine('양모', [ego.adoptiveMotherId]),
        linkedLine('배우자', [...egoContext.spouseIds]),
        linkedLine('자녀', [...egoContext.childIds]),
        linkedLine('형제자매', [...egoContext.siblingIds]),
      ].filter(Boolean)
      const userPrompt = [
        ...facts,
        biography ? '[약력(참고)]' : null,
        biography ? wrapUntrustedDocumentBoundary(piiSession.maskedText) : null,
      ]
        .filter(Boolean)
        .join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 60_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        mentions = parseAiFamily(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!mentions) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const candidates = mentions
      ? await this.matchMentions(mentions, egoContext, actorAccountId)
      : []
    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: mentions ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[가족 찾기] ${egoName.slice(0, 40)} · 후보 ${candidates.length}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return { candidates, modelName, fallbackNotice, errorDetail, latencyMs }
  }

  private async matchMentions(
    mentions: AiFamilyMention[],
    ego: EgoFamilyContext,
    /** 요청 계정 — 인물은 계정별 소유라 이 계정 인물에서만 가족 후보를 찾는다 */
    actorAccountId: string | undefined,
  ): Promise<PersonFamilyCandidateDto[]> {
    const clauses = mentions.flatMap((mention) => searchClausesFor(mention))
    // 이미 이어진 가족은 이름 검색에 안 걸려도 불러온다 — 칭호·이름 일부로 부른 후보를 '이미 연결됨'으로 맞추려고
    const linkedFamilyIds = [
      ego.fatherId,
      ego.motherId,
      ego.adoptiveFatherId,
      ego.adoptiveMotherId,
      ...ego.spouseIds,
      ...ego.childIds,
      ...ego.siblingIds,
    ].filter((id): id is string => Boolean(id))
    if (linkedFamilyIds.length > 0) clauses.push({ id: { in: linkedFamilyIds } })
    const rows: FamilyPersonRow[] =
      clauses.length > 0
        ? await this.prisma.person.findMany({
            where: { ...(actorAccountId ? { accountId: actorAccountId } : {}), id: { not: ego.id }, OR: clauses },
            select: FAMILY_ROW_SELECT,
            take: 600,
          })
        : []

    const classified = mentions.map((mention) => ({
      mention,
      ...classifyCandidate(mention, matchingRowsFor(mention, rows, ego), ego),
    }))
    const currentIds = [...new Set(classified.map((item) => item.currentId).filter((id): id is string => Boolean(id)))]
    const currentRows =
      currentIds.length > 0
        ? await this.prisma.person.findMany({ where: { id: { in: currentIds } }, select: FAMILY_ROW_SELECT })
        : []

    const roleOrder = Object.keys(ROLE_LABEL)
    return classified
      .map(({ mention, status, matches, currentId }) => {
        const current = currentRows.find((row) => row.id === currentId)
        return {
          role: mention.role,
          name: mention.name,
          originalName: mention.originalName,
          lifeLabel: lifeLabelFromYears(mention.birthYear, mention.deathYear),
          surname: mention.surname ?? null,
          birthYear: mention.birthYear,
          deathYear: mention.deathYear,
          gender: mention.gender ?? null,
          marriageYear: mention.marriageYear ?? null,
          evidence: mention.evidence,
          status,
          matches: matches.map(toMatchDto),
          current: current ? toMatchDto(current) : null,
          marriageRank: mention.marriageRank,
          siblingLineage: mention.siblingLineage,
          isAdoptive: mention.isAdoptive,
        }
      })
      .sort((left, right) => roleOrder.indexOf(left.role) - roleOrder.indexOf(right.role))
  }
}
