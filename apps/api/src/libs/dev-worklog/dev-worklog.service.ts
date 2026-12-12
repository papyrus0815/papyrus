import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import * as fs from 'fs'
import * as path from 'path'

import {
  type CreateDevWorklogInput,
  DEV_WORKLOG_CATEGORIES,
  DEV_WORKLOG_STATUSES,
  type DevWorklogCategory,
  type DevWorklogEntry,
  type DevWorklogStatus,
  type UpdateDevWorklogInput,
} from './dev-worklog.types'

const VALID_CATEGORIES = new Set<string>(DEV_WORKLOG_CATEGORIES)
const VALID_STATUSES = new Set<string>(DEV_WORKLOG_STATUSES)

function todayDateString(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function cleanStringList(raw: unknown, maxItems = 30): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems)
}

@Injectable()
export class DevWorklogService {
  private resolveJsonFilePath(): string {
    const relativeTarget = path.join(
      'apps',
      'web-admin',
      'src',
      'pages',
      'dev-worklog',
      'dev-worklog.json',
    )
    let dir = process.cwd()
    for (let depth = 0; depth < 5; depth += 1) {
      const candidate = path.join(dir, relativeTarget)
      if (fs.existsSync(candidate)) return candidate
      const parentDir = path.dirname(dir)
      if (parentDir === dir) break
      dir = parentDir
    }
    return path.resolve(process.cwd(), relativeTarget)
  }

  private readEntries(): DevWorklogEntry[] {
    const filePath = this.resolveJsonFilePath()
    if (!fs.existsSync(filePath)) return []
    try {
      const rawText = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(rawText) as unknown
      return Array.isArray(parsed) ? (parsed as DevWorklogEntry[]) : []
    } catch {
      return []
    }
  }

  private writeEntries(entries: DevWorklogEntry[]): void {
    const filePath = this.resolveJsonFilePath()
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8')
  }

  list(): DevWorklogEntry[] {
    return this.readEntries()
  }

  create(input: CreateDevWorklogInput): DevWorklogEntry {
    const title = input?.title?.trim() ?? ''
    if (!title) throw new BadRequestException('작업 제목을 입력해 주세요.')
    const summary = input?.summary?.trim() ?? ''
    if (!summary) throw new BadRequestException('작업 요약을 입력해 주세요.')

    const category: DevWorklogCategory = VALID_CATEGORIES.has(input.category)
      ? input.category
      : 'UI_SYSTEM'
    const status: DevWorklogStatus =
      input.status && VALID_STATUSES.has(input.status) ? input.status : 'DONE'
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date?.trim() ?? '')
      ? input.date!.trim()
      : todayDateString()

    const entries = this.readEntries()
    const compactDate = date.replace(/-/g, '')
    const suffix = String(Date.now()).slice(-4)
    const created: DevWorklogEntry = {
      id: `wl-${compactDate}-${suffix}`,
      date,
      title: title.slice(0, 160),
      category,
      status,
      summary: summary.slice(0, 600),
      details: cleanStringList(input.details),
      files: cleanStringList(input.files),
      commit: input.commit?.trim() ? input.commit.trim().slice(0, 40) : null,
      author: input.author?.trim() ? input.author.trim().slice(0, 50) : null,
    }
    this.writeEntries([created, ...entries])
    return created
  }

  update(entryId: string, patch: UpdateDevWorklogInput): DevWorklogEntry {
    const entries = this.readEntries()
    const targetIdx = entries.findIndex((item) => item.id === entryId)
    if (targetIdx < 0) {
      throw new NotFoundException('해당 작업 항목을 찾을 수 없습니다.')
    }
    const current = entries[targetIdx]!

    const nextTitle =
      patch.title !== undefined ? patch.title.trim() : current.title
    if (!nextTitle) throw new BadRequestException('작업 제목은 비울 수 없습니다.')

    const nextSummary =
      patch.summary !== undefined ? patch.summary.trim() : current.summary
    if (!nextSummary) throw new BadRequestException('작업 요약은 비울 수 없습니다.')

    const updated: DevWorklogEntry = {
      ...current,
      date:
        patch.date && /^\d{4}-\d{2}-\d{2}$/.test(patch.date.trim())
          ? patch.date.trim()
          : current.date,
      title: nextTitle.slice(0, 160),
      category:
        patch.category && VALID_CATEGORIES.has(patch.category)
          ? patch.category
          : current.category,
      status:
        patch.status && VALID_STATUSES.has(patch.status)
          ? patch.status
          : current.status,
      summary: nextSummary.slice(0, 600),
      details:
        patch.details !== undefined
          ? cleanStringList(patch.details)
          : current.details,
      files:
        patch.files !== undefined
          ? cleanStringList(patch.files)
          : (current.files ?? []),
      commit:
        patch.commit !== undefined
          ? patch.commit?.trim()
            ? patch.commit.trim().slice(0, 40)
            : null
          : (current.commit ?? null),
      author:
        patch.author !== undefined
          ? patch.author?.trim()
            ? patch.author.trim().slice(0, 50)
            : null
          : (current.author ?? null),
    }

    const nextEntries = [...entries]
    nextEntries[targetIdx] = updated
    this.writeEntries(nextEntries)
    return updated
  }

  remove(entryId: string): { deletedId: string } {
    const entries = this.readEntries()
    const filtered = entries.filter((item) => item.id !== entryId)
    if (filtered.length === entries.length) {
      throw new NotFoundException('해당 작업 항목을 찾을 수 없습니다.')
    }
    this.writeEntries(filtered)
    return { deletedId: entryId }
  }
}
