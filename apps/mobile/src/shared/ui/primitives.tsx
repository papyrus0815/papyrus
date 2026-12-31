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
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { formatErrorMessage, resolveImageUrl } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { getInitials } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  formatDomainPathLabel,
  getDomainBarColor,
  getDomainVisual,
  Radii,
  Space,
  Typography,
} from '@/src/shared/theme/tokens'

/**
 * 정갈한 전역 메뉴 호출 버튼
 */
export function RailTriggerButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={() => {
        haptics.light()
        onPress()
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="전역 메뉴 열기"
      style={({ pressed }) => [
        styles.railTrigger,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
      ]}
    >
      <View
        style={[
          styles.pBadge,
          { backgroundColor: colors.brand.primary },
        ]}
      >
        <Text style={styles.pBadgeText}>P</Text>
      </View>
      <Ionicons name="menu-outline" size={16} color={colors.text.secondary} />
    </Pressable>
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
          borderBottomColor: colors.border.default,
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
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.default,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name={backIcon} size={19} color={colors.text.primary} />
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
        {
          backgroundColor: active
            ? colors.brand.primarySoft
            : danger
              ? colors.status.dangerSoft
              : colors.bg.elevated,
          borderColor: active
            ? colors.brand.primaryBorder
            : danger
              ? colors.status.dangerSoft
              : colors.border.default,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={18}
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

/**
 * web-admin glassCardMixin 동기화: 다크 #181818 + rgba(255,255,255,0.1), 라이트 #ffffff + #e5e7eb, radius 16px
 */
export function SectionCard({
  title,
  count,
  rightAction,
  children,
  style,
}: {
  title?: string
  count?: number
  rightAction?: React.ReactNode
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.glass,
        },
        style,
      ]}
    >
      {title ? (
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleRow}>
            <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
              {title}
            </Text>
            {typeof count === 'number' ? (
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: colors.brand.primarySoft,
                    borderColor: colors.brand.primaryBorder,
                  },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.text.accent }]}>
                  {count}
                </Text>
              </View>
            ) : null}
          </View>
          {rightAction}
        </View>
      ) : null}
      {children}
    </View>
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
  const { scheme } = useTheme()
  const def = getDomainVisual(domain)
  const dotColor = getDomainBarColor(domain, scheme)
  const bg = scheme === 'dark' ? def.darkBg : def.lightBg
  const fg = scheme === 'dark' ? def.darkText : def.lightText

  return (
    <View style={[styles.domainPill, { backgroundColor: bg }]}>
      <View style={[styles.domainDot, { backgroundColor: dotColor }]} />
      <Text style={[Typography.micro, { color: fg }]}>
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
          borderWidth: 1,
          borderColor: colors.border.default,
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
        backgroundColor: emoji ? colors.bg.subtle : colors.brand.primarySoft,
        borderWidth: 1,
        borderColor: emoji ? colors.border.default : colors.brand.primaryBorder,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize: emoji ? size * 0.48 : Math.max(11, size * 0.33),
          fontWeight: '700',
          color: colors.text.accent,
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
            borderColor: focused ? colors.border.focus : colors.border.default,
          },
        ]}
      >
        <Ionicons
          name="search"
          size={16}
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
              backgroundColor:
                filterCount > 0 ? colors.brand.primarySoft : colors.bg.input,
              borderColor:
                filterCount > 0 ? colors.brand.primaryBorder : colors.border.default,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <Ionicons
            name="options-outline"
            size={18}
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

export function LoadingState({ label = '화면을 불러오는 중…' }: { label?: string }) {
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

export function EmptyState({
  ionicon = 'layers-outline',
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: string
  ionicon?: keyof typeof Ionicons.glyphMap
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.emptyBox,
        {
          backgroundColor: colors.bg.elevated,
          borderColor: colors.border.default,
        },
      ]}
    >
      <View
        style={[
          styles.emptyIconCircle,
          {
            backgroundColor: colors.brand.primarySoft,
            borderColor: colors.brand.primaryBorder,
          },
        ]}
      >
        <Ionicons name={ionicon} size={22} color={colors.brand.primary} />
      </View>
      <Text
        style={[
          Typography.titleMd,
          { color: colors.text.primary, marginTop: Space.md, textAlign: 'center' },
        ]}
      >
        {title}
      </Text>
      {description ? (
        <Text
          style={[
            Typography.bodySm,
            { color: colors.text.muted, marginTop: 4, textAlign: 'center', maxWidth: 270 },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={() => {
            haptics.light()
            onAction()
          }}
          style={({ pressed }) => [
            styles.ctaBtn,
            {
              backgroundColor: colors.brand.primary,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[Typography.titleSm, { color: colors.brand.onPrimary }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown
  onRetry?: () => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.stateWrap}>
      <View
        style={[
          styles.emptyIconCircle,
          { backgroundColor: colors.status.dangerSoft, borderColor: colors.status.danger },
        ]}
      >
        <Ionicons name="alert-circle-outline" size={24} color={colors.status.danger} />
      </View>
      <Text
        style={[
          Typography.titleMd,
          { color: colors.text.primary, marginTop: Space.md, textAlign: 'center' },
        ]}
      >
        데이터를 불러오지 못했습니다
      </Text>
      <Text
        style={[
          Typography.bodySm,
          { color: colors.text.secondary, marginTop: 6, textAlign: 'center', maxWidth: 300 },
        ]}
      >
        {formatErrorMessage(error)}
      </Text>
      {onRetry ? (
        <Pressable
          onPress={() => {
            haptics.light()
            onRetry()
          }}
          style={({ pressed }) => [
            styles.ctaBtn,
            {
              backgroundColor: colors.bg.elevated,
              borderWidth: 1,
              borderColor: colors.border.strong,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
            다시 시도
          </Text>
        </Pressable>
      ) : null}
    </View>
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
        <LinearGradient
          colors={[colors.brand.primary, colors.brand.secondary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.fabGradient, iconOnly && styles.fabRound]}
        >
          <Ionicons name="add" size={iconOnly ? 26 : 18} color="#FFFFFF" />
          {iconOnly ? null : (
            <Text
              style={[Typography.titleSm, { color: '#FFFFFF', fontWeight: '700' }]}
            >
              {label}
            </Text>
          )}
        </LinearGradient>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  railTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingLeft: 5,
    paddingRight: 11,
    borderRadius: Radii.pill,
    borderWidth: 1,
    shadowColor: '#1E2238',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  pBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pBadgeText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  headerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.lg,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: Radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Space.lg + 2,
    shadowColor: '#1E2238',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Space.md,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radii.pill,
    borderWidth: 1,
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
    height: 44,
    borderRadius: Radii.pill,
    borderWidth: 1,
    paddingHorizontal: 15,
    gap: 8,
    shadowColor: '#1E2238',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.pill,
    borderWidth: 1,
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
    fontWeight: '800',
  },
  stateWrap: {
    paddingVertical: 44,
    paddingHorizontal: Space.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    marginVertical: Space.sm,
    borderRadius: Radii.lg,
    borderWidth: 1,
    paddingVertical: 36,
    paddingHorizontal: Space.xl,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBtn: {
    marginTop: Space.md,
    paddingHorizontal: 18,
    minHeight: 38,
    borderRadius: Radii.pill,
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
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 6,
  },
  fabGradient: {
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
