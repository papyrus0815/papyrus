import { BadRequestException, Injectable } from '@nestjs/common'

import { PrismaService } from '../../../../prisma/prisma.service'
import type {
  PersonBiographyAssistRequestDto,
  PersonBiographyAssistResponseDto,
} from '../domain/ai.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { RegisteredNameSpellingService } from './registered-name-spelling'
import {
  PERSON_BIOGRAPHY_JSON_SCHEMA,
  type PersonBiographyAssistMode,
  type PersonBiographyDraftSection,
  formatExistingSectionsForPrompt,
  htmlToPlainText,
  normalizePersonBiographySections,
  personBiographySystemInstruction,
} from './person-biography-assist'

type NameParts = {
  name: string
  surname: string | null
  middleName: string | null
  nameDisplayOrder: string | null
}

const personNameSelect = {
  name: true,
  surname: true,
  middleName: true,
  nameDisplayOrder: true,
} as const

function displayName(person: NameParts): string {
  return person.nameDisplayOrder === 'western'
    ? [person.name, person.middleName, person.surname].filter(Boolean).join(' ')
    : `${person.surname ?? ''}${person.name}`
}

/** DATETIME 연도 + era → "1545년" / "기원전 470년" (DATETIME은 크기값 연도만 담는다) */
function yearLabel(era: string | null, date: Date | null): string | null {
  if (!date) return null
  const year = date.getUTCFullYear()
  return era === 'BC' ? `기원전 ${year}년` : `${year}년`
}

function structuredYearLabel(era: string | null, year: number | null): string | null {
  if (year == null) return null
  return era === 'BC' ? `기원전 ${year}` : String(year)
}

/**
 * 인물 상세 '전기' AI — 등록된 인물 정보(생몰·가족·재임·사건·관계·기존 전기)를 근거로 전기 단락을 쓴다.
 * 저장은 하지 않는다: 화면이 미리 보여 주고 사람이 고른 단락만 저장한다.
 */
