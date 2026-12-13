/**
 * 인과 도미노 'AI로 찾기' 패널의 순수 함수 — 처음 고를 줄, 칸별 묶음, 관계 문구.
 */
import type { EventCausalLinksSide, EventCausalSuggestion } from '@/shared/api/event-causal-links'
import { EVENT_RELATION_LABELS } from '@/shared/api/event-relations'

/** 처음엔 등록된 사건 중 날짜가 칸과 맞는 것만 체크 — 날짜가 반대면 사용자가 보고 고른다 */
export function defaultSelectedKeys(suggestions: ReadonlyArray<EventCausalSuggestion>): Set<string> {
  return new Set(
    suggestions.filter((suggestion) => suggestion.match && !suggestion.dateConflict).map((suggestion) => suggestion.key),
  )
}

export function groupCausalSuggestions(
  suggestions: ReadonlyArray<EventCausalSuggestion>,
): Array<{ side: 'BEFORE' | 'AFTER'; label: string; items: EventCausalSuggestion[] }> {
  const groups: Array<{ side: 'BEFORE' | 'AFTER'; label: string; items: EventCausalSuggestion[] }> = [
    { side: 'BEFORE', label: '원인 쪽', items: [] },
    { side: 'AFTER', label: '결과 쪽', items: [] },
  ]
  for (const suggestion of suggestions) {
    groups[suggestion.side === 'BEFORE' ? 0 : 1].items.push(suggestion)
  }
  return groups.filter((group) => group.items.length > 0)
}

/** '이 사건을 직접 일으킨 사건' — 관련 사건 블록과 같은 문구(지금 사건 기준) */
export function causalRelationPhrase(suggestion: Pick<EventCausalSuggestion, 'relationType' | 'direction'>): string {
  return EVENT_RELATION_LABELS[suggestion.relationType][suggestion.direction]
}

export const CAUSAL_PANEL_TITLE: Record<EventCausalLinksSide, string> = {
  BEFORE: 'AI로 원인 쪽 사건 찾기',
  AFTER: 'AI로 결과 쪽 사건 찾기',
  BOTH: 'AI로 원인·결과 사건 찾기',
}
