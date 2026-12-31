import React, { useRef, useState } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useAuthStore } from '@/src/entities/session/auth-store'
import { ApiError, isStandaloneServerUnconfigured } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { BrandMark, Space, Typography } from '@/src/shared/theme/tokens'
import { SheetButton } from '@/src/shared/ui/form-fields'
import { KeyboardRoom } from '@/src/shared/ui/keyboard-room'
import { type MarkMood, PapyrusMark } from '@/src/shared/ui/papyrus-mark'
import { ServerSheet } from '@/src/widgets/server-sheet/server-sheet'

interface LoginProblem {
  text: string
  /** 서버 주소를 고치면 풀릴 수 있는 문제 */
  isServer: boolean
}

function describeProblem(error: unknown): LoginProblem {
  if (error instanceof ApiError) {
    if (error.status === 401)
      return { text: '아이디나 비밀번호가 맞지 않아요.', isServer: false }
    if (error.status === 403)
      return { text: '이 계정으로는 들어올 수 없어요.', isServer: false }
    if (error.status === 429)
      return {
        text: '여러 번 틀려서 잠시 쉬어야 해요. 조금 뒤에 다시 해 주세요.',
        isServer: false,
      }
    return {
      text: `서버가 제대로 대답하지 않아요. (${error.status})`,
      isServer: true,
    }
  }
  return {
    text: '서버에 닿지 못했어요. 컴퓨터의 서버가 켜져 있는지, 같은 와이파이인지 확인해 주세요.',
    isServer: true,
  }
}

export default function LoginScreen() {
  const { colors } = useTheme()
  const signIn = useAuthStore((state) => state.signIn)
  const passwordRef = useRef<TextInput>(null)

  const [account, setAccount] = useState(__DEV__ ? 'admin' : '')
  const [password, setPassword] = useState(__DEV__ ? '1234' : '')
  const [showPassword, setShowPassword] = useState(false)
  const [typingPassword, setTypingPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState<LoginProblem | null>(null)
  const [serverOpen, setServerOpen] = useState(false)
  const needsServer = isStandaloneServerUnconfigured()

  const handleLogin = async () => {
    if (submitting) return
    if (needsServer) {
      setServerOpen(true)
      return
    }
    if (!account.trim() || !password) {
      setProblem({ text: '아이디와 비밀번호를 모두 적어 주세요.', isServer: false })
      haptics.warning()
      return
    }
    setProblem(null)
    setSubmitting(true)
    try {
      await signIn(account, password)
      haptics.success()
      nav.toHome()
    } catch (err) {
      haptics.error()
      setProblem(describeProblem(err))
    } finally {
      setSubmitting(false)
    }
  }

  // 비밀번호를 치는 동안은 눈을 감고, 보이게 해 두면 같이 본다
  const mood: MarkMood = problem
    ? 'sorry'
    : typingPassword && !showPassword
      ? 'bye'
      : 'happy'

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.flex, { backgroundColor: colors.bg.canvas }]}
    >
      <KeyboardRoom>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.main}>
            <View style={styles.mark}>
              <PapyrusMark size={74} mood={mood} />
            </View>
            <Text style={[styles.hello, { color: colors.text.primary }]}>
              어서 오세요
            </Text>
            <Text style={[Typography.bodyLg, { color: colors.text.muted }]}>
              오늘은 어떤 역사를 펼쳐 볼까요?
            </Text>

            <View style={styles.fields}>
              <LoginField
                label="아이디"
                value={account}
                onChangeText={(nextText) => {
                  setAccount(nextText)
                  setProblem(null)
                }}
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <LoginField
                ref={passwordRef}
                label="비밀번호"
                value={password}
                onChangeText={(nextText) => {
                  setPassword(nextText)
                  setProblem(null)
                }}
                onFocus={() => setTypingPassword(true)}
                onBlur={() => setTypingPassword(false)}
                secureTextEntry={!showPassword}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="done"
                onSubmitEditing={() => void handleLogin()}
                right={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword ? '비밀번호 가리기' : '비밀번호 보기'
                    }
                    hitSlop={12}
                    onPress={() => setShowPassword((shown) => !shown)}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                      size={20}
                      color={colors.text.muted}
                    />
                  </Pressable>
                }
              />
            </View>

            {/* 자리를 늘 비워 둬서 안내가 떠도 단추가 밀리지 않는다 */}
            <View accessibilityLiveRegion="polite" style={styles.problem}>
              {problem ? (
                <Text style={[Typography.bodyMd, { color: colors.text.danger }]}>
                  {keepWords(problem.text)}
                </Text>
              ) : null}
            </View>

            <SheetButton
              label={submitting ? '문을 여는 중' : '로그인'}
              loading={submitting}
              onPress={() => void handleLogin()}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setServerOpen(true)}
            style={styles.server}
          >
            <Text
              style={[
                Typography.titleSm,
                {
                  color:
                    needsServer || problem?.isServer
                      ? colors.brand.primary
                      : colors.text.muted,
                },
              ]}
            >
              {needsServer ? '먼저 서버 주소를 알려 주세요' : '서버 연결'}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardRoom>
      {serverOpen ? (
        <ServerSheet
          onClose={() => {
            setServerOpen(false)
            setProblem(null)
          }}
        />
      ) : null}
    </SafeAreaView>
  )
}

/** 상자 없이 밑줄 하나 — 쓰는 줄만 진해진다 */
function LoginField({
  ref,
  label,
  right,
  onFocus,
  onBlur,
  ...inputProps
}: Omit<TextInputProps, 'style'> & {
  ref?: React.Ref<TextInput>
  label: string
  right?: React.ReactNode
}) {
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  return (
    <View
      style={[
        styles.field,
        { borderBottomColor: focused ? colors.brand.primary : colors.border.strong },
      ]}
    >
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.text.muted}
        autoCapitalize="none"
        autoCorrect={false}
        {...inputProps}
        onFocus={(focusEvent) => {
          setFocused(true)
          onFocus?.(focusEvent)
        }}
        onBlur={(blurEvent) => {
          setFocused(false)
          onBlur?.(blurEvent)
        }}
        style={[styles.input, { color: colors.text.primary }]}
      />
      {right}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 28, paddingBottom: Space.md },
  main: {
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    paddingVertical: Space.xxl,
  },
  mark: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
    backgroundColor: BrandMark.background,
  },
  hello: {
    fontSize: 30,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  fields: { marginTop: 30, gap: 10 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: 1.5,
  },
  input: { flex: 1, height: 54, padding: 0, fontSize: 17 },
  problem: { minHeight: 56, justifyContent: 'center', paddingVertical: 8 },
  server: { alignSelf: 'center', paddingVertical: 10 },
})
