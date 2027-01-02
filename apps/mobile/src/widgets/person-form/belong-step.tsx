import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import type { Dynasty, Person } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip, EmptySlot } from '@/src/shared/ui/form-fields'
import { StepQuestion } from '@/src/shared/ui/form-step-header'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import type { ParentDraft, PersonDraft } from './person-draft'

export type ParentRole = 'father' | 'mother'

export interface NationView {
  name: string
  emoji: string | null
  caption?: string | null
}

/** 어느 나라, 어느 집안의 누구인지 */
export function BelongStep({
  draft,
  nation,
  dynasty,
  fatherDynasty,
  personById,
  onPatch,
  onPickNation,
  onPickDynasty,
  onPickParent,
}: {
  draft: PersonDraft
  nation: NationView | null
  dynasty?: Dynasty
  /** 가문이 비어 있을 때 권할 아버지의 가문 */
  fatherDynasty?: Dynasty
  personById: ReadonlyMap<string, Person>
  onPatch: (partial: Partial<PersonDraft>) => void
  onPickNation: () => void
  onPickDynasty: () => void
  onPickParent: (role: ParentRole) => void
}) {
  return (
    <>
      <StepQuestion>어디에 속했나요?</StepQuestion>
      {nation ? (
        <DetailSection title="나라">
          <PickedRow
            mark={<CountryMark country={nation} size={44} />}
            name={nation.name}
            caption={nation.caption}
            what="나라"
            onPress={onPickNation}
            onRemove={() => onPatch({ nation: null })}
          />
        </DetailSection>
      ) : (
        <EmptySlot
          card
          icon="flag-outline"
          label="나라"
          hint="그때 살던 나라. 옛 나라도 고를 수 있어요"
          accessibilityLabel="나라 고르기"
          onPress={onPickNation}
        />
      )}

      <DetailSection title="부모">
        <View style={styles.parents}>
          <ParentSlot
            label="아버지"
            parent={draft.father}
            person={personById.get(draft.father?.id ?? '')}
            onPress={() => onPickParent('father')}
            onRemove={() => onPatch({ father: null })}
          />
          <ParentSlot
            label="어머니"
            parent={draft.mother}
            person={personById.get(draft.mother?.id ?? '')}
            onPress={() => onPickParent('mother')}
            onRemove={() => onPatch({ mother: null })}
          />
        </View>
      </DetailSection>

      {draft.dynastyId ? (
        <DetailSection title="가문">
          <PickedRow
            mark={
              <AvatarThumb
                uri={dynasty?.crestImageUrl ?? dynasty?.thumbnailUrl}
                name={dynasty?.name ?? ''}
                icon="shield-outline"
                size={44}
              />
            }
            name={dynasty?.name ?? '고른 가문'}
            caption={dynasty?.originPlace ?? undefined}
            what="가문"
            onPress={onPickDynasty}
            onRemove={() => onPatch({ dynastyId: null })}
          />
        </DetailSection>
      ) : (
        <>
          <EmptySlot
            card
            icon="shield-outline"
            label="가문"
            hint="왕조나 이름난 집안 사람일 때"
            accessibilityLabel="가문 고르기"
            onPress={onPickDynasty}
          />
          {fatherDynasty ? (
            <View style={styles.suggestion}>
              <ChoiceChip
                label={`아버지처럼 ${fatherDynasty.name}`}
                selected={false}
                onPress={() => onPatch({ dynastyId: fatherDynasty.id })}
              />
            </View>
          ) : null}
        </>
      )}
    </>
  )
}

function PickedRow({
  mark,
  name,
  caption,
  what,
  onPress,
  onRemove,
}: {
  mark: React.ReactNode
  name: string
  caption?: string | null
  what: string
  onPress: () => void
  onRemove: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.picked}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${what} ${name}, 눌러서 바꾸기`}
        onPress={onPress}
        style={styles.pickedMain}
      >
        {mark}
        <View style={styles.flex}>
          <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
            {keepWords(name)}
          </Text>
          {caption ? (
            <Text
              numberOfLines={1}
              style={[Typography.bodySm, { color: colors.text.muted }]}
            >
              {caption}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${what} 빼기`}
        hitSlop={10}
        onPress={onRemove}
      >
        <Ionicons name="close" size={18} color={colors.text.muted} />
      </Pressable>
    </View>
  )
}

/** 비어 있을 때와 채웠을 때 크기가 같은 부모 자리 */
function ParentSlot({
  label,
  parent,
  person,
  onPress,
  onRemove,
}: {
  label: string
  parent: ParentDraft | null
  person?: Person
  onPress: () => void
  onRemove: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.flex}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          parent ? `${label} ${parent.name}, 눌러서 바꾸기` : `${label} 고르기`
        }
        onPress={onPress}
        style={({ pressed }) => [
          styles.parent,
          {
            backgroundColor: colors.bg.subtle,
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        {parent ? (
          <AvatarThumb
            uri={person?.profileImageUrl}
            name={parent.name}
            size={60}
          />
        ) : (
          <View
            style={[styles.emptyFace, { backgroundColor: colors.bg.elevated }]}
          >
            <Ionicons name="add" size={24} color={colors.text.secondary} />
          </View>
        )}
        <Text style={[Typography.caption, { color: colors.text.muted }]}>
          {label}
        </Text>
        <Text
          numberOfLines={2}
          style={[
            styles.parentName,
            { color: parent ? colors.text.primary : colors.text.muted },
          ]}
        >
          {parent ? keepWords(parent.name) : '고르기'}
        </Text>
        {parent && person ? (
          <Text
            numberOfLines={1}
            style={[styles.parentYears, { color: colors.text.muted }]}
          >
            {formatPersonLifespan(person)}
          </Text>
        ) : null}
      </Pressable>
      {parent ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} 빼기`}
          hitSlop={8}
          onPress={onRemove}
          style={styles.parentRemove}
        >
          <Ionicons name="close" size={16} color={colors.text.muted} />
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pickedMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  parents: { flexDirection: 'row', gap: 10 },
  parent: {
    // 이름이 길어도 두 칸 높이가 같게
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 160,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: Radii.lg,
  },
  parentName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
  },
  parentYears: { fontSize: 11.5, lineHeight: 15 },
  emptyFace: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  parentRemove: { position: 'absolute', top: 8, right: 8 },
  suggestion: { flexDirection: 'row' },
})
