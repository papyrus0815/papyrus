/**
 * 사건 등록 · 빈 칸 채우기 AI — 군부대·사령부(MilitaryUnit) 정본 분류 및 매칭.
 *
 * 설계 원칙:
 * 1. 정규군 군종·사령부·함대·집단군·전선군·군단·사단(예: 루프트바페, 흑해 함대, 중부집단군, 제6군, 삼도수군통제영)은
 *    조직(Organization)이 아니라 MilitaryUnit 정본에 속한다.
 * 2. AI가 설령 organizations 배열에 정규 군부대를 잘못 넣더라도 DB 조직/정당에 없는 항목이면 여기서 구출해
 *    militaryUnits 파이프라인으로 넘긴다(동맹·국제기구·준군사조직·시민단체는 그대로 조직에 남긴다).
 * 3. MilitaryUnit.name 정본 규칙('나라 이름 없이')에 맞춰 '소련 흑해 함대' → 소속 '소련(소비에트 연방)' + 부대명 '흑해 함대'로
 *    정규화하되, DB 매칭 시에는 원문과 접두어 제거본을 모두 비교하고 소속 국가 충돌('대한민국 제1사단' ↔ '나치 독일 제1사단')을 막는다.
 */
import type {
  AssistMilitaryBranch,
  AssistMilitaryUnitType,
  AssistSideUnitRole,
  EventFormAssistMilitaryUnitDto,
  EventFormAssistParticipantDto,
  EventFormAssistPossibleMilitaryUnitMatchDto,
  EventFormAssistSideSlot,
  EventFormAssistUnmatchedMilitaryUnitDto,
} from '../domain/ai.types'
import {
  COUNTRY_SYNONYM_FALLBACKS,
  clipToSentence,
  normalizeLookupName,
} from './ai-form-assist.shared'
import {
  looseEnglishPolityDistance,
  looseEntityNameDistance,
  normalizeEnglishPolityName,
} from './entity-name-matching'

export const VALID_MILITARY_UNIT_TYPES = new Set<AssistMilitaryUnitType>([
  'SUPREME_COMMAND',
  'GENERAL_STAFF',
  'SERVICE_HQ',
  'THEATER',
  'ARMY_GROUP',
  'FRONT',
  'MILITARY_DISTRICT',
  'FIELD_ARMY',
  'CORPS',
  'DIVISION',
  'BRIGADE',
  'REGIMENT',
  'BATTALION',
  'COMPANY',
  'PLATOON',
  'SQUAD',
  'FLEET',
  'SQUADRON',
  'AIR_FLEET',
  'AIR_CORPS',
  'WING',
  'SPECIAL_FORCES',
  'DETACHMENT',
  'OTHER',
])

export const VALID_MILITARY_BRANCHES = new Set<AssistMilitaryBranch>([
  'ARMY',
  'NAVY',
  'AIR_FORCE',
  'MARINE_CORPS',
  'COAST_GUARD',
  'SPACE_FORCE',
  'JOINT',
  'OTHER',
])

export const VALID_SIDE_UNIT_ROLES = new Set<AssistSideUnitRole>([
  'MAIN_EFFORT',
  'SUPPORTING',
  'RESERVE',
  'DEFENSE',
  'OTHER',
])

export interface RawAssistMilitaryUnitInput {
  name?: unknown
  originalName?: unknown
  abbreviation?: unknown
  countryName?: unknown
  unitType?: unknown
  branch?: unknown
  role?: unknown
  note?: unknown
  side?: unknown
}

export interface MilitaryUnitDbRow {
  id: string
  name: string
  nameLocal: string | null
  nameEn: string | null
  abbreviation: string | null
  nickname: string | null
  unitType: string | null
  branch: string | null
  countryId: string | null
  historicalCountryId: string | null
  country: { name: string } | null
  historicalCountry: { name: string } | null
}

export interface PolityRefModernRow {
  id: string
  name: string
  fullName: string | null
  localName: string | null
}

export interface PolityRefHistoricalRow {
  id: string
  name: string
  enName: string | null
  startEra: string | null
  startYear: number | null
  endEra: string | null
  endYear: number | null
}

/**
 * 조직(Organization) 도메인에 머물러야 하는 예외 패턴:
 * - 군사동맹·국제기구(NATO, 바르샤바 조약기구, 삼국동맹 등)
 * - 준군사조직·정당 외곽·민간·종교 결사(자유군단, 국제여단, 돌격대 SA, 검은 셔츠단, 구세군, 적십자, 기사단, 청년단 등)
 * - 사관학교·군관학교(OrganizationType.MILITARY_ACADEMY)
 * - 정당·기업
 */
const NON_MILITARY_UNIT_ORG_PATTERN =
  /군사\s*동맹|삼국\s*동맹|신성\s*동맹|북대서양|바르샤바\s*조약|조약\s*기구|국제\s*기구|국제\s*연맹|유엔|\b(UN|NATO|SEATO|CENTO|EU|WTO)\b|자유\s*군단|국제\s*여단|구세군|돌격대|검은\s*셔츠단|홍위병|유겐트|콤소몰|청년단|적십자|기사단|사관학교|군관학교|동인도\s*회사|주식회사|유한회사|\b(Inc|Corp|Corporation|Company|Ltd|PLC|AG|GmbH)\b/i

