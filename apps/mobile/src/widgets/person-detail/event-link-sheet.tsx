import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'

const COMMON_ROLES = ['이끈 사람', '지휘관', '협상한 사람', '서명한 사람', '함께한 사람']

export interface EventLinkTarget {
  eventId: string
  title: string
  when: string | null
  /** 이미 이어진 사건을 고칠 때만 */
  saved?: { role: string | null; note: string | null }
}

/** 이 인물이 사건에서 무엇을 했는지 적고 잇는 아래 창. 나중에 고치거나 뺄 때도 쓴다 */
export function EventLinkSheet({
  personId,
  personName,
  target,
  onClose,
}: {
  personId: string
  personName: string
  target: EventLinkTarget
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { saved } = target
  const [role, setRole] = useState(saved?.role ?? '')
  const [note, setNote] = useState(saved?.note ?? '')

  const mutation = useMutation({
    mutationFn: (removing: boolean) =>
      removing
        ? personsApi.unlinkEvent(personId, target.eventId)
        : personsApi.linkEvent(personId, target.eventId, {
            role: role.trim() || null,
            note: note.trim() || null,
          }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.persons.all }),
        queryClient.invalidateQueries({ queryKey: qk.events.detail(target.eventId) }),
        queryClient.invalidateQueries({
          queryKey: qk.entityGraph.connections('person', personId),
        }),
      ])
      haptics.success()
      onClose()
    },
    onError: (err, removing) => {
      haptics.error()
      showDialog(
        removing ? '사건에서 빼지 못했어요' : '사건을 잇지 못했어요',
        formatErrorMessage(err),
      )
    },
  })
  const busy = mutation.isPending

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={saved ? '맡은 일 고치기' : '사건 잇기'}
      onClose={onClose}
      footer={
        <View style={styles.buttons}>
          {saved ? (
            <View style={styles.flex}>
              <SheetButton
                label="빼기"
                tone="quiet"
                disabled={busy}
                onPress={() =>
                  showDialog(
                    '이 사건에서 뺄까요?',
                    `‘${target.title}’의 참여 인물에서도 ${personName}의 이름이 빠져요. 사건과 인물 기록은 그대로 있어요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '빼기',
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
              loading={busy}
              onPress={() => mutation.mutate(false)}
            />
          </View>
        </View>
      }
    >
      <SheetSubject
        mark={<RowIcon name="book-outline" />}
        title={target.title}
        detail={target.when}
      />
      <SheetGroup label="무엇을 했나요" hint="모르면 비워 두어도 돼요">
        {COMMON_ROLES.map((choice) => (
          <ChoiceChip
            key={choice}
            label={choice}
            selected={role.trim() === choice}
            onPress={() => setRole((prev) => (prev.trim() === choice ? '' : choice))}
          />
        ))}
      </SheetGroup>
      <View>
        <LineField
          first
          label="맡은 일"
          value={role}
          onChangeText={setRole}
          maxLength={100}
          placeholder="위에 없으면 직접 적어요"
        />
        <LineField
          label="더 적을 말"
          value={note}
          onChangeText={setNote}
          multiline
          placeholder="그 자리에서 무엇을 했는지"
        />
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', gap: 8 },
})
