/**
 * Event Form Entities - Data Loading Hook
 * FSD: entities/event-form/model
 *
 * 폼에 필요한 엔티티 데이터를 로드합니다.
 * refetch()로 최신 데이터를 다시 불러올 수 있음 (예: 인물 등록 모달 닫은 뒤 엔티티 연결에서 검색 시).
 *
 * `only` 옵션으로 **필요한 엔티티만** 받을 수 있습니다. 사건 기본 정보 폼처럼 3종만 쓰는
 * 화면이 8개 API(그중 `getAllEvents()`는 사건 전량 조회)를 매번 부르던 낭비를 없앱니다.
 *
 * ⚠️ 부분 로드 결과는 **절대 공용 캐시에 쓰지 않습니다**. 캐시는 모듈 전역 단일 스냅샷이라
 * 부분 스냅샷을 써 넣으면, 8종을 전부 기대하는 화면(국가 상세의 사건 등록 폼 등)이
 * 그 캐시를 집어 빈 배열을 받게 됩니다. 부분 로드는 캐시를 *읽기만* 합니다.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { useSessionStore } from '@/entities/session/session.store'

import { getAllCountries, type CountryResponseDto } from '@/shared/api/countries'
import { dynastyApi, type Dynasty } from '@/shared/api/dynasty'
import { getAllEvents, type EventResponseDto } from '@/shared/api/events'
import { getAllHistoricalCountries, type HistoricalCountryResponseDto } from '@/shared/api/historical-countries'
import { militaryUnitApi, type MilitaryUnit } from '@/shared/api/military-unit'
import { getAllPersons, type PersonResponseDto } from '@/shared/api/persons'
import { politicalPartyApi, type PoliticalParty } from '@/shared/api/political-party'

/**
 * 폼 진입마다 8개 API를 다시 호출하던 성능 부담을 줄이기 위한 세션-내 메모리 캐시.
 * TTL 안에는 마지막 응답을 즉시 반환하고, 만료 후엔 다시 가져옴.
 * 명시적 refetch()는 캐시를 무시하고 다시 받음.
 */
const CACHE_TTL_MS = 60_000

interface EntitiesSnapshot {
  availablePersons: PersonResponseDto[]
  availableCountries: CountryResponseDto[]
  availableHistoricalCountries: HistoricalCountryResponseDto[]
  availableMilitaryUnits: MilitaryUnit[]
  availableEvents: EventResponseDto[]
  availableDynasties: Dynasty[]
  availablePoliticalParties: PoliticalParty[]
}

/** `only`로 지정 가능한 엔티티 키 */
export type FormEntityKey =
  | 'persons'
  | 'countries'
  | 'historicalCountries'
  | 'militaryUnits'
  | 'events'
  | 'dynasties'
  | 'politicalParties'

export const ALL_FORM_ENTITY_KEYS: readonly FormEntityKey[] = [
  'persons',
  'countries',
  'historicalCountries',
  'militaryUnits',
  'events',
  'dynasties',
  'politicalParties',
]

export interface UseFormEntitiesOptions {
  /**
   * 로드할 엔티티. 미지정이면 7종 전부.
   * 부분 지정 시 나머지는 빈 배열로 남고 네트워크 호출도 하지 않는다.
   */
  only?: readonly FormEntityKey[]
}

const emptySnapshot = (): EntitiesSnapshot => ({
  availablePersons: [],
  availableCountries: [],
  availableHistoricalCountries: [],
  availableMilitaryUnits: [],
  availableEvents: [],
  availableDynasties: [],
  availablePoliticalParties: [],
})

let cachedSnapshot: EntitiesSnapshot | null = null
let cachedAt = 0
/**
 * 캐시가 누구 세션 것인지 — 국가·인물은 계정별 소유라, 같은 탭에서 계정을 바꾸면 이전 계정 목록을
 * 돌려주면 안 된다. 계정 id 대신 액세스 토큰을 키로 쓴다(토큰 갱신 때 한 번 더 받는 정도는 감수).
 */