/** 고유명사로 불리는 대표 정규 군종·최고사령부·역사 군영 */
const KNOWN_MILITARY_PROPER_NOUN_PATTERN =
  /루프트바페|크릭스마리네|베어마흐트|라이히스베어|분데스베어|국방군|붉은\s*군대|노농\s*적군|왕립\s*(공군|해군|육군|해병대)|합동참모본부|총참모부|참모본부|최고사령부|대본영|스타프카|삼도수군통제영|통제영|훈련도감|어영청|금위영|총융청|수어청|\b(Luftwaffe|Kriegsmarine|Wehrmacht|Reichswehr|Bundeswehr|RAF|USAAF|USAF|USN|IJN|IJA|RKKA|OKW|OKH|OKL|OKM|OHL|STAVKA|SHAEF)\b/i

/** 정규 군사 편제·제대 접미어 */
const MILITARY_ECHELON_SUFFIX_PATTERN =
  /(집단군|전선군|방면군|야전군|기갑군|기갑집단|군관구|진수부|항공함대|연합함대|기동함대|대양함대|함대|해군전대|비행전대|비행단|항공군단|비행군단|기갑군단|보병군단|군수사령부|방공군|전략공군사령부|최고사령부|총사령부|방면사령부|전구사령부|사령부|(육|해|공)군본부|보병사단|기갑사단|기계화사단|차량화사단|공수사단|공정사단|해병사단|기병사단|산악사단|근위사단|사단|여단|연대|대대)$/

/** '제6군', '제1기갑군', '제8항공군단', '제3함대' 같은 서수 편제 */
const NUMBERED_FORMATION_PATTERN =
  /제\s*\d+\s*(집단군|전선군|방면군|야전군|기갑군|기갑집단|근위군|충격군|군|군단|사단|여단|연대|대대|함대|항공함대|항공군단|비행단|전대)/

/** '독일 공군', '소련 해군', '미국 육군', '조선 수군'처럼 앞에 나라·수식어가 붙은 정규 군종 */
const PREFIXED_SERVICE_BRANCH_PATTERN =
  /.{2,}\s*(육군|해군|공군|해병대|수군|방공군)$/

/** 고유명사만으로 소속 국가 권역을 보강 추론하기 위한 힌트 */
const PROPER_NOUN_COUNTRY_HINTS: ReadonlyArray<{
  pattern: RegExp
  countryHints: string[]
}> = [
  {
    pattern: /루프트바페|크릭스마리네|베어마흐트|\b(Luftwaffe|Kriegsmarine|Wehrmacht|OKW|OKH|OKL|OKM)\b/i,
    countryHints: ['나치 독일', '독일'],
  },
  {
    pattern: /\bOHL\b|대양함대/i,
    countryHints: ['독일 제국', '독일'],
  },
  {
    pattern: /스타프카|붉은\s*군대|노농\s*적군|\b(STAVKA|RKKA)\b/i,
    countryHints: ['소비에트 연방', '소련'],
  },
  {
    pattern: /삼도수군통제영|훈련도감|어영청|금위영|총융청|수어청/,
    countryHints: ['조선'],
  },
  {
    pattern: /\b(RAF)\b|왕립\s*(공군|해군|육군)/i,
    countryHints: ['대영제국', '영국'],
  },
  {
    pattern: /\b(USAAF|USAF|USN)\b/i,
    countryHints: ['미국'],
  },
  {
    pattern: /대본영|연합함대|\b(IJN|IJA)\b/i,
    countryHints: ['일본 제국', '일본'],
  },
]

/** 흔히 부대명 앞에 붙는 나라 약칭 → 정식 탐색 별칭 */
const COMMON_COUNTRY_PREFIX_ALIASES: ReadonlyArray<{
  prefix: string
  canonicalHint: string
}> = [
  { prefix: '소비에트 사회주의 공화국 연방', canonicalHint: '소비에트 연방' },
  { prefix: '소비에트 연방', canonicalHint: '소비에트 연방' },
  { prefix: '소련군', canonicalHint: '소비에트 연방' },
  { prefix: '소련', canonicalHint: '소비에트 연방' },
  { prefix: '나치 독일', canonicalHint: '나치 독일' },
  { prefix: '독일 제국', canonicalHint: '독일 제국' },
  { prefix: '독일군', canonicalHint: '독일' },
  { prefix: '독일', canonicalHint: '독일' },
  { prefix: '일본 제국', canonicalHint: '일본 제국' },
  { prefix: '일본군', canonicalHint: '일본 제국' },
  { prefix: '일본', canonicalHint: '일본' },
  { prefix: '대영제국', canonicalHint: '대영제국' },
  { prefix: '영국군', canonicalHint: '영국' },
  { prefix: '영국', canonicalHint: '영국' },
  { prefix: '미합중국', canonicalHint: '미국' },
  { prefix: '미군', canonicalHint: '미국' },
  { prefix: '미국', canonicalHint: '미국' },
  { prefix: '프랑스군', canonicalHint: '프랑스' },
  { prefix: '프랑스', canonicalHint: '프랑스' },
  { prefix: '러시아 제국', canonicalHint: '러시아 제국' },
  { prefix: '러시아군', canonicalHint: '러시아' },
  { prefix: '러시아', canonicalHint: '러시아' },
  { prefix: '오스만 제국', canonicalHint: '오스만 제국' },
  { prefix: '오스만', canonicalHint: '오스만 제국' },
  { prefix: '이탈리아 왕국', canonicalHint: '이탈리아 왕국' },
  { prefix: '이탈리아군', canonicalHint: '이탈리아' },
  { prefix: '이탈리아', canonicalHint: '이탈리아' },
  { prefix: '루마니아 왕국', canonicalHint: '루마니아 왕국' },
  { prefix: '루마니아', canonicalHint: '루마니아' },
  { prefix: '조선군', canonicalHint: '조선' },
  { prefix: '조선', canonicalHint: '조선' },
  { prefix: '청나라', canonicalHint: '청나라' },
  { prefix: '명나라', canonicalHint: '명나라' },
  { prefix: '대한민국', canonicalHint: '대한민국' },
  { prefix: '한국군', canonicalHint: '대한민국' },
  { prefix: '북한군', canonicalHint: '조선민주주의인민공화국' },
  { prefix: '북한', canonicalHint: '조선민주주의인민공화국' },
]

