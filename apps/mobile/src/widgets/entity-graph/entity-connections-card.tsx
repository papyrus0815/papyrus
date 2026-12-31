import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import { entityGraphApi, qk } from '@/src/shared/api/endpoints'
import type {
  EntityConnectionEdge,
  EntityConnectionTarget,
} from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { AvatarThumb, SectionCard } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

type SupportedSubjectKind =
  | 'person'
  | 'event'
  | 'country'
  | 'historicalCountry'
  | 'dynasty'

const TARGET_KIND_LABELS: Record<EntityConnectionTarget['kind'], string> = {
  person: '인물',
  event: '사건',
  country: '현대국가',
  historicalCountry: '역사국가',
  dynasty: '왕조·가문',
  organization: '조직·기관',
  treaty: '조약',
  militaryUnit: '군부대',
  politicalParty: '정당',
  personGroup: '인물집단',
}

function formatSignedYear(yearVal: number | null): string | null {
  if (yearVal == null || !Number.isFinite(yearVal)) return null
  if (yearVal < 0) return `BC ${Math.abs(yearVal)}`
  return `${yearVal}`
}

function formatEdgePeriod(
  period: { from: number | null; to: number | null } | null,
): string | null {
  if (!period) return null
  const fromStr = formatSignedYear(period.from)
  const toStr = formatSignedYear(period.to)
  if (fromStr && toStr) {
    return fromStr === toStr ? `${fromStr}년` : `${fromStr} ~ ${toStr}`
  }
  if (fromStr) return `${fromStr}년~`
  if (toStr) return `~${toStr}년`
  return null
}

function isNavigableKind(kind: EntityConnectionTarget['kind']): boolean {
  return (
    kind === 'person' ||
    kind === 'event' ||
    kind === 'country' ||
    kind === 'historicalCountry' ||
    kind === 'dynasty'
  )
}

function openConnectionTarget(target: EntityConnectionTarget) {
  if (!target.accessible || !isNavigableKind(target.kind)) return
  haptics.light()
  if (target.kind === 'person') nav.toPersonDetail(target.id)
  else if (target.kind === 'event') nav.toEventDetail(target.id)
  else if (target.kind === 'country') nav.toCountryDetail(target.id)
  else if (target.kind === 'historicalCountry')
    nav.toHistoricalCountryDetail(target.id)
  else if (target.kind === 'dynasty') nav.toDynastyDetail(target.id)
}

