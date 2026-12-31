import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { useTheme } from '@/src/shared/theme/theme-provider'
import { ScreenHeader, SectionCard } from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import {
  getPreferredAiModel,
  setPreferredAiModel,
} from '@/src/widgets/ai-assist/ai-form-assist'
import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  type EventDomainKey,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

const SAMPLE_QUESTIONS = [
  '아카이브에 기록된 주요 전쟁과 강화 조약의 인과관계를 요약해줘',
  '19세기 동아시아 개혁 사건들의 공통점과 한계를 비교해줘',
  '외교 협상에서 주도국 역할을 맡은 국가들의 주요 사건을 정리해줘',
]

interface CopilotTurnItem {
  id: string
  question: string
  domainFilter: EventDomainKey | null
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

export default function AiCopilotScreen() {
  const { colors } = useTheme()

  const [question, setQuestion] = useState('')
  const [domainFilter, setDomainFilter] = useState<EventDomainKey | null>(null)
  const [selectedModel, setSelectedModel] = useState('gemini-3-flash-preview')
  const [turns, setTurns] = useState<CopilotTurnItem[]>([])

  useEffect(() => {
    void getPreferredAiModel().then(setSelectedModel)
  }, [])

  const ragMutation = useMutation({
    mutationFn: async (qText: string) => {
      const response = await aiApi.queryRag({
        question: qText.trim(),
        domainFilter,
        preferredModel: selectedModel,
      })
      return {
        askedQuestion: qText.trim(),
        askedDomain: domainFilter,
        response,
      }
    },
    onSuccess: ({ askedQuestion, askedDomain, response }) => {
      setTurns((prev) => [
        {
          id: `${Date.now()}`,
          question: askedQuestion,
          domainFilter: askedDomain,
          response,
        },
        ...prev,
      ])
      setQuestion('')
      haptics.success()
    },
    onError: () => {
      haptics.error()
    },
  })

  const handleSubmit = () => {
    if (!question.trim() || ragMutation.isPending) return
    haptics.medium()
    ragMutation.mutate(question)
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title="사료 리서치 · AI 코파일럿"
        subtitle="내 아카이브 문헌 근거(RAG) 질의응답"
        onBack={() => nav.back()}
        right={
          turns.length > 0 ? (
            <Pressable
              onPress={() => {
                haptics.selection()
                setTurns([])
              }}
              hitSlop={8}
            >
              <Text
                style={[
                  Typography.caption,
                  { color: colors.text.muted, fontWeight: '600' },
                ]}
              >
                비우기
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* 전체 6종 모델 선택 가로 스트립 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalRow}
          >
            {SHARED_AI_MODELS.map((modelSpec) => {
              const active = selectedModel === modelSpec.id
              return (
                <Pressable
                  key={modelSpec.id}
                  onPress={() => {
                    haptics.selection()
                    setSelectedModel(modelSpec.id)
                    void setPreferredAiModel(modelSpec.id)
                  }}
                  style={[
                    styles.modelChip,
                    {
                      backgroundColor: active
                        ? colors.brand.primarySoft
                        : colors.bg.elevated,
                      borderColor: active
                        ? colors.brand.primary
                        : colors.border.default,
                    },
                  ]}
                >
                  <Ionicons
                    name="hardware-chip-outline"
                    size={12}
                    color={active ? colors.brand.primary : colors.text.muted}
                  />
                  <Text
                    style={[
                      Typography.caption,
                      {
                        color: active
                          ? colors.brand.primary
                          : colors.text.secondary,
                      },
                    ]}
                  >
                    {modelSpec.label}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>

          {/* 질문 입력 카드 */}
          <SectionCard title="리서치 질의">
            <View style={styles.stack}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalRow}
              >
                <Pressable
                  onPress={() => setDomainFilter(null)}
                  style={[
                    styles.domainChip,
                    {
                      backgroundColor: !domainFilter
                        ? colors.brand.primary
                        : colors.bg.cardHover,
                    },
                  ]}
                >
                  <Text
                    style={[
                      Typography.micro,
                      { color: !domainFilter ? '#FFFFFF' : colors.text.secondary },
                    ]}
                  >
                    전체 분야
                  </Text>
                </Pressable>
                {EVENT_DOMAIN_ORDER.map((domKey) => {
                  const active = domainFilter === domKey
                  return (
                    <Pressable
                      key={domKey}
                      onPress={() => setDomainFilter(active ? null : domKey)}
                      style={[
                        styles.domainChip,
                        {
                          backgroundColor: active
                            ? colors.brand.primarySoft
                            : colors.bg.cardHover,
                          borderColor: active
                            ? colors.brand.primary
                            : 'transparent',
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.micro,
                          {
                            color: active
                              ? colors.brand.primary
                              : colors.text.secondary,
                          },
                        ]}
                      >
                        {EVENT_DOMAINS[domKey].label}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>

              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder="아카이브에 수록된 사건·인물·조약·사료를 바탕으로 질문하세요…"
                placeholderTextColor={colors.text.muted}
                multiline
                textAlignVertical="top"
                style={[
                  styles.questionInput,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                    color: colors.text.primary,
                  },
                ]}
              />

              {turns.length === 0 ? (
                <View style={styles.sampleWrap}>
                  {SAMPLE_QUESTIONS.map((sampleQ) => (
                    <Pressable
                      key={sampleQ}
                      onPress={() => {
                        haptics.selection()
                        setQuestion(sampleQ)
                      }}
                      style={[
                        styles.sampleBtn,
                        {
                          backgroundColor: colors.bg.cardHover,
                          borderColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={12}
                        color={colors.brand.primary}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          Typography.caption,
                          { color: colors.text.secondary, flex: 1 },
                        ]}
                      >
                        {sampleQ}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Pressable
                disabled={ragMutation.isPending || !question.trim()}
                onPress={handleSubmit}
                style={({ pressed }) => [
                  styles.askBtn,
                  {
                    backgroundColor: colors.brand.primary,
                    opacity:
                      ragMutation.isPending || !question.trim()
                        ? 0.5
                        : pressed
                          ? 0.88
                          : 1,
                  },
                ]}
              >
                {ragMutation.isPending ? (
                  <>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.askBtnText}>사료 검색 및 분석 중…</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="flash" size={15} color="#FFFFFF" />
                    <Text style={styles.askBtnText}>아카이브 근거 답변 생성</Text>
                  </>
                )}
              </Pressable>
            </View>
          </SectionCard>

          {ragMutation.isError ? (
            <SectionCard>
              <Text style={[Typography.bodySm, { color: colors.status.danger }]}>
                {formatErrorMessage(ragMutation.error)}
              </Text>
            </SectionCard>
          ) : null}

          {turns.map((turn, turnIdx) => (
            <View key={turn.id} style={styles.turnBlock}>
              <SectionCard
                title={
                  turns.length > 1
                    ? `질의 #${turns.length - turnIdx}`
                    : 'AI 종합 분석'
                }
                rightAction={
                  <Text style={[Typography.micro, { color: colors.text.muted }]}>
                    {turn.response.modelName}
                  </Text>
                }
              >
                <View style={styles.stack}>
                  <View
                    style={[
                      styles.askedBanner,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor: colors.border.default,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.text.primary },
                      ]}
                    >
                      Q. {turn.question}
                    </Text>
                  </View>

                  <RichContent
                    content={turn.response.answer}
                    maxBlocksBeforeFold={14}
                  />
                </View>
              </SectionCard>

              {turn.response.citations && turn.response.citations.length > 0 ? (
                <SectionCard
                  title="인용된 아카이브 사료"
                  count={turn.response.citations.length}
                >
                  <View style={styles.stack}>
                    {turn.response.citations.map((cit) => {
                      const openAction = resolveCitationNav(cit)
                      return (
                        <Pressable
                          key={cit.chunkId}
                          disabled={!openAction}
                          onPress={() => openAction?.()}
                          style={[
                            styles.citationCard,
                            {
                              backgroundColor: colors.bg.cardHover,
                              borderColor: colors.border.default,
                            },
                          ]}
                        >
                          <View style={styles.citationTop}>
                            <Text
                              style={[
                                Typography.micro,
                                { color: colors.brand.primary },
                              ]}
                            >
                              [{cit.refKey}] {cit.yearLabel ?? cit.docKind}
                            </Text>
                            {openAction ? (
                              <Ionicons
                                name="open-outline"
                                size={13}
                                color={colors.text.muted}
                              />
                            ) : null}
                          </View>
                          <Text
                            style={[
                              Typography.titleSm,
                              { color: colors.text.primary, marginTop: 2 },
                            ]}
                          >
                            {cit.title}
                          </Text>
                          <Text
                            numberOfLines={3}
                            style={[
                              Typography.caption,
                              { color: colors.text.secondary, marginTop: 4 },
                            ]}
                          >
                            {cit.snippet}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                </SectionCard>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    padding: Space.lg,
    paddingBottom: 40,
    gap: Space.md,
  },
  horizontalRow: {
    gap: 6,
  },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  stack: {
    gap: Space.md,
  },
  turnBlock: {
    gap: Space.sm,
  },
  askedBanner: {
    padding: 10,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  domainChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  questionInput: {
    minHeight: 88,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
  },
  sampleWrap: {
    gap: 6,
  },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  askBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: Radii.sm,
  },
  askBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  citationCard: {
    padding: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  citationTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
})
