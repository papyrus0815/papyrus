import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { SHARED_AI_MODELS } from '@/src/shared/api/endpoints'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const AI_MODEL_STORAGE_KEY = 'papyrus.mobile.ai_preferred_model'

export async function getPreferredAiModel(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(AI_MODEL_STORAGE_KEY)
    if (saved && SHARED_AI_MODELS.some((m) => m.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'gemini-3-flash-preview'
}

export async function setPreferredAiModel(modelId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_MODEL_STORAGE_KEY, modelId)
  } catch {
    // ignore
  }
}

/**
 * web-admin AiAssistHeaderButton 동기화 (모달 헤더의 '⚡ AI 초안' 버튼)
 */
export function AiAssistHeaderButton({
  active,
  loading = false,
  onPress,
  label = 'AI 초안',
}: {
  active: boolean
  loading?: boolean
  onPress: () => void
  label?: string
}) {
  const { scheme } = useTheme()
  const isDark = scheme === 'dark'

  return (
    <Pressable
      disabled={loading}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [
        styles.headerBtn,
        {
          backgroundColor: active
            ? isDark
              ? 'rgba(99, 102, 241, 0.22)'
              : 'rgba(99, 102, 241, 0.12)'
            : isDark
              ? 'rgba(99, 102, 241, 0.10)'
              : 'rgba(99, 102, 241, 0.06)',
          borderColor: active
            ? isDark
              ? 'rgba(129, 140, 248, 0.58)'
              : 'rgba(79, 70, 229, 0.45)'
            : isDark
              ? 'rgba(129, 140, 248, 0.30)'
              : 'rgba(99, 102, 241, 0.26)',
          opacity: loading ? 0.65 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isDark ? '#A5B4FC' : '#4F46E5'}
          style={{ transform: [{ scale: 0.72 }] }}
        />
      ) : (
        <Ionicons
          name="flash"
          size={13}
          color={
            active
              ? isDark
                ? '#C7D2FE'
                : '#4338CA'
              : isDark
                ? '#A5B4FC'
                : '#4F46E5'
          }
        />
      )}
      <Text
        style={[
          styles.headerBtnText,
          {
            color: active
              ? isDark
                ? '#C7D2FE'
                : '#4338CA'
              : isDark
                ? '#A5B4FC'
                : '#4F46E5',
          },
        ]}
      >
        {loading ? 'AI 작성 중…' : label}
      </Text>
    </Pressable>
  )
}

/**
 * web-admin AiInlineQuickFillButton 동기화 (사건명 입력란 바로 아래 뜨는 원클릭 AI 자동 채우기 바)
 */
export function AiInlineQuickFillButton({
  visible,
  loading,
  subjectLabel,
  actionHint = '연대·분야·참여국·개요 자동 채우기',
  onPress,
}: {
  visible: boolean
  loading: boolean
  subjectLabel: string
  actionHint?: string
  onPress: () => void
}) {
  const { scheme } = useTheme()
  if (!visible) return null

  const isDark = scheme === 'dark'
  const shortSubject =
    subjectLabel.length > 20 ? `${subjectLabel.slice(0, 20)}…` : subjectLabel

  return (
    <Pressable
      disabled={loading}
      onPress={() => {
        haptics.medium()
        onPress()
      }}
      style={({ pressed }) => [
        styles.quickFillBtn,
        {
          backgroundColor: isDark
            ? 'rgba(99, 102, 241, 0.11)'
            : 'rgba(99, 102, 241, 0.06)',
          borderColor: isDark
            ? 'rgba(129, 140, 248, 0.30)'
            : 'rgba(99, 102, 241, 0.25)',
          opacity: loading ? 0.7 : pressed ? 0.82 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isDark ? '#A5B4FC' : '#4F46E5'}
          style={{ transform: [{ scale: 0.72 }] }}
        />
      ) : (
        <Ionicons
          name="flash"
          size={13}
          color={isDark ? '#A5B4FC' : '#4F46E5'}
        />
      )}
      <Text
        style={[
          styles.quickFillText,
          { color: isDark ? '#A5B4FC' : '#4F46E5', flex: 1 },
        ]}
      >
        {loading
          ? `‘${shortSubject}’ 내용을 분석해 양식을 채우는 중…`
          : `입력한 ‘${shortSubject}’ 기준으로 ${actionHint}`}
      </Text>
    </Pressable>
  )
}

/**
 * web-admin AiFormAssistPanel 동기화:
 * 모델 선택 · 예시 칩 · 사료/사건명 프롬프트 입력 · 덮어쓰기 토글 · Undo 스냅샷 · 완료 배지
 */
