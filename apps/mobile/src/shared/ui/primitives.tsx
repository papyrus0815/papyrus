import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { getInitials, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  formatDomainPathLabel,
  getDomainBarColor,
  getDomainVisual,
  Radii,
  Space,
  Typography,
  BrandMark,
} from '@/src/shared/theme/tokens'
import { type MarkMood, PapyrusMark } from './papyrus-mark'

/** 전역 메뉴를 여는 단추 */
export function RailTriggerButton({ onPress }: { onPress: () => void }) {
  return <HeaderIconButton icon="menu" label="메뉴 열기" onPress={onPress} />
}

/** 아래 탭 화면들의 머리 — 큰 이름은 왼쪽, 단추와 메뉴는 오른쪽 */
export function TabHeader({
  title,
  note,
  children,
  onOpenMenu,
}: {
  title: string
  /** 몇 건인지처럼 이름에 딸린 짧은 말 */
  note?: string
  children?: React.ReactNode
  onOpenMenu: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.tabHeader}>
      <View style={styles.tabHeaderTitle}>
        <Text
          accessibilityRole="header"
          style={[styles.tabTitle, { color: colors.text.primary }]}
        >
          {title}
        </Text>
        {note ? (
          <Text
            numberOfLines={1}
            style={[Typography.bodySm, styles.tabNote, { color: colors.text.muted }]}
          >
            {note}
          </Text>
        ) : null}
      </View>
      {children}
      <RailTriggerButton onPress={onOpenMenu} />
    </View>
  )
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backIcon = 'chevron-back',
  right,
}: {
  title: string
  subtitle?: string | null
  onBack?: () => void
  backIcon?: keyof typeof Ionicons.glyphMap
  right?: React.ReactNode
}) {
  const { colors } = useTheme()

  return (
    <View
      style={[
        styles.headerWrap,
        {
          backgroundColor: colors.bg.canvas,
        },
      ]}
    >
      <View style={styles.headerLeft}>
        {onBack && (
          <Pressable
            onPress={() => {
              haptics.light()
              onBack()
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            style={({ pressed }) => [
              styles.iconBtn,
              styles.backBtn,
              { opacity: pressed ? 0.4 : 1 },
            ]}
          >
            <Ionicons name={backIcon} size={25} color={colors.text.primary} />
          </Pressable>
        )}
        <View style={styles.headerTitles}>
          <Text
            numberOfLines={1}
            style={[Typography.titleLg, { color: colors.text.primary }]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[Typography.caption, { color: colors.text.muted, marginTop: 1 }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  )
}

export function HeaderIconButton({
  icon,
  onPress,
  active,
  danger,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap
  onPress: () => void
  active?: boolean
  danger?: boolean
  label: string
}) {
  const { colors } = useTheme()

  return (
    <Pressable
      onPress={() => {
        haptics.light()
        onPress()
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.iconBtn,
        { opacity: pressed ? 0.4 : 1 },
      ]}
    >
      <Ionicons
        name={icon}
        size={23}
        color={
          danger
            ? colors.status.danger
            : active
              ? colors.brand.primary
              : colors.text.primary
        }
      />
    </Pressable>
  )
}

export function DomainBadge({
  domain,
  type,
  compact = false,
}: {
  domain?: string | null
  type?: string | null
  compact?: boolean
}) {
  const { colors, scheme } = useTheme()
  const def = getDomainVisual(domain)
  const dotColor = getDomainBarColor(domain, scheme)

  return (
    <View style={[styles.domainPill, { backgroundColor: colors.bg.subtle }]}>
      <View style={[styles.domainDot, { backgroundColor: dotColor }]} />
      <Text style={[Typography.micro, { color: colors.text.secondary }]}>
        {compact ? def.label : formatDomainPathLabel(domain, type)}
      </Text>
    </View>
  )
}

export function AvatarThumb({
  uri,
  name,
  size = 44,
  rounded = true,
  emoji,
  initials,
  icon,
}: {
  uri?: string | null
  name: string
  size?: number
  rounded?: boolean
  emoji?: string | null
  /** 그림이 없을 때 보일 글자. 없으면 이름의 첫 글자 */
  initials?: string
  /** 사람·나라가 아닌 것은 글자 대신 그림을 보인다 */
  icon?: keyof typeof Ionicons.glyphMap
}) {
  const { colors } = useTheme()
  const [failed, setFailed] = useState(false)
  const resolved = resolveImageUrl(uri)
  const borderRadius = rounded ? size / 2 : Radii.sm

  if (resolved && !failed) {
    return (
      <Image
        source={{ uri: resolved }}
        style={{
          width: size,
          height: size,
          borderRadius,
          backgroundColor: colors.bg.subtle,
        }}
        contentFit="cover"
        transition={160}
        onError={() => setFailed(true)}
      />
    )
  }

  if (icon && !emoji) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius,
          backgroundColor: colors.bg.subtle,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons
          name={icon}
          size={Math.round(size * 0.44)}
          color={colors.text.secondary}
        />
      </View>
    )
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius,
        backgroundColor: colors.bg.subtle,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize: emoji ? size * 0.48 : Math.max(11, size * 0.33),
          fontWeight: '600',
          color: colors.text.secondary,
        }}
      >
        {emoji || initials || getInitials(name)}
      </Text>
    </View>
  )
}

