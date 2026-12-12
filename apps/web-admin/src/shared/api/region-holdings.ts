/**
 * 권역 보유 기록 API — 권역(장소 REGION) 경계와 시기별 주인.
 * 수장 지도의 영역 레이어가 `getRegionAtlas`를 한 번 받아 연도별로 자른다.
 */
import * as regionHoldingsApi from '@api/functional/region_holdings'

import { getApiConnection } from './client'

export type RegionAtlas = Awaited<ReturnType<typeof regionHoldingsApi.atlas>>
export type Region = RegionAtlas['regions'][number]
export type RegionBoundary = NonNullable<Region['boundary']>
export type RegionHolding = RegionAtlas['holdings'][number]
export type RegionHoldingKind = RegionHolding['kind']
export type RegionPartition = RegionAtlas['partitions'][number]
export type RegionHoldingInput = Parameters<typeof regionHoldingsApi.update>[2]

export const regionHoldingKeys = {
  atlas: () => ['region-holdings', 'atlas'] as const,
  byCountry: (historicalCountryId: string) =>
    ['region-holdings', 'country', historicalCountryId] as const,
}

export function getRegionAtlas(): Promise<RegionAtlas> {
  return regionHoldingsApi.atlas(getApiConnection())
}

export function getRegionHoldings(params: {
  historicalCountryId?: string
  placeId?: string
}): Promise<RegionHolding[]> {
  return regionHoldingsApi.list(
    getApiConnection(),
    params.historicalCountryId,
    params.placeId,
  )
}

export function createRegionHoldings(
  items: RegionHoldingInput[],
): Promise<RegionHolding[]> {
  return regionHoldingsApi.createMany(getApiConnection(), { items })
}

export function updateRegionHolding(
  id: string,
  input: RegionHoldingInput,
): Promise<RegionHolding> {
  return regionHoldingsApi.update(getApiConnection(), id, input)
}

export async function deleteRegionHolding(id: string): Promise<void> {
  await regionHoldingsApi.remove(getApiConnection(), id)
}
