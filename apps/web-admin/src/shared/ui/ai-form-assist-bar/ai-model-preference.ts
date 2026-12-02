export const PREFERRED_AI_MODEL_STORAGE_KEY = 'papyrus:ai-preferred-model'

export function getSavedPreferredAiModel(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const saved = window.localStorage.getItem(PREFERRED_AI_MODEL_STORAGE_KEY)
    return saved && saved.trim() ? saved.trim() : undefined
  } catch {
    return undefined
  }
}

export function savePreferredAiModel(modelId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PREFERRED_AI_MODEL_STORAGE_KEY, modelId)
  } catch {
    // ignore storage errors
  }
}
