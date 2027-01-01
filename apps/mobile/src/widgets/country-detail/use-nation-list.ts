import { useQuery } from '@tanstack/react-query'
import { qk } from '@/src/shared/api/endpoints'

/** 나라에 딸린 기록 한 가지 — 탭을 열 때 받아 온다 */
export function useNationList<Item>(
  nationId: string,
  what: string,
  load: () => Promise<Item[]>,
  enabled = true,
) {
  const query = useQuery({
    queryKey: qk.nationRecords.of(nationId, what),
    queryFn: load,
    enabled,
  })
  return { ...query, items: query.data ?? [] }
}

interface ListState {
  isLoading: boolean
  isError: boolean
  error: unknown
  refetch: () => unknown
}

/** 한 탭에 모인 기록들의 형편 — 하나라도 못 받았으면 비었다고 말하지 않는다 */
export function summarizeLists(lists: readonly ListState[]) {
  const failed = lists.filter((list) => list.isError)
  return {
    isLoading: lists.some((list) => list.isLoading),
    error: failed[0]?.error ?? null,
    isError: failed.length > 0,
    retry: () => failed.forEach((list) => void list.refetch()),
  }
}