/**
 * AI가 organizations 배열에 넣은 이름이 실제로는 정규 군종·사령부·함대·야전부대(MilitaryUnit)인지 판별한다.
 */
export function looksLikeRegularMilitaryUnit(
  rawMention: string,
  rawKind?: unknown,
): boolean {
  const mention = rawMention.trim()
  if (mention.length < 2) return false
  const upperKind = String(rawKind ?? '').trim().toUpperCase()
  if (upperKind === 'POLITICAL_PARTY' || upperKind === 'PARTY' || upperKind === 'COMPANY') {
    return false
  }
  if (/정당|당파|국민당|노동당|공산당|민주당|보수당|자유당|사회당|공화당/.test(mention)) {
    return false
  }
  if (/[^가-힣]?[가-힣]{2,}당$/.test(mention)) {
    return false
  }
  if (NON_MILITARY_UNIT_ORG_PATTERN.test(mention)) {
    return false
  }
  if (KNOWN_MILITARY_PROPER_NOUN_PATTERN.test(mention)) {
    return true
  }
  if (NUMBERED_FORMATION_PATTERN.test(mention)) {
    return true
  }
  if (MILITARY_ECHELON_SUFFIX_PATTERN.test(mention)) {
    return true
  }
  if (PREFIXED_SERVICE_BRANCH_PATTERN.test(mention)) {
    return true
  }
  return false
}

/**
 * 부대명에서 앞머리의 나라 이름을 떼어 정본 부대명('소련 흑해 함대' → '흑해 함대')과 국가 힌트를 분리한다.
 * 단, 떼고 난 나머지가 1글자 이하이거나 '군' 한 글자뿐이면('소련군') 원문을 유지한다.
 */
export function stripLeadingCountryFromUnitName(
  rawName: string,
  participantCountryNames: ReadonlyArray<string> = [],
): { cleanName: string; extractedCountryHint: string | null } {
  const trimmed = rawName.trim().replace(/\s+/g, ' ')
  if (!trimmed) return { cleanName: '', extractedCountryHint: null }

  const dynamicPrefixes = [...participantCountryNames]
    .map((countryName) => countryName.trim())
    .filter((countryName) => countryName.length >= 2)
    .sort((left, right) => right.length - left.length)
    .map((countryName) => ({ prefix: countryName, canonicalHint: countryName }))

  const allCandidates = [...dynamicPrefixes, ...COMMON_COUNTRY_PREFIX_ALIASES]

  for (const candidate of allCandidates) {
    if (!trimmed.startsWith(candidate.prefix)) continue
    const afterPrefix = trimmed.slice(candidate.prefix.length)
    // 공백이나 소유격 '의 '로 분리된 경우만 접두어로 인정 ('독일' vs '독일연방' 오절단 방지)
    const remainderMatch = /^(?:의\s+|\s+)(.+)$/.exec(afterPrefix)
    if (!remainderMatch) continue
    const remainder = remainderMatch[1].trim()
    if (remainder.length >= 2) {
      return {
        cleanName: remainder,
        extractedCountryHint: candidate.canonicalHint,
      }
    }
  }

  return { cleanName: trimmed, extractedCountryHint: null }
}

/**
 * 부대·사령부 이름(및 원어명·약칭)에서 기본 MilitaryUnitType과 MilitaryBranch를 추론한다.
 */
