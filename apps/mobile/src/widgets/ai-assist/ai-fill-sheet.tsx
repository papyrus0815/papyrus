import React, { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SHARED_AI_MODELS } from '@/src/shared/api/endpoints'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import {
  getPreferredAiModel,
  setPreferredAiModel,
} from '@/src/widgets/ai-assist/ai-form-assist'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { ChoiceChip, GrowingInput, SheetButton } from '@/src/shared/ui/form-fields'

export interface AiFillResult {
  filledLabels: string[]
  foundCount: number
  /** 최근 일을 인터넷에서 확인한 결과 */
  webCheck?: { checked: boolean; text: string } | null
}

/** 묻고 → 채우고 → 무엇을 채웠는지 보여 주는 AI 창 */
export function AiFillSheet({
  question,
  promptLabel,
  placeholder,
  examples,
  visible,
  loading,
  loadingHint,
  seedText,
  overwrite,
  result,
  onOverwrite,
  onRun,
  onUndo,
  onShowFound,
  onClose,
}: {
  /** 창 제목 — '무슨 사건인가요?' */
  question: string
  promptLabel: string
  placeholder: string
  examples: readonly string[]
  visible: boolean
  loading: boolean
  /** 오래 걸릴 수 있을 때 기다리는 동안 보여 줄 말 */
  loadingHint?: string
  seedText: string
  overwrite: boolean
  result: AiFillResult | null
  onOverwrite: (next: boolean) => void
  onRun: (promptText: string, modelId: string) => void
  onUndo?: () => void
  /** 아직 등록되지 않은 기록을 찾았을 때만 */
  onShowFound?: () => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [promptText, setPromptText] = useState('')
  const [modelId, setModelId] = useState('')
  const [modelsOpen, setModelsOpen] = useState(false)

  useEffect(() => {
    void getPreferredAiModel().then(setModelId)
  }, [])

  useEffect(() => {
    if (visible) setPromptText((previous) => previous.trim() || seedText.trim())
    // 창을 열 때만 적어 둔 이름을 옮겨 적는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const currentModel = SHARED_AI_MODELS.find((model) => model.id === modelId)

  return (
    <BottomSheet
      visible={visible}
      title={result ? '이만큼 채웠어요' : question}
      leading={
        <View style={[styles.mark, { backgroundColor: colors.brand.primarySoft }]}>
          <Ionicons name="sparkles" size={16} color={colors.brand.primary} />
        </View>
      }
      onClose={onClose}
      footer={
        result ? (
          <View style={styles.actions}>
            {onUndo ? (
              <View style={styles.flex}>
                <SheetButton tone="quiet" label="되돌리기" onPress={onUndo} />
              </View>
            ) : null}
            <View style={styles.wide}>
              <SheetButton
                label={result.foundCount > 0 ? '찾은 기록 보기' : '확인'}
                onPress={
                  result.foundCount > 0 && onShowFound ? onShowFound : onClose
                }
              />
            </View>
          </View>
        ) : (
          <SheetButton
            label={loading ? '찾아보는 중' : '채우기'}
            loading={loading}
            disabled={!promptText.trim()}
            onPress={() => {
              haptics.medium()
              onRun(promptText.trim(), modelId)
            }}
          />
        )
      }
    >
      {result ? (
        <>
          {result.filledLabels.length > 0 ? (
            <View style={styles.filled}>
              {result.filledLabels.map((label) => (
                <View key={label} style={styles.filledRow}>
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={colors.brand.primary}
                  />
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {label}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
              새로 채울 칸이 없었어요. 이미 적은 내용은 그대로 두었습니다.
            </Text>
          )}
          {result.foundCount > 0 ? (
            <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
              아직 등록되지 않은 나라·인물·부대도 {result.foundCount}건 찾았어요.
            </Text>
          ) : null}
          {result.webCheck ? (
            <View style={styles.webCheck}>
              <Ionicons
                name={result.webCheck.checked ? 'globe-outline' : 'alert-circle-outline'}
                size={18}
                color={
                  result.webCheck.checked ? colors.text.muted : colors.text.primary
                }
              />
              <Text
                style={[
                  Typography.bodySm,
                  styles.flex,
                  {
                    color: result.webCheck.checked
                      ? colors.text.muted
                      : colors.text.primary,
                  },
                ]}
              >
                {keepWords(result.webCheck.text)}
              </Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <View style={[styles.promptBox, { backgroundColor: colors.bg.subtle }]}>
            <GrowingInput
              accessibilityLabel={promptLabel}
              value={promptText}
              onChangeText={setPromptText}
              editable={!loading}
              placeholder={placeholder}
              minHeight={92}
              style={styles.promptText}
            />
          </View>
          {loading && loadingHint ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              {keepWords(loadingHint)}
            </Text>
          ) : null}
          {promptText.trim() ? null : (
            <View style={styles.chips}>
              {examples.map((example) => (
                <ChoiceChip
                  key={example}
                  label={example}
                  selected={false}
                  onPress={() => setPromptText(example)}
                />
              ))}
            </View>
          )}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: overwrite }}
            disabled={loading}
            onPress={() => {
              haptics.selection()
              onOverwrite(!overwrite)
            }}
            style={styles.option}
          >
            <Ionicons
              name={overwrite ? 'checkbox' : 'square-outline'}
              size={20}
              color={overwrite ? colors.brand.primary : colors.text.muted}
            />
            <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
              이미 적은 칸도 새로 쓰기
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => setModelsOpen((open) => !open)}
            style={styles.option}
          >
            <Ionicons name="options-outline" size={20} color={colors.text.muted} />
            <Text
              numberOfLines={1}
              style={[Typography.bodyMd, styles.flex, { color: colors.text.secondary }]}
            >
              {currentModel?.label ?? 'AI 모델'}
            </Text>
            <Ionicons
              name={modelsOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.text.muted}
            />
          </Pressable>
          {onUndo && !loading ? (
            <Pressable
              accessibilityRole="button"
              onPress={onUndo}
              style={styles.option}
            >
              <Ionicons name="arrow-undo" size={20} color={colors.text.muted} />
              <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                지난번에 채운 것 되돌리기
              </Text>
            </Pressable>
          ) : null}
          {modelsOpen ? (
            <View style={styles.chips}>
              {SHARED_AI_MODELS.map((model) => (
                <ChoiceChip
                  key={model.id}
                  label={model.label}
                  selected={model.id === modelId}
                  onPress={() => {
                    setModelId(model.id)
                    void setPreferredAiModel(model.id)
                    setModelsOpen(false)
                  }}
                />
              ))}
            </View>
          ) : null}
        </>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wide: { flex: 2 },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: 10 },
  filled: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  filledRow: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  webCheck: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  promptBox: { borderRadius: Radii.md, padding: 14 },
  promptText: { fontSize: 16, lineHeight: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 28 },
})
