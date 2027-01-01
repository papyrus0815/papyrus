import React, { useMemo, useRef, useState } from 'react'
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { EventItem } from '@/src/shared/api/types'
import { formatEventPeriodShort } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { DialogHost } from '@/src/shared/ui/dialog'
import { SheetButton } from '@/src/shared/ui/form-fields'
import type { MapSize } from '@/src/shared/ui/map/map.lib'
import { MapCanvas, type MapCanvasHandle } from '@/src/shared/ui/map/map-canvas'
import { type EventMapPlan, type EventSpot, startsWithCityNames } from './event-map.lib'

const SINGLE_ZOOM = 6
const JOURNEY_ZOOM = 9

function openMapApp(spot: EventSpot) {
  const at = `${spot.latitude},${spot.longitude}`
  const label = encodeURIComponent(spot.event.location || spot.event.title)
  void Linking.openURL(
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?ll=${at}&q=${label}`
      : `https://www.google.com/maps/search/?api=1&query=${at}`,
  )
}

/** 지도 크게 보기 — 묶음 사건은 일어난 차례대로 짚어 간다 */
export function EventMapViewer({
  event,
  plan,
  onClose,
}: {
  event: EventItem
  plan: EventMapPlan
  onClose: () => void
}) {
  const { colors } = useTheme()
  const safeArea = useSafeAreaInsets()
  const mapRef = useRef<MapCanvasHandle>(null)
  const [size, setSize] = useState<MapSize | null>(null)
  const [cardHeight, setCardHeight] = useState(0)
  const [chosenIndex, setChosenIndex] = useState(0)
  const [cityNames, setCityNames] = useState(() => startsWithCityNames(event))
  const [tilesFailed, setTilesFailed] = useState(false)

  const { spots, isJourney } = plan
  const chosen = spots[chosenIndex]
  const topRoom = safeArea.top + 60
  const mapInsets = useMemo(
    () => ({ top: topRoom + 24, right: 44, bottom: cardHeight + 40, left: 44 }),
    [topRoom, cardHeight],
  )
  const floating = {
    backgroundColor: colors.bg.floating,
    borderColor: colors.border.default,
  }

  const step = (delta: number) => {
    haptics.selection()
    const next = (chosenIndex + delta + spots.length) % spots.length
    setChosenIndex(next)
    mapRef.current?.focus(spots[next])
  }

  const roundButton = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      style={({ pressed }) => [styles.round, floating, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={colors.text.primary} />
    </Pressable>
  )

  const place = [chosen.event.location, chosen.event.locationNote]
    .filter(Boolean)
    .join('  ')

  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <DialogHost />
      <View
        style={[styles.root, { backgroundColor: colors.bg.subtle }]}
        onLayout={(layoutEvent) => {
          const { width, height } = layoutEvent.nativeEvent.layout
          setSize({ width, height })
        }}
      >
        {/* 아래 글상자 높이를 알아야 가리지 않게 맞출 수 있다 */}
        {size && cardHeight > 0 ? (
          <MapCanvas
            key={`${size.width}x${size.height}`}
            ref={mapRef}
            spots={spots}
            size={size}
            insets={mapInsets}
            numbered={isJourney}
            chosenKey={chosen.key}
            cityNames={cityNames}
            closest={isJourney ? JOURNEY_ZOOM : SINGLE_ZOOM}
            describe={(spot) => spot.event.title}
            onChoose={(spot) => setChosenIndex(spots.indexOf(spot))}
            onTilesLoad={() => setTilesFailed(false)}
            onTilesError={() => setTilesFailed(true)}
          />
        ) : null}

        <View
          pointerEvents="box-none"
          style={[styles.top, { paddingTop: safeArea.top + 10 }]}
        >
          {roundButton('close', '지도 닫기', onClose)}
          <View pointerEvents="none" style={styles.flex}>
            {tilesFailed ? (
              <Text
                style={[
                  Typography.bodySm,
                  styles.notice,
                  floating,
                  { color: colors.text.secondary },
                ]}
              >
                지도 그림을 불러오지 못했어요
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="오늘날 도시 이름"
            accessibilityState={{ checked: cityNames }}
            onPress={() => {
              haptics.selection()
              setCityNames((shown) => !shown)
            }}
            style={[styles.names, floating]}
          >
            <Ionicons
              name={cityNames ? 'checkmark-circle' : 'ellipse-outline'}
              size={17}
              color={cityNames ? colors.brand.primary : colors.text.muted}
            />
            <Text style={[Typography.titleSm, { color: colors.text.primary }]}>
              오늘날 도시
            </Text>
          </Pressable>
        </View>

        <View
          pointerEvents="box-none"
          style={[styles.bottom, { paddingBottom: Math.max(safeArea.bottom, 10) + 4 }]}
          onLayout={(layoutEvent) => {
            // 사건을 넘길 때 글 길이가 달라져도 지도가 다시 잡히지 않게 처음 높이를 쓴다
            const { height } = layoutEvent.nativeEvent.layout
            setCardHeight((known) => known || height)
          }}
        >
          <View pointerEvents="box-none" style={styles.tools}>
            <Text style={[styles.credit, { color: colors.text.muted }]}>© Esri</Text>
            <View style={styles.toolStack}>
              {roundButton('add', '가까이', () => mapRef.current?.zoomBy(1))}
              {roundButton('remove', '멀리', () => mapRef.current?.zoomBy(-1))}
              {roundButton(
                isJourney ? 'scan-outline' : 'locate-outline',
                isJourney ? '모두 보이게' : '처음 자리로',
                () => mapRef.current?.fit(),
              )}
            </View>
          </View>
          <View style={[styles.card, floating]}>
            {isJourney ? (
              <View style={styles.stepper}>
                <StepArrow icon="chevron-back" label="이전 사건" onPress={() => step(-1)} />
                <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                  <Text style={{ color: colors.text.primary }}>{chosenIndex + 1}</Text>
                  {` / ${spots.length}`}
                </Text>
                <StepArrow icon="chevron-forward" label="다음 사건" onPress={() => step(1)} />
              </View>
            ) : null}
            <View accessibilityLiveRegion="polite" style={styles.words}>
              <Text
                numberOfLines={2}
                style={[styles.title, { color: colors.text.primary }]}
              >
                {keepWords(isJourney ? chosen.event.title : place || chosen.event.title)}
              </Text>
              <Text
                numberOfLines={isJourney ? 1 : 2}
                style={[Typography.bodyMd, { color: colors.text.secondary }]}
              >
                {(isJourney
                  ? [formatEventPeriodShort(chosen.event), chosen.event.location]
                  : [chosen.event.title, formatEventPeriodShort(chosen.event)]
                )
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <View style={styles.actions}>
              <View style={styles.flex}>
                <SheetButton
                  tone="quiet"
                  label="지도 앱에서 보기"
                  onPress={() => openMapApp(chosen)}
                />
              </View>
              {isJourney ? (
                <View style={styles.flex}>
                  <SheetButton
                    label="사건 보기"
                    onPress={() => {
                      onClose()
                      nav.toEventDetail(chosen.event.id)
                    }}
                  />
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}

function StepArrow({
  icon,
  label,
  onPress,
}: {
  icon: 'chevron-back' | 'chevron-forward'
  label: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: colors.bg.subtle, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.text.primary} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Space.lg,
  },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  names: {
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 15,
  },
  notice: {
    alignSelf: 'center',
    borderRadius: Radii.sm,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Space.md,
    gap: 10,
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  toolStack: { gap: 8 },
  credit: { fontSize: 10.5 },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    padding: Space.lg,
    gap: 14,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { gap: 3 },
  title: { fontSize: 17.5, lineHeight: 25, fontWeight: '700', letterSpacing: -0.3 },
  actions: { flexDirection: 'row', gap: 10 },
})
