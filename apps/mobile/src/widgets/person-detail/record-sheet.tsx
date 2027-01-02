import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { SheetButton } from '@/src/shared/ui/form-fields'

/** 인물이나 나라에 딸린 기록 하나를 적거나 고치거나 지우는 아래 창의 틀 */
export function RecordSheet({
  title,
  savedName,
  removeNote,
  incomplete,
  problem,
  onSave,
  onRemove,
  onClose,
  children,
}: {
  title: string
  /** 고치는 중인 기록의 이름. 새로 적을 때는 없다 */
  savedName: string | null
  /** 지울 때 함께 사라지거나 그대로 남는 것 */
  removeNote?: string
  /** 꼭 필요한 것이 비었는지 — 단추만 잠근다 */
  incomplete: boolean
  /** 잘못 적은 것이 있으면 그 까닭 */
  problem: string | null
  onSave: () => Promise<unknown>
  /** 없으면 지우는 단추를 두지 않는다 */
  onRemove?: () => Promise<unknown>
  onClose: () => void
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: (removing: boolean) => (removing && onRemove ? onRemove() : onSave()),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.persons.all }),
        queryClient.invalidateQueries({ queryKey: qk.nationRecords.all }),
      ])
      haptics.success()
      onClose()
    },
    onError: (err, removing) => {
      haptics.error()
      showDialog(removing ? '지우지 못했어요' : '적지 못했어요', formatErrorMessage(err))
    },
  })
  const busy = mutation.isPending
  return (
    <BottomSheet
      visible
      closable={!busy}
      title={title}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {problem ? (
            <Text style={[Typography.bodySm, { color: colors.status.danger }]}>
              {keepWords(problem)}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {savedName && onRemove ? (
              <View style={styles.flex}>
                <SheetButton
                  label="지우기"
                  tone="quiet"
                  disabled={busy}
                  onPress={() =>
                    showDialog(
                      '이 기록을 지울까요?',
                      `‘${savedName}’에 적어 둔 것이 모두 사라지고 되돌릴 수 없어요.${removeNote ? ` ${removeNote}` : ''}`,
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
                label={savedName ? '고치기' : '적어 두기'}
                loading={busy}
                disabled={incomplete || Boolean(problem)}
                onPress={() => mutation.mutate(false)}
              />
            </View>
          </View>
        </View>
      }
    >
      {children}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: 10 },
  buttons: { flexDirection: 'row', gap: 10 },
})
