import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'
import { WritingPad } from '@/src/shared/ui/writing-pad'
import {
  sortSections,
  STORY_FIELD_LABELS,
  type StoryFieldKey,
  type StoryTarget,
  toSectionInputs,
} from './story.lib'

const FIELD_HINTS: Record<StoryFieldKey, string> = {
  description: '언제, 누구 사이의 어떤 일이었는지 한두 문단으로',
  background: '왜 이 일이 벌어졌는지, 그 직전의 사정을',
  aftermath: '이 일이 무엇을 바꾸어 놓았는지',
}

/** 사건의 글 한 토막을 고친다 */
export function StoryEditor({
  event,
  target,
  onClose,
}: {
  event: EventItem
  target: StoryTarget
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const sections = sortSections(event)
  const update = async (payload: UpdateEventPayload) => {
    await eventsApi.update(event.id, payload)
    await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
  }

  if (target.kind === 'field') {
    const { field } = target
    return (
      <WritingPad
        heading={STORY_FIELD_LABELS[field]}
        initialTitle={null}
        original={event[field] ?? ''}
        placeholder={FIELD_HINTS[field]}
        onSave={({ content }) => update({ [field]: content })}
        onRemove={() => update({ [field]: '' })}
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
    return update({ eventSections: toSectionInputs(next) })
  }
  return (
    <WritingPad
      heading={section ? '단락 고치기' : '새 단락'}
      initialTitle={section?.title ?? ''}
      original={section?.content ?? ''}
      placeholder="어떤 일이 있었는지 이어서 적어 주세요"
      onSave={({ title, content }) =>
        update({
          eventSections: toSectionInputs(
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
          eventSections: toSectionInputs(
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
