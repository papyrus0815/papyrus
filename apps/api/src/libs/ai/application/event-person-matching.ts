/**
 * 사건 등록 도우미 — AI가 든 핵심 인물 이름을 이미 등록된 인물과 맞춘다.
 *
 * 예전엔 공백·괄호만 지운 이름이 통째로 같거나 한쪽에 다 들어 있을 때만 같은 인물로 봤다.
 * 그래서 AI의 '스피티흐네 1세'가 등록된 '스피티흐네프 1세'(표기 흔들림)나
 * 성 '프르셰미슬' + 이름 '스피티흐네'(서수 '1세' 때문에 포함 관계가 깨짐)와 이어지지 않아
 * 같은 인물을 또 등록하라고 권했다.
 *
 * 지금은
 * - 서수('1세', 'I.')를 떼어 핵심 이름끼리, 성이 있어도 이름만으로, 별칭·재위 왕호·원어 이름으로도 비교하고
 * - 서수가 서로 다르면(프리드리히 1세 ↔ 2세) 어떤 경우에도 잇지 않으며
 * - 확실한 것(confident)만 자동으로 잇고, 표기만 비슷한 것(possible)은 사용자에게 '이미 등록된 인물일 수 있음'으로 보인다.
 */
import { editDistance, toJamoTokens } from './korean-name-similarity'

export interface EventPersonMatchRow {
  name: string
  middleName: string | null
  surname: string | null
  originalName: string | null
  nameDisplayOrder: string | null
  nicknames: string[]
  regnalNames: string[]
  /** 부호 있는 연도(기원전 음수) — 모르면 null. 생몰을 모르면 활동 시기 */
  birthYear: number | null
  deathYear: number | null
}

export interface EventPersonMention {
  name: string
  /** AI가 준 원어(라틴 문자) 이름 — 예: 'Spytihněv I' */
  originalName?: string | null
}

export type EventPersonMatchVerdict =
  | { kind: 'confident'; score: number }
  | { kind: 'possible'; score: number }
  | null

const ROMAN_VALUES = new Map<string, number>([
  ['i', 1],
  ['v', 5],
  ['x', 10],
  ['l', 50],
  ['c', 100],
  ['d', 500],
  ['m', 1000],
])

const ROMAN_PATTERN = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/

function romanToNumber(roman: string): number | null {
  let total = 0
  for (let index = 0; index < roman.length; index += 1) {
    const current = ROMAN_VALUES.get(roman[index])
    const next = ROMAN_VALUES.get(roman[index + 1]) ?? 0
    if (!current) return null
    total += current < next ? -current : current
  }
  return total > 0 ? total : null
}

export function normalizePersonLookupName(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/[()（）·\-.,]/g, '')
    .toLowerCase()
}

/** 한글 이름 → 핵심 이름 + 서수 ('스피티흐네프1세' → { core: '스피티흐네프', ordinal: 1 }) */
export function splitKoreanOrdinal(normalized: string): {
  core: string
  ordinal: number | null
} {
  const match = /^(.+?)제?(\d{1,3})세$/.exec(normalized)
  if (!match) return { core: normalized, ordinal: null }
  return { core: match[1], ordinal: Number.parseInt(match[2], 10) }
}

/** 원어 이름 → 발음 기호를 뗀 핵심 이름 + 서수 ('Spytihněv I.' → { core: 'spytihnev', ordinal: 1 }) */
export function splitLatinOrdinal(raw: string): {
  core: string
  ordinal: number | null
} {
  const plain = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
  // 로마 숫자 서수는 대문자로만 쓴다 — 'Wang Li'의 Li를 51세로 읽지 않게 대소문자를 본 뒤에 낮춘다
  const match = /^(.+?)\s+([IVXLCDM]+|\d{1,3})$/.exec(plain)
  const isOrdinal =
    match != null && (/^\d+$/.test(match[2]) || ROMAN_PATTERN.test(match[2]))
  const core = (isOrdinal && match ? match[1] : plain)
    .replace(/\s+/g, '')
    .toLowerCase()
  if (!isOrdinal || !match) return { core, ordinal: null }
  const ordinal = /^\d+$/.test(match[2])
    ? Number.parseInt(match[2], 10)
    : romanToNumber(match[2].toLowerCase())
  return { core, ordinal }
}