export function inferMilitaryUnitClassification(
  unitName: string,
  originalName?: string | null,
  abbreviation?: string | null,
): {
  unitType: AssistMilitaryUnitType | null
  branch: AssistMilitaryBranch | null
} {
  const combined = [unitName, originalName ?? '', abbreviation ?? '']
    .join(' ')
    .trim()
  if (!combined) return { unitType: null, branch: null }

  if (/루프트바페|\b(Luftwaffe|OKL)\b/i.test(combined)) {
    return { unitType: 'SERVICE_HQ', branch: 'AIR_FORCE' }
  }
  if (/크릭스마리네|\b(Kriegsmarine|OKM)\b/i.test(combined)) {
    return { unitType: 'SERVICE_HQ', branch: 'NAVY' }
  }
  if (/\bOKH\b|육군\s*최고사령부|육군\s*총사령부|육군본부/i.test(combined)) {
    return { unitType: 'SERVICE_HQ', branch: 'ARMY' }
  }
  if (/해군\s*총사령부|해군본부|왕립\s*해군|\b(USN|IJN)\b|삼도수군통제영|통제영/i.test(combined)) {
    return { unitType: 'SERVICE_HQ', branch: 'NAVY' }
  }
  if (/공군\s*총사령부|공군본부|왕립\s*공군|\b(RAF|USAAF|USAF)\b/i.test(combined)) {
    return { unitType: 'SERVICE_HQ', branch: 'AIR_FORCE' }
  }
  if (
    /베어마흐트|국방군|\b(Wehrmacht|OKW|OHL|STAVKA|SHAEF)\b|스타프카|대본영|최고사령부/i.test(
      combined,
    )
  ) {
    return { unitType: 'SUPREME_COMMAND', branch: 'JOINT' }
  }
  if (/합동참모본부|총참모부|참모본부|\bJCS\b/i.test(combined)) {
    return {
      unitType: 'GENERAL_STAFF',
      branch: /육군/.test(combined) ? 'ARMY' : 'JOINT',
    }
  }
  if (/항공함대|\bLuftflotte\b/i.test(combined)) {
    return { unitType: 'AIR_FLEET', branch: 'AIR_FORCE' }
  }
  if (/항공군단|비행군단|\bFliegerkorps\b/i.test(combined)) {
    return { unitType: 'AIR_CORPS', branch: 'AIR_FORCE' }
  }
  if (/비행단|\bWing\b/i.test(combined)) {
    return { unitType: 'WING', branch: 'AIR_FORCE' }
  }
  if (/비행전대/.test(combined)) {
    return { unitType: 'SQUADRON', branch: 'AIR_FORCE' }
  }
  if (/함대|\bFleet\b/i.test(combined)) {
    return { unitType: 'FLEET', branch: 'NAVY' }
  }
  if (/전대|\b(Flotilla|Squadron)\b/i.test(combined)) {
    return { unitType: 'SQUADRON', branch: 'NAVY' }
  }
  if (/집단군|총군|\bArmy\s*Group\b|\bHeeresgruppe\b/i.test(combined)) {
    return { unitType: 'ARMY_GROUP', branch: 'ARMY' }
  }
  if (/전선군|방면군|\bFront\b/i.test(combined)) {
    return { unitType: 'FRONT', branch: 'ARMY' }
  }
  if (/군관구|진수부|\bMilitary\s*District\b/i.test(combined)) {
    return {
      unitType: 'MILITARY_DISTRICT',
      branch: /진수부/.test(combined) ? 'NAVY' : 'ARMY',
    }
  }
  if (/야전군|기갑군|기갑집단|충격군|근위군|제\s*\d+\s*군$|\b(Field\s*Army|Panzer\s*Group|Panzer\s*Army)\b/i.test(combined)) {
    return { unitType: 'FIELD_ARMY', branch: 'ARMY' }
  }
  if (/군단|\bCorps\b/i.test(combined)) {
    return {
      unitType: 'CORPS',
      branch: /해병/.test(combined) ? 'MARINE_CORPS' : 'ARMY',
    }
  }
  if (/사단|\bDivision\b/i.test(combined)) {
    return {
      unitType: 'DIVISION',
      branch: /해병/.test(combined) ? 'MARINE_CORPS' : 'ARMY',
    }
  }
  if (/여단|\bBrigade\b/i.test(combined)) {
    return {
      unitType: 'BRIGADE',
      branch: /해병/.test(combined) ? 'MARINE_CORPS' : 'ARMY',
    }
  }
  if (/연대|\bRegiment\b/i.test(combined)) {
    return {
      unitType: 'REGIMENT',
      branch: /해병/.test(combined) ? 'MARINE_CORPS' : 'ARMY',
    }
  }
  if (/대대|\bBattalion\b/i.test(combined)) {
    return { unitType: 'BATTALION', branch: 'ARMY' }
  }
  if (/특수부대|특전사|코만도|\b(SAS|Special\s*Forces)\b/i.test(combined)) {
    return { unitType: 'SPECIAL_FORCES', branch: 'OTHER' }
  }
  if (/사령부|\bCommand\b/i.test(combined)) {
    const inferredBranch: AssistMilitaryBranch = /공군|항공/.test(combined)
      ? 'AIR_FORCE'
      : /해군|함대/.test(combined)
        ? 'NAVY'
        : /육군/.test(combined)
          ? 'ARMY'
          : 'JOINT'
    return { unitType: 'THEATER', branch: inferredBranch }
  }
  if (/(^|\s)공군$/.test(unitName)) {
    return { unitType: 'SERVICE_HQ', branch: 'AIR_FORCE' }
  }
  if (/(^|\s)(해군|수군)$/.test(unitName)) {
    return { unitType: 'SERVICE_HQ', branch: 'NAVY' }
  }
  if (/(^|\s)해병대$/.test(unitName)) {
    return { unitType: 'SERVICE_HQ', branch: 'MARINE_CORPS' }
  }
  if (/(^|\s)육군$|붉은\s*군대|노농\s*적군|훈련도감|어영청|금위영|총융청|수어청/.test(unitName)) {
    return { unitType: 'SERVICE_HQ', branch: 'ARMY' }
  }
  return { unitType: null, branch: null }
}

