import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { EventDomainMark } from '@/src/entities/event/event-card'
import type { EventItem, SuggestedChildEvent } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  getEventMarkDomain,
  getEventTypeLabel,
  Radii,
  Typography,
} from '@/src/shared/theme/tokens'
import { DateLine, type HistoricalDateFieldValue } from '@/src/shared/ui/date-line'
import { GrowingInput } from '@/src/shared/ui/form-fields'
import {
  endsBeforeStart,
  formatSuggestedOutcome,
  formatSuggestedPeriod,
  type SameDayFinding,
} from './child-suggestions.lib'

export interface SuggestionRow {
  key: string
  candidate: SuggestedChildEvent
  picked: boolean
  /** 웹 자료를 참고해 쓴 것인가 */
  isGrounded: boolean
  /** 개요를 펼쳐 읽는 중 */
  opened: boolean
  /** 이름·날짜·개요를 고치는 중 */
  editing: boolean
  error: string | null
  /** 같은 날로 이미 담긴 하위 사건 */
  sameDay: SameDayFinding | null
}

function describeSameDay({ title, count, isLikelySame }: SameDayFinding): string {
  if (isLikelySame) {
    return `같은 날의 ‘${title}’ 사건이 이미 있어서 빼 두었어요. 다른 일이면 골라 주세요.`
  }
  return count > 1
    ? `같은 날 사건이 이미 ${count}건 있어요. 겹치는 일이 아닌지 봐 주세요.`
    : `같은 날의 ‘${title}’ 사건이 이미 있어요. 같은 일이면 빼 주세요.`
}

const toText = (part: number | null) => (part === null ? '' : String(part))
const toPart = (text: string, max: number) => {
  const value = Number(text)
  return value >= 1 && value <= max ? value : null
}

