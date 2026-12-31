import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import {
  EventTimelineItem,
  isSameEventYear,
} from '@/src/entities/event/event-card'
import type { EventPhaseItem } from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import {
  formatEventPeriodShort,
  formatStructuredDate,
  sortByStart,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ActionSheet } from '@/src/shared/ui/action-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { showDialog } from '@/src/shared/ui/dialog'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { DashedSlot } from '@/src/shared/ui/form-fields'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { EventLinkPicker } from './event-link-picker'
import { type ParentLink, ParentLinkSheet } from './parent-link-sheet'
import { PhaseSheet } from './phase-sheet'

function formatPhasePeriod(phase: EventPhaseItem): string | null {
  const start = formatStructuredDate({
    era: phase.startEra,
    year: phase.startYear,
    month: phase.startMonth,
    day: phase.startDay,
  })
  const end = formatStructuredDate({
    era: phase.endEra,
    year: phase.endYear,
    month: phase.endMonth,
    day: phase.endDay,
  })
  if (!start && !end) return null
  if (!end) return `${start}부터`
  if (!start) return `${end}까지`
  return start === end ? start : `${start} — ${end}`
}

/** 전개 — 국면으로 나누어 보고, 하위 사건을 차례로 따라간다 */
export function TimelineTab({
  event,
  scaleLine,
  promoting,
  onPromote,
  onFindChildren,
}: {
  event: EventItem
  scaleLine: string | null
  promoting: boolean
  onPromote: () => void
  onFindChildren: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [phaseSheet, setPhaseSheet] = useState<{
    editing: EventPhaseItem | null
  } | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [childPickerOpen, setChildPickerOpen] = useState(false)
  const [parentLink, setParentLink] = useState<ParentLink | null>(null)

  // 하위 목록에는 묶인 까닭이 오지 않는다 — 적힌 것을 모르고 덮지 않게 그 사건에서 읽는다
  const openChildLink = async (child: EventItem) => {
    try {
      const latest = await queryClient.fetchQuery({
        queryKey: qk.events.detail(child.id),
        queryFn: () => eventsApi.getById(child.id),
      })
      setParentLink({
        child,
        parent: event,
        reason: latest.parentLinkReason ?? '',
        linked: true,
      })
    } catch (err) {
      haptics.error()
      showDialog('하위 사건을 불러오지 못했어요', formatErrorMessage(err))
    }
  }

  const isCollection = event.kind === 'COLLECTION'
  const childEvents = sortByStart(event.childEvents ?? [])
  const extraChildren = event.extraChildren ?? []
  const phases = [...(event.phases ?? [])].sort(
    (left, right) => left.order - right.order,
  )
  const divider = { borderTopColor: colors.border.hairline }

  return (
    <View style={styles.stack}>
      {phases.length > 0 ? (
        <DetailSection
          icon="list-outline"
          title="국면"
          count={phases.length}
          rightAction={
            <SectionAddButton
              label="국면 추가"
              onPress={() => setPhaseSheet({ editing: null })}
            />
          }
        >
          <View>
            {phases.map((phase, phaseIndex) => {
              const period = formatPhasePeriod(phase)
              return (
                <Pressable
                  key={phase.id}
                  accessibilityRole="button"
                  accessibilityHint="눌러서 고칩니다"
                  onPress={() => {
                    haptics.selection()
                    setPhaseSheet({ editing: phase })
                  }}
                  style={({ pressed }) => [
                    styles.phase,
                    phaseIndex > 0 && [styles.rowDivider, divider],
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Text style={[styles.phaseNumber, { color: colors.text.muted }]}>
                    {phaseIndex + 1}
                  </Text>
                  <View style={styles.flex}>
                    <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                      {keepWords(phase.title)}
                    </Text>
                    {period ? (
                      <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                        {period}
                      </Text>
                    ) : null}
                    {phase.description ? (
                      <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                        {keepWords(phase.description)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              )
            })}
          </View>
        </DetailSection>
      ) : null}

      {isCollection || childEvents.length > 0 ? (
        <DetailSection
          icon="git-branch-outline"
          title="하위 사건"
          count={childEvents.length}
          rightAction={
            <SectionAddButton
              label="하위 사건 추가"
              onPress={() =>
                isCollection
                  ? setAddOpen(true)
                  : nav.toEventCreate(undefined, event.id)
              }
            />
          }
        >
          {scaleLine ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              {scaleLine}
            </Text>
          ) : null}
          {childEvents.length > 0 ? (
            <View style={styles.childTimeline}>
              {childEvents.map((child, childIndex) => (
                <EventTimelineItem
                  key={child.id}
                  event={child}
                  isFirst={childIndex === 0}
                  isLast={childIndex === childEvents.length - 1}
                  showYear={!isSameEventYear(childEvents[childIndex - 1], child)}
                />
              ))}
            </View>
          ) : null}
          {isCollection ? (
            <DashedSlot
              icon="sparkles"
              label={
                childEvents.length > 0
                  ? 'AI로 빠진 하위 사건 찾기'
                  : 'AI로 하위 사건 찾기'
              }
              hint="전투·회담·조약을 찾아 골라서 한 번에 등록해요"
              onPress={onFindChildren}
            />
          ) : null}
        </DetailSection>
      ) : (
        <DashedSlot
          card
          icon="git-branch-outline"
          label="묶음 사건으로 바꾸기"
          hint="전쟁처럼 여러 사건을 아래에 담을 수 있게 돼요"
          loading={promoting}
          onPress={onPromote}
        />
      )}

      {phases.length === 0 && isCollection ? (
        <DashedSlot
          card
          icon="list-outline"
          label="국면 나누기"
          hint="긴 흐름을 ‘개전’, ‘포위’처럼 몇 장으로 나눠 봐요"
          onPress={() => setPhaseSheet({ editing: null })}
        />
      ) : null}

      {extraChildren.length > 0 ? (
        <DetailSection
          icon="git-network-outline"
          title="함께 묶인 사건"
          count={extraChildren.length}
        >
          <View>
            {extraChildren.map((child, childIndex) => (
              <Pressable
                key={child.id}
                accessibilityRole="button"
                onPress={() => {
                  haptics.light()
                  nav.toEventDetail(child.id)
                }}
                style={({ pressed }) => [
                  styles.row,
                  childIndex > 0 && [styles.rowDivider, divider],
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <View style={styles.flex}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(child.title)}
                  </Text>
                  {child.reason ? (
                    <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                      {keepWords(child.reason)}
                    </Text>
                  ) : null}
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.text.muted}
                />
              </Pressable>
            ))}
          </View>
        </DetailSection>
      ) : null}

      <ActionSheet
        visible={addOpen}
        title="하위 사건"
        actions={[
          {
            key: 'create',
            label: '새로 적기',
            icon: 'create-outline',
            onPress: () => nav.toEventCreate(undefined, event.id),
          },
          {
            key: 'link',
            label: '이미 있는 사건 데려오기',
            icon: 'link-outline',
            onPress: () => setLinkPickerOpen(true),
          },
          {
            key: 'ai',
            label: 'AI로 찾기',
            icon: 'sparkles-outline',
            onPress: onFindChildren,
          },
          ...(childEvents.length > 0
            ? [
                {
                  key: 'reason',
                  label: '묶인 까닭 적기 · 빼기',
                  icon: 'git-branch-outline' as const,
                  onPress: () => setChildPickerOpen(true),
                },
              ]
            : []),
        ]}
        onClose={() => setAddOpen(false)}
      />

      {linkPickerOpen ? (
        <EventLinkPicker
          title="데려올 사건"
          excludeIds={
            new Set([
              event.id,
              ...(event.parentEvent ? [event.parentEvent.id] : []),
              ...childEvents.map((child) => child.id),
            ])
          }
          onPick={(candidate) =>
            setParentLink({
              child: candidate,
              parent: event,
              reason: '',
              linked: false,
              movingFrom: candidate.parentEventTitle,
            })
          }
          onClose={() => setLinkPickerOpen(false)}
        />
      ) : null}
      <EntityPickerModal
        visible={childPickerOpen}
        title="어느 하위 사건인가요"
        allowClear={false}
        placeholder="사건 이름으로 찾기"
        options={childEvents.map((child) => ({
          id: child.id,
          label: child.title,
          subtitle: formatEventPeriodShort(child),
        }))}
        onSelect={(option) => {
          const child = childEvents.find((item) => item.id === option?.id)
          if (child) void openChildLink(child)
        }}
        onClose={() => setChildPickerOpen(false)}
      />
      {parentLink ? (
        <ParentLinkSheet
          key={parentLink.child.id}
          link={parentLink}
          onClose={() => setParentLink(null)}
        />
      ) : null}
      {phaseSheet ? (
        <PhaseSheet
          event={event}
          editing={phaseSheet.editing}
          onClose={() => setPhaseSheet(null)}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  stack: { gap: 12 },
  childTimeline: { marginLeft: -10 },
  rowDivider: { borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  phase: { flexDirection: 'row', gap: 12, paddingVertical: 11 },
  phaseNumber: {
    width: 18,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
})
