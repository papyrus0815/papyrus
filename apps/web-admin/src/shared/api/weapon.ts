/**
 * 병기·장비 카탈로그 API — `/weapons`.
 *
 * 서버의 네 표(보병화기·화포 / 지상차량 / 항공기 / 함선)를 `kind` 하나로 묶어 다룬다.
 * 종류마다 다른 제원은 `specs`(키 = 서버 필드명)로 오간다 — 칸 정의는 `WEAPON_SPEC_FIELDS`.
 */
import { getApiConnection } from './client'

export type WeaponKind = 'WEAPON' | 'GROUND_VEHICLE' | 'AIRCRAFT' | 'NAVAL_VESSEL'

export const WEAPON_KINDS: readonly WeaponKind[] = [
  'GROUND_VEHICLE',
  'AIRCRAFT',
  'WEAPON',
  'NAVAL_VESSEL',
]

/** 사건 진영 '투입 병기'와 같은 이름을 쓴다 */
export const WEAPON_KIND_LABELS: Record<WeaponKind, string> = {
  GROUND_VEHICLE: '기갑·차량',
  AIRCRAFT: '항공기',
  WEAPON: '화포·보병화기',
  NAVAL_VESSEL: '함선',
}

/** URL 조각 — `/weapons/ground-vehicle/:id` */
export const WEAPON_KIND_SLUGS: Record<WeaponKind, string> = {
  GROUND_VEHICLE: 'ground-vehicle',
  AIRCRAFT: 'aircraft',
  WEAPON: 'weapon',
  NAVAL_VESSEL: 'naval-vessel',
}

export function weaponKindFromSlug(slug: string | undefined): WeaponKind | null {
  if (!slug) return null
  const hit = (Object.keys(WEAPON_KIND_SLUGS) as WeaponKind[]).find(
    (kind) => WEAPON_KIND_SLUGS[kind] === slug,
  )
  return hit ?? null
}

export const WEAPON_CATEGORY_LABELS: Record<WeaponKind, Record<string, string>> = {
  WEAPON: {
    RIFLE: '소총',
    PISTOL: '권총',
    MACHINE_GUN: '기관총',
    SHOTGUN: '산탄총',
    SNIPER_RIFLE: '저격소총',
    SUBMACHINE_GUN: '기관단총',
    GRENADE_LAUNCHER: '유탄발사기',
    ANTI_TANK: '대전차화기',
    ARTILLERY: '화포',
    MORTAR: '박격포',
    ROCKET_ARTILLERY: '다연장 로켓포',
    OTHER: '기타',
  },
  GROUND_VEHICLE: {
    TANK: '전차',
    ARMORED_PERSONNEL_CARRIER: '병력 수송 장갑차',
    INFANTRY_FIGHTING_VEHICLE: '보병 전투차',
    SELF_PROPELLED_ARTILLERY: '자주포·돌격포',
    ANTI_AIRCRAFT: '대공 차량',
    UTILITY: '지원 차량',
    OTHER: '기타',
  },
  AIRCRAFT: {
    FIGHTER: '전투기',
    BOMBER: '폭격·공격기',
    TRANSPORT: '수송기',
    HELICOPTER: '헬리콥터',
    RECONNAISSANCE: '정찰기',
    DRONE: '무인기',
    OTHER: '기타',
  },
  NAVAL_VESSEL: {
    BATTLESHIP: '전함',
    AIRCRAFT_CARRIER: '항공모함',
    DESTROYER: '구축함',
    FRIGATE: '호위함',
    CRUISER: '순양함',
    SUBMARINE: '잠수함',
    PATROL_BOAT: '초계정',
    AMPHIBIOUS_ASSAULT_SHIP: '강습상륙함',
    OTHER: '기타',
  },
}

export function weaponCategoryLabel(kind: WeaponKind, category: string | null): string | null {
  if (!category) return null
  return WEAPON_CATEGORY_LABELS[kind][category] ?? category
}

export type OperationalStatus =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'RETIRED'
  | 'IN_DEVELOPMENT'
  | 'PROTOTYPE'
  | 'UNKNOWN'

export const OPERATIONAL_STATUS_LABELS: Record<OperationalStatus, string> = {
  ACTIVE: '현역',
  INACTIVE: '비활성',
  RETIRED: '퇴역',
  IN_DEVELOPMENT: '개발 중',
  PROTOTYPE: '시제품',
  UNKNOWN: '미상',
}

export interface WeaponSpecFieldDef {
  key: string
  label: string
  type: 'int' | 'decimal' | 'enum'
  unit?: string
  options?: ReadonlyArray<{ value: string; label: string }>
}

const GROUND_ENGINE_OPTIONS = [
  { value: 'DIESEL', label: '디젤' },
  { value: 'GASOLINE', label: '가솔린' },
  { value: 'GAS_TURBINE', label: '가스터빈' },
  { value: 'ELECTRIC', label: '전기' },
  { value: 'HYBRID', label: '하이브리드' },
  { value: 'OTHER', label: '기타' },
]

