/**
 * 기구·조직 현판 줄 — 기구·정당·기업을 한 모양으로 맞추고, 그때 있던 곳부터 세운다. 화면 없이 테스트한다.
 */
import {
  isInternationalOrgType,
  ORGANIZATION_TYPE_LABEL,
  type OrganizationResponseDto,
  type OrganizationType,
} from '@/shared/api/organizations'
import { signedYear } from '@/shared/ui/person-picker/person-picker.lib'

export type OrgScope = 'all' | 'orgs' | 'parties' | 'companies'

export const PLATE_FIRST = 6
export const PLATE_MAX = 12

export interface OrgPlate {
  id: string
  isParty: boolean
  name: string
  shortName: string | null
  type: OrganizationType | null
  typeLabel: string
  logoUrl: string | null
  /** 정당 고유색 — 기구·기업은 null */
  brandColor: string | null
  nation: string | null
  /** 참여국 키(h:역사 국가 · m:현대 국가) */
  nationKeys: string[]
  /** 천문 연도 — 모르면 null */
  foundedYear: number | null
  dissolvedYear: number | null
  /** 회원국 수 — 모르면 null */
  memberCount: number | null
}

export interface PartySource {
  id: string
  name: string
  shortName?: string | null
  logoUrl?: string | null
  brandColor?: string | null
  foundedEra?: string | null
  foundedYear?: number | null
  dissolvedEra?: string | null
  dissolvedYear?: number | null
  countryId?: string | null
  historicalCountryId?: string | null
  country?: { name?: string | null } | null
  historicalCountry?: { name?: string | null } | null
}

const yearOfIso = (value: string | null | undefined) => {
  const matched = /^(\d{4})-/.exec(value ?? '')
  return matched ? Number(matched[1]) : null
}
const keysOf = (source: { countryId?: string | null; historicalCountryId?: string | null }) =>
  [
    source.historicalCountryId && `h:${source.historicalCountryId}`,
    source.countryId && `m:${source.countryId}`,
  ].filter((key): key is string => Boolean(key))

export function plateOfOrganization(source: OrganizationResponseDto): OrgPlate {
  return {
    id: source.id,
    isParty: false,
    name: source.name,
    shortName: source.shortName || null,
    type: source.type ?? null,
    typeLabel: ORGANIZATION_TYPE_LABEL[source.type] ?? '기구·조직',
    logoUrl: source.logoUrl || null,
    brandColor: null,
    nation: source.historicalCountry?.name ?? source.country?.name ?? null,
    nationKeys: keysOf(source),
    foundedYear: yearOfIso(source.foundedDate),
    dissolvedYear: yearOfIso(source.dissolvedDate),
    memberCount: source.countryMemberCount ?? null,
  }
}

export function plateOfParty(source: PartySource): OrgPlate {
  return {
    id: source.id,
    isParty: true,
    name: source.name,
    shortName: source.shortName || null,
    type: 'POLITICAL_PARTY',
    typeLabel: ORGANIZATION_TYPE_LABEL.POLITICAL_PARTY,
    logoUrl: source.logoUrl || null,
    brandColor: /^#[0-9a-f]{6}$/i.test(source.brandColor ?? '') ? (source.brandColor ?? null) : null,
    nation: source.historicalCountry?.name ?? source.country?.name ?? null,
    nationKeys: keysOf(source),
    foundedYear: signedYear(source.foundedEra, source.foundedYear),
    dissolvedYear: signedYear(source.dissolvedEra, source.dissolvedYear),
    memberCount: null,
  }
}

export function isInScope(plate: OrgPlate, scope: OrgScope): boolean {
  if (scope === 'parties') return plate.isParty
  if (plate.isParty) return scope === 'all'
  // 정당·정부기관의 정본은 따로 있다 — 기구 자료에 남은 옛 행은 세우지 않는다
  if (plate.type === 'POLITICAL_PARTY' || plate.type === 'GOVERNMENT_AGENCY') return false
  if (scope === 'all') return true
  return (plate.type === 'COMPANY') === (scope === 'companies')
}

/** 그해에 있던 곳인지 — 세운 해를 모르면 null */
export function existedAt(plate: OrgPlate, year: number | null | undefined): boolean | null {
  if (year == null) return null
  if (plate.dissolvedYear !== null && plate.dissolvedYear < year) return false
  if (plate.foundedYear === null) return null
  return plate.foundedYear <= year
}

const yearText = (year: number) => (year <= 0 ? `기원전 ${1 - year}` : String(year))

/** '1921–1943' · '1959년 설립' · '1859년까지' */
export function plateYears(plate: OrgPlate): string | null {
  const { foundedYear, dissolvedYear } = plate
  if (foundedYear !== null && dissolvedYear !== null) {
    return `${yearText(foundedYear)}–${yearText(dissolvedYear)}`
  }
  if (foundedYear !== null) return `${yearText(foundedYear)}년 설립`
  if (dissolvedYear !== null) return `${yearText(dissolvedYear)}년까지`
  return null
}

/** 휘장 안에 새길 짧은 글 — 약칭이 짧으면 약칭, 아니면 null(종류 그림을 새긴다). 기업의 종목 코드는 뺀다 */
export function plateMonogram(plate: OrgPlate): string | null {
  const short = plate.shortName?.trim()
  if (!short || short.length > 5 || /^\d+$/.test(short)) return null
  return short
}

/** 정당색 위에 얹을 글자색 */
export function inkOn(color: string): '#ffffff' | '#1b1b1f' {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.36 ? '#1b1b1f' : '#ffffff'
}

/**
 * 현판 줄에 설 곳 — 참여국의 기구(외교 사건이면 국제기구도)가 main, 그해 있던 다른 나라의 기구가 others.
 * 그때 없던 곳은 세우지 않는다. 고른 곳도 제자리에 남는다.
 */
export function lineupPlates(
  plates: readonly OrgPlate[],
  options: {
    scope: OrgScope
    year: number | null | undefined
    nationKeys: ReadonlySet<string>
    /** 외교·회담 사건 — 국제기구를 앞에 세운다 */
    diplomatic: boolean
  },
): { main: OrgPlate[]; others: OrgPlate[] } {
  const { scope, year, nationKeys, diplomatic } = options
  const isWorld = (plate: OrgPlate) => diplomatic && isInternationalOrgType(plate.type)
  const isOurs = (plate: OrgPlate) =>
    isWorld(plate) || plate.nationKeys.some((key) => nationKeys.has(key))
  const standing = plates
    .filter((plate) => isInScope(plate, scope) && existedAt(plate, year) !== false)
    .sort(
      (left, right) =>
        Number(isWorld(right)) - Number(isWorld(left)) ||
        Number(left.type === 'COMPANY') - Number(right.type === 'COMPANY') ||
        Number(existedAt(right, year) === true) - Number(existedAt(left, year) === true) ||
        left.name.localeCompare(right.name, 'ko'),
    )
  return {
    main: standing.filter(isOurs).slice(0, PLATE_MAX),
    others: standing
      .filter((plate) => !isOurs(plate) && existedAt(plate, year) === true)
      .slice(0, PLATE_MAX),
  }
}
