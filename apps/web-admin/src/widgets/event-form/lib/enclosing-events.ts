/** 상위 사건 추천 — '가까운 해에 시작한 사건'이 아니라 이 사건의 기간을 실제로 품는 사건만 */

export interface YearSpan {
  startYear: number | null
  /** 모르면 시작한 해에 끝난 것으로 본다 */
  endYear: number | null
}

/** 기간을 품는 후보만, 짧은(=더 가까운 틀) 순으로 */
export function pickEnclosing<Candidate extends YearSpan>(
  candidates: readonly Candidate[],
  event: YearSpan,
): Candidate[] {
  const { startYear } = event
  if (startYear == null) return []
  const endYear = Math.max(event.endYear ?? startYear, startYear)
  const lengthOf = (span: YearSpan) => (span.endYear ?? span.startYear ?? 0) - (span.startYear ?? 0)
  return candidates
    .filter(
      (candidate) =>
        candidate.startYear != null &&
        candidate.startYear <= startYear &&
        (candidate.endYear ?? candidate.startYear) >= endYear,
    )
    .sort((left, right) => lengthOf(left) - lengthOf(right))
}

/** 상위 사건 막대 위에서 이 사건이 시작한 자리(%) — 양 끝 연도 글자에 붙지 않게 4~96 */
export function yearPositionPct(span: YearSpan, year: number | null): number | null {
  if (span.startYear == null || year == null) return null
  const length = (span.endYear ?? span.startYear) - span.startYear
  if (length <= 0) return 50
  return Math.min(96, Math.max(4, ((year - span.startYear) / length) * 100))
}