let cachedFor: string | null = null
/** 전체 로드 전용 in-flight 공유. 부분 로드는 키 조합이 달라 공유하지 않는다. */
let inflightFull: Promise<EntitiesSnapshot> | null = null
let inflightFor: string | null = null

interface FormEntitiesSubscriber {
  requestedKeys: ReadonlySet<FormEntityKey>
  upsertHistoricalCountry: (country: HistoricalCountryResponseDto) => void
  upsertCountry: (country: CountryResponseDto) => void
  reloadKeys: (keys: readonly FormEntityKey[]) => void
}

const subscribers = new Set<FormEntitiesSubscriber>()

const pendingUpsertedHistorical = new Map<
  string,
  {
    session: string | null
    country: HistoricalCountryResponseDto
    at: number
  }
>()
const pendingUpsertedCountries = new Map<
  string,
  {
    session: string | null
    country: CountryResponseDto
    at: number
  }
>()

function mergeById<Item extends { id: string }>(
  list: ReadonlyArray<Item>,
  incoming: Item,
): Item[] {
  const existingIndex = list.findIndex((entry) => entry.id === incoming.id)
  if (existingIndex === -1) {
    return [incoming, ...list]
  }
  return list.map((entry, idx) =>
    idx === existingIndex ? { ...entry, ...incoming } : entry,
  )
}

function applyPendingHistoricalUpserts(
  fetchedList: HistoricalCountryResponseDto[],
): HistoricalCountryResponseDto[] {
  if (pendingUpsertedHistorical.size === 0) return fetchedList
  const sessionKey = currentSessionKey()
  const now = Date.now()
  let merged = fetchedList
  for (const [countryId, record] of pendingUpsertedHistorical.entries()) {
    if (record.session !== sessionKey || now - record.at >= CACHE_TTL_MS) {
      pendingUpsertedHistorical.delete(countryId)
      continue
    }
    if (merged.some((item) => item.id === countryId)) {
      pendingUpsertedHistorical.delete(countryId)
      continue
    }
    merged = mergeById(merged, record.country)
  }
  return merged
}

function applyPendingCountryUpserts(
  fetchedList: CountryResponseDto[],
): CountryResponseDto[] {
  if (pendingUpsertedCountries.size === 0) return fetchedList
  const sessionKey = currentSessionKey()
  const now = Date.now()
  let merged = fetchedList
  for (const [countryId, record] of pendingUpsertedCountries.entries()) {
    if (record.session !== sessionKey || now - record.at >= CACHE_TTL_MS) {
      pendingUpsertedCountries.delete(countryId)
      continue
    }
    if (merged.some((item) => item.id === countryId)) {
      pendingUpsertedCountries.delete(countryId)
      continue
    }
    merged = mergeById(merged, record.country)
  }
  return merged
}

/**
 * 사건 등록 중(인라인 AI 초안 등록·피커 내 역사국가 등록 등) 새로 만든 역사국가를
 * 마운트된 모든 `useFormEntities` 인스턴스와 전역 스냅샷에 0ms 즉시 반영한다.
 */
export function upsertFormHistoricalCountry(
  country: HistoricalCountryResponseDto,
): void {
  const sessionKey = currentSessionKey()
  pendingUpsertedHistorical.set(country.id, {
    session: sessionKey,
    country,
    at: Date.now(),
  })
  if (cachedSnapshot && cachedFor === sessionKey) {
    cachedSnapshot = {
      ...cachedSnapshot,
      availableHistoricalCountries: mergeById(
        cachedSnapshot.availableHistoricalCountries,
        country,
      ),
    }
  }
  subscribers.forEach((subscriber) => {
    if (subscriber.requestedKeys.has('historicalCountries')) {
      subscriber.upsertHistoricalCountry(country)
    }
  })
}

/**
 * 새로 만든 현대 국가를 마운트된 모든 `useFormEntities` 인스턴스와 전역 스냅샷에 즉시 반영한다.
 */
