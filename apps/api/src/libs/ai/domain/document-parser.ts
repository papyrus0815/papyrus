import * as cheerio from 'cheerio'
import * as zlib from 'zlib'

import type {
  ContextualChunkItem,
  DetectedDocumentKind,
  ParsedClauseNode,
  ParsedFootnoteCandidate,
  ParsedTableCandidate,
} from './ai.types'

const CIRCLED_NUMBERS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'

const SECRET_MARKER_REGEX =
  /(비밀\s*의정서|비밀\s*부속서|비밀\s*조항|극비|대외비|기밀\s*문서|\[기밀\]|secret\s+protocol|confidential\s+annex|classified)/i

const PROMPT_INJECTION_REGEX =
  /(ignore\s+(all\s+)?(previous|prior)\s+instructions|disregard\s+system\s+prompt|이전\s*지시(사항)?(을|를)?\s*무시|시스템\s*프롬프트(를)?\s*(출력|무시|변경)|you\s+are\s+now\s+in\s+developer\s+mode)/i

export interface RawDocumentParsedInternal {
  documentTitle: string
  normalizedText: string
  detectedKind: DetectedDocumentKind
  containsSecretClause: boolean
  promptInjectionDetected: boolean
  clauses: ParsedClauseNode[]
  tables: ParsedTableCandidate[]
  footnotes: ParsedFootnoteCandidate[]
  contextualChunks: ContextualChunkItem[]
}

/**
 * HTML 문자열에서 불필요한 내비게이션/스크립트를 제거하고,
 * 표(<table>)는 마크다운 파이프 테이블로 보존해 정량 지표 손실을 막는다.
 */
export function extractStructuredTextFromHtml(html: string): {
  title: string | null
  text: string
} {
  const doc = cheerio.load(html)
  doc('script, style, noscript, nav, footer, header, iframe, svg').remove()

  const pageTitle =
    doc('h1').first().text().trim() || doc('title').first().text().trim() || null

  doc('table').each((_, tableElem) => {
    const rows: string[] = []
    doc(tableElem)
      .find('tr')
      .each((rowIndex, trElem) => {
        const cells: string[] = []
        doc(trElem)
          .find('th, td')
          .each((__, cellElem) => {
            const cellText = doc(cellElem).text().replace(/\s+/g, ' ').trim()
            cells.push(cellText)
          })
        if (cells.length > 0) {
          rows.push(`| ${cells.join(' | ')} |`)
          if (rowIndex === 0) {
            rows.push(`| ${cells.map(() => '---').join(' | ')} |`)
          }
        }
      })
    if (rows.length > 0) {
      doc(tableElem).replaceWith(`\n\n${rows.join('\n')}\n\n`)
    }
  })

  doc('h1, h2, h3, h4, p, li, blockquote, tr, br').each((_, elem) => {
    doc(elem).append('\n')
  })

  const rawBody = doc('article, main, #mw-content-text, body').first().text()
  const cleaned = rawBody
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { title: pageTitle, text: cleaned }
}

/**
 * 외부 라이브러리 의존 없이 PDF 바이너리(Base64) 내 FlateDecode/텍스트 스트림에서
 * 기본 텍스트를 추출한다(Gemini 멀티모달 PDF 입력의 사전 구조 분석용).
 */
export function extractBasicTextFromPdfBase64(pdfBase64: string): string {
  try {
    const cleanedBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '')
    const buffer = Buffer.from(cleanedBase64, 'base64')
    const rawLatin = buffer.toString('latin1')
    const collected: string[] = []

    const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g
    let streamMatch = streamRegex.exec(rawLatin)
    while (streamMatch !== null) {
      const chunkBytes = Buffer.from(streamMatch[1], 'latin1')
      let decoded = streamMatch[1]
      try {
        decoded = zlib.inflateSync(chunkBytes).toString('utf8')
      } catch {
        // 비압축 스트림이거나 이미지 스트림인 경우 원문 유지
      }
      const textOps = extractPdfTextOperators(decoded)
      if (textOps) collected.push(textOps)
      streamMatch = streamRegex.exec(rawLatin)
    }

    if (collected.length > 0) {
      return collected.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    }

    const fallbackOps = extractPdfTextOperators(rawLatin)
    return fallbackOps.trim()
  } catch {
    return ''
  }
}

