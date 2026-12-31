import type {
  EventObservation,
  MetricDefinition,
  TerritoryMethod,
  TerritoryParty,
  TerritoryTransfer,
  TerritoryTransferInput,
} from '@/src/shared/api/event-extras.types'
import type { EventItem } from '@/src/shared/api/types'
import type { SideMembers } from './participants.lib'

const UNIT_SUFFIX: Record<string, string> = {
  person: '명',
  vessel: '척',
  aircraft: '대',
  tank: '대',
  afv: '대',
  gun: '문',
  munition: '발',
  drone: '기',
  sortie: '회',
  building: '채',
  percent: '%',
  point: 'pt',
  km2: 'km²',
  day: '일',
  branch: '곳',
  seat: '석',
}

export function getUnitSuffix(metric: Pick<MetricDefinition, 'unit'>): string {
  return metric.unit ? (UNIT_SUFFIX[metric.unit] ?? ` ${metric.unit}`) : ''
}

/** 큰 수는 만·억으로 읽는다 */
export function formatBigNumber(raw: string | number): string {
  const amount = Number(raw)
  if (!Number.isFinite(amount)) return String(raw)
  const shorten = (value: number) =>
    value.toLocaleString('ko-KR', { maximumFractionDigits: 2 })
  if (Math.abs(amount) >= 1e8) return `${shorten(amount / 1e8)}억`
  if (Math.abs(amount) >= 1e4) return `${shorten(amount / 1e4)}만`
  return amount.toLocaleString('ko-KR', { maximumFractionDigits: 6 })
}

/** '약 1.8만~2만명', '1,000명 이상' — 어림과 범위를 뭉개지 않는다 */
export function formatObservation(
  observation: Pick<
    EventObservation,
    'value' | 'low' | 'high' | 'approx' | 'atLeast' | 'currency'
  > & { metric: Pick<MetricDefinition, 'unit'> },
): string {
  const { value, low, high, approx, atLeast, currency, metric } = observation
  const suffix = currency ? ` ${currency.name}` : getUnitSuffix(metric)
  const prefix = approx ? '약 ' : ''
  if (atLeast) {
    const base = value ?? low
    return base ? `${prefix}${formatBigNumber(base)}${suffix} 이상` : ''
  }
  if (value === null && low !== null && high !== null)
    return `${prefix}${formatBigNumber(low)}~${formatBigNumber(high)}${suffix}`
  const single = value ?? low ?? high
  if (single === null) return ''
  const bound = value === null ? (low !== null ? ' 이상' : ' 이하') : ''
  return `${prefix}${formatBigNumber(single)}${suffix}${bound}`
}

/** 대표값과 함께 적힌 범위 — '120만~150만명 사이' */
export function formatObservationRange({
  value,
  low,
  high,
  atLeast,
  metric,
}: Pick<EventObservation, 'value' | 'low' | 'high' | 'atLeast'> & {
  metric: Pick<MetricDefinition, 'unit'>
}): string | null {
  if (atLeast || value === null || low === null || high === null) return null
  return `${formatBigNumber(low)}~${formatBigNumber(high)}${getUnitSuffix(metric)} 사이`
}

/** 막대 길이를 정하는 대표값 */
export function getObservationCenter(observation: EventObservation): number {
  const { value, low, high } = observation
  if (value !== null) return Number(value)
  if (low !== null && high !== null) return (Number(low) + Number(high)) / 2
  return Number(low ?? high ?? 0)
}

/** 옛 자료에서 옮겨 와 출처를 아직 확인하지 못한 값 */
export function hasNoVerifiedSource(observation: EventObservation): boolean {
  return observation.citations.every(
    (citation) => citation.source.kind === 'LEGACY_UNVERIFIED',
  )
}

export interface SideMetricRow {
  metric: MetricDefinition
  /** 막대를 견줄 가장 큰 값 */
  max: number
  cells: { members: SideMembers; observations: EventObservation[] }[]
}

/** 얼마나 모였나 → 얼마나 잃었나 → 무엇으로 잃었나 */
function rankMetric(key: string): number {
  if (/personnel|participants/.test(key)) return 0
  if (/casualties/.test(key)) return 1
  return 2
}

export function buildSideMetricRows(
  observations: readonly EventObservation[],
  sideMembers: readonly SideMembers[],
): SideMetricRow[] {
  const sideIds = new Set(sideMembers.map((members) => members.side.id))
  const ofSides = observations.filter(
    (observation) =>
      observation.subjectType === 'EVENT_SIDE' &&
      sideIds.has(observation.subjectId),
  )
  const metrics = new Map(
    ofSides.map((observation) => [observation.metric.key, observation.metric]),
  )
  return [...metrics.values()]
    .map((metric) => {
      const same = ofSides.filter((item) => item.metric.key === metric.key)
      return {
        metric,
        max: Math.max(...same.map(getObservationCenter), 0),
        cells: sideMembers.map((members) => ({
          members,
          observations: same.filter(
            (item) => item.subjectId === members.side.id,
          ),
        })),
      }
    })
    .sort((left, right) => rankMetric(left.metric.key) - rankMetric(right.metric.key))
}

