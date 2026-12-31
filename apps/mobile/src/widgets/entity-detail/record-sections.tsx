import React from 'react'
import { EventListRow } from '@/src/entities/event/event-list-row'
import { PersonListRow } from '@/src/entities/person/person-card'
import type { EventItem, Person, StatehoodEventItem } from '@/src/shared/api/types'
import {
  formatEventDate,
  formatStructuredDate,
  sortByStart,
} from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'

const EVENT_ROW_INDENT = 48

interface ListQuery<Item> {
  data?: Item[]
  isLoading: boolean
  isError: boolean
  error: unknown
  refetch: () => unknown
}

/** 나라 상세의 '사건' 탭 — 옛일부터 차례로 */
export function RelatedEventsSection({
  query,
  onAdd,
}: {
  query: ListQuery<EventItem>
  onAdd?: () => void
}) {
  if (query.isLoading) return <LoadingState label="사건을 불러오는 중…" />
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  }
  const events = sortByStart(query.data ?? [])
  if (events.length === 0) {
    return (
      <EmptyState
        ionicon="book-outline"
        title="아직 이어진 사건이 없습니다"
        actionLabel={onAdd ? '사건 등록' : undefined}
        onAction={onAdd}
      />
    )
  }
  return (
    <DetailSection
      icon="book-outline"
      title="사건"
      count={events.length}
      rightAction={onAdd ? <SectionAddButton label="사건 등록" onPress={onAdd} /> : null}
    >
      <RowGroup
        items={events}
        keyOf={(eventItem) => eventItem.id}
        dividerIndent={EVENT_ROW_INDENT}
        renderRow={(eventItem) => <EventListRow event={eventItem} />}
      />
    </DetailSection>
  )
}

/** 나라 상세의 '인물' 탭 */
export function RelatedPersonsSection({
  query,
  onAdd,
}: {
  query: ListQuery<Person>
  onAdd?: () => void
}) {
  if (query.isLoading) return <LoadingState label="인물을 불러오는 중…" />
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  }
  const persons = query.data ?? []
  if (persons.length === 0) {
    return (
      <EmptyState
        ionicon="people-outline"
        title="아직 이어진 인물이 없습니다"
        actionLabel={onAdd ? '인물 등록' : undefined}
        onAction={onAdd}
      />
    )
  }
  return (
    <DetailSection
      icon="people-outline"
      title="인물"
      count={persons.length}
      rightAction={onAdd ? <SectionAddButton label="인물 등록" onPress={onAdd} /> : null}
    >
      <RowGroup
        items={persons}
        keyOf={(person) => person.id}
        renderRow={(person) => <PersonListRow person={person} />}
      />
    </DetailSection>
  )
}

/** 나라를 세우고 무너뜨린 사건. 없으면 그리지 않는다 */
export function StatehoodSection({
  founded,
  dissolved,
}: {
  founded: StatehoodEventItem[]
  dissolved: StatehoodEventItem[]
}) {
  const items = [
    ...founded.map((eventItem) => ({ eventItem, role: '세워짐' })),
    ...dissolved.map((eventItem) => ({ eventItem, role: '사라짐' })),
  ]
  if (items.length === 0) return null
  return (
    <DetailSection icon="flag-outline" title="세워지고 사라진 때" count={items.length}>
      <RowGroup
        items={items}
        keyOf={(item) => `${item.role}-${item.eventItem.id}`}
        renderRow={(item) => (
          <ListRow
            leading={
              <RowIcon
                name={item.role === '세워짐' ? 'flag-outline' : 'hourglass-outline'}
              />
            }
            title={item.eventItem.title}
            titleLines={2}
            meta={[
              item.role,
              formatStructuredDate({
                era: item.eventItem.startEra,
                year: item.eventItem.startYear,
                month: item.eventItem.startMonth,
                day: item.eventItem.startDay,
                precision: item.eventItem.startDatePrecision,
              }) ??
                formatEventDate(
                  item.eventItem.startDate,
                  item.eventItem.startDatePrecision,
                ),
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => nav.toEventDetail(item.eventItem.id)}
          />
        )}
      />
    </DetailSection>
  )
}
