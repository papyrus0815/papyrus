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
              borderRightColor: colors.border.default,
              paddingTop: Math.max(insets.top + 12, 24),
              paddingBottom: Math.max(insets.bottom + 14, 22),
            },
          ]}
        >
          <View style={styles.topRow}>
            <Pressable
              onPress={() => goTab('/(tabs)')}
              style={[
                styles.homeMarkBox,
                { backgroundColor: BrandMark.background },
              ]}
              accessibilityRole="button"
              accessibilityLabel="홈으로"
            >
              <PapyrusMark size={38} />
            </Pressable>
            <View style={styles.brandTextCol}>
              <Text
                style={[
                  Typography.titleLg,
                  { color: colors.text.primary, fontWeight: '800' },
                ]}
              >
                파피루스
              </Text>
              <Text
                style={[
                  Typography.micro,
                  { color: colors.text.muted, fontWeight: '500' },
                ]}
              >
                역사 지식 아카이브
              </Text>
            </View>
          </View>

          <View
            style={[styles.divider, { backgroundColor: colors.border.default }]}
          />

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.navList}
          >
            {(
              [
                {
                  key: 'home',
                  label: '홈 대시보드',
                  icon: 'home-outline' as const,
                  onPress: () => goTab('/(tabs)'),
                },
                {
                  key: 'events',
                  label: '사건 아카이브',
                  icon: 'book-outline' as const,
                  onPress: () => goTab('/(tabs)/events'),
                },
                {
                  key: 'persons',
                  label: '인물 열전 · 가계도',
                  icon: 'people-outline' as const,
                  onPress: () => goTab('/(tabs)/persons'),
                },
                {
                  key: 'atlas',
                  label: '국가 · 역사정치체 · 왕조',
                  icon: 'globe-outline' as const,
                  onPress: () => goTab('/(tabs)/atlas'),
                },
                {
                  key: 'profile',
                  label: '내 서재',
                  icon: 'bookmark-outline' as const,
                  onPress: () => goTab('/(tabs)/profile'),
                },
              ] as const
            ).map((item) => {
              const active = activeRoute === item.key
              return (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  style={[
                    styles.railRow,
                    {
                      backgroundColor: active
                        ? colors.brand.primarySoft
                        : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.railIconCircle,
                      {
                        backgroundColor: active
                          ? colors.brand.primary
                          : colors.bg.subtle,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={17}
                      color={active ? '#FFFFFF' : colors.text.secondary}
                    />
                  </View>
                  <Text
                    style={[
                      Typography.titleSm,
                      {
                        color: active ? colors.brand.primary : colors.text.primary,
                        fontWeight: active ? '700' : '600',
                        flex: 1,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              )
            })}

            <View
              style={[
                styles.divider,
                { backgroundColor: colors.border.default, marginVertical: 8 },
              ]}
            />

            <Pressable
              onPress={() => {
                onClose()
                setTimeout(() => nav.toAiCopilot(), 60)
              }}
              style={styles.railRow}
            >
              <View
                style={[
                  styles.railIconCircle,
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={16}
                  color={colors.brand.primary}
                />
              </View>
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                AI에게 묻기
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onClose()
                setTimeout(() => nav.toSearch(), 60)
              }}
              style={styles.railRow}
            >
              <View
                style={[
                  styles.railIconCircle,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={17}
                  color={colors.text.secondary}
                />
              </View>
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                통합 검색
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onClose()
                setTimeout(() => nav.toEventCreate(), 60)
              }}
              style={styles.railRow}
            >
              <View
                style={[
                  styles.railIconCircle,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={17}
                  color={colors.text.secondary}
                />
              </View>
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                새 사건 등록
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onClose()
                setTimeout(() => nav.toPersonCreate(), 60)
              }}
              style={styles.railRow}
            >
              <View
                style={[
                  styles.railIconCircle,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Ionicons
                  name="person-add-outline"
                  size={16}
                  color={colors.text.secondary}
                />
              </View>
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                새 인물 등록
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection()
                setMode(scheme === 'dark' ? 'light' : 'dark')
              }}
              style={styles.railRow}
            >
              <View
                style={[
                  styles.railIconCircle,
                  { backgroundColor: colors.bg.subtle },
                ]}
              >
                <Ionicons
                  name={scheme === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={17}
                  color={colors.text.secondary}
                />
              </View>
              <Text
                style={[
                  Typography.titleSm,
                  { color: colors.text.secondary, flex: 1 },
                ]}
              >
                {scheme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              </Text>
            </Pressable>
          </ScrollView>

          <Pressable
            onPress={() => goTab('/(tabs)/profile')}
            style={[
              styles.accountPanel,
              {
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.default,
              },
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
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  drawerPanel: {
    width: 282,
    height: '100%',
    borderRightWidth: 1,
    paddingHorizontal: Space.lg,
    justifyContent: 'space-between',
    borderTopRightRadius: Radii.xl,
    borderBottomRightRadius: Radii.xl,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingBottom: Space.md,
  },
  homeMarkBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextCol: {
    flex: 1,
    gap: 1,
  },
  divider: {
    height: 1,
    width: '100%',
    marginBottom: Space.sm,
  },
  navList: {
    gap: 4,
    paddingVertical: 4,
  },
  railRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: Radii.md,
  },
  railIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    height: 58,
    borderRadius: Radii.lg,
    borderWidth: 1,
    marginTop: Space.sm,
  },
  accountTextCol: {
    flex: 1,
  },
})
