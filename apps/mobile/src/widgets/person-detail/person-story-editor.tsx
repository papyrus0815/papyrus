import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { PersonDetail, UpdatePersonPayload } from '@/src/shared/api/types'
import { WritingPad } from '@/src/shared/ui/writing-pad'
import {
  type PersonStoryTarget,
  sortPersonSections,
  toPersonSectionInputs,
} from './person-story.lib'

/** 인물의 글 한 토막을 고친다 */
export function PersonStoryEditor({
  person,
  target,
  onClose,
}: {
  person: PersonDetail
  target: PersonStoryTarget
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const sections = sortPersonSections(person)
  const update = async (payload: UpdatePersonPayload) => {
    await personsApi.update(person.id, {
      ...payload,
      // 그사이 다른 곳에서 고쳤으면 덮어쓰지 않고 알린다
      expectedUpdatedAt: person.updatedAt,
    })
    await queryClient.invalidateQueries({ queryKey: qk.persons.detail(person.id) })
  }

  if (target.kind === 'biography') {
    return (
      <WritingPad
        heading="생애"
        initialTitle={null}
        original={person.biography ?? ''}
        placeholder="어떤 사람이었는지, 무엇을 하며 살았는지 한두 문단으로"
        onSave={({ content }) => update({ biography: content })}
        onRemove={() => update({ biography: null })}
        onClose={onClose}
      />
    )
  }

  const position =
    target.kind === 'section'
      ? sections.findIndex((item) => item.id === target.sectionId)
      : -1
  const section = sections[position]
  const move = (step: -1 | 1) => () => {
    const next = [...sections]
    const [moved] = next.splice(position, 1)
    next.splice(position + step, 0, moved)
    return update({ sections: toPersonSectionInputs(next) })
  }
  return (
    <WritingPad
      heading={section ? '단락 고치기' : '새 단락'}
      initialTitle={section?.title ?? ''}
      original={section?.content ?? ''}
      placeholder="그 사람의 한 시절이나 업적, 일화를 적어 주세요"
      onSave={({ title, content }) =>
        update({
          sections: toPersonSectionInputs(
            section
              ? sections.map((item) =>
                  item.id === section.id
                    ? { ...item, title: title || item.title, content }
                    : item,
                )
              : [
                  ...sections,
                  { title: title || `이야기 ${sections.length + 1}`, content },
                ],
          ),
        })
      }
      onRemove={() =>
        update({
          sections: toPersonSectionInputs(
            sections.filter((item) => item.id !== section?.id),
          ),
        })
      }
      onMoveUp={position > 0 ? move(-1) : undefined}
      onMoveDown={
        section && position < sections.length - 1 ? move(1) : undefined
      }
      onClose={onClose}
    />
  )
}
