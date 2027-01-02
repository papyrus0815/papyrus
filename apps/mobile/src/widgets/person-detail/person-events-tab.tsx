import React, { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { EventDomainMark } from '@/src/entities/event/event-card'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { PersonDetail, PersonEventCandidate } from '@/src/shared/api/types'
import { formatEventDate, formatStructuredDate, sortByStart } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { EmptyState, LoadingState } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { EventLinkPicker } from '@/src/widgets/event-detail/event-link-picker'
import { EventLinkSheet, type EventLinkTarget } from './event-link-sheet'

/** 한꺼번에 쏟아지지 않게 먼저 보일 추천 수 */
const FIRST_SUGGESTIONS = 5
/** 고르는 창이 다 닫힌 뒤에 다음 창을 연다 — 아이폰은 둘을 함께 띄우지 못한다 */
const PICKER_LEAVE_MS = 320

export function linkedEventsOf(person: PersonDetail) {
  return sortByStart(
    (person.events ?? []).map((entry) => ({
      key: entry.id,
      eventId: entry.event?.id || entry.eventId || entry.id,
      title: entry.event?.title || entry.title || '사건',
      startDate: entry.event?.startDate ?? entry.startDate,
      precision: entry.event?.startDatePrecision ?? entry.startDatePrecision,
      domain: entry.event?.domain ?? entry.domain,
      role: entry.role ?? null,
      note: entry.note ?? null,
    })),
  )
}

const whenOf = (candidate: PersonEventCandidate) =>
  formatStructuredDate({
    era: candidate.startEra,
    year: candidate.startYear,
    month: candidate.startMonth,
    day: candidate.startDay,
  }) ?? formatEventDate(candidate.startDate)

/** 함께한 사건 — 그때 그 나라에서 있었던 일을 먼저 권하고, 이 자리에서 잇고 고친다 */
export function PersonEventsTab({ person }: { person: PersonDetail }) {
  const { colors } = useTheme()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [target, setTarget] = useState<EventLinkTarget | null>(null)

  const candidatesQuery = useQuery({
    queryKey: qk.persons.eventCandidates(person.id),
    queryFn: () => personsApi.getEventCandidates(person.id),
  })
  const rows = linkedEventsOf(person)
  const linkedIds = new Set(rows.map((row) => row.eventId))
  // 자리에 있던 동안의 일이 함께했을 가능성이 커 앞에 세운다 — 그 안에서는 받은 차례(시간순) 그대로
  const suggestions = (candidatesQuery.data?.items ?? [])
    .filter((candidate) => !candidate.linked && !linkedIds.has(candidate.id))
    .sort((left, right) => Number(right.duringOffice ?? false) - Number(left.duringOffice ?? false))
  const openPicker = () => setPickerOpen(true)

  return (
    <>
      {rows.length > 0 ? (
        <DetailSection
          title="함께한 사건"
          rightAction={<SectionAddButton label="사건 잇기" onPress={openPicker} />}
        >
          <RowGroup
            items={rows}
            keyOf={(row) => row.key}
            renderRow={(row) => {
              const when = formatEventDate(row.startDate, row.precision)
              return (
                <ListRow
                  leading={<EventDomainMark domain={row.domain} size={44} />}
                  title={row.title}
                  titleLines={2}
                  meta={[when, row.role].filter(Boolean).join(' · ')}
                  detail={row.note}
                  detailLines={2}
                  onPress={() => nav.toEventDetail(row.eventId)}
                  action={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${row.title}에서 맡은 일 고치기`}
                      hitSlop={10}
                      onPress={() => {
                        haptics.light()
                        setTarget({
                          eventId: row.eventId,
                          title: row.title,
                          when,
                          saved: { role: row.role, note: row.note },
                        })
                      }}
                      style={styles.end}
                    >
                      <Ionicons
                        name="ellipsis-horizontal"
                        size={18}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  }
                />
              )
            }}
          />
        </DetailSection>
      ) : candidatesQuery.isLoading ? (
        <LoadingState label="그때 있었던 일을 찾고 있어요" />
      ) : suggestions.length === 0 ? (
        <EmptyState
          title="아직 이어진 사건이 없어요"
          description="이 인물이 함께한 사건을 골라 이어 주세요."
          actionLabel="사건 잇기"
          onAction={openPicker}
        />
      ) : null}

      {suggestions.length > 0 ? (
        <DetailSection
          title={rows.length > 0 ? '이 일도 함께했나요?' : '이 일을 함께했나요?'}
          rightAction={
            rows.length > 0 ? null : (
              <SectionAddButton label="다른 사건 잇기" onPress={openPicker} />
            )
          }
        >
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            살아 있는 동안 그 나라에서 있었던 일이에요
          </Text>
          <RowGroup
            items={suggestions}
            firstVisible={FIRST_SUGGESTIONS}
            keyOf={(candidate) => candidate.id}
            renderRow={(candidate) => {
              const when = whenOf(candidate)
              return (
                <ListRow
                  leading={<RowIcon name="book-outline" />}
                  title={candidate.title}
                  titleLines={2}
                  meta={[when, candidate.countryNames.slice(0, 2).join('·')]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => nav.toEventDetail(candidate.id)}
                  action={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${candidate.title} 잇기`}
                      hitSlop={10}
                      onPress={() => {
                        haptics.light()
                        setTarget({ eventId: candidate.id, title: candidate.title, when })
                      }}
                      style={styles.end}
                    >
                      <Ionicons
                        name="add-circle-outline"
                        size={26}
                        color={colors.text.secondary}
                      />
                    </Pressable>
                  }
                />
              )
            }}
          />
        </DetailSection>
      ) : null}

      <EntityConnectionsCard kind="person" entityId={person.id} />

      {pickerOpen ? (
        <EventLinkPicker
          title="함께한 사건"
          excludeIds={linkedIds}
          onPick={(candidate) => {
            const when =
              formatEventDate(candidate.startDate, candidate.startDatePrecision) ??
              formatStructuredDate({
                era: candidate.startEra,
                year: candidate.startYear,
                precision: 'year',
              })
            setTimeout(
              () => setTarget({ eventId: candidate.id, title: candidate.title, when }),
              PICKER_LEAVE_MS,
            )
          }}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
      {target ? (
        <EventLinkSheet
          personId={person.id}
          personName={formatPersonDisplayName(person)}
          target={target}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  end: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
})
