/**
 * 사건 서술 AI — 배경·전개·여파를 한 번에 나눠 쓰기(순수 함수).
 *
 * 예전에는 세 갈래를 서로 모르는 요청 세 개로 동시에 썼다. 그래서 같은 사실(예: 무역 갈등·DMZ 지뢰)이 세 갈래에
 * 다 나오고, 갈래마다 200~350자 요약 문단이 붙어 사건 개요까지 같은 요약이 네 번 반복됐다. 고정 분량(단락 3개 ×
 * 최소 300자)과 고정 틀('장기적 평가')은 사실이 적은 사건에서 말 바꾸기와 아직 오지 않은 미래를 지어내게 했다.
 *
 * 여기서는 (1) 한 요청에서 갈래를 함께 나누게 하고, (2) 요약은 1~2문장, 분량은 사실 수에 맞추게 하고,
 * (3) 이미 써 둔 본문을 함께 주고, (4) 응답에서 겹치는 문장·오늘 이후 시기의 단락을 걸러 낸다.
 */

import { READABLE_PROSE_RULE } from './readable-prose-rule'

export type NarrativeKind = 'background' | 'narrative' | 'aftermath'

export const NARRATIVE_KINDS: readonly NarrativeKind[] = ['background', 'narrative', 'aftermath']

export const NARRATIVE_KIND_LABEL: Record<NarrativeKind, string> = {
  background: '배경',
  narrative: '전개',
  aftermath: '여파',
}

export interface ComposedSection {
  title: string
  content: string
}

export interface ComposedKind {
  lead: string
  sections: ComposedSection[]
}

export type ComposedDraft = Partial<Record<NarrativeKind, ComposedKind>>

/** 갈래별 단락 수 상한 — 역사 사건의 다국면 심층 서술을 충분히 담을 수 있게 여유를 둔다 */
const MAX_SECTIONS: Record<NarrativeKind, number> = { background: 5, narrative: 6, aftermath: 5 }

/** 끝난 지 이 햇수 안이면 '장기적 파장·역사적 평가'를 쓰지 않는다 */
export const RECENT_EVENT_YEARS = 5

export function normalizeKinds(raw: unknown, isCollection: boolean): NarrativeKind[] {
  const asked = Array.isArray(raw)
    ? raw.filter((item): item is NarrativeKind => NARRATIVE_KINDS.includes(item as NarrativeKind))
    : []
  const kinds = asked.length > 0 ? NARRATIVE_KINDS.filter((kind) => asked.includes(kind)) : [...NARRATIVE_KINDS]
  // 묶음 사건의 전개 자리는 하위 사건이 맡는다
  return isCollection ? kinds.filter((kind) => kind !== 'narrative') : kinds
}

export function composeResponseSchema(kinds: NarrativeKind[]): Record<string, unknown> {
  const sectionSchema = {
    type: 'OBJECT',
    properties: { title: { type: 'STRING' }, content: { type: 'STRING' } },
    required: ['title', 'content'],
  }
  const properties: Record<string, unknown> = {}
  for (const kind of kinds) {
    properties[kind] = {
      type: 'OBJECT',
      properties: {
        ...(kind === 'narrative' ? {} : { lead: { type: 'STRING' } }),
        sections: { type: 'ARRAY', items: sectionSchema },
      },
      required: kind === 'narrative' ? ['sections'] : ['lead', 'sections'],
    }
  }
  return { type: 'OBJECT', properties, required: [...kinds] }
}

