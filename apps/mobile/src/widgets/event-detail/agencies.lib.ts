import type {
  AgencyItem,
  AgencyRole,
  EventDepartmentLink,
} from '@/src/shared/api/event-extras.types'

export const AGENCY_ROLES: { key: AgencyRole; label: string; hint: string }[] = [
  { key: 'ISSUER', label: '발령·작성', hint: '명령이나 문서를 만들어 내린 곳이에요' },
  { key: 'RECIPIENT', label: '수령·집행', hint: '명령을 받아 움직인 곳이에요' },
  { key: 'PRINCIPAL', label: '주체', hint: '이 일을 직접 벌인 곳이에요' },
  { key: 'PARTICIPANT', label: '관여', hint: '곁에서 거들거나 얽힌 곳이에요' },
  { key: 'OTHER', label: '기타', hint: '아래에 어떤 사이였는지 적어 주세요' },
]

export const getAgency = (link: EventDepartmentLink): AgencyItem | null =>
  link.department ?? link.militaryUnit

export const getAgencyCountry = (agency: AgencyItem | null): string | null =>
  agency?.historicalCountry?.name ?? agency?.country?.name ?? null
