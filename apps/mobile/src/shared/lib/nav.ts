import { router, type Href } from 'expo-router'

function pushHref(path: string) {
  router.push(path as Href)
}

function replaceHref(path: string) {
  router.replace(path as Href)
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
  toAiCopilot: () => pushHref('/ai-copilot'),
  toEventDetail: (id: string, tab?: 'timeline') =>
    pushHref(`/event/${encodeURIComponent(id)}${tab ? `?tab=${tab}` : ''}`),
  toEventCreate: (presetCountryId?: string, presetParentId?: string) => {
    const params = new URLSearchParams()
    if (presetCountryId) params.set('countryId', presetCountryId)
    if (presetParentId) params.set('parentId', presetParentId)
    const qs = params.toString()
    pushHref(qs ? `/event/form?${qs}` : '/event/form')
  },
  toEventEdit: (id: string) =>
    pushHref(`/event/form?id=${encodeURIComponent(id)}`),
  toPersonDetail: (id: string) => pushHref(`/person/${encodeURIComponent(id)}`),
  toPersonCreate: (presetCountryId?: string, presetDynastyId?: string) => {
    const params = new URLSearchParams()
    if (presetCountryId) params.set('countryId', presetCountryId)
    if (presetDynastyId) params.set('dynastyId', presetDynastyId)
    const qs = params.toString()
    pushHref(qs ? `/person/form?${qs}` : '/person/form')
  },
  toPersonEdit: (id: string) =>
    pushHref(`/person/form?id=${encodeURIComponent(id)}`),
  toCountryDetail: (id: string) =>
    pushHref(`/country/${encodeURIComponent(id)}`),
  toHistoricalCountryDetail: (id: string) =>
    pushHref(`/historical-country/${encodeURIComponent(id)}`),
  toDynastyDetail: (id: string) =>
    pushHref(`/dynasty/${encodeURIComponent(id)}`),
}
