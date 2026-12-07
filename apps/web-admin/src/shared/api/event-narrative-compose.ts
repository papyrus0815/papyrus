/**
 * 사건 서술 AI — 배경·전개·여파를 한 요청에서 나눠 쓰기(POST /ai/assist/event-narrative-compose).
 * 서버가 앞 갈래·이미 써 둔 서술과 겹치는 문장, 오늘 이후 시기의 단락을 걸러서 준다.
 * ai-copilot.ts와 분리 — 다른 도우미 작업과 파일이 겹치지 않게.
 */
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { getApiConnection } from './client'

export type NarrativeComposeKind = 'background' | 'narrative' | 'aftermath'

export interface NarrativeComposeSection {
  title: string
  contentHtml: string
}

export interface NarrativeComposeRef {
  refKey: string
  title: string
  locator: string | null
  docKind: string
}

export interface NarrativeComposeKindDraft {
  targetKind: NarrativeComposeKind
  /** 배경·여파의 한두 문장 도입(전개는 빈 문자열) */
  leadSummaryHtml: string
  sections: NarrativeComposeSection[]
}

export interface NarrativeComposeResponse {
  drafts: NarrativeComposeKindDraft[]
  groundedRefs: NarrativeComposeRef[]
  removedRepeats: number
  droppedFutureSections: number
  modelName: string
  fallbackNotice: string | null
  errorDetail: string | null
  latencyMs: number
}

export async function composeEventNarrative(input: {
  eventId: string
  kinds: NarrativeComposeKind[]
  format?: 'prose' | 'outline'
  focusPrompt?: string
  preferredModel?: string
  /** 화면에 떠 있는 다른 갈래 초안 글 — 한 갈래만 다시 쓸 때 겹치지 않게 */
  avoidTexts?: string[]
}): Promise<NarrativeComposeResponse> {
  const connection = getApiConnection()
  const fetchImpl = connection.fetch ?? fetch
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), 150_000) : null
  try {
    const response = await fetchImpl(`${connection.host}/ai/assist/event-narrative-compose`, {
      method: 'POST',
      headers: {
        ...(connection.headers as Record<string, string>),
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...input,
        preferredModel: input.preferredModel || getSavedPreferredAiModel() || undefined,
      }),
      credentials: 'include',
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!response.ok) {
      const raw = await response.text()
      let message = raw
      try {
        const parsed = JSON.parse(raw) as { message?: unknown }
        if (typeof parsed.message === 'string') message = parsed.message
      } catch {
        // 본문이 JSON이 아니면 그대로 쓴다
      }
      throw new Error(message || `HTTP ${response.status}`)
    }
    return (await response.json()) as NarrativeComposeResponse
  } catch (caught) {
    if (caught instanceof Error && caught.name === 'AbortError') {
      throw new Error('AI 응답이 90초 안에 오지 않았습니다. 잠시 뒤 다시 시도해 주세요.')
    }
    throw caught
  } finally {
    if (timer != null) globalThis.clearTimeout(timer)
  }
}