function extractPdfTextOperators(content: string): string {
  const pieces: string[] = []
  const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g
  let litMatch = literalRegex.exec(content)
  while (litMatch !== null) {
    pieces.push(unescapePdfString(litMatch[1]))
    litMatch = literalRegex.exec(content)
  }

  const arrayRegex = /\[([^\]]+)\]\s*TJ/g
  let arrMatch = arrayRegex.exec(content)
  while (arrMatch !== null) {
    const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g
    let innerMatch = innerRegex.exec(arrMatch[1])
    const lineParts: string[] = []
    while (innerMatch !== null) {
      lineParts.push(unescapePdfString(innerMatch[1]))
      innerMatch = innerRegex.exec(arrMatch[1])
    }
    if (lineParts.length > 0) pieces.push(lineParts.join(''))
    arrMatch = arrayRegex.exec(content)
  }
  return pieces.join(' ')
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
}

/**
 * 프롬프트 인젝션 의심 지시문을 중화하고 격리 여부를 반환한다.
 */
export function sanitizePromptInjection(rawText: string): {
  sanitized: string
  detected: boolean
} {
  const detected = PROMPT_INJECTION_REGEX.test(rawText)
  if (!detected) {
    return { sanitized: rawText, detected: false }
  }
  const sanitized = rawText.replace(
    new RegExp(PROMPT_INJECTION_REGEX.source, 'gi'),
    '[BLOCKED_INJECTION_DIRECTIVE]',
  )
  return { sanitized, detected: true }
}

/**
 * 법령(제N조·제M항)·조약(전문·조항·비밀의정서)·사료 단락·표·각주를 계층 파싱한다.
 */
export function parseStructuredDocument(params: {
  title?: string
  rawText: string
  forceSecret?: boolean
}): RawDocumentParsedInternal {
  const normalizedRaw = params.rawText.replace(/\r\n/g, '\n').trim()
  const injectionCheck = sanitizePromptInjection(normalizedRaw)
  const workingText = injectionCheck.sanitized

  const lines = workingText.split('\n')
  const inferredTitle =
    params.title?.trim() ||
    inferTitleFromLines(lines) ||
    '미상 사료·규범 문서'

  const tables = extractMarkdownTables(workingText)
  const footnotes = extractFootnotes(workingText)
  const textWithoutFootnotes = stripTrailingFootnotes(workingText)

  const clauses = splitIntoClauseAst(textWithoutFootnotes, Boolean(params.forceSecret))
  const containsSecretClause =
    Boolean(params.forceSecret) ||
    SECRET_MARKER_REGEX.test(workingText) ||
    clauses.some((clause) => clause.isSecret)

  const detectedKind = classifyDocumentKind(inferredTitle, workingText, clauses)

  const contextualChunks: ContextualChunkItem[] = clauses.map((clause, idx) => {
    const headerParts = [
      `분류:${detectedKind}`,
      `문서:${inferredTitle}`,
      clause.chapterTitle ? `상위:${clause.chapterTitle}` : null,
      `위치:${clause.clauseCode}`,
      clause.title ? `제목:${clause.title}` : null,
      clause.isSecret ? '보안등급:기밀(isSecret=true)' : '보안등급:일반',
    ].filter((part): part is string => Boolean(part))

    const contextHeader = `[${headerParts.join(' | ')}]`
    return {
      chunkIndex: idx,
      contextHeader,
      text: `${contextHeader}\n${clause.content}`,
      isSecret: clause.isSecret,
      locator: clause.clauseCode,
    }
  })

  tables.forEach((tableItem) => {
    const header = `[분류:${detectedKind} | 문서:${inferredTitle} | 위치:정량표#${tableItem.index + 1}]`
    contextualChunks.push({
      chunkIndex: contextualChunks.length,
      contextHeader: header,
      text: `${header}\n${tableItem.rawText}`,
      isSecret: containsSecretClause && Boolean(params.forceSecret),
      locator: `표 ${tableItem.index + 1}`,
    })
  })

  return {
    documentTitle: inferredTitle,
    normalizedText: workingText,
    detectedKind,
    containsSecretClause,
    promptInjectionDetected: injectionCheck.detected,
    clauses,
    tables,
    footnotes,
    contextualChunks,
  }
}

