/**
 * 역사 국가 멸망 카드 — '후신'을 정확히 가려 보여 주기 위한 판정.
 *
 * 계승(Transition) 표에는 두 종류가 섞여 있다.
 *   - 후신: 이 나라가 끝나며 그 자리를 이은 나라 (고려 → 조선)
 *   - 분리 독립: 이 나라가 살아 있는 동안 떨어져 나간 나라 (오스만 제국 → 1878 불가리아 공국)
 * 멸망 카드에 둘을 한 줄로 '후신'이라 적으면 오스만 제국의 후신이 1878년 불가리아처럼 읽힌다.
 *
 * 또 상위국 안의 공작령·속국이 직할로 편입되며 끝난 경우(튀링겐 공국 631~719 ⊂ 프랑크 왕국)는
 * 후신이 없다 — 대신 소속(Membership)에서 '직할 편입된 상위국'을 찾아 보여 준다.
 */
import type {
  FoundingLinkedCountry,
  HistoricalCountryMembershipDto,
  HistoricalMembershipRole,
} from '@/shared/api/historical-countries'

/** 이 나라가 끝나기 이만큼(년) 넘게 먼저 선 나라는 후신이 아니라 분리 독립으로 본다 */
const SPLIT_OFF_MIN_LEAD_YEARS = 2

/** 소속 종료가 나라의 끝과 이만큼(년) 안이면 '끝날 때까지 상위국 안에 있었다'로 본다 */
const SUZERAIN_END_TOLERANCE_YEARS = 2

const signed = (era: 'BC' | 'AD' | null | undefined, year: number | null | undefined) =>
  year == null ? null : era === 'BC' ? -year : year

export function partitionSuccessors(
  successors: FoundingLinkedCountry[],
  countryEndSigned: number | null,
): { successors: FoundingLinkedCountry[]; splitOffs: FoundingLinkedCountry[] } {
  if (countryEndSigned == null) return { successors, splitOffs: [] }
  const kept: FoundingLinkedCountry[] = []
  const splitOffs: FoundingLinkedCountry[] = []
  for (const country of successors) {
    const start = signed(country.startEra, country.startYear)
    if (start != null && countryEndSigned - start >= SPLIT_OFF_MIN_LEAD_YEARS) {
      splitOffs.push(country)
    } else {
      kept.push(country)
    }
  }
  return { successors: kept, splitOffs }
}

export interface AbsorbingSuzerain {
  id: string
  name: string
  role: HistoricalMembershipRole
}

/**
 * 후신이 없고, 이 나라가 끝날 때까지 어떤 상위국 안에 있었다면 그 상위국 — '직할 편입' 표시용.
 * 소속이 일찍 끝난 경우(마요르카 왕국 1279~1343 속국, 1349 병합)는 끝까지 안에 있던 것이 아니므로 고르지 않는다.
 * 상위국도 같은 무렵 끝났으면(작센코부르크고타 공국 1918 ⊂ 독일 제국 1918 — 혁명으로 함께 사라짐)
 * 편입될 곳이 없었으므로 고르지 않는다. 상위국의 끝(부호 연도)을 모르면 이 검사는 건너뛴다.
 */
export function findAbsorbingSuzerain(
  memberships: HistoricalCountryMembershipDto[],
  countryId: string,
  countryEndSigned: number | null,
  suzerainEndSigned: (suzerainId: string) => number | null | undefined = () => undefined,
): AbsorbingSuzerain | null {
  if (countryEndSigned == null) return null
  for (const membership of memberships) {
    if (membership.memberCountryId !== countryId) continue
    const endSigned = membership.end ? signed(membership.end.era, membership.end.year) : null
    const reachesEnd =
      endSigned == null ||
      Math.abs(endSigned - countryEndSigned) <= SUZERAIN_END_TOLERANCE_YEARS ||
      endSigned > countryEndSigned
    if (!reachesEnd) continue
    const suzerainEnd = suzerainEndSigned(membership.historicalCountryId)
    if (suzerainEnd != null && suzerainEnd - countryEndSigned <= SUZERAIN_END_TOLERANCE_YEARS) continue
    return {
      id: membership.historicalCountryId,
      name: membership.parentName ?? '상위국',
      role: membership.role,
    }
  }
  return null
}

export const MEMBERSHIP_ROLE_LABEL: Record<HistoricalMembershipRole, string> = {
  COLONY: '식민지',
  PROTECTORATE: '보호국',
  DOMINION: '자치령',
  CONFEDERATION_MEMBER: '연방·연합 구성국',
  VASSAL_STATE: '속국',
  FOEDERATUS: '동맹부족',
  ALLY: '동맹',
  UNION: '연합',
  SUCCESSION: '계승',
  OTHER: '기타',
}
