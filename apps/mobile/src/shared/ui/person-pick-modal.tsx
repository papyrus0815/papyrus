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
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { DashedSlot, SheetButton } from './form-fields'
import { AvatarThumb, EmptyState, SearchBar } from './primitives'

export interface PersonPickOption {
  key: string
  personId: string
  name: string
  imageUrl?: string | null
  caption?: string
}

/** 얼굴을 보고 고르는 인물 창 */
export function PersonPickModal<Option extends PersonPickOption>({
  visible,
  title,
  query,
  onQuery,
  heading,
  options,
  pickedIds,
  loading,
  emptyHint,
  doneLabel,
  onPick,
  onCreate,
  onClose,
}: {
  visible: boolean
  title: string
  query: string
  onQuery: (next: string) => void
  /** 목록 위에 무엇을 늘어놓았는지 */
  heading: string
  options: Option[]
  pickedIds: ReadonlySet<string>
  loading: boolean
  /** 아직 찾기 전인데 보여 줄 것이 없을 때 */
  emptyHint: string
  /** 여럿을 고르는 창에서 고른 수를 알리는 글. 없으면 '닫기' */
  doneLabel?: string
  onPick: (option: Option) => void
  /** 찾는 이름이 없을 때 그 이름으로 새로 올린다 */
  onCreate?: (name: string) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const typedName = query.trim()
  const isSearching = typedName.length > 0
  const canCreate =
    Boolean(onCreate) &&
    isSearching &&
    !loading &&
    !options.some((option) => option.name === typedName)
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
            {title}
          </Text>
          <SearchBar
            value={query}
            onChangeText={onQuery}
            placeholder="인물 이름"
            autoFocus={false}
          />
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {isSearching ? '찾은 인물' : heading}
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
              <ActivityIndicator
                color={colors.brand.primary}
                style={styles.loading}
              />
            ) : canCreate ? null : (
              <EmptyState
                title={isSearching ? '찾는 인물이 없어요' : '이름으로 찾아보세요'}
                description={
                  isSearching ? '다른 이름으로 찾아보세요.' : emptyHint
                }
              />
            )
          }
          ListFooterComponent={
            canCreate ? (
              <View style={styles.create}>
                <DashedSlot
                  icon="person-add-outline"
                  label={`‘${typedName}’ 새로 올리기`}
                  hint="목록에 없으면 이 이름으로 만들어요"
                  onPress={() => onCreate?.(typedName)}
                />
              </View>
            ) : null
          }
          renderItem={({ item: option }) => {
            const picked = pickedIds.has(option.personId)
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: picked }}
                accessibilityLabel={option.name}
                onPress={() => {
                  haptics.selection()
                  onPick(option)
                }}
                style={({ pressed }) => [
                  styles.row,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <AvatarThumb uri={option.imageUrl} name={option.name} size={48} />
                <View style={styles.body}>
                  <Text style={[styles.name, { color: colors.text.primary }]}>
                    {option.name}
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
            label={doneLabel ?? '닫기'}
            tone={doneLabel ? 'primary' : 'quiet'}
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
  create: { paddingVertical: 8 },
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
