import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { create } from 'zustand'
import {
  ALL_EVENTS_PARAMS,
  eventsApi,
  personsApi,
  qk,
} from '@/src/shared/api/endpoints'
import { readJson, writeJson } from '@/src/shared/lib/storage'
import { findDoubts, findGaps } from './care.lib'

const PASSED_KEY = 'papyrus.mobile.care_passed.v1'

interface PassedState {
  /** '괜찮아요'라고 넘긴 것. 아직 못 읽었으면 null */
  keys: string[] | null
  hydrate: () => Promise<void>
  pass: (key: string) => void
  clear: () => void
}

/** 휴대폰에만 남는다 — 기록 자체는 바뀌지 않는다 */
export const usePassedDoubts = create<PassedState>((set, get) => {
  const save = (keys: string[]) => {
    set({ keys })
    void writeJson(PASSED_KEY, keys)
  }
  return {
    keys: null,
    hydrate: async () => {
      if (get().keys !== null) return
      const stored = await readJson<string[]>(PASSED_KEY, [])
      if (get().keys === null) set({ keys: stored })
    },
    pass: (key) => save([...(get().keys ?? []), key]),
    clear: () => save([]),
  }
})

export function useCare() {
  const passed = usePassedDoubts((state) => state.keys)
  const hydrate = usePassedDoubts((state) => state.hydrate)
  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const eventsQuery = useQuery({
    queryKey: qk.events.list(ALL_EVENTS_PARAMS),
    queryFn: () => eventsApi.getEvery(ALL_EVENTS_PARAMS),
  })
  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })
  const events = eventsQuery.data
  const persons = personsQuery.data

  const found = useMemo(
    () =>
      events && persons
        ? { doubts: findDoubts(events, persons), gaps: findGaps(events, persons) }
        : null,
    [events, persons],
  )
  const queries = [eventsQuery, personsQuery]
  return {
    gaps: found?.gaps ?? null,
    doubts:
      found && passed ? found.doubts.filter((doubt) => !passed.includes(doubt.key)) : null,
    passedCount:
      found && passed ? found.doubts.filter((doubt) => passed.includes(doubt.key)).length : 0,
    error: queries.find((query) => query.isError && !query.data)?.error ?? null,
    retry: () => {
      for (const query of queries) if (query.isError) void query.refetch()
    },
  }
}