export interface MetricSubject {
  subjectType: EventObservation['subjectType']
  subjectId: string
  label: string
  color?: string
}

/** 수치를 매달 수 있는 곳 — 진영, 나라, 사건 전체 */
export function listMetricSubjects(
  event: EventItem,
  sideMembers: readonly SideMembers[],
): MetricSubject[] {
  const countries = [
    ...(event.relatedCountries ?? []),
    ...(event.relatedHistoricalCountries ?? []),
  ]
  return [
    ...sideMembers.map((members) => ({
      subjectType: 'EVENT_SIDE' as const,
      subjectId: members.side.id,
      label: members.side.name,
      color: members.color,
    })),
    { subjectType: 'EVENT' as const, subjectId: event.id, label: '사건 전체' },
    ...countries.flatMap((country) =>
      country.participantId
        ? [
            {
              subjectType: 'EVENT_PARTICIPANT' as const,
              subjectId: country.participantId,
              label: country.name,
            },
          ]
        : [],
    ),
  ]
}

const COMMON_METRICS = [
  'military.personnel',
  'society.participants',
  'human.deaths',
  'human.wounded',
  'military.casualties_total',
  'military.deaths_total',
  'military.wounded',
  'military.captured',
  'military.missing',
  'civilian.killed',
]

/** 앱에서 적을 수 있는 지표 — 통화나 의회처럼 고를 것이 더 필요한 것은 뺀다 */
export function listWritableMetrics(
  metrics: readonly MetricDefinition[],
): { common: MetricDefinition[]; rest: MetricDefinition[] } {
  const usable = metrics.filter(
    (metric) =>
      metric.valueKind !== 'MONEY' &&
      !metric.dimension &&
      !/^(military\.unit|party|economy|demography)\./.test(metric.key),
  )
  return {
    common: COMMON_METRICS.flatMap(
      (key) => usable.find((metric) => metric.key === key) ?? [],
    ),
    rest: usable.filter((metric) => !COMMON_METRICS.includes(metric.key)),
  }
}

export const TERRITORY_METHODS: { value: TerritoryMethod; label: string; hint: string }[] = [
  { value: 'CESSION', label: '할양', hint: '조약으로 넘겨줌' },
  { value: 'ANNEXATION', label: '병합', hint: '통째로 편입함' },
  { value: 'PARTITION', label: '분할', hint: '여러 나라가 나눠 가짐' },
  { value: 'OCCUPATION', label: '점령', hint: '주권은 그대로 둔 채 다스림' },
  { value: 'RETROCESSION', label: '반환', hint: '원래 나라로 돌려줌' },
  { value: 'EXCHANGE', label: '교환', hint: '땅과 땅을 맞바꿈' },
  { value: 'PURCHASE', label: '매입', hint: '돈을 주고 삼' },
  { value: 'LEASE', label: '조차', hint: '기한을 정해 빌림' },
  { value: 'OTHER', label: '그 밖', hint: '다른 방식으로 넘어감' },
]

export function getTerritoryMethodLabel(method: TerritoryMethod): string {
  return TERRITORY_METHODS.find((item) => item.value === method)?.label ?? '이전'
}

const partyInput = (party: TerritoryParty) => ({
  countryId: party.countryId,
  historicalCountryId: party.historicalCountryId,
  name: party.countryId || party.historicalCountryId ? null : party.name,
})

/** 저장된 줄을 다시 보낼 모양으로 — 손대지 않은 줄도 함께 보내야 지워지지 않는다 */
export function toTerritoryInput(row: TerritoryTransfer): TerritoryTransferInput {
  const from = partyInput(row.from)
  const to = partyInput(row.to)
  return {
    id: row.id,
    fromCountryId: from.countryId,
    fromHistoricalCountryId: from.historicalCountryId,
    fromName: from.name,
    toCountryId: to.countryId,
    toHistoricalCountryId: to.historicalCountryId,
    toName: to.name,
    regionName: row.regionName,
    method: row.method,
    areaKm2: row.areaKm2,
    population: row.population,
    treatyId: row.treaty?.id ?? null,
    effectiveEra: row.effectiveEra,
    effectiveYear: row.effectiveYear,
    effectiveMonth: row.effectiveMonth,
    effectiveDay: row.effectiveDay,
    geometry: row.geometry ?? null,
    note: row.note,
  }
}
