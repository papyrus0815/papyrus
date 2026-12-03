export const PREFERRED_AI_MODEL_STORAGE_KEY = 'papyrus:ai-preferred-model'
export const PREFERRED_AI_FORM_MODEL_STORAGE_KEY =
  'papyrus:ai-form-preferred-model'

export interface SharedAiModelSpec {
  id: string
  label: string
  assistLabel: string
  series: 'GEMINI_3' | 'GEMINI_4'
  tierHint: 'FREE_AVAILABLE' | 'PAID_ONLY'
  speedLabel: string
  description: string
}

/**
 * 프론트엔드 전역 AI 모델 선택 단일 출처 (중복 하드코딩 방지)
 */
export const SHARED_AI_MODEL_CATALOG: ReadonlyArray<SharedAiModelSpec> = [
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    assistLabel: 'Gemini 3 Flash (빠른 초안 · 추천)',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 2~5초',
    description: '빠른 응답과 안정적인 사료 요약 · 기본 추천',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    assistLabel: 'Gemini 3.5 Flash (균형형)',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 2~6초',
    description: '정교한 구조화 추출 · 서술 균형형 모델',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    assistLabel: 'Gemini 4 Hydrogen (추론 · 무료)',
    series: 'GEMINI_4',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 10~18초',
    description: 'Gemini 4 경량 추론 모델 · 무료 키 사용 가능',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    assistLabel: 'Gemini 3.5 Flash Lite (초고속)',
    series: 'GEMINI_3',
    tierHint: 'FREE_AVAILABLE',
    speedLabel: '약 1~3초',
    description: '초고속 경량 응답 · 빠른 초안 확인용',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    assistLabel: 'Gemini 4 Neon (결제 연동 시)',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 5~12초',
    description: '고성능 추론 · 복합 사료 대조 특화 (유료 결제 연동 필요)',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    assistLabel: 'Gemini 4 Carbon (결제 연동 시)',
    series: 'GEMINI_4',
    tierHint: 'PAID_ONLY',
    speedLabel: '약 12~25초',
    description: '최상위 심층 법률·조약 해석 모델 (유료 결제 연동 필요)',
  },
]

export const SHARED_AI_ASSIST_CHOICES: ReadonlyArray<{
  id: string
  label: string
}> = SHARED_AI_MODEL_CATALOG.map((spec) => ({
  id: spec.id,
  label: spec.assistLabel,
}))

/**
 * 등록·편집 폼 자동 채우기 전용 선호 모델 조회
 * (심층 사료 리서치 `/ai-copilot`의 고추론 모델 선택이 폼 응답 속도를 늦추지 않도록 분리 보관)
 */
export function getSavedPreferredAiFormModel(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const saved = window.localStorage.getItem(
      PREFERRED_AI_FORM_MODEL_STORAGE_KEY,
    )
    return saved && saved.trim() ? saved.trim() : undefined
  } catch {
    return undefined
  }
}

export function savePreferredAiFormModel(modelId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PREFERRED_AI_FORM_MODEL_STORAGE_KEY, modelId)
  } catch {
    // ignore storage errors
  }
}

export function getSavedPreferredAiModel(): string | undefined {
  return getSavedPreferredAiFormModel() || 'gemini-3-flash-preview'
}

export function savePreferredAiModel(modelId: string): void {
  savePreferredAiFormModel(modelId)
}

export function getSavedResearchAiModel(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const saved = window.localStorage.getItem(PREFERRED_AI_MODEL_STORAGE_KEY)
    return saved && saved.trim() ? saved.trim() : undefined
  } catch {
    return undefined
  }
}

export function saveResearchAiModel(modelId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PREFERRED_AI_MODEL_STORAGE_KEY, modelId)
  } catch {
    // ignore storage errors
  }
}
