import { create } from 'zustand'
import { readJson, writeJson } from '@/src/shared/lib/storage'
import { EVENT_DOMAINS, type EventDomainKey } from '@/src/shared/theme/tokens'

export type EventViewMode = 'card' | 'timeline'
export type EventSortOrder = 'chrono_asc' | 'chrono_desc' | 'recent' | 'title'
export type EventKindFilter = 'ALL' | 'SINGLE' | 'COLLECTION'

/** 사건 목록을 어떻게 볼지 — 찾는 말은 그때그때 다르므로 남기지 않는다 */
export interface EventListPrefs {
  viewMode: EventViewMode
  sortOrder: EventSortOrder
  groupByCentury: boolean
  domain: EventDomainKey | null
  subtype: string | null
  century: number | null
  polity: { id: string; label: string; isHistorical: boolean } | null
  kind: EventKindFilter
  includeSubEvents: boolean
  onlyMissingDesc: boolean
  onlyMissingCountry: boolean
}

const PREFS_KEY = 'papyrus.mobile.event_list_prefs.v1'

/** '모두 지우기'가 되돌리는 것 — 카드·연표 보기와 세기 묶기는 취향이라 그대로 둔다 */
const NO_FILTERS = {
  sortOrder: 'chrono_desc',
  domain: null,
  subtype: null,
  century: null,
  polity: null,
  kind: 'ALL',
  includeSubEvents: false,
  onlyMissingDesc: false,
  onlyMissingCountry: false,
} satisfies Partial<EventListPrefs>

const DEFAULTS: EventListPrefs = {
  ...NO_FILTERS,
  viewMode: 'card',
  groupByCentury: true,
}

const VIEW_MODES: readonly unknown[] = ['card', 'timeline']
const SORT_ORDERS: readonly unknown[] = ['chrono_asc', 'chrono_desc', 'recent', 'title']
const KINDS: readonly unknown[] = ['ALL', 'SINGLE', 'COLLECTION']

/** 앱이 바뀌어 없어진 값이 남아 있으면 그 칸만 처음으로 돌린다 */
function toSafePrefs(stored: Partial<EventListPrefs> | null): EventListPrefs {
  const prefs = { ...DEFAULTS, ...stored }
  const hasDomain = prefs.domain !== null && prefs.domain in EVENT_DOMAINS
  return {
    viewMode: VIEW_MODES.includes(prefs.viewMode) ? prefs.viewMode : DEFAULTS.viewMode,
    sortOrder: SORT_ORDERS.includes(prefs.sortOrder)
      ? prefs.sortOrder
      : DEFAULTS.sortOrder,
    groupByCentury: prefs.groupByCentury !== false,
    domain: hasDomain ? prefs.domain : null,
    subtype: hasDomain ? prefs.subtype : null,
    century: typeof prefs.century === 'number' ? prefs.century : null,
    polity: prefs.polity?.id ? prefs.polity : null,
    kind: KINDS.includes(prefs.kind) ? prefs.kind : DEFAULTS.kind,
    includeSubEvents: prefs.includeSubEvents === true,
    onlyMissingDesc: prefs.onlyMissingDesc === true,
    onlyMissingCountry: prefs.onlyMissingCountry === true,
  }
}

interface EventListPrefsState {
  prefs: EventListPrefs
  /** 휴대폰에서 다 읽었는지 — 그 전에 목록을 그리면 처음 상태가 번쩍 보인다 */
  ready: boolean
  hydrate: () => Promise<void>
  change: (next: Partial<EventListPrefs>) => void
  clearFilters: () => void
}

/** 휴대폰에만 남는 사건 목록 보기 설정 — 다음에 들어와도 그대로 */
export const useEventListPrefs = create<EventListPrefsState>((set, get) => {
  const change = (next: Partial<EventListPrefs>) => {
    const prefs = { ...get().prefs, ...next }
    set({ prefs })
    void writeJson(PREFS_KEY, prefs)
  }
  return {
    prefs: DEFAULTS,
    ready: false,
    hydrate: async () => {
      const stored = await readJson<Partial<EventListPrefs> | null>(PREFS_KEY, null)
      set({ prefs: toSafePrefs(stored), ready: true })
    },
    change,
    clearFilters: () => change(NO_FILTERS),
  }
})