const AIRCRAFT_ENGINE_OPTIONS = [
  { value: 'PISTON', label: '왕복(피스톤)' },
  { value: 'TURBOJET', label: '터보제트' },
  { value: 'TURBOFAN', label: '터보팬' },
  { value: 'TURBOPROP', label: '터보프롭' },
  { value: 'ELECTRIC', label: '전기' },
  { value: 'OTHER', label: '기타' },
]

const NAVAL_PROPULSION_OPTIONS = [
  { value: 'SAIL', label: '범선' },
  { value: 'OARS', label: '노' },
  { value: 'STEAM_PISTON', label: '증기 왕복기관' },
  { value: 'STEAM_TURBINE', label: '증기 터빈' },
  { value: 'DIESEL', label: '디젤' },
  { value: 'GAS_TURBINE', label: '가스터빈' },
  { value: 'NUCLEAR', label: '원자력' },
  { value: 'DIESEL_ELECTRIC', label: '디젤-전기' },
  { value: 'COMBINED', label: '복합' },
  { value: 'OTHER', label: '기타' },
]

/** 서버 WEAPON_SPEC_FIELDS와 같은 키·순서 */
export const WEAPON_SPEC_FIELDS: Record<WeaponKind, readonly WeaponSpecFieldDef[]> = {
  WEAPON: [
    { key: 'caliberMm', label: '구경', type: 'decimal', unit: 'mm' },
    { key: 'maxRangeM', label: '최대 사거리', type: 'int', unit: 'm' },
    { key: 'weightKg', label: '무게', type: 'decimal', unit: 'kg' },
  ],
  GROUND_VEHICLE: [
    { key: 'weightTon', label: '전투 중량', type: 'decimal', unit: 't' },
    { key: 'crewCount', label: '승무원', type: 'int', unit: '명' },
    { key: 'armorThicknessMm', label: '최대 장갑', type: 'decimal', unit: 'mm' },
    { key: 'maxSpeedKph', label: '최고 속도', type: 'decimal', unit: 'km/h' },
    { key: 'enginePowerHp', label: '엔진 출력', type: 'int', unit: 'hp' },
    { key: 'engineType', label: '엔진', type: 'enum', options: GROUND_ENGINE_OPTIONS },
    { key: 'lengthM', label: '전장', type: 'decimal', unit: 'm' },
    { key: 'widthM', label: '전폭', type: 'decimal', unit: 'm' },
    { key: 'heightM', label: '전고', type: 'decimal', unit: 'm' },
    { key: 'manufactureYear', label: '생산 연도', type: 'int', unit: '년' },
  ],
  AIRCRAFT: [
    { key: 'crewCount', label: '승무원', type: 'int', unit: '명' },
    { key: 'maxSpeedKph', label: '최고 속도', type: 'decimal', unit: 'km/h' },
    { key: 'rangeKm', label: '항속 거리', type: 'decimal', unit: 'km' },
    { key: 'serviceCeilingM', label: '실용 상승 한도', type: 'int', unit: 'm' },
    { key: 'engineCount', label: '엔진 수', type: 'int', unit: '기' },
    { key: 'engineType', label: '엔진', type: 'enum', options: AIRCRAFT_ENGINE_OPTIONS },
    { key: 'weightTon', label: '자체 중량', type: 'decimal', unit: 't' },
    { key: 'maxTakeoffWeight', label: '최대 이륙 중량', type: 'decimal', unit: 't' },
    { key: 'lengthM', label: '전장', type: 'decimal', unit: 'm' },
    { key: 'wingspanM', label: '날개폭', type: 'decimal', unit: 'm' },
    { key: 'heightM', label: '전고', type: 'decimal', unit: 'm' },
    { key: 'firstFlightYear', label: '초도 비행', type: 'int', unit: '년' },
  ],
  NAVAL_VESSEL: [
    { key: 'displacementTon', label: '배수량', type: 'decimal', unit: 't' },
    { key: 'crewCount', label: '승조원', type: 'int', unit: '명' },
    { key: 'maxSpeedKnots', label: '최고 속력', type: 'decimal', unit: 'kn' },
    { key: 'propulsionType', label: '추진', type: 'enum', options: NAVAL_PROPULSION_OPTIONS },
    { key: 'lengthM', label: '전장', type: 'decimal', unit: 'm' },
    { key: 'beamM', label: '선폭', type: 'decimal', unit: 'm' },
    { key: 'draftM', label: '흘수', type: 'decimal', unit: 'm' },
    { key: 'firstCommissionYear', label: '첫 취역', type: 'int', unit: '년' },
  ],
}

export type WeaponSpecs = Record<string, number | string | null>

export interface WeaponListItem {
  id: string
  kind: WeaponKind
  name: string
  category: string | null
  countryId: string | null
  historicalCountryId: string | null
  countryName: string | null
  countryFlagEmoji: string | null
  manufacturerCompanyId: string | null
  manufacturerName: string | null
  introducedYear: number | null
  retiredYear: number | null
  status: OperationalStatus | null
  imageUrl: string | null
  deploymentCount: number
}

