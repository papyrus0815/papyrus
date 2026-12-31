import type { MaterialCommunityIcons } from '@expo/vector-icons'
import type {
  SideWeapon,
  SideWeaponInput,
  WeaponCatalogItem,
  WeaponKind,
} from '@/src/shared/api/event-extras.types'
import type { SideMembers } from './participants.lib'

export const WEAPON_KINDS: Record<
  WeaponKind,
  { label: string; icon: keyof typeof MaterialCommunityIcons.glyphMap; unit: string }
> = {
  GROUND_VEHICLE: { label: '전차·차량', icon: 'tank', unit: '대' },
  AIRCRAFT: { label: '항공기', icon: 'airplane', unit: '대' },
  WEAPON: { label: '총·화포', icon: 'bullet', unit: '' },
  NAVAL_VESSEL: { label: '배', icon: 'ferry', unit: '척' },
}

export const WEAPON_KIND_ORDER = Object.keys(WEAPON_KINDS) as WeaponKind[]

const CATEGORY_LABELS: Record<WeaponKind, Record<string, string>> = {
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
  },
  GROUND_VEHICLE: {
    TANK: '전차',
    ARMORED_PERSONNEL_CARRIER: '병력 수송 장갑차',
    INFANTRY_FIGHTING_VEHICLE: '보병 전투차',
    SELF_PROPELLED_ARTILLERY: '자주포·돌격포',
    ANTI_AIRCRAFT: '대공 차량',
    UTILITY: '지원 차량',
  },
  AIRCRAFT: {
    FIGHTER: '전투기',
    BOMBER: '폭격·공격기',
    TRANSPORT: '수송기',
    HELICOPTER: '헬리콥터',
    RECONNAISSANCE: '정찰기',
    DRONE: '무인기',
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
  },
}

export const getWeaponCategoryLabel = (kind: WeaponKind, category: string | null) =>
  (category && CATEGORY_LABELS[kind][category]) || null

export const formatWeaponCount = (kind: WeaponKind, count: number) =>
  `${count.toLocaleString('ko-KR')}${WEAPON_KINDS[kind].unit}`

/** 저장할 때마다 줄 번호가 새로 매겨져서, 무엇을 어느 부대가 썼는지로 알아본다 */
export const weaponKey = (
  weapon: Pick<SideWeaponInput, 'kind' | 'itemId' | 'deployedUnitId'>,
) => `${weapon.kind}:${weapon.itemId}:${weapon.deployedUnitId ?? ''}`

export const toWeaponInput = (weapon: SideWeapon): SideWeaponInput => ({
  kind: weapon.kind,
  itemId: weapon.itemId,
  deployedUnitId: weapon.deployedUnitId,
  quantity: weapon.quantity,
  lost: weapon.lost,
  role: weapon.role,
  note: weapon.note,
})

const belongsTo = (item: WeaponCatalogItem, members: SideMembers) =>
  members.countries.some(
    (country) =>
      country.id === (country.isHistorical ? item.historicalCountryId : item.countryId),
  )

/** 이 병기를 만든 나라가 속한 진영 — 없으면 null */
export const findWeaponSide = (
  item: WeaponCatalogItem,
  sideMembers: readonly SideMembers[],
) => sideMembers.find((members) => belongsTo(item, members)) ?? null

const wasInUse = (item: WeaponCatalogItem, year: number) =>
  item.introducedYear !== null &&
  item.introducedYear <= year &&
  (item.retiredYear === null || item.retiredYear >= year)

/** 참여한 나라가 그때 쓰던 것 → 그때 쓰이던 것 → 참여한 나라의 다른 것 → 나머지 */
export function rankWeapons(
  catalog: readonly WeaponCatalogItem[],
  sideMembers: readonly SideMembers[],
  eventYear: number | null,
): WeaponCatalogItem[] {
  const rank = (item: WeaponCatalogItem) => {
    const ours = findWeaponSide(item, sideMembers) !== null
    const inUse = eventYear !== null && wasInUse(item, eventYear)
    if (inUse) return ours ? 0 : 1
    return ours ? 2 : 3
  }
  return [...catalog].sort(
    (left, right) =>
      rank(left) - rank(right) || left.name.localeCompare(right.name, 'ko'),
  )
}

export function describeCatalogWeapon(item: WeaponCatalogItem): string {
  const years = item.introducedYear
    ? item.retiredYear
      ? `${item.introducedYear}–${item.retiredYear}년`
      : `${item.introducedYear}년부터`
    : null
  return [
    getWeaponCategoryLabel(item.kind, item.category) ?? WEAPON_KINDS[item.kind].label,
    item.countryName,
    years,
  ]
    .filter(Boolean)
    .join(' · ')
}
