import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { useAuthStore } from '@/src/entities/session/auth-store'
import {
  ApiError,
  getApiBaseUrl,
  isStandaloneServerUnconfigured,
  normalizeApiHostUrl,
  pingApiServer,
  type ServerPingResult,
} from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

function getCleanLoginError(error: unknown): string {
  const currentUrl = getApiBaseUrl()
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return '아이디 또는 비밀번호가 일치하지 않습니다.'
      case 403:
        return '접근 권한이 없는 계정입니다. (403)'
      case 404:
        return `로그인 경로를 찾을 수 없습니다. 서버 주소(${currentUrl})를 확인해 주세요.`
      case 429:
        return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.'
      default:
        return `서버(${currentUrl}) 오류가 발생했습니다. (${error.status})`
    }
  }
  if (
    error instanceof Error &&
    (error.name === 'AbortError' || /Network|fetch|aborted/i.test(error.message))
  ) {
    const isEmulatorLoopback = /10\.0\.2\.2|localhost|127\.0\.0\.1/.test(currentUrl)
    if (isEmulatorLoopback) {
      return `현재 주소가 에뮬레이터용(${currentUrl})입니다. 아래 서버 설정에 PC의 Wi-Fi IP(예: 172.30.1.7:8000)를 입력해 주세요.`
    }
    return `서버(${currentUrl})에 연결할 수 없습니다. 스마트폰과 서버가 같은 네트워크인지 확인해 주세요.`
  }
  return '로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
}