export function buildComposeInstruction(params: {
  kinds: NarrativeKind[]
  format: 'prose' | 'outline'
  todayIso: string
  /** 끝난 지 RECENT_EVENT_YEARS 안 — 장기 평가 금지 */
  isRecent: boolean
  /** 이미 본문 단락(eventSections)이 작성되어 있는 갈래 — 이 갈래만 보충 모드로 동작 */
  existingSectionKinds?: ReadonlyArray<NarrativeKind>
}): string {
  const { kinds, format, todayIso, isRecent, existingSectionKinds = [] } = params
  const hasExisting = new Set<NarrativeKind>(existingSectionKinds)

  const kindGuide: Record<NarrativeKind, string> = {
    background: hasExisting.has('background')
      ? `background(배경): 사건 시작 **전**의 일만(사건 당일 이후의 경과·사후 여파 침범 금지). [이미 써 둔 서술]에 없는 빠진 구조적 배경·외교 구도·직전 계기만 1~3개 새 단락으로 깊이 있게 보충하십시오(더 보탤 사실이 없으면 빈 배열).`
      : isRecent
        ? `background(배경): 사건이 시작되기 **전**의 일만(사건 진행 중 경과나 사후 결과는 다른 갈래가 맡으므로 침범 금지). 선행 구조적 원인·당사자 이해관계·직접적 촉발 계기를 2~3개 단락으로 나누어 구체적으로 서술하십시오.`
        : `background(배경): 사건이 시작되기 **전**의 일만(사건 개막 당일 이후의 경과와 종결 후 여파는 각각 전개·여파 갈래가 전담하므로 절대 침범 금지). 반드시 3~4개 단락으로 입체적으로 나누어 서술하십시오 — (1) 장기적·지정학적·구조적 배경(관련 국가·민족·체제의 기원과 군사·정치·경제적 특징), (2) 중기적 세력 변화와 갈등의 누적(선행 전쟁·병합·왕조/정권 변동·동맹 재편의 구체적 연도와 경위), (3) 직접적 도화선과 개막 직전의 위기(국경·법제 분쟁, 제국회의·외교 협상 결렬, 원정·행동 준비 과정 등), 필요 시 (4) 당대 내부 정치·종교·보급/전략적 맥락.`,
    narrative: hasExisting.has('narrative')
      ? `narrative(전개): 사건 기간 **안**에 일어난 일만 시간순으로(발발 이전 배경사·종결 이후 파장 침범 금지). [이미 써 둔 서술]이 다루지 않은 빠진 국면·행동만 1~3개 새 단락으로 깊이 있게 보충하십시오.`
      : `narrative(전개): 사건 개막부터 종결까지의 기간 **안**에 일어난 일만 시간순으로(발발 이전의 먼 배경사나 종결 이후의 장기적 파장은 배경·여파 갈래가 맡으므로 침범 금지). 반드시 3~5개 시간순 국면 단락으로 세분하여 서술하십시오 — 개막·초기 기동과 편성 → 주요 국면 전환·전투/교섭/정치적 결단(중요 국면은 시기별로 분리) → 결정적 분수령과 최종 종결까지 누가·언제·어디서·어떻게 움직였는지 빠짐없이 다루십시오.`,
    aftermath: hasExisting.has('aftermath')
      ? `aftermath(여파): 사건이 끝난 **뒤**의 일만(사건 이전 배경·진행 중 경과 침범 금지). [이미 써 둔 서술]에 없는 후속 처리·재편·파장만 1~3개 새 단락으로 깊이 있게 보충하십시오(더 보탤 사실이 없으면 빈 배열).`
      : isRecent
        ? `aftermath(여파): 사건이 끝난 **뒤** 실제로 일어난 일만. 끝난 지 얼마 안 된 사건이므로 '장기적 파장'·'역사적 평가'·'~로 기록되었다' 같은 단락은 쓰지 마십시오. 아직 일어난 일이 없으면 sections를 비우십시오. 단락 0~2개.`
        : `aftermath(여파): 사건이 끝난 **뒤**의 일만(사건 이전 배경사나 사건 당일의 전개 과정 되풀이 금지). 반드시 3~4개 단락으로 나누어 서술하십시오 — (1) 직후의 사후·전후 처리(강화·조약·영토/행정구획 개편·전리품/배상·핵심 인물 거취), (2) 중기적 정치·외교·군사·제도 지형의 재편(변경 방위 체제·주변 세력권 재편·왕권/정권 변화), (3) 장기적 역사 파장과 사학사적 의의(후속 사건·지역사·국제 질서에 남긴 구조적 영향).`,
  }

  const knowledgeLine = isRecent
    ? '등록된 사건 정보와 오늘 시점까지 검증된 사실만을 바탕으로 구체적으로 서술하고, 아직 일어나지 않은 전망이나 성급한 사후 평가는 쓰지 마십시오.'
    : '등록된 사건 메타데이터를 사실의 정본 기준으로 삼되, 아카이브에 입력된 요약·연결 정보가 간략하더라도 검증된 세계사·한국사·외교사·제도사·군사사 지식과 검색 사료를 총동원하여 당대의 구체적 연월일·지명(도시·강·요새·회의장)·인물(직책·가문·지휘관)·법제/조약·병력/보급·사료 맥락과 인과관계를 전문 역사서·백과사전 본문 수준으로 깊이 있고 치밀하게 서술하십시오. 개설서 요약처럼 2~3문장으로 결과를 퉁치지 마십시오.'

  const leadFormatLine = kinds.some((kind) => kind !== 'narrative')
    ? isRecent
      ? '- lead(배경·여파만): 그 갈래의 핵심 축을 2~3문장(150~260자)으로 짚는 도입 문단. 개별 단락 문장을 미리 복제하지 마십시오.'
      : '- lead(배경·여파만): 그 갈래 전체의 거시적 구조와 핵심 흐름을 3~4문장(250~420자)으로 집약한 개괄 도입 문단. 개별 단락 문장을 그대로 복제하지 말고 갈래 전체를 조망하십시오.'
    : ''

  const contentFormatLine =
    format === 'outline'
      ? '- sections[].content: (1) 단락 전체 맥락을 3~5문장(220~380자)으로 설명한 요약 문단, (2) 이어서 줄마다 "* 항목명: 내용" 형식의 목록 4~6줄(항목명 2~14자 명사구, 내용은 구체적 시점·인물·지명·경위·결과를 담은 2~3문장, 항목당 100~200자). 목록 줄은 반드시 줄 맨 앞 "* "로 시작.'
      : isRecent
        ? '- sections[].content: 검증된 사실 중심의 중립적이고 구체적인 한국어 산문 4~6문장(문단을 나눌 때는 빈 줄 \\n\\n).'
        : '- sections[].content: 교과서식 짧은 요약(2~3문장)을 절대 금지하며, 전문 역사서·심층 백과사전처럼 단락마다 **최소 2~3개 문단(빈 줄 \\n\\n으로 문단 구분), 총 8~14문장, 단락당 600~1,100자 분량**의 밀도 높은 한국어 산문으로 작성하십시오. 공허한 수사 대신 구체적 연월·지명·인물과 직함·회의/전투/교섭의 세부 전개·전략적/제도적 원인과 결과를 낱낱이 풀어 쓰십시오.'

  const lines = [
    '당신은 역사·국가·법제 지식 아카이브 Papyrus의 사건 서술 편찬 어시스턴트입니다. 이 사건의 본문 서술을 갈래별로 나누어 품격 있고 밀도 높은 한국어로 작성합니다.',
    `오늘은 ${todayIso}입니다. 이 날짜 이후의 일, 아직 일어나지 않은 결과·평가는 쓰지 마십시오.`,
    knowledgeLine,
    `[쓸 갈래] ${kinds.map((kind) => kindGuide[kind]).join(' / ')}`,
    '[구성 및 중복 방지 규칙]',
    '1. 하나의 구체적 사실·일화는 가장 알맞은 한 갈래, 한 단락에만 배치하십시오. 배경에 쓴 선행 사건을 전개·여파에서 다시 길게 되풀이하지 말고, 각 갈래가 시간축(사건 전 → 사건 중 → 사건 후)에 따라 서로 다른 구체적 정보를 담게 하십시오.',
    '2. [이미 써 둔 서술]이 있는 갈래에서는 이미 다룬 단락의 주제·일정을 다른 말로 반복하지 말고 빠진 측면만 보충하십시오.',
    '3. [사건 개요]는 사건 전체의 짧은 머리글이므로, 거기 언급된 핵심 사건·인물·결말을 피하지 말고 각 갈래에서 전후 맥락·구체적 일자·배경 경위·파장을 살을 붙여 깊이 있게 풀어 쓰되, 개요 문장을 글자 그대로 베끼지는 마십시오. 갈래 첫 문장을 사건명으로 시작하지 마십시오.',
    '4. 확인되지 않은 허구의 수치·날짜·직접 인용문은 지어내지 말고, 사료상 이견이 있는 연대나 수치는 "~로 전한다"처럼 신중히 표기하십시오.',
    '5. 본문은 영구 저장되는 아카이브 정본 문서이므로 [C1], [C1, C6], [W1], [1] 같은 참고 자료 번호·임시 인용 표기를 문장이나 제목 안에 절대 적지 마십시오.',
    '6. 인물·나라·지명은 [사건 정보]·[등록된 …]에 적힌 한국어 표기를 그대로 쓰십시오. 검색 사료에 다른 외래어 표기(예: 힐데베르트 ↔ 킬데베르트)가 있어도 등록 표기를 따르십시오.',
    '[형식]',
    leadFormatLine,
    '- sections[].title: 핵심 사건·주제를 담은 구체적 소제목. 시기를 알면 끝에 괄호로 표기(예: "도나우강 도하와 기습 (907년 7월 4일)", "노용·수아송 분할 즉위 (768년 10월)"). 오늘 이후 시기는 쓰지 마십시오.',
    contentFormatLine,
    READABLE_PROSE_RULE,
  ]
  return lines.filter(Boolean).join('\n')
}

