import React, { useEffect, useState } from 'react'
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native'

/**
 * 글쇠판이 올라오면 그만큼 자리를 비켜 준다.
 * 화면 끝까지 그리는 안드로이드에서는 시스템이 창을 줄여 주지 않아 두 기기 모두 직접 비켜야 한다.
 */
export function KeyboardRoom({ children }: { children: React.ReactNode }) {
  // 안드로이드는 글쇠판이 내려가도 시스템 막대만큼 틈을 남긴다 — 내려가면 아예 끈다
  const [enabled, setEnabled] = useState(Platform.OS !== 'android')
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined
    const shown = Keyboard.addListener('keyboardDidShow', () => setEnabled(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setEnabled(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding" enabled={enabled}>
      {children}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({ root: { flex: 1 } })
