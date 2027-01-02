import React from 'react'
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, type Href } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAuthStore } from '@/src/entities/session/auth-store'
import { gradeLabel } from '@/src/shared/lib/grade'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { BrandMark, Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { PapyrusMark } from '@/src/shared/ui/papyrus-mark'

const places = [
  { key: 'home', label: '홈', icon: 'home-outline', path: '/(tabs)' },
  { key: 'atlas', label: '국가', icon: 'globe-outline', path: '/(tabs)/atlas' },
  { key: 'persons', label: '인물', icon: 'people-outline', path: '/(tabs)/persons' },
  { key: 'events', label: '사건', icon: 'book-outline', path: '/(tabs)/events' },
  {
    key: 'profile',
    label: '내 서재',
    icon: 'person-circle-outline',
    path: '/(tabs)/profile',
  },
] as const

const tasks = [
  { label: '찾기', icon: 'search-outline', go: () => nav.toSearch() },
  { label: 'AI에게 묻기', icon: 'sparkles-outline', go: () => nav.toAiCopilot() },
  { label: '새 사건', icon: 'create-outline', go: () => nav.toEventCreate() },
  { label: '새 인물', icon: 'person-add-outline', go: () => nav.toPersonCreate() },
  { label: '기록 돌보기', icon: 'leaf-outline', go: () => nav.toCare() },
] as const

function DrawerRow({
  icon,
  label,
  active = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  active?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        (active || pressed) && {
          backgroundColor: active ? colors.brand.primarySoft : colors.bg.subtle,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={21}
        color={active ? colors.brand.primary : colors.text.secondary}
      />
      <Text
        style={[
          Typography.titleMd,
          { color: active ? colors.brand.primary : colors.text.primary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function WebRailDrawer({
  visible,
  activeRoute,
  onClose,
}: {
  visible: boolean
  activeRoute: 'home' | 'events' | 'persons' | 'atlas' | 'profile'
  onClose: () => void
}) {
  const { colors, scheme, setMode } = useTheme()
  const insets = useSafeAreaInsets()
  const user = useAuthStore((state) => state.user)

  const goTab = (path: string) => {
    haptics.selection()
    onClose()
    router.navigate(path as Href)
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdropWrap}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.bg.overlay }]}
          onPress={onClose}
        />

        <View
          style={[
            styles.drawerPanel,
            {
              backgroundColor: colors.bg.elevated,
              paddingTop: Math.max(insets.top + 12, 24),
              paddingBottom: Math.max(insets.bottom + 14, 22),
            },
          ]}
        >
          <View style={styles.topRow}>
            <View
              style={[styles.mark, { backgroundColor: BrandMark.background }]}
            >
              <PapyrusMark size={40} />
            </View>
            <View style={styles.flex}>
              <Text
                style={[
                  Typography.titleXl,
                  { color: colors.text.primary, fontWeight: '700' },
                ]}
              >
                파피루스
              </Text>
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                역사책을 주머니에
              </Text>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.navList}
          >
            {places.map((place) => (
              <DrawerRow
                key={place.key}
                icon={place.icon}
                label={place.label}
                active={activeRoute === place.key}
                onPress={() => goTab(place.path)}
              />
            ))}
            <View style={styles.gap} />
            {tasks.map((task) => (
              <DrawerRow
                key={task.label}
                icon={task.icon}
                label={task.label}
                onPress={() => {
                  haptics.selection()
                  onClose()
                  // 메뉴가 닫힌 뒤에 다음 화면을 연다
                  setTimeout(task.go, 60)
                }}
              />
            ))}
            <DrawerRow
              icon={scheme === 'dark' ? 'sunny-outline' : 'moon-outline'}
              label={scheme === 'dark' ? '낮 화면으로' : '밤 화면으로'}
              onPress={() => {
                haptics.selection()
                setMode(scheme === 'dark' ? 'light' : 'dark')
              }}
            />
          </ScrollView>

          <Pressable
            onPress={() => goTab('/(tabs)/profile')}
            accessibilityRole="button"
            style={[
              styles.accountPanel,
              { borderTopColor: colors.border.hairline },
            ]}
          >
            <AvatarThumb
              uri={user?.heroThumbnail}
              name={user?.displayName || user?.account || 'P'}
              size={36}
            />
            <View style={styles.accountTextCol}>
              <Text
                numberOfLines={1}
                style={[Typography.titleSm, { color: colors.text.primary }]}
              >
                {user?.displayName || user?.account || '기록자'}
              </Text>
              <Text
                numberOfLines={1}
                style={[Typography.micro, { color: colors.text.muted }]}
              >
                {user
                  ? `${gradeLabel(user.gradeCode)} · ${user.totalPoints.toLocaleString()}점`
                  : '온라인'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  drawerPanel: {
    width: 282,
    height: '100%',
    paddingHorizontal: Space.lg,
    justifyContent: 'space-between',
    borderTopLeftRadius: Radii.xl,
    borderBottomLeftRadius: Radii.xl,
  },
  flex: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingBottom: Space.lg,
  },
  mark: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navList: { gap: 2, paddingBottom: Space.md },
  gap: { height: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: 48,
    paddingHorizontal: Space.md,
    borderRadius: Radii.md,
  },
  accountPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  accountTextCol: { flex: 1, gap: 1 },
})
