import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import Constants from 'expo-constants'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import { useAuthStore } from '@/src/entities/session/auth-store'
import {
  CURRENT_BUILD_ID,
  useAppUpdateStore,
} from '@/src/features/app-update/app-updater'
import { accountApi, personsApi, qk } from '@/src/shared/api/endpoints'
import {
  formatErrorMessage,
  pingApiServer,
  type ServerPingResult,
} from '@/src/shared/api/http'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import {
  AvatarThumb,
  RailTriggerButton,
  SectionCard,
} from '@/src/shared/ui/primitives'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import {
  Radii,
  Space,
  type ThemeMode,
  Typography,
} from '@/src/shared/theme/tokens'

export default function ProfileTabScreen() {
  const { colors, mode, setMode } = useTheme()
  const queryClient = useQueryClient()

  const user = useAuthStore((state) => state.user)
  const refreshMe = useAuthStore((state) => state.refreshMe)
  const resolvedApiUrl = useAuthStore((state) => state.resolvedApiUrl)
  const apiHostOverride = useAuthStore((state) => state.apiHostOverride)
  const updateApiHost = useAuthStore((state) => state.updateApiHost)
  const signOut = useAuthStore((state) => state.signOut)

  const bookmarks = useBookmarkStore((state) => state.items)
  const checkingUpdate = useAppUpdateStore((state) => state.checking)
  const checkForUpdate = useAppUpdateStore((state) => state.checkForUpdate)

  // 계정 편집 상태
  const [editingProfile, setEditingProfile] = useState(false)
  const [displayNameDraft, setDisplayNameDraft] = useState(
    user?.displayName ?? '',
  )
  const [savingName, setSavingName] = useState(false)

  const [heroPickerOpen, setHeroPickerOpen] = useState(false)
  const [heroSearchQ, setHeroSearchQ] = useState('')

  const [editingPassword, setEditingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  // 서버 설정 상태
  const [hostDraft, setHostDraft] = useState(apiHostOverride ?? '')
  const [editingHost, setEditingHost] = useState(false)
  const [pinging, setPinging] = useState(false)
  const [pingResult, setPingResult] = useState<ServerPingResult | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const heroSearchQuery = useQuery({
    queryKey: qk.persons.search(heroSearchQ),
    queryFn: () => personsApi.search(heroSearchQ, 30),
    enabled: heroPickerOpen,
  })

  const heroOptions: PickerOption[] = useMemo(
    () =>
      (heroSearchQuery.data ?? []).map((personItem) => ({
        id: personItem.id,
        label: formatPersonDisplayName(personItem),
        subtitle: formatPersonLifespan(personItem),
        imageUrl: personItem.profileImageUrl,
        badge: personItem.countryName,
      })),
    [heroSearchQuery.data],
  )

  const appVersion = Constants.expoConfig?.version ?? '2.0.0'
  const appVariant =
    (Constants.expoConfig?.extra as { appVariant?: string } | undefined)
      ?.appVariant ?? 'production'
  const appIdentifier =
    Platform.OS === 'ios'
      ? (Constants.expoConfig?.ios?.bundleIdentifier ?? 'com.papyrus.mobile')
      : (Constants.expoConfig?.android?.package ?? 'com.papyrus.mobile')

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

  const handleSaveDisplayName = async () => {
    const trimmed = displayNameDraft.trim()
    if (!trimmed) {
      Alert.alert('표시명 입력', '변경할 닉네임(표시명)을 입력해 주세요.')
      return
    }
    setSavingName(true)
    try {
      await accountApi.updateDisplayName(trimmed)
      await refreshMe()
      haptics.success()
      setEditingProfile(false)
    } catch (err) {
      haptics.error()
      Alert.alert('닉네임 변경 실패', formatErrorMessage(err))
    } finally {
      setSavingName(false)
    }
  }

  const handleSelectRepresentativePerson = async (personId: string | null) => {
    try {
      await accountApi.setRepresentativePerson(personId)
      await refreshMe()
      haptics.success()
    } catch (err) {
      haptics.error()
      Alert.alert('대표 인물 설정 실패', formatErrorMessage(err))
    }
  }

  const handleSavePassword = async () => {
    if (!currentPassword || !newPassword) {
      Alert.alert('비밀번호 입력', '현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.')
      return
    }
    if (newPassword.length < 4) {
      Alert.alert('비밀번호 길이', '새 비밀번호는 4자 이상으로 입력해 주세요.')
      return
    }
    setSavingPassword(true)
    try {
      await accountApi.changePassword({
        currentPassword,
        newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setEditingPassword(false)
      haptics.success()
      Alert.alert('변경 완료', '비밀번호가 안전하게 변경되었습니다.')
    } catch (err) {
      haptics.error()
      Alert.alert('비밀번호 변경 실패', formatErrorMessage(err))
    } finally {
      setSavingPassword(false)
    }
  }

  const handleSaveHost = async () => {
    await updateApiHost(hostDraft.trim() || null)
    setPingResult(null)
    await queryClient.invalidateQueries()
    haptics.success()
    setEditingHost(false)
  }

  const handlePingHost = async () => {
    setPinging(true)
    setPingResult(null)
    try {
      const candidate = editingHost ? hostDraft.trim() || null : null
      const result = await pingApiServer(candidate)
      setPingResult(result)
      if (result.ok) {
        haptics.success()
      } else {
        haptics.warning()
      }
    } finally {
      setPinging(false)
    }
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <RailTriggerButton onPress={() => setDrawerOpen(true)} />
        <Text
          style={[
            Typography.titleLg,
            { color: colors.text.primary, fontWeight: '800' },
          ]}
        >
          내 서재 · 설정
        </Text>
      </View>

      <KeyboardRoom>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* 계정 프로필 카드 */}
          <SectionCard
            title="내 프로필"
            rightAction={
              <Pressable
                onPress={() => {
                  setDisplayNameDraft(user?.displayName ?? '')
                  setEditingProfile((prev) => !prev)
                }}
              >
                <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                  {editingProfile ? '닫기' : '닉네임 수정'}
                </Text>
              </Pressable>
            }
          >
            <View style={styles.profileRow}>
              <Pressable
                onPress={() => {
                  setHeroSearchQ('')
                  setHeroPickerOpen(true)
                }}
              >
                <AvatarThumb
                  uri={user?.heroThumbnail}
                  name={user?.displayName || user?.account || 'P'}
                  size={60}
                />
              </Pressable>
              <View style={styles.profileInfo}>
                <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                  {user?.displayName || user?.account || '기록자'}
                </Text>
                <Text
                  style={[
                    Typography.caption,
                    { color: colors.text.muted, marginTop: 2 },
                  ]}
                >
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
                      <Text
                        style={[Typography.micro, { color: colors.brand.primary }]}
                      >
                        {user.gradeCode} 등급
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.gradeChip,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Text
                        style={[
                          Typography.micro,
                          { color: colors.text.secondary },
                        ]}
                      >
                        {user.totalPoints.toLocaleString()} PTS
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            </View>

            {editingProfile ? (
              <View style={styles.hostEditBox}>
                <TextInput
                  value={displayNameDraft}
                  onChangeText={setDisplayNameDraft}
                  placeholder="새 닉네임(표시명) 입력"
                  placeholderTextColor={colors.text.muted}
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
                  disabled={savingName}
                  onPress={() => void handleSaveDisplayName()}
                  style={[
                    styles.saveHostBtn,
                    { backgroundColor: colors.brand.primary },
                  ]}
                >
                  {savingName ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.brand.onPrimary },
                      ]}
                    >
                      닉네임 저장
                    </Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            <View style={styles.serverActionRow}>
              <Pressable
                onPress={() => {
                  setHeroSearchQ('')
                  setHeroPickerOpen(true)
                }}
                style={[
                  styles.actionItem,
                  styles.flex,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Ionicons
                  name="person-circle-outline"
                  size={18}
                  color={colors.text.primary}
                />
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  대표 인물 지정
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setEditingPassword((prev) => !prev)}
                style={[
                  styles.actionItem,
                  styles.flex,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Ionicons
                  name="key-outline"
                  size={17}
                  color={colors.text.primary}
                />
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  {editingPassword ? '닫기' : '비밀번호 변경'}
                </Text>
              </Pressable>
            </View>

            {editingPassword ? (
              <View style={styles.hostEditBox}>
                <TextInput
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  placeholder="현재 비밀번호"
                  placeholderTextColor={colors.text.muted}
                  secureTextEntry
                  style={[
                    styles.hostInput,
                    {
                      backgroundColor: colors.bg.input,
                      borderColor: colors.border.default,
                      color: colors.text.primary,
                    },
                  ]}
                />
                <TextInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="새 비밀번호"
                  placeholderTextColor={colors.text.muted}
                  secureTextEntry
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
                  disabled={savingPassword}
                  onPress={() => void handleSavePassword()}
                  style={[
                    styles.saveHostBtn,
                    { backgroundColor: colors.brand.primary },
                  ]}
                >
                  {savingPassword ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.brand.onPrimary },
                      ]}
                    >
                      비밀번호 변경 적용
                    </Text>
                  )}
                </Pressable>
              </View>
            ) : null}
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
                사건·인물·국가·왕조의 북마크 아이콘을 눌러 서재에 보관해 보세요.
              </Text>
            ) : (
              <View style={styles.bookmarkPreviewList}>
                {bookmarks.slice(0, 4).map((bookmark) => (
                  <Pressable
                    key={bookmark.key}
                    onPress={() => {
                      haptics.light()
                      if (bookmark.kind === 'event')
                        nav.toEventDetail(bookmark.id)
                      else if (bookmark.kind === 'person')
                        nav.toPersonDetail(bookmark.id)
                      else if (bookmark.kind === 'country')
                        nav.toCountryDetail(bookmark.id)
                      else if (bookmark.kind === 'historicalCountry')
                        nav.toHistoricalCountryDetail(bookmark.id)
                      else nav.toDynastyDetail(bookmark.id)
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
                        {bookmark.title}
                      </Text>
                      {bookmark.subtitle ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            Typography.caption,
                            { color: colors.text.muted },
                          ]}
                        >
                          {bookmark.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.text.muted}
                    />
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
                  { key: 'light', label: '라이트', icon: 'sunny-outline' },
                  { key: 'dark', label: '다크', icon: 'moon-outline' },
                  {
                    key: 'system',
                    label: '시스템',
                    icon: 'phone-portrait-outline',
                  },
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
                          color: active
                            ? colors.brand.primary
                            : colors.text.secondary,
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
              <Pressable onPress={() => setEditingHost((visible) => !visible)}>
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
                  onChangeText={(nextText) => {
                    setHostDraft(nextText)
                    if (pingResult) setPingResult(null)
                  }}
                  placeholder="예: 192.168.0.10:8000 또는 api.papyrus.example.com"
                  placeholderTextColor={colors.text.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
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
                  <Text
                    style={[
                      Typography.titleSm,
                      { color: colors.brand.onPrimary },
                    ]}
                  >
                    서버 주소 적용
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {pingResult ? (
              <View
                style={[
                  styles.pingStatusBox,
                  {
                    backgroundColor: pingResult.ok
                      ? colors.status.successSoft
                      : colors.status.warningSoft,
                    borderColor: pingResult.ok
                      ? colors.status.success
                      : colors.status.warning,
                  },
                ]}
              >
                <Ionicons
                  name={
                    pingResult.ok ? 'checkmark-circle-outline' : 'warning-outline'
                  }
                  size={16}
                  color={
                    pingResult.ok ? colors.status.success : colors.status.warning
                  }
                />
                <Text
                  style={[
                    Typography.caption,
                    {
                      color: pingResult.ok
                        ? colors.status.success
                        : colors.status.warning,
                      flex: 1,
                    },
                  ]}
                >
                  {pingResult.message}
                </Text>
              </View>
            ) : null}

            <View style={styles.serverActionRow}>
              <Pressable
                disabled={pinging}
                onPress={() => void handlePingHost()}
                style={[
                  styles.actionItem,
                  styles.flex,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                {pinging ? (
                  <ActivityIndicator size="small" color={colors.text.primary} />
                ) : (
                  <>
                    <Ionicons
                      name="pulse-outline"
                      size={18}
                      color={colors.text.primary}
                    />
                    <Text
                      style={[Typography.titleSm, { color: colors.text.primary }]}
                    >
                      연결 확인
                    </Text>
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.light()
                  void queryClient.invalidateQueries()
                }}
                style={[
                  styles.actionItem,
                  styles.flex,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={18}
                  color={colors.text.primary}
                />
                <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                  캐시 새로고침
                </Text>
              </Pressable>
            </View>
          </SectionCard>

          {/* 앱 빌드 정보 및 인앱 업데이트 확인 */}
          <SectionCard title="앱 정보 · 업데이트">
            <View style={styles.metaRow}>
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                버전
              </Text>
              <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
                v{appVersion} ({appVariant})
              </Text>
            </View>
            <View style={[styles.metaRow, { marginTop: 6 }]}>
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                빌드 ID
              </Text>
              <Text
                style={[Typography.caption, { color: colors.text.secondary }]}
              >
                {CURRENT_BUILD_ID || '개발 모드'}
              </Text>
            </View>
            <View style={[styles.metaRow, { marginTop: 6 }]}>
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                식별자
              </Text>
              <Text
                style={[Typography.caption, { color: colors.text.secondary }]}
              >
                {appIdentifier}
              </Text>
            </View>

            {Platform.OS !== 'web' ? (
              <Pressable
                disabled={checkingUpdate}
                onPress={() => {
                  haptics.light()
                  void checkForUpdate({ manual: true })
                }}
                style={[
                  styles.actionItem,
                  {
                    marginTop: Space.md,
                    backgroundColor: colors.brand.primarySoft,
                    borderColor: colors.brand.primaryBorder,
                  },
                ]}
              >
                {checkingUpdate ? (
                  <ActivityIndicator size="small" color={colors.brand.primary} />
                ) : (
                  <>
                    <Ionicons
                      name="cloud-download-outline"
                      size={18}
                      color={colors.brand.primary}
                    />
                    <Text
                      style={[
                        Typography.titleSm,
                        { color: colors.brand.primary },
                      ]}
                    >
                      새 버전 업데이트 확인
                    </Text>
                  </>
                )}
              </Pressable>
            ) : null}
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
            <Ionicons
              name="log-out-outline"
              size={18}
              color={colors.status.danger}
            />
            <Text style={[Typography.titleSm, { color: colors.status.danger }]}>
              로그아웃
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardRoom>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="profile"
        onClose={() => setDrawerOpen(false)}
      />

      <EntityPickerModal
        visible={heroPickerOpen}
        title="대표 인물(아바타) 선택"
        options={heroOptions}
        selectedId={user?.representativePersonId ?? null}
        allowClear
        searchQuery={heroSearchQ}
        onSearchQueryChange={setHeroSearchQ}
        onSelect={(selectedOpt) => {
          void handleSelectRepresentativePerson(selectedOpt?.id ?? null)
        }}
        onClose={() => setHeroPickerOpen(false)}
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
  pingStatusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: Space.md,
    paddingHorizontal: Space.md,
    paddingVertical: 10,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  serverActionRow: {
    flexDirection: 'row',
    gap: Space.sm,
    marginTop: Space.md,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
