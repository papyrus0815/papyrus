/**
 * 참여 국가 지도의 셈 — 어느 나라를 지도에 세울지, 어디를 비출지, 이름표를 어디까지 펼지.
 */
import {
  type CountryHintYearRange,
  isHintYearRangeUsable,
  matchesHintYearRange,
} from '@/shared/lib/country-picker-filter'

import { type Land, landCodeOf, type PlaneBox, type PlanePoint, project } from './world-land'

export type CountryPickScope = 'all' | 'modern' | 'historical'

export interface ModernPickSource {
  id: string
  name: string
  flagEmoji?: string | null
  isoCode?: string | null
}

export interface HistoricalPickSource {
  id: string
  name: string
  stateType?: string | null
  startEra?: string | null
  startYear?: number | null
  endEra?: string | null
  endYear?: number | null
  /** Decimal은 문자열로 온다 */
  latitude?: number | string | null
  longitude?: number | string | null
  parentModernCountryIds?: string[] | null
}

export interface CountryPin {
  key: string
  countryId?: string
  historicalCountryId?: string
  name: string
  flagEmoji: string | null
  /** 이 나라가 있던 땅(오늘날 국경) — world-atlas 숫자 코드 */
  landCodes: string[]
  point: PlanePoint
  /** 작을수록 먼저 이름표를 편다 */
  rank: number
  /** 같은 자리에 선 나라끼리 아래로 쌓는 순번 */
  stack: number
}

const RANK_BY_STATE_TYPE: Record<string, number> = {
  EMPIRE: 1,
  NOMADIC_EMPIRE: 1,
  CALIPHATE: 1,
  KINGDOM: 2,
  SULTANATE: 2,
  KHANATE: 2,
  SHOGUNATE: 2,
  FEDERATION: 2,
  REPUBLIC: 2,
  CONFEDERATION: 2,
}

/** 이 해부터는 '전체'에 오늘날 나라도 함께 세운다 */
const MODERN_FROM = 1945

export function buildCountryPins(input: {
  modern: readonly ModernPickSource[]
  historical: readonly HistoricalPickSource[]
  scope: CountryPickScope
  yearRange: CountryHintYearRange | null
  selectedKeys: ReadonlySet<string>
  lands: readonly Land[] | null
}): { pins: CountryPin[]; unplaced: string[] } {
  const { modern, historical, scope, yearRange, selectedKeys, lands } = input
  const hasYear = isHintYearRangeUsable(yearRange)
  const lastYear = yearRange?.endYear ?? yearRange?.startYear ?? null
  const showModern =
    scope === 'modern' ||
    (scope === 'all' && (!hasYear || (lastYear != null && lastYear >= MODERN_FROM)))
  const landByCode = new Map((lands ?? []).map((land) => [land.code, land]))
  const codeByModernId = new Map(
    modern.map((country) => [country.id, landCodeOf(country.isoCode)]),
  )
  const pins: CountryPin[] = []
  const unplaced: string[] = []

  for (const country of historical) {
    const key = `h:${country.id}`
    const inScope = scope !== 'modern' && hasYear && matchesHintYearRange(country as never, yearRange)
    if (!inScope && !selectedKeys.has(key)) continue
    if (country.latitude == null || country.longitude == null) {
      unplaced.push(country.name)
      continue
    }
    pins.push({
      key,
      historicalCountryId: country.id,
      name: country.name,
      flagEmoji: null,
      landCodes: (country.parentModernCountryIds ?? [])
        .map((id) => codeByModernId.get(id))
        .filter((code): code is string => Boolean(code)),
      point: project(Number(country.latitude), Number(country.longitude)),
      rank: RANK_BY_STATE_TYPE[country.stateType ?? ''] ?? 3,
      stack: 0,
    })
  }
  for (const country of modern) {
    const key = `m:${country.id}`
    if (!showModern && !selectedKeys.has(key)) continue
    const code = codeByModernId.get(country.id)
    const land = code ? landByCode.get(code) : undefined
    if (!land) {
      // 땅 자료를 아직 못 받았으면 '자리 없음'이 아니라 기다리는 중
      if (lands) unplaced.push(country.name)
      continue
    }
    pins.push({
      key,
      countryId: country.id,
      name: country.name,
      flagEmoji: country.flagEmoji?.trim() || null,
      landCodes: [land.code],
      point: land.center,
      rank: 2,
      stack: 0,
    })
  }

  pins.sort((first, second) => first.rank - second.rank || first.name.localeCompare(second.name, 'ko'))
  const seats = new Map<string, number>()
  for (const pin of pins) {
    // 같은 도시에 수도를 둔 나라들(예: 베를린의 프로이센·독일 연방)
    const seat = `${pin.point.x.toFixed(0)},${pin.point.y.toFixed(0)}`
    pin.stack = seats.get(seat) ?? 0
    seats.set(seat, pin.stack + 1)
  }
  return { pins, unplaced }
}

