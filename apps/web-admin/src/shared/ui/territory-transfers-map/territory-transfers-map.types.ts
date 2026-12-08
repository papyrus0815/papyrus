import type { JurisdictionGeometry } from '@/shared/ui/jurisdiction-map-field'

export interface TerritoryMapShapeItem {
  id: string
  regionName: string
  geometry: JurisdictionGeometry
  color: string
  groupKey: string
  groupLabel: string
  headline: string
  subline: string
  meta?: string | null
}

/** 분할·이전 수혜국 구분 팔레트 — 시각적으로 대비가 뚜렷한 8색 */
export const TERRITORY_PARTY_PALETTE = [
  '#2563eb', // blue
  '#d97706', // amber
  '#059669', // emerald
  '#7c3aed', // violet
  '#db2777', // pink
  '#0891b2', // cyan
  '#ea580c', // orange
  '#4f46e5', // indigo
] as const

export function hasRenderableTerritoryGeometry(
  geometry:
    | {
        type: 'POLYGON' | 'LINE'
        coordinates: ReadonlyArray<readonly [number, number]>
        color?: string | null
      }
    | null
    | undefined,
): geometry is JurisdictionGeometry {
  if (!geometry || !Array.isArray(geometry.coordinates)) return false
  if (geometry.type === 'POLYGON') return geometry.coordinates.length >= 3
  if (geometry.type === 'LINE') return geometry.coordinates.length >= 2
  return false
}
