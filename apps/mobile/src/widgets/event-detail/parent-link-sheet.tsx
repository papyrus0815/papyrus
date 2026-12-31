import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { UpdateEventPayload } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { LineField, SheetButton } from '@/src/shared/ui/form-fields'

export interface ParentLink {
  child: { id: string; title: string }
  parent: { id: string; title: string }
  reason: string
  /** 이미 이 묶음에 들어 있다 */
  linked: boolean
  /** 지금 들어 있는 다른 묶음 — 옮기면 거기서는 빠진다 */
  movingFrom?: string | null
}

/** 한 사건을 묶음 사건에 넣거나, 묶인 까닭을 적거나, 빼는 아래 창 */
export function ParentLinkSheet({
  link,
  onClose,
}: {
  link: ParentLink
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [reason, setReason] = useState(link.reason)
  const mutation = useMutation({
    mutationFn: (payload: UpdateEventPayload) =>
      eventsApi.update(link.child.id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('묶음을 바꾸지 못했어요', formatErrorMessage(err))
    },
  })
  const busy = mutation.isPending

  const askRemove = () =>
    showDialog(
      '묶음에서 뺄까요?',
      `‘${link.child.title}’ 사건은 그대로 두고, ‘${link.parent.title}’ 아래에서만 빼요.`,
      [
        { text: '그냥 둘래요', style: 'cancel' },
        {
          text: '빼기',
          style: 'destructive',
          onPress: () => mutation.mutate({ parentEventId: null }),
        },
      ],
    )

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={link.linked ? '묶인 까닭' : '묶음에 넣기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {link.linked ? (
            <View style={styles.flex}>
              <SheetButton
                label="묶음에서 빼기"
                tone="quiet"
                disabled={busy}
                onPress={askRemove}
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            <SheetButton
              label={link.linked ? '적어 두기' : '넣기'}
              loading={busy}
              disabled={link.linked && reason.trim() === link.reason.trim()}
              onPress={() =>
                mutation.mutate({
                  ...(link.linked ? {} : { parentEventId: link.parent.id }),
                  ...(link.linked || reason.trim()
                    ? {
                        parentLinkReasons: [
                          {
                            parentEventId: link.parent.id,
                            reason: reason.trim() || null,
                          },
                        ],
                      }
                    : {}),
                })
              }
            />
          </View>
        </View>
      }
    >
      <View style={styles.names}>
        <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
          {keepWords(link.parent.title)} 아래에
        </Text>
        <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
          {keepWords(link.child.title)}
        </Text>
        {link.movingFrom ? (
          <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
            {keepWords(`지금 들어 있는 ‘${link.movingFrom}’에서는 빠져요`)}
          </Text>
        ) : null}
      </View>
      <LineField
        first
        label="왜 함께 묶이나요"
        value={reason}
        onChangeText={setReason}
        maxLength={500}
        placeholder="예: 전쟁의 승패를 가른 전투 (비워 두어도 돼요)"
      />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  names: { gap: 2 },
})
