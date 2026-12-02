export const DOMAIN_LABEL_KO: Record<string, string> = {
  POLITICS: '정치',
  DIPLOMACY: '외교',
  MILITARY: '군사',
  ECONOMY: '경제',
  SOCIETY: '사회',
  CULTURE: '문화',
  RELIGION: '종교',
  SCIENCE: '과학·기술',
  OTHER: '기타',
}

export const EVENT_TYPE_LABEL_KO: Record<string, string> = {
  WAR: '전쟁',
  WAR_DECLARATION: '선전포고·참전',
  BATTLE: '전투·작전',
  UPRISING: '봉기·혁명·정변',
  ATTACK: '암살·학살',
  PROTEST_VIOLENCE: '시위·집회·소요',
  POLITICAL_VIOLENCE: '정치 폭력',
  MOBILIZATION: '동원·배치',
  MILITARY_FORMATION: '군 창설·편제',
  TREATY: '조약·협정',
  SUMMIT: '회담·회의',
  DECLARATION: '선언·통첩',
  VISIT: '방문·사절',
  CRISIS: '외교·정치 위기',
  EXPANSION: '진출·식민',
  STATEHOOD: '건국·독립·멸망',
  TERRITORY: '영토 변경',
  POWER_CHANGE: '즉위·취임·실각',
  POWER_STRUGGLE: '권력투쟁',
  ELECTION: '선거',
  LAW_POLICY: '법령·정책·개혁',
  INSTITUTION: '기관 설립·해산',
  INCIDENT: '사건·스캔들',
  MOVEMENT: '사회·정치 운동',
  PARTY_RALLY: '정당·당대회',
  JUSTICE: '사법·재판',
  ARREST_DETENTION: '체포·구금',
  CRIME: '범죄',
  COMPANY: '기업 활동',
  MARKET: '시장·경제지표',
  PRODUCT: '기술·제품 발표',
  CONSTRUCTION: '건설·개통',
  DISASTER: '재해·사고',
  DISCOVERY: '발견·학술',
  CREATION: '저작·창제',
  PRESS_PUBLICATION: '언론·출판',
  CONVERSION: '개종',
  MIGRATION: '이주·천도',
  PERSONAL: '인물 행적',
}

export const SOURCE_TIER_LABEL_KO: Record<string, string> = {
  PRIMARY: '1차 사료',
  SECONDARY: '2차 연구',
  TERTIARY: '3차 개설',
}

export const ESTIMATE_ROLE_LABEL_KO: Record<string, string> = {
  PREFERRED: '대표 채택값',
  ALTERNATIVE: '대안 학설',
  DISPUTED: '논쟁 수치',
}

export const ESTIMATE_METHOD_LABEL_KO: Record<string, string> = {
  COUNTED: '명부 집계',
  ESTIMATED: '연구 추산',
  EXTRAPOLATED: '자료 외삽',
  OFFICIAL_CLAIM: '당사국 발표',
}

const UNIT_KO_MAP: Record<string, string> = {
  person: '명',
  persons: '명',
  vessel: '척',
  vessels: '척',
  percent: '%',
  km2: '㎢',
  day: '일',
  days: '일',
  point: 'pt',
}

/**
 * '약 20000 person (ALTERNATIVE)' 같은 원시 문자열을
 * '약 20,000명 (대안 학설)'처럼 자연스러운 한국어 표기로 변환한다.
 */
export function formatMetricValueKo(raw: string | null | undefined): string {
  if (!raw) return '-'
  let formatted = raw

  for (const [engUnit, koUnit] of Object.entries(UNIT_KO_MAP)) {
    const unitRegex = new RegExp(`\\s*\\b${engUnit}\\b`, 'gi')
    formatted = formatted.replace(unitRegex, koUnit)
  }

  formatted = formatted
    .replace(/\bPREFERRED\b/g, '채택')
    .replace(/\bALTERNATIVE\b/g, '대안')
    .replace(/\bDISPUTED\b/g, '논쟁')
    .replace(/\b\d{4,}\b/g, (numStr) => Number(numStr).toLocaleString('ko-KR'))

  return formatted
}

export function formatDomainAndTypeKo(
  domain: string,
  eventType: string | null,
): string {
  const domKo = DOMAIN_LABEL_KO[domain] ?? domain
  if (!eventType) return domKo
  const typeKo = EVENT_TYPE_LABEL_KO[eventType] ?? eventType
  return `${domKo} › ${typeKo}`
}

export function formatNumberStringKo(val: string | null | undefined): string {
  if (!val) return ''
  const trimmed = val.trim()
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed).toLocaleString('ko-KR')
  }
  return trimmed
}
