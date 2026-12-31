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
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { Radii, Space, Typography } from '@/src/shared/theme/tokens'

const FIRST_VISIBLE = 10

type SupportedSubjectKind =
  | 'person'
  | 'event'
  | 'country'
  | 'historicalCountry'
  | 'dynasty'

const TARGET_KIND_LABELS: Record<EntityConnectionTarget['kind'], string> = {
  person: '인물',
  event: '사건',
  country: '오늘날 나라',
  historicalCountry: '옛 나라',
  dynasty: '가문',
  organization: '기관',
  treaty: '조약',
  militaryUnit: '군부대',
  politicalParty: '정당',
  personGroup: '인물 모임',
}

/** 얼굴이나 문장이 없는 것은 글자 대신 그림으로 보인다 */
const TARGET_KIND_ICONS: Partial<
  Record<EntityConnectionTarget['kind'], keyof typeof Ionicons.glyphMap>
> = {
  event: 'book-outline',
  organization: 'business-outline',
  treaty: 'document-text-outline',
  militaryUnit: 'shield-outline',
  politicalParty: 'megaphone-outline',
  personGroup: 'people-outline',
}

function formatSignedYear(yearVal: number | null): string | null {
  if (yearVal == null || !Number.isFinite(yearVal)) return null
  if (yearVal < 0) return `기원전 ${Math.abs(yearVal)}`
  return `${yearVal}`
}

function formatEdgePeriod(
  period: { from: number | null; to: number | null } | null,
): string | null {
  if (!period) return null
  const fromStr = formatSignedYear(period.from)
  const toStr = formatSignedYear(period.to)
  if (fromStr && toStr) {
    return fromStr === toStr ? `${fromStr}년` : `${fromStr}–${toStr}년`
  }
  if (fromStr) return `${fromStr}년부터`
  if (toStr) return `${toStr}년까지`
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
  if (target.kind === 'person') nav.toPersonDetail(target.id)
  else if (target.kind === 'event') nav.toEventDetail(target.id)
  else if (target.kind === 'country') nav.toCountryDetail(target.id)
  else if (target.kind === 'historicalCountry')
    nav.toHistoricalCountryDetail(target.id)
  else if (target.kind === 'dynasty') nav.toDynastyDetail(target.id)
}

interface MergedConnection {
  target: EntityConnectionTarget
  meta: string
  detail: string
}

/** 한 대상이 여러 관계로 이어져 있으면 줄을 하나로 모으고 관계를 나란히 적는다 */
function mergeByTarget(edges: readonly EntityConnectionEdge[]): MergedConnection[] {
  const groups = new Map<string, EntityConnectionEdge[]>()
  for (const edgeItem of edges) {
    const key = `${edgeItem.target.kind}:${edgeItem.target.id}`
    groups.set(key, [...(groups.get(key) ?? []), edgeItem])
  }
  const joinUnique = (texts: (string | null | undefined)[]) =>
    [...new Set(texts.filter(Boolean))].join(' · ')
  return [...groups.values()].map((group) => {
    const { target } = group[0]
    const kindLabel = TARGET_KIND_LABELS[target.kind] ?? target.kind
    const relations = joinUnique(group.map((edgeItem) => edgeItem.relationLabel))
    return {
      target,
      meta: joinUnique([
        relations,
        relations.includes(kindLabel) ? null : kindLabel,
        ...group.map((edgeItem) => formatEdgePeriod(edgeItem.period)),
      ]),
      detail: joinUnique([...group.map((edgeItem) => edgeItem.role), target.subtitle]),
    }
  })
}

export function EntityConnectionsCard({
  kind,
  entityId,
  title = '이어진 기록',
  shownIds,
  skipRelations,
}: {
  kind: SupportedSubjectKind
  entityId: string
  title?: string
  /** 같은 화면의 다른 자리에 이미 나온 것 — 되풀이하지 않는다 */
  shownIds?: ReadonlySet<string>
  /** 다른 탭이 이미 다 보여 주는 관계 */
  skipRelations?: ReadonlySet<string>
}) {
  const { colors } = useTheme()
  const [selectedKind, setSelectedKind] = useState<string>('ALL')
  
  const connectionsQuery = useQuery({
    queryKey: qk.entityGraph.connections(kind, entityId),
    queryFn: () => entityGraphApi.getConnections(kind, entityId),
    enabled: Boolean(entityId),
  })

  const connections = useMemo(
    () =>
      mergeByTarget(
        (connectionsQuery.data?.edges ?? []).filter(
          (edge) => !skipRelations?.has(edge.relation),
        ),
      ).filter(
        ({ target }) => !shownIds?.has(target.id),
      ),
    [connectionsQuery.data, shownIds, skipRelations],
  )

  const kindTabs = useMemo(() => {
    const counts = new Map<EntityConnectionTarget['kind'], number>()
    for (const { target } of connections) {
      counts.set(
        target.kind,
        (counts.get(target.kind) ?? 0) + 1,
      )
    }
    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([targetKind, count]) => ({
        key: targetKind,
        label: TARGET_KIND_LABELS[targetKind] ?? targetKind,
        count,
      }))
  }, [connections])

  const visibleConnections = useMemo(() => {
    if (selectedKind === 'ALL') return connections
    return connections.filter(({ target }) => target.kind === selectedKind)
  }, [connections, selectedKind])

  if (connectionsQuery.isLoading) {
    return (
      <DetailSection icon="link-outline" title={title}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="small" color={colors.brand.primary} />
        </View>
      </DetailSection>
    )
  }

  if (connectionsQuery.isError || connections.length === 0) {
    return null
  }

  return (
    <DetailSection icon="link-outline" title={title} count={connections.length}>
      <View style={styles.stack}>
        {kindTabs.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {[{ key: 'ALL', label: '전체', count: connections.length }, ...kindTabs].map((tab) => {
              const active = selectedKind === tab.key
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    haptics.selection()
                    setSelectedKind(tab.key)
                      }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active
                        ? colors.text.primary
                        : colors.bg.elevated,
                      borderColor: active
                        ? colors.text.primary
                        : colors.border.default,
                    },
                  ]}
                >
                  <Text
                    style={[
                      Typography.micro,
                      {
                        color: active
                          ? colors.bg.elevated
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

        <RowGroup
          key={selectedKind}
          items={visibleConnections}
          keyOf={({ target }) => `${target.kind}-${target.id}`}
          firstVisible={FIRST_VISIBLE}
          renderRow={({ target, meta, detail }) => {
            const canTap = target.accessible && isNavigableKind(target.kind)
            return (
              <ListRow
                leading={
                  <AvatarThumb
                    uri={target.imageUrl}
                    name={target.label}
                    icon={TARGET_KIND_ICONS[target.kind]}
                    size={44}
                    rounded={
                      target.kind !== 'country' &&
                      target.kind !== 'historicalCountry'
                    }
                  />
                }
                title={target.label}
                titleLines={2}
                meta={meta}
                detail={detail}
                onPress={canTap ? () => openConnectionTarget(target) : undefined}
              />
            )
          }}
        />
      </View>
    </DetailSection>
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
})