/** 찾은 사건 한 줄 — 전개 탭의 연표와 같은 짜임이라 끼워 넣을 자리가 그려진다 */
export function ChildSuggestionRow({
  row,
  parentDomain,
  phaseTitle,
  showYear,
  isFirst,
  isLast,
  disabled,
  onPatch,
}: {
  row: SuggestionRow
  parentDomain: EventItem['domain']
  phaseTitle: string | null
  showYear: boolean
  isFirst: boolean
  isLast: boolean
  disabled: boolean
  onPatch: (patch: Partial<SuggestionRow>) => void
}) {
  const { colors } = useTheme()
  const { candidate } = row
  const isWrongOrder = endsBeforeStart(candidate)
  const dayText = candidate.startMonth
    ? candidate.startDay
      ? `${candidate.startMonth}.${candidate.startDay}`
      : `${candidate.startMonth}월`
    : null
  const meta = [getEventTypeLabel(candidate.eventType), candidate.location]
    .filter(Boolean)
    .join(' · ')
  const outcome = formatSuggestedOutcome(candidate)
  // 하루에 끝난 일은 끝난 때를 따로 묻지 않고 시작한 때를 따라간다
  const [isOneDay] = useState(
    candidate.endYear !== null &&
      candidate.endEra === candidate.startEra &&
      candidate.endYear === candidate.startYear &&
      candidate.endMonth === candidate.startMonth &&
      candidate.endDay === candidate.startDay,
  )
  const placing = [
    candidate.endYear !== null && !isOneDay ? formatSuggestedPeriod(candidate) : null,
    phaseTitle ? `‘${phaseTitle}’ 국면` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const change = (patch: Partial<SuggestedChildEvent>) =>
    onPatch({
      candidate: { ...candidate, ...patch },
      error: null,
      // 등록하지 못한 것은 고치면 다시 고른다
      picked: row.error ? true : row.picked,
    })
  const fade = { opacity: row.picked || row.editing ? 1 : 0.42 }

  return (
    <View>
      <View style={styles.row}>
        <View style={[styles.dateCol, fade]}>
          {showYear ? (
            <Text numberOfLines={1} style={[styles.year, { color: colors.text.primary }]}>
              {candidate.startYear === null
                ? '미상'
                : `${candidate.startEra === 'BC' ? '기원전 ' : ''}${candidate.startYear}`}
            </Text>
          ) : null}
          {dayText ? (
            <Text
              style={[
                Typography.caption,
                styles.day,
                { color: colors.text.muted, lineHeight: showYear ? 16 : 20 },
              ]}
            >
              {dayText}
            </Text>
          ) : null}
        </View>
        <View style={styles.railCol}>
          <View
            style={[
              styles.line,
              { backgroundColor: colors.border.default, top: isFirst ? 22 : 0 },
              isLast ? { height: isFirst ? 0 : 22 } : { bottom: 0 },
            ]}
          />
          <View style={[styles.mark, { backgroundColor: colors.bg.canvas }]}>
            <View style={fade}>
              <EventDomainMark
                domain={getEventMarkDomain(parentDomain, candidate.eventType)}
              />
            </View>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={candidate.title}
          accessibilityHint={row.opened ? '개요를 접습니다' : '개요를 펼쳐 읽습니다'}
          accessibilityState={{ expanded: row.opened }}
          disabled={disabled || row.editing}
          onPress={() => {
            haptics.selection()
            onPatch({ opened: !row.opened })
          }}
          style={[styles.body, fade]}
        >
          {row.editing ? (
            <GrowingInput
              accessibilityLabel="사건 이름"
              placeholder="사건 이름"
              value={candidate.title}
              editable={!disabled}
              minHeight={24}
              onChangeText={(title) => change({ title })}
              style={[styles.editTitle, { borderBottomColor: colors.border.default }]}
            />
          ) : (
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {keepWords(candidate.title)}
            </Text>
          )}
          {[meta, outcome].map((line) =>
            line ? (
              <Text key={line} style={[Typography.caption, { color: colors.text.muted }]}>
                {keepWords(line)}
              </Text>
            ) : null,
          )}
          {candidate.summary && !row.editing ? (
            <Text
              numberOfLines={row.opened ? undefined : 2}
              style={[Typography.bodyMd, styles.summary, { color: colors.text.secondary }]}
            >
              {keepWords(candidate.summary)}
            </Text>
          ) : null}
          {row.opened && !row.editing && placing ? (
            <Text style={[Typography.bodySm, styles.summary, { color: colors.text.muted }]}>
              {keepWords(placing)}
            </Text>
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: row.picked }}
          accessibilityLabel={`${candidate.title} 등록하기`}
          disabled={disabled}
          hitSlop={{ top: 8, bottom: 12, left: 10, right: 16 }}
          onPress={() => {
            haptics.selection()
            onPatch({ picked: !row.picked })
          }}
          style={styles.check}
        >
          <Ionicons
            name={row.picked ? 'checkmark-circle' : 'ellipse-outline'}
            size={25}
            color={row.picked ? colors.brand.primary : colors.border.strong}
          />
        </Pressable>
      </View>

      {row.editing ? (
        <View style={styles.edit}>
          <DateLine
            label="시작"
            disabled={disabled}
            value={{
              era: candidate.startEra,
              year: toText(candidate.startYear),
              month: toText(candidate.startMonth),
              day: toText(candidate.startDay),
            }}
            onChange={(next: HistoricalDateFieldValue) => {
              const year = toPart(next.year, 9999)
              const month = toPart(next.month, 12)
              const day = toPart(next.day, 31)
              change({
                startEra: next.era,
                startYear: year,
                startMonth: month,
                startDay: day,
                ...(isOneDay
                  ? { endEra: next.era, endYear: year, endMonth: month, endDay: day }
                  : {}),
                // 날짜가 바뀌면 국면도 날짜에 맞춰 다시 놓인다
                matchedPhaseId: null,
              })
            }}
          />
          {candidate.endYear !== null && !isOneDay ? (
            <DateLine
              label="끝"
              disabled={disabled}
              value={{
                era: candidate.endEra,
                year: toText(candidate.endYear),
                month: toText(candidate.endMonth),
                day: toText(candidate.endDay),
              }}
              onChange={(next: HistoricalDateFieldValue) =>
                change({
                  endEra: next.era,
                  // 비우면 이 줄이 사라지므로 시작한 해로 채운다
                  endYear: toPart(next.year, 9999) ?? candidate.startYear,
                  endMonth: toPart(next.month, 12),
                  endDay: toPart(next.day, 31),
                })
              }
            />
          ) : null}
          <GrowingInput
            accessibilityLabel="개요"
            placeholder="무슨 일이 있었나요"
            value={candidate.summary ?? ''}
            editable={!disabled}
            minHeight={66}
            onChangeText={(summary) => change({ summary })}
          />
        </View>
      ) : null}

      {row.error || isWrongOrder || row.sameDay || row.opened || row.editing ? (
        <View style={styles.under}>
          {/* 사이를 잇는 줄이 끊기지 않게 */}
          {isLast || row.editing ? null : (
            <View style={[styles.underLine, { backgroundColor: colors.border.default }]} />
          )}
          {row.error || isWrongOrder ? (
            <Text style={[Typography.titleSm, { color: colors.text.danger }]}>
              {row.error ?? '끝난 때가 시작한 때보다 앞서요'}
            </Text>
          ) : null}
          {row.sameDay ? (
            <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
              {keepWords(describeSameDay(row.sameDay))}
            </Text>
          ) : null}
          {row.opened || row.editing ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${candidate.title} ${row.editing ? '다 고쳤어요' : '고쳐 쓰기'}`}
              disabled={
                disabled ||
                (row.editing &&
                  (!candidate.title.trim() || candidate.startYear === null || isWrongOrder))
              }
              hitSlop={8}
              onPress={() => {
                haptics.selection()
                onPatch({ editing: !row.editing, opened: true })
              }}
              style={({ pressed }) => [
                styles.editButton,
                { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons
                name={row.editing ? 'checkmark' : 'create-outline'}
                size={15}
                color={colors.text.primary}
              />
              <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                {row.editing ? '다 고쳤어요' : '고쳐 쓰기'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const DATE_WIDTH = 44
const RAIL_WIDTH = 24
const GAP = 10

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', gap: GAP },
  dateCol: { width: DATE_WIDTH, paddingTop: 12, alignItems: 'flex-end' },
  year: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  day: { fontVariant: ['tabular-nums'] },
  railCol: { width: RAIL_WIDTH, alignItems: 'center' },
  line: { position: 'absolute', width: 1.5 },
  mark: { marginTop: 10, borderRadius: 12 },
  body: { flex: 1, paddingTop: 11, paddingBottom: 14, gap: 2 },
  title: { fontSize: 15.5, lineHeight: 22, fontWeight: '700' },
  summary: { paddingTop: 4 },
  check: { paddingTop: 9 },
  edit: { gap: 12, paddingBottom: 12 },
  editTitle: { fontSize: 16, fontWeight: '700', borderBottomWidth: 1 },
  under: {
    alignItems: 'flex-start',
    gap: 8,
    paddingLeft: DATE_WIDTH + RAIL_WIDTH + GAP * 2,
    paddingBottom: 16,
  },
  underLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: DATE_WIDTH + GAP + RAIL_WIDTH / 2 - 0.75,
    width: 1.5,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: Radii.pill,
  },
})