function hangulLength(text: string): number {
  return [...text].filter((char) => /[가-힣]/.test(char)).length
}

export interface PersonLookupName {
  norm: string
  /**
   * 성이 있는 인물을 이름만으로 부른 것('프르셰미슬 스피티흐네' → '스피티흐네').
   * 성이 왕조 이름일 땐 이것으로만 찾히지만, '빌헬름 2세'가 '빌헬름 카이텔'에 붙는 것도 이것이라
   * 이걸로 맞은 인물은 자동으로 잇지 않고 사용자에게 묻는다.
   */
  givenOnly: boolean
}

/** 등록된 인물을 부를 수 있는 한글 이름들(정규화됨) */
export function personLookupNames(
  row: EventPersonMatchRow,
): PersonLookupName[] {
  const westernFull = [row.name, row.middleName, row.surname]
    .filter(Boolean)
    .join(' ')
  const koreanFull = `${row.surname ?? ''}${row.name}`
  const strong = [
    koreanFull,
    westernFull,
    `${row.name} ${row.surname ?? ''}`,
    !row.surname ? row.name : '',
    ...row.nicknames,
    ...row.regnalNames,
  ]
  const weak = row.surname
    ? [row.name, row.middleName ? `${row.name} ${row.middleName}` : '']
    : []
  const result = new Map<string, PersonLookupName>()
  for (const [list, givenOnly] of [
    [strong, false],
    [weak, true],
  ] as const) {
    for (const raw of list) {
      const norm = normalizePersonLookupName(raw)
      if (norm.length < 2 || result.has(norm)) continue
      result.set(norm, { norm, givenOnly })
    }
  }
  return [...result.values()]
}

function ordinalsConflict(left: number | null, right: number | null): boolean {
  return left != null && right != null && left !== right
}

/**
 * 한 인물 언급과 등록된 인물 한 명을 비교한다.
 * signedEventYear가 있으면 생몰(활동) 시기가 사건과 맞지 않는 인물은 아예 제외한다.
 */
