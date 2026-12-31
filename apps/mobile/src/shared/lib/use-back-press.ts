import { useCallback, useEffect, useRef } from 'react'
import { BackHandler } from 'react-native'
import { useFocusEffect } from 'expo-router'

/** 안드로이드 뒤로 단추를 화면의 닫기와 똑같이 — 쓰던 글이 말없이 사라지지 않게 */
export function useBackPress(onBack: () => void) {
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          latest.current()
          return true
        },
      )
      return () => subscription.remove()
    }, []),
  )
}
