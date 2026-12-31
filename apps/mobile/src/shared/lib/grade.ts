/** 등급 이름 — 웹의 grade.model과 같은 말을 쓴다 */
const GRADE_LABEL: Record<string, string> = {
  BRONZE: '브론즈',
  SILVER: '실버',
  GOLD: '골드',
  PLATINUM: '플래티넘',
  DIAMOND: '다이아몬드',
}

export function gradeLabel(gradeCode: string): string {
  return GRADE_LABEL[gradeCode] ?? gradeCode
}
