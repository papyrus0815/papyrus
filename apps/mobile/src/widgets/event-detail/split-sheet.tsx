import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { SplitTarget } from '@/src/shared/api/event-extras.types'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DateLine } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { type SplitRow, splitRowProblem, toSplitInput, toSplitRows } from './split.lib'

const TARGETS: readonly { key: SplitTarget; label: string }[] = [
  { key: 'CHILD', label: '하위 사건' },
  { key: 'BACKGROUND', label: '배경' },
  { key: 'AFTERMATH', label: '그 뒤' },
  { key: 'DROP', label: '버리기' },
]

/** 한 사건을 묶음 사건으로 — 적어 둔 전개 단락을 어디로 보낼지 정한다 */
export function SplitSheet({
  event,
  onDone,
  onClose,
}: {
  event: EventItem
  onDone: (madeCount: number) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<SplitRow[]>(() => toSplitRows(event))
  const [tried, setTried] = useState(false)

  const patchRow = (sectionId: string, patch: Partial<SplitRow>) =>
    setRows((prev) =>
      prev.map((row) => (row.sectionId === sectionId ? { ...row, ...patch } : row)),
    )

  const mutation = useMutation({
    mutationFn: () => eventsApi.promoteToCollection(event.id, rows.map(toSplitInput)),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: qk.events.all })
      haptics.success()
      onDone(result.createdChildIds.length)
    },
    onError: (err) => {
      haptics.error()
      showDialog('묶음 사건으로 바꾸지 못했어요', formatErrorMessage(err))
    },
  })

  const submit = () => {
    if (rows.some(splitRowProblem)) {
      haptics.error()
      setTried(true)
      const index = rows.findIndex(splitRowProblem)
      showDialog(`${index + 1}번째 단락을 봐 주세요`, splitRowProblem(rows[index]) ?? '')
      return
    }
    const dropped = rows.filter((row) => row.to === 'DROP' && row.preview)
    if (dropped.length === 0) {
      mutation.mutate()
      return
    }
    showDialog(
      `단락 ${dropped.length}개를 버릴까요?`,
      `${dropped.map((row) => `‘${row.sectionTitle || row.preview.slice(0, 16)}’`).join(', ')}에 적은 글은 사라지고 되돌릴 수 없어요.`,
      [
        { text: '더 볼게요', style: 'cancel' },
        { text: '버리고 바꾸기', style: 'destructive', onPress: () => mutation.mutate() },
      ],
    )
  }

  const madeCount = rows.filter((row) => row.to === 'CHILD' && !row.subjectTitle).length

  return (
    <BottomSheet
      visible
      closable={!mutation.isPending}
      title="묶음 사건으로 바꾸기"
      onClose={onClose}
      footer={
        <SheetButton
          label={madeCount > 0 ? `하위 사건 ${madeCount}건 만들고 바꾸기` : '묶음 사건으로 바꾸기'}
          loading={mutation.isPending}
          onPress={submit}
        />
      }
    >
      <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
        {keepWords(
          '묶음 사건의 전개는 하위 사건이 맡아요. 적어 둔 단락을 어디로 보낼지 골라 주세요.',
        )}
      </Text>
      {rows.map((row) => {
        const problem = tried ? splitRowProblem(row) : null
        return (
          <View key={row.sectionId} style={styles.row}>
            <View style={styles.words}>
              <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                {keepWords(row.sectionTitle || '제목 없는 단락')}
              </Text>
              {row.preview ? (
                <Text
                  numberOfLines={2}
                  style={[Typography.bodySm, { color: colors.text.muted }]}
                >
                  {row.preview}
                </Text>
              ) : null}
            </View>
            <View style={styles.chips}>
              {TARGETS.map((target) => (
                <ChoiceChip
                  key={target.key}
                  label={target.label}
                  selected={row.to === target.key}
                  onPress={() => patchRow(row.sectionId, { to: target.key })}
                />
              ))}
            </View>
            {row.to !== 'CHILD' ? null : row.subjectTitle ? (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {keepWords(`이미 있는 하위 사건 ‘${row.subjectTitle}’의 이야기로 옮겨요.`)}
              </Text>
            ) : (
              <View style={styles.fields}>
                <LineField
                  first
                  label="하위 사건 이름"
                  value={row.title}
                  onChangeText={(title) => patchRow(row.sectionId, { title })}
                  placeholder="예: 파리 포위"
                />
                <DateLine
                  label="시작"
                  value={row.start}
                  onChange={(start) => patchRow(row.sectionId, { start })}
                />
                <DateLine
                  label="끝"
                  value={row.end}
                  onChange={(end) => patchRow(row.sectionId, { end })}
                />
              </View>
            )}
            {problem ? (
              <Text style={[Typography.bodySm, { color: colors.text.danger }]}>
                {problem}
              </Text>
            ) : null}
          </View>
        )
      })}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  row: { gap: 12, paddingTop: Space.lg },
  words: { gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fields: { gap: 10 },
})
