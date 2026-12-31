import React from 'react'
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import type { ContemporaryLeaderCandidate, PersonSearchItem } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb, EmptyState, SearchBar } from '@/src/shared/ui/primitives'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { SheetButton } from './form-fields'
import type { PersonParticipantDraft } from './form-draft.types'

interface PersonOption {
  key: string
  draft: PersonParticipantDraft
  caption: string
}

/** 얼굴을 보고 고르는 인물 창 — 찾기 전에는 그때 자리에 있던 지도자부터 보여 준다 */
export function PersonPicker({
  visible,
  query,
  onQuery,
  persons,
  leaders,
  loading,
  hasEventYear,
  pickedIds,
  onToggle,
  onClose,
}: {
  visible: boolean
  query: string
  onQuery: (next: string) => void
  persons: PersonSearchItem[]
  leaders: ContemporaryLeaderCandidate[]
  loading: boolean
  hasEventYear: boolean
  pickedIds: Set<string>
  onToggle: (draft: PersonParticipantDraft) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const isSearching = query.trim().length > 0
  const showLeaders = !isSearching && leaders.length > 0

  const options: PersonOption[] = showLeaders
    ? leaders.map((leader) => ({
        key: `${leader.personId}-${leader.title}`,
        caption: leader.title,
        draft: {
          personId: leader.personId,
          name: leader.personName,
          imageUrl: leader.profileImageUrl,
          role: leader.suggestedRole || leader.title,
          note: '',
          countryId: leader.countryId,
          historicalCountryId: leader.historicalCountryId,
        },
      }))
    : persons.map((person) => ({
        key: person.id,
        // 검색 결과에는 생몰년이 안 실릴 수 있다 — 그때 '미상'이라고 하면 거짓이 된다
        caption:
          person.birthYear || person.deathYear
            ? formatPersonLifespan(person)
            : (person.originalName ?? ''),
        draft: {
          personId: person.id,
          name: formatPersonDisplayName(person),
          imageUrl: person.profileImageUrl,
          role: '',
          note: '',
        },
      }))

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.root, { backgroundColor: colors.bg.canvas }]}
      >
        <View style={styles.head}>
          <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
            누가 있었나요?
          </Text>
          <SearchBar
            value={query}
            onChangeText={onQuery}
            placeholder="인물 이름"
            autoFocus={false}
          />
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {isSearching
              ? '찾은 인물'
              : showLeaders
                ? '그때 자리에 있던 지도자'
                : ''}
          </Text>
        </View>
        <FlatList
          data={options}
          keyExtractor={(option) => option.key}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          extraData={pickedIds}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={colors.brand.primary} style={styles.loading} />
            ) : (
              <EmptyState
                ionicon="person-outline"
                title={isSearching ? '찾는 인물이 없어요' : '이름으로 찾아보세요'}
                description={
                  isSearching
                    ? '다른 이름으로 찾아보세요.'
                    : hasEventYear
                      ? '고른 나라에 그때 지도자 기록이 있으면 여기에 먼저 보여요.'
                      : '언제 일인지 적으면 그때 지도자를 먼저 보여 줘요.'
                }
              />
            )
          }
          renderItem={({ item: option }) => {
            const picked = pickedIds.has(option.draft.personId)
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: picked }}
                accessibilityLabel={option.draft.name}
                onPress={() => {
                  haptics.selection()
                  onToggle(option.draft)
                }}
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
              >
                <AvatarThumb
                  uri={option.draft.imageUrl}
                  name={option.draft.name}
                  size={48}
                />
                <View style={styles.body}>
                  <Text style={[styles.name, { color: colors.text.primary }]}>
                    {option.draft.name}
                  </Text>
                  {option.caption ? (
                    <Text
                      numberOfLines={1}
                      style={[Typography.bodySm, { color: colors.text.muted }]}
                    >
                      {option.caption}
                    </Text>
                  ) : null}
                </View>
                <Ionicons
                  name={picked ? 'checkmark-circle' : 'add-circle-outline'}
                  size={26}
                  color={picked ? colors.brand.primary : colors.border.strong}
                />
              </Pressable>
            )
          }}
        />
        <View style={styles.foot}>
          <SheetButton
            label={pickedIds.size > 0 ? `${pickedIds.size}명 고름 · 완료` : '닫기'}
            tone={pickedIds.size > 0 ? 'primary' : 'quiet'}
            onPress={onClose}
          />
        </View>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: Space.lg, paddingTop: 20, gap: 12 },
  list: { paddingHorizontal: Space.lg, paddingVertical: 6 },
  loading: { marginTop: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
  },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  foot: { paddingHorizontal: Space.lg, paddingVertical: 10 },
})
