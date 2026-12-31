import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import { SheetButton } from '@/src/shared/ui/form-fields'

export interface AiPick {
  key: string
  group: string
  title: string
  detail?: string | null
  /** 처음에 골라 두지 않을 것 — 이미 있는 것과 겹칠 때 */
  unpicked?: boolean
  /** 묻는 창에 적을 이름 — 제목만으로는 무엇인지 모를 때 */
  confirmLabel?: string
  /** 이것을 함께 골라야 담을 수 있다 */
  requires?: string
  /** 바로 담을 수 없는 것 — 고르는 대신 다른 일을 한다 */
  action?: { label: string; onPress: () => void }
}

/** AI가 찾은 것을 늘어놓고, 고른 것만 묻고 나서 담는 아래 창 */
export function AiPicksSheet<Pick extends AiPick>({
  title,
  waiting,
  emptyText,
  confirmTitle,
  hint,
  load,
  apply,
  onClose,
}: {
  title: string
  waiting: string
  emptyText: string
  confirmTitle: (count: number) => string
  /** 찾은 것 위에 한 줄로 알릴 말 */
  hint?: string
  load: () => Promise<{ picks: Pick[]; notice: string | null }>
  /** 담지 못한 것의 이름을 돌려준다 */
  apply: (picks: Pick[]) => Promise<string[]>
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [picks, setPicks] = useState<Pick[] | null>(null)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const loadRef = useRef(load)
  const requestRef = useRef(0)

  const find = useCallback(async () => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setPicks(null)
    setNotice(null)
    try {
      const found = await loadRef.current()
      if (requestRef.current !== requestId) return
      setPicks(found.picks)
      setNotice(found.notice)
      setChosen(
        new Set(
          found.picks
            .filter((pick) => !pick.action && !pick.unpicked)
            .map((pick) => pick.key),
        ),
      )
    } catch (err) {
      if (requestRef.current !== requestId) return
      setPicks([])
      setNotice(formatErrorMessage(err))
    }
  }, [])

  useEffect(() => {
    void find()
    return () => {
      requestRef.current += 1
    }
  }, [find])

  const isBlocked = (pick: Pick) =>
    pick.requires !== undefined && !chosen.has(pick.requires)
  const chosenPicks = (picks ?? []).filter(
    (pick) => chosen.has(pick.key) && !isBlocked(pick),
  )

  const run = async () => {
    setApplying(true)
    try {
      const missed = await apply(chosenPicks)
      if (missed.length === 0) {
        haptics.success()
        onClose()
        return
      }
      haptics.warning()
      onClose()
      showDialog(
        '몇 가지는 담지 못했어요',
        `${missed.join(', ')} — 나머지는 잘 담았어요.`,
        [],
        'sorry',
      )
    } catch (err) {
      haptics.error()
      showDialog('담지 못했어요', formatErrorMessage(err))
    } finally {
      setApplying(false)
    }
  }

  const groups = [...new Set((picks ?? []).map((pick) => pick.group))]
  return (
    <BottomSheet
      visible
      closable={!applying}
      title={title}
      onClose={onClose}
      footer={
        picks === null ? null : chosenPicks.length > 0 || picks.length > 0 ? (
          <SheetButton
            label={chosenPicks.length > 0 ? `${chosenPicks.length}개 담기` : '담을 것을 골라 주세요'}
            loading={applying}
            disabled={chosenPicks.length === 0}
            onPress={() =>
              showDialog(
                confirmTitle(chosenPicks.length),
                chosenPicks.map((pick) => pick.confirmLabel ?? pick.title).join('\n'),
                [
                  { text: '더 볼게요', style: 'cancel' },
                  { text: '담기', onPress: () => void run() },
                ],
              )
            }
          />
        ) : (
          <SheetButton label="다시 찾기" tone="quiet" onPress={() => void find()} />
        )
      }
    >
      {picks === null ? (
        <View style={styles.waiting}>
          <ActivityIndicator color={colors.brand.primary} />
          <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
            {waiting}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            보통 10초에서 30초쯤 걸려요
          </Text>
        </View>
      ) : null}
      {picks && (picks.length === 0 || notice) ? (
        <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
          {keepWords(notice ?? emptyText)}
        </Text>
      ) : null}
      {hint && picks && picks.length > 0 ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords(hint)}
        </Text>
      ) : null}
      {groups.map((group) => (
        <View key={group}>
          <Text style={[Typography.titleSm, styles.group, { color: colors.text.muted }]}>
            {group}
          </Text>
          {(picks ?? [])
            .filter((pick) => pick.group === group)
            .map((pick) => {
              const blocked = isBlocked(pick)
              const isChosen = chosen.has(pick.key) && !blocked
              const body = (
                <View style={styles.flex}>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(pick.title)}
                  </Text>
                  {pick.detail ? (
                    <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                      {keepWords(pick.detail)}
                    </Text>
                  ) : null}
                </View>
              )
              if (pick.action) {
                const { label, onPress } = pick.action
                return (
                  <View key={pick.key} style={styles.row}>
                    {body}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${pick.title} ${label}`}
                      disabled={applying}
                      hitSlop={10}
                      onPress={() => {
                        haptics.light()
                        onPress()
                      }}
                    >
                      <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                        {label}
                      </Text>
                    </Pressable>
                  </View>
                )
              }
              return (
                <Pressable
                  key={pick.key}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isChosen, disabled: blocked }}
                  accessibilityLabel={pick.confirmLabel ?? pick.title}
                  disabled={applying || blocked}
                  onPress={() => {
                    haptics.selection()
                    setChosen((previous) => {
                      const next = new Set(previous)
                      if (!next.delete(pick.key)) next.add(pick.key)
                      return next
                    })
                  }}
                  style={[styles.row, blocked && styles.blocked]}
                >
                  {body}
                  <Ionicons
                    name={isChosen ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={isChosen ? colors.brand.primary : colors.border.strong}
                  />
                </Pressable>
              )
            })}
        </View>
      ))}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  waiting: { alignItems: 'center', gap: 8, paddingVertical: 36 },
  group: { paddingBottom: 2 },
  blocked: { opacity: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
})
