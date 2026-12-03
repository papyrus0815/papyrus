import React, { useState } from 'react'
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
import { ApiError } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

/**
 * web-admin credential-login.ui.tsx의 역사적 어조 에러 문구 그대로 동기화
 */
function getHistoricalLoginError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return '그대의 신원을 확인할 수 없도다. 아이디와 비밀번호를 다시 확인하시게.'
      case 403:
        return '여기는 허가받은 자만이 들어올 수 있는 곳이니라.'
      case 404:
        return '입구를 찾을 수 없도다. 잠시 후 다시 시도해보시게.'
      case 429:
        return '너무 많은 시도를 하였도다. 잠시 기다렸다가 다시 시도하시게.'
      default:
        return '서버에 문제가 생겼도다. 잠시 후 다시 찾아오시게.'
    }
  }
  if (error instanceof Error && /Network|fetch/i.test(error.message)) {
    return '서버와의 연결에 문제가 생겼도다. 네트워크와 API 주소를 확인하시게.'
  }
  return '입장에 실패하였도다. 잠시 후 다시 시도해보시게.'
}

export default function LoginScreen() {
  const signIn = useAuthStore((s) => s.signIn)
  const resolvedApiUrl = useAuthStore((s) => s.resolvedApiUrl)
  const apiHostOverride = useAuthStore((s) => s.apiHostOverride)
  const updateApiHost = useAuthStore((s) => s.updateApiHost)

  const [account, setAccount] = useState(__DEV__ ? 'admin' : '')
  const [password, setPassword] = useState(__DEV__ ? '1234' : '')
  const [focusedField, setFocusedField] = useState<'account' | 'password' | null>(
    null,
  )
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [showServerPanel, setShowServerPanel] = useState(false)
  const [serverDraft, setServerDraft] = useState(apiHostOverride ?? '')

  const handleLogin = async () => {
    if (!account.trim() || !password) {
      setErrorMsg('아이디와 비밀번호를 모두 입력해주시게.')
      haptics.warning()
      return
    }
    setErrorMsg(null)
    setSubmitting(true)
    try {
      await signIn(account, password)
      haptics.success()
    } catch (err) {
      haptics.error()
      setErrorMsg(getHistoricalLoginError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveServer = async () => {
    await updateApiHost(serverDraft.trim() || null)
    haptics.selection()
    setShowServerPanel(false)
  }

  return (
    <View style={styles.darkCanvas}>
      {/* web-admin 로그인 페이지의 은은한 파티클·앰비언트 글로우 연출 */}
      <View style={[styles.glowOrb, styles.glowTopLeft]} pointerEvents="none" />
      <View style={[styles.glowOrb, styles.glowBottomRight]} pointerEvents="none" />

      <SafeAreaView edges={['top', 'bottom']} style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* web-admin LoginPanel: rgba(24, 24, 27, 0.78) · radius 24px · 1px solid rgba(255,255,255,0.1) */}
            <View style={styles.loginPanel}>
              {/* WelcomeSection */}
              <View style={styles.welcomeBox}>
                <LinearGradient
                  colors={['#7C6CFF', '#48BB78', '#ED8936']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.rainbowAccentPill}
                />
                <Text style={styles.welcomeTitle}>PAPYRUS</Text>
                <Text style={styles.welcomeSubtitle}>
                  관리 콘솔에 로그인하여{'\n'}강력한 도구들을 사용해보세요
                </Text>
              </View>

              {/* CredentialLoginForm */}
              <View style={styles.formStack}>
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.inputLabel,
                      focusedField === 'account' && styles.inputLabelFocused,
                    ]}
                  >
                    ACCOUNT
                  </Text>
                  <View
                    style={[
                      styles.inputWrapper,
                      focusedField === 'account' && styles.inputWrapperFocused,
                    ]}
                  >
                    <View style={styles.inputIcon}>
                      <Ionicons
                        name="person"
                        size={18}
                        color={focusedField === 'account' ? '#00BEFF' : '#9CA3AF'}
                      />
                    </View>
                    <TextInput
                      value={account}
                      onChangeText={setAccount}
                      onFocus={() => setFocusedField('account')}
                      onBlur={() => setFocusedField(null)}
                      placeholder="아이디를 입력하세요"
                      placeholderTextColor="#6B7280"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="next"
                      style={styles.input}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.inputLabel,
                      focusedField === 'password' && styles.inputLabelFocused,
                    ]}
                  >
                    PASSWORD
                  </Text>
                  <View
                    style={[
                      styles.inputWrapper,
                      focusedField === 'password' && styles.inputWrapperFocused,
                    ]}
                  >
                    <View style={styles.inputIcon}>
                      <Ionicons
                        name="lock-closed"
                        size={18}
                        color={focusedField === 'password' ? '#00BEFF' : '#9CA3AF'}
                      />
                    </View>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField(null)}
                      placeholder="비밀번호를 입력하세요"
                      placeholderTextColor="#6B7280"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={() => void handleLogin()}
                      style={styles.input}
                    />
                    <Pressable
                      onPress={() => setShowPassword((p) => !p)}
                      style={styles.eyeBtn}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off' : 'eye'}
                        size={18}
                        color="#9CA3AF"
                      />
                    </Pressable>
                  </View>
                </View>

                {errorMsg ? (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={17} color="#F87171" />
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                ) : null}

                <Pressable
                  disabled={submitting}
                  onPress={() => void handleLogin()}
                  style={({ pressed }) => [
                    styles.submitPressable,
                    { opacity: submitting ? 0.65 : pressed ? 0.9 : 1 },
                  ]}
                >
                  <LinearGradient
                    colors={['#636AF2', '#8B5CF6']}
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

            {/* 하단 API 연결 서버 전환 */}
            <View style={styles.serverWrap}>
              <Pressable
                onPress={() => setShowServerPanel((v) => !v)}
                style={styles.serverToggle}
              >
                <Ionicons name="server-outline" size={13} color="#909099" />
                <Text style={styles.serverLabel}>API: {resolvedApiUrl}</Text>
                <Ionicons
                  name={showServerPanel ? 'chevron-up' : 'chevron-down'}
                  size={13}
                  color="#909099"
                />
              </Pressable>

              {showServerPanel ? (
                <View style={styles.serverCard}>
                  <Text style={styles.serverHint}>
                    커스텀 API 서버 주소 (비우면 동일 Wi-Fi 개발 서버 자동 감지)
                  </Text>
                  <TextInput
                    value={serverDraft}
                    onChangeText={setServerDraft}
                    placeholder="예: http://192.168.0.10:8000"
                    placeholderTextColor="#6B7280"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.serverInput}
                  />
                  <View style={styles.serverBtnRow}>
                    <Pressable
                      onPress={() => {
                        setServerDraft('')
                        void updateApiHost(null)
                        setShowServerPanel(false)
                      }}
                      style={styles.resetBtn}
                    >
                      <Text style={styles.resetBtnText}>자동 감지</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleSaveServer()}
                      style={styles.applyBtn}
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
  darkCanvas: {
    flex: 1,
    backgroundColor: '#0A0A0F', // web index.html 초기 다크 캔버스 동일
  },
  flex: { flex: 1 },
  glowOrb: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
  },
  glowTopLeft: {
    top: -60,
    left: -80,
    backgroundColor: 'rgba(99, 106, 242, 0.14)',
  },
  glowBottomRight: {
    bottom: -70,
    right: -80,
    backgroundColor: 'rgba(0, 190, 255, 0.10)',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.xxl,
    gap: Space.xl,
  },
  loginPanel: {
    backgroundColor: 'rgba(24, 24, 27, 0.84)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    paddingHorizontal: 22,
    paddingVertical: 28,
    gap: 24,
  },
  welcomeBox: {
    alignItems: 'center',
    gap: 8,
  },
  rainbowAccentPill: {
    width: 48,
    height: 4,
    borderRadius: 2,
    marginBottom: 4,
  },
  welcomeTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: '#F9FAFB',
  },
  welcomeSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#A1A1AA',
    textAlign: 'center',
  },
  formStack: {
    gap: 16,
  },
  fieldGroup: {
    gap: 8,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: '#E5E7EB',
  },
  inputLabelFocused: {
    color: '#00BEFF',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 16,
    height: 52,
  },
  inputWrapperFocused: {
    borderColor: 'rgba(0, 190, 255, 0.55)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  inputIcon: {
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#F9FAFB',
    paddingRight: 12,
  },
  eyeBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.40)',
  },
  errorText: {
    ...Typography.caption,
    color: '#FCA5A5',
    flex: 1,
  },
  submitPressable: {
    marginTop: 4,
    borderRadius: 16,
    overflow: 'hidden',
  },
  submitGradient: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  serverWrap: {
    alignItems: 'center',
    gap: 8,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  serverLabel: {
    fontSize: 12,
    color: '#909099',
  },
  serverCard: {
    width: '100%',
    backgroundColor: '#181818',
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    padding: 14,
    gap: 10,
  },
  serverHint: {
    fontSize: 12,
    color: '#A1A1AA',
  },
  serverInput: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 12,
    fontSize: 13,
    color: '#F5F5F5',
  },
  serverBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#262629',
  },
  resetBtnText: {
    fontSize: 12,
    color: '#A1A1AA',
  },
  applyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#636AF2',
  },
  applyBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
})
