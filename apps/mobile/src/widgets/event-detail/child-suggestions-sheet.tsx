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
import { DialogHost, showDialog } from '@/src/shared/ui/dialog'
import { PapyrusMark } from '@/src/shared/ui/papyrus-mark'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { BrandMark, Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { SheetButton } from '@/src/shared/ui/form-fields'
import { ChildSuggestionRow, type SuggestionRow } from './child-suggestion-row'
import {
  compareSuggestedStart,
  createSuggestedChild,
  endsBeforeStart,
  findSameDay,
  formatSources,
  formatSuggestedPeriod,
  formatYearSpan,
  inheritCountries,
  simplifyNotice,
} from './child-suggestions.lib'
import { FindingView } from './finding-view'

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
  const { colors, scheme } = useTheme()
  const [rows, setRows] = useState<(SuggestionRow & { batch: number })[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [sources, setSources] = useState<{ title: string; uri: string }[]>([])
  // 등록을 마친 것 — 있으면 무엇이 들어갔는지 보여 주고 끝낸다
  const [registered, setRegistered] = useState<SuggestedChildEvent[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null,
  )
  // 창을 닫았다 다시 열면 앞서 떠난 요청의 답은 버린다
  const requestRef = useRef(0)
  const eventId = event.id
  const childrenRef = useRef(event.childEvents ?? [])
  useEffect(() => {
    childrenRef.current = event.childEvents ?? []
  }, [event.childEvents])

  /** shownTitles가 있으면 이미 나온 것은 그대로 두고 새 사건만 뒤에 붙인다 */
  const load = useCallback(
    async (shownTitles: string[] = []) => {
      const isMore = shownTitles.length > 0
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      setNotice(null)
      if (isMore) {
        setLoadingMore(true)
      } else {
        setLoading(true)
        setRows([])
        setSources([])
        setRegistered(null)
      }
      try {
        const response = await aiApi.suggestChildEvents({
          eventId,
          preferredModel: await getPreferredAiModel(),
          ...(isMore ? { excludeTitles: shownTitles } : {}),
        })
        if (requestRef.current !== requestId) return
        const found = response.suggestedChildEvents.map((candidate, index) => {
          const sameDay = findSameDay(candidate, childrenRef.current)
          return {
            key: `${requestId}-${index}`,
            batch: requestId,
            candidate,
            picked: !sameDay?.isLikelySame,
            sameDay,
            isGrounded: (response.sources ?? []).length > 0,
            opened: false,
            editing: false,
            error: null,
          }
        })
        setRows((previous) => (isMore ? [...previous, ...found] : found))
        setSources((previous) => [...previous, ...(response.sources ?? [])])
        setNotice(
          found.length === 0
            ? response.errorDetail || '더 찾은 하위 사건이 없어요.'
            : simplifyNotice(response.fallbackNotice),
        )
      } catch (err) {
        if (requestRef.current === requestId) setNotice(formatErrorMessage(err))
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [eventId],
  )

  useEffect(() => {
    if (visible) void load()
    else requestRef.current += 1
  }, [visible, load])

  const patchRow = (key: string, patch: Partial<SuggestionRow>) =>
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )

  const pickedRows = rows.filter((row) => row.picked)
  const inheritedCount = inheritCountries(event).length
  const phases = [...(event.phases ?? [])].sort(
    (left, right) => left.order - right.order,
  )
  const busy = progress !== null
  // 이름이나 날짜가 덜 적힌 것이 섞여 있으면 등록하지 않는다
  const hasUnfinished = pickedRows.some(
    ({ candidate }) =>
      !candidate.title.trim() ||
      candidate.startYear === null ||
      endsBeforeStart(candidate),
  )
  // 이미 담긴 것과 같아 보이는 것은 '모두'에 넣지 않는다
  const allPicked =
    pickedRows.length > 0 && rows.every((row) => row.picked || row.sameDay?.isLikelySame)

  const askRegister = () => {
    if (busy || loadingMore || pickedRows.length === 0 || hasUnfinished) return
    showDialog(
      `하위 사건 ${pickedRows.length}건을 등록할까요?`,
      pickedRows.map((row) => row.candidate.title.trim()).join('\n'),
      [
        { text: '더 볼게요', style: 'cancel' },
        { text: '등록', onPress: () => void register() },
      ],
    )
  }

  const register = async () => {
    haptics.medium()
    const registeredKeys = new Set<string>()
    const errors = new Map<string, string>()
    const missed: string[] = []
    setProgress({ done: 0, total: pickedRows.length })
    // 이름이 겹치는 한 건 때문에 나머지가 멈추지 않도록 한 건씩 따로 등록한다
    for (const [index, row] of pickedRows.entries()) {
      try {
        const result = await createSuggestedChild(event, {
          ...row.candidate,
          title: row.candidate.title.trim(),
          summary: row.candidate.summary?.trim() || null,
        })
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
      setRegistered(
        pickedRows.map((row) => row.candidate).sort(compareSuggestedStart),
      )
      return
    }
    haptics.warning()
    setRows((previous) =>
      previous
        .filter((row) => !registeredKeys.has(row.key))
        .map((row) => {
          const error = errors.get(row.key)
          return error ? { ...row, picked: false, editing: true, error } : row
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

  // 더 찾은 것을 앞의 것 사이에 섞으면 보던 줄이 밀리므로, 찾은 차례대로 묶는다
  const batches = [...new Set(rows.map((row) => row.batch))].map((batch) =>
    rows.filter((row) => row.batch === batch),
  )

  const noticeBox = (
    <View style={[styles.notice, { backgroundColor: colors.bg.subtle }]}>
      <Ionicons
        name="information-circle-outline"
        size={18}
        color={colors.text.secondary}
      />
      <Text style={[Typography.bodySm, styles.flex, { color: colors.text.secondary }]}>
        {notice ? keepWords(notice) : null}
      </Text>
    </View>
  )

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <DialogHost />
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.root, { backgroundColor: colors.bg.canvas }]}
      >
        <KeyboardRoom>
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

          {registered ? (
            <>
              <ScrollView contentContainerStyle={styles.done}>
                <PapyrusMark
                  size={120}
                  line={
                    scheme === 'dark'
                      ? undefined
                      : { ink: colors.text.primary, cheek: BrandMark.cheek }
                  }
                />
                <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                  하위 사건 {registered.length}건을 등록했어요
                </Text>
                <View style={styles.doneList}>
                  {registered.map((candidate, index) => (
                    <View
                      key={`${index}-${candidate.title}`}
                      style={[
                        styles.doneRow,
                        index > 0 && {
                          borderTopWidth: 1,
                          borderTopColor: colors.border.hairline,
                        },
                      ]}
                    >
                      <Text style={[Typography.caption, { color: colors.text.muted }]}>
                        {formatSuggestedPeriod(candidate)}
                      </Text>
                      <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                        {keepWords(candidate.title)}
                      </Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
              <View style={[styles.foot, { borderTopColor: colors.border.default }]}>
                <SheetButton label="확인" onPress={onClose} />
              </View>
            </>
          ) : loading ? (
            <FindingView existingCount={event.childEvents?.length ?? 0} />
          ) : (
            <ScrollView
              contentContainerStyle={styles.list}
              keyboardShouldPersistTaps="handled"
            >
              {notice && rows.length === 0 ? noticeBox : null}
              {rows.length > 0 ? (
                <View style={styles.listHead}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {rows.length}건
                    <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
                      {'  '}
                      {formatYearSpan(rows.map((row) => row.candidate))}
                    </Text>
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={10}
                    disabled={busy}
                    onPress={() => {
                      haptics.selection()
                      setRows((previous) =>
                        previous.map((row) => ({
                          ...row,
                          picked: !allPicked && (row.picked || !row.sameDay?.isLikelySame),
                        })),
                      )
                    }}
                  >
                    <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
                      {allPicked ? '모두 빼기' : '모두 고르기'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              {rows.length > 0 && notice ? noticeBox : null}
              {batches.map((batch, batchIndex) => (
                <View key={batch[0].batch}>
                  {batchIndex > 0 ? (
                    <Text
                      style={[
                        Typography.titleSm,
                        styles.batchTitle,
                        { color: colors.text.muted },
                      ]}
                    >
                      더 찾은 {batch.length}건
                    </Text>
                  ) : null}
                  {batch.map((row, rowIndex) => {
                    const above = batch[rowIndex - 1]?.candidate
                    return (
                      <ChildSuggestionRow
                        key={row.key}
                        row={row}
                        parentDomain={event.domain}
                        phaseTitle={
                          phases.find((phase) => phase.id === row.candidate.matchedPhaseId)
                            ?.title ?? null
                        }
                        showYear={
                          !above ||
                          above.startYear !== row.candidate.startYear ||
                          above.startEra !== row.candidate.startEra
                        }
                        isFirst={rowIndex === 0}
                        isLast={rowIndex === batch.length - 1}
                        disabled={busy}
                        onPatch={(patch) => patchRow(row.key, patch)}
                      />
                    )
                  })}
                </View>
              ))}
              <Pressable
                accessibilityRole="button"
                disabled={busy || loadingMore}
                onPress={() => {
                  haptics.light()
                  void load(rows.map((row) => row.candidate.title))
                }}
                style={styles.again}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={colors.text.secondary} />
                ) : (
                  <Ionicons
                    name={rows.length > 0 ? 'add' : 'refresh'}
                    size={16}
                    color={colors.text.secondary}
                  />
                )}
                <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
                  {loadingMore
                    ? '더 찾고 있어요'
                    : rows.length > 0
                      ? '더 찾기'
                      : '다시 찾기'}
                </Text>
              </Pressable>
              {rows.length > 0 ? (
                <Text
                  style={[
                    Typography.bodySm,
                    styles.footHint,
                    { color: colors.text.muted },
                  ]}
                >
                  {keepWords(
                  formatSources(
                    sources,
                    rows.filter((row) => !row.isGrounded).length,
                  ),
                )}
                </Text>
              ) : null}
            </ScrollView>
          )}

          {rows.length > 0 && !registered ? (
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
                    : pickedRows.length > 0
                      ? `${pickedRows.length}건 등록`
                      : '등록할 사건을 골라 주세요'
                }
                loading={busy}
                disabled={pickedRows.length === 0 || loadingMore || hasUnfinished}
                onPress={askRegister}
              />
            </View>
          ) : null}
        </KeyboardRoom>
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
  list: { paddingHorizontal: Space.lg, paddingBottom: 20, gap: 8 },
  notice: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: Radii.sm,
  },
  batchTitle: { paddingTop: 14, paddingBottom: 2 },
  listHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  done: { alignItems: 'center', gap: 6, padding: Space.lg, paddingTop: 40 },
  doneList: { alignSelf: 'stretch', marginTop: 18 },
  doneRow: { gap: 2, paddingVertical: 12 },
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
