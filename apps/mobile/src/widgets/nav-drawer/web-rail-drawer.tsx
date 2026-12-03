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
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

/**
 * web-admin의 좌측 전역 내비게이션 레일(NavRail + AccountPanel)과 동일한
 * 디스코드식 슬라이드 서랍 내비게이션
 */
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
  const user = useAuthStore((s) => s.user)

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
              backgroundColor: colors.bg.rail,
              borderRightColor: colors.border.default,
              paddingTop: Math.max(insets.top + 8, 20),
              paddingBottom: Math.max(insets.bottom + 12, 20),
            },
          ]}
        >
          {/* 좌측 72px 디스코드식 아이콘 레일 + 우측 라벨 리스트 통합 서랍 */}
          <View style={styles.topRow}>
            <Pressable
              onPress={() => goTab('/(tabs)')}
              style={[
                styles.homeMarkBox,
                {
                  backgroundColor: colors.brand.primary,
                  borderRadius: activeRoute === 'home' ? 16 : 24,
                },
              ]}
            >
              <Text style={styles.homeMarkText}>P</Text>
            </Pressable>
            <View style={styles.brandTextCol}>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                PAPYRUS
              </Text>
              <Text style={[Typography.micro, { color: colors.text.muted }]}>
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
            {[
              {
                key: 'home',
                label: '홈 · 대시보드',
                icon: 'home-outline' as const,
                onPress: () => goTab('/(tabs)'),
              },
              {
                key: 'atlas',
                label: '국가 · 역사정치체 · 왕조',
                icon: 'map-outline' as const,
                onPress: () => goTab('/(tabs)/atlas'),
              },
              {
                key: 'events',
                label: '사건 총람 · 연표',
                icon: 'layers-outline' as const,
                onPress: () => goTab('/(tabs)/events'),
              },
              {
                key: 'persons',
                label: '인물 열전 · 가계도',
                icon: 'people-outline' as const,
                onPress: () => goTab('/(tabs)/persons'),
              },
              {
                key: 'profile',
                label: '내 서재 · 계정 설정',
                icon: 'bookmarks-outline' as const,
                onPress: () => goTab('/(tabs)/profile'),
              },
            ].map((item) => {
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
                      borderColor: active
                        ? colors.brand.primaryBorder
                        : 'transparent',
                    },
                  ]}
                >
                  {active ? (
                    <View
                      style={[
                        styles.activePip,
                        { backgroundColor: colors.brand.primary },
                      ]}
                    />
                  ) : null}
                  <View
                    style={[
                      styles.railIconCircle,
                      {
                        backgroundColor: active
                          ? colors.brand.primary
                          : scheme === 'dark'
                            ? 'rgba(255,255,255,0.06)'
                            : 'rgba(0,0,0,0.05)',
                        borderRadius: active ? 14 : 21,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={active ? '#FFFFFF' : colors.text.primary}
                    />
                  </View>
                  <Text
                    style={[
                      Typography.titleSm,
                      {
                        color: active ? colors.text.primary : colors.text.secondary,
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

            {/* 빠른 유틸리티 (웹 레일 하단과 동일) */}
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
                  name="hardware-chip-outline"
                  size={18}
                  color={colors.brand.primary}
                />
              </View>
              <Text style={[Typography.titleSm, { color: colors.text.secondary, flex: 1 }]}>
                사료 리서치 (AI)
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
                  {
                    backgroundColor:
                      scheme === 'dark'
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(0,0,0,0.05)',
                  },
                ]}
              >
                <Ionicons name="search" size={18} color={colors.text.primary} />
              </View>
              <Text style={[Typography.titleSm, { color: colors.text.secondary, flex: 1 }]}>
                통합 검색 팔레트
              </Text>
              <View
                style={[
                  styles.kbd,
                  {
                    backgroundColor: colors.bg.cardHover,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Text style={[Typography.micro, { color: colors.text.muted }]}>
                  ⌘K
                </Text>
              </View>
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
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                <Ionicons name="create-outline" size={18} color={colors.brand.primary} />
              </View>
              <Text style={[Typography.titleSm, { color: colors.text.secondary, flex: 1 }]}>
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
                  { backgroundColor: colors.brand.primarySoft },
                ]}
              >
                <Ionicons name="person-add-outline" size={17} color={colors.brand.primary} />
              </View>
              <Text style={[Typography.titleSm, { color: colors.text.secondary, flex: 1 }]}>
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
                  {
                    backgroundColor:
                      scheme === 'dark'
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(0,0,0,0.05)',
                  },
                ]}
              >
                <Ionicons
                  name={scheme === 'dark' ? 'sunny-outline' : 'moon-outline'}
                  size={18}
                  color={colors.text.primary}
                />
              </View>
              <Text style={[Typography.titleSm, { color: colors.text.secondary, flex: 1 }]}>
                {scheme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              </Text>
            </Pressable>
          </ScrollView>

          {/* 하단 디스코드식 AccountPanel */}
          <Pressable
            onPress={() => goTab('/(tabs)/profile')}
            style={[
              styles.accountPanel,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.glass,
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
                {user ? `${user.gradeCode} · ${user.totalPoints.toLocaleString()}P` : '온라인'}
              </Text>
            </View>
            <Ionicons name="settings-outline" size={17} color={colors.text.secondary} />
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
    paddingHorizontal: Space.md,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: 4,
    paddingBottom: Space.md,
  },
  homeMarkBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeMarkText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  brandTextCol: {
    flex: 1,
  },
  divider: {
    height: 1,
    width: '100%',
    marginBottom: Space.sm,
  },
  navList: {
    gap: 6,
    paddingVertical: 4,
  },
  railRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: 'transparent',
    position: 'relative',
  },
  activePip: {
    position: 'absolute',
    left: -12,
    width: 4,
    height: 24,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  railIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kbd: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  accountPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: Space.sm,
  },
  accountTextCol: {
    flex: 1,
  },
})
