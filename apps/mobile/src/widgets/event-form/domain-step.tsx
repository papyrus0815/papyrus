import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { EventDomainMark } from '@/src/entities/event/event-card'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EVENT_DOMAINS,
  EVENT_DOMAIN_ORDER,
  EVENT_TYPE_LABELS,
  type EventDomainKey,
  Radii,
  Typography,
  getDomainBarColor,
} from '@/src/shared/theme/tokens'
import { ChoiceChip } from '@/src/shared/ui/form-fields'

/** 무슨 일이었는지 그림으로 고르는 첫 단계 */
export function DomainStep({
  domain,
  eventType,
  typeKeys,
  showAllTypes,
  onDomain,
  onType,
  onToggleAllTypes,
}: {
  domain: EventDomainKey
  eventType: string | null
  typeKeys: string[]
  showAllTypes: boolean
  onDomain: (next: EventDomainKey) => void
  onType: (next: string | null) => void
  onToggleAllTypes: () => void
}) {
  const { colors, scheme } = useTheme()
  return (
    <View style={styles.root}>
      <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
        어떤 사건인가요?
      </Text>
      <View style={styles.grid}>
        {EVENT_DOMAIN_ORDER.map((domainKey) => {
          const selected = domainKey === domain
          return (
            <Pressable
              key={domainKey}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                haptics.selection()
                onDomain(domainKey)
              }}
              style={[
                styles.card,
                {
                  backgroundColor: colors.bg.elevated,
                  borderColor: selected
                    ? getDomainBarColor(domainKey, scheme)
                    : colors.border.default,
                },
              ]}
            >
              <EventDomainMark domain={domainKey} size={44} />
              <Text
                style={[
                  Typography.titleMd,
                  {
                    color: selected ? colors.text.primary : colors.text.secondary,
                    fontWeight: '700',
                  },
                ]}
              >
                {EVENT_DOMAINS[domainKey].label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.typeHead}>
        <View style={styles.flex}>
          <Text style={[Typography.titleLg, styles.bold, { color: colors.text.primary }]}>
            {showAllTypes ? '모든 종류' : `${EVENT_DOMAINS[domain].label} 사건의 종류`}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {EVENT_DOMAINS[domain].tagline}
          </Text>
        </View>
        <Pressable onPress={onToggleAllTypes} hitSlop={10} accessibilityRole="button">
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
            {showAllTypes ? '추천만' : '모두 보기'}
          </Text>
        </Pressable>
      </View>
      <View style={styles.chips}>
        {typeKeys.map((typeKey) => (
          <ChoiceChip
            key={typeKey}
            label={EVENT_TYPE_LABELS[typeKey] ?? typeKey}
            selected={eventType === typeKey}
            onPress={() => onType(eventType === typeKey ? null : typeKey)}
          />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: 16 },
  flex: { flex: 1, gap: 2 },
  bold: { fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: {
    width: '30%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
  },
  typeHead: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
