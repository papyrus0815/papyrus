import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { commentsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { CommentItem } from '@/src/shared/api/event-extras.types'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { showDialog } from '@/src/shared/ui/dialog'
import { DashedSlot, GrowingInput, SheetButton } from '@/src/shared/ui/form-fields'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'

const MAX_LENGTH = 1000

function formatWrittenAt(iso: string): string {
  const written = new Date(iso)
  const minutes = Math.floor((Date.now() - written.getTime()) / 60_000)
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간 전`
  return `${written.getFullYear()}.${written.getMonth() + 1}.${written.getDate()}`
}

/** 이 사건에 남긴 한마디들 */
export function CommentsSection({ eventId }: { eventId: string }) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState('')
  const commentsQuery = useQuery({
    queryKey: qk.comments(eventId),
    queryFn: () => commentsApi.list(eventId),
  })
  const comments = commentsQuery.data ?? []
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: qk.comments(eventId) })

  const createMutation = useMutation({
    mutationFn: () => commentsApi.create(eventId, text.trim()),
    onSuccess: async () => {
      await refresh()
      haptics.success()
      setText('')
      setWriting(false)
    },
    onError: (err) => {
      haptics.error()
      showDialog('한마디를 남기지 못했어요', formatErrorMessage(err))
    },
  })
  const removeMutation = useMutation({
    mutationFn: (commentId: string) => commentsApi.remove(commentId),
    onSuccess: async () => {
      await refresh()
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      showDialog('한마디를 지우지 못했어요', formatErrorMessage(err))
    },
  })

  const askRemove = (comment: CommentItem) =>
    showDialog('이 한마디를 지울까요?', comment.content, [
      { text: '그냥 둘래요', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: () => removeMutation.mutate(comment.id),
      },
    ])

  return (
    <>
      {comments.length === 0 ? (
        <DashedSlot
          card
          icon="chatbubble-outline"
          label="한마디 남기기"
          hint="떠오른 생각이나 나중에 확인할 것을 적어 두세요"
          onPress={() => setWriting(true)}
        />
      ) : (
        <DetailSection
          icon="chatbubble-outline"
          title="한마디"
          count={comments.length}
          rightAction={
            <SectionAddButton label="한마디 추가" onPress={() => setWriting(true)} />
          }
        >
          <View style={styles.list}>
            {comments.map((comment) => (
              <View key={comment.id} style={styles.row}>
                <AvatarThumb
                  uri={comment.authorAvatarUrl}
                  name={comment.authorName}
                  size={32}
                />
                <View style={styles.flex}>
                  <View style={styles.meta}>
                    <Text
                      numberOfLines={1}
                      style={[Typography.titleSm, styles.flex, { color: colors.text.primary }]}
                    >
                      {comment.authorName}
                      <Text style={{ color: colors.text.muted, fontWeight: '400' }}>
                        {'  '}
                        {formatWrittenAt(comment.createdAt)}
                      </Text>
                    </Text>
                    {comment.canDelete ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="한마디 지우기"
                        hitSlop={12}
                        onPress={() => askRemove(comment)}
                      >
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
                          지우기
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                    {comment.content}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </DetailSection>
      )}
      {writing ? (
        <BottomSheet
          visible
          closable={!createMutation.isPending}
          title="한마디 남기기"
          onClose={() => setWriting(false)}
          footer={
            <SheetButton
              label="남기기"
              loading={createMutation.isPending}
              disabled={!text.trim()}
              onPress={() => createMutation.mutate()}
            />
          }
        >
          <GrowingInput
            autoFocus
            accessibilityLabel="한마디"
            value={text}
            onChangeText={setText}
            maxLength={MAX_LENGTH}
            placeholder="무슨 생각이 드셨나요"
            minHeight={88}
          />
        </BottomSheet>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: 14 },
  row: { flexDirection: 'row', gap: 11 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
})
