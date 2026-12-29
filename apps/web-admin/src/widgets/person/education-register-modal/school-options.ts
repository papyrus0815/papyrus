/** 학력 창의 학교 선택지 — 교육기관만 먼저 보여 주고, 나머지 조직은 따로 센다 */
import {
  ORGANIZATION_TYPE_LABEL,
  type OrganizationResponseDto,
  type OrganizationType,
} from '@/shared/api/organizations'

export const SCHOOL_TYPES = ['EDUCATION', 'MILITARY_ACADEMY'] as const
export type SchoolType = (typeof SCHOOL_TYPES)[number]

export type SchoolPickerOrganization = Pick<
  OrganizationResponseDto,
  'id' | 'name' | 'type'
> &
  Partial<Pick<OrganizationResponseDto, 'shortName' | 'localName'>>

export interface SchoolOption {
  id: string
  name: string
  sub: string
}

const isSchoolType = (type: OrganizationType) =>
  (SCHOOL_TYPES as readonly OrganizationType[]).includes(type)

/** 띄어쓰기·대소문자를 무시한 비교용 이름 */
export const normalizeName = (name: string) =>
  name.normalize('NFC').replace(/\s+/g, '').toLowerCase()

/** 이름에서 짐작한 유형 — 사관학교·군관학교·무관학교는 군사교육기관 */
export const guessSchoolType = (name: string): SchoolType =>
  /사관|군관|무관|육사|해사|공사|military|naval/i.test(name)
    ? 'MILITARY_ACADEMY'
    : 'EDUCATION'

const matches = (organization: SchoolPickerOrganization, keyword: string) =>
  [organization.name, organization.shortName, organization.localName].some(
    (name) => name && normalizeName(name).includes(keyword),
  )

const toOption = (organization: SchoolPickerOrganization): SchoolOption => ({
  id: organization.id,
  name: organization.name,
  sub: [
    ORGANIZATION_TYPE_LABEL[organization.type] ?? organization.type,
    organization.shortName,
  ]
    .filter(Boolean)
    .join(' · '),
})

/**
 * 검색 결과. includeOthers를 켜면 학교 뒤에 다른 조직(교육을 맡았던 교단·기관 등)도 잇는다.
 * exactMatch는 유형과 상관없이 같은 이름이 이미 있는지 — 중복 등록을 막는 데 쓴다.
 */
export function searchSchools(
  organizations: readonly SchoolPickerOrganization[],
  query: string,
  includeOthers: boolean,
) {
  const keyword = normalizeName(query)
  const matched = organizations.filter(
    (organization) => !keyword || matches(organization, keyword),
  )
  const schools = matched.filter((organization) => isSchoolType(organization.type))
  const others = matched.filter((organization) => !isSchoolType(organization.type))
  return {
    options: (includeOthers ? [...schools, ...others] : schools).map(toOption),
    otherCount: others.length,
    exactMatch: keyword
      ? (organizations.find((organization) =>
          [organization.name, organization.shortName, organization.localName].some(
            (name) => name && normalizeName(name) === keyword,
          ),
        ) ?? null)
      : null,
  }
}
