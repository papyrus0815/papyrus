import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { aiApi, eventsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem, UpdateEventPayload } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords, plainTextToParagraphHtml, stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { sortSections, STORY_FIELD_LABELS, toSectionInputs } from './story.lib'

type AiTarget = 'background' | 'narrative' | 'aftermath'

interface DraftPiece {
  key: string
  title: string | null
  text: string
  picked: boolean
}

/** AI가 쓴 글을 먼저 읽어 보고, 고른 것만 담는다 */
export function NarrativeAiSheet({
  event,
  onClose,
}: {
  event: EventItem
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  // 묶음 사건의 전개는 하위 사건이 대신한다
  const isCollection = event.kind === 'COLLECTION'
  const [target, setTarget] = useState<AiTarget>(() => {
    if (!event.background) return 'background'
    if (!isCollection && sortSections(event).length === 0) return 'narrative'
    return event.aftermath || isCollection ? 'aftermath' : 'narrative'
  })
  const [focus, setFocus] = useState('')
  const [pieces, setPieces] = useState<DraftPiece[] | null>(null)
  const [replacing, setReplacing] = useState(false)

  const written = target === 'narrative' ? null : event[target]

  const draftMutation = useMutation({
    mutationFn: async () => {
      const answer = await aiApi.assistEventNarrative({
        eventId: event.id,
        targetKind: target,
        focusPrompt: focus.trim() || undefined,
        preferredModel: await getPreferredAiModel(),
      })
      return [
        { key: 'lead', title: null, text: stripHtmlToPlain(answer.leadSummaryHtml), picked: target !== 'narrative' || !event.description },
        ...answer.sections.map((section, index) => ({
          key: `section-${index}`,
          title: section.title,
          text: stripHtmlToPlain(section.contentHtml),
          picked: true,
        })),
      ].filter((piece) => piece.text)
    },
    onSuccess: (next) => {
      haptics.success()
      setPieces(next)
      if (next.length === 0)
        showDialog('쓸 말을 찾지 못했어요', '초점을 적어 주면 더 잘 쓸 수 있어요.')
    },
    onError: (err) => {
      haptics.error()
      showDialog('AI가 붓을 놓쳤어요', formatErrorMessage(err))
    },
  })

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

  const picked = (pieces ?? []).filter((piece) => piece.picked)
  const save = () => {
    if (target === 'narrative') {
      const lead = picked.find((piece) => piece.title === null)
      const added = picked.filter((piece) => piece.title !== null)
      saveMutation.mutate({
        // 이미 쓴 개요는 건드리지 않는다
        ...(lead && !event.description ? { description: lead.text } : {}),
        ...(added.length > 0
          ? {
              eventSections: toSectionInputs([
                ...sortSections(event),
                ...added.map((piece) => ({
                  title: piece.title ?? '이야기',
                  content: plainTextToParagraphHtml(piece.text),
                })),
              ]),
            }
          : {}),
      })
      return
    }
    const text = picked
      .map((piece) => [piece.title, piece.text].filter(Boolean).join('\n'))
      .join('\n\n')
    const current = written ?? ''
    const isHtml = /<[a-z][\s\S]*>/i.test(current)
    saveMutation.mutate({
      [target]:
        !current || replacing
          ? text
          : isHtml
            ? `${current}${plainTextToParagraphHtml(text)}`
            : `${current.trim()}\n\n${text}`,
    })
  }

  const busy = draftMutation.isPending || saveMutation.isPending
  const targets: { key: AiTarget; label: string }[] = [
    { key: 'background', label: '배경' },
    ...(isCollection ? [] : [{ key: 'narrative' as const, label: '벌어진 일' }]),
    { key: 'aftermath', label: '여파와 의의' },
  ]
  // 벌어진 일을 쓸 때, 개요가 이미 있으면 첫 요약은 쓸 데가 없다
  const visiblePieces = (pieces ?? []).filter(
    (piece) =>
      !(target === 'narrative' && piece.title === null && event.description),
  )

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={pieces ? '이렇게 써 봤어요' : 'AI에게 글 부탁하기'}
      onClose={onClose}
      footer={
        pieces ? (
          <View style={styles.footer}>
            <View style={styles.flex}>
              <SheetButton
                label="다시 쓰기"
                tone="quiet"
                disabled={busy}
                loading={draftMutation.isPending}
                onPress={() => draftMutation.mutate()}
              />
            </View>
            <View style={styles.flex}>
              <SheetButton
                label={written && replacing ? '바꾸어 담기' : '담기'}
                loading={saveMutation.isPending}
                disabled={busy || picked.length === 0}
                onPress={() =>
                  written && replacing
                    ? showDialog(
                        '지금 글을 지우고 바꿀까요?',
                        '전에 써 둔 글은 되돌릴 수 없어요.',
                        [
                          { text: '그냥 둘래요', style: 'cancel' },
                          { text: '바꾸기', style: 'destructive', onPress: save },
                        ],
                      )
                    : save()
                }
              />
            </View>
          </View>
        ) : (
          <SheetButton
            label={draftMutation.isPending ? '쓰고 있어요' : '써 보기'}
            loading={draftMutation.isPending}
            onPress={() => draftMutation.mutate()}
          />
        )
      }
    >
      {pieces ? (
        <>
          {written ? (
            <View style={styles.group}>
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                이미 쓴 {STORY_FIELD_LABELS[target as 'background' | 'aftermath']}은
              </Text>
              <View style={styles.chips}>
                <ChoiceChip
                  label="두고 뒤에 잇기"
                  selected={!replacing}
                  onPress={() => setReplacing(false)}
                />
                <ChoiceChip
                  label="지우고 바꾸기"
                  selected={replacing}
                  onPress={() => setReplacing(true)}
                />
              </View>
            </View>
          ) : null}
          {visiblePieces.map((piece) => (
            <Pressable
              key={piece.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: piece.picked }}
              disabled={busy}
              onPress={() => {
                haptics.selection()
                setPieces((previous) =>
                  (previous ?? []).map((item) =>
                    item.key === piece.key
                      ? { ...item, picked: !item.picked }
                      : item,
                  ),
                )
              }}
              style={[styles.piece, { opacity: piece.picked ? 1 : 0.5 }]}
            >
              <View style={styles.flex}>
                {piece.title ? (
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(piece.title)}
                  </Text>
                ) : null}
                <Text style={[Typography.bodyLg, { color: colors.text.secondary }]}>
                  {keepWords(piece.text)}
                </Text>
              </View>
              <Ionicons
                name={piece.picked ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={piece.picked ? colors.brand.primary : colors.border.strong}
              />
            </Pressable>
          ))}
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords('AI가 쓴 글이라 틀린 곳이 있을 수 있어요. 읽어 보고 담아 주세요.')}
          </Text>
        </>
      ) : (
        <>
          <View style={styles.group}>
            <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
              무엇을 써 드릴까요
            </Text>
            <View style={styles.chips}>
              {targets.map((item) => (
                <ChoiceChip
                  key={item.key}
                  label={item.label}
                  selected={item.key === target}
                  onPress={() => setTarget(item.key)}
                />
              ))}
            </View>
          </View>
          <LineField
            first
            label="꼭 담을 이야기"
            value={focus}
            onChangeText={setFocus}
            placeholder="예: 보급이 끊긴 과정을 자세히"
          />
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords('다 쓰면 먼저 보여 드려요. 마음에 드는 것만 담을 수 있어요.')}
          </Text>
        </>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 4 },
  footer: { flexDirection: 'row', gap: 10 },
  group: { gap: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  piece: { flexDirection: 'row', gap: 12 },
})
