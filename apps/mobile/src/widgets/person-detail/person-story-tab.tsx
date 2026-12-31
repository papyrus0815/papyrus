import React, { useState } from 'react'
import type { PersonDetail } from '@/src/shared/api/types'
import { AddTiles } from '@/src/shared/ui/add-tiles'
import { StorySheet } from '@/src/widgets/event-detail/story-part'
import { BiographyWriter } from './biography-writer'
import { type PersonStoryTarget, sortPersonSections } from './person-story.lib'
import { PersonStoryEditor } from './person-story-editor'

/** 생애 — 읽다가 그 자리에서 고치고, 이어 쓰고, AI에게 맡긴다. children은 글과 '더 쓰기' 사이에 선다 */
export function PersonStoryTab({
  person,
  children,
}: {
  person: PersonDetail
  children?: React.ReactNode
}) {
  const [target, setTarget] = useState<PersonStoryTarget | null>(null)
  const [writerOpen, setWriterOpen] = useState(false)
  const hasBiography = Boolean(person.biography?.trim())
  const parts = [
    ...(hasBiography
      ? [
          {
            key: 'biography',
            title: '생애',
            content: person.biography,
            onEdit: () => setTarget({ kind: 'biography' }),
          },
        ]
      : []),
    ...sortPersonSections(person)
      .filter((section) => section.content.trim())
      .map((section) => ({
        key: section.id,
        title: section.title || '이야기',
        content: section.content,
        onEdit: () => setTarget({ kind: 'section', sectionId: section.id }),
      })),
  ]

  return (
    <>
      {parts.length > 0 ? <StorySheet parts={parts} /> : null}
      {children}
      <AddTiles
        tiles={[
          {
            key: 'write',
            icon: 'create-outline',
            label: parts.length > 0 ? '이야기 더 쓰기' : '생애 쓰기',
            hint: '단락을 이어 써요',
            onPress: () =>
              setTarget(parts.length > 0 ? { kind: 'new' } : { kind: 'biography' }),
          },
          {
            key: 'ai',
            icon: 'sparkles',
            label: 'AI로 쓰기',
            hint: '이어진 가족·경력·사건을 살펴 글을 써 줘요',
            onPress: () => setWriterOpen(true),
          },
        ]}
      />
      {target ? (
        <PersonStoryEditor
          person={person}
          target={target}
          onClose={() => setTarget(null)}
        />
      ) : null}
      {writerOpen ? (
        <BiographyWriter person={person} onClose={() => setWriterOpen(false)} />
      ) : null}
    </>
  )
}
