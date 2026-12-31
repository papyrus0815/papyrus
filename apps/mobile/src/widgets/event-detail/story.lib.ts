import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'

export type StoryFieldKey = 'description' | 'background' | 'aftermath'
export type EventSectionItem = NonNullable<EventItem['eventSections']>[number]
export type SectionInput = NonNullable<UpdateEventPayload['eventSections']>[number]

export const STORY_FIELD_LABELS: Record<StoryFieldKey, string> = {
  description: '개요',
  background: '배경',
  aftermath: '여파와 의의',
}

export function sortSections(event: EventItem): EventSectionItem[] {
  return [...(event.eventSections ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  )
}

/** 단락은 목록째 보낸다 — 종류와 가리키는 사건을 빠뜨리면 서버가 지운다 */
export function toSectionInputs(
  sections: readonly (Omit<SectionInput, 'order'> & { order?: number })[],
): SectionInput[] {
  return sections.map((section, index) => ({
    ...(section.id ? { id: section.id } : {}),
    title: section.title,
    content: section.content,
    sectionType: section.sectionType,
    subjectEventId: section.subjectEventId ?? null,
    order: index,
  }))
}

export type StoryTarget =
  | { kind: 'field'; field: StoryFieldKey }
  | { kind: 'section'; sectionId: string }
  | { kind: 'new' }

export interface StoryPartEntry {
  key: string
  title: string
  content: string
  subjectEventId: string | null
  target: StoryTarget
}

/** 읽는 차례 — 개요, 배경, 전개, 여파. 배경·여파로 적어 둔 단락은 제자리에 끼운다 */
export function listStoryParts(event: EventItem): StoryPartEntry[] {
  const sections = sortSections(event)
  const toEntries = (type: 'background' | 'aftermath' | 'development') =>
    sections
      .filter((section) =>
        type === 'development'
          ? section.sectionType !== 'background' &&
            section.sectionType !== 'aftermath'
          : section.sectionType === type,
      )
      .map((section, index) => ({
        key: section.id,
        title: section.title || `이야기 ${index + 1}`,
        content: section.content,
        subjectEventId: section.subjectEventId ?? null,
        target: { kind: 'section' as const, sectionId: section.id },
      }))
  const toField = (field: StoryFieldKey) => ({
    key: field,
    title: STORY_FIELD_LABELS[field],
    content: event[field] ?? '',
    subjectEventId: null,
    target: { kind: 'field' as const, field },
  })
  return [
    toField('description'),
    toField('background'),
    ...toEntries('background'),
    ...toEntries('development'),
    toField('aftermath'),
    ...toEntries('aftermath'),
  ].filter((entry) => entry.content.trim())
}
