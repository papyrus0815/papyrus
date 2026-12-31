import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { BrandMark, Typography } from '@/src/shared/theme/tokens'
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
          color: filled ? colors.brand.onTone : colors.text.secondary,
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
  const death = entry.deathAtEvent
  const isEventCausedDeath = Boolean(death && death.violent !== false)
  const deathCauseText = death?.cause?.trim() || null
  const showDeathCause = Boolean(
    isEventCausedDeath &&
      deathCauseText &&
      !(entry.role && entry.role.includes(deathCauseText)) &&
      !(entry.note && entry.note.includes(deathCauseText)),
  )

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        nav.toPersonDetail(entry.personId)
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.avatarWrap}>
        <View style={isEventCausedDeath ? styles.memorialAvatarDim : undefined}>
          <AvatarThumb
            uri={entry.person?.profileImageUrl}
            name={displayName}
            size={36}
          />
        </View>
        {isEventCausedDeath ? (
          <View
            style={[
              styles.memorialCorner,
              {
                backgroundColor: BrandMark.background,
                borderColor: colors.bg.canvas,
              },
            ]}
          >
            <Ionicons name="flower-outline" size={9.5} color="#FAFAFA" />
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <View style={styles.nameLine}>
          <Text style={[styles.name, { color: colors.text.primary }]}>
            {displayName}
          </Text>
          {death ? (
            <View
              style={[
                styles.deathPill,
                isEventCausedDeath
                  ? {
                      backgroundColor: colors.bg.subtle,
                      borderColor: colors.border.strong,
                      borderWidth: 1,
                    }
                  : {
                      backgroundColor: colors.bg.subtle,
                      borderColor: 'transparent',
                      borderWidth: 1,
                    },
              ]}
            >
              {isEventCausedDeath ? (
                <Ionicons
                  name="flower-outline"
                  size={10.5}
                  color={colors.text.primary}
                />
              ) : null}
              <Text
                style={[
                  styles.deathPillText,
                  {
                    color: isEventCausedDeath
                      ? colors.text.primary
                      : colors.text.muted,
                  },
                ]}
              >
                {!isEventCausedDeath ? '기간 중 ' : ''}
                {death.label}
                {death.dateLabel ? ` · ${death.dateLabel}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
        {entry.role ? (
          <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
            {keepWords(entry.role)}
          </Text>
        ) : null}
        {showDeathCause ? (
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {keepWords(`사인 · ${deathCauseText}`)}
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
  avatarWrap: {
    position: 'relative',
  },
  memorialAvatarDim: {
    opacity: 0.76,
  },
  memorialCorner: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minHeight: 36,
    justifyContent: 'center',
    gap: 2,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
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
  deathPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  deathPillText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
})