function parseSideSlot(rawSide: unknown): EventFormAssistSideSlot | null {
  const sideText = String(rawSide ?? '').trim().toUpperCase()
  return sideText === 'A' ||
    sideText === 'B' ||
    sideText === 'C' ||
    sideText === 'D'
    ? sideText
    : null
}

function parseUnitType(rawType: unknown): AssistMilitaryUnitType | null {
  const upper = String(rawType ?? '').trim().toUpperCase() as AssistMilitaryUnitType
  return VALID_MILITARY_UNIT_TYPES.has(upper) ? upper : null
}

function parseMilitaryBranch(rawBranch: unknown): AssistMilitaryBranch | null {
  const upper = String(rawBranch ?? '').trim().toUpperCase() as AssistMilitaryBranch
  return VALID_MILITARY_BRANCHES.has(upper) ? upper : null
}

function parseSideUnitRole(rawRole: unknown): AssistSideUnitRole | null {
  const upper = String(rawRole ?? '').trim().toUpperCase() as AssistSideUnitRole
  return VALID_SIDE_UNIT_ROLES.has(upper) ? upper : null
}

/** 여러 나라에 똑같이 있을 법한 범용 제대·군종 이름인지('제1사단', '육군본부', '태평양 함대') */
function isGenericMultiCountryUnitName(cleanName: string): boolean {
  const norm = normalizeLookupName(cleanName)
  if (/^제?\d+(집단군|전선군|방면군|야전군|기갑군|군|군단|사단|여단|연대|대대|함대|비행단|전대)/.test(norm)) {
    return true
  }
  if (
    /^(육군|해군|공군|해병대|육군본부|해군본부|공군본부|합동참모본부|총참모부|참모본부|최고사령부|북부집단군|중부집단군|남부집단군|서부전선군|남서전선군|태평양함대|발트함대|북방함대)$/.test(
      norm,
    )
  ) {
    return true
  }
  return false
}

interface ResolvedUnitPolity {
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
}

