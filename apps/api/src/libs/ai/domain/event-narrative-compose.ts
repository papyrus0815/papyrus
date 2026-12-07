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

/** 갈래별 단락 수 상한 — 사실이 적으면 더 적게(0도 된다) */
const MAX_SECTIONS: Record<NarrativeKind, number> = { background: 3, narrative: 4, aftermath: 3 }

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
}): string {
  const { kinds, format, todayIso, isRecent } = params
  const kindGuide: Record<NarrativeKind, string> = {
    background: `background(배경): 사건이 시작되기 **전**의 일만. 구조적 원인·이해관계·직접적 계기. 단락 0~${MAX_SECTIONS.background}개.`,
    narrative: `narrative(전개): 사건 기간 **안**에 일어난 일만, 시간순. 누가·언제·어디서·무엇을. 단락 1~${MAX_SECTIONS.narrative}개.`,
    aftermath: isRecent
      ? `aftermath(여파): 사건이 끝난 **뒤** 실제로 일어난 일만. 끝난 지 얼마 안 된 사건이므로 '장기적 파장'·'역사적 평가'·'~로 기록되었다' 같은 단락은 쓰지 마십시오. 아직 일어난 일이 없으면 sections를 비우십시오. 단락 0~2개.`
      : `aftermath(여파): 사건이 끝난 **뒤**의 일만. 직후의 처리·조약, 이어진 재편, (확실한 경우만) 장기적 영향. 단락 0~${MAX_SECTIONS.aftermath}개.`,
  }
  const lines = [
    '당신은 역사·국가·법제 지식 아카이브 Papyrus의 사건 서술 편집자입니다. 이 사건의 서술을 갈래별로 나눠 한국어로 씁니다.',
    `오늘은 ${todayIso}입니다. 이 날짜 이후의 일, 아직 일어나지 않은 결과·평가는 쓰지 마십시오.`,
    `[쓸 갈래] ${kinds.map((kind) => kindGuide[kind]).join(' / ')}`,
    '[나누기 규칙 — 가장 중요]',
    '1. 하나의 사실은 한 갈래, 한 단락에만 쓰십시오. 배경에 쓴 사실을 전개·여파에서 다시 설명하지 말고, 단락끼리도 같은 사실을 되풀이하지 마십시오.',
    '2. [이미 써 둔 서술]이 다룬 주제(같은 일정·합의·인물의 행동)는 다른 말로도 다시 쓰지 마십시오. 그 갈래에는 빠진 사실만 새 단락으로 쓰고, 빠진 사실이 없으면 sections를 빈 배열로 두십시오(lead도 이미 있으면 빈 문자열).',
    '3. [사건 개요]의 문장을 되풀이하거나 바꿔 말하지 마십시오. 갈래 첫 문장을 사건명으로 시작하지 마십시오.',
    '4. 분량은 근거 있는 사실의 수에 맞추십시오. 사실이 적으면 단락을 적게, 짧게 쓰십시오. 빈칸을 채우려고 같은 내용을 다른 말로 반복하거나 일반론("~의 중요성을 보여 준다", "~의 전환점이 되었다")을 덧붙이지 마십시오.',
    '5. 확인되지 않은 수치·날짜·발언은 쓰지 마십시오.',
    '[형식]',
    kinds.some((kind) => kind !== 'narrative')
      ? '- lead(배경·여파만): 그 갈래를 한두 문장(160자 이내)으로 잇는 도입. 단락 내용을 미리 요약하지 말고 핵심 축만 짚으십시오.'
      : '',
    '- sections[].title: 핵심을 담은 소제목. 시기를 알면 끝에 괄호로(예: "도나우강 도하 (907년 7월 4일)"). 오늘 이후 시기는 쓰지 마십시오.',
    format === 'outline'
      ? '- sections[].content: (1) 핵심 요약 1~2문장 문단, (2) 이어서 줄마다 "* 항목명: 내용" 목록 2~5줄(항목명 2~12자 명사구, 내용은 구체적 사실 1문장). 목록 줄은 줄 맨 앞 "* "로 시작.'
      : '- sections[].content: 백과사전처럼 중립적인 산문 2~5문장. 문단을 나눌 때는 빈 줄(\\n\\n).',
  ]
  return lines.filter(Boolean).join('\n')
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
    const lead = kind !== 'narrative' && typeof rawKind.lead === 'string' ? rawKind.lead.trim() : ''
    const sections = Array.isArray(rawKind.sections)
      ? rawKind.sections
          .map((item) => {
            const section = (item ?? {}) as { title?: unknown; content?: unknown }
            return {
              title: typeof section.title === 'string' ? section.title.trim() : '',
              content: typeof section.content === 'string' ? section.content.trim() : '',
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
 * 갈래 순서(배경 → 전개 → 여파), 갈래 안에서는 단락 → 요약 순서로 읽으며, 앞서 나온 글이나
 * 이미 써 둔 서술(existingTexts)에 거의 다 들어 있는 문장을 뺀다. 비게 된 단락은 지운다.
 */
export function removeRepeatedSentences(
  draft: ComposedDraft,
  existingTexts: string[],
  threshold = REPEAT_THRESHOLD,
): RepeatFilterResult {
  const seen = new Set<string>()
  for (const text of existingTexts) for (const gram of trigrams(text)) seen.add(gram)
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
          if (long && containment(grams, seen) >= threshold) {
            result.removed += 1
            if (result.samples.length < 5) result.samples.push(sentence.slice(0, 60))
            continue
          }
          keptSentences.push(sentence)
          for (const gram of grams) seen.add(gram)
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