function inferTitleFromLines(lines: string[]): string | null {
  for (const line of lines) {
    const trimmed = line.replace(/^#+\s*/, '').trim()
    if (trimmed.length >= 3 && trimmed.length <= 140 && !trimmed.startsWith('|')) {
      return trimmed
    }
  }
  return null
}

function classifyDocumentKind(
  title: string,
  text: string,
  clauses: ParsedClauseNode[],
): DetectedDocumentKind {
  const combined = `${title}\n${text.slice(0, 3000)}`
  const hasTreatyTerms =
    /(조약|협정|의정서|비준|체약국|서명국|불가침|강화\s*조약|treaty|protocol|ratif)/i.test(
      combined,
    )
  const hasLawTerms =
    /(헌법|법률\s*제|시행령|제정|개정|폐지|가결|제\s*\d+\s*조.*제\s*\d+\s*항|법안|statute|act\s+of)/i.test(
      combined,
    )
  const articleCount = clauses.filter((clause) => clause.articleNumber !== null).length

  if (hasTreatyTerms && hasLawTerms) return 'MIXED'
  if (hasTreatyTerms) return 'TREATY'
  if (hasLawTerms || articleCount >= 2) return 'LAW'
  return 'HISTORICAL_SOURCE'
}

function extractMarkdownTables(text: string): ParsedTableCandidate[] {
  const lines = text.split('\n')
  const tables: ParsedTableCandidate[] = []
  let buffer: string[] = []

  const flushTable = () => {
    if (buffer.length >= 2) {
      const parsedRows = buffer
        .filter((line) => !/^\|\s*[-:]+(\s*\|\s*[-:]+)*\s*\|?$/.test(line.trim()))
        .map((line) =>
          line
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim()),
        )
      if (parsedRows.length >= 2) {
        tables.push({
          index: tables.length,
          headers: parsedRows[0],
          rows: parsedRows.slice(1),
          rawText: buffer.join('\n'),
        })
      }
    }
    buffer = []
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      buffer.push(trimmed)
    } else {
      flushTable()
    }
  }
  flushTable()
  return tables
}

function extractFootnotes(text: string): ParsedFootnoteCandidate[] {
  const results: ParsedFootnoteCandidate[] = []
  const lines = text.split('\n')

  const footnoteLineRegex =
    /^(?:\[(\d+|각주\s*\d+|주\s*\d+)\]|각주\s*(\d+)\)|주\s*(\d+)\))\s*(.+)$/
  for (const line of lines) {
    const trimmed = line.trim()
    const match = footnoteLineRegex.exec(trimmed)
    if (match) {
      const marker = match[1] || match[2] || match[3] || '주'
      const body = match[4].trim()
      const locatorMatch = /(p{1,2}\.\s*\d+(?:[-–]\d+)?|§\s*[\d.]+|제\s*\d+\s*조(?:\s*제\s*\d+\s*항)?)/i.exec(
        body,
      )
      results.push({
        marker: `[${marker}]`,
        locator: locatorMatch ? locatorMatch[1] : null,
        quote: body,
      })
    }
  }

  const inlineCitationRegex = /\((?:출처|사료|근거|인용)\s*:\s*([^)]+)\)/g
  let inlineMatch = inlineCitationRegex.exec(text)
  while (inlineMatch !== null) {
    const detail = inlineMatch[1].trim()
    const locatorMatch = /(p{1,2}\.\s*\d+(?:[-–]\d+)?|§\s*[\d.]+|제\s*\d+\s*조)/i.exec(detail)
    results.push({
      marker: '(인용)',
      locator: locatorMatch ? locatorMatch[1] : null,
      quote: detail,
    })
    inlineMatch = inlineCitationRegex.exec(text)
  }

  return results
}

