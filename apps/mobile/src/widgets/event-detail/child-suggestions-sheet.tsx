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
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  Radii,
  Space,
  Typography,
  getEventTypeLabel,
} from '@/src/shared/theme/tokens'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { GrowingInput, SheetButton } from '@/src/shared/ui/form-fields'
import {
  compareSuggestedStart,
  createSuggestedChild,
  formatSources,
  formatSuggestedOutcome,
  formatSuggestedPeriod,
  inheritCountries,
} from './child-suggestions.lib'

/** 이보다 긴 개요는 앞부분만 보이고 펼쳐 읽는다 (휴대폰 세 줄 남짓) */
const LONG_SUMMARY_CHARS = 90

interface SuggestionRow {
  key: string
  candidate: SuggestedChildEvent
  picked: boolean
  /** 웹 자료를 참고해 쓴 것인가 */
  isGrounded: boolean
  /** 개요를 펼쳐 읽는 중 */
  opened: boolean
  /** 이름과 개요를 고치는 중 */
  editing: boolean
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
        const found = response.suggestedChildEvents.map((candidate, index) => ({
          key: `${requestId}-${index}`,
          candidate,
          picked: true,
          isGrounded: (response.sources ?? []).length > 0,
          opened: false,
          editing: false,
          error: null,
        }))
        setRows((previous) => (isMore ? [...previous, ...found] : found))
        setSources((previous) => [...previous, ...(response.sources ?? [])])
        setNotice(
          found.length === 0
            ? response.errorDetail || '더 찾은 하위 사건이 없어요.'
            : response.fallbackNotice,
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
  const hasBlankTitle = pickedRows.some((row) => !row.candidate.title.trim())
  const allPicked = rows.length > 0 && pickedRows.length === rows.length

  const askRegister = () => {
    if (busy || loadingMore || pickedRows.length === 0 || hasBlankTitle) return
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

  const noticeText = (
    <Text
      style={[Typography.bodyMd, styles.notice, { color: colors.text.secondary }]}
    >
      {notice ? keepWords(notice) : null}
    </Text>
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
                <View
                  style={[styles.bigMark, { backgroundColor: colors.brand.primarySoft }]}
                >
                  <Ionicons name="checkmark" size={32} color={colors.brand.primary} />
                </View>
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
            <View style={styles.center}>
              <View style={[styles.bigMark, { backgroundColor: colors.brand.primarySoft }]}>
                <ActivityIndicator color={colors.brand.primary} />
              </View>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                아직 없는 사건을 찾고 있어요
              </Text>
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {'요즘까지 이어진 일은 인터넷도 찾아보느라\n1~2분 걸릴 수 있어요'}
              </Text>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={styles.list}
              keyboardShouldPersistTaps="handled"
            >
              {notice && rows.length === 0 ? noticeText : null}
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
                const meta = [
                  formatSuggestedPeriod(candidate),
                  getEventTypeLabel(candidate.eventType),
                  phaseIndex >= 0 ? phases[phaseIndex].title : null,
                  candidate.location,
                  formatSuggestedOutcome(candidate),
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
                        patchRow(row.key, { picked: !row.picked })
                      }}
                      style={styles.cardMain}
                    >
                      <View style={styles.flex}>
                        <Text style={[Typography.caption, { color: colors.text.muted }]}>
                          {keepWords(meta)}
                        </Text>
                        {row.editing ? null : (
                          <Text
                            style={[styles.cardTitle, { color: colors.text.primary }]}
                          >
                            {keepWords(candidate.title)}
                          </Text>
                        )}
                        {candidate.summary && !row.editing ? (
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
                    {row.editing ? (
                      <View style={styles.edit}>
                        <GrowingInput
                          accessibilityLabel="사건 이름"
                          placeholder="사건 이름"
                          value={candidate.title}
                          editable={!busy}
                          minHeight={24}
                          onChangeText={(title) =>
                            patchRow(row.key, {
                              candidate: { ...candidate, title },
                              error: null,
                              // 등록하지 못한 것은 이름을 고치면 다시 고른다
                              picked: row.error ? true : row.picked,
                            })
                          }
                          style={[
                            styles.editTitle,
                            { borderBottomColor: colors.border.default },
                          ]}
                        />
                        <GrowingInput
                          accessibilityLabel="개요"
                          placeholder="무슨 일이 있었나요"
                          value={candidate.summary ?? ''}
                          editable={!busy}
                          minHeight={66}
                          onChangeText={(summary) =>
                            patchRow(row.key, { candidate: { ...candidate, summary } })
                          }
                        />
                      </View>
                    ) : null}
                    <View style={styles.cardTools}>
                      {isLong && !row.editing ? (
                        <CardTool
                          label={row.opened ? '접기' : '더 읽기'}
                          accessibilityLabel={`${candidate.title} 개요 ${row.opened ? '접기' : '더 읽기'}`}
                          disabled={busy}
                          onPress={() => patchRow(row.key, { opened: !row.opened })}
                        />
                      ) : null}
                      <CardTool
                        label={row.editing ? '다 고쳤어요' : '고쳐 쓰기'}
                        accessibilityLabel={`${candidate.title} ${row.editing ? '다 고쳤어요' : '고쳐 쓰기'}`}
                        disabled={busy || (row.editing && !candidate.title.trim())}
                        onPress={() =>
                          patchRow(row.key, { editing: !row.editing, opened: true })
                        }
                      />
                    </View>
                  </View>
                )
              })}
              {rows.length > 0 && notice ? noticeText : null}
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
                    : `${pickedRows.length}건 등록`
                }
                loading={busy}
                disabled={pickedRows.length === 0 || loadingMore || hasBlankTitle}
                onPress={askRegister}
              />
            </View>
          ) : null}
        </KeyboardRoom>
      </SafeAreaView>
    </Modal>
  )
}

/** 카드 아래의 글자 단추 */
function CardTool({
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  label: string
  accessibilityLabel: string
  disabled: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 12, left: 8, right: 8 }}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
        {label}
      </Text>
    </Pressable>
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
  cardTools: { flexDirection: 'row', gap: 18 },
  edit: { gap: 10, paddingVertical: 4 },
  editTitle: {
    fontSize: 16,
    fontWeight: '700',
    borderBottomWidth: 1,
  },
  done: { alignItems: 'center', gap: 6, padding: Space.lg, paddingTop: 40 },
  doneList: { alignSelf: 'stretch', marginTop: 18 },
  doneRow: { gap: 2, paddingVertical: 12 },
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