function resolveUnitPolity(params: {
  countryHints: string[]
  side: EventFormAssistSideSlot | null
  participants: ReadonlyArray<EventFormAssistParticipantDto>
  allModern: ReadonlyArray<PolityRefModernRow>
  allHistorical: ReadonlyArray<PolityRefHistoricalRow>
  signedEventYear: number | null
}): ResolvedUnitPolity {
  const {
    countryHints,
    side,
    participants,
    allModern,
    allHistorical,
    signedEventYear,
  } = params

  const nameOfPolity = (
    countryId: string | null,
    historicalCountryId: string | null,
    fallbackName: string | null,
  ): string | null => {
    if (historicalCountryId) {
      return (
        allHistorical.find((hist) => hist.id === historicalCountryId)?.name ??
        fallbackName
      )
    }
    if (countryId) {
      return (
        allModern.find((mod) => mod.id === countryId)?.name ?? fallbackName
      )
    }
    return fallbackName
  }

  for (const rawHint of countryHints) {
    const trimmedHint = rawHint.trim()
    if (!trimmedHint) continue
    const norm = normalizeLookupName(trimmedHint)
    const searchNorms = [norm, ...(COUNTRY_SYNONYM_FALLBACKS[norm] ?? [])]

    // 1) 이미 사건에 매칭된 참여국 중에서 먼저 찾는다 (시대·맥락이 가장 정확함)
    const matchedParticipant = participants.find((part) => {
      if (!part.matchedCountryId && !part.matchedHistoricalCountryId) {
        return false
      }
      const partLabel =
        nameOfPolity(
          part.matchedCountryId,
          part.matchedHistoricalCountryId,
          part.name,
        ) ?? part.name
      const partNorm = normalizeLookupName(partLabel)
      const rawPartNorm = normalizeLookupName(part.name)
      return searchNorms.some(
        (term) =>
          term.length >= 2 &&
          (partNorm === term ||
            rawPartNorm === term ||
            partNorm.includes(term) ||
            term.includes(partNorm)),
      )
    })
    if (matchedParticipant) {
      return {
        countryId: matchedParticipant.matchedCountryId,
        historicalCountryId: matchedParticipant.matchedHistoricalCountryId,
        countryName: nameOfPolity(
          matchedParticipant.matchedCountryId,
          matchedParticipant.matchedHistoricalCountryId,
          matchedParticipant.name,
        ),
      }
    }

    // 2) 전체 역사 국가 / 현대 국가 사전에서 탐색
    const histCandidates = allHistorical.filter((hist) => {
      const histNorm = normalizeLookupName(hist.name)
      return searchNorms.some(
        (term) =>
          histNorm === term ||
          (term.length >= 2 &&
            (histNorm.includes(term) || term.includes(histNorm))),
      )
    })
    if (histCandidates.length > 0) {
      const exactHist = histCandidates.find((hist) =>
        searchNorms.includes(normalizeLookupName(hist.name)),
      )
      const eraHist =
        signedEventYear != null
          ? histCandidates.find((hist) => {
              const startSigned =
                hist.startYear != null
                  ? hist.startEra === 'BC'
                    ? -hist.startYear
                    : hist.startYear
                  : -99999
              const endSigned =
                hist.endYear != null
                  ? hist.endEra === 'BC'
                    ? -hist.endYear
                    : hist.endYear
                  : 99999
              return (
                signedEventYear >= startSigned - 5 &&
                signedEventYear <= endSigned + 5
              )
            })
          : null
      if (
        exactHist &&
        (signedEventYear == null || signedEventYear < 1948 || eraHist)
      ) {
        const picked = eraHist ?? exactHist
        return {
          countryId: null,
          historicalCountryId: picked.id,
          countryName: picked.name,
        }
      }
      if (eraHist && (signedEventYear == null || signedEventYear < 1945)) {
        return {
          countryId: null,
          historicalCountryId: eraHist.id,
          countryName: eraHist.name,
        }
      }
    }

    const modernMatch =
      allModern.find((mod) => {
        const modNorm = normalizeLookupName(mod.name)
        const fullNorm = mod.fullName ? normalizeLookupName(mod.fullName) : ''
        return searchNorms.some((term) => modNorm === term || fullNorm === term)
      }) ??
      allModern.find((mod) => {
        const modNorm = normalizeLookupName(mod.name)
        return searchNorms.some(
          (term) =>
            term.length >= 2 &&
            (modNorm.includes(term) || term.includes(modNorm)),
        )
      })
    if (modernMatch) {
      return {
        countryId: modernMatch.id,
        historicalCountryId: null,
        countryName: modernMatch.name,
      }
    }
    if (histCandidates.length > 0) {
      return {
        countryId: null,
        historicalCountryId: histCandidates[0].id,
        countryName: histCandidates[0].name,
      }
    }
  }

  // 3) 국가 힌트가 없어도 해당 진영(side)에 매칭된 참여국이 딱 1곳뿐이면 그 나라 소속으로 추론
  if (side) {
    const sameSideParticipants = participants.filter(
      (part) =>
        part.side === side &&
        Boolean(part.matchedCountryId || part.matchedHistoricalCountryId),
    )
    if (sameSideParticipants.length === 1) {
      const only = sameSideParticipants[0]
      return {
        countryId: only.matchedCountryId,
        historicalCountryId: only.matchedHistoricalCountryId,
        countryName: nameOfPolity(
          only.matchedCountryId,
          only.matchedHistoricalCountryId,
          only.name,
        ),
      }
    }
  }

  return {
    countryId: null,
    historicalCountryId: null,
    countryName: countryHints[0]?.trim() || null,
  }
}

function checkPolityCompatibility(
  unitPolity: ResolvedUnitPolity,
  dbRow: MilitaryUnitDbRow,
): 'same' | 'conflict' | 'neutral' {
  const hasTargetPolity = Boolean(
    unitPolity.historicalCountryId || unitPolity.countryId,
  )
  const hasDbPolity = Boolean(dbRow.historicalCountryId || dbRow.countryId)
  if (!hasTargetPolity || !hasDbPolity) return 'neutral'

  if (
    unitPolity.historicalCountryId &&
    dbRow.historicalCountryId &&
    unitPolity.historicalCountryId === dbRow.historicalCountryId
  ) {
    return 'same'
  }
  if (
    unitPolity.countryId &&
    dbRow.countryId &&
    unitPolity.countryId === dbRow.countryId &&
    (!unitPolity.historicalCountryId || !dbRow.historicalCountryId)
  ) {
    return 'same'
  }
  return 'conflict'
}

/**
 * AI가 추출(또는 organizations에서 구출)한 군부대 후보 목록을 DB 정본 MilitaryUnit과 대조해
 * 확신 매칭(militaryUnits)과 미등록 후보(unmatchedMilitaryUnits)로 분류한다.
 */