// ── 비추는 자리 ─────────────────────────────────────────────────────────────

export interface MapView {
  center: PlanePoint
  /** 평면 1단위가 화면 몇 픽셀인가 */
  scale: number
}

export const MAX_SCALE = 26

export function fitBox(box: PlaneBox, width: number, height: number, padding = 0.12): MapView {
  const boxWidth = Math.max(box.maxX - box.minX, 6) * (1 + padding * 2)
  const boxHeight = Math.max(box.maxY - box.minY, 6) * (1 + padding * 2)
  return {
    center: { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
    scale: Math.min(width / boxWidth, height / boxHeight, MAX_SCALE),
  }
}

const areaBox = (south: number, north: number, west: number, east: number): PlaneBox => ({
  minX: project(0, west).x,
  maxX: project(0, east).x,
  minY: project(north, 0).y,
  maxY: project(south, 0).y,
})

export const MAP_AREAS = [
  { key: 'world', label: '세계', box: areaBox(-34, 66, -128, 158) },
  { key: 'europe', label: '유럽', box: areaBox(36, 60, -11, 40) },
  { key: 'east-asia', label: '동아시아', box: areaBox(18, 48, 96, 146) },
  { key: 'west-asia', label: '중동·인도', box: areaBox(8, 42, 26, 92) },
  { key: 'americas', label: '아메리카', box: areaBox(-50, 54, -125, -35) },
  { key: 'africa', label: '아프리카', box: areaBox(-34, 36, -18, 52) },
] as const

export type MapAreaKey = (typeof MAP_AREAS)[number]['key']

// ── 이름표 ─────────────────────────────────────────────────────────────────

export const PIN_HEIGHT = 24
export const pinLabelWidth = (pin: Pick<CountryPin, 'name' | 'flagEmoji'>) =>
  Array.from(pin.name).reduce((sum, letter) => sum + (letter.charCodeAt(0) > 255 ? 11.6 : 7), 0) +
  (pin.flagEmoji ? 38 : 20)

/**
 * 서로 겹치지 않는 만큼만 이름을 편다 — 못 편 나라는 점으로 남고, 다가가면(확대·마우스) 이름이 나온다.
 * 고른 나라는 먼저 펴고, 제자리가 막혔으면 옆·위·아래로 비켜서라도 편다.
 * 돌려주는 값은 핀에서 이름표가 비켜난 거리.
 */
export function openLabels(
  placed: ReadonlyArray<{ pin: CountryPin; left: number; top: number; selected: boolean }>,
  width: number,
  height: number,
): Map<string, { dx: number; dy: number }> {
  const taken: Array<{ left: number; right: number; top: number; bottom: number }> = []
  const opened = new Map<string, { dx: number; dy: number }>()
  const ordered = [...placed].sort(
    (first, second) =>
      Number(second.selected) - Number(first.selected) || first.pin.rank - second.pin.rank,
  )
  for (const { pin, left, top, selected } of ordered) {
    const half = pinLabelWidth(pin) / 2
    const aside = half + 12
    const spots = selected
      ? [
          { dx: 0, dy: 0 },
          { dx: aside, dy: 0 },
          { dx: -aside, dy: 0 },
          { dx: 0, dy: PIN_HEIGHT + 6 },
          { dx: 0, dy: -PIN_HEIGHT - 6 },
        ]
      : [{ dx: 0, dy: 0 }]
    for (const spot of spots) {
      const box = {
        left: left + spot.dx - half - 2,
        right: left + spot.dx + half + 2,
        top: top + spot.dy - PIN_HEIGHT / 2 - 2,
        bottom: top + spot.dy + PIN_HEIGHT / 2 + 2,
      }
      // 위아래로 잘린 이름표는 읽히지 않는다
      if (box.right < 0 || box.left > width || box.top < 0 || box.bottom > height) continue
      const clear = taken.every(
        (other) =>
          box.right <= other.left ||
          box.left >= other.right ||
          box.bottom <= other.top ||
          box.top >= other.bottom,
      )
      if (!clear) continue
      opened.set(pin.key, spot)
      taken.push(box)
      break
    }
  }
  return opened
}