export interface WeaponDeployment {
  id: string
  eventId: string
  eventTitle: string
  eventStartYear: number | null
  eventEndYear: number | null
  sideId: string
  sideName: string
  sideColor: string | null
  deployedUnitName: string | null
  quantity: number | null
  lost: number | null
  role: string | null
}

/** 함선만의 칸 — 배속 부대·건조 시설(조선소)·기공/진수일(YYYY-MM-DD) */
export interface WeaponVessel {
  militaryUnit: { id: string; name: string } | null
  builtAtFacility: { id: string; name: string | null; companyId: string } | null
  keelLaidDate: string | null
  launchedDate: string | null
}

export interface WeaponDetail extends WeaponListItem {
  armament: string | null
  manufacturer: string | null
  features: string | null
  description: string | null
  specs: WeaponSpecs
  /** 함선이면 함선 칸, 아니면 null */
  vessel: WeaponVessel | null
  deployments: WeaponDeployment[]
  createdAt: string
  updatedAt: string
}

export interface WeaponWriteInput {
  name?: string
  category?: string | null
  countryId?: string | null
  historicalCountryId?: string | null
  manufacturerCompanyId?: string | null
  introducedYear?: number | null
  retiredYear?: number | null
  status?: OperationalStatus | null
  armament?: string | null
  manufacturer?: string | null
  features?: string | null
  description?: string | null
  imageUrl?: string | null
  specs?: WeaponSpecs
  /** 함선 전용 */
  militaryUnitId?: string | null
  builtAtFacilityId?: string | null
  keelLaidDate?: string | null
  launchedDate?: string | null
}

/** 목록 거르기 — 국가 상세 '개발 병기'·기업 상세 '생산 병기' */
export interface WeaponListFilter {
  countryId?: string
  historicalCountryId?: string
  manufacturerCompanyId?: string
}

export const weaponQueryKeys = {
  all: ['weapons'] as const,
  list: () => ['weapons', 'list'] as const,
  filtered: (filter: WeaponListFilter) => ['weapons', 'list', filter] as const,
  detail: (kind: WeaponKind, id: string) => ['weapons', 'detail', kind, id] as const,
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const conn = getApiConnection()
  const base = conn.host || 'http://localhost:8000'
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...((conn.headers as Record<string, string> | undefined) ?? {}),
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    },
    credentials: 'include',
  })
  if (!res.ok) {
    const text = await res.text()
    let message = text || `요청 실패 (${res.status})`
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: { message?: unknown } }
      const candidate = parsed.error?.message ?? parsed.message
      if (typeof candidate === 'string' && candidate.trim()) message = candidate
      else if (Array.isArray(candidate) && candidate.length > 0) message = candidate.join(', ')
    } catch {
      /* 본문이 JSON이 아니면 원문 그대로 */
    }
    throw new Error(message)
  }
  if (res.status === 204) return null
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

function unwrap<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'data' in (raw as Record<string, unknown>)) {
    return (raw as { data: T }).data
  }
  return raw as T
}

const itemPath = (kind: WeaponKind, id: string) =>
  `/weapons/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`

export const weaponApi = {
  list: async (filter?: WeaponListFilter): Promise<WeaponListItem[]> => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(filter ?? {})) {
      if (value) query.set(key, value)
    }
    const suffix = query.toString() ? `?${query.toString()}` : ''
    const data = unwrap<WeaponListItem[] | null>(await requestJson(`/weapons${suffix}`))
    return Array.isArray(data) ? data : []
  },

  getById: async (kind: WeaponKind, id: string): Promise<WeaponDetail> =>
    unwrap<WeaponDetail>(await requestJson(itemPath(kind, id))),

  create: async (kind: WeaponKind, body: WeaponWriteInput & { name: string }): Promise<WeaponDetail> =>
    unwrap<WeaponDetail>(
      await requestJson('/weapons', { method: 'POST', body: JSON.stringify({ kind, ...body }) }),
    ),

  update: async (kind: WeaponKind, id: string, body: WeaponWriteInput): Promise<WeaponDetail> =>
    unwrap<WeaponDetail>(
      await requestJson(itemPath(kind, id), { method: 'PATCH', body: JSON.stringify(body) }),
    ),

  remove: async (kind: WeaponKind, id: string): Promise<void> => {
    await requestJson(itemPath(kind, id), { method: 'DELETE' })
  },
}

/** 연도 표기 — 음수는 기원전 */
export function formatWeaponYear(year: number | null | undefined): string {
  if (year == null) return ''
  return year < 0 ? `BC ${Math.abs(year)}` : String(year)
}

export function formatServicePeriod(item: Pick<WeaponListItem, 'introducedYear' | 'retiredYear'>): string {
  const start = formatWeaponYear(item.introducedYear)
  const end = formatWeaponYear(item.retiredYear)
  if (!start && !end) return ''
  return `${start || '?'}–${end}`
}
