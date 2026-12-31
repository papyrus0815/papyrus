import React, { useMemo, useState } from 'react'
import {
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
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { DashedSlot } from './form-fields'
import { AvatarThumb, EmptyState, SearchBar } from './primitives'

export interface PickerOption {
  id: string
  label: string
  subtitle?: string | null
  emoji?: string | null
  imageUrl?: string | null
  badge?: string | null
  /** 사진 대신 앞에 세울 그림 */
  leading?: React.ReactNode
}

export function EntityPickerModal({
  visible,
  title,
  options,
  selectedId,
  onSelect,
  onClose,
  allowClear = true,
  searchQuery: externalQuery,
  onSearchQueryChange,
  placeholder = '이름으로 검색...',
  emptyTitle = '검색 결과가 없어요',
  emptyDescription = '다른 검색어를 입력해 보세요.',
  onCreate,
}: {
  visible: boolean
  title: string
  options: PickerOption[]
  selectedId?: string | null
  onSelect: (option: PickerOption | null) => void
  onClose: () => void
  allowClear?: boolean
  searchQuery?: string
  onSearchQueryChange?: (q: string) => void
  placeholder?: string
  emptyTitle?: string
  emptyDescription?: string
  /** 찾는 이름이 목록에 없을 때 그 이름으로 새로 올린다 */
  onCreate?: (name: string) => void
}) {
  const { colors } = useTheme()
  const [internalQuery, setInternalQuery] = useState('')

  const query = externalQuery !== undefined ? externalQuery : internalQuery
  const setQuery = onSearchQueryChange ?? setInternalQuery

  const filtered = useMemo(() => {
    if (onSearchQueryChange) return options
    const q = query.trim().toLowerCase()
    if (!q) return options
    // '총리'를 찾으면 '부총리'보다 앞에 온다
    const closeness = (label: string) => {
      const name = label.toLowerCase()
      if (name === q) return 0
      return name.startsWith(q) ? 1 : 2
    }
    return options
      .filter(
        (option) =>
          option.label.toLowerCase().includes(q) ||
          option.subtitle?.toLowerCase().includes(q),
      )
      .sort((left, right) => closeness(left.label) - closeness(right.label))
  }, [options, query, onSearchQueryChange])

  const typedName = query.trim()
  const canCreate =
    Boolean(onCreate && typedName) &&
    !options.some((option) => option.label.trim() === typedName)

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
        <KeyboardRoom>
          <View
            style={[
              styles.header,
              { borderBottomColor: colors.border.hairline },
            ]}
          >
            <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
              {title}
            </Text>
            <View style={styles.headerActions}>
              {allowClear && selectedId ? (
                <Pressable
                  onPress={() => {
                    haptics.selection()
                    onSelect(null)
                    onClose()
                  }}
                  style={[
                    styles.clearBtn,
                    { backgroundColor: colors.status.dangerSoft },
                  ]}
                >
                  <Text style={[Typography.caption, { color: colors.status.danger }]}>
                    선택 해제
                  </Text>
                </Pressable>
              ) : null}
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={24} color={colors.text.primary} />
              </Pressable>
            </View>
          </View>

          <View style={styles.searchWrap}>
            <SearchBar
              value={query}
              onChangeText={setQuery}
              placeholder={placeholder}
              autoFocus={false}
            />
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              canCreate ? null : (
                <EmptyState title={emptyTitle} description={emptyDescription} />
              )
            }
            ListFooterComponent={
              canCreate ? (
                <DashedSlot
                  icon="add"
                  label={`‘${typedName}’ 새로 올리기`}
                  hint="목록에 없으면 이 이름으로 만들어요"
                  onPress={() => {
                    onCreate?.(typedName)
                    onClose()
                  }}
                />
              ) : null
            }
            renderItem={({ item }) => {
              const isSelected = item.id === selectedId
              return (
                <Pressable
                  onPress={() => {
                    haptics.selection()
                    onSelect(item)
                    onClose()
                  }}
                  style={({ pressed }) => [
                    styles.optionRow,
                    {
                      backgroundColor: isSelected
                        ? colors.brand.primarySoft
                        : colors.bg.card,
                      borderColor: isSelected
                        ? colors.brand.primaryBorder
                        : colors.border.hairline,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  {item.leading ?? (
                    <AvatarThumb
                      uri={item.imageUrl}
                      emoji={item.emoji}
                      name={item.label}
                      size={38}
                    />
                  )}
                  <View style={styles.optionTextWrap}>
                    <Text
                      numberOfLines={1}
                      style={[Typography.titleSm, { color: colors.text.primary }]}
                    >
                      {item.label}
                    </Text>
                    {item.subtitle ? (
                      <Text
                        numberOfLines={1}
                        style={[Typography.caption, { color: colors.text.muted }]}
                      >
                        {item.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  {item.badge ? (
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                        {item.badge}
                      </Text>
                    </View>
                  ) : null}
                  {isSelected ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={colors.brand.primary}
                    />
                  ) : null}
                </Pressable>
              )
            }}
          />
        </KeyboardRoom>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  searchWrap: {
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  listContent: {
    paddingHorizontal: Space.lg,
    paddingBottom: 32,
    gap: Space.xs,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
})