export function SearchBar({
  value,
  onChangeText,
  placeholder = '검색어를 입력하세요…',
  onPressFilter,
  filterCount = 0,
  autoFocus = false,
  onSubmitEditing,
}: {
  value: string
  onChangeText: (text: string) => void
  placeholder?: string
  onPressFilter?: () => void
  filterCount?: number
  autoFocus?: boolean
  onSubmitEditing?: () => void
}) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)

  return (
    <View style={styles.searchRow}>
      <View
        style={[
          styles.searchBox,
          {
            backgroundColor: colors.bg.input,
            borderColor: focused ? colors.border.focus : 'transparent',
          },
        ]}
      >
        <Ionicons
          name="search"
          size={18}
          color={focused ? colors.brand.primary : colors.text.muted}
        />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.text.muted}
          autoFocus={autoFocus}
          returnKeyType="search"
          onSubmitEditing={onSubmitEditing}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text.primary }]}
        />
        {value.length > 0 ? (
          <Pressable
            onPress={() => onChangeText('')}
            hitSlop={8}
            accessibilityLabel="검색어 지우기"
          >
            <Ionicons name="close-circle" size={17} color={colors.text.muted} />
          </Pressable>
        ) : null}
      </View>

      {onPressFilter ? (
        <Pressable
          onPress={() => {
            haptics.selection()
            onPressFilter()
          }}
          accessibilityRole="button"
          accessibilityLabel="필터 열기"
          style={({ pressed }) => [
            styles.filterBtn,
            {
              backgroundColor: colors.bg.input,
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Ionicons
            name="options-outline"
            size={20}
            color={filterCount > 0 ? colors.brand.primary : colors.text.secondary}
          />
          {filterCount > 0 ? (
            <View
              style={[
                styles.filterBadge,
                { backgroundColor: colors.brand.primary },
              ]}
            >
              <Text style={[styles.filterBadgeText, { color: colors.brand.onPrimary }]}>
                {filterCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  )
}

export function LoadingState({ label = '두루마리를 펼치고 있어요' }: { label?: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.stateWrap}>
      <ActivityIndicator size="small" color={colors.brand.primary} />
      <Text style={[Typography.bodySm, { color: colors.text.muted, marginTop: Space.sm }]}>
        {label}
      </Text>
    </View>
  )
}

/** 두루마리가 상황을 알려 주는 빈 자리 — 상자 없이 여백만 */
function MascotState({
  mood,
  title,
  description,
  actionLabel,
  onAction,
}: {
  mood: MarkMood
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.mascotState}>
      <View
        style={[styles.mascotCircle, { backgroundColor: BrandMark.background }]}
      >
        <PapyrusMark size={52} mood={mood} />
      </View>
      <Text
        style={[
          Typography.titleMd,
          styles.mascotText,
          { color: colors.text.primary },
        ]}
      >
        {keepWords(title)}
      </Text>
      {description ? (
        <Text
          style={[
            Typography.bodyMd,
            styles.mascotText,
            { color: colors.text.muted },
          ]}
        >
          {keepWords(description)}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.light()
            onAction()
          }}
          style={({ pressed }) => [
            styles.mascotAction,
            {
              backgroundColor: colors.brand.primarySoft,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export function EmptyState(props: {
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}) {
  return <MascotState mood="bye" {...props} />
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown
  onRetry?: () => void
}) {
  return (
    <MascotState
      mood="sorry"
      title="기록을 가져오지 못했어요"
      description={formatErrorMessage(error)}
      actionLabel="다시 해 보기"
      onAction={onRetry}
    />
  )
}

export function FloatingCreateButton({
  label,
  onPress,
  iconOnly = false,
  hidden = false,
}: {
  label: string
  onPress: () => void
  /** 목록 글을 가리지 않도록 동그란 + 단추로만 보여 준다 */
  iconOnly?: boolean
  /** 목록을 읽어 내려가는 동안 아래로 비켜 있는다 */
  hidden?: boolean
}) {
  const { colors } = useTheme()
  const [shown] = useState(() => new Animated.Value(1))
  useEffect(() => {
    Animated.timing(shown, {
      toValue: hidden ? 0 : 1,
      duration: 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start()
  }, [hidden, shown])
  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'auto'}
      style={[
        styles.fabShadow,
        {
          opacity: shown,
          transform: [
            {
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [24, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Pressable
        onPress={() => {
          haptics.medium()
          onPress()
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => ({
          transform: [{ scale: pressed ? 0.96 : 1 }],
        })}
      >
        <View
          style={[
            styles.fab,
            { backgroundColor: colors.brand.primary },
            iconOnly && styles.fabRound,
          ]}
        >
          <Ionicons name="add" size={iconOnly ? 26 : 18} color={colors.brand.onPrimary} />
          {iconOnly ? null : (
            <Text
              style={[Typography.titleSm, { color: colors.brand.onPrimary, fontWeight: '700' }]}
            >
              {label}
            </Text>
          )}
        </View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  mascotState: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: Space.xl,
  },
  mascotCircle: {
    width: 68,
    height: 68,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  mascotText: { textAlign: 'center', maxWidth: 290 },
  mascotAction: {
    marginTop: 10,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 52,
    paddingLeft: Space.lg,
    paddingRight: Space.sm,
  },
  tabHeaderTitle: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  tabTitle: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6 },
  tabNote: { flexShrink: 1, fontVariant: ['tabular-nums'] },
  headerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: 6,
    gap: Space.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: Space.sm,
  },
  headerTitles: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginRight: -8,
  },
  backBtn: { marginLeft: -11, marginRight: -6 },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  domainPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    gap: 5,
  },
  domainDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
    outlineWidth: 0,
  },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  stateWrap: {
    paddingVertical: 44,
    paddingHorizontal: Space.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabShadow: {
    position: 'absolute',
    right: Space.lg,
    bottom: Space.lg,
    borderRadius: Radii.pill,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 4,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    height: 44,
    borderRadius: Radii.pill,
  },
  fabRound: {
    width: 54,
    height: 54,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
})
