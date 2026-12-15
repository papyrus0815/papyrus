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
 * - 원어 이름의 한자·가나도 비교한다 — '원세개'(한자음)와 등록된 '위안스카이'(원지음)는 한글이 전혀 달라도
 *   袁世凱가 같으면 같은 인물이다. 예전엔 원어 이름에서 라틴 문자만 남겨 비교해 한자만 적힌 인물은 놓쳤다.
 */
import { editDistance, toJamoTokens } from './korean-name-similarity'
import { foldNameSpelling } from './registered-name-spelling'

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

/**
 * 원어 이름의 한자·가나만 이어 붙인 것('Yuan Shikai (袁世凱)' → '袁世凱', '和田 維四郎' → '和田維四郎').
 * 간체·번체는 맞추지 않는다(변환표가 없다) — 华国锋 ↔ 華國鋒은 한글 이름 비교에 맡긴다.
 */
export function extractCjkName(raw: string | null | undefined): string {
  if (!raw) return ''
  return [...raw.normalize('NFC')]
    .filter((char) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(char))
    .join('')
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

  // 1-2) 원어 이름의 한자·가나가 같다 — 한자음·원지음처럼 한글 표기가 갈려도 같은 인물.
  //      동명이인은 위의 시기 검사(생몰이 사건과 안 맞으면 제외)가 거른다
  const mentionCjk = extractCjkName(mention.originalName)
  if (mentionCjk.length >= 2 && mentionCjk === extractCjkName(row.originalName)) {
    return { kind: 'confident', score: 100 + eraBonus }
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

    // 2-2) 외래어 표기 흔들림만 다르다('킬데베르트1세' ↔ '힐데베르트1세', '테우데리히' ↔ '테우데리크')
    if (foldNameSpelling(lookup) === foldNameSpelling(target)) {
      consider({ kind: 'confident', score: 95 + eraBonus })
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
      // 'Yuan Shikai (袁世凱)'처럼 괄호 속 한자 — 한자만 적힌 등록 인물('袁世凱')도 끌어온다
      const cjk = extractCjkName(mention.originalName)
      if (cjk.length >= 2) tokens.add(cjk)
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

export interface EventDatePoint {
  signedYear: number
  month: number | null
  day: number | null
}

export interface PersonRoleContextSnapshot {
  deathPoint: EventDatePoint | null
  deathType: string | null
  tenures?: ReadonlyArray<{
    signedEndYear: number | null
    endReason: string | null
  }>
}

const STEP_DOWN_END_REASONS = new Set([
  'ABDICATION',
  'OVERTHROWN',
  'RESIGNATION',
  'REMOVAL',
])

const SUCCESSION_TITLE_RE = /즉위|대관|취임|옹립|계승|승계|선위|양위/
const DEATH_OR_VIOLENT_EVENT_TITLE_RE =
  /사망|서거|붕어|승하|병사|급사|암살|피살|처형|전사/

function deathRoleFromDeathType(deathType: string | null | undefined): string {
  switch (deathType) {
    case 'ASSASSINATION':
      return '피살'
    case 'EXECUTION':
      return '숙청·처형'
    case 'BATTLE':
      return '전사'
    default:
      return '사망'
  }
}

/** 두 시점이 공통으로 아는 정밀도 범위 안에서 left가 right보다 확실히 앞서는가 */
function isStrictlyBeforeAtSharedPrecision(
  left: EventDatePoint,
  right: EventDatePoint,
): boolean {
  if (left.signedYear !== right.signedYear) {
    return left.signedYear < right.signedYear
  }
  if (left.month == null || right.month == null) return false
  if (left.month !== right.month) {
    return left.month < right.month
  }
  if (left.day == null || right.day == null) return false
  return left.day < right.day
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 요약·제목 문장에서 해당 인물의 사망(붕어·서거·승하·병사 등)이 직접 서술됐는지 검사한다.
 * 다른 주어/소유격('카롤루스 1세는 피핀 3세의 사망 이후…')이 끼어 오탐하지 않도록
 * 이름과 사망 서술어 사이에 다른 주격·보조사·관형격('이/가/은/는/의 ')을 허용하지 않는다.
 */
function hasExplicitDeathClauseForPerson(
  names: ReadonlyArray<string>,
  narrative: string,
): boolean {
  if (!narrative.trim()) return false
  for (const rawName of names) {
    const trimmed = rawName.trim()
    if (trimmed.length < 2) continue
    const namePat = trimmed
      .split(/\s+/)
      .map(escapeRegExp)
      .join('\\s*')
    // 1) '피핀 3세의 사망/서거/붕어/병사' 관형격 구문
    const possessiveRe = new RegExp(
      `${namePat}의\\s*(?:갑작스러운\\s*|급작스러운\\s*)?(?:사망|서거|붕어|승하|병사|급사|죽음)`,
    )
    if (possessiveRe.test(narrative)) return true

    // 2) '피핀 3세가 (768년 생드니에서) 사망/병사…' 주어-서술어 구문
    const subjectClauseRe = new RegExp(
      `${namePat}(?:이|가|은|는)\\s*(?:(?!(?:[가-힣0-9)]+\\s*(?:이|가|은|는|의)\\s))[^.!?;\n]){0,28}?(?:사망|서거|붕어|승하|병사|급사|숨졌|숨지|세상을\\s*떠)`,
    )
    if (subjectClauseRe.test(narrative)) return true
  }
  return false
}

/**
 * AI가 제안한 사건 참여 인물 배역(role)을 사건 성격·날짜·DB 생몰/재임 종료 사유·본문 맥락으로 교정한다.
 *
 * 대표 사례: '카롤루스 1세 즉위'(768-10-09)에서 선왕 피핀 3세(768-09-24 사망)는 이미 사망하여
 * 승계의 원인이 된 인물인데도 모델이 평생 신분만 보고 '국가원수'로 적는 경우 → '사망'으로 교정한다.
 */
const ALREADY_MARKED_DEATH_OR_STEP_DOWN_RE =
  /사망|서거|붕어|승하|병사|급사|죽음|피살|암살|처형|숙청|전사|퇴위|양위|폐위|실각|사임|선위/
const GENERIC_HEAD_OF_STATE_ROLE_RE =
  /^(?:[가-힣A-Za-z0-9·\s]{0,18}\s)?(?:국가원수|국왕|황제|군주|대통령|총리|칸|칼리프|공작|대공|선왕)$/

export function refineEventPersonRole(params: {
  rawRole: string | null
  isPowerHolder: boolean
  mentionName: string
  matchedDisplayName?: string | null
  eventTitle: string
  eventDescription: string
  eventType: string | null
  eventStart: EventDatePoint | null
  eventEnd: EventDatePoint | null
  personSnapshot?: PersonRoleContextSnapshot | null
}): string | null {
  const {
    rawRole,
    isPowerHolder,
    mentionName,
    matchedDisplayName,
    eventTitle,
    eventDescription,
    eventType,
    eventStart,
    eventEnd,
    personSnapshot,
  } = params

  const isSuccessionEvent =
    eventType === 'POWER_CHANGE' || SUCCESSION_TITLE_RE.test(eventTitle)

  // 즉위·취임 당사자(isPowerHolder)에게 '국가원수'나 빈 값이 오면 폼 미리보기에서도 '취임·즉위'로 맞춘다
  if (isPowerHolder) {
    if (isSuccessionEvent && (rawRole === '국가원수' || rawRole === null)) {
      return '취임·즉위'
    }
    return rawRole
  }

  // 이미 사망·피살·전사·퇴위 등이 배역 구절에 명시되어 있으면 구체적 구절을 그대로 존중한다
  if (rawRole && ALREADY_MARKED_DEATH_OR_STEP_DOWN_RE.test(rawRole)) {
    return rawRole
  }

  const isGenericHeadRole =
    rawRole === '국가원수' ||
    (isSuccessionEvent &&
      rawRole !== null &&
      GENERIC_HEAD_OF_STATE_ROLE_RE.test(rawRole.trim()))

  // 이미 구체적 배역 구절이 적혀 있고 단순 국가원수·군주 직함이 아니면 그대로 존중한다
  if (!isGenericHeadRole && rawRole !== null) {
    return rawRole
  }

  const formatCorrectedPredecessorRole = (baseOutcome: string): string => {
    if (!rawRole || rawRole === '국가원수') return baseOutcome
    return `${rawRole.trim()} · ${baseOutcome}`
  }

  const deathPoint = personSnapshot?.deathPoint ?? null
  const effectiveEnd = eventEnd ?? eventStart
  const hasStepDownTenureInEventYear = Boolean(
    eventStart &&
      personSnapshot?.tenures?.some(
        (tenure) =>
          tenure.signedEndYear != null &&
          (tenure.signedEndYear === eventStart.signedYear ||
            tenure.signedEndYear === eventStart.signedYear - 1) &&
          tenure.endReason != null &&
          STEP_DOWN_END_REASONS.has(tenure.endReason),
      ),
  )

  if (deathPoint && eventStart) {
    // 1) 사건 시작 시점에 이미 사망한 인물(직전 2년 이내 사망한 선왕·전임자 등)은 현직 '국가원수'일 수 없다
    if (
      (isGenericHeadRole || isSuccessionEvent) &&
      isStrictlyBeforeAtSharedPrecision(deathPoint, eventStart) &&
      eventStart.signedYear - deathPoint.signedYear <= 2
    ) {
      return formatCorrectedPredecessorRole(
        deathRoleFromDeathType(personSnapshot?.deathType),
      )
    }

    const diedAfterEventEnd =
      effectiveEnd != null &&
      isStrictlyBeforeAtSharedPrecision(effectiveEnd, deathPoint)

    // 2) 즉위·취임·권력 교체 사건과 같은 해(그리고 사건 종료 이후가 아닌 시점)에 사망한 비집권 전임자
    if (
      isSuccessionEvent &&
      deathPoint.signedYear === eventStart.signedYear &&
      !diedAfterEventEnd &&
      !hasStepDownTenureInEventYear
    ) {
      return formatCorrectedPredecessorRole(
        deathRoleFromDeathType(personSnapshot?.deathType),
      )
    }

    // 3) 단일 일자 사망·암살·처형·전투 사건 당일에 정확히 사망한 인물
    if (
      eventEnd == null &&
      deathPoint.signedYear === eventStart.signedYear &&
      deathPoint.month != null &&
      deathPoint.month === eventStart.month &&
      deathPoint.day != null &&
      deathPoint.day === eventStart.day &&
      (eventType === 'ATTACK' ||
        eventType === 'BATTLE' ||
        eventType === 'JUSTICE' ||
        DEATH_OR_VIOLENT_EVENT_TITLE_RE.test(eventTitle))
    ) {
      return formatCorrectedPredecessorRole(
        deathRoleFromDeathType(personSnapshot?.deathType),
      )
    }
  }

  // 4) 즉위·권력 교체 사건에서 사망이 아니라 양위·퇴위·폐위·사임으로 물러난 전임자
  if (isSuccessionEvent && hasStepDownTenureInEventYear && isGenericHeadRole) {
    return formatCorrectedPredecessorRole('퇴위·실각')
  }

  // 5) 미등록 인물이거나 DB 사망일이 비어 있어도, 즉위·사망 사건 본문에 해당 인물의 사망이 명시된 경우
  if (
    isGenericHeadRole &&
    (isSuccessionEvent || /사망|서거|붕어|승하|병사/.test(eventTitle))
  ) {
    const candidateNames = [mentionName, matchedDisplayName ?? ''].filter(
      Boolean,
    )
    if (
      hasExplicitDeathClauseForPerson(
        candidateNames,
        `${eventTitle}. ${eventDescription}`,
      )
    ) {
      return formatCorrectedPredecessorRole('사망')
    }
  }

  return rawRole
}

