export type JurisdictionGeometryType = 'POLYGON' | 'LINE'

export interface JurisdictionGeometry {
  type: JurisdictionGeometryType
  coordinates: Array<[number, number]>
  color?: string | null
}

export interface GarrisonMapPoint {
  lat: number
  lng: number
  label?: string | null
}

export interface SubUnitMapPin {
  id: string
  name: string
  abbreviation?: string | null
  unitTypeLabel?: string | null
  garrison?: string | null
  lat: number
  lng: number
}

/** 같은 사건의 인접 분할 조각 등 지도 편집 중 밑그림으로 띄울 참고 도형 */
export interface JurisdictionReferenceShape {
  id: string
  label: string
  color: string
  type: JurisdictionGeometryType
  coordinates: Array<[number, number]>
}
