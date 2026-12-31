import type { PersonDetail, UpdatePersonPayload } from '@/src/shared/api/types'

export type PersonSectionItem = PersonDetail['biographySections'][number]
type SectionInput = NonNullable<UpdatePersonPayload['sections']>[number]

export type PersonStoryTarget =
  | { kind: 'biography' }
  | { kind: 'section'; sectionId: string }
  | { kind: 'new' }

export function sortPersonSections(
  person: Pick<PersonDetail, 'biographySections'>,
): PersonSectionItem[] {
  return [...(person.biographySections ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  )
}

/** 단락은 목록째 보낸다 — id를 빠뜨리면 서버가 지우고 새로 만든다 */
export function toPersonSectionInputs(
  sections: readonly {
    id?: string
    title: string
    content: string
    sectionType?: string | null
  }[],
): SectionInput[] {
  return sections.map((section, index) => ({
    ...(section.id ? { id: section.id } : {}),
    title: section.title,
    content: section.content,
    order: index,
    sectionType: section.sectionType ?? undefined,
  }))
}