/**
 * AI가 참고 자료 태그([C5], [C1, C6], [W1])나 웹 검색 각주([1], [1, 3])를 본문 산문에 끼워 넣은 경우 제거한다.
 * 3~4자리 연도 표기([788], [1789])는 건드리지 않는다.
 */
export function stripInlineCitationMarkers(rawText: string): string {
  return rawText
    .replace(
      /[ \t]*\[(?:[CGWL]\d+(?:\s*[,·/–-]\s*[CGWL]?\d+)*)\]/gi,
      '',
    )
    .replace(
      /[ \t]*\[(?:\d{1,2}(?:\s*[,·–-]\s*\d{1,2})*)\](?=\s*[.!?。,;:]|\s*$)/gm,
      '',
    )
    .replace(/[ \t]+([.!?。,;:])/g, '$1')
}

export function parseComposeResponse(text: string, kinds: NarrativeKind[]): ComposedDraft | null {
  let parsed: unknown
  try {
    const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const record = parsed as Record<string, unknown>
  const draft: ComposedDraft = {}
  for (const kind of kinds) {
    const raw = record[kind]
    if (!raw || typeof raw !== 'object') continue
    const rawKind = raw as { lead?: unknown; sections?: unknown }
    const lead =
      kind !== 'narrative' && typeof rawKind.lead === 'string'
        ? stripInlineCitationMarkers(rawKind.lead).trim()
        : ''
    const sections = Array.isArray(rawKind.sections)
      ? rawKind.sections
          .map((item) => {
            const section = (item ?? {}) as { title?: unknown; content?: unknown }
            return {
              title:
                typeof section.title === 'string'
                  ? stripInlineCitationMarkers(section.title).trim()
                  : '',
              content:
                typeof section.content === 'string'
                  ? stripInlineCitationMarkers(section.content).trim()
                  : '',
            }
          })
          .filter((section) => section.title && section.content)
          .slice(0, MAX_SECTIONS[kind])
      : []
    draft[kind] = { lead, sections }
  }
  return Object.keys(draft).length > 0 ? draft : null
}

/** 소제목 괄호 안 시기의 첫 연도(서기). '기원전'이면 음수. 없으면 null */
export function firstYearInTitle(title: string): number | null {
  const paren = /\(([^()]*)\)\s*$/.exec(title)
  if (!paren) return null
  const match = /(기원전\s*)?(\d{3,4})\s*년?/.exec(paren[1])
  if (!match) return null
  const year = Number.parseInt(match[2], 10)
  return match[1] ? -year : year
}

/** 소제목 시기가 올해보다 뒤인 단락 — AI가 지어낸 미래 */
export function dropFutureSections(draft: ComposedDraft, currentYear: number): number {
  let dropped = 0
  for (const kind of NARRATIVE_KINDS) {
    const entry = draft[kind]
    if (!entry) continue
    const kept = entry.sections.filter((section) => {
      const year = firstYearInTitle(section.title)
      return year == null || year <= currentYear
    })
    dropped += entry.sections.length - kept.length
    entry.sections = kept
  }
  return dropped
}

/* ---------- 겹치는 문장 ---------- */

function compact(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]+/gu, '')
}

