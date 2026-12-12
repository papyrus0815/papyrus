export const DEV_WORKLOG_STATUSES = ['DONE', 'IN_PROGRESS', 'TODO'] as const
export type DevWorklogStatus = (typeof DEV_WORKLOG_STATUSES)[number]

export const DEV_WORKLOG_CATEGORIES = [
  'EVENT',
  'COUNTRY',
  'PERSON',
  'POLITY',
  'AI',
  'UI_SYSTEM',
  'INFRA',
] as const
export type DevWorklogCategory = (typeof DEV_WORKLOG_CATEGORIES)[number]

export interface DevWorklogEntry {
  id: string
  date: string
  title: string
  category: DevWorklogCategory
  status: DevWorklogStatus
  summary: string
  details: string[]
  files?: string[]
  commit?: string | null
  author?: string | null
}

export interface CreateDevWorklogInput {
  date?: string
  title: string
  category: DevWorklogCategory
  status?: DevWorklogStatus
  summary: string
  details?: string[]
  files?: string[]
  commit?: string | null
  author?: string | null
}

export interface UpdateDevWorklogInput {
  date?: string
  title?: string
  category?: DevWorklogCategory
  status?: DevWorklogStatus
  summary?: string
  details?: string[]
  files?: string[]
  commit?: string | null
  author?: string | null
}
