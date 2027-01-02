import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { DynastyDetail, Person } from '@/src/shared/api/types'
import { formatEraSpan, formatPersonLifespan, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { DashedSlot } from '@/src/shared/ui/form-fields'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { SideScroll } from '@/src/shared/ui/side-scroll'
import { SpanRows } from '@/src/shared/ui/span-rows'
import { StorySheet } from '@/src/widgets/event-detail/story-part'
import type { SavedRule } from './dynasty-sheets'

const FACES = 12

/** 다스린 나라를 시간 막대로 견준다 */
export function RuleSection({
  rules,
  onAdd,
  onPick,
}: {
  rules: readonly SavedRule[]
  onAdd: () => void
  onPick: (rule: SavedRule) => void
}) {
  if (rules.length === 0)
    return (
      <DashedSlot
        card
        icon="flag-outline"
        label="다스린 나라 적기"
        hint="어느 나라를 언제부터 언제까지 다스렸는지"
        onPress={onAdd}
      />
    )
  return (
    <DetailSection
      icon="flag-outline"
      title="다스린 나라"
      count={rules.length}
      rightAction={<SectionAddButton label="다스린 나라 추가" onPress={onAdd} />}
    >
      <SpanRows
        rows={rules.map((rule) => ({
          key: rule.id,
          title: rule.nation.name,
          meta: formatEraSpan(rule) ?? '언제인지 몰라요',
          detail: rule.startReason ?? rule.notes,
          leading: <AvatarThumb name={rule.nation.name} size={44} rounded={false} />,
          start: toSignedYear(rule.startEra, rule.startYear),
          end: toSignedYear(rule.endEra, rule.endYear),
          onPress: () => onPick(rule),
        }))}
      />
    </DetailSection>
  )
}

/** 가문 사람들의 얼굴 — 사진이 있는 사람부터, 태어난 차례로 */
function Faces({ persons, onOpenAll }: { persons: readonly Person[]; onOpenAll: () => void }) {
  const { colors } = useTheme()
  const birthOf = (person: Person) =>
    toSignedYear(person.birthEra, person.birthYear) ?? Number.MAX_SAFE_INTEGER
  const shown = [...persons]
    .sort(
      (left, right) =>
        Number(Boolean(right.profileImageUrl)) - Number(Boolean(left.profileImageUrl)) ||
        birthOf(left) - birthOf(right),
    )
    .slice(0, FACES)
    .sort((left, right) => birthOf(left) - birthOf(right))
  return (
    <DetailSection icon="people-outline" title="가문 사람들" count={persons.length}>
      <SideScroll contentContainerStyle={styles.faces}>
        {shown.map((person) => {
          const name = formatPersonDisplayName(person)
          return (
            <Pressable
              key={person.id}
              accessibilityRole="button"
              accessibilityLabel={name}
              onPress={() => {
                haptics.light()
                nav.toPersonDetail(person.id)
              }}
              style={({ pressed }) => [styles.face, { opacity: pressed ? 0.5 : 1 }]}
            >
              <AvatarThumb uri={person.profileImageUrl} name={name} size={60} />
              <Text
                numberOfLines={2}
                style={[Typography.caption, styles.faceName, { color: colors.text.primary }]}
              >
                {keepWords(person.regnalName || name)}
              </Text>
              {person.birthYear || person.deathYear ? (
                <Text
                  numberOfLines={1}
                  style={[Typography.micro, { color: colors.text.muted }]}
                >
                  {formatPersonLifespan(person)}
                </Text>
              ) : null}
            </Pressable>
          )
        })}
      </SideScroll>
      {persons.length > shown.length ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            haptics.selection()
            onOpenAll()
          }}
          style={({ pressed }) => [styles.all, { opacity: pressed ? 0.5 : 1 }]}
        >
          <Text style={[Typography.titleSm, { color: colors.text.secondary }]}>
            {persons.length}명 모두 보기
          </Text>
        </Pressable>
      ) : null}
    </DetailSection>
  )
}

/** 가문 상세의 첫 화면 — 얼마나 이어졌고 어디를 다스렸고 누가 있었는지 */
export function DynastyDashboard({
  dynasty,
  rules,
  persons,
  onOpenTab,
  onEdit,
  onAddRule,
  onPickRule,
}: {
  dynasty: DynastyDetail
  rules: readonly SavedRule[]
  persons: readonly Person[]
  onOpenTab: (tab: 'rules' | 'members') => void
  onEdit: () => void
  onAddRule: () => void
  onPickRule: (rule: SavedRule) => void
}) {
  const { colors } = useTheme()
  const start = toSignedYear(dynasty.startEra, dynasty.startYear)
  const end = toSignedYear(dynasty.endEra, dynasty.endYear)
  const nationCount = new Set(rules.map((rule) => rule.nation.id)).size
  const counts = [
    ...(start !== null && end !== null
      ? [{ label: '이어진 해', text: `${(end - start).toLocaleString()}년`, onPress: undefined }]
      : []),
    { label: '다스린 나라', text: String(nationCount), onPress: () => onOpenTab('rules') },
    { label: '인물', text: String(dynasty.memberCount), onPress: () => onOpenTab('members') },
  ]
  const parts = [
    { key: 'start', title: '어떻게 시작했나', content: dynasty.startReason },
    { key: 'description', title: '어떤 가문인가', content: dynasty.description },
    { key: 'end', title: '어떻게 끊겼나', content: dynasty.endReason },
  ].filter((part) => part.content)
  return (
    <>
      <View style={styles.counts}>
        {counts.map(({ label, text, onPress }) => (
          <Pressable
            key={label}
            disabled={!onPress}
            accessibilityRole={onPress ? 'button' : undefined}
            accessibilityLabel={`${label} ${text}`}
            onPress={() => {
              haptics.selection()
              onPress?.()
            }}
            style={({ pressed }) => [
              styles.count,
              {
                borderColor: colors.border.default,
                backgroundColor: pressed ? colors.bg.subtle : colors.bg.elevated,
              },
            ]}
          >
            <Text style={[styles.countText, { color: colors.text.primary }]}>{text}</Text>
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {persons.length > 0 ? (
        <Faces persons={persons} onOpenAll={() => onOpenTab('members')} />
      ) : null}
      <RuleSection rules={rules} onAdd={onAddRule} onPick={onPickRule} />
      {parts.length > 0 ? (
        <StorySheet parts={parts} />
      ) : (
        <DashedSlot
          card
          icon="create-outline"
          label="가문 이야기 적기"
          hint="어떻게 시작해 무엇을 이루었는지"
          onPress={onEdit}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', gap: 8 },
  count: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radii.lg,
    borderWidth: 1,
  },
  countText: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  faces: { gap: Space.sm },
  face: { width: 80, alignItems: 'center', gap: 4 },
  faceName: { textAlign: 'center', fontWeight: '600' },
  all: { alignItems: 'center' },
})
