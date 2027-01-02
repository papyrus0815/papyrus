import React, { useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { getSignedCentury } from '@/src/entities/event/event-century'
import { EventListRow } from '@/src/entities/event/event-list-row'
import { matchEvent } from '@/src/entities/event/event-search.lib'
import { PersonListRow } from '@/src/entities/person/person-card'
import type { EventItem, Person, StatehoodEventItem } from '@/src/shared/api/types'
import {
  formatEventDate,
  formatStructuredDate,
  sortByStart,
  toSignedYear,
} from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip } from '@/src/shared/ui/form-fields'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import {
  CenturySheet,
  formatCenturyLabel,
} from '@/src/widgets/events-list/century-sheet'

const EVENT_ROW_INDENT = 48
/** 한눈에 들어오는 수면 찾는 칸을 두지 않는다 */
const SEARCH_FROM = 10

const squeezeText = (text: string) => text.toLowerCase().replace(/\s+/g, '')

function NothingFound() {
  const { colors } = useTheme()
  return (
    <Text style={[Typography.bodyMd, styles.nothing, { color: colors.text.muted }]}>
      찾는 기록이 없어요
    </Text>
  )
}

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
  century,
  onPickCentury,
  onAdd,
}: {
  query: ListQuery<EventItem>
  /** 이 세기의 사건만. null이면 모두 */
  century: number | null
  onPickCentury: (century: number | null) => void
  onAdd?: () => void
}) {
  const [searchText, setSearchText] = useState('')
  const [pickingCentury, setPickingCentury] = useState(false)
  const wanted = searchText.trim()
  const { found, buckets } = useMemo(() => {
    const counts = new Map<number, number>()
    const rows: { eventItem: EventItem; snippet: string | null }[] = []
    for (const eventItem of sortByStart(query.data ?? [])) {
      const match = wanted ? matchEvent(eventItem, wanted) : null
      if (wanted && !match) continue
      const itsCentury = getSignedCentury(eventItem)
      if (itsCentury !== null) counts.set(itsCentury, (counts.get(itsCentury) ?? 0) + 1)
      if (century === null || itsCentury === century) {
        rows.push({ eventItem, snippet: match?.snippet ?? null })
      }
    }
    return {
      found: rows,
      buckets: [...counts.entries()]
        .sort((left, right) => left[0] - right[0])
        .map(([key, count]) => ({ century: key, count })),
    }
  }, [query.data, wanted, century])
  if (query.isLoading) return <LoadingState label="사건을 펼치고 있어요" />
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  }
  const total = query.data?.length ?? 0
  if (total === 0) {
    return (
      <EmptyState
        title="아직 이어진 사건이 없어요"
        actionLabel={onAdd ? '사건 등록' : undefined}
        onAction={onAdd}
      />
    )
  }
  return (
    <DetailSection
      icon="book-outline"
      title="사건"
      count={found.length}
      rightAction={onAdd ? <SectionAddButton label="사건 등록" onPress={onAdd} /> : null}
    >
      {total > SEARCH_FROM ? (
        <>
          <SearchBar
            value={searchText}
            onChangeText={setSearchText}
            placeholder="이 나라의 사건 찾기"
          />
          <View style={styles.chips}>
            <ChoiceChip
              label={century === null ? '시대 고르기' : formatCenturyLabel(century)}
              selected={century !== null}
              onPress={() => setPickingCentury(true)}
            />
            {century !== null ? (
              <ChoiceChip
                label="모든 시대"
                selected={false}
                onPress={() => onPickCentury(null)}
              />
            ) : null}
          </View>
        </>
      ) : null}
      {found.length === 0 ? <NothingFound /> : null}
      <RowGroup
        key={`${wanted}-${century}`}
        items={found}
        keyOf={({ eventItem }) => eventItem.id}
        dividerIndent={EVENT_ROW_INDENT}
        renderRow={({ eventItem, snippet }) => (
          <EventListRow
            event={eventItem}
            found={wanted ? { query: wanted, snippet } : undefined}
          />
        )}
      />
      <CenturySheet
        visible={pickingCentury}
        buckets={buckets}
        selected={century}
        onSelect={onPickCentury}
        onClose={() => setPickingCentury(false)}
      />
    </DetailSection>
  )
}

/** 나라와 가문 상세의 '인물' 탭 */
export function RelatedPersonsSection({
  query,
  searchHint = '이 나라의 인물 찾기',
  startsByBirth = false,
  onAdd,
}: {
  query: ListQuery<Person>
  searchHint?: string
  /** 처음에 태어난 차례로 늘어놓는다 */
  startsByBirth?: boolean
  onAdd?: () => void
}) {
  const [searchText, setSearchText] = useState('')
  const [byBirth, setByBirth] = useState(startsByBirth)
  const wanted = squeezeText(searchText)
  const persons = useMemo(() => {
    const rows = (query.data ?? []).filter(
      (person) =>
        !wanted ||
        [
          formatPersonDisplayName(person),
          person.name,
          person.regnalName,
          person.originalName,
          person.dynasty?.name,
        ].some((text) => text && squeezeText(text).includes(wanted)),
    )
    // 서버의 차례는 성을 뺀 이름이라 화면에 보이는 이름과 어긋난다
    if (!byBirth) {
      return rows
        .map((person) => ({ person, name: formatPersonDisplayName(person) }))
        .sort((left, right) => left.name.localeCompare(right.name, 'ko'))
        .map(({ person }) => person)
    }
    const birthOf = (person: Person) =>
      toSignedYear(person.birthEra, person.birthYear) ?? Number.MAX_SAFE_INTEGER
    return [...rows].sort((left, right) => birthOf(left) - birthOf(right))
  }, [query.data, wanted, byBirth])
  if (query.isLoading) return <LoadingState label="인물을 모셔 오고 있어요" />
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  }
  const total = query.data?.length ?? 0
  if (total === 0) {
    return (
      <EmptyState
        title="아직 이어진 인물이 없어요"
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
      {total > SEARCH_FROM ? (
        <>
          <SearchBar
            value={searchText}
            onChangeText={setSearchText}
            placeholder={searchHint}
          />
          <View style={styles.chips}>
            <ChoiceChip
              label="이름순"
              selected={!byBirth}
              onPress={() => setByBirth(false)}
            />
            <ChoiceChip
              label="태어난 차례"
              selected={byBirth}
              onPress={() => setByBirth(true)}
            />
          </View>
        </>
      ) : null}
      {persons.length === 0 ? <NothingFound /> : null}
      <RowGroup
        key={`${wanted}-${byBirth}`}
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

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 6 },
  nothing: { textAlign: 'center', paddingVertical: 20 },
})
