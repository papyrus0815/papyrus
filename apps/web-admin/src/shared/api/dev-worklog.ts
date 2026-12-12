import { getApiConnection } from './client'

export type DevWorklogStatus = 'DONE' | 'IN_PROGRESS' | 'TODO'
export type DevWorklogCategory =
  | 'EVENT'
  | 'COUNTRY'
  | 'PERSON'
  | 'POLITY'
  | 'AI'
  | 'UI_SYSTEM'
  | 'INFRA'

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

export const DEV_WORKLOG_CATEGORIES: ReadonlyArray<{
  value: DevWorklogCategory
  label: string
}> = [
  { value: 'EVENT', label: '사건 · 연대표' },
  { value: 'COUNTRY', label: '국가 · 강역' },
  { value: 'PERSON', label: '인물 · 계보' },
  { value: 'POLITY', label: '정치 · 군사 · 조약' },
  { value: 'AI', label: 'AI · 리서치' },
  { value: 'UI_SYSTEM', label: '공통 UI · 디자인' },
  { value: 'INFRA', label: 'DB · API · 인프라' },
]

export const DEV_WORKLOG_STATUSES: ReadonlyArray<{
  value: DevWorklogStatus
  label: string
}> = [
  { value: 'DONE', label: '완료' },
  { value: 'IN_PROGRESS', label: '진행 중' },
  { value: 'TODO', label: '예정 · 백로그' },
]

export const devWorklogCategoryLabel = (category: DevWorklogCategory): string =>
  DEV_WORKLOG_CATEGORIES.find((item) => item.value === category)?.label ??
  category

export const devWorklogStatusLabel = (status: DevWorklogStatus): string =>
  DEV_WORKLOG_STATUSES.find((item) => item.value === status)?.label ?? status

export const devWorklogKeys = {
  all: ['dev-worklog'] as const,
}

const LOCAL_DRAFT_STORAGE_KEY = 'papyrus:dev-worklog-local-cache'

function readLocalFallback(
  staticSeed: ReadonlyArray<DevWorklogEntry>,
): DevWorklogEntry[] {
  if (typeof window === 'undefined') return [...staticSeed]
  try {
    const saved = window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY)
    if (!saved) return [...staticSeed]
    const parsed = JSON.parse(saved) as unknown
    if (!Array.isArray(parsed)) return [...staticSeed]
    // 정적 시드(Git 최신분)에 새로 추가된 항목은 항상 병합해 보여준다
    const byId = new Map<string, DevWorklogEntry>()
    for (const seedItem of staticSeed) byId.set(seedItem.id, seedItem)
    for (const localItem of parsed as DevWorklogEntry[]) {
      if (localItem?.id && !byId.has(localItem.id)) {
        byId.set(localItem.id, localItem)
      } else if (localItem?.id && byId.has(localItem.id)) {
        byId.set(localItem.id, localItem)
      }
    }
    return [...byId.values()].sort((left, right) =>
      right.date.localeCompare(left.date),
    )
  } catch {
    return [...staticSeed]
  }
}

function writeLocalFallback(entries: ReadonlyArray<DevWorklogEntry>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      LOCAL_DRAFT_STORAGE_KEY,
      JSON.stringify(entries),
    )
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchDevWorklogs(
  staticSeed: ReadonlyArray<DevWorklogEntry>,
): Promise<DevWorklogEntry[]> {
  try {
    const connection = getApiConnection()
    const response = await fetch(`${connection.host}/dev-worklog`, {
      headers: {
        ...(connection.headers as Record<string, string>),
      },
    })
    if (!response.ok) {
      return readLocalFallback(staticSeed)
    }
    const list = (await response.json()) as DevWorklogEntry[]
    if (Array.isArray(list)) {
      writeLocalFallback(list)
      return list
    }
    return readLocalFallback(staticSeed)
  } catch {
    return readLocalFallback(staticSeed)
  }
}

export async function createDevWorklog(
  input: CreateDevWorklogInput,
  currentList: ReadonlyArray<DevWorklogEntry>,
): Promise<DevWorklogEntry> {
  try {
    const connection = getApiConnection()
    const response = await fetch(`${connection.host}/dev-worklog`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(connection.headers as Record<string, string>),
      },
      body: JSON.stringify(input),
    })
    if (response.ok) {
      const created = (await response.json()) as DevWorklogEntry
      writeLocalFallback([created, ...currentList])
      return created
    }
  } catch {
    // API 미기동/재시작 전이면 로컬 캐시에도 즉시 저장
  }
  const today = new Date().toISOString().slice(0, 10)
  const fallbackCreated: DevWorklogEntry = {
    id: `wl-${today.replace(/-/g, '')}-${String(Date.now()).slice(-4)}`,
    date: input.date || today,
    title: input.title.trim(),
    category: input.category,
    status: input.status ?? 'DONE',
    summary: input.summary.trim(),
    details: input.details ?? [],
    files: input.files ?? [],
    commit: input.commit ?? null,
    author: input.author ?? null,
  }
  writeLocalFallback([fallbackCreated, ...currentList])
  return fallbackCreated
}

export async function updateDevWorklog(
  entryId: string,
  patch: UpdateDevWorklogInput,
  currentList: ReadonlyArray<DevWorklogEntry>,
): Promise<DevWorklogEntry> {
  try {
    const connection = getApiConnection()
    const response = await fetch(
      `${connection.host}/dev-worklog/${encodeURIComponent(entryId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(connection.headers as Record<string, string>),
        },
        body: JSON.stringify(patch),
      },
    )
    if (response.ok) {
      const updated = (await response.json()) as DevWorklogEntry
      writeLocalFallback(
        currentList.map((item) => (item.id === entryId ? updated : item)),
      )
      return updated
    }
  } catch {
    // fallback below
  }
  const existing = currentList.find((item) => item.id === entryId)
  if (!existing) throw new Error('작업 항목을 찾을 수 없습니다.')
  const fallbackUpdated: DevWorklogEntry = {
    ...existing,
    ...patch,
    title: patch.title?.trim() ?? existing.title,
    summary: patch.summary?.trim() ?? existing.summary,
  }
  writeLocalFallback(
    currentList.map((item) => (item.id === entryId ? fallbackUpdated : item)),
  )
  return fallbackUpdated
}

export async function deleteDevWorklog(
  entryId: string,
  currentList: ReadonlyArray<DevWorklogEntry>,
): Promise<void> {
  try {
    const connection = getApiConnection()
    await fetch(
      `${connection.host}/dev-worklog/${encodeURIComponent(entryId)}`,
      {
        method: 'DELETE',
        headers: {
          ...(connection.headers as Record<string, string>),
        },
      },
    )
  } catch {
    // fallback below
  }
  writeLocalFallback(currentList.filter((item) => item.id !== entryId))
}
