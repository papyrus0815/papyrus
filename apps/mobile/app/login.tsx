import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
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
import {
  type LastVisitor,
  readLastVisitor,
  saveLastVisitor,
} from '@/src/shared/lib/storage'
import { keepWords } from '@/src/shared/lib/text'
import { LightPalette, Radii, Space, Typography } from '@/src/shared/theme/tokens'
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

/** 밝기 설정과 상관없이 늘 흰 바탕에 검정과 회색만 쓴다 */
const INK = LightPalette.brand.primary
const SOFT = LightPalette.text.muted
const PAPER = LightPalette.bg.elevated
const MARK_LINE = { ink: INK, cheek: LightPalette.border.default }

/** 이만큼 적으면 눈길이 오른쪽 끝까지 간다 */
const LOOK_CHARS = 16

export default function LoginScreen() {
  const signIn = useAuthStore((state) => state.signIn)
  const passwordRef = useRef<TextInput>(null)

  const [visitor, setVisitor] = useState<LastVisitor | null>(null)
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [writing, setWriting] = useState<'account' | 'password' | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState<LoginProblem | null>(null)
  const [serverOpen, setServerOpen] = useState(false)
  const [keyboardUp, setKeyboardUp] = useState(false)
  const [look] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }))
  const needsServer = isStandaloneServerUnconfigured()

  useEffect(() => {
    let left = false
    void readLastVisitor().then((found) => {
      if (left || !found) return
      setVisitor(found)
      // 그새 적기 시작했으면 건드리지 않는다
      setAccount((typed) => typed || found.account)
    })
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardUp(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardUp(false))
    return () => {
      left = true
      shown.remove()
      hidden.remove()
    }
  }, [])

  // 적는 글자를 눈으로 따라간다
  const writtenLength =
    writing === 'account' ? account.length : writing ? password.length : 0
  useEffect(() => {
    Animated.timing(look, {
      toValue: writing
        ? { x: Math.min(writtenLength / LOOK_CHARS, 1) * 2 - 1, y: 1 }
        : { x: 0, y: 0 },
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start()
  }, [look, writing, writtenLength])

  const handleLogin = async () => {
    if (submitting) return
    if (needsServer) {
      setServerOpen(true)
      return
    }
    if (!account.trim() || !password) {
      setProblem({
        text: account.trim()
          ? '비밀번호를 적어 주세요.'
          : password
            ? '아이디를 적어 주세요.'
            : '아이디와 비밀번호를 적어 주세요.',
        isServer: false,
      })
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

  const clearAccount = () => {
    haptics.selection()
    setAccount('')
    setProblem(null)
    setVisitor(null)
    // 지웠으면 다음에도 이 이름을 부르지 않는다
    void saveLastVisitor(null)
  }

  // 비밀번호를 치는 동안은 눈을 감고, 보이게 해 두면 같이 본다
  const mood: MarkMood = problem
    ? 'sorry'
    : writing === 'password' && !showPassword
      ? 'bye'
      : 'happy'
  const isReturning = visitor !== null && account.trim() === visitor.account

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.root}>
      <KeyboardRoom>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.main}>
            <View style={styles.welcome}>
              {/* 글쇠판이 올라오면 단추까지 한눈에 들어오게 줄인다 */}
              <PapyrusMark
                size={keyboardUp ? 112 : 188}
                mood={mood}
                look={look}
                line={MARK_LINE}
              />
              <Text style={styles.hello}>
                {keepWords(
                  isReturning ? `${visitor.name}님, 또 만났네요` : '어서 오세요',
                )}
              </Text>
              {keyboardUp ? null : (
                <Text style={[Typography.bodyLg, styles.soft]}>
                  오늘은 어떤 역사를 펼쳐 볼까요?
                </Text>
              )}
            </View>

            <LoginField
              label="아이디"
              value={account}
              onChangeText={(nextText) => {
                setAccount(nextText)
                setProblem(null)
              }}
              onFocus={() => setWriting('account')}
              onBlur={() => setWriting(null)}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
              right={
                account ? (
                  <FieldIcon
                    icon="close"
                    label="아이디 지우기"
                    onPress={clearAccount}
                  />
                ) : null
              }
            />
            <LoginField
              ref={passwordRef}
              label="비밀번호"
              value={password}
              onChangeText={(nextText) => {
                setPassword(nextText)
                setProblem(null)
              }}
              onFocus={() => setWriting('password')}
              onBlur={() => setWriting(null)}
              secureTextEntry={!showPassword}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="done"
              // 틀렸을 때 바로 고쳐 쓸 수 있게 이 칸에 남는다
              submitBehavior="submit"
              onSubmitEditing={() => void handleLogin()}
              right={
                <FieldIcon
                  icon={showPassword ? 'eye-outline' : 'eye-off-outline'}
                  label={showPassword ? '비밀번호 가리기' : '비밀번호 보기'}
                  onPress={() => setShowPassword((shown) => !shown)}
                />
              }
            />

            {/* 자리를 늘 비워 둬서 안내가 떠도 단추가 밀리지 않는다 */}
            <View accessibilityLiveRegion="polite" style={styles.problem}>
              {problem ? (
                <Text style={[Typography.titleSm, styles.problemText]}>
                  {keepWords(problem.text)}
                </Text>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: submitting }}
              disabled={submitting}
              onPress={() => void handleLogin()}
              style={({ pressed }) => [
                styles.enter,
                (pressed || submitting) && styles.dimmed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={PAPER} />
              ) : null}
              <Text style={styles.enterText}>
                {submitting ? '문을 여는 중' : '로그인'}
              </Text>
            </Pressable>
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
                needsServer || problem?.isServer ? styles.serverUrgent : styles.soft,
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

function FieldIcon({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      onPress={onPress}
    >
      <Ionicons name={icon} size={20} color={SOFT} />
    </Pressable>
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
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.field, focused && styles.fieldFocused]}>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={SOFT}
        selectionColor={LightPalette.border.strong}
        cursorColor={INK}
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
        style={styles.input}
      />
      {right}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER },
  content: { flexGrow: 1, paddingHorizontal: 32, paddingBottom: Space.md },
  main: {
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    paddingVertical: Space.md,
  },
  welcome: { alignItems: 'center', marginBottom: 22 },
  hello: {
    fontSize: 27,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.7,
    textAlign: 'center',
    color: INK,
  },
  soft: { color: SOFT },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: LightPalette.border.default,
  },
  fieldFocused: { borderBottomColor: INK },
  input: {
    flex: 1,
    height: 54,
    padding: 0,
    fontSize: 17,
    fontWeight: '600',
    color: INK,
  },
  problem: { minHeight: 54, justifyContent: 'center', paddingVertical: 8 },
  problemText: { color: INK },
  enter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    height: 56,
    borderRadius: Radii.pill,
    backgroundColor: INK,
  },
  enterText: { fontSize: 17, fontWeight: '800', color: PAPER },
  dimmed: { opacity: 0.8 },
  server: { alignSelf: 'center', paddingVertical: 10 },
  serverUrgent: { color: INK, textDecorationLine: 'underline' },
})
