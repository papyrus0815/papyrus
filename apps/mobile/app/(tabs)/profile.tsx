import React, { useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import Constants from 'expo-constants'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type BookmarkEntry,
  useBookmarkStore,
} from '@/src/entities/bookmark/bookmark-store'
import { useAuthStore } from '@/src/entities/session/auth-store'
import {
  CURRENT_BUILD_ID,
  CURRENT_BUILD_TS,
  isNewerRelease,
  useAppUpdateStore,
} from '@/src/features/app-update/app-updater'
import { accountApi, personsApi, qk } from '@/src/shared/api/endpoints'
import {
  formatErrorMessage,
  pingApiServer,
  type ServerPingResult,
} from '@/src/shared/api/http'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { gradeLabel } from '@/src/shared/lib/grade'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EntityPickerModal,
  type PickerOption,
} from '@/src/shared/ui/entity-picker-modal'
import {
  AvatarThumb,
  RailTriggerButton,
} from '@/src/shared/ui/primitives'
import { showDialog } from '@/src/shared/ui/dialog'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import {
  Radii,
  Space,
  type ThemeMode,
  Typography,
} from '@/src/shared/theme/tokens'

const THEME_OPTIONS: {
  key: ThemeMode
  label: string
  icon: keyof typeof Ionicons.glyphMap
}[] = [
  { key: 'light', label: '낮', icon: 'sunny-outline' },
  { key: 'dark', label: '밤', icon: 'moon-outline' },
  { key: 'system', label: '휴대폰 따라', icon: 'phone-portrait-outline' },
]

const BOOKMARK_ICON: Record<
  BookmarkEntry['kind'],
  keyof typeof Ionicons.glyphMap
> = {
  event: 'book-outline',
  person: 'person-outline',
  country: 'flag-outline',
  historicalCountry: 'flag-outline',
  dynasty: 'git-network-outline',
}

function openBookmark(bookmark: BookmarkEntry) {
  haptics.light()
  if (bookmark.kind === 'event') nav.toEventDetail(bookmark.id)
  else if (bookmark.kind === 'person') nav.toPersonDetail(bookmark.id)
  else if (bookmark.kind === 'country') nav.toCountryDetail(bookmark.id)
  else if (bookmark.kind === 'historicalCountry')
    nav.toHistoricalCountryDetail(bookmark.id)
  else nav.toDynastyDetail(bookmark.id)
}

