import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type {
  EventPhaseInput,
  EventPhaseItem,
} from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import { LineField, SheetButton } from '@/src/shared/ui/form-fields'

const toWhole = (text: string) => (Number(text) > 0 ? Number(text) : null)

const toInput = (phase: EventPhaseItem): EventPhaseInput => {
  const { order: _order, ...rest } = phase
  return rest
}

/** 긴 사건을 나눈 한 장(章)을 적거나 고치는 아래 창 */
export function PhaseSheet({
  event,
  editing,
  onClose,
}: {
  event: EventItem
  editing: EventPhaseItem | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(editing?.title ?? '')
  const [description, setDescription] = useState(editing?.description ?? '')
  const [start, setStart] = useState<HistoricalDateFieldValue>({
    era: editing?.startEra ?? 'AD',
    year: editing?.startYear?.toString() ?? '',
    month: editing?.startMonth?.toString() ?? '',
    day: editing?.startDay?.toString() ?? '',
  })
  const [end, setEnd] = useState<HistoricalDateFieldValue>({
    era: editing?.endEra ?? 'AD',
    year: editing?.endYear?.toString() ?? '',
    month: editing?.endMonth?.toString() ?? '',
    day: editing?.endDay?.toString() ?? '',
  })

  const mutation = useMutation({
    mutationFn: async (removing: boolean) => {
      // 목록째 보내므로 그사이 바뀐 국면을 지우지 않게 새로 읽는다
      const latest = await eventsApi.getById(event.id)
      const phases = [...(latest.phases ?? [])]
        .sort((left, right) => left.order - right.order)
        .map(toInput)
      if (removing)
        return eventsApi.syncPhases(
          event.id,
          phases.filter((phase) => phase.id !== editing?.id),
        )
      const startYear = toWhole(start.year)
      const endYear = toWhole(end.year)
      const input: EventPhaseInput = {
        ...(editing ? { id: editing.id } : {}),
        title: title.trim(),
        description: description.trim() || null,
        startEra: startYear ? start.era : null,
        startYear,
        startMonth: startYear ? toWhole(start.month) : null,
        startDay: startYear ? toWhole(start.day) : null,
        endEra: endYear ? end.era : null,
        endYear,
        endMonth: endYear ? toWhole(end.month) : null,
        endDay: endYear ? toWhole(end.day) : null,
      }
      if (editing)
        return eventsApi.syncPhases(
          event.id,
          phases.map((phase) => (phase.id === editing.id ? input : phase)),
        )
      // 새 국면은 시작한 때를 보고 제자리에 끼운다
      const stamp = (phase: EventPhaseInput) =>
        (toSignedYear(phase.startEra, phase.startYear) ?? Infinity) * 10000 +
        (phase.startMonth ?? 0) * 100 +
        (phase.startDay ?? 0)
      const index = phases.findIndex((phase) => stamp(phase) > stamp(input))
      return eventsApi.syncPhases(
        event.id,
        index < 0
          ? [...phases, input]
          : [...phases.slice(0, index), input, ...phases.slice(index)],
      )
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('국면을 담지 못했어요', formatErrorMessage(err))
    },
  })

  return (
    <BottomSheet
      visible
      closable={!mutation.isPending}
      title={editing ? '국면 고치기' : '국면 나누기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {editing ? (
            <View style={styles.flex}>
              <SheetButton
                label="지우기"
                tone="quiet"
                disabled={mutation.isPending}
                onPress={() =>
                  showDialog(
                    '이 국면을 지울까요?',
                    `‘${editing.title}’ 구분만 사라지고, 하위 사건은 그대로 있어요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '지우기',
                        style: 'destructive',
                        onPress: () => mutation.mutate(true),
                      },
                    ],
                  )
                }
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            <SheetButton
              label={editing ? '고치기' : '나누기'}
              loading={mutation.isPending}
              disabled={!title.trim()}
              onPress={() => mutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <LineField
        first
        label="국면 이름"
        value={title}
        onChangeText={setTitle}
        placeholder="예: 파리 포위"
      />
      <View style={styles.dates}>
        <DateLine label="시작" value={start} onChange={setStart} />
        <DateLine label="끝" value={end} onChange={setEnd} />
      </View>
      <LineField
        first
        label="어떤 때였나요"
        value={description}
        onChangeText={setDescription}
        placeholder="한두 문장이면 넉넉해요"
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  dates: { gap: 10 },
})
