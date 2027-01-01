import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { type GestureResponderEvent, StyleSheet, View } from 'react-native'
import { haptics } from '@/src/shared/lib/haptics'
import {
  centerOn,
  clampCamera,
  fitCamera,
  groupSpots,
  type MapCamera,
  type MapInsets,
  type MapSize,
  type MapSpot,
  type SpotGroup,
  toScreen,
  toWorldPoint,
  worldSizeAt,
  zoomAround,
} from './map.lib'
import { MapPins, PIN_SIZE } from './map-pins'
import { MapTiles } from './map-tiles'

export interface MapCanvasHandle {
  /** 모든 점이 보이게 되돌린다 */
  fit: () => void
  zoomBy: (step: number) => void
  focus: (spot: MapSpot) => void
}

interface Grip {
  fingers: number
  camera: MapCamera
  left: number
  top: number
  spread: number
}

const MOVE_SLOP = 6
const DOUBLE_TAP_MS = 280
const GLIDE_MS = 320

/** 손가락으로 밀고 벌리는 지도 */
export function MapCanvas<Spot extends MapSpot>({
  ref,
  spots,
  size,
  insets,
  numbered,
  chosenKey,
  cityNames,
  closest,
  describe,
  onChoose,
  onTilesLoad,
  onTilesError,
}: {
  ref?: React.Ref<MapCanvasHandle>
  spots: readonly Spot[]
  size: MapSize
  /** 위아래 글상자에 가려지는 만큼 */
  insets: MapInsets
  numbered: boolean
  chosenKey: string | null
  cityNames: boolean
  closest: number
  describe: (spot: Spot) => string
  onChoose: (spot: Spot) => void
  onTilesLoad?: () => void
  onTilesError?: () => void
}) {
  const [camera, setCamera] = useState(() => fitCamera(spots, size, insets, closest))
  const cameraRef = useRef(camera)
  const gripRef = useRef<Grip | null>(null)
  const startRef = useRef({ left: 0, top: 0 })
  const speedRef = useRef({ left: 0, top: 0, at: 0, vx: 0, vy: 0 })
  const lastTapRef = useRef(0)
  const frameRef = useRef<number | null>(null)
  const originRef = useRef({ left: 0, top: 0 })
  const surfaceRef = useRef<View>(null)

  const show = useCallback((next: MapCamera) => {
    cameraRef.current = next
    setCamera(next)
  }, [])

  const halt = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
  }, [])
  useEffect(() => halt, [halt])

  const glideTo = useCallback(
    (target: MapCamera) => {
      halt()
      const from = cameraRef.current
      const startedAt = Date.now()
      // 세계를 거꾸로 돌지 않고 가까운 쪽으로 간다
      const deltaX = target.x - from.x - Math.round(target.x - from.x)
      const step = () => {
        const progress = Math.min(1, (Date.now() - startedAt) / GLIDE_MS)
        const eased = 1 - (1 - progress) ** 3
        show(
          clampCamera(
            {
              x: from.x + deltaX * eased,
              y: from.y + (target.y - from.y) * eased,
              zoom: from.zoom + (target.zoom - from.zoom) * eased,
            },
            size,
          ),
        )
        frameRef.current = progress < 1 ? requestAnimationFrame(step) : null
      }
      frameRef.current = requestAnimationFrame(step)
    },
    [halt, show, size],
  )

  /** 손을 뗀 뒤에도 미끄러지듯 조금 더 간다 */
  const coast = () => {
    let { vx, vy } = speedRef.current
    if (Date.now() - speedRef.current.at > 60 || Math.hypot(vx, vy) < 0.15) return
    let previous = Date.now()
    const step = () => {
      const now = Date.now()
      const elapsed = Math.min(40, now - previous)
      previous = now
      const world = worldSizeAt(cameraRef.current.zoom)
      show(
        clampCamera(
          {
            ...cameraRef.current,
            x: cameraRef.current.x - (vx * elapsed) / world,
            y: cameraRef.current.y - (vy * elapsed) / world,
          },
          size,
        ),
      )
      const drag = 0.995 ** elapsed
      vx *= drag
      vy *= drag
      frameRef.current = Math.hypot(vx, vy) > 0.03 ? requestAnimationFrame(step) : null
    }
    frameRef.current = requestAnimationFrame(step)
  }

  const readTouches = (touchEvent: GestureResponderEvent) => {
    const active = touchEvent.nativeEvent.touches
    const touches = active && active.length > 0 ? active : [touchEvent.nativeEvent]
    const [first, second] = touches
    const left = second ? (first.pageX + second.pageX) / 2 : first.pageX
    const top = second ? (first.pageY + second.pageY) / 2 : first.pageY
    return {
      fingers: second ? 2 : 1,
      left: left - originRef.current.left,
      top: top - originRef.current.top,
      spread: second
        ? Math.max(1, Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY))
        : 1,
    }
  }

  const grab = (touchEvent: GestureResponderEvent) => {
    halt()
    const touch = readTouches(touchEvent)
    gripRef.current = { ...touch, camera: cameraRef.current }
    startRef.current = touch
    speedRef.current = { left: touch.left, top: touch.top, at: 0, vx: 0, vy: 0 }
  }

  const drag = (touchEvent: GestureResponderEvent) => {
    const touch = readTouches(touchEvent)
    const grip = gripRef.current
    // 손가락 수가 바뀌면 그 자리에서 다시 잡아야 지도가 튀지 않는다
    if (!grip || grip.fingers !== touch.fingers) {
      gripRef.current = { ...touch, camera: cameraRef.current }
      speedRef.current.at = 0
      return
    }
    const speed = speedRef.current
    const now = Date.now()
    const elapsed = now - speed.at
    if (touch.fingers === 1 && speed.at > 0 && elapsed > 0) {
      speed.vx = (touch.left - speed.left) / elapsed
      speed.vy = (touch.top - speed.top) / elapsed
    } else {
      speed.vx = 0
      speed.vy = 0
    }
    Object.assign(speed, { left: touch.left, top: touch.top, at: now })

    const zoomed = zoomAround(
      grip.camera,
      grip.camera.zoom + Math.log2(touch.spread / grip.spread),
      grip,
      size,
    )
    const world = worldSizeAt(zoomed.zoom)
    show(
      clampCamera(
        {
          ...zoomed,
          x: zoomed.x - (touch.left - grip.left) / world,
          y: zoomed.y - (touch.top - grip.top) / world,
        },
        size,
      ),
    )
  }

  const letGo = (touchEvent: GestureResponderEvent) => {
    const wasPinching = gripRef.current?.fingers === 2
    gripRef.current = null
    const { left, top } = readTouches(touchEvent)
    const moved = Math.hypot(left - startRef.current.left, top - startRef.current.top)
    if (wasPinching) return
    if (moved > MOVE_SLOP) {
      coast()
      return
    }
    const now = Date.now()
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      glideTo(zoomAround(cameraRef.current, cameraRef.current.zoom + 1.5, { left, top }, size))
      lastTapRef.current = 0
    } else {
      lastTapRef.current = now
    }
  }

  const pressGroup = (group: SpotGroup<Spot>) => {
    haptics.selection()
    halt()
    const members = group.spots.map(({ spot }) => spot)
    const chosenIndex = members.findIndex((spot) => spot.key === chosenKey)
    const isSpread = members.some(
      (spot) =>
        spot.latitude !== members[0].latitude || spot.longitude !== members[0].longitude,
    )
    // 겹친 점은 벌려 보여 주고, 정말 같은 곳이면 누를 때마다 다음 사건으로 넘긴다
    if (isSpread && cameraRef.current.zoom < closest) {
      glideTo(fitCamera(members, size, insets, closest))
      if (chosenIndex < 0) onChoose(members[0])
    } else {
      onChoose(members[(chosenIndex + 1) % members.length])
    }
  }

  useImperativeHandle(
    ref,
    () => ({
      fit: () => glideTo(fitCamera(spots, size, insets, closest)),
      zoomBy: (step) => {
        const middle = {
          left: size.width / 2,
          top: (insets.top + size.height - insets.bottom) / 2,
        }
        // 고른 곳이 보이면 그곳을 붙잡고 당겨 화면 밖으로 밀려나지 않게 한다
        const chosen = spots.find((spot) => spot.key === chosenKey)
        const place = chosen
          ? toScreen(toWorldPoint(chosen), cameraRef.current, size)
          : middle
        const isVisible =
          place.left > 0 &&
          place.left < size.width &&
          place.top > insets.top - 40 &&
          place.top < size.height - insets.bottom + 20
        glideTo(
          zoomAround(
            cameraRef.current,
            cameraRef.current.zoom + step,
            isVisible ? place : middle,
            size,
          ),
        )
      },
      focus: (spot) =>
        glideTo(centerOn(toWorldPoint(spot), cameraRef.current.zoom, size, insets)),
    }),
    [glideTo, spots, size, insets, closest, chosenKey],
  )

  return (
    <View
      ref={surfaceRef}
      style={[StyleSheet.absoluteFill, styles.clip]}
      onLayout={() =>
        surfaceRef.current?.measureInWindow((left, top) => {
          originRef.current = { left, top }
        })
      }
      onStartShouldSetResponder={() => true}
      // 핀 위에서 밀기 시작하거나 두 손가락이 닿으면 지도가 이어받는다
      onStartShouldSetResponderCapture={(touchEvent) =>
        (touchEvent.nativeEvent.touches?.length ?? 1) > 1
      }
      onTouchStart={(touchEvent) => {
        if ((touchEvent.nativeEvent.touches?.length ?? 1) === 1) {
          startRef.current = readTouches(touchEvent)
        }
      }}
      onMoveShouldSetResponderCapture={(touchEvent) => {
        const touch = readTouches(touchEvent)
        return (
          Math.hypot(
            touch.left - startRef.current.left,
            touch.top - startRef.current.top,
          ) > MOVE_SLOP
        )
      }}
      onResponderTerminationRequest={() => false}
      onResponderGrant={grab}
      onResponderMove={drag}
      onResponderRelease={letGo}
      onResponderTerminate={() => {
        gripRef.current = null
      }}
    >
      <MapTiles
        backdrop
        camera={camera}
        size={size}
        cityNames={cityNames}
        onLoad={onTilesLoad}
        onError={onTilesError}
      />
      <MapPins
        groups={groupSpots(spots, camera, size, PIN_SIZE - 2)}
        numbered={numbered}
        chosenKey={chosenKey}
        describe={describe}
        onPress={pressGroup}
      />
    </View>
  )
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } })
