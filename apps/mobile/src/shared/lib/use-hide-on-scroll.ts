import { useCallback, useRef, useState } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

/** 읽어 내려갈 때는 떠 있는 단추가 글을 가리지 않게 비켜 주고, 올리면 다시 나온다 */
export function useHideOnScroll() {
  const [hidden, setHidden] = useState(false)
  const lastOffsetRef = useRef(0)
  const onScroll = useCallback(
    (scrollEvent: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = scrollEvent.nativeEvent.contentOffset.y
      const delta = offsetY - lastOffsetRef.current
      if (Math.abs(delta) < 12 && offsetY > 40) return
      lastOffsetRef.current = offsetY
      setHidden(delta > 0 && offsetY > 40)
    },
    [],
  )
  return { hidden, onScroll }
}