@Injectable()
export class AiPersonBiographyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
    private readonly nameSpelling: RegisteredNameSpellingService,
  ) {}

  async assistPersonBiography(
    dto: PersonBiographyAssistRequestDto,
    actorAccountId: string | undefined,
  ): Promise<PersonBiographyAssistResponseDto> {
    const startedAt = Date.now()
    const personId = dto.personId?.trim() ?? ''
    if (!personId) throw new BadRequestException('대상 인물 ID가 필요합니다.')
    const mode: PersonBiographyAssistMode = dto.mode === 'enrich' ? 'enrich' : 'write'

    const person = await this.prisma.person.findUnique({
      where: { id: personId },
      select: {
        ...personNameSelect,
        originalName: true,
        gender: true,
        isAlive: true,
        birthEra: true,
        birthDate: true,
        deathEra: true,
        deathDate: true,
        floruitEra: true,
        floruitStartYear: true,
        floruitEndYear: true,
        deathType: true,
        deathCause: true,
        birthPlaceText: true,
        birthPlaceHistoricalLabel: true,
        deathPlaceText: true,
        deathPlaceHistoricalLabel: true,
        biography: true,
        nicknames: { select: { nickname: true }, take: 10 },
        dynasty: { select: { name: true } },
        country: { select: { name: true } },
        historicalCountry: { select: { name: true } },
        religion: { select: { name: true } },
        job: { select: { title: true } },
        father: { select: personNameSelect },
        mother: { select: personNameSelect },
        spouseRelationsAsPerson: {
          select: { spouse: { select: personNameSelect } },
          take: 6,
        },
        spouseRelationsAsSpouse: {
          select: { person: { select: personNameSelect } },
          take: 6,
        },
        GovernmentTenures: {
          select: {
            title: true,
            regnalName: true,
            startEra: true,
            startYear: true,
            endEra: true,
            endYear: true,
            positionDefinition: { select: { title: true } },
          },
          orderBy: { startKey: 'asc' },
          take: 12,
        },
        PersonEvent: {
          select: {
            role: true,
            event: { select: { title: true, startEra: true, startYear: true } },
          },
          take: 20,
        },
        personHumanRelationshipsFrom: {
          select: {
            relationshipType: true,
            note: true,
            toPerson: { select: personNameSelect },
          },
          take: 10,
        },
        personHumanRelationshipsTo: {
          select: {
            relationshipType: true,
            note: true,
            fromPerson: { select: personNameSelect },
          },
          take: 10,
        },
        biographySections: {
          select: { title: true, content: true },
          orderBy: { order: 'asc' },
        },
      },
    })
    if (!person) throw new BadRequestException('인물 정보를 찾을 수 없습니다.')

    const fullName = displayName(person)
    const existingSections =
      person.biographySections.length > 0
        ? person.biographySections
        : person.biography?.trim()
          ? [{ title: '생애', content: person.biography }]
          : []

    const birthLabel = yearLabel(person.birthEra, person.birthDate)
    const deathLabel = person.isAlive ? '생존' : yearLabel(person.deathEra, person.deathDate)
    const floruitLabel =
      person.floruitStartYear != null
        ? `활동 ${structuredYearLabel(person.floruitEra, person.floruitStartYear)}–${structuredYearLabel(person.floruitEra, person.floruitEndYear) ?? ''}`
        : null
    const spouses = [
      ...person.spouseRelationsAsPerson.map((row) => displayName(row.spouse)),
      ...person.spouseRelationsAsSpouse.map((row) => displayName(row.person)),
    ]
    const tenureLines = person.GovernmentTenures.map((tenure) => {
      const office = tenure.regnalName
        ? `${tenure.regnalName}(${tenure.title ?? tenure.positionDefinition.title})`
        : (tenure.title ?? tenure.positionDefinition.title)
      const start = structuredYearLabel(tenure.startEra, tenure.startYear)
      const end = structuredYearLabel(tenure.endEra, tenure.endYear)
      return start ? `${office} ${start}–${end ?? ''}` : office
    })
    const eventLines = person.PersonEvent.map((link) => {
      const year = structuredYearLabel(link.event.startEra, link.event.startYear)
      return [link.event.title, year ? `(${year})` : '', link.role ? `— ${link.role}` : '']
        .filter(Boolean)
        .join(' ')
    })
    const relationshipLines = [
      ...person.personHumanRelationshipsFrom.map((row) => ({
        other: displayName(row.toPerson),
        type: row.relationshipType,
        note: row.note,
      })),
      ...person.personHumanRelationshipsTo.map((row) => ({
        other: displayName(row.fromPerson),
        type: row.relationshipType,
        note: row.note,
      })),
    ].map(
      (row) =>
        `${row.other}${row.type === 'MENTOR' ? '(사제)' : ''}${row.note ? `: ${row.note.slice(0, 120)}` : ''}`,
    )

    const focusRaw = dto.focusPrompt?.trim().slice(0, 2000) ?? ''
    const parsedFocus = parseStructuredDocument({
      title: fullName,
      rawText: focusRaw || fullName,
    })

    const contextLines = [
      '[등록된 인물 정보]',
      `이름: ${fullName}${person.originalName ? ` (${person.originalName})` : ''}`,
      person.nicknames.length > 0
        ? `별칭: ${person.nicknames.map((row) => row.nickname).join(', ')}`
        : '',
      person.gender ? `성별: ${person.gender === 'FEMALE' ? '여성' : person.gender === 'MALE' ? '남성' : person.gender}` : '',
      birthLabel || deathLabel
        ? `생몰: ${birthLabel ?? '미상'} – ${deathLabel ?? '미상'}`
        : (floruitLabel ?? ''),
      person.birthPlaceHistoricalLabel || person.birthPlaceText
        ? `출생지: ${person.birthPlaceHistoricalLabel ?? person.birthPlaceText}`
        : '',
      person.deathPlaceHistoricalLabel || person.deathPlaceText
        ? `사망지: ${person.deathPlaceHistoricalLabel ?? person.deathPlaceText}`
        : '',
      person.deathCause ? `사인: ${person.deathCause}` : '',
      person.historicalCountry?.name || person.country?.name
        ? `국적: ${person.historicalCountry?.name ?? person.country?.name}`
        : '',
      person.dynasty?.name ? `가문: ${person.dynasty.name}` : '',
      person.job?.title ? `직업: ${person.job.title}` : '',
      person.religion?.name ? `종교: ${person.religion.name}` : '',
      person.father ? `아버지: ${displayName(person.father)}` : '',
      person.mother ? `어머니: ${displayName(person.mother)}` : '',
      spouses.length > 0 ? `배우자: ${spouses.join(', ')}` : '',
      tenureLines.length > 0 ? `재위·재임: ${tenureLines.join(' / ')}` : '',
      eventLines.length > 0 ? `관련 사건: ${eventLines.join(' / ')}` : '',
      relationshipLines.length > 0 ? `인간관계: ${relationshipLines.join(' / ')}` : '',
      existingSections.length > 0
        ? [
            mode === 'enrich' ? '[기존 전기 단락]' : '[기존 전기]',
            ...formatExistingSectionsForPrompt(existingSections),
          ].join('\n')
        : '',
    ]
      .filter(Boolean)
      .join('\n')

    const piiSession = await this.securityAudit.preparePiiSession(
      [contextLines, focusRaw ? `[사용자 요청]\n${parsedFocus.normalizedText}` : '']
        .filter(Boolean)
        .join('\n\n'),
      actorAccountId,
      // 공인 전기를 쓰는 도우미 — 인물 AI 초안과 같이 등록된 생존 인물 이름은 가리지 않는다(주민번호·연락처 등은 가린다)
      { skipLivingPersonNames: true },
    )
    const [maskedContext, ...maskedFocusParts] = piiSession.maskedText.split(
      '\n\n[사용자 요청]\n',
    )
    const userPrompt = [
      maskedContext,
      maskedFocusParts.length > 0
        ? `[사용자 요청]\n${wrapUntrustedDocumentBoundary(maskedFocusParts.join('\n\n'))}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    let modelName = 'papyrus-person-biography'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let sections: PersonBiographyDraftSection[] = []

    if (parsedFocus.containsSecretClause) {
      errorDetail = '요청에 비밀 표기가 있어 외부 AI를 호출하지 않았습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되어 있지 않습니다.'
    } else {
      try {
        const cloudRes = await this.geminiClient.generateTextOrJson({
          systemInstruction: personBiographySystemInstruction(mode),
          userPrompt,
          responseJsonSchema: PERSON_BIOGRAPHY_JSON_SCHEMA,
          temperature: 0.4,
          maxOutputTokens: 32768,
          thinkingLevel: 'AUTO',
          useGoogleSearch: true,
          primaryTimeoutMs: 75_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudRes.modelName
        fallbackNotice = cloudRes.fallbackNotice
        const restored = restorePseudonymsInText(cloudRes.text, piiSession.restoreMap)
        const parsed = tryParseJson<{ sections?: unknown }>(restored)
        if (!parsed) {
          errorDetail = 'AI 응답을 해석하지 못했습니다. 다시 시도해 주세요.'
        } else {
          sections = normalizePersonBiographySections(parsed.sections, {
            mode,
            existingTitles: existingSections.map((section) => section.title),
          })
          // 검색 결과의 다른 외래어 표기('킬데베르트')를 등록 표기('힐데베르트')로
          sections = await Promise.all(
            sections.map(async (section) => ({
              ...section,
              title: await this.nameSpelling.align(section.title),
              contentHtml: await this.nameSpelling.align(section.contentHtml),
            })),
          )
          if (sections.length === 0) {
            errorDetail =
              mode === 'enrich'
                ? '덧붙일 만한 새 단락을 찾지 못했습니다. 요청에 다룰 내용을 적어 다시 시도해 보세요.'
                : '쓸 만한 단락을 받지 못했습니다. 다시 시도해 주세요.'
          }
        }
      } catch (error) {
        errorDetail =
          error instanceof Error && error.message
            ? `AI 호출에 실패했습니다: ${error.message}`
            : 'AI 호출에 실패했습니다.'
      }
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: modelName.startsWith('gemini') ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedFocus.containsSecretClause,
      externalCallBlocked: parsedFocus.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedFocus.promptInjectionDetected,
      promptSourceForHash: `${personId}:${mode}:${focusRaw}`.slice(0, 2000),
      latencyMs,
      referencedEntityIds: [personId],
      note: `[인물 전기 AI ${mode === 'enrich' ? '보강' : '작성'}] ${fullName} · 단락 ${sections.length}건 · 기존 ${existingSections.length}건 (${htmlToPlainText(existingSections.map((section) => section.content).join(' ')).length}자)`,
    })

    return { mode, sections, modelName, fallbackNotice, errorDetail, latencyMs }
  }
}

function tryParseJson<T>(text: string): T | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    return null
  }
}
