import { BadRequestException, Injectable } from '@nestjs/common'

import type {
  EventParagraphReformatRequestDto,
  EventParagraphReformatResponseDto,
} from '../domain/ai-paragraph-reformat.types'
import { parseStructuredDocument } from '../domain/document-parser'
import {
  restorePseudonymsInText,
  wrapUntrustedDocumentBoundary,
} from '../domain/pii-security-guardrail'
import { GeminiClientService } from '../infrastructure/gemini.service'
import { AiSecurityAuditService } from './ai-security-audit.service'
import { htmlToNarrativeText, narrativeTextToHtml } from './narrative-text-html'

/** 이보다 긴 단락은 한 번에 바꾸지 않는다 — 출력이 잘려 사실이 빠질 위험이 커진다 */
const MAX_SOURCE_CHARS = 6_000

const RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: { content: { type: 'STRING' } },
  required: ['content'],
}

/** 링크·사진·용어 연결이 든 단락 — 평문으로 다시 쓰면 사라지므로 바꾸지 않는다 */
export function hasRichEmbeds(html: string): boolean {
  return /<img\b|<a\b|data-entity-|data-term-|data-mention|<table\b|<iframe\b/i.test(html)
}

/** 원문의 두 자리 이상 숫자(연도·수치) 중 결과에 없는 것 */
export function findMissingNumbers(sourceText: string, resultText: string): string[] {
  // '3,000'과 '3000', '08'과 '8'을 같은 수로 본다 — 한 자리 수는 세지 않는다
  const numbersOf = (text: string) =>
    new Set(
      (text.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+/g) ?? [])
        .map((value) => value.replace(/^0+(?=\d)/, ''))
        .filter((value) => value.length >= 2),
    )
  const resultNumbers = numbersOf(resultText)
  return [...numbersOf(sourceText)].filter((value) => !resultNumbers.has(value))
}

