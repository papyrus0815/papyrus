import React from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import {
  ChoiceChip,
  FieldLabel,
  LineField,
  SheetButton,
} from '@/src/shared/ui/form-fields'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import type { PersonDraft } from './person-draft'

const ORDER_OPTIONS = [
  { key: null, label: '나라에 맞춰' },
  { key: 'korean', label: '성 먼저' },
  { key: 'western', label: '이름 먼저' },
] as const

const GENDER_OPTIONS = [
  { key: 'MALE', label: '남성' },
  { key: 'FEMALE', label: '여성' },
  { key: null, label: '모름' },
] as const

const PORTRAIT_SIZE = 84

/** 얼굴과 이름 — 적는 대로 위쪽에 실제로 보일 이름이 나타난다 */
export function NameCard({
  draft,
  displayName,
  caption,
  aiFilled,
  uploading,
  quickFill,
  onPatch,
  onPhoto,
}: {
  draft: PersonDraft
  displayName: string
  caption: string
  aiFilled: ReadonlySet<string>
  uploading: boolean
  /** 이름만 적혀 있을 때 — 나머지를 AI에게 맡기는 단추 */
  quickFill?: { loading: boolean; onPress: () => void }
  onPatch: (partial: Partial<PersonDraft>) => void
  onPhoto: () => void
}) {
  const { colors } = useTheme()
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
      <View style={styles.identity}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={draft.profileImageUrl ? '사진 바꾸기' : '사진 고르기'}
          disabled={uploading}
          onPress={onPhoto}
        >
          <AvatarThumb
            uri={draft.profileImageUrl}
            name={displayName}
            size={PORTRAIT_SIZE}
            icon={displayName ? undefined : 'person-outline'}
          />
          <View
            style={[
              styles.camera,
              {
                backgroundColor: colors.brand.primary,
                borderColor: colors.bg.elevated,
              },
            ]}
          >
            {uploading ? (
              <ActivityIndicator size="small" color={colors.brand.onPrimary} />
            ) : (
              <Ionicons name="camera" size={14} color={colors.brand.onPrimary} />
            )}
          </View>
        </Pressable>
        <View style={styles.identityText}>
          <Text
            numberOfLines={2}
            style={[
              styles.displayName,
              { color: displayName ? colors.text.primary : colors.text.muted },
            ]}
          >
            {displayName ? keepWords(displayName) : '누구인가요?'}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {caption}
          </Text>
        </View>
      </View>

      <View>
        <View style={styles.columns}>
          <View style={styles.surname}>
            <LineField
              first
              label="성"
              aiFilled={aiFilled.has('이름')}
              value={draft.surname}
              onChangeText={(surname) => onPatch({ surname })}
              placeholder="이"
            />
          </View>
          <View style={styles.givenName}>
            <LineField
              first
              label="이름"
              aiFilled={aiFilled.has('이름')}
              value={draft.name}
              onChangeText={(name) => onPatch({ name })}
              placeholder="순신"
            />
          </View>
        </View>
        <LineField
          label="중간 이름"
          value={draft.middleName}
          onChangeText={(middleName) => onPatch({ middleName })}
          placeholder="서양 이름에 있을 때만"
        />
        <LineField
          label="원어 이름"
          aiFilled={aiFilled.has('원어 이름')}
          value={draft.originalName}
          onChangeText={(originalName) => onPatch({ originalName })}
          placeholder="예: 李舜臣"
        />
      </View>

      {quickFill ? (
        <SheetButton
          tone="quiet"
          loading={quickFill.loading}
          label={quickFill.loading ? '찾아보는 중' : 'AI로 나머지 채우기'}
          onPress={quickFill.onPress}
        />
      ) : null}

      <View style={styles.choice}>
        <FieldLabel label="성별" aiFilled={aiFilled.has('성별')} />
        <View style={styles.chips}>
          {GENDER_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.label}
              label={option.label}
              selected={draft.gender === option.key}
              onPress={() => onPatch({ gender: option.key })}
            />
          ))}
        </View>
      </View>
      <View style={styles.choice}>
        <FieldLabel label="이름 쓰는 순서" />
        <View style={styles.chips}>
          {ORDER_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.label}
              label={option.label}
              selected={draft.nameDisplayOrder === option.key}
              onPress={() => onPatch({ nameDisplayOrder: option.key })}
            />
          ))}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg,
    gap: 16,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identityText: { flex: 1, gap: 3 },
  displayName: { fontSize: 23, lineHeight: 30, fontWeight: '800' },
  camera: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  columns: { flexDirection: 'row', gap: 16 },
  surname: { flex: 2 },
  givenName: { flex: 3 },
  choice: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
