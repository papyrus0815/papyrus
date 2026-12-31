import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { aiApi, personsApi, qk } from '@/src/shared/api/endpoints'
import type {
  PersonBiographyAssistResponse,
  PersonDetail,
} from '@/src/shared/api/types'
import { stripHtmlToPlain } from '@/src/shared/lib/text'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import {
  type AiPick,
  AiPicksSheet,
} from '@/src/widgets/event-detail/ai-picks-sheet'
import { sortPersonSections, toPersonSectionInputs } from './person-story.lib'

type DraftSection = PersonBiographyAssistResponse['sections'][number]

const SECTION_GROUPS: Record<DraftSection['sectionType'], string> = {
  life: '살아온 길',
  achievement: '이룬 일',
  evaluation: '남은 평가',
  anecdote: '일화',
  narrative: '그 밖의 이야기',
}

interface SectionPick extends AiPick {
  section: DraftSection
}

/** 생애를 AI가 단락으로 써 주고, 읽어 본 뒤 고른 것만 이어 붙인다 */
export function BiographyWriter({
  person,
  onClose,
}: {
  person: PersonDetail
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const hasStory =
    Boolean(person.biography?.trim()) || person.biographySections.length > 0

  return (
    <AiPicksSheet<SectionPick>
      title={hasStory ? 'AI로 이야기 더하기' : 'AI로 생애 쓰기'}
      waiting="지나온 날들을 되짚고 있어요"
      emptyText="더 쓸 이야기를 찾지 못했어요. 궁금한 시절을 적어 주면 더 잘 쓸 수 있어요."
      confirmTitle={(count) => `단락 ${count}개를 담을까요?`}
      hint="AI가 쓴 글이라 틀린 곳이 있을 수 있어요. 읽어 보고 담아 주세요."
      ask={{
        label: '꼭 담을 이야기',
        placeholder: '예: 어린 시절과 유학 생활을 자세히',
        note: hasStory
          ? '비워 두면 지금 글에 빠진 이야기를 찾아 써요. 써 둔 글은 그대로 두고 뒤에 이어요.'
          : '비워 두어도 괜찮아요. 다 쓰면 먼저 보여 드려요.',
        start: '써 보기',
      }}
      load={async (focus) => {
        const answer = await aiApi.assistPersonBiography({
          personId: person.id,
          mode: hasStory ? 'enrich' : 'write',
          focusPrompt: focus || undefined,
          preferredModel: await getPreferredAiModel(),
        })
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice ?? null,
          picks: answer.sections.map((section, index) => ({
            key: `${index}`,
            group: SECTION_GROUPS[section.sectionType] ?? SECTION_GROUPS.narrative,
            title: section.title,
            detail: stripHtmlToPlain(section.contentHtml),
            section,
          })),
        }
      }}
      apply={async (picks) => {
        // 쓰는 동안 바뀐 단락을 지우지 않게 새로 읽는다
        const latest = await personsApi.getDetail(person.id)
        await personsApi.update(person.id, {
          sections: toPersonSectionInputs([
            ...sortPersonSections(latest),
            ...picks.map(({ section }) => ({
              title: section.title,
              content: section.contentHtml,
              sectionType: section.sectionType,
            })),
          ]),
          expectedUpdatedAt: latest.updatedAt,
        })
        await queryClient.invalidateQueries({
          queryKey: qk.persons.detail(person.id),
        })
        return []
      }}
      onClose={onClose}
    />
  )
}