export function upsertFormCountry(country: CountryResponseDto): void {
  const sessionKey = currentSessionKey()
  pendingUpsertedCountries.set(country.id, {
    session: sessionKey,
    country,
    at: Date.now(),
  })
  if (cachedSnapshot && cachedFor === sessionKey) {
    cachedSnapshot = {
      ...cachedSnapshot,
      availableCountries: mergeById(cachedSnapshot.availableCountries, country),
    }
  }
  subscribers.forEach((subscriber) => {
    if (subscriber.requestedKeys.has('countries')) {
      subscriber.upsertCountry(country)
    }
  })
}

/**
 * 지정한 엔티티(생략 시 전체)의 60초 모듈 캐시를 만료시키고,
 * 현재 마운트된 `useFormEntities` 인스턴스가 해당 키를 백그라운드에서 다시 불러오게 한다.
 */
export function invalidateFormEntities(
  keys: readonly FormEntityKey[] = ALL_FORM_ENTITY_KEYS,
): void {
  if (keys.length === 0) return
  cachedAt = 0
  subscribers.forEach((subscriber) => {
    const overlapping = keys.filter((key) => subscriber.requestedKeys.has(key))
    if (overlapping.length > 0) {
      subscriber.reloadKeys(overlapping)
    }
  })
}

const currentSessionKey = (): string | null => useSessionStore.getState().token ?? null

/** 지금 세션의 신선한 캐시만 쓴다 */
const readFreshCache = (): EntitiesSnapshot | null =>
  cachedSnapshot &&
  cachedFor === currentSessionKey() &&
  Date.now() - cachedAt < CACHE_TTL_MS
    ? cachedSnapshot
    : null

/** 키별 fetch + 스냅샷 슬롯 대응표 — 새 엔티티 추가 시 여기 한 곳만 늘리면 된다. */
const LOADERS: {
  [Key in FormEntityKey]: (snapshot: EntitiesSnapshot) => Promise<void>
} = {
  persons: async (snapshot) => {
    snapshot.availablePersons = await getAllPersons()
  },
  countries: async (snapshot) => {
    snapshot.availableCountries = applyPendingCountryUpserts(
      await getAllCountries(),
    )
  },
  historicalCountries: async (snapshot) => {
    snapshot.availableHistoricalCountries = applyPendingHistoricalUpserts(
      await getAllHistoricalCountries(),
    )
  },
  militaryUnits: async (snapshot) => {
    snapshot.availableMilitaryUnits = await militaryUnitApi.getAll()
  },
  events: async (snapshot) => {
    snapshot.availableEvents = await getAllEvents()
  },
  dynasties: async (snapshot) => {
    snapshot.availableDynasties = await dynastyApi.getAll()
  },
  politicalParties: async (snapshot) => {
    snapshot.availablePoliticalParties = await politicalPartyApi.getAll()
  },
}

/**
 * 요청한 키만 병렬 로드. 개별 실패는 빈 배열로 흡수(기존 allSettled 동작 유지) —
 * 한 엔티티가 죽어도 폼 전체가 못 열리는 일은 없어야 한다.
 */
const fetchEntities = async (
  keys: readonly FormEntityKey[],
): Promise<EntitiesSnapshot> => {
  const snapshot = emptySnapshot()
  await Promise.allSettled(keys.map((key) => LOADERS[key](snapshot)))
  return snapshot
}

