import { router, type Href } from 'expo-router'

function pushHref(path: string) {
  router.push(path as Href)
}

function replaceHref(path: string) {
  router.replace(path as Href)
}

/** 상세 화면이 있는 기록의 종류 */
export type RecordKind =
  | 'event'
  | 'person'
  | 'country'
  | 'historicalCountry'
  | 'dynasty'

const RECORD_PATHS: Record<RecordKind, string> = {
  event: 'event',
  person: 'person',
  country: 'country',
  historicalCountry: 'historical-country',
  dynasty: 'dynasty',
}

export const nav = {
  back: () => {
    if (router.canGoBack()) {
      router.back()
    } else {
      replaceHref('/(tabs)')
    }
  },
  toHome: () => replaceHref('/(tabs)'),
  toLogin: () => replaceHref('/login'),
  toSearch: (initialQuery?: string) =>
    pushHref(
      initialQuery
        ? `/search?q=${encodeURIComponent(initialQuery)}`
        : '/search',
    ),
  toBookmarks: () => pushHref('/bookmarks'),
  /** 한 해 펼쳐 보기 — 기원전은 음수 */
  toYear: (year: number) => pushHref(`/year/${year}`),
  /** 기록 돌보기 — 이상한 곳과 빈 칸 */
  toCare: () => pushHref('/care'),
  toCareGap: (gap: string) => pushHref(`/care/${gap}`),
  toAiCopilot: () => pushHref('/ai-copilot'),
  toRecord: (kind: RecordKind, id: string) =>
    pushHref(`/${RECORD_PATHS[kind]}/${encodeURIComponent(id)}`),
  toEventDetail: (id: string, tab?: 'timeline') =>
    pushHref(`/event/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`),
  /** 앞뒤 사건으로 옮겨 갈 때 — 뒤로 가기가 길게 쌓이지 않는다 */
  replaceEventDetail: (id: string) =>
    replaceHref(`/event/${encodeURIComponent(id)}`),
  toEventCreate: (presetCountryId?: string, presetParentId?: string) => {
    const params = new URLSearchParams()
    if (presetCountryId) params.set('countryId', presetCountryId)
    if (presetParentId) params.set('parentId', presetParentId)
    const qs = params.toString()
    pushHref(qs ? `/event/form?${qs}` : '/event/form')
  },
  /** 이름을 미리 적어 둔 새 사건 */
  toEventCreateNamed: (title: string) =>
    pushHref(`/event/form?title=${encodeURIComponent(title)}`),
  /** step — 고칠 칸이 있는 단계를 바로 연다 */
  toEventEdit: (id: string, step?: 'basic' | 'participants' | 'story') =>
    pushHref(
      `/event/form?id=${encodeURIComponent(id)}${step ? `&step=${step}` : ''}`,
    ),
  toPersonDetail: (id: string) => pushHref(`/person/${encodeURIComponent(id)}`),
  toPersonCreate: (presetCountryId?: string, presetDynastyId?: string) => {
    const params = new URLSearchParams()
    if (presetCountryId) params.set('countryId', presetCountryId)
    if (presetDynastyId) params.set('dynastyId', presetDynastyId)
    const qs = params.toString()
    pushHref(qs ? `/person/form?${qs}` : '/person/form')
  },
  toPersonEdit: (id: string, step?: 'name' | 'life' | 'belong' | 'story') =>
    pushHref(
      `/person/form?id=${encodeURIComponent(id)}${step ? `&step=${step}` : ''}`,
    ),
  toCountryDetail: (id: string) =>
    pushHref(`/country/${encodeURIComponent(id)}`),
  toHistoricalCountryDetail: (id: string) =>
    pushHref(`/historical-country/${encodeURIComponent(id)}`),
  toDynastyDetail: (id: string) =>
    pushHref(`/dynasty/${encodeURIComponent(id)}`),
}
