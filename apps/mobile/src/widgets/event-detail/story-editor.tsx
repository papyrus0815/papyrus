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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import {
  keepWords,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { DialogHost, showDialog } from '@/src/shared/ui/dialog'
import { GrowingInput } from '@/src/shared/ui/form-fields'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import {
  sortSections,
  STORY_FIELD_LABELS,
  type StoryFieldKey,
  type StoryTarget,
  toSectionInputs,
} from './story.lib'

const FIELD_HINTS: Record<StoryFieldKey, string> = {
  description: '언제, 누구 사이의 어떤 일이었는지 한두 문단으로',
  background: '왜 이 일이 벌어졌는지, 그 직전의 사정을',
  aftermath: '이 일이 무엇을 바꾸어 놓았는지',
}

/** 사건의 글 한 토막을 온 화면에 펴 놓고 쓴다 */
export function StoryEditor({
  event,
  target,
  onClose,
}: {
  event: EventItem
  target: StoryTarget
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const sections = sortSections(event)
  const section =
    target.kind === 'section'
      ? sections.find((item) => item.id === target.sectionId)
      : undefined
  const original =
    target.kind === 'field' ? (event[target.field] ?? '') : (section?.content ?? '')
  const originalText = stripHtmlToPlain(original)

  const [title, setTitle] = useState(section?.title ?? '')
  const [content, setContent] = useState(originalText)
  const isField = target.kind === 'field'
  const isDirty =
    content.trim() !== originalText || title.trim() !== (section?.title ?? '')
  // 글자만 다루는 칸이라, 고치면 글 속의 이어 보기가 풀린다
  const hasInlineLinks = original.includes('data-entity-id')

  const saveMutation = useMutation({
    mutationFn: (payload: UpdateEventPayload) =>
      eventsApi.update(event.id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.events.detail(event.id) })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('글을 담지 못했어요', formatErrorMessage(err))
    },
  })
  const busy = saveMutation.isPending

  const save = () => {
    const next = preserveRichHtmlIfUnchanged(original, content) ?? ''
    if (target.kind === 'field') {
      saveMutation.mutate({ [target.field]: next })
      return
    }
    if (target.kind === 'new') {
      saveMutation.mutate({
        eventSections: toSectionInputs([
          ...sections,
          { title: title.trim() || `이야기 ${sections.length + 1}`, content: next },
        ]),
      })
      return
    }
    saveMutation.mutate({
      eventSections: toSectionInputs(
        sections.map((item) =>
          item.id === target.sectionId
            ? { ...item, title: title.trim() || item.title, content: next }
            : item,
        ),
      ),
    })
  }

  const position = sections.findIndex((item) => item.id === section?.id)
  const move = (step: -1 | 1) => {
    const next = [...sections]
    const [moved] = next.splice(position, 1)
    next.splice(position + step, 0, moved)
    saveMutation.mutate({ eventSections: toSectionInputs(next) })
  }

  const remove = () =>
    showDialog(
      isField ? '이 글을 비울까요?' : '이 단락을 지울까요?',
      '지운 글은 되돌릴 수 없어요.',
      [
        { text: '그냥 둘래요', style: 'cancel' },
        {
          text: isField ? '비우기' : '지우기',
          style: 'destructive',
          onPress: () =>
            saveMutation.mutate(
              target.kind === 'field'
                ? { [target.field]: '' }
                : {
                    eventSections: toSectionInputs(
                      sections.filter((item) => item.id !== section?.id),
                    ),
                  },
            ),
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
              {isField ? STORY_FIELD_LABELS[target.field] : section ? '단락 고치기' : '새 단락'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              disabled={!canSave}
              hitSlop={12}
              onPress={save}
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
            {isField ? null : (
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
              placeholder={
                isField ? FIELD_HINTS[target.field] : '어떤 일이 있었는지 이어서 적어 주세요'
              }
              minHeight={220}
              style={styles.content}
            />
            <View style={styles.tools}>
              {section && !isDirty && position > 0 ? (
                <ToolButton label="앞으로 옮기기" disabled={busy} onPress={() => move(-1)} />
              ) : null}
              {section && !isDirty && position < sections.length - 1 ? (
                <ToolButton label="뒤로 옮기기" disabled={busy} onPress={() => move(1)} />
              ) : null}
              {originalText ? (
                <ToolButton
                  danger
                  label={isField ? '글 비우기' : '단락 지우기'}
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
