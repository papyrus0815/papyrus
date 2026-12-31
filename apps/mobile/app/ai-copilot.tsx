import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useMutation } from '@tanstack/react-query'
import { aiApi, SHARED_AI_MODELS } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { RagCitationItem, RagQueryResponse } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  type EventDomainKey,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'
import { showDialog } from '@/src/shared/ui/dialog'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { ChoiceChip, GrowingInput, SheetButton } from '@/src/shared/ui/form-fields'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { ScreenHeader } from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import {
  getPreferredAiModel,
  setPreferredAiModel,
} from '@/src/widgets/ai-assist/ai-form-assist'

const SAMPLE_QUESTIONS = [
  '큰 전쟁들은 어떤 조약으로 끝났어?',
  '19세기 동아시아 개혁들은 왜 엇갈렸을까?',
  '협상을 앞장서 이끈 나라는 어디야?',
]

interface AnsweredTurn {
  id: string
  question: string
  response: RagQueryResponse
}

function resolveCitationNav(citation: RagCitationItem): (() => void) | null {
  if (!citation.subjectId) return null
  const kindUpper = (citation.docKind || '').toUpperCase()
  if (kindUpper.includes('EVENT')) {
    return () => nav.toEventDetail(citation.subjectId)
  }
  if (kindUpper.includes('PERSON')) {
    return () => nav.toPersonDetail(citation.subjectId)
  }
  if (kindUpper.includes('HISTORICAL_COUNTRY')) {
    return () => nav.toHistoricalCountryDetail(citation.subjectId)
  }
  if (kindUpper.includes('COUNTRY')) {
    return () => nav.toCountryDetail(citation.subjectId)
  }
  if (kindUpper.includes('DYNASTY')) {
    return () => nav.toDynastyDetail(citation.subjectId)
  }
  return null
}

/** 근거가 어떤 기록인지 — 모르는 종류는 '기록'으로만 적는다 */
function citationKindLabel(docKind: string): string {
  const kindUpper = docKind.toUpperCase()
  if (kindUpper.includes('EVENT')) return '사건'
  if (kindUpper.includes('PERSON')) return '인물'
  if (kindUpper.includes('TREATY')) return '조약'
  if (kindUpper.includes('LAW')) return '법'
  if (kindUpper.includes('COUNTRY') || kindUpper.includes('POLITY')) return '나라'
  if (kindUpper.includes('DYNASTY')) return '가문'
  return '기록'
}

