/**
 * 사건 진영 '투입 병기' 선택지 — 사건 연도와 진영 국가로 줄 세운다.
 *
 * 예전엔 카탈로그 전체가 이름순이라 1066년 전투에서도 티거 전차가 같은 무게로 떴다.
 * 이제는 세 묶음: ① 이 진영 국가 · 그 해 운용 ② 다른 나라 · 그 해 운용 ③ 그 밖(다른 시대·연대 미상).
 * 아무것도 숨기지 않는다 — 노획·대여 장비, 연대가 비어 있는 카탈로그 행도 고를 수 있어야 한다.
 */
import {
  formatServicePeriod,
  type WeaponKind,
  type WeaponListItem,
  weaponCategoryLabel,
} from '@/shared/api/weapon'
import type { SearchableSelectOption } from '@/shared/ui/searchable-select/searchable-select'

export interface SideWeaponCatalogContext {
  kind: WeaponKind
  /** 사건 시작 부호 연도(BC 음수). 모르면 null — 그때는 연대로 가르지 않는다 */
  eventYear: number | null
  sideCountryIds: ReadonlySet<string>
  sideHistoricalCountryIds: ReadonlySet<string>
}

export const SIDE_WEAPON_GROUP_LABELS = {
  sideInService: '이 진영 · 당시 운용',
  otherInService: '다른 나라 · 당시 운용',
  sideOnly: '이 진영 · 다른 시기',
  rest: '그 밖',
} as const

/** 그 해에 운용 중이었나 — 도입 연도가 있어야 판단한다(퇴역 연도가 비면 계속 운용으로 본다) */
export function isInServiceAt(item: Pick<WeaponListItem, 'introducedYear' | 'retiredYear'>, year: number): boolean {
  if (item.introducedYear == null) return false
  if (item.introducedYear > year) return false
  return item.retiredYear == null || item.retiredYear >= year
}

export function buildSideWeaponCatalogOptions(
  catalog: readonly WeaponListItem[],
  context: SideWeaponCatalogContext,
): SearchableSelectOption[] {
  const isSideItem = (item: WeaponListItem) =>
    (item.historicalCountryId != null && context.sideHistoricalCountryIds.has(item.historicalCountryId)) ||
    (item.countryId != null && context.sideCountryIds.has(item.countryId))

  const rankOf = (item: WeaponListItem): number => {
    const sideItem = isSideItem(item)
    if (context.eventYear == null) return sideItem ? 0 : 3
    const inService = isInServiceAt(item, context.eventYear)
    if (sideItem && inService) return 0
    if (inService) return 1
    if (sideItem) return 2
    return 3
  }
  const groupLabels = [
    SIDE_WEAPON_GROUP_LABELS.sideInService,
    SIDE_WEAPON_GROUP_LABELS.otherInService,
    SIDE_WEAPON_GROUP_LABELS.sideOnly,
    SIDE_WEAPON_GROUP_LABELS.rest,
  ]
  /* 연도를 모르면 '당시 운용'이라 말할 수 없다 — 진영 국가 것만 앞으로 */
  const noYearSideLabel = '이 진영 국가'

  const ranked = catalog
    .filter((item) => item.kind === context.kind)
    .map((item) => ({ item, rank: rankOf(item) }))
    .sort(
      (left, right) =>
        left.rank - right.rank ||
        (left.item.introducedYear ?? Number.MAX_SAFE_INTEGER) -
          (right.item.introducedYear ?? Number.MAX_SAFE_INTEGER) ||
        left.item.name.localeCompare(right.item.name, 'ko'),
    )

  const hasPreferred = ranked.some((entry) => entry.rank < 3)
  return ranked.map(({ item, rank }) => {
    const categoryLabel = weaponCategoryLabel(item.kind, item.category)
    const period = formatServicePeriod(item)
    return {
      value: item.id,
      label: item.name,
      meta: [item.countryName, period].filter(Boolean).join(' · ') || undefined,
      description: categoryLabel ?? undefined,
      keywords: [item.countryName, categoryLabel, item.manufacturerName].filter(Boolean).join(' '),
      /* 앞 묶음이 하나도 없으면 머리를 달지 않는다 — '그 밖' 하나만 서면 소음 */
      group: hasPreferred
        ? context.eventYear == null
          ? rank === 0
            ? noYearSideLabel
            : SIDE_WEAPON_GROUP_LABELS.rest
          : groupLabels[rank]
        : undefined,
    }
  })
}
