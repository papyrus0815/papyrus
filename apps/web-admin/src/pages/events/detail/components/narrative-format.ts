/**
 * 서술 AI 작성 양식 — 산문 / 요약+항목.
 * '요약+항목'은 단락마다 요약 문단 하나 + `• **항목**: 내용` 목록으로 쓴다. 고른 값은 AI 모델 선택처럼
 * 이 브라우저에 기억해, 배경·전개·여파 AI와 '한 번에 쓰기'가 같은 양식을 쓴다.
 */
export type NarrativeFormat = 'prose' | 'outline'

const STORAGE_KEY = 'papyrus.eventNarrativeFormat'

export const NARRATIVE_FORMAT_OPTIONS: ReadonlyArray<{
  value: NarrativeFormat
  label: string
  hint: string
}> = [
  { value: 'prose', label: '산문', hint: '단락마다 이어지는 문장으로 씁니다' },
  {
    value: 'outline',
    label: '요약+항목',
    hint: '단락마다 요약 한 문단 뒤에 "항목: 내용" 목록을 붙입니다(항목은 굵게)',
  },
]

export function getSavedNarrativeFormat(): NarrativeFormat {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'outline' ? 'outline' : 'prose'
  } catch {
    return 'prose'
  }
}

export function saveNarrativeFormat(format: NarrativeFormat): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, format)
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만 쓴다
  }
}
