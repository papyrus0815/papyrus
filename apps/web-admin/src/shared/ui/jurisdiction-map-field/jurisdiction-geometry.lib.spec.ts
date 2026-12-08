import {
  computeSphericalPolygonAreaKm2,
  parseGeoJsonToGeometry,
  snapToReferenceVertex,
} from './jurisdiction-geometry.lib'

describe('jurisdiction-geometry.lib — 다각형 구면 면적 · 자석 스냅 · GeoJSON 파싱', () => {
  it('WGS84 구면 다각형 면적(km²)을 합리적인 오차 안에서 계산한다', () => {
    // 북위 50~51°, 동경 10~11° (튀링겐 부근 1°×1° 격자: 약 111km × 70.7km ≈ 7,850 km²)
    const areaKm2 = computeSphericalPolygonAreaKm2([
      [50.0, 10.0],
      [51.0, 10.0],
      [51.0, 11.0],
      [50.0, 11.0],
    ])
    expect(areaKm2).not.toBeNull()
    expect(areaKm2!).toBeGreaterThan(7500)
    expect(areaKm2!).toBeLessThan(8200)
    expect(computeSphericalPolygonAreaKm2([[50, 10], [51, 11]])).toBeNull()
  })

  it('인접 분할 조각 꼭짓점 근처 클릭 시 자석처럼 해당 좌표로 스냅한다', () => {
    const referenceVertices: Array<[number, number]> = [
      [51.22, 10.45],
      [51.18, 11.77],
    ]
    const nearHit = snapToReferenceVertex([51.225, 10.454], referenceVertices, 8)
    expect(nearHit).toEqual({ point: [51.22, 10.45], snapped: true })

    const farMiss = snapToReferenceVertex([52.5, 13.4], referenceVertices, 8)
    expect(farMiss).toEqual({ point: [52.5, 13.4], snapped: false })
  })

  it('외부 GeoJSON Feature(Polygon·LineString)를 [lat, lng] 도형으로 파싱한다', () => {
    const polygonGeo = parseGeoJsonToGeometry(
      JSON.stringify({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [10.41, 51.15],
              [11.49, 51.22],
              [11.1, 50.61],
              [10.41, 51.15],
            ],
          ],
        },
      }),
    )
    expect(polygonGeo).toEqual({
      type: 'POLYGON',
      coordinates: [
        [51.15, 10.41],
        [51.22, 11.49],
        [50.61, 11.1],
      ],
    })
  })
})
