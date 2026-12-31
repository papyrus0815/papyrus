import React, { useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useMutation } from '@tanstack/react-query'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import {
  keepWords,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { DialogHost, showDialog } from './dialog'
import { GrowingInput } from './form-fields'
import { KeyboardRoom } from './keyboard-room'

type Work = () => Promise<unknown>

/** 글 한 토막을 온 화면에 펴 놓고 쓴다 — 사건과 인물이 함께 쓴다 */
export function WritingPad({
  heading,
  initialTitle,
  original,
  placeholder,
  onSave,
  onRemove,
  onMoveUp,
  onMoveDown,
  onClose,
}: {
  heading: string
  /** 제목이 없는 글이면 null */
  initialTitle: string | null
  original: string
  placeholder: string
  onSave: (next: { title: string; content: string }) => Promise<unknown>
  onRemove: Work
  onMoveUp?: Work
  onMoveDown?: Work
  onClose: () => void
}) {
  const { colors } = useTheme()
  const originalText = stripHtmlToPlain(original)
  const [title, setTitle] = useState(initialTitle ?? '')
  const [content, setContent] = useState(originalText)
  const isDirty =
    content.trim() !== originalText || title.trim() !== (initialTitle ?? '')
  // 글자만 다루는 칸이라, 고치면 글 속의 이어 보기가 풀린다
  const hasInlineLinks = original.includes('data-entity-id')

  const mutation = useMutation({
    mutationFn: (work: Work) => work(),
    onSuccess: () => {
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('글을 담지 못했어요', formatErrorMessage(err))
    },
  })
  const busy = mutation.isPending

  const remove = () =>
    showDialog(
      initialTitle === null ? '이 글을 비울까요?' : '이 단락을 지울까요?',
      '지운 글은 되돌릴 수 없어요.',
      [
        { text: '그냥 둘래요', style: 'cancel' },
        {
          text: initialTitle === null ? '비우기' : '지우기',
          style: 'destructive',
          onPress: () => mutation.mutate(onRemove),
        },
      ],
    )

  const close = () => {
    if (busy) return
    if (!isDirty) {
      onClose()
      return
    }
    showDialog('쓰던 글을 두고 나갈까요?', '아직 담지 않은 글은 사라져요.', [
      { text: '계속 쓰기', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: onClose },
    ])
  }

  const canSave = isDirty && content.trim().length > 0 && !busy
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <DialogHost />
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.root, { backgroundColor: colors.bg.elevated }]}
      >
        <KeyboardRoom>
          <View style={styles.head}>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={close}>
              <Text style={[Typography.titleMd, { color: colors.text.secondary }]}>
                닫기
              </Text>
            </Pressable>
            <Text
              numberOfLines={1}
              style={[Typography.titleMd, styles.headTitle, { color: colors.text.primary }]}
            >
              {heading}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              disabled={!canSave}
              hitSlop={12}
              onPress={() =>
                mutation.mutate(() =>
                  onSave({
                    title: title.trim(),
                    content: preserveRichHtmlIfUnchanged(original, content) ?? '',
                  }),
                )
              }
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.brand.primary} />
              ) : (
                <Text
                  style={[
                    Typography.titleMd,
                    { color: canSave ? colors.brand.primary : colors.text.muted },
                  ]}
                >
                  담기
                </Text>
              )}
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {initialTitle === null ? null : (
              <GrowingInput
                accessibilityLabel="단락 제목"
                value={title}
                onChangeText={setTitle}
                placeholder="단락 제목"
                minHeight={28}
                style={styles.title}
              />
            )}
            {hasInlineLinks ? (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {keepWords(
                  '이 글에는 누르면 인물이나 나라로 가는 낱말이 있어요. 여기서 고치면 글자만 남아요.',
                )}
              </Text>
            ) : null}
            <GrowingInput
              accessibilityLabel="내용"
              autoFocus={!originalText}
              value={content}
              onChangeText={setContent}
              placeholder={placeholder}
              minHeight={220}
              style={styles.content}
            />
            <View style={styles.tools}>
              {onMoveUp && !isDirty ? (
                <ToolButton
                  label="앞으로 옮기기"
                  disabled={busy}
                  onPress={() => mutation.mutate(onMoveUp)}
                />
              ) : null}
              {onMoveDown && !isDirty ? (
                <ToolButton
                  label="뒤로 옮기기"
                  disabled={busy}
                  onPress={() => mutation.mutate(onMoveDown)}
                />
              ) : null}
              {originalText ? (
                <ToolButton
                  danger
                  label={initialTitle === null ? '글 비우기' : '단락 지우기'}
                  disabled={busy}
                  onPress={remove}
                />
              ) : null}
            </View>
          </ScrollView>
        </KeyboardRoom>
      </SafeAreaView>
    </Modal>
  )
}

function ToolButton({
  label,
  danger = false,
  disabled,
  onPress,
}: {
  label: string
  danger?: boolean
  disabled: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={10}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={styles.tool}
    >
      <Text
        style={[
          Typography.titleSm,
          { color: danger ? colors.text.danger : colors.text.secondary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 54,
    paddingHorizontal: Space.xl,
  },
  headTitle: { flex: 1, textAlign: 'center' },
  body: { paddingHorizontal: Space.xl, paddingTop: 10, paddingBottom: 40, gap: 14 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  content: { fontSize: 16, lineHeight: 28 },
  tools: { flexDirection: 'row', justifyContent: 'center', gap: 22 },
  tool: { paddingVertical: 10 },
})