export function matchEventMilitaryUnits(params: {
  rawUnits: ReadonlyArray<RawAssistMilitaryUnitInput>
  dbUnits: ReadonlyArray<MilitaryUnitDbRow>
  participants: ReadonlyArray<EventFormAssistParticipantDto>
  allModern: ReadonlyArray<PolityRefModernRow>
  allHistorical: ReadonlyArray<PolityRefHistoricalRow>
  signedEventYear: number | null
}): {
  militaryUnits: EventFormAssistMilitaryUnitDto[]
  unmatchedMilitaryUnits: EventFormAssistUnmatchedMilitaryUnitDto[]
} {
  const participantCountryNames = params.participants.flatMap((part) => {
    const resolvedHist = part.matchedHistoricalCountryId
      ? params.allHistorical.find(
          (hist) => hist.id === part.matchedHistoricalCountryId,
        )?.name
      : null
    const resolvedMod = part.matchedCountryId
      ? params.allModern.find((mod) => mod.id === part.matchedCountryId)?.name
      : null
    return [part.name, resolvedHist ?? '', resolvedMod ?? ''].filter(Boolean)
  })

  const matchedUnits: EventFormAssistMilitaryUnitDto[] = []
  const unmatchedUnits: EventFormAssistUnmatchedMilitaryUnitDto[] = []
  const seenUnitIds = new Set<string>()
  const seenUnmatchedKeys = new Set<string>()

  for (const rawUnit of params.rawUnits.slice(0, 8)) {
    const rawMention =
      typeof rawUnit.name === 'string' ? rawUnit.name.trim() : ''
    if (rawMention.length < 2) continue

    const { cleanName, extractedCountryHint } = stripLeadingCountryFromUnitName(
      rawMention,
      participantCountryNames,
    )
    if (cleanName.length < 2) continue

    const originalName =
      typeof rawUnit.originalName === 'string' && rawUnit.originalName.trim()
        ? rawUnit.originalName.trim().slice(0, 160)
        : null
    const abbreviation =
      typeof rawUnit.abbreviation === 'string' && rawUnit.abbreviation.trim()
        ? rawUnit.abbreviation.trim().slice(0, 40)
        : null
    const explicitCountryName =
      typeof rawUnit.countryName === 'string' && rawUnit.countryName.trim()
        ? rawUnit.countryName.trim()
        : null
    const side = parseSideSlot(rawUnit.side)
    const role = parseSideUnitRole(rawUnit.role)
    const note =
      typeof rawUnit.note === 'string' && rawUnit.note.trim()
        ? clipToSentence(rawUnit.note.trim(), 160)
        : null

    const inferred = inferMilitaryUnitClassification(
      cleanName,
      originalName,
      abbreviation,
    )
    const unitType = parseUnitType(rawUnit.unitType) ?? inferred.unitType
    const branch = parseMilitaryBranch(rawUnit.branch) ?? inferred.branch

    const properNounHints = PROPER_NOUN_COUNTRY_HINTS.filter((rule) =>
      rule.pattern.test(`${rawMention} ${originalName ?? ''} ${abbreviation ?? ''}`),
    ).flatMap((rule) => rule.countryHints)

    const countryHints = [
      explicitCountryName ?? '',
      extractedCountryHint ?? '',
      ...properNounHints,
    ].filter(Boolean)

    const resolvedPolity = resolveUnitPolity({
      countryHints,
      side,
      participants: params.participants,
      allModern: params.allModern,
      allHistorical: params.allHistorical,
      signedEventYear: params.signedEventYear,
    })

    // 진영이 비어 있어도 소속 국가가 참여국 중 특정 진영에 배정돼 있으면 그 진영을 따른다
    const effectiveSide: EventFormAssistSideSlot | null =
      side ??
      params.participants.find(
        (part) =>
          part.side &&
          ((resolvedPolity.historicalCountryId &&
            part.matchedHistoricalCountryId ===
              resolvedPolity.historicalCountryId) ||
            (resolvedPolity.countryId &&
              part.matchedCountryId === resolvedPolity.countryId)),
      )?.side ??
      null

    const cleanNorm = normalizeLookupName(cleanName)
    const rawNorm = normalizeLookupName(rawMention)
    const origNorm = originalName ? normalizeLookupName(originalName) : ''
    const origEnKey = originalName ? normalizeEnglishPolityName(originalName) : ''
    const abbrNorm = abbreviation ? normalizeLookupName(abbreviation) : ''
    const isGenericName = isGenericMultiCountryUnitName(cleanName)

    const scoredCandidates: Array<{
      row: MilitaryUnitDbRow
      verdict: 'confident' | 'possible'
      score: number
    }> = []

    for (const dbRow of params.dbUnits) {
      if (seenUnitIds.has(dbRow.id)) continue
      const polityCompat = checkPolityCompatibility(resolvedPolity, dbRow)

      const dbNameNorm = normalizeLookupName(dbRow.name)
      const dbLocalNorm = dbRow.nameLocal
        ? normalizeLookupName(dbRow.nameLocal)
        : ''
      const dbEnNorm = dbRow.nameEn ? normalizeLookupName(dbRow.nameEn) : ''
      const dbEnKey = dbRow.nameEn
        ? normalizeEnglishPolityName(dbRow.nameEn)
        : ''
      const dbLocalKey = dbRow.nameLocal
        ? normalizeEnglishPolityName(dbRow.nameLocal)
        : ''
      const dbAbbrNorm = dbRow.abbreviation
        ? normalizeLookupName(dbRow.abbreviation)
        : ''
      const dbNickNorm = dbRow.nickname
        ? normalizeLookupName(dbRow.nickname)
        : ''

      const exactKoreanMatch =
        dbNameNorm === cleanNorm ||
        dbNameNorm === rawNorm ||
        (dbNickNorm.length >= 2 &&
          (dbNickNorm === cleanNorm || dbNickNorm === rawNorm))
      const exactForeignMatch =
        (origNorm.length >= 3 &&
          (dbLocalNorm === origNorm ||
            dbEnNorm === origNorm ||
            dbNameNorm === origNorm)) ||
        (origEnKey.length >= 4 &&
          (dbEnKey === origEnKey || dbLocalKey === origEnKey))
      const exactAbbrMatch =
        abbrNorm.length >= 3 &&
        (dbAbbrNorm === abbrNorm || dbNameNorm === abbrNorm)

      if (exactKoreanMatch || exactForeignMatch || exactAbbrMatch) {
        if (polityCompat === 'conflict') {
          // 같은 이름이어도 소속 국가가 다르면 자동 연결하지 않고 후보에서도 후순위로만 남긴다
          continue
        }
        if (
          polityCompat === 'same' ||
          (!isGenericName &&
            !resolvedPolity.countryId &&
            !resolvedPolity.historicalCountryId)
        ) {
          scoredCandidates.push({
            row: dbRow,
            verdict: 'confident',
            score: polityCompat === 'same' ? 100 : 88,
          })
          continue
        }
        // 범용 제대명('제6군', '태평양 함대')인데 한쪽 소속 국가를 아직 모르면 자동 연결 대신 확인 후보로 제시
        scoredCandidates.push({
          row: dbRow,
          verdict: 'possible',
          score: 78,
        })
        continue
      }

      if (polityCompat === 'conflict') continue

      // 표기만 조금 다른 기존 군부대 탐색
      const nameDistances = [
        looseEntityNameDistance(cleanName, dbRow.name),
        looseEntityNameDistance(rawMention, dbRow.name),
        dbRow.nickname ? looseEntityNameDistance(cleanName, dbRow.nickname) : null,
        originalName && dbRow.nameEn
          ? looseEnglishPolityDistance(originalName, dbRow.nameEn)
          : null,
        originalName && dbRow.nameLocal
          ? looseEnglishPolityDistance(originalName, dbRow.nameLocal)
          : null,
      ].filter((dist): dist is number => dist !== null)

      const partialContained =
        cleanNorm.length >= 4 &&
        dbNameNorm.length >= 4 &&
        (dbNameNorm.includes(cleanNorm) || cleanNorm.includes(dbNameNorm))

      if (nameDistances.length > 0 || partialContained) {
        const bestDist =
          nameDistances.length > 0 ? Math.min(...nameDistances) : 2
        const polityBonus = polityCompat === 'same' ? 12 : 0
        scoredCandidates.push({
          row: dbRow,
          verdict: 'possible',
          score: 65 - bestDist * 6 + polityBonus,
        })
      }
    }

    scoredCandidates.sort((left, right) => right.score - left.score)
    const confidentList = scoredCandidates.filter(
      (cand) => cand.verdict === 'confident',
    )
    // 같은 점수대의 확신 후보가 여러 개면(동명 부대 복수 존재) 함부로 하나를 찍지 않고 사용자에게 묻는다
    const confidentWinner =
      confidentList.length === 1 ||
      (confidentList.length > 1 &&
        confidentList[0].score > confidentList[1].score)
        ? confidentList[0]
        : null

    if (confidentWinner) {
      const picked = confidentWinner.row
      seenUnitIds.add(picked.id)
      matchedUnits.push({
        militaryUnitId: picked.id,
        name: picked.name,
        unitType: parseUnitType(picked.unitType) ?? unitType,
        branch: parseMilitaryBranch(picked.branch) ?? branch,
        countryId: picked.countryId ?? resolvedPolity.countryId,
        historicalCountryId:
          picked.historicalCountryId ?? resolvedPolity.historicalCountryId,
        countryName:
          picked.historicalCountry?.name ??
          picked.country?.name ??
          resolvedPolity.countryName,
        side: effectiveSide,
        role,
        note,
      })
      continue
    }

    const dedupeKey = `${resolvedPolity.historicalCountryId ?? resolvedPolity.countryId ?? ''}:${cleanNorm}`
    if (seenUnmatchedKeys.has(dedupeKey)) continue
    seenUnmatchedKeys.add(dedupeKey)

    const possibleMatches: EventFormAssistPossibleMilitaryUnitMatchDto[] =
      scoredCandidates.slice(0, 3).map((cand) => ({
        militaryUnitId: cand.row.id,
        name: cand.row.name,
        unitType: parseUnitType(cand.row.unitType),
        branch: parseMilitaryBranch(cand.row.branch),
        countryId: cand.row.countryId,
        historicalCountryId: cand.row.historicalCountryId,
        countryName:
          cand.row.historicalCountry?.name ?? cand.row.country?.name ?? null,
      }))

    unmatchedUnits.push({
      name: cleanName.slice(0, 100),
      originalName,
      abbreviation,
      unitType,
      branch,
      side: effectiveSide,
      role,
      note,
      matchedCountryId: resolvedPolity.countryId,
      matchedHistoricalCountryId: resolvedPolity.historicalCountryId,
      countryName: resolvedPolity.countryName,
      possibleMatches,
    })
  }

  return {
    militaryUnits: matchedUnits,
    unmatchedMilitaryUnits: unmatchedUnits,
  }
}
