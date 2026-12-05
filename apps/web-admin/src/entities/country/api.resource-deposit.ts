import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  type CreateResourceDepositInput,
  type ResourceDeposit,
  type ResourceItem,
  type UpdateResourceDepositInput,
  resourceApi,
  resourceDepositApi,
} from '@/shared/api/resource-deposit'

export type {
  CreateResourceDepositInput,
  ResourceDeposit,
  ResourceDepositResource,
  ResourceDepositStatus,
  ResourceDepositType,
  ResourceItem,
  UpdateResourceDepositInput,
} from '@/shared/api/resource-deposit'

export const resourceDepositKeys = {
  all: ['resource-deposits'] as const,
  byCountry: (countryId: string) =>
    ['resource-deposits', { countryId }] as const,
}

export const resourceKeys = {
  all: ['resources'] as const,
}

/** 국가별 자원 매장지 (탄전·유전·가스전·광산) */
export function useResourceDeposits(countryId: string | undefined) {
  return useQuery({
    queryKey: resourceDepositKeys.byCountry(countryId ?? ''),
    queryFn: async (): Promise<ResourceDeposit[]> => {
      if (!countryId) return []
      return await resourceDepositApi.list({ countryId })
    },
    enabled: !!countryId,
  })
}

export function useCreateResourceDeposit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateResourceDepositInput) =>
      resourceDepositApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: resourceDepositKeys.all })
    },
  })
}

export function useUpdateResourceDeposit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string
      data: UpdateResourceDepositInput
    }) => resourceDepositApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: resourceDepositKeys.all })
    },
  })
}

export function useDeleteResourceDeposit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => resourceDepositApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: resourceDepositKeys.all })
    },
  })
}

/** 자원 사전 전체 (석탄·석유·금 등) */
export function useResources(enabled = true) {
  return useQuery({
    queryKey: resourceKeys.all,
    queryFn: (): Promise<ResourceItem[]> => resourceApi.list(),
    enabled,
    staleTime: 60_000,
  })
}

/** 이름으로 자원을 찾거나 만든다 */
export function useEnsureResource() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; categoryName?: string | null }) =>
      resourceApi.ensure(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: resourceKeys.all })
    },
  })
}
