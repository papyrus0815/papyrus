import React, { useEffect, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
} from 'react-native'
import * as SplashScreen from 'expo-splash-screen'
import { BrandMark } from '@/src/shared/theme/tokens'
import { PapyrusMark } from '@/src/shared/ui/papyrus-mark'

/** app.json의 expo-splash-screen imageWidth와 같아야 이어질 때 튀지 않는다 */
const MARK_SIZE = 180
/** 이보다 오래 걸리면 무엇을 하는 중인지 알려 준다 */
const SLOW_BOOT_MS = 2200

const WAITING_LINES = [
  '서고 문을 여는 중이에요',
  '두루마리의 먼지를 털고 있어요',
  '사관을 깨우고 있어요',
]

/**
 * 앱을 켤 때 — 휴대폰이 보여 주는 말린 두루마리를 이어받아 펼친다.
 * 준비가 먼저 끝나도 한 번은 다 펼치고, 늦으면 기다리는 말을 띄운다.
 */
export function LaunchSplash({
  ready,
  onDone,
}: {
  ready: boolean
  onDone: () => void
}) {
  const [open] = useState(() => new Animated.Value(0))
  const [face] = useState(() => new Animated.Value(0))
  const [blink] = useState(() => new Animated.Value(1))
  const [caption] = useState(() => new Animated.Value(0))
  const [curtain] = useState(() => new Animated.Value(1))
  const [opened, setOpened] = useState(false)
  const [waitingLine, setWaitingLine] = useState<string | null>(null)

  useEffect(() => {
    let running: Animated.CompositeAnimation | null = null
    let cancelled = false
    const fade = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      })
    const unroll = (reduceMotion: boolean) => {
      if (cancelled) return
      running = reduceMotion
        ? Animated.parallel([
            fade(open, 1, 1),
            fade(face, 1, 1),
            fade(caption, 1, 1),
            Animated.delay(500),
          ])
        : Animated.sequence([
            Animated.delay(120),
            Animated.parallel([
              Animated.spring(open, {
                toValue: 1,
                speed: 11,
                bounciness: 9,
                useNativeDriver: true,
              }),
              Animated.sequence([Animated.delay(230), fade(face, 1, 160)]),
              Animated.sequence([Animated.delay(280), fade(caption, 1, 240)]),
              Animated.sequence([
                Animated.delay(620),
                fade(blink, 0.1, 70),
                fade(blink, 1, 110),
              ]),
            ]),
          ])
      running.start(({ finished }) => {
        if (finished) setOpened(true)
      })
    }
    AccessibilityInfo.isReduceMotionEnabled()
      .then(unroll)
      .catch(() => unroll(false))
    const slowTimer = setTimeout(
      () =>
        setWaitingLine(
          WAITING_LINES[Math.floor(Math.random() * WAITING_LINES.length)],
        ),
      SLOW_BOOT_MS,
    )
    return () => {
      cancelled = true
      running?.stop()
      clearTimeout(slowTimer)
    }
  }, [open, face, blink, caption])

  useEffect(() => {
    if (!opened || !ready) return undefined
    const leaving = Animated.timing(curtain, {
      toValue: 0,
      duration: 240,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    })
    leaving.start(({ finished }) => {
      if (finished) onDone()
    })
    return () => leaving.stop()
  }, [opened, ready, curtain, onDone])

  return (
    <Animated.View
      accessibilityLabel="파피루스를 여는 중"
      onLayout={() => {
        void SplashScreen.hideAsync().catch(() => undefined)
      }}
      style={[StyleSheet.absoluteFill, styles.root, { opacity: curtain }]}
    >
      <PapyrusMark size={MARK_SIZE} open={open} face={face} blink={blink} />
      <Animated.View style={[styles.caption, { opacity: caption }]}>
        <Text style={styles.name}>파피루스</Text>
        <Text style={styles.line}>{waitingLine ?? '역사책을 주머니에'}</Text>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BrandMark.background,
  },
  // 로고가 화면 한가운데 남도록 글은 흐름에서 뺀다
  caption: {
    position: 'absolute',
    top: '50%',
    marginTop: MARK_SIZE / 2 + 2,
    alignItems: 'center',
    gap: 4,
  },
  name: {
    fontSize: 27,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: BrandMark.roll,
  },
  line: { fontSize: 14.5, lineHeight: 21, color: BrandMark.softText },
})
