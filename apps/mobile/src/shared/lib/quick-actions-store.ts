import { create } from 'zustand'
import type { EventItem, Person } from '@/src/shared/api/types'

export type QuickActionTarget =
  | { kind: 'event'; event: EventItem }
  | { kind: 'person'; person: Person }

/** 기록을 길게 눌렀을 때 뜨는 메뉴의 대상 — 어느 화면에서 눌러도 같은 창이 열린다 */
interface QuickActionsState {
  target: QuickActionTarget | null
  visible: boolean
  open: (target: QuickActionTarget) => void
  close: () => void
}

export const useQuickActions = create<QuickActionsState>((set) => ({
  target: null,
  visible: false,
  open: (target) => set({ target, visible: true }),
  // 닫히는 동안 제목이 사라지지 않도록 대상은 남겨 둔다
  close: () => set({ visible: false }),
}))
