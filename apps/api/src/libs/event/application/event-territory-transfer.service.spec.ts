import { BadRequestException } from '@nestjs/common'
import { plainToClass } from 'class-transformer'
import { validate } from 'class-validator'

import { SyncTerritoryTransfersDto } from '../presentation/dto/territory-transfer.dto'
import { normalizeInput, normalizeTerritoryGeometry, participantRolesOf } from './event-territory-transfer.service'

const base = { regionName: '왕령 프로이센', method: 'PARTITION' as const }

describe('영토 이전 — normalizeInput', () => {
  it('빈 문자열은 null, 순서는 sortOrder, 발효 시점 정밀도는 칸에서 파생', () => {
    const row = normalizeInput(
      { ...base, fromHistoricalCountryId: 'plc', toHistoricalCountryId: 'prussia', fromName: '  ', effectiveYear: 1772, effectiveMonth: 8, effectiveDay: 5 },
      2,
    )
    expect(row).toMatchObject({ fromName: null, sortOrder: 2, effectiveEra: 'AD', effectivePrecision: 'day' })
  })

  it('한쪽에 둘 이상 · 양쪽 모두 비움 · 같은 나라 · 지역 없음 · 연도 없는 월은 400', () => {
    expect(() => normalizeInput({ ...base, fromCountryId: 'a', fromName: 'b' }, 0)).toThrow(BadRequestException)
    expect(() => normalizeInput({ ...base }, 0)).toThrow('하나는 있어야')
    expect(() => normalizeInput({ ...base, fromHistoricalCountryId: 'x', toHistoricalCountryId: 'x' }, 0)).toThrow('같습니다')
    expect(() => normalizeInput({ ...base, regionName: ' ', toName: '자유시' }, 0)).toThrow('지역')
    expect(() => normalizeInput({ ...base, toName: '자유시', effectiveMonth: 3 }, 0)).toThrow('연도')
  })

  it('BC 발효 시점은 era를 지킨다', () => {
    expect(normalizeInput({ ...base, toName: 'X', effectiveEra: 'BC', effectiveYear: 241 }, 0)).toMatchObject({
      effectiveEra: 'BC',
      effectiveYear: 241,
      effectivePrecision: 'year',
      geometry: null,
    })
  })

  it('geometry 다각형·경계선을 정규화하고 잘못된 좌표는 400으로 막는다', () => {
    const polygonRow = normalizeInput(
      {
        ...base,
        fromHistoricalCountryId: 'thuringia',
        toHistoricalCountryId: 'franks',
        regionName: '운스트루트강 이남 튀링겐 본토',
        geometry: {
          type: 'POLYGON',
          coordinates: [
            [51.14891234, 10.41234567],
            [51.221, 11.498],
            [50.612, 11.103],
          ],
          color: '#2563eb',
        },
      },
      0,
    )
    expect(polygonRow.geometry).toEqual({
      type: 'POLYGON',
      coordinates: [
        [51.148912, 10.412346],
        [51.221, 11.498],
        [50.612, 11.103],
      ],
      color: '#2563eb',
    })

    const lineRow = normalizeInput(
      {
        ...base,
        toName: '작센족',
        geometry: {
          type: 'LINE',
          coordinates: [
            [51.22, 10.45],
            [51.18, 11.77],
          ],
        },
      },
      1,
    )
    expect(lineRow.geometry).toEqual({
      type: 'LINE',
      coordinates: [
        [51.22, 10.45],
        [51.18, 11.77],
      ],
    })

    expect(() =>
      normalizeInput(
        {
          ...base,
          toName: '프랑크 왕국',
          geometry: { type: 'POLYGON', coordinates: [[51.1, 10.4], [51.2, 11.4]] },
        },
        0,
      ),
    ).toThrow('최소 3개')

    expect(() =>
      normalizeInput(
        {
          ...base,
          toName: '프랑크 왕국',
          geometry: { type: 'LINE', coordinates: [[95, 10.4], [51.2, 11.4]] },
        },
        0,
      ),
    ).toThrow('WGS84')

    expect(normalizeTerritoryGeometry({ type: 'INVALID' }, '', false)).toBeNull()
  })

  it('GlobalValidationPipe(whitelist + forbidNonWhitelisted)에서도 geometry가 손실되지 않는다', async () => {
    const payload = plainToClass(SyncTerritoryTransfersDto, {
      transfers: [
        {
          fromHistoricalCountryId: 'thuringia',
          toHistoricalCountryId: 'franks',
          regionName: '운스트루트강 이남 튀링겐 본토',
          method: 'PARTITION',
          geometry: {
            type: 'POLYGON',
            coordinates: [
              [51.15, 10.41],
              [51.22, 11.49],
              [50.61, 11.1],
            ],
          },
        },
        {
          fromHistoricalCountryId: 'thuringia',
          toName: '작센족',
          regionName: '운스트루트강 이북 북튀링겐',
          method: 'PARTITION',
          geometry: null,
        },
      ],
      fillParticipants: true,
    })
    const errors = await validate(payload, {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
    expect(errors).toHaveLength(0)
    expect(payload.transfers[0]?.geometry?.coordinates).toHaveLength(3)
    expect(payload.transfers[1]?.geometry).toBeNull()
  })
})

describe('영토 이전 — participantRolesOf', () => {
  it('내주기만 = 피해국, 받기만 = 수혜국, 둘 다 = 참여국, 자유 이름은 뺀다', () => {
    const roles = participantRolesOf([
      { fromCountryId: null, fromHistoricalCountryId: 'plc', toCountryId: null, toHistoricalCountryId: 'russia' },
      { fromCountryId: null, fromHistoricalCountryId: 'plc', toCountryId: null, toHistoricalCountryId: 'prussia' },
      { fromCountryId: null, fromHistoricalCountryId: 'prussia', toCountryId: null, toHistoricalCountryId: null },
    ])
    expect(roles).toEqual([
      { countryId: null, historicalCountryId: 'plc', role: 'VICTIM' },
      { countryId: null, historicalCountryId: 'russia', role: 'BENEFICIARY' },
      { countryId: null, historicalCountryId: 'prussia', role: 'PARTICIPANT' },
    ])
  })
})
