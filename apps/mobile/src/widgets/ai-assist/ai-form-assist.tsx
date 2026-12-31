import AsyncStorage from '@react-native-async-storage/async-storage'
import { SHARED_AI_MODELS } from '@/src/shared/api/endpoints'

const AI_MODEL_STORAGE_KEY = 'papyrus.mobile.ai_preferred_model'

export async function getPreferredAiModel(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(AI_MODEL_STORAGE_KEY)
    if (saved && SHARED_AI_MODELS.some((m) => m.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'gemini-3-flash-preview'
}

export async function setPreferredAiModel(modelId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_MODEL_STORAGE_KEY, modelId)
  } catch {
    // ignore
  }
}