export function EntityConnectionsCard({
  kind,
  entityId,
  title = '양방향 연결 그래프',
}: {
  kind: SupportedSubjectKind
  entityId: string
  title?: string
}) {
  const { colors } = useTheme()
  const [selectedKind, setSelectedKind] = useState<string>('ALL')
  const [showAll, setShowAll] = useState(false)

  const connectionsQuery = useQuery({
    queryKey: qk.entityGraph.connections(kind, entityId),
    queryFn: () => entityGraphApi.getConnections(kind, entityId),
    enabled: Boolean(entityId),
  })

  const edges = useMemo(
    () => connectionsQuery.data?.edges ?? [],
    [connectionsQuery.data],
  )

  const kindTabs = useMemo(() => {
    const counts = new Map<EntityConnectionTarget['kind'], number>()
    for (const edgeItem of edges) {
      counts.set(
        edgeItem.target.kind,
        (counts.get(edgeItem.target.kind) ?? 0) + 1,
      )
    }
    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([targetKind, count]) => ({
        key: targetKind,
        label: TARGET_KIND_LABELS[targetKind] ?? targetKind,
        count,
      }))
  }, [edges])

  const filteredEdges = useMemo(() => {
    if (selectedKind === 'ALL') return edges
    return edges.filter((edgeItem) => edgeItem.target.kind === selectedKind)
  }, [edges, selectedKind])

  const visibleEdges = showAll ? filteredEdges : filteredEdges.slice(0, 10)

  if (connectionsQuery.isLoading) {
    return (
      <SectionCard title={title}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={colors.brand.primary} />
        </View>
      </SectionCard>
    )
  }

  if (connectionsQuery.isError || edges.length === 0) {
    return null
  }

  return (
    <SectionCard title={title} count={edges.length}>
      <View style={styles.stack}>
        {kindTabs.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Pressable
              onPress={() => {
                haptics.selection()
                setSelectedKind('ALL')
                setShowAll(false)
              }}
              style={[
                styles.filterChip,
                {
                  backgroundColor:
                    selectedKind === 'ALL'
                      ? colors.brand.primary
                      : colors.bg.subtle,
                  borderColor:
                    selectedKind === 'ALL'
                      ? colors.brand.primary
                      : colors.border.default,
                },
              ]}
            >
              <Text
                style={[
                  Typography.micro,
                  {
                    color:
                      selectedKind === 'ALL'
                        ? '#FFFFFF'
                        : colors.text.secondary,
                  },
                ]}
              >
                전체 {edges.length}
              </Text>
            </Pressable>

            {kindTabs.map((tab) => {
              const active = selectedKind === tab.key
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    haptics.selection()
                    setSelectedKind(tab.key)
                    setShowAll(false)
                  }}
                  style={[
                    styles.filterChip,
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
                      Typography.micro,
                      {
                        color: active
                          ? colors.brand.primary
                          : colors.text.secondary,
                      },
                    ]}
                  >
                    {tab.label} {tab.count}
                  </Text>
                </Pressable>
              )
            })}
          </ScrollView>
        ) : null}

        <View style={styles.edgeList}>
          {visibleEdges.map((edgeItem: EntityConnectionEdge, idx) => {
            const canTap =
              edgeItem.target.accessible &&
              isNavigableKind(edgeItem.target.kind)
            const periodLabel = formatEdgePeriod(edgeItem.period)
            return (
              <Pressable
                key={`${edgeItem.relation}-${edgeItem.target.id}-${idx}`}
                disabled={!canTap}
                onPress={() => openConnectionTarget(edgeItem.target)}
                style={[
                  styles.edgeRow,
                  {
                    backgroundColor: colors.bg.subtle,
                    borderColor: colors.border.hairline,
                    opacity: canTap ? 1 : 0.78,
                  },
                ]}
              >
                <AvatarThumb
                  uri={edgeItem.target.imageUrl}
                  name={edgeItem.target.label}
                  size={36}
                />
                <View style={styles.edgeInfo}>
                  <View style={styles.edgeTopLine}>
                    <Text
                      style={[
                        Typography.micro,
                        { color: colors.brand.primary },
                      ]}
                    >
                      {edgeItem.relationLabel}
                    </Text>
                    <Text
                      style={[
                        Typography.micro,
                        { color: colors.text.muted, fontWeight: '400' },
                      ]}
                    >
                      ·{' '}
                      {TARGET_KIND_LABELS[edgeItem.target.kind] ??
                        edgeItem.target.kind}
                      {periodLabel ? ` · ${periodLabel}` : ''}
                    </Text>
                  </View>

                  <Text
                    numberOfLines={1}
                    style={[
                      Typography.titleSm,
                      { color: colors.text.primary },
                    ]}
                  >
                    {edgeItem.target.label}
                  </Text>

                  {edgeItem.role || edgeItem.target.subtitle ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        Typography.caption,
                        { color: colors.text.secondary },
                      ]}
                    >
                      {edgeItem.role || edgeItem.target.subtitle}
                    </Text>
                  ) : null}
                </View>

                {canTap ? (
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.text.muted}
                  />
                ) : null}
              </Pressable>
            )
          })}
        </View>

        {filteredEdges.length > 10 ? (
          <Pressable
            onPress={() => setShowAll((prev) => !prev)}
            style={styles.moreBtn}
          >
            <Text
              style={[
                Typography.caption,
                { color: colors.brand.primary, fontWeight: '600' },
              ]}
            >
              {showAll
                ? '접기'
                : `나머지 ${filteredEdges.length - 10}개 연결 더 보기`}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </SectionCard>
  )
}

const styles = StyleSheet.create({
  loadingWrap: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  stack: {
    gap: Space.sm,
  },
  filterRow: {
    gap: 6,
    paddingBottom: 2,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  edgeList: {
    gap: 8,
  },
  edgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Space.md,
  },
  edgeInfo: {
    flex: 1,
    gap: 1,
  },
  edgeTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  moreBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
  },
})
