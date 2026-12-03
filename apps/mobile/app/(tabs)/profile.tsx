import React, { useState } from 'react'
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useAuthStore } from '@/src/entities/session/auth-store'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb, RailTriggerButton, SectionCard } from '@/src/shared/ui/primitives'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Radii, Space, type ThemeMode, Typography } from '@/src/shared/theme/tokens'

export default function ProfileTabScreen() {
  const { colors, mode, setMode } = useTheme()
  const queryClient = useQueryClient()

  const user = useAuthStore((s) => s.user)
  const resolvedApiUrl = useAuthStore((s) => s.resolvedApiUrl)
  const apiHostOverride = useAuthStore((s) => s.apiHostOverride)
  const updateApiHost = useAuthStore((s) => s.updateApiHost)
  const signOut = useAuthStore((s) => s.signOut)

  const bookmarks = useBookmarkStore((s) => s.items)
  const [hostDraft, setHostDraft] = useState(apiHostOverride ?? '')
  const [editingHost, setEditingHost] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const confirmLogout = () => {
    Alert.alert('로그아웃', '현재 계정에서 로그아웃하시겠습니까?', [
      { text: '취소', style: 'cancel' },
      {
        text: '로그아웃',
        style: 'destructive',
        onPress: () => {
          haptics.warning()
          void signOut()
        },
      },
    ])
  }

  const handleSaveHost = async () => {
    await updateApiHost(hostDraft.trim() || null)
    await queryClient.invalidateQueries()
    haptics.success()
    setEditingHost(false)
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
        <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
          계정 · 환경설정
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* 계정 프로필 카드 */}
        <SectionCard>
          <View style={styles.profileRow}>
            <AvatarThumb
              uri={user?.heroThumbnail}
              name={user?.displayName || user?.account || 'P'}
              size={60}
            />
            <View style={styles.profileInfo}>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                {user?.displayName || user?.account || '기록자'}
              </Text>
              <Text style={[Typography.caption, { color: colors.text.muted, marginTop: 2 }]}>
                @{user?.account ?? 'account'}
                {user?.heroName ? ` · 대표 인물: ${user.heroName}` : ''}
              </Text>
              {user ? (
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.gradeChip,
                      { backgroundColor: colors.brand.primarySoft },
                    ]}
                  >
                    <Text style={[Typography.micro, { color: colors.brand.primary }]}>
                      {user.gradeCode} 등급
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.gradeChip,
                      { backgroundColor: colors.bg.subtle },
                    ]}
                  >
                    <Text style={[Typography.micro, { color: colors.text.secondary }]}>
                      {user.totalPoints.toLocaleString()} PTS
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        </SectionCard>

        {/* 저장한 기록 바로가기 */}
        <SectionCard
          title="저장한 기록 (북마크)"
          count={bookmarks.length}
          rightAction={
            <Pressable onPress={() => nav.toBookmarks()}>
              <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                전체 보기
              </Text>
            </Pressable>
          }
        >
          {bookmarks.length === 0 ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              사건이나 인물 카드의 북마크 아이콘을 눌러 서재에 보관해 보세요.
            </Text>
          ) : (
            <View style={styles.bookmarkPreviewList}>
              {bookmarks.slice(0, 4).map((b) => (
                <Pressable
                  key={b.key}
                  onPress={() => {
                    haptics.light()
                    if (b.kind === 'event') nav.toEventDetail(b.id)
                    else if (b.kind === 'person') nav.toPersonDetail(b.id)
                    else if (b.kind === 'country') nav.toCountryDetail(b.id)
                    else if (b.kind === 'historicalCountry')
                      nav.toHistoricalCountryDetail(b.id)
                    else nav.toDynastyDetail(b.id)
                  }}
                  style={[
                    styles.bookmarkRow,
                    { borderBottomColor: colors.border.hairline },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text
                      numberOfLines={1}
                      style={[Typography.titleSm, { color: colors.text.primary }]}
                    >
                      {b.title}
                    </Text>
                    {b.subtitle ? (
                      <Text
                        numberOfLines={1}
                        style={[Typography.caption, { color: colors.text.muted }]}
                      >
                        {b.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
                </Pressable>
              ))}
            </View>
          )}
        </SectionCard>

        {/* 테마 설정 */}
        <SectionCard title="화면 테마">
          <View style={styles.themeRow}>
            {(
              [
                { key: 'dark', label: '다크 모드', icon: 'moon-outline' },
                { key: 'light', label: '라이트 모드', icon: 'sunny-outline' },
                { key: 'system', label: '기기 설정', icon: 'phone-portrait-outline' },
              ] as {
                key: ThemeMode
                label: string
                icon: keyof typeof Ionicons.glyphMap
              }[]
            ).map((opt) => {
              const active = mode === opt.key
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    haptics.selection()
                    setMode(opt.key)
                  }}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: active
                        ? colors.brand.primarySoft
                        : colors.bg.subtle,
                      borderColor: active
                        ? colors.brand.primary
                        : colors.border.default,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={18}
                    color={active ? colors.brand.primary : colors.text.secondary}
                  />
                  <Text
                    style={[
                      Typography.caption,
                      {
                        color: active ? colors.brand.primary : colors.text.secondary,
                        marginTop: 4,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </SectionCard>

        {/* 서버 & 데이터 동기화 */}
        <SectionCard
          title="연결된 API 서버"
          rightAction={
            <Pressable onPress={() => setEditingHost((v) => !v)}>
              <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                {editingHost ? '닫기' : '변경'}
              </Text>
            </Pressable>
          }
        >
          <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
            {resolvedApiUrl}
          </Text>

          {editingHost ? (
            <View style={styles.hostEditBox}>
              <TextInput
                value={hostDraft}
                onChangeText={setHostDraft}
                placeholder="예: http://192.168.0.10:8000 (비우면 자동)"
                placeholderTextColor={colors.text.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.hostInput,
                  {
                    backgroundColor: colors.bg.input,
                    borderColor: colors.border.default,
                    color: colors.text.primary,
                  },
                ]}
              />
              <Pressable
                onPress={() => void handleSaveHost()}
                style={[
                  styles.saveHostBtn,
                  { backgroundColor: colors.brand.primary },
                ]}
              >
                <Text style={[Typography.titleSm, { color: colors.brand.onPrimary }]}>
                  서버 주소 적용
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              haptics.light()
              void queryClient.invalidateQueries()
            }}
            style={[
              styles.actionItem,
              {
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.default,
                marginTop: Space.md,
              },
            ]}
          >
            <Ionicons name="refresh-outline" size={18} color={colors.text.primary} />
            <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
              아카이브 캐시 새로고침
            </Text>
          </Pressable>
        </SectionCard>

        {/* 로그아웃 */}
        <Pressable
          onPress={confirmLogout}
          style={[
            styles.logoutBtn,
            {
              backgroundColor: colors.status.dangerSoft,
              borderColor: colors.status.danger,
            },
          ]}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.status.danger} />
          <Text style={[Typography.titleSm, { color: colors.status.danger }]}>
            로그아웃
          </Text>
        </Pressable>
      </ScrollView>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="profile"
        onClose={() => setDrawerOpen(false)}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
    paddingTop: 8,
    paddingBottom: Space.sm,
  },
  scrollContent: {
    paddingHorizontal: Space.lg,
    paddingBottom: 40,
    gap: Space.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  profileInfo: {
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  gradeChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  bookmarkPreviewList: {
    gap: 2,
  },
  bookmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Space.sm,
  },
  themeRow: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  themeCard: {
    flex: 1,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingVertical: Space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostEditBox: {
    marginTop: Space.md,
    gap: Space.sm,
  },
  hostInput: {
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: Space.md,
    fontSize: 13,
  },
  saveHostBtn: {
    height: 40,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
})
