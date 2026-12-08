import { extractSimplifiedBoundaryGeometry } from '../../city/application/city.service'
import {
  type CountryCandidateRef,
  resolveTerritoryParty,
} from './ai-event-territory-assist.service'

describe('resolveTerritoryParty — 영토 이전 AI 주체 매칭', () => {
  const candidates: CountryCandidateRef[] = [
    {
      countryId: null,
      historicalCountryId: 'hc-thu',
      name: '튀링겐 왕국',
      aliases: ['Thuringia'],
      isEventParticipant: true,
      startSignedYear: 400,
      endSignedYear: 531,
    },
    {
      countryId: null,
      historicalCountryId: 'hc-fra-early',
      name: '프랑크 왕국',
      aliases: ['Francia'],
      isEventParticipant: true,
      startSignedYear: 481,
      endSignedYear: 843,
    },
    {
      countryId: 'mc-de',
      historicalCountryId: null,
      name: '독일',
      aliases: ['Germany'],
      isEventParticipant: false,
      startSignedYear: null,
      endSignedYear: null,
    },
  ]

  const byRefCode = new Map<string, CountryCandidateRef>([
    ['C1', candidates[0]!],
    ['C2', candidates[1]!],
  ])

  it('참여국 참조 코드(C1·C2)와 국호("튀링겐" → "튀링겐 왕국")를 정식 역사 국가로 매칭한다', () => {
    expect(resolveTerritoryParty('c1', candidates, byRefCode, 531)).toEqual({
      countryId: null,
      historicalCountryId: 'hc-thu',
      name: '튀링겐 왕국',
      matched: true,
    })

    expect(resolveTerritoryParty('튀링겐', candidates, byRefCode, 531)).toEqual({
      countryId: null,
      historicalCountryId: 'hc-thu',
      name: '튀링겐 왕국',
      matched: true,
    })
  })

  it('DB에 없는 고대 부족·자유시("작센족")는 누락하지 않고 자유 이름으로 보존한다', () => {
    expect(resolveTerritoryParty('작센족', candidates, byRefCode, 531)).toEqual({
      countryId: null,
      historicalCountryId: null,
      name: '작센족',
      matched: false,
    })
  })
})

describe('extractSimplifiedBoundaryGeometry — OSM GeoJSON 단순화 변환', () => {
  it('GeoJSON Polygon([lng, lat])을 [lat, lng] 순서의 POLYGON으로 변환하고 닫힘 중복점을 제거한다', () => {
    const result = extractSimplifiedBoundaryGeometry({
      type: 'Polygon',
      coordinates: [
        [
          [10.41, 51.15],
          [11.49, 51.22],
          [11.1, 50.61],
          [10.41, 51.15],
        ],
      ],
    })
    expect(result).toEqual({
      type: 'POLYGON',
      coordinates: [
        [51.15, 10.41],
        [51.22, 11.49],
        [50.61, 11.1],
      ],
    })
  })

  it('GeoJSON LineString(강·경계선)을 LINE으로 변환한다', () => {
    const result = extractSimplifiedBoundaryGeometry({
      type: 'LineString',
      coordinates: [
        [10.45, 51.22],
        [11.77, 51.18],
      ],
    })
    expect(result).toEqual({
      type: 'LINE',
      coordinates: [
        [51.22, 10.45],
        [51.18, 11.77],
      ],
    })
  })
})
