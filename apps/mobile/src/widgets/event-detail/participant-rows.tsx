import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Typography } from '@/src/shared/theme/tokens'
import {
  COUNTRY_ROLE_LABELS,
  type CountryEntry,
  type PersonEntry,
} from './participants.lib'

/** 국기가 없으면 진영 색 동그라미에 나라 첫 글자 */
export function CountryMark({
  country,
  color,
  size = 36,
}: {
  country: Pick<CountryEntry, 'name' | 'emoji'>
  color?: string
  size?: number
}) {
  const { colors } = useTheme()
  const filled = !country.emoji && Boolean(color)
  return (
    <View
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: filled ? color : colors.bg.subtle,
        },
      ]}
    >
      <Text
        style={{
          fontSize: country.emoji ? size * 0.52 : size * 0.4,
          fontWeight: '700',
          color: filled ? colors.brand.onPrimary : colors.text.secondary,
        }}
      >
        {country.emoji || country.name.trim().slice(0, 1)}
      </Text>
    </View>
  )
}

export function CountryRow({
  country,
  color,
}: {
  country: CountryEntry
  color?: string
}) {
  const { colors } = useTheme()
  const roleLabel =
    country.role && country.role !== 'PARTICIPANT'
      ? (COUNTRY_ROLE_LABELS[country.role] ?? country.role)
      : null
  const reasons = [
    country.joinReason ? `가담 · ${country.joinReason}` : null,
    country.withdrawReason ? `이탈 · ${country.withdrawReason}` : null,
  ].filter((reason): reason is string => Boolean(reason))

  return (
    <Pressable
      disabled={!country.id}
      onPress={() => {
        haptics.light()
        if (country.isHistorical) nav.toHistoricalCountryDetail(country.id)
        else nav.toCountryDetail(country.id)
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <CountryMark country={country} color={color} />
      <View style={styles.body}>
        <Text style={[styles.name, { color: colors.text.primary }]}>
          {keepWords(country.name)}
          {roleLabel ? (
            <Text style={[styles.role, { color: colors.text.muted }]}>
              {'  '}
              {roleLabel}
            </Text>
          ) : null}
        </Text>
        {country.roleDescription ? (
          <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
            {keepWords(country.roleDescription)}
          </Text>
        ) : null}
        {reasons.map((reason) => (
          <Text
            key={reason}
            style={[Typography.bodySm, { color: colors.text.muted }]}
          >
            {keepWords(reason)}
          </Text>
        ))}
        {country.existenceWarning ? (
          <Text style={[Typography.bodySm, { color: colors.status.warning }]}>
            {country.existenceWarning}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

export function PersonRow({ entry }: { entry: PersonEntry }) {
  const { colors } = useTheme()
  const displayName = entry.person
    ? formatPersonDisplayName(entry.person)
    : '인물'
  const offices = (entry.officesAtEvent ?? []).filter(
    (office) => office !== entry.role,
  )

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toPersonDetail(entry.personId)
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <AvatarThumb
        uri={entry.person?.profileImageUrl}
        name={displayName}
        size={36}
      />
      <View style={styles.body}>
        <Text style={[styles.name, { color: colors.text.primary }]}>
          {displayName}
          {entry.deathAtEvent ? (
            <Text style={[styles.role, { color: colors.text.danger }]}>
              {'  '}
              {entry.deathAtEvent.label}
            </Text>
          ) : null}
        </Text>
        {entry.role ? (
          <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
            {keepWords(entry.role)}
          </Text>
        ) : null}
        {offices.length > 0 ? (
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords(`당시 ${offices.join(', ')}`)}
          </Text>
        ) : null}
        {entry.note ? (
          <Text
            numberOfLines={3}
            style={[Typography.bodySm, { color: colors.text.muted }]}
          >
            {keepWords(entry.note)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 8,
  },
  body: {
    flex: 1,
    minHeight: 36,
    justifyContent: 'center',
    gap: 1,
  },
  name: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  role: {
    fontSize: 12,
    fontWeight: '500',
  },
})
