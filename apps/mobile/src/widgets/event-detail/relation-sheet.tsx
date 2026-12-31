import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type {
  EventRelationDirection,
  EventRelationItem,
  EventRelationType,
} from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { RELATION_TYPES } from './relation.lib'

export type RelationTarget =
  | { kind: 'new'; eventId: string; title: string }
  | { kind: 'saved'; relation: EventRelationItem }

/** 두 사건이 어떻게 이어졌는지 정하고, 고치고, 끊는 아래 창 */
export function RelationSheet({
  eventId,
  target,
  onClose,
}: {
  eventId: string
  target: RelationTarget
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const saved = target.kind === 'saved' ? target.relation : null
  const title = target.kind === 'saved' ? target.relation.event.title : target.title
  const [type, setType] = useState<EventRelationType>(saved?.relationType ?? 'LED_TO')
  const [direction, setDirection] = useState<EventRelationDirection>(
    saved?.direction ?? 'outgoing',
  )
  const [reason, setReason] = useState(saved?.description ?? '')

  const mutation = useMutation({
    mutationFn: async (removing: boolean): Promise<unknown> => {
      const input = {
        relationType: type,
        direction,
        description: reason.trim() || null,
      }
      if (target.kind === 'new')
        return eventsApi.createRelation(eventId, {
          ...input,
          relatedEventId: target.eventId,
        })
      return removing
        ? eventsApi.removeRelation(eventId, target.relation.id)
        : eventsApi.updateRelation(eventId, target.relation.id, input)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.relations(eventId) })
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(eventId) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('두 사건의 연결을 바꾸지 못했어요', formatErrorMessage(err))
    },
  })
  const meta = RELATION_TYPES[type]

  return (
    <BottomSheet
      visible
      closable={!mutation.isPending}
      title={title}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {saved ? (
            <View style={styles.flex}>
              <SheetButton
                label="연결 끊기"
                tone="quiet"
                disabled={mutation.isPending}
                onPress={() =>
                  showDialog(
                    '두 사건의 인연을 끊을까요?',
                    `‘${title}’ 사건과의 연결만 끊고, 기록은 그대로 둬요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '연결 끊기',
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
              label={saved ? '고치기' : '잇기'}
              loading={mutation.isPending}
              onPress={() => mutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <View style={styles.group}>
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
          두 사건은 어떤 사이인가요
        </Text>
        <View style={styles.chips}>
          {(Object.keys(RELATION_TYPES) as EventRelationType[]).map((typeKey) => (
            <ChoiceChip
              key={typeKey}
              label={RELATION_TYPES[typeKey].label}
              selected={typeKey === type}
              onPress={() => setType(typeKey)}
            />
          ))}
        </View>
      </View>
      {/* 고를 때 아래가 밀리지 않게 자리는 늘 둔다 */}
      <View style={[styles.group, !meta.directional && styles.hidden]}>
        <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
          저 사건은
        </Text>
        <View style={styles.chips}>
          {(['incoming', 'outgoing'] as const).map((item) => (
            <ChoiceChip
              key={item}
              label={meta[item]}
              selected={meta.directional && item === direction}
              onPress={() => {
                if (meta.directional) setDirection(item)
              }}
            />
          ))}
        </View>
      </View>
      <LineField
        first
        label="어떻게 이어졌는지"
        value={reason}
        onChangeText={setReason}
        maxLength={500}
        placeholder="한두 문장으로 적어 주세요 (비워 두어도 돼요)"
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  group: { gap: 9 },
  hidden: { opacity: 0.35 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
})