/** 원문 문체 — '~습니다'가 '~다.'보다 많으면 합쇼체 */
export function detectPoliteStyle(text: string): boolean {
  const polite = (text.match(/니다[.」”"']/g) ?? []).length
  const plain = (text.match(/[^니]다[.」”"']/g) ?? []).length
  return polite > plain
}

function readContent(text: string): string | null {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed: unknown = JSON.parse(cleaned)
    if (parsed && typeof parsed === 'object' && 'content' in parsed) {
      const content = (parsed as { content: unknown }).content
      return typeof content === 'string' && content.trim() ? content.trim() : null
    }
  } catch {
    // 파싱 실패 — 호출한 쪽이 오류로 알린다
  }
  return null
}

@Injectable()
export class AiParagraphReformatService {
  constructor(
    private readonly geminiClient: GeminiClientService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  async reformatParagraph(
    dto: EventParagraphReformatRequestDto,
    actorAccountId: string | undefined,
  ): Promise<EventParagraphReformatResponseDto> {
    const startedAt = Date.now()
    const contentHtml = dto.contentHtml ?? ''
    if (hasRichEmbeds(contentHtml)) {
      throw new BadRequestException(
        '링크·사진·용어 연결이 든 단락은 바꾸면 그 연결이 사라져 바꾸지 않습니다.',
      )
    }
    const sourceText = htmlToNarrativeText(contentHtml)
    if (!sourceText) throw new BadRequestException('바꿀 단락 본문이 비어 있습니다.')
    if (sourceText.length > MAX_SOURCE_CHARS) {
      throw new BadRequestException(
        `단락이 너무 깁니다(${sourceText.length.toLocaleString()}자). ${MAX_SOURCE_CHARS.toLocaleString()}자 이하로 나눈 뒤 바꿔 주세요.`,
      )
    }

    const parsedDoc = parseStructuredDocument({ title: dto.title, rawText: sourceText })
    const piiSession = await this.securityAudit.preparePiiSession(
      parsedDoc.normalizedText,
      actorAccountId,
    )

    let modelName = 'papyrus-paragraph-reformat-guard'
    let fallbackNotice: string | null = null
    let errorDetail: string | null = null
    let resultText: string | null = null

    if (parsedDoc.containsSecretClause) {
      errorDetail = '비밀 조항 표시가 있는 단락은 외부 AI로 보내지 않습니다.'
    } else if (!this.geminiClient.isConfigured()) {
      errorDetail = 'AI 모델이 설정되지 않았습니다.'
    } else {
      const systemInstruction = [
        '당신은 역사 아카이브 Papyrus의 편집자입니다. 주어진 단락의 **양식만** 바꾸십시오.',
        '양식: (1) 단락의 핵심을 2~3문장으로 요약한 문단 하나, (2) 이어서 줄마다 "* 항목명: 내용" 형식의 목록.',
        '규칙:',
        '1. 원문의 사실·날짜·숫자·인물·지명·인용을 하나도 빼지 말고 모두 목록이나 요약에 옮기십시오. 목록 줄 수는 원문 분량에 맞춰 늘리십시오(보통 3~8줄).',
        '2. 원문에 없는 사실·평가·수치를 새로 더하지 마십시오. 표현만 다듬을 수 있습니다.',
        '3. 항목명은 2~12자의 명사구로, 목록 줄은 반드시 줄 맨 앞 "* "로 시작하고 항목명 뒤에 ": "를 붙이십시오.',
        '4. 원문에 이미 목록이 있으면 그 항목은 살리고 나머지 산문을 요약과 항목으로 정리하십시오.',
        '5. 원문의 직접 인용(따옴표 안 발언·인용 단락)은 글자를 바꾸지 말고 큰따옴표로 감싸 그대로 옮기십시오. 출전 표기(책 이름·연도·쪽수·문서 번호)도 빼지 마십시오.',
        detectPoliteStyle(sourceText)
          ? '6. 문체: 요약과 목록 모두 "~했습니다"체로 끝내십시오. "~함"·"~했음" 같은 명사형 종결은 쓰지 마십시오.'
          : '6. 문체: 요약과 목록 모두 "~했다"체로 끝내십시오. "~했습니다"나 "~함"·"~했음" 같은 명사형 종결은 쓰지 마십시오.',
        '7. 단락 제목은 쓰지 마십시오.',
      ].join('\n')
      const userPrompt = [
        `단락 제목(참고용): ${dto.title}`,
        '[바꿀 단락 원문]',
        wrapUntrustedDocumentBoundary(piiSession.maskedText),
      ].join('\n')
      try {
        const cloudResponse = await this.geminiClient.generateTextOrJson({
          systemInstruction,
          userPrompt,
          responseJsonSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
          primaryTimeoutMs: 45_000,
          preferredModel: dto.preferredModel,
        })
        modelName = cloudResponse.modelName
        fallbackNotice = cloudResponse.fallbackNotice
        resultText = readContent(restorePseudonymsInText(cloudResponse.text, piiSession.restoreMap))
        if (!resultText) errorDetail = `모델(${cloudResponse.modelName}) 응답을 읽지 못했습니다.`
      } catch (error) {
        errorDetail = error instanceof Error ? error.message : String(error)
      }
    }

    const latencyMs = Date.now() - startedAt
    await this.securityAudit.recordAudit({
      accountId: actorAccountId,
      operation: 'DRAFT_EXTRACT',
      routeKind: resultText ? 'GEMINI_CLOUD' : 'DETERMINISTIC_GUARD',
      modelName,
      containsSecretClause: parsedDoc.containsSecretClause,
      externalCallBlocked: parsedDoc.containsSecretClause,
      piiRedactedCount: piiSession.redactedCount,
      piiCategories: piiSession.categories,
      promptInjectionDetected: parsedDoc.promptInjectionDetected,
      promptSourceForHash: parsedDoc.normalizedText.slice(0, 2000),
      latencyMs,
      note: `[단락 양식 바꾸기] ${dto.title.slice(0, 60)}${errorDetail ? ` · 오류 ${errorDetail.slice(0, 300)}` : ''}`,
    })

    return {
      contentHtml: resultText ? narrativeTextToHtml(resultText) : '',
      missingNumbers: resultText ? findMissingNumbers(sourceText, resultText) : [],
      modelName,
      fallbackNotice,
      errorDetail,
      latencyMs,
    }
  }
}