/** 아래에서 올려 고치는 것 — 한 번에 하나만 */
type EditSheet = 'name' | 'password' | 'server'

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
  const latestManifest = useAppUpdateStore((state) => state.latestManifest)
  const hasUpdate = latestManifest !== null && isNewerRelease(latestManifest)

  // 계정 편집 상태
  const [editSheet, setEditSheet] = useState<EditSheet | null>(null)
  const [displayNameDraft, setDisplayNameDraft] = useState(
    user?.displayName ?? '',
  )
  const [savingName, setSavingName] = useState(false)

  const [heroPickerOpen, setHeroPickerOpen] = useState(false)
  const [heroSearchQ, setHeroSearchQ] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  // 서버 설정 상태
  const [hostDraft, setHostDraft] = useState(apiHostOverride ?? '')
  const [refreshing, setRefreshing] = useState(false)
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

  const confirmLogout = () => {
    showDialog('오늘의 기록은 여기까지?', '서재 불은 꺼 둘게요. 모아 둔 기록은 그대로 있으니 언제든 다시 오세요.', [
      { text: '더 있을래요', style: 'cancel' },
      {
        text: '로그아웃',
        onPress: () => {
          haptics.warning()
          void signOut()
        },
      },
    ], 'bye')
  }

  const handleSaveDisplayName = async () => {
    const trimmed = displayNameDraft.trim()
    if (!trimmed) {
      showDialog('이름이 비어 있어요', '어떻게 불러 드릴지 적어 주세요.', [], 'worried')
      return
    }
    setSavingName(true)
    try {
      await accountApi.updateDisplayName(trimmed)
      await refreshMe()
      haptics.success()
      setEditSheet(null)
    } catch (err) {
      haptics.error()
      showDialog('이름을 바꾸지 못했어요', formatErrorMessage(err))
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
      showDialog('얼굴을 바꾸지 못했어요', formatErrorMessage(err))
    }
  }

  const handleSavePassword = async () => {
    if (!currentPassword || !newPassword) {
      showDialog('비밀번호가 비어 있어요', '지금 비밀번호와 새 비밀번호를 모두 적어 주세요.', [], 'worried')
      return
    }
    if (newPassword.length < 4) {
      showDialog('조금 더 길게요', '새 비밀번호는 네 글자 이상으로 적어 주세요.', [], 'worried')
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
      setEditSheet(null)
      haptics.success()
      showDialog('비밀번호를 바꿨어요', '다음부터 새 비밀번호로 들어오세요.', [], 'happy')
    } catch (err) {
      haptics.error()
      showDialog('비밀번호를 바꾸지 못했어요', formatErrorMessage(err))
    } finally {
      setSavingPassword(false)
    }
  }

  const handleSaveHost = async () => {
    await updateApiHost(hostDraft.trim() || null)
    setPingResult(null)
    await queryClient.invalidateQueries()
    haptics.success()
    setEditSheet(null)
  }

  const handlePingHost = async () => {
    setPinging(true)
    setPingResult(null)
    try {
      const candidate = editSheet === 'server' ? hostDraft.trim() || null : null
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

  const handleRefresh = async () => {
    haptics.light()
    setRefreshing(true)
    try {
      await queryClient.invalidateQueries()
    } finally {
      setRefreshing(false)
    }
  }

  const openHeroPicker = () => {
    setHeroSearchQ('')
    setHeroPickerOpen(true)
  }
  const displayName = user?.displayName || user?.account || '기록자'
  const buildLabel = CURRENT_BUILD_TS
    ? `${new Date(CURRENT_BUILD_TS).toLocaleString('ko-KR', {
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })}에 만든 판`
    : '개발용'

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
          내 서재
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.owner}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="대표 인물 고르기"
            onPress={openHeroPicker}
          >
            <AvatarThumb uri={user?.heroThumbnail} name={displayName} size={84} />
            <View
              style={[
                styles.avatarBadge,
                {
                  backgroundColor: colors.brand.primary,
                  borderColor: colors.bg.canvas,
                },
              ]}
            >
              <Ionicons name="swap-horizontal" size={13} color={colors.brand.onPrimary} />
            </View>
          </Pressable>
          <Text style={[styles.ownerName, { color: colors.text.primary }]}>
            {displayName}
          </Text>
          <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
            {[
              `@${user?.account ?? ''}`,
              user?.heroName ? `${user.heroName}의 얼굴을 빌렸어요` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {user ? (
            <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
              {gradeLabel(user.gradeCode)} ·{' '}
              {user.totalPoints.toLocaleString()}점
            </Text>
          ) : null}
        </View>

        <DetailSection
          icon="bookmark-outline"
          title="모아 둔 기록"
          count={bookmarks.length}
          rightAction={
            bookmarks.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => nav.toBookmarks()}
              >
                <Text style={[Typography.titleSm, { color: colors.brand.primary }]}>
                  모두 보기
                </Text>
              </Pressable>
            ) : undefined
          }
        >
          {bookmarks.length === 0 ? (
            <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
              {keepWords('책갈피를 꽂은 기록이 여기에 모여요. 다시 보고 싶은 사건이나 인물에 꽂아 보세요.')}
            </Text>
          ) : (
            <View>
              {bookmarks.slice(0, 4).map((bookmark, index) => (
                <SettingRow
                  key={bookmark.key}
                  first={index === 0}
                  icon={BOOKMARK_ICON[bookmark.kind]}
                  label={bookmark.title}
                  note={bookmark.subtitle}
                  onPress={() => openBookmark(bookmark)}
                />
              ))}
            </View>
          )}
        </DetailSection>

        <DetailSection icon="color-palette-outline" title="화면 밝기">
          <View style={[styles.themeRow, { backgroundColor: colors.bg.subtle }]}>
            {THEME_OPTIONS.map((option) => {
              const active = mode === option.key
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => {
                    haptics.selection()
                    setMode(option.key)
                  }}
                  style={[
                    styles.themeOption,
                    active && {
                      // 어두운 화면에서는 바탕보다 밝아야 고른 것으로 보인다
                      backgroundColor:
                        colors.scheme === 'dark'
                          ? colors.border.strong
                          : colors.bg.elevated,
                    },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={16}
                    color={active ? colors.brand.primary : colors.text.muted}
                  />
                  <Text
                    style={[
                      Typography.titleSm,
                      { color: active ? colors.text.primary : colors.text.muted },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </DetailSection>

        <DetailSection icon="person-circle-outline" title="내 정보">
          <View>
            <SettingRow
              first
              icon="create-outline"
              label="이름 바꾸기"
              value={displayName}
              onPress={() => {
                setDisplayNameDraft(user?.displayName ?? '')
                setEditSheet('name')
              }}
            />
            <SettingRow
              icon="key-outline"
              label="비밀번호 바꾸기"
              onPress={() => {
                setCurrentPassword('')
                setNewPassword('')
                setEditSheet('password')
              }}
            />
          </View>
        </DetailSection>

        <DetailSection icon="phone-portrait-outline" title="앱">
          <View>
            {Platform.OS !== 'web' ? (
              <SettingRow
                first
                icon="gift-outline"
                label="업데이트"
                note={hasUpdate ? '새 판이 도착해 있어요' : buildLabel}
                value={checkingUpdate ? '알아보는 중' : hasUpdate ? '받기' : '확인'}
                highlight={hasUpdate}
                disabled={checkingUpdate}
                onPress={() => {
                  haptics.light()
                  void checkForUpdate({ manual: true })
                }}
              />
            ) : null}
            <SettingRow
              first={Platform.OS === 'web'}
              icon="refresh-outline"
              label="기록 새로 불러오기"
              note="웹에서 고친 것이 안 보일 때"
              value={refreshing ? '불러오는 중' : undefined}
              disabled={refreshing}
              onPress={() => void handleRefresh()}
            />
            <SettingRow
              icon="wifi-outline"
              label="서버 연결"
              note={resolvedApiUrl}
              onPress={() => {
                setHostDraft(apiHostOverride ?? '')
                setPingResult(null)
                setEditSheet('server')
              }}
            />
          </View>
        </DetailSection>

        <Pressable
          accessibilityRole="button"
          onPress={confirmLogout}
          hitSlop={8}
          style={styles.logout}
        >
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            로그아웃
          </Text>
        </Pressable>
        <Text style={[Typography.caption, styles.version, { color: colors.text.muted }]}>
          파피루스 {appVersion}
          {CURRENT_BUILD_ID ? ` (${CURRENT_BUILD_ID})` : ''}
        </Text>
      </ScrollView>

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="profile"
        onClose={() => setDrawerOpen(false)}
      />

      <BottomSheet
        visible={editSheet === 'name'}
        title="어떻게 불러 드릴까요?"
        onClose={() => setEditSheet(null)}
        footer={
          <SheetButton
            label="이 이름으로"
            loading={savingName}
            disabled={!displayNameDraft.trim()}
            onPress={() => void handleSaveDisplayName()}
          />
        }
      >
        <LineField
          first
          label="이름"
          value={displayNameDraft}
          onChangeText={setDisplayNameDraft}
          placeholder="예: 밤샘하는 사관"
        />
      </BottomSheet>

      <BottomSheet
        visible={editSheet === 'password'}
        title="비밀번호 바꾸기"
        onClose={() => setEditSheet(null)}
        footer={
          <SheetButton
            label="바꾸기"
            loading={savingPassword}
            disabled={!currentPassword || !newPassword}
            onPress={() => void handleSavePassword()}
          />
        }
      >
        <View>
          <LineField
            first
            label="지금 비밀번호"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            multiline={false}
            placeholder="지금 쓰는 비밀번호"
          />
          <LineField
            label="새 비밀번호"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            multiline={false}
            placeholder="네 글자 이상"
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={editSheet === 'server'}
        title="서버 연결"
        onClose={() => setEditSheet(null)}
        footer={
          <View style={styles.actions}>
            <View style={styles.flex}>
              <SheetButton
                tone="quiet"
                label={pinging ? '확인하는 중' : '연결해 보기'}
                loading={pinging}
                onPress={() => void handlePingHost()}
              />
            </View>
            <View style={styles.flex}>
              <SheetButton
                label="이 주소 쓰기"
                disabled={hostDraft.trim() === (apiHostOverride ?? '')}
                onPress={() => void handleSaveHost()}
              />
            </View>
          </View>
        }
      >
        <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
          {keepWords('기록은 컴퓨터의 파피루스 서버에서 가져와요. 비워 두면 앱이 알아서 찾습니다.')}
        </Text>
        <LineField
          first
          label="서버 주소"
          value={hostDraft}
          onChangeText={(nextText) => {
            setHostDraft(nextText)
            setPingResult(null)
          }}
          placeholder={resolvedApiUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          multiline={false}
        />
        {pingResult ? (
          <View style={styles.ping}>
            <Ionicons
              name={pingResult.ok ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={pingResult.ok ? colors.status.success : colors.status.warning}
            />
            <Text
              style={[Typography.bodyMd, styles.flex, { color: colors.text.primary }]}
            >
              {keepWords(
                pingResult.ok
                  ? `잘 연결됐어요 (${(pingResult.latencyMs / 1000).toFixed(2)}초)`
                  : '연결되지 않았어요. 컴퓨터의 서버가 켜져 있는지, 같은 와이파이인지 확인해 주세요.',
              )}
            </Text>
          </View>
        ) : null}
      </BottomSheet>

      <EntityPickerModal
        visible={heroPickerOpen}
        title="누구의 얼굴을 빌릴까요?"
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

function SettingRow({
  icon,
  label,
  note,
  value,
  first = false,
  highlight = false,
  disabled = false,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  note?: string | null
  value?: string
  first?: boolean
  /** 눈여겨볼 것이 있을 때 */
  highlight?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && {
          borderTopWidth: 1,
          borderTopColor: colors.border.hairline,
        },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Ionicons
        name={icon}
        size={19}
        color={highlight ? colors.brand.primary : colors.text.muted}
      />
      <View style={styles.rowText}>
        <Text
          numberOfLines={1}
          style={[Typography.titleMd, { color: colors.text.primary }]}
        >
          {label}
        </Text>
        {note ? (
          <Text
            numberOfLines={1}
            style={[
              Typography.bodySm,
              { color: highlight ? colors.brand.primary : colors.text.muted },
            ]}
          >
            {note}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          numberOfLines={1}
          style={[
            Typography.titleSm,
            styles.rowValue,
            { color: highlight ? colors.brand.primary : colors.text.muted },
          ]}
        >
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.border.strong} />
    </Pressable>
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
    paddingVertical: Space.sm,
  },
  scrollContent: {
    paddingHorizontal: Space.lg,
    paddingBottom: 40,
    gap: Space.md,
  },
  owner: { alignItems: 'center', gap: 4, paddingTop: 10, paddingBottom: 14 },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerName: { fontSize: 22, lineHeight: 30, fontWeight: '800', marginTop: 8 },
  themeRow: { flexDirection: 'row', borderRadius: Radii.md, padding: 4 },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: Radii.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingVertical: 9,
  },
  rowText: { flex: 1, gap: 1 },
  rowValue: { maxWidth: 130 },
  actions: { flexDirection: 'row', gap: 10 },
  ping: { flexDirection: 'row', gap: 8 },
  logout: { alignSelf: 'center', paddingVertical: 8, marginTop: 4 },
  version: { textAlign: 'center' },
})