export default function LoginScreen() {
  const { colors } = useTheme()
  const signIn = useAuthStore((state) => state.signIn)
  const resolvedApiUrl = useAuthStore((state) => state.resolvedApiUrl)
  const apiHostOverride = useAuthStore((state) => state.apiHostOverride)
  const updateApiHost = useAuthStore((state) => state.updateApiHost)

  const needsStandaloneHostSetup = isStandaloneServerUnconfigured()

  const [account, setAccount] = useState(__DEV__ ? 'admin' : '')
  const [password, setPassword] = useState(__DEV__ ? '1234' : '')
  const [focusedField, setFocusedField] = useState<'account' | 'password' | null>(
    null,
  )
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [showServerPanel, setShowServerPanel] = useState(needsStandaloneHostSetup)
  const [serverDraft, setServerDraft] = useState(apiHostOverride ?? '')
  const [pinging, setPinging] = useState(false)
  const [pingResult, setPingResult] = useState<ServerPingResult | null>(null)

  useEffect(() => {
    setServerDraft(apiHostOverride ?? '')
  }, [apiHostOverride])

  useEffect(() => {
    if (needsStandaloneHostSetup) {
      setShowServerPanel(true)
    }
  }, [needsStandaloneHostSetup])

  const handleLogin = async () => {
    if (!account.trim() || !password) {
      setErrorMsg('아이디와 비밀번호를 모두 입력해 주세요.')
      haptics.warning()
      return
    }
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const normalizedDraft = normalizeApiHostUrl(serverDraft)
      if (normalizedDraft && normalizedDraft !== apiHostOverride) {
        await updateApiHost(normalizedDraft)
      }
      await signIn(account, password)
      haptics.success()
      nav.toHome()
    } catch (err) {
      haptics.error()
      setErrorMsg(getCleanLoginError(err))
      if (!(err instanceof ApiError && err.status === 401)) {
        setShowServerPanel(true)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleTestServer = async () => {
    setPinging(true)
    setPingResult(null)
    try {
      const result = await pingApiServer(serverDraft.trim() || null)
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

  const handleSaveServer = async () => {
    await updateApiHost(serverDraft.trim() || null)
    setPingResult(null)
    haptics.selection()
    setShowServerPanel(false)
  }

  return (
    <View style={[styles.canvas, { backgroundColor: colors.bg.canvas }]}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.loginCard,
                {
                  backgroundColor: colors.bg.elevated,
                  borderColor: colors.border.default,
                },
              ]}
            >
              <View style={styles.welcomeBox}>
                <View
                  style={[
                    styles.brandSquircle,
                    { backgroundColor: colors.brand.primarySoft },
                  ]}
                >
                  <Ionicons
                    name="book-outline"
                    size={26}
                    color={colors.brand.primary}
                  />
                </View>
                <Text style={[styles.welcomeTitle, { color: colors.text.primary }]}>
                  Papyrus
                </Text>
                <Text style={[styles.welcomeSubtitle, { color: colors.text.secondary }]}>
                  역사 지식 아카이브
                </Text>
              </View>

              <View style={styles.formStack}>
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.inputLabel,
                      {
                        color:
                          focusedField === 'account'
                            ? colors.brand.primary
                            : colors.text.secondary,
                      },
                    ]}
                  >
                    아이디
                  </Text>
                  <View
                    style={[
                      styles.inputWrapper,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor:
                          focusedField === 'account'
                            ? colors.brand.primary
                            : colors.border.default,
                      },
                    ]}
                  >
                    <View style={styles.inputIcon}>
                      <Ionicons
                        name="person-outline"
                        size={18}
                        color={
                          focusedField === 'account'
                            ? colors.brand.primary
                            : colors.text.muted
                        }
                      />
                    </View>
                    <TextInput
                      value={account}
                      onChangeText={setAccount}
                      onFocus={() => setFocusedField('account')}
                      onBlur={() => setFocusedField(null)}
                      placeholder="아이디 입력"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="next"
                      style={[styles.input, { color: colors.text.primary }]}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.inputLabel,
                      {
                        color:
                          focusedField === 'password'
                            ? colors.brand.primary
                            : colors.text.secondary,
                      },
                    ]}
                  >
                    비밀번호
                  </Text>
                  <View
                    style={[
                      styles.inputWrapper,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor:
                          focusedField === 'password'
                            ? colors.brand.primary
                            : colors.border.default,
                      },
                    ]}
                  >
                    <View style={styles.inputIcon}>
                      <Ionicons
                        name="lock-closed-outline"
                        size={18}
                        color={
                          focusedField === 'password'
                            ? colors.brand.primary
                            : colors.text.muted
                        }
                      />
                    </View>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField(null)}
                      placeholder="비밀번호 입력"
                      placeholderTextColor={colors.text.muted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={() => void handleLogin()}
                      style={[styles.input, { color: colors.text.primary }]}
                    />
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      style={styles.eyeBtn}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={18}
                        color={colors.text.muted}
                      />
                    </Pressable>
                  </View>
                </View>

                {errorMsg ? (
                  <View
                    style={[
                      styles.errorBox,
                      {
                        backgroundColor: colors.status.dangerSoft,
                        borderColor: colors.status.danger,
                      },
                    ]}
                  >
                    <Ionicons
                      name="alert-circle-outline"
                      size={17}
                      color={colors.status.danger}
                    />
                    <Text style={[styles.errorText, { color: colors.text.danger }]}>
                      {errorMsg}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  disabled={submitting}
                  onPress={() => void handleLogin()}
                  style={({ pressed }) => [
                    styles.submitPressable,
                    {
                      opacity: submitting ? 0.65 : 1,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[colors.brand.primary, colors.brand.secondary]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.submitGradient}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitText}>로그인</Text>
                    )}
                  </LinearGradient>
                </Pressable>
              </View>
            </View>

            {/* 하단 서버 연결 패널 */}
            <View style={styles.serverWrap}>
              <Pressable
                onPress={() => setShowServerPanel((visible) => !visible)}
                style={[
                  styles.serverToggle,
                  {
                    backgroundColor: colors.bg.elevated,
                    borderColor: colors.border.default,
                  },
                ]}
              >
                <Ionicons
                  name="server-outline"
                  size={13}
                  color={colors.text.muted}
                />
                <Text style={[styles.serverLabel, { color: colors.text.secondary }]}>
                  서버: {resolvedApiUrl}
                </Text>
                <Ionicons
                  name={showServerPanel ? 'chevron-up' : 'chevron-down'}
                  size={13}
                  color={colors.text.muted}
                />
              </Pressable>

              {showServerPanel ? (
                <View
                  style={[
                    styles.serverCard,
                    {
                      backgroundColor: colors.bg.elevated,
                      borderColor: colors.border.default,
                    },
                  ]}
                >
                  {needsStandaloneHostSetup ? (
                    <View
                      style={[
                        styles.standaloneNotice,
                        {
                          backgroundColor: colors.brand.primarySoft,
                          borderColor: colors.brand.primaryBorder,
                        },
                      ]}
                    >
                      <Ionicons
                        name="information-circle-outline"
                        size={15}
                        color={colors.brand.primary}
                      />
                      <Text
                        style={[
                          styles.standaloneNoticeText,
                          { color: colors.text.primary },
                        ]}
                      >
                        스마트폰과 동일한 Wi-Fi에 있는 서버 IP(예: 172.30.1.7:8000) 또는 도메인을 입력해 주세요.
                      </Text>
                    </View>
                  ) : null}

                  <Text style={[styles.serverHint, { color: colors.text.muted }]}>
                    연결할 Papyrus API 서버 주소
                  </Text>
                  <TextInput
                    value={serverDraft}
                    onChangeText={(nextText) => {
                      setServerDraft(nextText)
                      if (pingResult) setPingResult(null)
                    }}
                    placeholder="예: 172.30.1.7:8000 또는 api.papyrus.example.com"
                    placeholderTextColor={colors.text.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={[
                      styles.serverInput,
                      {
                        backgroundColor: colors.bg.subtle,
                        borderColor: colors.border.default,
                        color: colors.text.primary,
                      },
                    ]}
                  />

                  {pingResult ? (
                    <View
                      style={[
                        styles.pingBanner,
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
                        name={pingResult.ok ? 'checkmark-circle' : 'warning'}
                        size={15}
                        color={
                          pingResult.ok
                            ? colors.status.success
                            : colors.status.warning
                        }
                      />
                      <Text
                        style={[
                          styles.pingBannerText,
                          {
                            color: pingResult.ok
                              ? colors.text.success
                              : colors.text.primary,
                          },
                        ]}
                      >
                        {pingResult.message}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.serverBtnRow}>
                    <Pressable
                      onPress={() => {
                        setServerDraft('')
                        setPingResult(null)
                        void updateApiHost(null)
                        setShowServerPanel(false)
                      }}
                      style={[
                        styles.resetBtn,
                        { backgroundColor: colors.bg.subtle },
                      ]}
                    >
                      <Text
                        style={[styles.resetBtnText, { color: colors.text.secondary }]}
                      >
                        기본값
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={pinging}
                      onPress={() => void handleTestServer()}
                      style={[
                        styles.testBtn,
                        {
                          backgroundColor: colors.bg.subtle,
                          borderColor: colors.border.default,
                        },
                      ]}
                    >
                      {pinging ? (
                        <ActivityIndicator size="small" color={colors.brand.primary} />
                      ) : (
                        <Text
                          style={[styles.testBtnText, { color: colors.text.primary }]}
                        >
                          연결 확인
                        </Text>
                      )}
                    </Pressable>
                    <Pressable
                      onPress={() => void handleSaveServer()}
                      style={[
                        styles.applyBtn,
                        { backgroundColor: colors.brand.primary },
                      ]}
                    >
                      <Text style={styles.applyBtnText}>적용</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
  },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.xxl,
    gap: Space.lg,
  },
  loginCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingVertical: 28,
    gap: 22,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 14,
    elevation: 2,
  },
  welcomeBox: {
    alignItems: 'center',
    gap: 5,
  },
  brandSquircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  welcomeTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  welcomeSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  formStack: {
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    paddingLeft: 2,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radii.md,
    height: 48,
  },
  inputIcon: {
    width: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '500',
    paddingRight: 12,
  },
  eyeBtn: {
    width: 42,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  errorText: {
    ...Typography.caption,
    flex: 1,
  },
  submitPressable: {
    marginTop: 4,
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  submitGradient: {
    height: 48,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  serverWrap: {
    alignItems: 'center',
    gap: 8,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  serverLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  serverCard: {
    width: '100%',
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  serverHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  standaloneNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  standaloneNoticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  pingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  pingBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  serverInput: {
    height: 42,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  serverBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.sm,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  testBtn: {
    minWidth: 74,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  applyBtn: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: Radii.sm,
  },
  applyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
})