export function AiFormAssistPanel({
  visible,
  loading,
  title = 'AI 사건 초안 도우미',
  placeholder = '사건명만 적어도 되고, 위키·사료·기사 원문을 그대로 붙여넣어도 됩니다.\n예: 1592년 임진왜란 발발과 이순신의 한산도 대첩',
  examples = [
    { label: '임진왜란', value: '1592년 임진왜란 발발과 조·명 연합군 대 일본의 전쟁' },
    { label: '베스트팔렌 조약', value: '1648년 30년 전쟁을 종결한 베스트팔렌 강화 조약' },
    { label: '프랑스 대혁명', value: '1789년 바스티유 감옥 습격과 프랑스 대혁명 발발' },
    { label: '갑오개혁', value: '1894년 조선 군국기무처 중심의 근대적 제도 개혁(갑오개혁)' },
  ],
  seedText = '',
  overwriteExisting,
  onOverwriteChange,
  onRun,
  onClose,
  lastSummaryNote,
  onUndo,
}: {
  visible: boolean
  loading: boolean
  title?: string
  placeholder?: string
  examples?: { label: string; value: string }[]
  seedText?: string
  overwriteExisting: boolean
  onOverwriteChange: (next: boolean) => void
  onRun: (promptText: string, modelId: string) => void
  onClose: () => void
  lastSummaryNote?: string | null
  onUndo?: () => void
}) {
  const { colors, scheme } = useTheme()
  const isDark = scheme === 'dark'

  const [inputText, setInputText] = useState('')
  const [selectedModel, setSelectedModel] = useState('gemini-3-flash-preview')
  const [modelSheetOpen, setModelSheetOpen] = useState(false)

  useEffect(() => {
    void getPreferredAiModel().then(setSelectedModel)
  }, [])

  useEffect(() => {
    if (visible && !inputText.trim() && seedText.trim()) {
      setInputText(seedText.trim())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  if (!visible) return null

  const effectiveText = inputText.trim() || seedText.trim()
  const currentModelSpec =
    SHARED_AI_MODELS.find((m) => m.id === selectedModel) ?? SHARED_AI_MODELS[0]

  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: isDark
            ? 'rgba(30, 33, 48, 0.78)'
            : 'rgba(248, 250, 255, 0.98)',
          borderColor: isDark
            ? 'rgba(129, 140, 248, 0.34)'
            : 'rgba(99, 102, 241, 0.28)',
        },
      ]}
    >
      {/* 상단 타이틀 + 모델 선택 + 닫기 */}
      <View style={styles.topBar}>
        <View style={styles.titleRow}>
          <View
            style={[
              styles.sparkBadge,
              {
                backgroundColor: isDark
                  ? 'rgba(99, 102, 241, 0.24)'
                  : 'rgba(99, 102, 241, 0.12)',
              },
            ]}
          >
            <Ionicons
              name="flash"
              size={12}
              color={isDark ? '#A5B4FC' : '#4F46E5'}
            />
          </View>
          <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
            {title}
          </Text>
        </View>

        <View style={styles.topRight}>
          <Pressable
            disabled={loading}
            onPress={() => {
              haptics.selection()
              setModelSheetOpen(true)
            }}
            style={[
              styles.modelBtn,
              {
                backgroundColor: isDark ? 'rgba(15, 17, 23, 0.72)' : '#FFFFFF',
                borderColor: colors.border.default,
              },
            ]}
          >
            <Ionicons
              name="hardware-chip-outline"
              size={12}
              color={colors.text.secondary}
            />
            <Text
              numberOfLines={1}
              style={[styles.modelBtnText, { color: colors.text.primary }]}
            >
              {currentModelSpec.label}
            </Text>
            <Ionicons
              name="chevron-down"
              size={11}
              color={colors.text.muted}
            />
          </Pressable>

          <Pressable
            disabled={loading}
            onPress={onClose}
            hitSlop={8}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={17} color={colors.text.secondary} />
          </Pressable>
        </View>
      </View>

      {/* 예시 빠른 선택 칩 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.exampleRow}
      >
        <Text style={[styles.examplePrefix, { color: colors.text.muted }]}>
          예시:
        </Text>
        {examples.map((ex) => (
          <Pressable
            key={ex.label}
            disabled={loading}
            onPress={() => {
              haptics.selection()
              setInputText(ex.value)
            }}
            style={[
              styles.exampleChip,
              {
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.05)'
                  : '#FFFFFF',
                borderColor: colors.border.default,
              },
            ]}
          >
            <Text style={[styles.exampleChipText, { color: colors.text.secondary }]}>
              {ex.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* 프롬프트 입력창 */}
      <TextInput
        value={inputText}
        onChangeText={setInputText}
        editable={!loading}
        placeholder={placeholder}
        placeholderTextColor={colors.text.muted}
        multiline
        textAlignVertical="top"
        style={[
          styles.promptInput,
          {
            backgroundColor: isDark ? 'rgba(12, 14, 20, 0.82)' : '#FFFFFF',
            borderColor: isDark
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(15, 23, 42, 0.14)',
            color: colors.text.primary,
          },
        ]}
      />

      {/* 덮어쓰기 체크 + 결과 요약 + 되돌리기 + 실행 버튼 */}
      <Pressable
        disabled={loading}
        onPress={() => {
          haptics.selection()
          onOverwriteChange(!overwriteExisting)
        }}
        style={styles.overwriteRow}
      >
        <Ionicons
          name={overwriteExisting ? 'checkbox' : 'square-outline'}
          size={17}
          color={overwriteExisting ? colors.brand.primary : colors.text.muted}
        />
        <Text style={[Typography.caption, { color: colors.text.secondary }]}>
          이미 입력된 칸도 함께 덮어쓰기
        </Text>
      </Pressable>

      {lastSummaryNote && !loading ? (
        <View style={styles.doneBanner}>
          <Ionicons
            name="checkmark-circle"
            size={14}
            color={isDark ? '#34D399' : '#047857'}
          />
          <Text
            style={[
              Typography.caption,
              { color: isDark ? '#34D399' : '#047857', flex: 1 },
            ]}
          >
            {lastSummaryNote}
          </Text>
        </View>
      ) : null}

      <View style={styles.actionRow}>
        {onUndo && !loading ? (
          <Pressable
            onPress={() => {
              haptics.light()
              onUndo()
            }}
            style={[
              styles.undoBtn,
              { borderColor: colors.border.strong },
            ]}
          >
            <Ionicons
              name="arrow-undo-outline"
              size={13}
              color={colors.text.secondary}
            />
            <Text style={[Typography.caption, { color: colors.text.secondary }]}>
              되돌리기
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          disabled={loading || !effectiveText}
          onPress={() => {
            haptics.medium()
            onRun(effectiveText, selectedModel)
          }}
          style={({ pressed }) => [
            styles.runBtn,
            {
              backgroundColor: colors.brand.primary,
              opacity: loading || !effectiveText ? 0.5 : pressed ? 0.86 : 1,
            },
          ]}
        >
          {loading ? (
            <>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.runBtnText}>내용 분석 및 양식 채우는 중…</Text>
            </>
          ) : (
            <>
              <Ionicons name="sparkles" size={14} color="#FFFFFF" />
              <Text style={styles.runBtnText}>양식 자동 채우기</Text>
            </>
          )}
        </Pressable>
      </View>

      {/* AI 모델 선택 시트 */}
      <Modal
        visible={modelSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModelSheetOpen(false)}
      >
        <Pressable
          style={[styles.modalBackdrop, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setModelSheetOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.modelSheet,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.glass,
              },
            ]}
          >
            <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
              초안 작성 AI 모델 선택
            </Text>
            <View style={styles.modelList}>
              {SHARED_AI_MODELS.map((m) => {
                const active = m.id === selectedModel
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => {
                      haptics.selection()
                      setSelectedModel(m.id)
                      void setPreferredAiModel(m.id)
                      setModelSheetOpen(false)
                    }}
                    style={[
                      styles.modelItem,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : colors.bg.cardHover,
                        borderColor: active
                          ? colors.brand.primary
                          : colors.border.default,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          Typography.titleSm,
                          { color: colors.text.primary },
                        ]}
                      >
                        {m.assistLabel}
                      </Text>
                      <Text
                        style={[
                          Typography.micro,
                          { color: colors.text.muted, fontWeight: '400', marginTop: 2 },
                        ]}
                      >
                        응답 속도: {m.speedLabel}
                      </Text>
                    </View>
                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={colors.brand.primary}
                      />
                    ) : null}
                  </Pressable>
                )
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  headerBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickFillBtn: {
    marginTop: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  quickFillText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  panel: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sparkBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    maxWidth: 145,
  },
  modelBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  closeBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exampleRow: {
    alignItems: 'center',
    gap: 6,
  },
  examplePrefix: {
    fontSize: 11.5,
  },
  exampleChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  exampleChipText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  promptInput: {
    minHeight: 78,
    maxHeight: 150,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
    lineHeight: 20,
  },
  overwriteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  doneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 2,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 8,
    borderWidth: 1,
  },
  runBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  runBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modelSheet: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    padding: Space.xl,
    paddingBottom: 34,
    gap: Space.md,
  },
  modelList: {
    gap: 8,
  },
  modelItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: 8,
  },
})