export default function AiCopilotScreen() {
  const { colors } = useTheme()
  const scrollRef = useRef<ScrollView>(null)
  // 답을 펼치거나 접을 때마다 화면이 튀지 않게 새 답마다 한 번만 옮긴다
  const scrolledTurnRef = useRef<string | null>(null)

  const [question, setQuestion] = useState('')
  const [domainFilter, setDomainFilter] = useState<EventDomainKey | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [turns, setTurns] = useState<AnsweredTurn[]>([])
  const [optionsOpen, setOptionsOpen] = useState(false)

  useEffect(() => {
    void getPreferredAiModel().then(setSelectedModel)
  }, [])

  const askMutation = useMutation({
    mutationFn: (asked: string) =>
      aiApi.queryRag({
        question: asked,
        domainFilter,
        preferredModel: selectedModel || undefined,
      }),
    onSuccess: (response, asked) => {
      setTurns((previous) => [
        ...previous,
        { id: `${Date.now()}`, question: asked, response },
      ])
      haptics.success()
    },
    onError: () => haptics.error(),
  })

  const ask = (text: string) => {
    const asked = text.trim()
    if (!asked || askMutation.isPending) return
    haptics.medium()
    setQuestion('')
    askMutation.mutate(asked)
  }

  const askClear = () =>
    showDialog('없던 이야기로 할까요?', '지금까지 나눈 질문과 답이 사라져요.', [
      { text: '더 볼래요', style: 'cancel' },
      {
        text: '비우기',
        style: 'destructive',
        onPress: () => {
          askMutation.reset()
          setTurns([])
        },
      },
    ])

  // 답이 오기 전에도, 실패해도 물은 말은 자리에 남아 있다
  const openQuestion =
    askMutation.isPending || askMutation.isError
      ? askMutation.variables
      : undefined
  const isEmpty = turns.length === 0 && !openQuestion
  const canAsk = question.trim().length > 0 && !askMutation.isPending
  const domainLabel = domainFilter ? EVENT_DOMAINS[domainFilter].label : null

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="AI에게 묻기"
        subtitle="내 기록에서 찾아 답해요"
        onBack={() => nav.back()}
        right={
          turns.length > 0 ? (
            <Pressable accessibilityRole="button" onPress={askClear} hitSlop={10}>
              <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                비우기
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      <KeyboardRoom>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scrollContent, isEmpty && styles.empty]}
          keyboardShouldPersistTaps="handled"
        >
          {isEmpty ? (
            <>
              <View
                style={[styles.bigMark, { backgroundColor: colors.brand.primarySoft }]}
              >
                <Ionicons name="sparkles" size={28} color={colors.brand.primary} />
              </View>
              <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
                무엇이 궁금하세요?
              </Text>
              <Text
                style={[
                  Typography.bodyMd,
                  styles.emptyText,
                  { color: colors.text.muted },
                ]}
              >
                {keepWords('모아 둔 사건과 조약을 뒤져서, 어디에 적혀 있었는지까지 알려 드려요.')}
              </Text>
              <View style={styles.samples}>
                {SAMPLE_QUESTIONS.map((sample) => (
                  <Pressable
                    key={sample}
                    accessibilityRole="button"
                    onPress={() => ask(sample)}
                    style={({ pressed }) => [
                      styles.sample,
                      {
                        backgroundColor: colors.bg.elevated,
                        borderColor: colors.border.default,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        Typography.titleMd,
                        styles.flex,
                        { color: colors.text.primary },
                      ]}
                    >
                      {keepWords(sample)}
                    </Text>
                    <Ionicons name="arrow-forward" size={16} color={colors.text.muted} />
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {turns.map((turn, turnIndex) => (
            <View
              key={turn.id}
              style={styles.turn}
              onLayout={(layoutEvent) => {
                // 새 답은 끝이 아니라 물은 말부터 읽게 한다
                if (
                  turnIndex === turns.length - 1 &&
                  scrolledTurnRef.current !== turn.id
                ) {
                  scrolledTurnRef.current = turn.id
                  scrollRef.current?.scrollTo({
                    y: layoutEvent.nativeEvent.layout.y - 12,
                    animated: true,
                  })
                }
              }}
            >
              <AskedBubble text={turn.question} />
              <Answer response={turn.response} />
            </View>
          ))}

          {openQuestion ? (
            <View
              style={styles.turn}
              onLayout={() => scrollRef.current?.scrollToEnd({ animated: true })}
            >
              <AskedBubble text={openQuestion} />
              {askMutation.isPending ? (
                <View style={styles.waiting}>
                  <ActivityIndicator size="small" color={colors.brand.primary} />
                  <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
                    서고를 뒤지고 있어요
                  </Text>
                </View>
              ) : (
                <View style={styles.failed}>
                  <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                    {keepWords(`답을 가져오지 못했어요. ${formatErrorMessage(askMutation.error)}`)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => ask(openQuestion)}
                  >
                    <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                      다시 묻기
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.bg.elevated,
              borderTopColor: colors.border.default,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`찾을 분야와 AI 고르기${domainLabel ? `, 지금은 ${domainLabel}만` : ''}`}
            hitSlop={6}
            onPress={() => setOptionsOpen(true)}
            style={[
              styles.optionButton,
              {
                backgroundColor: domainLabel
                  ? colors.brand.primarySoft
                  : colors.bg.subtle,
              },
            ]}
          >
            {domainLabel ? (
              <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                {domainLabel}
              </Text>
            ) : (
              <Ionicons name="options-outline" size={19} color={colors.text.secondary} />
            )}
          </Pressable>
          <View style={[styles.inputBox, { backgroundColor: colors.bg.subtle }]}>
            <GrowingInput
              accessibilityLabel="질문"
              value={question}
              onChangeText={setQuestion}
              placeholder="기록에게 물어보세요"
              style={styles.input}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="묻기"
            disabled={!canAsk}
            onPress={() => ask(question)}
            style={[
              styles.sendButton,
              { backgroundColor: colors.brand.primary, opacity: canAsk ? 1 : 0.35 },
            ]}
          >
            <Ionicons name="arrow-up" size={20} color={colors.brand.onPrimary} />
          </Pressable>
        </View>
      </KeyboardRoom>

      <BottomSheet
        visible={optionsOpen}
        title="어디에서 찾을까요?"
        onClose={() => setOptionsOpen(false)}
        footer={<SheetButton label="확인" onPress={() => setOptionsOpen(false)} />}
      >
        <View style={styles.chips}>
          <ChoiceChip
            label="모든 분야"
            selected={!domainFilter}
            onPress={() => setDomainFilter(null)}
          />
          {EVENT_DOMAIN_ORDER.map((domainKey) => (
            <ChoiceChip
              key={domainKey}
              label={EVENT_DOMAINS[domainKey].label}
              selected={domainFilter === domainKey}
              onPress={() => setDomainFilter(domainKey)}
            />
          ))}
        </View>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          답할 AI
        </Text>
        <View style={styles.chips}>
          {SHARED_AI_MODELS.map((model) => (
            <ChoiceChip
              key={model.id}
              label={model.label}
              selected={model.id === selectedModel}
              onPress={() => {
                setSelectedModel(model.id)
                void setPreferredAiModel(model.id)
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </SafeAreaView>
  )
}

function AskedBubble({ text }: { text: string }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.bubble, { backgroundColor: colors.brand.primary }]}>
      <Text style={[Typography.bodyMd, { color: colors.brand.onPrimary }]}>
        {keepWords(text)}
      </Text>
    </View>
  )
}

function Answer({ response }: { response: RagQueryResponse }) {
  const { colors } = useTheme()
  const citations = response.citations ?? []
  return (
    <View
      style={[
        styles.answer,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      <RichContent content={response.answer} maxBlocksBeforeFold={14} />
      {response.fallbackNotice ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(response.fallbackNotice)}
        </Text>
      ) : null}
      {citations.length > 0 ? (
        <View>
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            여기에 적혀 있었어요
          </Text>
          {citations.map((citation) => (
            <CitationRow key={citation.chunkId} citation={citation} />
          ))}
        </View>
      ) : null}
      <Text style={[Typography.caption, { color: colors.text.muted }]}>
        {response.modelName}
      </Text>
    </View>
  )
}

function CitationRow({ citation }: { citation: RagCitationItem }) {
  const { colors } = useTheme()
  const open = resolveCitationNav(citation)
  return (
    <Pressable
      accessibilityRole={open ? 'button' : 'text'}
      disabled={!open}
      onPress={() => open?.()}
      style={({ pressed }) => [
        styles.citation,
        { borderBottomColor: colors.border.hairline, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={styles.citationText}>
        <Text style={[Typography.caption, { color: colors.text.muted }]}>
          {[
            `[${citation.refKey}]`,
            citationKindLabel(citation.docKind ?? ''),
            citation.yearLabel,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
          {keepWords(citation.title)}
        </Text>
        <Text
          numberOfLines={2}
          style={[Typography.bodySm, { color: colors.text.secondary }]}
        >
          {keepWords(citation.snippet)}
        </Text>
      </View>
      {open ? (
        <Ionicons name="chevron-forward" size={16} color={colors.border.strong} />
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { padding: Space.lg, gap: 24 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  bigMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyText: { textAlign: 'center', maxWidth: 290 },
  samples: { alignSelf: 'stretch', gap: 8, marginTop: 22 },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  turn: { gap: 12 },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 6,
  },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  failed: { gap: 8 },
  answer: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg,
    gap: 16,
  },
  citation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  citationText: { flex: 1, gap: 2 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: Space.md,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  optionButton: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 11,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputBox: {
    flex: 1,
    minHeight: 42,
    maxHeight: 132,
    justifyContent: 'center',
    borderRadius: 21,
    paddingHorizontal: 16,
    paddingVertical: 9,
    overflow: 'hidden',
  },
  input: { fontSize: 16, lineHeight: 24 },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
