import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { EventSideUnitView } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords, splitNameNote } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { CountryRow, PersonRow } from './participant-rows'
import { SIDE_OUTCOME_LABELS, type SideMembers } from './participants.lib'

const LONG_DESCRIPTION = 110

/** 진영 하나 — 결과, 설명, 소속 나라와 인물, 부대를 한 칸에 모은다 */
export function SideCard({
  members,
  units,
}: {
  members: SideMembers
  units: EventSideUnitView[]
}) {
  const { colors } = useTheme()
  const { side, color, countries, persons } = members
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const [strategyOpen, setStrategyOpen] = useState(false)

  const outcomeLabel = side.outcome
    ? (SIDE_OUTCOME_LABELS[side.outcome] ?? side.outcome)
    : null
  const strategyRows = [
    { label: '목표', text: side.objective },
    { label: '전략', text: side.strategy },
    { label: '전술', text: side.tactics },
    { label: '첩보', text: side.intelligence },
    { label: '보급', text: side.logistics },
  ].filter((row) => Boolean(row.text))
  const sideName = splitNameNote(side.name)
  const isLongDescription = (side.description?.length ?? 0) > LONG_DESCRIPTION
  const dividerStyle = [styles.group, { borderTopColor: colors.border.hairline }]

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.colorDot, { backgroundColor: color }]} />
        <Text style={[Typography.titleLg, styles.title, { color: colors.text.primary }]}>
          {keepWords(sideName.main)}
          {sideName.note ? (
            <Text style={[Typography.caption, { color: colors.text.muted }]}>
              {'  '}
              {keepWords(sideName.note)}
            </Text>
          ) : null}
        </Text>
        {outcomeLabel ? (
          <Text
            style={[
              Typography.titleSm,
              styles.outcome,
              {
                color:
                  side.outcome === 'VICTORY'
                    ? colors.brand.gold
                    : colors.text.muted,
              },
            ]}
          >
            {outcomeLabel}
          </Text>
        ) : null}
      </View>

      {side.outcomeNote ? (
        <Text style={[Typography.bodyMd, { color: colors.text.primary }]}>
          {keepWords(side.outcomeNote)}
        </Text>
      ) : null}

      {side.description ? (
        <Pressable
          disabled={!isLongDescription}
          onPress={() => {
            haptics.selection()
            setDescriptionOpen((prev) => !prev)
          }}
        >
          <Text
            numberOfLines={isLongDescription && !descriptionOpen ? 3 : undefined}
            style={[Typography.bodyMd, { color: colors.text.secondary }]}
          >
            {keepWords(side.description)}
          </Text>
          {isLongDescription ? (
            <Text style={[Typography.titleSm, styles.more, { color: colors.text.muted }]}>
              {descriptionOpen ? '접기' : '더 보기'}
            </Text>
          ) : null}
        </Pressable>
      ) : null}

      {countries.length > 0 ? (
        <View style={dividerStyle}>
          {countries.map((country, countryIndex) => (
            <CountryRow
              key={`${country.id}-${countryIndex}`}
              country={country}
              color={color}
            />
          ))}
        </View>
      ) : null}

      {persons.length > 0 ? (
        <View style={dividerStyle}>
          {persons.map((entry) => (
            <PersonRow key={entry.id || entry.personId} entry={entry} />
          ))}
        </View>
      ) : null}

      {units.length > 0 ? (
        <View style={[dividerStyle, styles.unitGroup]}>
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            부대 {units.length}
          </Text>
          {units.map((sideUnit) => (
            <View key={sideUnit.id}>
              <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                {sideUnit.unit.name}
                {sideUnit.commander ? (
                  <Text style={{ color: colors.text.muted, fontWeight: '400' }}>
                    {'  '}
                    {sideUnit.commander.name}
                  </Text>
                ) : null}
              </Text>
              {sideUnit.metrics.length > 0 ? (
                <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                  {sideUnit.metrics
                    .map(
                      (metric) =>
                        `${metric.metricName} ${metric.approx ? '약 ' : ''}${metric.value?.toLocaleString() ?? ''}${metric.unit ?? ''}`,
                    )
                    .join(' · ')}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {strategyRows.length > 0 ? (
        <View style={dividerStyle}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: strategyOpen }}
            onPress={() => {
              haptics.selection()
              setStrategyOpen((prev) => !prev)
            }}
            style={styles.strategyToggle}
          >
            <Text
              style={[Typography.titleMd, styles.title, { color: colors.text.primary }]}
            >
              목표와 전략
            </Text>
            <Ionicons
              name={strategyOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.text.muted}
            />
          </Pressable>
          {strategyOpen
            ? strategyRows.map((row) => (
                <View key={row.label} style={styles.strategyRow}>
                  <Text
                    style={[
                      Typography.titleSm,
                      styles.strategyLabel,
                      { color: colors.text.muted },
                    ]}
                  >
                    {row.label}
                  </Text>
                  <Text
                    style={[
                      Typography.bodyMd,
                      styles.strategyText,
                      { color: colors.text.secondary },
                    ]}
                  >
                    {keepWords(row.text ?? '')}
                  </Text>
                </View>
              ))
            : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 5,
  },
  title: {
    flex: 1,
    fontWeight: '700',
  },
  outcome: {
    lineHeight: 22,
  },
  more: {
    paddingTop: 4,
  },
  group: {
    borderTopWidth: 1,
    paddingTop: 6,
  },
  unitGroup: {
    paddingTop: 12,
    gap: 7,
  },
  strategyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
  },
  strategyRow: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 8,
  },
  strategyLabel: {
    width: 30,
    lineHeight: 20,
  },
  strategyText: {
    flex: 1,
  },
})
