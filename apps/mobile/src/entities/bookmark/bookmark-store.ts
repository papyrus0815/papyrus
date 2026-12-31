import { create } from 'zustand'
import { readJson, writeJson } from '@/src/shared/lib/storage'

export type BookmarkKind = 'event' | 'person' | 'country' | 'historicalCountry' | 'dynasty'

export interface BookmarkEntry {
  key: string // `${kind}:${id}`
  kind: BookmarkKind
  id: string
  title: string
  subtitle?: string | null
  badge?: string | null
  imageUrl?: string | null
  /** 나라면 국기 */
  emoji?: string | null
  /** 사건이면 분야 */
  domain?: string | null
  savedAt: string
}

const BOOKMARKS_KEY = 'papyrus.mobile.bookmarks.v2'
const SEARCH_HISTORY_KEY = 'papyrus.mobile.search_history.v2'

interface BookmarkStoreState {
  items: BookmarkEntry[]
  recentQueries: string[]
  hydrated: boolean
  hydrate: () => Promise<void>
  isBookmarked: (kind: BookmarkKind, id: string) => boolean
  toggleBookmark: (entry: Omit<BookmarkEntry, 'key' | 'savedAt'>) => boolean
  removeBookmark: (kind: BookmarkKind, id: string) => void
  clearBookmarks: () => void
  addSearchQuery: (q: string) => void
  removeSearchQuery: (q: string) => void
  clearSearchHistory: () => void
}

export const useBookmarkStore = create<BookmarkStoreState>((set, get) => ({
  items: [],
  recentQueries: [],
  hydrated: false,

  hydrate: async () => {
    const [items, recentQueries] = await Promise.all([
      readJson<BookmarkEntry[]>(BOOKMARKS_KEY, []),
      readJson<string[]>(SEARCH_HISTORY_KEY, []),
    ])
    set({ items, recentQueries, hydrated: true })
  },

  isBookmarked: (kind, id) => {
    const key = `${kind}:${id}`
    return get().items.some((i) => i.key === key)
  },

  toggleBookmark: (entry) => {
    const key = `${entry.kind}:${entry.id}`
    const prev = get().items
    const exists = prev.some((i) => i.key === key)
    const next = exists
      ? prev.filter((i) => i.key !== key)
      : [{ ...entry, key, savedAt: new Date().toISOString() }, ...prev]
    set({ items: next })
    void writeJson(BOOKMARKS_KEY, next)
    return !exists
  },

  removeBookmark: (kind, id) => {
    const key = `${kind}:${id}`
    const next = get().items.filter((i) => i.key !== key)
    set({ items: next })
    void writeJson(BOOKMARKS_KEY, next)
  },

  clearBookmarks: () => {
    set({ items: [] })
    void writeJson(BOOKMARKS_KEY, [])
  },

  addSearchQuery: (raw) => {
    const q = raw.trim()
    if (!q) return
    const next = [q, ...get().recentQueries.filter((x) => x !== q)].slice(0, 12)
    set({ recentQueries: next })
    void writeJson(SEARCH_HISTORY_KEY, next)
  },

  removeSearchQuery: (q) => {
    const next = get().recentQueries.filter((x) => x !== q)
    set({ recentQueries: next })
    void writeJson(SEARCH_HISTORY_KEY, next)
  },

  clearSearchHistory: () => {
    set({ recentQueries: [] })
    void writeJson(SEARCH_HISTORY_KEY, [])
  },
}))
