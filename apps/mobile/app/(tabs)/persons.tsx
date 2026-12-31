import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Modal,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { PersonListRow } from '@/src/entities/person/person-card'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { Person } from '@/src/shared/api/types'
import { getCenturyLabel, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import {
  EmptyState,
  ErrorState,
  FloatingCreateButton,
  LoadingState,
  RailTriggerButton,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { RowDivider } from '@/src/shared/ui/list-row'
import { useHideOnScroll } from '@/src/shared/lib/use-hide-on-scroll'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type SortKey = 'influence' | 'birth_asc' | 'birth_desc' | 'name' | 'recent'

export default function PersonsTabScreen() {
  const { colors } = useTheme()

  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('influence')
  const [groupByCentury, setGroupByCentury] = useState(false)
  const [onlyMonarchs, setOnlyMonarchs] = useState(false)
  const [onlyAlive, setOnlyAlive] = useState(false)
  const [filterSheetVisible, setFilterSheetVisible] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const listRef = useRef<SectionList<Person>>(null)
  const { hidden: createHidden, onScroll: handleListScroll } = useHideOnScroll()

  // 조건을 바꾸면 새 목록을 맨 위에서부터 보여 준다
  useEffect(() => {
    listRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false })
  }, [query, sortBy, groupByCentury, onlyMonarchs, onlyAlive])

  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
  })

  const activeFilterCount =
    (onlyMonarchs ? 1 : 0) +
    (onlyAlive ? 1 : 0) +
    (sortBy !== 'influence' ? 1 : 0)

  const processedPersons = useMemo(() => {
    const raw = personsQuery.data ?? []
    const q = query.trim().toLowerCase()

    const filtered = raw.filter((p) => {
      if (onlyMonarchs && !p.regnalName && !(p.sovereignReigns && p.sovereignReigns.length > 0)) {
        return false
      }
      if (onlyAlive && !p.isAlive) {
        return false
      }
      if (!q) return true
      const disp = formatPersonDisplayName(p).toLowerCase()
      const orig = (p.originalName ?? '').toLowerCase()
      const regnal = (p.regnalName ?? '').toLowerCase()
      const country = (p.country?.name ?? '').toLowerCase()
      const dynasty = (p.dynasty?.name ?? '').toLowerCase()
      return (
        disp.includes(q) ||
        orig.includes(q) ||
        regnal.includes(q) ||
        country.includes(q) ||
        dynasty.includes(q)
      )
    })

    return [...filtered].sort((a, b) => {
      if (sortBy === 'influence') {
        const diff = (b.influence ?? -1) - (a.influence ?? -1)
        if (diff !== 0) return diff
      }
      if (sortBy === 'birth_asc') {
        const ya = toSignedYear(a.birthEra, a.birthYear) ?? 99999
        const yb = toSignedYear(b.birthEra, b.birthYear) ?? 99999
        return ya - yb
      }
      if (sortBy === 'birth_desc') {
        const ya = toSignedYear(a.birthEra, a.birthYear) ?? -99999
        const yb = toSignedYear(b.birthEra, b.birthYear) ?? -99999
        return yb - ya
      }
      if (sortBy === 'recent') {
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
      }
      return formatPersonDisplayName(a).localeCompare(formatPersonDisplayName(b), 'ko')
    })
  }, [personsQuery.data, query, onlyMonarchs, onlyAlive, sortBy])

  const sections = useMemo(() => {
    if (!groupByCentury) {
      return [{ title: '', data: processedPersons }]
    }
    const map = new Map<string, Person[]>()
    for (const p of processedPersons) {
      const label = getCenturyLabel(
        p.birthEra ?? p.floruitEra,
        p.birthYear ?? p.floruitStartYear,
      )
      const bucket = map.get(label)
      if (bucket) bucket.push(p)
      else map.set(label, [p])
    }
    return Array.from(map.entries()).map(([title, data]) => ({ title, data }))
  }, [groupByCentury, processedPersons])

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <RailTriggerButton onPress={() => setDrawerOpen(true)} />
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={[Typography.titleLg, { color: colors.text.primary, fontWeight: '800' }]}>
              인물
            </Text>
            <Text style={[Typography.micro, { color: colors.text.muted, fontWeight: '500' }]}>
              {personsQuery.data
                ? `${processedPersons.length.toLocaleString()}명`
                : '–'}
              {sortBy === 'influence' ? ' · 영향력순' : ''}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              haptics.selection()
              setGroupByCentury((prev) => !prev)
            }}
            style={[
              styles.modeToggle,
              {
                backgroundColor: groupByCentury
                  ? colors.brand.primarySoft
                  : colors.bg.subtle,
                borderColor: groupByCentury
                  ? colors.brand.primaryBorder
                  : colors.border.default,
              },
            ]}
          >
            <Ionicons
              name="layers-outline"
              size={15}
              color={groupByCentury ? colors.brand.primary : colors.text.secondary}
            />
            <Text
              style={[
                Typography.caption,
                {
                  color: groupByCentury ? colors.brand.primary : colors.text.secondary,
                },
              ]}
            >
              세기별 묶음
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="이름, 왕호, 나라, 가문으로 찾기"
          onPressFilter={() => setFilterSheetVisible(true)}
          filterCount={activeFilterCount}
        />
      </View>

      {personsQuery.isLoading ? (
        <LoadingState label="인물을 모셔 오고 있어요" />
      ) : personsQuery.isError ? (
        <ErrorState error={personsQuery.error} onRetry={() => void personsQuery.refetch()} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          ref={listRef}
          stickySectionHeadersEnabled
          scrollEventThrottle={32}
          onScroll={handleListScroll}
          ItemSeparatorComponent={RowDivider}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={personsQuery.isRefetching}
              onRefresh={() => void personsQuery.refetch()}
              tintColor={colors.brand.primary}
            />
          }
          renderSectionHeader={({ section }) =>
            section.title ? (
              <View
                style={[styles.sectionHeader, { backgroundColor: colors.bg.canvas }]}
              >
                <Text
                  style={[
                    Typography.titleLg,
                    { color: colors.text.primary, fontWeight: '700' },
                  ]}
                >
                  {section.title}
                </Text>
                <Text style={[Typography.caption, { color: colors.text.muted }]}>
                  {section.data.length}명
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              title="찾는 인물이 없어요"
              description="검색 조건을 바꾸거나 새 인물을 등록해 보세요."
              actionLabel="새 인물 등록"
              onAction={() => nav.toPersonCreate()}
            />
          }
          renderItem={({ item }) => (
            <PersonListRow person={item} showInfluence={sortBy === 'influence'} />
          )}
        />
      )}

      <FloatingCreateButton
        label="새 인물"
        iconOnly
        hidden={createHidden}
        onPress={() => nav.toPersonCreate()}
      />

      <WebRailDrawer
        visible={drawerOpen}
        activeRoute="persons"
        onClose={() => setDrawerOpen(false)}
      />

      {/* 정렬 · 필터 시트 */}
      <Modal
        visible={filterSheetVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterSheetVisible(false)}
      >
        <Pressable
          style={[styles.sheetOverlay, { backgroundColor: colors.bg.overlay }]}
          onPress={() => setFilterSheetVisible(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.sheetBox,
              {
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.strong,
              },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[Typography.titleLg, { color: colors.text.primary }]}>
                정렬 및 필터
              </Text>
              <Pressable
                onPress={() => {
                  setSortBy('influence')
                  setOnlyMonarchs(false)
                  setOnlyAlive(false)
                }}
              >
                <Text style={[Typography.caption, { color: colors.brand.primary }]}>
                  초기화
                </Text>
              </Pressable>
            </View>

            <Text style={[Typography.caption, { color: colors.text.muted }]}>
              정렬 기준
            </Text>
            <View style={styles.optionWrap}>
              {(
                [
                  { key: 'influence', label: '역사적 영향력순' },
                  { key: 'birth_asc', label: '출생연도 고대 → 현대' },
                  { key: 'birth_desc', label: '출생연도 현대 → 고대' },
                  { key: 'recent', label: '최근 등록순' },
                  { key: 'name', label: '이름 가나다순' },
                ] as const
              ).map((opt) => {
                const active = sortBy === opt.key
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      haptics.selection()
                      setSortBy(opt.key)
                    }}
                    style={[
                      styles.optPill,
                      {
                        backgroundColor: active
                          ? colors.brand.primarySoft
                          : colors.bg.subtle,
                        borderColor: active
                          ? colors.brand.primary
                          : colors.border.default,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        Typography.caption,
                        {
                          color: active ? colors.brand.primary : colors.text.secondary,
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <Text style={[Typography.caption, { color: colors.text.muted, marginTop: Space.sm }]}>
              조건 필터
            </Text>
            <View style={styles.optionWrap}>
              <Pressable
                onPress={() => {
                  haptics.selection()
                  setOnlyMonarchs((v) => !v)
                }}
                style={[
                  styles.optPill,
                  {
                    backgroundColor: onlyMonarchs
                      ? colors.brand.primarySoft
                      : colors.bg.subtle,
                    borderColor: onlyMonarchs
                      ? colors.brand.primary
                      : colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    { color: onlyMonarchs ? colors.brand.primary : colors.text.secondary },
                  ]}
                >
                  군주·왕호 보유 인물만
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection()
                  setOnlyAlive((v) => !v)
                }}
                style={[
                  styles.optPill,
                  {
                    backgroundColor: onlyAlive
                      ? colors.brand.primarySoft
                      : colors.bg.subtle,
                    borderColor: onlyAlive
                      ? colors.brand.primary
                      : colors.border.default,
                  },
                ]}
              >
                <Text
                  style={[
                    Typography.caption,
                    { color: onlyAlive ? colors.brand.primary : colors.text.secondary },
                  ]}
                >
                  생존 인물만
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setFilterSheetVisible(false)}
              style={[styles.doneBtn, { backgroundColor: colors.brand.primary }]}
            >
              <Text style={[Typography.titleSm, { color: colors.brand.onPrimary }]}>
                적용 완료
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.sm,
    paddingBottom: Space.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  searchWrap: {
    paddingHorizontal: Space.lg,
    paddingBottom: Space.sm,
  },
  listContent: {
    paddingBottom: 96,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: Space.lg,
    paddingVertical: 11,
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBox: {
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    padding: Space.xl,
    paddingBottom: 36,
    gap: Space.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  optPill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  doneBtn: {
    marginTop: Space.sm,
    height: 46,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
