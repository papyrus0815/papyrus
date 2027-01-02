import React, { useRef, useState } from 'react'
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { type ActionItem, ActionSheet } from './action-sheet'
import { type DetailTabItem, DetailTabs } from './detail-tabs'
import { HeaderIconButton, ScreenHeader } from './primitives'
import { TabPages } from './tab-pages'

/**
 * 인물·나라·가문 상세의 틀. 사건 상세와 같은 짜임이다 —
 * 큰 제목은 화면 안에 두고, 내려서 안 보이게 되면 그때 머리에 이름을 띄운다. 탭은 위에 붙는다.
 */
export function DetailScreen<Key extends string>({
  title,
  saved,
  onToggleSaved,
  actions,
  summary,
  tabs,
  activeTab,
  onSelectTab,
  refreshing,
  onRefresh,
  children,
}: {
  title: string
  saved: boolean
  onToggleSaved: () => void
  actions: ActionItem[]
  summary: React.ReactNode
  tabs: readonly DetailTabItem<Key>[]
  activeTab: Key
  onSelectTab: (key: Key) => void
  refreshing: boolean
  onRefresh: () => void
  /** 탭 하나의 내용 — 옆으로 미는 동안에는 옆 탭도 함께 그린다 */
  children: (shown: Key) => React.ReactNode
}) {
  const { colors } = useTheme()
  const [actionsOpen, setActionsOpen] = useState(false)
  /** 밀어서 넘어가는 중인 탭 — 내용은 아직이지만 탭 표시는 먼저 옮긴다 */
  const [aimedTab, setAimedTab] = useState<Key | null>(null)
  const [titleInHeader, setTitleInHeader] = useState(false)
  const scrollRef = useRef<ScrollView>(null)
  const scrollOffsetRef = useRef(0)
  const summaryHeightRef = useRef(0)

  // 탭을 바꿔도 화면이 튀지 않도록, 탭이 위에 붙어 있을 때만 그 자리에서 새 내용을 시작한다
  const showTab = (nextTab: Key) => {
    setAimedTab(null)
    onSelectTab(nextTab)
    if (scrollOffsetRef.current > summaryHeightRef.current) {
      scrollRef.current?.scrollTo({ y: summaryHeightRef.current, animated: false })
    }
  }
  const selectTab = (nextTab: Key) => {
    haptics.selection()
    showTab(nextTab)
  }

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={titleInHeader ? title : ''}
        onBack={() => nav.back()}
        right={
          <>
            <HeaderIconButton
              icon={saved ? 'bookmark' : 'bookmark-outline'}
              active={saved}
              label="책갈피"
              onPress={onToggleSaved}
            />
            <HeaderIconButton
              icon="ellipsis-horizontal"
              label="더 보기"
              onPress={() => setActionsOpen(true)}
            />
          </>
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        stickyHeaderIndices={[1]}
        scrollEventThrottle={32}
        onScroll={(scrollEvent) => {
          const offsetY = scrollEvent.nativeEvent.contentOffset.y
          scrollOffsetRef.current = offsetY
          const nextVisible = offsetY > summaryHeightRef.current - 60
          if (nextVisible !== titleInHeader) setTitleInHeader(nextVisible)
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand.primary}
          />
        }
      >
        <View
          style={styles.summary}
          onLayout={(layoutEvent) => {
            summaryHeightRef.current = layoutEvent.nativeEvent.layout.height
          }}
        >
          {summary}
        </View>

        {/* 안드로이드·iOS는 붙는 줄의 style을 덮어써서 한 겹 감싼다 */}
        <View>
          <DetailTabs tabs={tabs} active={aimedTab ?? activeTab} onSelect={selectTab} />
        </View>

        <TabPages
          tabKeys={tabs.map((tab) => tab.key)}
          active={activeTab}
          onSelect={showTab}
          onAim={setAimedTab}
          hiddenAbove={() => scrollOffsetRef.current - summaryHeightRef.current}
        >
          {children}
        </TabPages>
      </ScrollView>

      <ActionSheet
        visible={actionsOpen}
        title={title}
        actions={actions}
        onClose={() => setActionsOpen(false)}
      />
    </SafeAreaView>
  )
}

/** 그림 옆의 큰 이름과 원어 이름 */
export function DetailHeading({
  leading,
  title,
  subtitles = [],
}: {
  leading: React.ReactNode
  title: string
  subtitles?: (string | null | undefined)[]
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.heading}>
      {leading}
      <View style={styles.flex}>
        <Text style={[styles.title, { color: colors.text.primary }]}>
          {keepWords(title)}
        </Text>
        {subtitles.filter(Boolean).map((subtitle) => (
          <Text
            key={subtitle}
            style={[Typography.bodySm, { color: colors.text.secondary }]}
          >
            {subtitle}
          </Text>
        ))}
      </View>
    </View>
  )
}

/** 앞 그림이 뜻을 알려 주는 정보 한 줄. 누를 곳이 있으면 꺾쇠가 붙는다 */
export function DetailMetaLine({
  icon,
  label,
  value,
  note,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap
  /** 그림이 뜻하는 것 — 화면을 읽어 주는 기능이 쓴다 */
  label: string
  value: string
  note?: string | null
  onPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      disabled={!onPress}
      accessibilityLabel={[label, value, note].filter(Boolean).join(' ')}
      accessibilityRole={onPress ? 'button' : undefined}
      hitSlop={6}
      onPress={() => {
        haptics.light()
        onPress?.()
      }}
      style={({ pressed }) => [styles.metaLine, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={17} color={colors.text.muted} style={styles.metaIcon} />
      <Text style={[styles.metaText, { color: colors.text.primary }]}>
        {keepWords(value)}
        {note ? (
          <Text style={{ color: colors.text.muted }}>
            {'  '}
            {keepWords(note)}
          </Text>
        ) : null}
      </Text>
      {onPress ? (
        <Ionicons name="chevron-forward" size={14} color={colors.text.muted} style={styles.metaIcon} />
      ) : null}
    </Pressable>
  )
}

export function DetailMetaStack({ children }: { children: React.ReactNode }) {
  return <View style={styles.metaStack}>{children}</View>
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 48 },
  summary: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    gap: 14,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  metaStack: { gap: 8 },
  metaLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  metaIcon: { marginTop: 1.5, minWidth: 14 },
  metaText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
})
