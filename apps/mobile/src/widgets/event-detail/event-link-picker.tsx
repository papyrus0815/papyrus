import React, { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { EventLinkCandidate } from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatEventPeriodShort, formatStructuredDate } from '@/src/shared/lib/date'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'

const SEARCH_DELAY_MS = 250

/** 이을 사건을 이름으로 찾는 창 — 하위 사건까지 서버에서 찾는다 */
export function EventLinkPicker({
  title,
  kind,
  excludeIds,
  onPick,
  onClose,
}: {
  title: string
  /** 상위로 고를 때는 묶음 사건만 */
  kind?: 'COLLECTION'
  excludeIds: ReadonlySet<string>
  onPick: (candidate: EventLinkCandidate) => void
  onClose: () => void
}) {
  const [queryText, setQueryText] = useState('')
  const [settledText, setSettledText] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettledText(queryText.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [queryText])

  const candidatesQuery = useQuery({
    queryKey: qk.events.linkCandidates(settledText, kind),
    queryFn: () => eventsApi.getLinkCandidates(settledText, kind),
    placeholderData: keepPreviousData,
  })
  const candidates = (candidatesQuery.data ?? []).filter(
    (candidate) => !excludeIds.has(candidate.id),
  )

  return (
    <EntityPickerModal
      visible
      title={title}
      allowClear={false}
      searchQuery={queryText}
      onSearchQueryChange={setQueryText}
      placeholder="사건 이름으로 찾기"
      options={candidates.map((candidate) => ({
        id: candidate.id,
        label: candidate.title,
        subtitle: [
          candidate.startDate
            ? formatEventPeriodShort({
                startDate: candidate.startDate,
                startDatePrecision: candidate.startDatePrecision,
              })
            : (formatStructuredDate({
                era: candidate.startEra,
                year: candidate.startYear,
                precision: 'year',
              }) ?? '연대 미상'),
          candidate.parentEventTitle ? `지금은 ‘${candidate.parentEventTitle}’ 아래` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      }))}
      onSelect={(option) => {
        const picked = candidates.find((candidate) => candidate.id === option?.id)
        if (picked) onPick(picked)
      }}
      onClose={onClose}
    />
  )
}
