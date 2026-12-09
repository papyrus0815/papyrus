/**
 * 역사 국가 멸망 카드 — 계승 기록을 '후신'과 '분리 독립'으로 나누고, 끝날 때의 상위국을 보여 준다.
 *
 * 계승(Transition) 표에는 두 종류가 섞여 있다.
 *   - 후신: 이 나라를 이은(정복·병합·통일·계승한) 나라 (고려 → 조선, 대한제국 → 일본 제국)
 *   - 분리 독립: 이 나라가 살아 있는 동안 떨어져 나간 나라 (오스만 제국 → 1878 불가리아 공국)
 * 날짜만으로 가르면 안 된다 — 정복·병합하는 쪽은 대개 더 오래된 나라라서, '끝나기 전에 이미 있던
 * 나라'를 분리 독립으로 보면 일본 제국이 대한제국에서 떨어져 나간 나라처럼 읽힌다(검토 2026-12-10).
 * 그래서 계승 종류가 분리(SPLIT)·독립(INDEPENDENCE)이고 이 나라가 끝나기 전에 선 나라만 분리 독립이다.
 *
 * 상위국은 판정하지 않고 사실만 보여 준다 — '끝날 때 어느 나라 안에 있었나'.
 * '직할 편입'처럼 결말을 단정하면, 속국 관계의 끝이 제3국의 정복·독립과 겹치는 경우
 * (크림 칸국 ⊂ 오스만 → 러시아 병합, 스페인 부왕령 → 독립)에 틀린 문장이 된다.
 */
import type {
  FoundingLinkedCountry,
  HistoricalCountryMembershipDto,
  HistoricalMembershipRole,
} from '@/shared/api/historical-countries'

/** 분리 독립으로 볼 수 있는 계승 종류 — 정복·병합·통일·조약은 후신이다 */
const SPLIT_OFF_EVENT_TYPES = new Set(['SPLIT', 'INDEPENDENCE'])

/** 이 나라가 끝나기 이 햇수 이상 먼저 선 나라만 분리 독립(끝날 때 함께 갈라진 나라는 후신) */
const SPLIT_OFF_MIN_LEAD_YEARS = 2

/**
 * 소속 종료가 나라의 끝과 이 햇수 안이면 '끝날 때 그 상위국 안에 있었다'로 본다.
 * 2년이면 조선(~1897)이 청의 속국(~1895, 시모노세키 조약)인 채 끝난 것처럼 읽혀 1년으로 둔다.
 */
const SUZERAIN_END_TOLERANCE_YEARS = 1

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
    const isSplitOff =
      SPLIT_OFF_EVENT_TYPES.has(country.eventType) &&
      start != null &&
      countryEndSigned - start >= SPLIT_OFF_MIN_LEAD_YEARS
    if (isSplitOff) {
      splitOffs.push(country)
    } else {
      kept.push(country)
    }
  }
  return { successors: kept, splitOffs }
}

export interface LastSuzerain {
  id: string
  name: string
  role: HistoricalMembershipRole
}

/**
 * 이 나라가 끝날 때 들어 있던 상위국 — 소속 종료 연도가 **기록돼 있고** 나라의 끝과 맞을 때만.
 * 종료 연도가 빈 소속은 언제까지였는지 모르므로 고르지 않는다(날짜 없는 신성로마제국 소속을
 * 1795년 플랑드르 백국의 끝까지 이어진 것처럼 읽지 않게).
 */
export function findLastSuzerain(
  memberships: HistoricalCountryMembershipDto[],
  countryId: string,
  countryEndSigned: number | null,
): LastSuzerain | null {
  if (countryEndSigned == null) return null
  for (const membership of memberships) {
    if (membership.memberCountryId !== countryId || !membership.end) continue
    const endSigned = signed(membership.end.era, membership.end.year)
    if (endSigned == null) continue
    if (Math.abs(endSigned - countryEndSigned) > SUZERAIN_END_TOLERANCE_YEARS) continue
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
  PARTITION: '분국',
  ALLY: '동맹',
  UNION: '연합',
  SUCCESSION: '계승',
  OTHER: '기타',
}
