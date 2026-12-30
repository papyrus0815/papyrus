import { countryMapView } from './country-map-view'

const france = { lat: 46, lng: 2 }

describe('countryMapView', () => {
  it('나라가 없으면 세계 지도', () => {
    expect(countryMapView([]).zoom).toBe(2)
  })
  it('한 나라면 그 나라 가까이', () => {
    expect(countryMapView([france])).toEqual({ ...france, zoom: 5 })
  })
  it('멀리 떨어질수록 넓게 비춘다', () => {
    expect(countryMapView([france, { lat: 52, lng: 5 }]).zoom).toBe(5)
    expect(countryMapView([france, { lat: 36, lng: 138 }]).zoom).toBe(2)
  })
  it('날짜 변경선을 사이에 두면 세계 지도', () => {
    expect(countryMapView([{ lat: 38, lng: -97 }, { lat: 36, lng: 138 }])).toMatchObject({ lng: 18, zoom: 2 })
  })
})
