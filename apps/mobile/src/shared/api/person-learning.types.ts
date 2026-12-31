/** 배운 곳 — 날짜는 1000년 뒤만 담을 수 있고, 어디까지 아는지는 precision이 말한다 */
export interface PersonEducation {
  id: string
  educationType?: string | null
  classNumber?: number | null
  degree?: string | null
  major?: string | null
  department?: string | null
  studentNumber?: string | null
  startDate?: string | null
  startDatePrecision?: string | null
  endDate?: string | null
  endDatePrecision?: string | null
  status?: string | null
  notes?: string | null
  organization?: { id: string; name: string } | null
}

export type PersonEducationInput = Partial<
  Omit<PersonEducation, 'id' | 'organization'> & { organizationId: string }
>

/** 받은 상과 훈장 */
export interface PersonAward {
  id: string
  awardName: string
  category?: string | null
  awardingBody?: string | null
  awardDate?: string | null
  awardDatePrecision?: string | null
  description?: string | null
}

export type PersonAwardInput = Partial<Omit<PersonAward, 'id'>>

export type SchoolType = 'EDUCATION' | 'MILITARY_ACADEMY'

export interface OrganizationItem {
  id: string
  name: string
  shortName?: string | null
  localName?: string | null
  type: string
}
