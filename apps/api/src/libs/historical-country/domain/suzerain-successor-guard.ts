/**
 * 계승(전임 → 후임) 저장 전 검사 — 상위국을 후임으로 잘못 거는 것을 막는다.
 *
 * 소련 구성 공화국 → 소련, 바이에른 왕국 → 독일 제국처럼 상위국 '안에서' 상위국과 함께(또는 더 오래)
 * 존속한 나라는 상위국에 자리를 넘긴 적이 없다 — 그 관계는 소속(Membership)이지 계승이 아니다.
 * 이 나라가 상위국보다 먼저 끝났다면(대한제국 1910 → 일본 제국, 그라나다 1492 → 카스티야)
 * 병합·정복으로 계승이 맞을 수 있어 막지 않는다.
 */
export interface GuardPeriodEnd {
  endEra: 'BC' | 'AD' | null
  endYear: number | null
}

const signedEnd = (point: GuardPeriodEnd): number | null =>
  point.endYear == null ? null : point.endEra === 'BC' ? -point.endYear : point.endYear

/** 전임국이 상위국(후임 후보)과 함께 또는 더 오래 존속했나 — 그렇다면 후임이 될 수 없다 */
export function outlivesOrEndsWithSuzerain(
  predecessor: GuardPeriodEnd,
  suzerain: GuardPeriodEnd,
): boolean {
  const suzerainEnd = signedEnd(suzerain)
  if (suzerainEnd == null) return false
  const predecessorEnd = signedEnd(predecessor)
  return predecessorEnd == null || predecessorEnd >= suzerainEnd
}

export function suzerainSuccessorMessage(predecessorName: string, suzerainName: string): string {
  return (
    `${suzerainName}은(는) ${predecessorName}의 상위국(소속)이고, ${predecessorName}은(는) ` +
    `${suzerainName}이(가) 끝날 때까지 그 안에 있었습니다 — 후임(계승)이 아니라 소속 관계입니다. ` +
    `계승을 걸지 말고 '소속·구성' 탭의 소속 기록을 쓰세요.`
  )
}
