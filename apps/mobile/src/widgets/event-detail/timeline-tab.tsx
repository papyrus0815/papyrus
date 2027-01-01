import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import type { EventPhaseItem } from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import {
  formatEventPeriodShort,
  sortByStart,
} from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { type ActionItem, ActionSheet } from '@/src/shared/ui/action-sheet'
import { AddTiles } from '@/src/shared/ui/add-tiles'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { showDialog } from '@/src/shared/ui/dialog'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { ChapterList, ChildTimeline } from './chapter-list'
import { EventLinkPicker } from './event-link-picker'
import { type EventMapPlan, startsWithCityNames } from './event-map.lib'
import { EventMapPreview } from './event-map-preview'
import { type ParentLink, ParentLinkSheet } from './parent-link-sheet'
import { sortPhases } from './phase.lib'
import { PhaseSheet } from './phase-sheet'

/** 전개 — 국면으로 나누어 보고, 하위 사건을 차례로 따라간다 */
export function TimelineTab({
  event,
  scaleLine,
  mapPlan,
  onOpenMap,
  promoting,
  onPromote,
  onFindChildren,
  onSplitPhases,
}: {
  event: EventItem
  scaleLine: string | null
  mapPlan: EventMapPlan
  onOpenMap: () => void
  promoting: boolean
  onPromote: () => void
  onFindChildren: () => void
  onSplitPhases: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [phaseSheet, setPhaseSheet] = useState<{
    editing: EventPhaseItem | null
  } | null>(null)
  const [phaseMenuOpen, setPhaseMenuOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [childPickerFor, setChildPickerFor] = useState<'reason' | 'phase' | null>(null)
  const [movingChild, setMovingChild] = useState<EventItem | null>(null)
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
  const phases = sortPhases(event.phases ?? [])
  const moveToPhase = async (child: EventItem, phaseId: string | null) => {
    try {
      await eventsApi.update(child.id, { phaseId })
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
      haptics.success()
    } catch (err) {
      haptics.error()
      showDialog('자리를 옮기지 못했어요', formatErrorMessage(err))
    }
  }
  const listPhaseChoices = (child: EventItem): ActionItem[] => {
    const chosenId = phases.find((phase) => phase.id === child.phaseId)?.id ?? null
    return [
      { id: null, label: '날짜에 맞춰 두기' },
      ...phases.map((phase, index) => ({
        id: phase.id,
        label: `${index + 1}. ${phase.title}`,
      })),
    ].map((choice) => ({
      key: choice.id ?? 'auto',
      label: choice.label,
      icon: choice.id === chosenId ? 'checkmark-circle' : 'ellipse-outline',
      onPress: () => void moveToPhase(child, choice.id),
    }))
  }
  const phaseActions: ActionItem[] = [
    {
      key: 'phase-ai',
      label: 'AI에게 국면 나눠 달라기',
      icon: 'sparkles-outline',
      onPress: onSplitPhases,
    },
    {
      key: 'phase',
      label: '국면 직접 적기',
      icon: 'list-outline',
      onPress: () => setPhaseSheet({ editing: null }),
    },
  ]
  const divider = { borderTopColor: colors.border.hairline }

  return (
    <View style={styles.stack}>
      {isCollection || childEvents.length > 0 || phases.length > 0 ? (
        <DetailSection
          icon="git-branch-outline"
          title={phases.length > 0 ? '국면과 하위 사건' : '하위 사건'}
          count={childEvents.length}
          rightAction={
            <SectionAddButton
              label="하위 사건이나 국면 추가"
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
          {mapPlan.isJourney ? (
            <View style={styles.map}>
              <EventMapPreview
                plan={mapPlan}
                height={190}
                cityNames={startsWithCityNames(event)}
                onOpen={onOpenMap}
              />
              {mapPlan.missingCount > 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                  {keepWords(
                    `좌표가 없는 ${mapPlan.missingCount}건은 지도에서 빠졌어요.`,
                  )}
                </Text>
              ) : null}
            </View>
          ) : null}
          {phases.length > 0 ? (
            <ChapterList
              phases={phases}
              events={childEvents}
              onEditPhase={(phase) => setPhaseSheet({ editing: phase })}
            />
          ) : childEvents.length > 0 ? (
            <ChildTimeline events={childEvents} />
          ) : (
            <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
              {keepWords('아직 비어 있어요. 이 안에서 벌어진 일을 하나씩 담아 보세요.')}
            </Text>
          )}
        </DetailSection>
      ) : null}

      <AddTiles
        tiles={
          isCollection
            ? [
                {
                  key: 'children',
                  icon: 'sparkles',
                  label: childEvents.length > 0 ? '빠진 사건 찾기' : '하위 사건 찾기',
                  hint: 'AI가 전투·회담·조약을 찾아 주면 골라서 등록해요',
                  onPress: onFindChildren,
                },
                ...(phases.length > 0
                  ? []
                  : [
                      {
                        key: 'phases',
                        icon: 'list-outline' as const,
                        label: '국면 나누기',
                        hint: '긴 흐름을 ‘개전’, ‘포위’처럼 몇 장으로 나눠 봐요',
                        onPress: () => setPhaseMenuOpen(true),
                      },
                    ]),
              ]
            : childEvents.length > 0
              ? []
              : [
                  {
                    key: 'promote',
                    icon: 'git-branch-outline',
                    label: '묶음 사건으로 바꾸기',
                    hint: '전쟁처럼 여러 사건을 아래에 담을 수 있게 돼요',
                    loading: promoting,
                    onPress: onPromote,
                  },
                ]
        }
      />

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
        title="무엇을 더할까요"
        actions={[
          {
            key: 'create',
            label: '하위 사건 새로 적기',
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
            label: 'AI로 하위 사건 찾기',
            icon: 'sparkles-outline',
            onPress: onFindChildren,
          },
          ...(phases.length > 0 ? phaseActions : []),
          ...(childEvents.length > 0
            ? [
                {
                  key: 'reason',
                  label: '묶인 까닭 적기 · 빼기',
                  icon: 'git-branch-outline' as const,
                  onPress: () => setChildPickerFor('reason'),
                },
              ]
            : []),
          ...(childEvents.length > 0 && phases.length > 0
            ? [
                {
                  key: 'move',
                  label: '하위 사건을 다른 국면으로',
                  icon: 'swap-vertical-outline' as const,
                  onPress: () => setChildPickerFor('phase'),
                },
              ]
            : []),
        ]}
        onClose={() => setAddOpen(false)}
      />
      <ActionSheet
        visible={phaseMenuOpen}
        title="국면 나누기"
        actions={phaseActions}
        onClose={() => setPhaseMenuOpen(false)}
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
        visible={childPickerFor !== null}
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
          if (!child) return
          if (childPickerFor === 'phase') setMovingChild(child)
          else void openChildLink(child)
        }}
        onClose={() => setChildPickerFor(null)}
      />
      <ActionSheet
        visible={movingChild !== null}
        title={movingChild ? `‘${movingChild.title}’의 자리` : ''}
        actions={movingChild ? listPhaseChoices(movingChild) : []}
        onClose={() => setMovingChild(null)}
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
  map: { gap: 8, paddingBottom: 4 },
  rowDivider: { borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
})