export const useFormEntities = (options?: UseFormEntitiesOptions) => {
  /**
   * `only`를 인라인 배열로 넘겨도 매 렌더 새 참조가 되지 않도록 정렬·직렬화한 키로 고정.
   * 이 문자열이 곧 로드 단위의 정체성이다.
   */
  const onlyKey = useMemo(() => {
    const keys = options?.only ? [...options.only] : [...ALL_FORM_ENTITY_KEYS]
    return keys.sort().join(',')
  }, [options?.only])

  const requestedKeys = useMemo(
    () => onlyKey.split(',') as FormEntityKey[],
    [onlyKey],
  )
  const requestedKeySet = useMemo(
    () => new Set<FormEntityKey>(requestedKeys),
    [requestedKeys],
  )
  const isFullLoad = requestedKeys.length === ALL_FORM_ENTITY_KEYS.length

  // 다른 세션(계정)의 캐시는 첫 화면에도 내보이지 않는다
  const [snapshot, setSnapshot] = useState<EntitiesSnapshot>(() =>
    cachedSnapshot && cachedFor === currentSessionKey() ? cachedSnapshot : emptySnapshot(),
  )
  // 신선한 캐시가 있으면 초기 로딩 표시도 띄우지 않음(전체 캐시는 부분 요청도 덮는다)
  const [isLoading, setIsLoading] = useState(() => !readFreshCache())

  const loadEntities = useCallback(
    async (force = false) => {
      // 신선한 전체 캐시가 있으면 즉시 반환 — 부분 요청도 전체 캐시로 충족된다.
      const fresh = force ? null : readFreshCache()
      if (fresh) {
        setSnapshot(fresh)
        setIsLoading(false)
        return
      }
      setIsLoading(true)
      try {
        if (isFullLoad) {
          // 동시에 여러 마운트가 있어도 1개의 fetch만 돔
          const sessionKey = currentSessionKey()
          // 다른 세션이 띄운 fetch는 이어받지 않는다
          if (!inflightFull || inflightFor !== sessionKey) {
            inflightFull = fetchEntities(ALL_FORM_ENTITY_KEYS)
            inflightFor = sessionKey
          }
          try {
            const loaded = await inflightFull
            cachedSnapshot = loaded
            cachedAt = Date.now()
            cachedFor = sessionKey
            setSnapshot(loaded)
          } finally {
            inflightFull = null
            inflightFor = null
          }
        } else {
          // 부분 로드 — 공용 캐시에 쓰지 않는다(전역 단일 스냅샷 오염 방지).
          setSnapshot(await fetchEntities(requestedKeys))
        }
      } finally {
        setIsLoading(false)
      }
    },
    [isFullLoad, requestedKeys],
  )

  useEffect(() => {
    loadEntities()
  }, [loadEntities])

  useEffect(() => {
    const subscriber: FormEntitiesSubscriber = {
      requestedKeys: requestedKeySet,
      upsertHistoricalCountry: (country) => {
        setSnapshot((previous) => ({
          ...previous,
          availableHistoricalCountries: mergeById(
            previous.availableHistoricalCountries,
            country,
          ),
        }))
      },
      upsertCountry: (country) => {
        setSnapshot((previous) => ({
          ...previous,
          availableCountries: mergeById(previous.availableCountries, country),
        }))
      },
      reloadKeys: (keysToReload) => {
        void (async () => {
          const partial = emptySnapshot()
          const results = await Promise.allSettled(
            keysToReload.map((key) => LOADERS[key](partial)),
          )
          const fulfilledKeys = keysToReload.filter(
            (_, idx) => results[idx]?.status === 'fulfilled',
          )
          if (fulfilledKeys.length === 0) return
          setSnapshot((previous) => {
            const next = { ...previous }
            for (const key of fulfilledKeys) {
              if (key === 'persons') next.availablePersons = partial.availablePersons
              else if (key === 'countries') next.availableCountries = partial.availableCountries
              else if (key === 'historicalCountries') {
                next.availableHistoricalCountries =
                  partial.availableHistoricalCountries
              } else if (key === 'militaryUnits') {
                next.availableMilitaryUnits = partial.availableMilitaryUnits
              } else if (key === 'events') next.availableEvents = partial.availableEvents
              else if (key === 'dynasties') next.availableDynasties = partial.availableDynasties
              else if (key === 'politicalParties') {
                next.availablePoliticalParties = partial.availablePoliticalParties
              }
            }
            return next
          })
        })()
      },
    }
    subscribers.add(subscriber)
    return () => {
      subscribers.delete(subscriber)
    }
  }, [requestedKeySet])

  return {
    availablePersons: snapshot.availablePersons,
    availableCountries: snapshot.availableCountries,
    availableHistoricalCountries: snapshot.availableHistoricalCountries,
    availableMilitaryUnits: snapshot.availableMilitaryUnits,
    availableEvents: snapshot.availableEvents,
    availableDynasties: snapshot.availableDynasties,
    availablePoliticalParties: snapshot.availablePoliticalParties,
    isLoading,
    /** 강제 새로고침 — 캐시 TTL 무시하고 다시 받음 */
    refetch: () => loadEntities(true),
  }
}