function trigrams(text: string): Set<string> {
  const flat = compact(text)
  const grams = new Set<string>()
  for (let index = 0; index + 3 <= flat.length; index += 1) grams.add(flat.slice(index, index + 3))
  return grams
}

/** 문장 하나가 비교 글에 얼마나 들어 있나(문장 쪽 기준 포함률) */
function containment(sentenceGrams: Set<string>, pool: Set<string>): number {
  if (sentenceGrams.size === 0) return 0
  let hit = 0
  for (const gram of sentenceGrams) if (pool.has(gram)) hit += 1
  return hit / sentenceGrams.size
}

/** 한 줄을 문장으로 — '다.'·'.'·'?'·'!' 뒤 공백에서 자른다. 목록 줄은 통째로 한 문장 */
export function splitSentences(line: string): string[] {
  if (/^\s*[*\-•]\s+/.test(line)) return [line]
  return line
    .split(/(?<=[.!?。])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

/** 이 길이(공백·문장부호 뺀 글자)보다 짧은 문장은 겹침을 따지지 않는다 — '전투는 끝났다.' 같은 짧은 연결문 */
const MIN_SENTENCE_CHARS = 24
/** 문장 3글자 조각의 이 비율 이상이 이미 나온 글에 있으면 되풀이로 본다 */
export const REPEAT_THRESHOLD = 0.72

export interface RepeatFilterResult {
  removed: number
  /** 지운 문장 앞부분(로그·화면 안내용) */
  samples: string[]
}

/**
 * 갈래 순서(배경 → 전개 → 여파), 갈래 안에서는 단락 → 요약 순서로 읽으며, 앞서 나온 개별 문장이나
 * 이미 써 둔 서술(existingTexts)의 개별 문장과 거의 같은 문장만 골라 뺀다. 비게 된 단락은 지운다.
 *
 * 주의: 예전처럼 앞선 모든 문장의 3-gram을 하나의 집합에 누적하면, 후반 갈래(전개·여파)에서
 * 고유명사·연도·어미 조각이 합집합에 걸려 완전히 새로운 사실을 담은 문장까지 오탐 삭제된다.
 * 따라서 반드시 **문장 대 문장(1:1)** 포함률로만 되풀이 여부를 판정한다.
 */
export function removeRepeatedSentences(
  draft: ComposedDraft,
  existingTexts: string[],
  threshold = REPEAT_THRESHOLD,
): RepeatFilterResult {
  const seenSentences: Array<Set<string>> = []
  for (const rawBlock of existingTexts) {
    for (const rawLine of rawBlock.replace(/\r\n/g, '\n').split('\n')) {
      const cleanedLine = rawLine
        .replace(/^\s*(?:\(요약\)|「[^」]*」)\s*/, '')
        .trim()
      if (!cleanedLine) continue
      for (const existingSentence of splitSentences(cleanedLine)) {
        const sentenceGrams = trigrams(
          existingSentence.replace(/^\s*[*\-•]\s+/, ''),
        )
        if (sentenceGrams.size > 0) seenSentences.push(sentenceGrams)
      }
    }
  }
  const result: RepeatFilterResult = { removed: 0, samples: [] }

  const filterText = (text: string): string => {
    const paragraphs = text.replace(/\r\n/g, '\n').split(/\n{2,}/)
    const keptParagraphs: string[] = []
    for (const paragraph of paragraphs) {
      const keptLines: string[] = []
      for (const line of paragraph.split('\n')) {
        const keptSentences: string[] = []
        for (const sentence of splitSentences(line)) {
          const grams = trigrams(sentence.replace(/^\s*[*\-•]\s+/, ''))
          const long = compact(sentence).length >= MIN_SENTENCE_CHARS
          const isRepeated =
            long &&
            seenSentences.some(
              (priorGrams) => containment(grams, priorGrams) >= threshold,
            )
          if (isRepeated) {
            result.removed += 1
            if (result.samples.length < 5) result.samples.push(sentence.slice(0, 60))
            continue
          }
          keptSentences.push(sentence)
          if (grams.size > 0) seenSentences.push(grams)
        }
        if (keptSentences.length > 0) keptLines.push(keptSentences.join(' '))
      }
      if (keptLines.length > 0) keptParagraphs.push(keptLines.join('\n'))
    }
    return keptParagraphs.join('\n\n').trim()
  }

  for (const kind of NARRATIVE_KINDS) {
    const entry = draft[kind]
    if (!entry) continue
    // 단락을 먼저 — 요약이 단락 문장을 미리 베껴 쓴 경우 요약 쪽 문장을 뺀다
    entry.sections = entry.sections
      .map((section) => ({ ...section, content: filterText(section.content) }))
      .filter((section) => section.content.length > 0)
    entry.lead = entry.lead ? filterText(entry.lead) : ''
  }
  return result
}
