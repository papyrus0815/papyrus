import React, { useMemo, useState } from 'react'
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import type { Country, HistoricalCountry } from '@/src/shared/api/types'
import { toSignedYear } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { EmptyState, SearchBar } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { ChoiceChip, SheetButton } from '@/src/shared/ui/form-fields'

export interface PickedNation {
  id: string
  isHistorical: boolean
  name: string
  emoji?: string | null
}

type NationScope = 'atThatTime' | 'historical' | 'modern'

function yearText(year: number): string {
  return year < 0 ? `기원전 ${-year}` : String(year)
}

/** 나라를 카드로 늘어놓고 여럿을 한 번에 고른다. 사건 해를 알면 그때 있던 나라부터 */
export function NationPicker({
  visible,
  title = '어느 나라가 함께했나요?',
  single = false,
  modernCountries,
  historicalCountries,
  pickedUids,
  eventYear,
  startScope,
  onToggle,
  onClose,
}: {
  visible: boolean
  title?: string
  /** 한 곳만 고른다 — 고르면 바로 닫힌다 */
  single?: boolean
  modernCountries: Country[]
  historicalCountries: HistoricalCountry[]
  pickedUids: Set<string>
  /** 기원전은 음수 */
  eventYear: number | null
  /** 처음에 펼쳐 둘 칸 */
  startScope?: NationScope
  onToggle: (nation: PickedNation) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [query, setQuery] = useState('')
  const [scopeChoice, setScopeChoice] = useState<NationScope | null>(null)
  const scope = scopeChoice ?? startScope ?? (eventYear !== null ? 'atThatTime' : 'historical')
  const needle = query.trim().toLowerCase()

  const nations = useMemo(() => {
    const byName = (left: { name: string }, right: { name: string }) =>
      left.name.localeCompare(right.name, 'ko')
    const historical = [...historicalCountries].sort(byName).map((country) => {
      const startYear = toSignedYear(country.startEra, country.startYear)
      const endYear = toSignedYear(country.endEra, country.endYear)
      return {
        uid: `hc-${country.id}`,
        id: country.id,
        isHistorical: true,
        name: country.name,
        emoji: null as string | null,
        search: `${country.name} ${country.enName ?? ''}`.toLowerCase(),
        startYear,
        endYear,
        caption:
          startYear === null
            ? ''
            : `${yearText(startYear)}–${endYear === null ? '' : yearText(endYear)}`,
      }
    })
    const modern = [...modernCountries].sort(byName).map((country) => ({
      uid: `c-${country.id}`,
      id: country.id,
      isHistorical: false,
      name: country.name,
      emoji: country.flagEmoji as string | null,
      search: `${country.name} ${country.fullName ?? ''}`.toLowerCase(),
      startYear: null as number | null,
      endYear: null as number | null,
      caption: '오늘날',
    }))
    // 찾는 말이 있으면 칸을 가리지 않고 모두에서 찾는다
    if (needle) {
      return [...historical, ...modern].filter((nation) =>
        nation.search.includes(needle),
      )
    }
    if (scope === 'modern') return modern
    if (scope === 'atThatTime' && eventYear !== null) {
      return historical.filter(
        (nation) =>
          nation.startYear !== null &&
          nation.startYear <= eventYear &&
          (nation.endYear === null || nation.endYear >= eventYear),
      )
    }
    return historical
  }, [historicalCountries, modernCountries, needle, scope, eventYear])

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[styles.root, { backgroundColor: colors.bg.canvas }]}
      >
        <View style={styles.head}>
          <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
            {title}
          </Text>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder="나라 이름"
            autoFocus={false}
          />
          <View style={styles.scopes}>
            {eventYear !== null ? (
              <ChoiceChip
                label={`${yearText(eventYear)}년에 있던 나라`}
                selected={!needle && scope === 'atThatTime'}
                onPress={() => {
                  setQuery('')
                  setScopeChoice('atThatTime')
                }}
              />
            ) : null}
            <ChoiceChip
              label="옛 나라"
              selected={!needle && scope === 'historical'}
              onPress={() => {
                setQuery('')
                setScopeChoice('historical')
              }}
            />
            <ChoiceChip
              label="오늘날"
              selected={!needle && scope === 'modern'}
              onPress={() => {
                setQuery('')
                setScopeChoice('modern')
              }}
            />
          </View>
        </View>

        <FlatList
          data={nations}
          numColumns={3}
          keyExtractor={(nation) => nation.uid}
          keyboardShouldPersistTaps="handled"
          columnWrapperStyle={styles.columns}
          contentContainerStyle={styles.list}
          initialNumToRender={18}
          extraData={[pickedUids, needle]}
          ListEmptyComponent={
            <EmptyState
              title="찾는 나라가 없어요"
              description="다른 이름으로 찾아보세요."
            />
          }
          renderItem={({ item: nation }) => {
            const picked = pickedUids.has(nation.uid)
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: picked }}
                accessibilityLabel={nation.name}
                onPress={() => {
                  haptics.selection()
                  onToggle({
                    id: nation.id,
                    isHistorical: nation.isHistorical,
                    name: nation.name,
                    emoji: nation.emoji,
                  })
                  if (single) onClose()
                }}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: picked ? colors.brand.primary : 'transparent',
                  },
                ]}
              >
                <CountryMark country={nation} size={42} />
                <Text
                  numberOfLines={2}
                  style={[styles.cardName, { color: colors.text.primary }]}
                >
                  {keepWords(nation.name)}
                </Text>
                {nation.isHistorical || needle ? (
                  <Text style={[styles.cardCaption, { color: colors.text.muted }]}>
                    {nation.caption}
                  </Text>
                ) : null}
                {picked ? (
                  <View style={[styles.check, { backgroundColor: colors.brand.primary }]}>
                    <Ionicons
                      name="checkmark"
                      size={13}
                      color={colors.brand.onPrimary}
                    />
                  </View>
                ) : null}
              </Pressable>
            )
          }}
        />
        <View style={styles.foot}>
          <SheetButton
            label={!single && pickedUids.size > 0 ? `${pickedUids.size}곳 고름 · 완료` : '닫기'}
            tone={!single && pickedUids.size > 0 ? 'primary' : 'quiet'}
            onPress={onClose}
          />
        </View>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: Space.lg, paddingTop: 20, gap: 12 },
  scopes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  list: { paddingHorizontal: Space.lg, paddingBottom: 16, gap: 10 },
  columns: { gap: 10 },
  card: {
    flex: 1,
    maxWidth: '31.5%',
    minHeight: 104,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: Radii.lg,
    borderWidth: 1.5,
  },
  cardName: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  cardCaption: { fontSize: 11.5, lineHeight: 15 },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: { paddingHorizontal: Space.lg, paddingVertical: 10 },
})