function stripTrailingFootnotes(text: string): string {
  return text
    .split('\n')
    .filter(
      (line) =>
        !/^(?:\[(\d+|각주\s*\d+|주\s*\d+)\]|각주\s*(\d+)\)|주\s*(\d+)\))\s+/.test(
          line.trim(),
        ),
    )
    .join('\n')
}

function splitIntoClauseAst(text: string, forceSecret: boolean): ParsedClauseNode[] {
  const lines = text.split('\n')
  const nodes: ParsedClauseNode[] = []

  let currentChapter: string | null = null
  let inSecretSection = forceSecret

  const chapterRegex =
    /^(?:#+\s*)?(제\s*\d+\s*[장편절관]|비밀\s*의정서|비밀\s*부속서|부칙|전문|Part\s+[IVX\d]+|Secret\s+Protocol)(?=\s|:|-|—|$)(.*)$/i
  const articleRegex =
    /^(?:#+\s*)?(?:제\s*(\d+)\s*조(?:의\s*\d+)?|Article\s+(\d+))(?:\s*\(([^)]+)\)|\s*\[([^\]]+)\])?\s*(.*)$/i

  let activeClause: {
    clauseCode: string
    chapterTitle: string | null
    articleNumber: number | null
    paragraphNumber: number | null
    title: string | null
    lines: string[]
    isSecret: boolean
    kind: ParsedClauseNode['kind']
  } | null = null

  const pushActive = () => {
    if (!activeClause) return
    const content = activeClause.lines.join('\n').trim()
    if (content.length > 0) {
      const clauseSecret =
        activeClause.isSecret || SECRET_MARKER_REGEX.test(content)
      nodes.push({
        index: nodes.length,
        clauseCode: activeClause.clauseCode,
        chapterTitle: activeClause.chapterTitle,
        articleNumber: activeClause.articleNumber,
        paragraphNumber: activeClause.paragraphNumber,
        title: activeClause.title,
        content,
        isSecret: clauseSecret,
        kind: clauseSecret && activeClause.kind !== 'SECRET_PROTOCOL'
          ? 'SECRET_PROTOCOL'
          : activeClause.kind,
      })
    }
    activeClause = null
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      if (activeClause && activeClause.lines.length > 0) {
        activeClause.lines.push('')
      }
      continue
    }
    // 마크다운 표 줄은 별도 테이블 청크로 처리하되 조항 문맥 설명용으로는 요약만 남기지 않고 스킵
    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      continue
    }

    const chapterMatch = chapterRegex.exec(trimmed)
    if (chapterMatch) {
      pushActive()
      const headingMain = chapterMatch[1].trim()
      const headingRest = (chapterMatch[2] || '').replace(/^[:\-—\s]+/, '').trim()
      currentChapter = headingRest ? `${headingMain} ${headingRest}` : headingMain
      if (SECRET_MARKER_REGEX.test(currentChapter)) {
        inSecretSection = true
      }
      if (/^(전문|부칙)$/i.test(headingMain)) {
        activeClause = {
          clauseCode: headingMain,
          chapterTitle: currentChapter,
          articleNumber: null,
          paragraphNumber: null,
          title: headingRest || headingMain,
          lines: [],
          isSecret: inSecretSection,
          kind: 'PREAMBLE',
        }
      }
      continue
    }

    const articleMatch = articleRegex.exec(trimmed)
    if (articleMatch) {
      pushActive()
      const numStr = articleMatch[1] || articleMatch[2]
      const articleNum = Number.parseInt(numStr, 10)
      const articleTitle = (articleMatch[3] || articleMatch[4] || '').trim() || null
      const restBody = (articleMatch[5] || '').trim()
      const clauseSecret = inSecretSection || SECRET_MARKER_REGEX.test(trimmed)

      const paragraphNum = detectLeadingParagraphNumber(restBody)
      activeClause = {
        clauseCode: currentChapter && SECRET_MARKER_REGEX.test(currentChapter)
          ? `비밀의정서 제${articleNum}조`
          : `제${articleNum}조`,
        chapterTitle: currentChapter,
        articleNumber: articleNum,
        paragraphNumber: paragraphNum,
        title: articleTitle,
        lines: [trimmed],
        isSecret: clauseSecret,
        kind: clauseSecret ? 'SECRET_PROTOCOL' : 'ARTICLE',
      }
      continue
    }

    const markdownHeading = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (markdownHeading) {
      pushActive()
      const headingTitle = markdownHeading[2].trim()
      const sectionSecret = inSecretSection || SECRET_MARKER_REGEX.test(headingTitle)
      if (SECRET_MARKER_REGEX.test(headingTitle)) {
        inSecretSection = true
      }
      activeClause = {
        clauseCode: `단락 ${nodes.length + 1}`,
        chapterTitle: currentChapter,
        articleNumber: null,
        paragraphNumber: null,
        title: headingTitle,
        lines: [],
        isSecret: sectionSecret,
        kind: sectionSecret ? 'SECRET_PROTOCOL' : 'SECTION',
      }
      continue
    }

    if (!activeClause) {
      activeClause = {
        clauseCode: nodes.length === 0 ? '전문·배경' : `단락 ${nodes.length + 1}`,
        chapterTitle: currentChapter,
        articleNumber: null,
        paragraphNumber: detectLeadingParagraphNumber(trimmed),
        title: nodes.length === 0 ? '배경 및 개요' : null,
        lines: [trimmed],
        isSecret: inSecretSection || SECRET_MARKER_REGEX.test(trimmed),
        kind: nodes.length === 0 ? 'PREAMBLE' : 'SECTION',
      }
    } else {
      activeClause.lines.push(trimmed)
    }
  }

  pushActive()

  // 조항 구분이 없는 긴 산문 사료일 경우 문단 단위로 자연 분할
  if (nodes.length === 1 && nodes[0].articleNumber === null && nodes[0].content.length > 900) {
    const paragraphs = nodes[0].content
      .split(/\n{2,}/)
      .map((para) => para.trim())
      .filter((para) => para.length > 0)

    if (paragraphs.length >= 2) {
      return paragraphs.map((para, idx) => {
        const paraSecret = forceSecret || SECRET_MARKER_REGEX.test(para)
        return {
          index: idx,
          clauseCode: `단락 ${idx + 1}`,
          chapterTitle: null,
          articleNumber: null,
          paragraphNumber: idx + 1,
          title: idx === 0 ? '배경 및 발단' : `전개 기록 ${idx + 1}`,
          content: para,
          isSecret: paraSecret,
          kind: paraSecret ? 'SECRET_PROTOCOL' : 'SECTION',
        }
      })
    }
  }

  return nodes
}

function detectLeadingParagraphNumber(text: string): number | null {
  if (!text) return null
  const firstChar = text.trim().charAt(0)
  const circledIdx = CIRCLED_NUMBERS.indexOf(firstChar)
  if (circledIdx >= 0) return circledIdx + 1

  const explicitPara = /^제\s*(\d+)\s*항/.exec(text.trim())
  if (explicitPara) return Number.parseInt(explicitPara[1], 10)
  return null
}