export function matchEventPersonCandidate(
  mention: EventPersonMention,
  row: EventPersonMatchRow,
  signedEventYear: number | null,
): EventPersonMatchVerdict {
  const target = normalizePersonLookupName(mention.name)
  if (target.length < 2) return null

  let eraBonus = 0
  let eraConfirmed = false
  if (signedEventYear != null) {
    const eventYear = signedEventYear
    if (row.birthYear != null && row.birthYear > eventYear + 2) return null
    if (row.deathYear != null && row.deathYear < eventYear - 25) return null
    if (
      (row.birthYear != null && eventYear >= row.birthYear) ||
      (row.deathYear != null && eventYear <= row.deathYear)
    ) {
      eraBonus = 25
    }
    // 저장 시각대 탓에 연도가 하루 당겨져(875-01-01 → 874-12-31) 읽히는 경우가 있어 1년 여유를 둔다
    eraConfirmed =
      row.birthYear != null &&
      row.deathYear != null &&
      eventYear >= row.birthYear - 1 &&
      eventYear <= row.deathYear + 1
  }

  const targetSplit = splitKoreanOrdinal(target)
  const lookupNames = personLookupNames(row)

  // 1) 원어 이름 — 가장 확실한 근거
  if (mention.originalName?.trim() && row.originalName?.trim()) {
    const mentionLatin = splitLatinOrdinal(mention.originalName)
    const rowLatin = splitLatinOrdinal(row.originalName)
    if (mentionLatin.core.length >= 3 && mentionLatin.core === rowLatin.core) {
      if (ordinalsConflict(mentionLatin.ordinal, rowLatin.ordinal)) return null
      return { kind: 'confident', score: 100 + eraBonus }
    }
  }

  let best: EventPersonMatchVerdict = null
  const consider = (verdict: NonNullable<EventPersonMatchVerdict>) => {
    if (
      !best ||
      (verdict.kind === 'confident' && best.kind === 'possible') ||
      (verdict.kind === best.kind && verdict.score > best.score)
    ) {
      best = verdict
    }
  }

  for (const { norm: lookup, givenOnly } of lookupNames) {
    const lookupSplit = splitKoreanOrdinal(lookup)
    if (ordinalsConflict(targetSplit.ordinal, lookupSplit.ordinal)) continue

    if (givenOnly) {
      // 이름만으로는 확신하지 않는다 — 같거나(서수만 다른 것 포함) 표기가 비슷하면 '이미 등록된 인물일 수 있음'
      const sameCore =
        lookup === target ||
        (targetSplit.core.length >= 2 && targetSplit.core === lookupSplit.core)
      const nearCore =
        !sameCore &&
        hangulLength(targetSplit.core) >= 4 &&
        hangulLength(lookupSplit.core) >= 4 &&
        editDistance(
          toJamoTokens(targetSplit.core),
          toJamoTokens(lookupSplit.core),
        ) <= 2
      if (sameCore || nearCore) {
        consider({
          kind: 'possible',
          score: (sameCore ? 55 : 45) + eraBonus,
        })
      }
      continue
    }

    // 2) 이름 그대로 같다
    if (lookup === target) {
      consider({ kind: 'confident', score: 100 + eraBonus })
      continue
    }

    // 3) 한쪽 이름이 다른 쪽에 통째로 들어 있다(성·칭호가 덧붙은 경우)
    if (
      target.length >= 3 &&
      lookup.length >= 3 &&
      (lookup.includes(target) || target.includes(lookup))
    ) {
      consider({ kind: 'confident', score: 70 + eraBonus })
      continue
    }

    // 4) 서수를 뗀 핵심 이름이 같다 — 서수가 한쪽에만 있으면 시기가 맞을 때만 확신
    const bothOrdinals =
      targetSplit.ordinal != null && lookupSplit.ordinal != null
    if (targetSplit.core.length >= 2 && targetSplit.core === lookupSplit.core) {
      if (bothOrdinals || eraConfirmed) {
        consider({ kind: 'confident', score: 80 + eraBonus })
      } else {
        consider({ kind: 'possible', score: 60 + eraBonus })
      }
      continue
    }

    // 5) 핵심 이름의 외래어 표기만 조금 다르다('스피티흐네' ↔ '스피티흐네프')
    if (
      hangulLength(targetSplit.core) >= 4 &&
      hangulLength(lookupSplit.core) >= 4
    ) {
      const distance = editDistance(
        toJamoTokens(targetSplit.core),
        toJamoTokens(lookupSplit.core),
      )
      if (distance <= 2) {
        // 같은 서수 + 사건 시기에 살아 있던 인물이면 같은 사람으로 본다. 그 밖엔 사용자에게 묻는다
        if (bothOrdinals && eraConfirmed) {
          consider({ kind: 'confident', score: 75 + eraBonus - distance })
        } else {
          consider({ kind: 'possible', score: 50 + eraBonus - distance })
        }
      }
    }
  }

  return best
}

/**
 * DB에서 후보를 넓게 끌어올 검색어 — 서수를 떼고, 표기 흔들림에 대비해 앞·뒤 한 글자씩 뺀 조각도 넣는다.
 * ('스피티흐네프 1세' → '스피티흐네프', '스피티흐네', '피티흐네프')
 */
export function personSearchTokens(mentions: EventPersonMention[]): string[] {
  const tokens = new Set<string>()
  for (const mention of mentions) {
    const parts = mention.name
      .replace(/[()[\]「」『』·,.:]/g, ' ')
      .split(/\s+/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 2 && !/^제?\d+세$/.test(part))
    for (const part of parts) {
      const { core } = splitKoreanOrdinal(part)
      if (core.length < 2) continue
      tokens.add(core)
      if (/^[가-힣]{3,}$/.test(core)) {
        tokens.add(core.slice(1))
        if (core.length >= 4) tokens.add(core.slice(0, -1))
      }
    }
    if (mention.originalName?.trim()) {
      const { core } = splitLatinOrdinal(mention.originalName)
      if (core.length >= 3) tokens.add(core)
      const firstWord = mention.originalName.trim().split(/\s+/)[0]
      if (firstWord && firstWord.length >= 3) tokens.add(firstWord)
    }
  }
  return [...tokens].slice(0, 40)
}

/** '875–915', '기원전 63–14' 같은 생몰 표시. 모르면 null */
export function formatLifeLabel(
  birthYear: number | null,
  deathYear: number | null,
): string | null {
  if (birthYear == null && deathYear == null) return null
  const format = (year: number | null) =>
    year == null ? '?' : year < 0 ? `기원전 ${-year}` : String(year)
  return `${format(birthYear)}–${format(deathYear)}`
}
