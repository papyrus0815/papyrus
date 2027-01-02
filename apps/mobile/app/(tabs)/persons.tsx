import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useQuery } from '@tanstack/react-query'
import { PersonListRow } from '@/src/entities/person/person-card'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { Person } from '@/src/shared/api/types'
import { getCenturyLabel, toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { ChoiceChip, SheetButton } from '@/src/shared/ui/form-fields'
import {
  EmptyState,
  ErrorState,
  FloatingCreateButton,
  LoadingState,
  TabHeader,
  SearchBar,
} from '@/src/shared/ui/primitives'
import { RowDivider } from '@/src/shared/ui/list-row'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { useHideOnScroll } from '@/src/shared/lib/use-hide-on-scroll'
import { WebRailDrawer } from '@/src/widgets/nav-drawer/web-rail-drawer'
import { Space, Typography } from '@/src/shared/theme/tokens'

type SortKey = 'influence' | 'birth_asc' | 'birth_desc' | 'name' | 'recent'

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'influence', label: '영향력 큰 순' },
  { key: 'birth_asc', label: '옛사람부터' },
  { key: 'birth_desc', label: '요즘 사람부터' },
  { key: 'recent', label: '최근에 적은 순' },
  { key: 'name', label: '가나다순' },
]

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
      <TabHeader
        title="인물"
        note={[
          personsQuery.data ? `${processedPersons.length.toLocaleString()}명` : '–',
          sortBy === 'influence' ? '영향력순' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        onOpenMenu={() => setDrawerOpen(true)}
      >
        <ChoiceChip
          label="세기별"
          selected={groupByCentury}
          onPress={() => setGroupByCentury((prev) => !prev)}
        />
      </TabHeader>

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

      <BottomSheet
        visible={filterSheetVisible}
        title="어떻게 볼까요?"
        onClose={() => setFilterSheetVisible(false)}
        footer={
          activeFilterCount > 0 ? (
            <SheetButton
              tone="quiet"
              label="처음대로"
              onPress={() => {
                haptics.selection()
                setSortBy('influence')
                setOnlyMonarchs(false)
                setOnlyAlive(false)
              }}
            />
          ) : undefined
        }
      >
        <SheetGroup label="차례">
          {SORTS.map((option) => (
            <ChoiceChip
              key={option.key}
              label={option.label}
              selected={sortBy === option.key}
              onPress={() => setSortBy(option.key)}
            />
          ))}
        </SheetGroup>
        <SheetGroup label="이런 사람만">
          <ChoiceChip
            label="임금"
            selected={onlyMonarchs}
            onPress={() => setOnlyMonarchs((prev) => !prev)}
          />
          <ChoiceChip
            label="살아 있는 사람"
            selected={onlyAlive}
            onPress={() => setOnlyAlive((prev) => !prev)}
          />
        </SheetGroup>
      </BottomSheet>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
})
