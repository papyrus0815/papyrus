import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { aiApi } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type { EventItem, SuggestedChildEvent } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  Radii,
  Space,
  Typography,
  getEventTypeLabel,
} from '@/src/shared/theme/tokens'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { SheetButton } from '@/src/widgets/event-form/form-fields'
import {
  createSuggestedChild,
  formatSuggestedPeriod,
  inheritCountries,
} from './child-suggestions.lib'

/** 이보다 긴 개요는 앞부분만 보이고 펼쳐 읽는다 (휴대폰 세 줄 남짓) */
const LONG_SUMMARY_CHARS = 90

interface SuggestionRow {
  key: string
  candidate: SuggestedChildEvent
  picked: boolean
  /** 개요를 펼쳐 읽는 중 */
  opened: boolean
  error: string | null
}

/** 묶음 사건에서 빠진 하위 사건을 AI로 찾아 골라 등록하는 창 */
export function ChildSuggestionsSheet({
  visible,
  event,
  onClose,
  onRegistered,
}: {
  visible: boolean
  event: EventItem
  onClose: () => void
  /** 한 건이라도 등록되면 부른다 — 목록을 다시 읽게 */
  onRegistered: () => Promise<void>
}) {
  const { colors } = useTheme()
  const [rows, setRows] = useState<SuggestionRow[]>([])
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null,
  )
  // 창을 닫았다 다시 열면 앞서 떠난 요청의 답은 버린다
  const requestRef = useRef(0)
  const eventId = event.id

  const load = useCallback(async () => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setNotice(null)
    setRows([])
    try {
      const response = await aiApi.suggestChildEvents({
        eventId,
        preferredModel: await getPreferredAiModel(),
      })
      if (requestRef.current !== requestId) return
      setRows(
        response.suggestedChildEvents.map((candidate, index) => ({
          key: `${index}-${candidate.title}`,
          candidate,
          picked: true,
          opened: false,
          error: null,
        })),
      )
      setNotice(
        response.suggestedChildEvents.length === 0
          ? response.errorDetail || '더 찾은 하위 사건이 없어요.'
          : response.fallbackNotice,
      )
    } catch (err) {
      if (requestRef.current === requestId) setNotice(formatErrorMessage(err))
    } finally {
      if (requestRef.current === requestId) setLoading(false)
    }
  }, [eventId])

  useEffect(() => {
    if (visible) void load()
    else requestRef.current += 1
  }, [visible, load])

  const pickedRows = rows.filter((row) => row.picked)
  const inheritedCount = inheritCountries(event).length
  const phases = [...(event.phases ?? [])].sort(
    (left, right) => left.order - right.order,
  )
  const busy = progress !== null
  const allPicked = rows.length > 0 && pickedRows.length === rows.length

  const register = async () => {
    if (busy || pickedRows.length === 0) return
    haptics.medium()
    const registeredKeys = new Set<string>()
    const errors = new Map<string, string>()
    const missed: string[] = []
    setProgress({ done: 0, total: pickedRows.length })
    // 이름이 겹치는 한 건 때문에 나머지가 멈추지 않도록 한 건씩 따로 등록한다
    for (const [index, row] of pickedRows.entries()) {
      try {
        const result = await createSuggestedChild(event, row.candidate)
        registeredKeys.add(row.key)
        if (result.missed.length > 0) {
          missed.push(`${row.candidate.title}(${result.missed.join('·')})`)
        }
      } catch (err) {
        const message = formatErrorMessage(err)
        errors.set(
          row.key,
          /already exists/i.test(message)
            ? '같은 이름의 사건이 이미 있어요'
            : message,
        )
      }
      setProgress({ done: index + 1, total: pickedRows.length })
    }
    if (registeredKeys.size > 0) await onRegistered()
    setProgress(null)
    if (errors.size === 0 && missed.length === 0) {
      haptics.success()
      onClose()
      return
    }
    haptics.warning()
    setRows((previous) =>
      previous
        .filter((row) => !registeredKeys.has(row.key))
        .map((row) => {
          const error = errors.get(row.key)
          return error ? { ...row, picked: false, error } : row
        }),
    )
    setNotice(
      [
        `${registeredKeys.size}건을 등록했어요.`,
        errors.size > 0 ? `${errors.size}건은 등록하지 못했어요.` : null,
        missed.length > 0 ? `이어 붙이지 못한 정보: ${missed.join(', ')}` : null,
      ]
        .filter(Boolean)
        .join(' '),
    )
  }

  const close = () => {
    if (!busy) onClose()
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.root, { backgroundColor: colors.bg.canvas }]}
      >
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
              빠진 하위 사건 찾기
            </Text>
            <Text
              numberOfLines={1}
              style={[Typography.bodySm, { color: colors.text.muted }]}
            >
              {event.title}
            </Text>
          </View>
          <Pressable
            onPress={close}
            disabled={busy}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="창 닫기"
          >
            <Ionicons name="close" size={24} color={colors.text.muted} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <View style={[styles.bigMark, { backgroundColor: colors.brand.primarySoft }]}>
              <ActivityIndicator color={colors.brand.primary} />
            </View>
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              아직 없는 사건을 찾고 있어요
            </Text>
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              길게는 1분쯤 걸려요
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            {notice ? (
              <Text
                style={[
                  Typography.bodyMd,
                  styles.notice,
                  { color: colors.text.secondary },
                ]}
              >
                {notice}
              </Text>
            ) : null}
            {rows.length > 0 ? (
              <View style={styles.listHead}>
                <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                  {rows.length}건 찾음
                </Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={10}
                  disabled={busy}
                  onPress={() => {
                    haptics.selection()
                    setRows((previous) =>
                      previous.map((row) => ({ ...row, picked: !allPicked })),
                    )
                  }}
                >
                  <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
                    {allPicked ? '모두 빼기' : '모두 고르기'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {rows.map((row) => {
              const { candidate } = row
              const phaseIndex = phases.findIndex(
                (phase) => phase.id === candidate.matchedPhaseId,
              )
              const outcomeLabel =
                candidate.battleOutcomeKind === 'DRAW'
                  ? '무승부'
                  : candidate.battleOutcomeKind === 'SIDE_VICTORY' &&
                      candidate.winnerSideName
                    ? `${candidate.winnerSideName} 승리`
                    : null
              const meta = [
                getEventTypeLabel(candidate.eventType),
                phaseIndex >= 0 ? phases[phaseIndex].title : null,
                candidate.location,
              ]
                .filter(Boolean)
                .join(' · ')
              const isLong = (candidate.summary?.length ?? 0) > LONG_SUMMARY_CHARS
              return (
                <View
                  key={row.key}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.bg.elevated,
                      borderColor: row.picked
                        ? colors.brand.primary
                        : colors.border.default,
                    },
                  ]}
                >
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: row.picked }}
                    accessibilityLabel={candidate.title}
                    disabled={busy}
                    onPress={() => {
                      haptics.selection()
                      setRows((previous) =>
                        previous.map((item) =>
                          item.key === row.key
                            ? { ...item, picked: !item.picked }
                            : item,
                        ),
                      )
                    }}
                    style={styles.cardMain}
                  >
                    <View style={styles.flex}>
                      <Text style={[Typography.caption, { color: colors.text.muted }]}>
                        {formatSuggestedPeriod(candidate)}
                      </Text>
                      <Text style={[styles.cardTitle, { color: colors.text.primary }]}>
                        {keepWords(candidate.title)}
                      </Text>
                      {meta ? (
                        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                          {meta}
                        </Text>
                      ) : null}
                      {outcomeLabel ? (
                        <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                          {outcomeLabel}
                        </Text>
                      ) : null}
                      {candidate.summary ? (
                        <Text
                          numberOfLines={isLong && !row.opened ? 3 : undefined}
                          style={[
                            Typography.bodyMd,
                            styles.summary,
                            { color: colors.text.secondary },
                          ]}
                        >
                          {keepWords(candidate.summary)}
                        </Text>
                      ) : null}
                      {row.error ? (
                        <Text style={[Typography.titleSm, { color: colors.text.danger }]}>
                          {row.error}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons
                      name={row.picked ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={row.picked ? colors.brand.primary : colors.border.strong}
                    />
                  </Pressable>
                  {isLong ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${candidate.title} 개요 ${row.opened ? '접기' : '더 읽기'}`}
                      hitSlop={{ top: 6, bottom: 12, left: 12, right: 24 }}
                      onPress={() => {
                        haptics.selection()
                        setRows((previous) =>
                          previous.map((item) =>
                            item.key === row.key
                              ? { ...item, opened: !item.opened }
                              : item,
                          ),
                        )
                      }}
                      style={styles.more}
                    >
                      <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                        {row.opened ? '접기' : '더 읽기'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            })}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void load()}
              style={styles.again}
            >
              <Ionicons name="refresh" size={16} color={colors.text.secondary} />
              <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
                다시 찾기
              </Text>
            </Pressable>
          </ScrollView>
        )}

        {rows.length > 0 ? (
          <View style={[styles.foot, { borderTopColor: colors.border.default }]}>
            {inheritedCount > 0 ? (
              <Text
                style={[
                  Typography.bodySm,
                  styles.footHint,
                  { color: colors.text.muted },
                ]}
              >
                이 사건의 참여국 {inheritedCount}곳도 함께 들어가요
              </Text>
            ) : null}
            <SheetButton
              label={
                progress
                  ? `${progress.done}/${progress.total} 등록하는 중`
                  : `${pickedRows.length}건 등록`
              }
              loading={busy}
              disabled={pickedRows.length === 0}
              onPress={() => void register()}
            />
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1, gap: 3 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingTop: 20,
    paddingBottom: 12,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  bigMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  list: { paddingHorizontal: Space.lg, paddingBottom: 20, gap: 10 },
  notice: { paddingVertical: 8 },
  listHead: { flexDirection: 'row', justifyContent: 'space-between' },
  card: {
    gap: 6,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
  },
  cardMain: { flexDirection: 'row', gap: 12 },
  more: { alignSelf: 'flex-start' },
  cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  summary: { marginVertical: 3 },
  again: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
  },
  foot: {
    paddingHorizontal: Space.lg,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  footHint: { textAlign: 'center' },
})
