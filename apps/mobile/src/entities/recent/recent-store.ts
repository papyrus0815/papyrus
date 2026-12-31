import { useEffect } from 'react'
import { create } from 'zustand'
import type { RecordKind } from '@/src/shared/lib/nav'
import { readJson, writeJson } from '@/src/shared/lib/storage'

export interface RecentRecord {
  kind: RecordKind
  id: string
  title: string
  subtitle?: string | null
  imageUrl?: string | null
  /** 나라면 국기 */
  emoji?: string | null
  /** 사건이면 분야 — 앞머리 그림을 정한다 */
  domain?: string | null
}

const RECENT_KEY = 'papyrus.mobile.recent_records.v1'
const KEEP = 20

interface RecentState {
  items: RecentRecord[]
  hydrate: () => Promise<void>
  visit: (record: RecentRecord) => void
  forget: (kind: RecordKind, id: string) => void
  clear: () => void
}

const isSame = (left: RecentRecord, right: Pick<RecentRecord, 'kind' | 'id'>) =>
  left.kind === right.kind && left.id === right.id

/** 휴대폰에만 남는 '방금 본 기록' */
export const useRecentStore = create<RecentState>((set, get) => {
  const save = (items: RecentRecord[]) => {
    set({ items })
    void writeJson(RECENT_KEY, items)
  }
  return {
    items: [],
    hydrate: async () => {
      const stored = await readJson<RecentRecord[]>(RECENT_KEY, [])
      // 불러오는 사이에 본 것이 앞에 온다
      const seen = get().items
      set({
        items: [
          ...seen,
          ...stored.filter((item) => !seen.some((other) => isSame(other, item))),
        ].slice(0, KEEP),
      })
    },
    visit: (record) =>
      save(
        [record, ...get().items.filter((item) => !isSame(item, record))].slice(0, KEEP),
      ),
    forget: (kind, id) =>
      save(get().items.filter((item) => !isSame(item, { kind, id }))),
    clear: () => save([]),
  }
})

/** 상세 화면이 열리면 적어 둔다. 아직 못 받았으면 null */
export function useRecordVisit(record: RecentRecord | null) {
  const visit = useRecentStore((state) => state.visit)
  const packed = record ? JSON.stringify(record) : null
  useEffect(() => {
    if (packed) visit(JSON.parse(packed) as RecentRecord)
  }, [packed, visit])
}
