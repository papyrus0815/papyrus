import React, { useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import type { EventContextLink } from '@/src/shared/api/event-extras.types'
import { commentsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem, EventRelationItem } from '@/src/shared/api/types'
import { formatEventPeriod, formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { AddTiles } from '@/src/shared/ui/add-tiles'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { CommentsSection } from './comments-section'
import { ChildRelationsSection } from './from-children'
import type { collectChildRelations } from './from-children.lib'
import { EventLinkPicker } from './event-link-picker'
import { collectCountries } from './participants.lib'
import { describeRelation, RELATION_TYPES } from './relation.lib'
import { RelationSheet, type RelationTarget } from './relation-sheet'

const TREATY_LINK_LABELS: Record<string, string> = {
  SIGNING: '조약 체결',
  RATIFICATION: '비준·발효',
  VIOLATION: '파기·위반',
  RELATED: '관련 조약',
}

const CONTEXT_DOMAIN_LABELS: Record<string, string> = {
  LAW: '법령·지침',
  SOCIAL_PHENOMENON: '사회 현상·사상',
  NATURAL_FEATURE: '지형·하천',
  INFRASTRUCTURE: '기반시설',
  CLIMATE: '기후·기상',
  RESOURCE: '자원·물자',
  COMPANY_FACILITY: '공장·시설',
}

const CONTEXT_ROLE_LABELS: Record<string, string> = {
  BACKGROUND: '배경',
  CAUSE: '원인',
  OBJECTIVE: '목표',
  OBSTACLE: '걸림돌',
  INSTRUMENT: '수단',
  OUTCOME: '결과',
}

function formatRelationDate(related: EventRelationItem['event']): string {
  if (related.startDate)
    return formatEventPeriod({
      startDate: related.startDate,
      startDatePrecision: related.startDatePrecision,
    })
  return (
    formatStructuredDate({
      era: related.startEra,
      year: related.startYear,
      month: related.startMonth,
      day: related.startDay,
      precision: related.startDatePrecision ?? 'year',
    }) ?? '연대 미상'
  )
}

/** 앞선 일 → 뒤이은 일 → 나란한 일 */
function rankRelation(relation: EventRelationItem): number {
  if (!RELATION_TYPES[relation.relationType].directional) return 2
  return relation.direction === 'incoming' ? 0 : 1
}

/** 참여·전개·결과 탭이나 이 탭 위쪽에 이미 나온 것들 */
function listShownIds(event: EventItem): string[] {
  return [
    event.parentEvent?.id,
    ...collectCountries(event).map((country) => country.id),
    ...(event.relatedPersons ?? []).map((entry) => entry.personId),
    ...(event.sides ?? []).flatMap((side) => [
      ...side.participants.map(
        (member) => member.historicalCountryId ?? member.countryId,
      ),
      ...side.persons.map((member) => member.personId),
    ]),
    ...(event.extraParents ?? []).map((parent) => parent.id),
    ...(event.childEvents ?? []).map((child) => child.id),
    ...(event.extraChildren ?? []).map((child) => child.id),
    ...(event.treaties ?? []).map((treaty) => treaty.id),
    ...(event.organizations ?? []).map((org) => org.organizationId),
  ].filter((id): id is string => Boolean(id))
}

/** 연관 — 앞뒤로 이어진 사건, 조약, 선전포고, 배경이 된 것들, 한마디 */
export function ContextTab({
  event,
  relations,
  relationsLoading,
  contextLinks,
  childLinks,
  onFindCauses,
}: {
  event: EventItem
  relations: readonly EventRelationItem[]
  relationsLoading: boolean
  contextLinks: readonly EventContextLink[]
  childLinks: ReturnType<typeof collectChildRelations>
  onFindCauses: () => void
}) {
  const { colors } = useTheme()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [relationTarget, setRelationTarget] = useState<RelationTarget | null>(null)
  const [writingComment, setWritingComment] = useState(false)
  // 서버는 하위 사건의 한마디를 받지 않는다
  const takesComments = !event.parentEventId
  const commentsQuery = useQuery({
    queryKey: qk.comments(event.id),
    queryFn: () => commentsApi.list(event.id),
    enabled: takesComments,
  })
  const shownIds = useMemo(
    () => new Set([...listShownIds(event), ...relations.map((row) => row.event.id)]),
    [event, relations],
  )
  const divider = { borderTopColor: colors.border.hairline }
  const sortedRelations = [...relations].sort(
    (left, right) => rankRelation(left) - rankRelation(right),
  )
  const warDeclarations = [
    ...(event.warDeclarations ?? []),
    ...(event.warDeclarationsInWar ?? []),
  ]

  return (
    <View style={styles.stack}>
      {relationsLoading ? (
        <ActivityIndicator size="small" color={colors.brand.primary} />
      ) : null}
      {sortedRelations.length > 0 ? (
        <DetailSection
          icon="git-compare-outline"
          title="앞뒤로 이어진 사건"
          count={relations.length}
          rightAction={
            <SectionAddButton
              label="이어진 사건 추가"
              onPress={() => setPickerOpen(true)}
            />
          }
        >
          <View>
            {sortedRelations.map((relation, relationIndex) => (
              <View
                key={relation.id}
                style={[
                  styles.row,
                  relationIndex > 0 && [styles.rowDivider, divider],
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    haptics.light()
                    nav.toEventDetail(relation.event.id)
                  }}
                  style={({ pressed }) => [
                    styles.flex,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                    {describeRelation(relation.relationType, relation.direction)}
                    <Text style={{ fontWeight: '400' }}>
                      {'  '}
                      {formatRelationDate(relation.event)}
                    </Text>
                  </Text>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(relation.event.title)}
                  </Text>
                  {relation.description ? (
                    <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                      {keepWords(relation.description)}
                    </Text>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${relation.event.title} 연결 고치기`}
                  hitSlop={12}
                  onPress={() => {
                    haptics.selection()
                    setRelationTarget({ kind: 'saved', relation })
                  }}
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={18}
                    color={colors.text.muted}
                  />
                </Pressable>
              </View>
            ))}
          </View>
        </DetailSection>
      ) : null}

      {childLinks.length > 0 ? <ChildRelationsSection links={childLinks} /> : null}

      {event.treaties && event.treaties.length > 0 ? (
        <DetailSection
          icon="document-text-outline"
          title="관련 조약"
          count={event.treaties.length}
        >
          <View>
            {event.treaties.map((treaty, treatyIndex) => {
              const signatories = [
                ...new Set(
                  (treaty.signatories ?? []).flatMap(
                    (signatory) =>
                      signatory.countryName ?? signatory.personName ?? [],
                  ),
                ),
              ]
              return (
                <View
                  key={treaty.linkId || treaty.id}
                  style={[
                    styles.block,
                    treatyIndex > 0 && [styles.rowDivider, divider],
                  ]}
                >
                  <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                    {[
                      treaty.linkType ? TREATY_LINK_LABELS[treaty.linkType] : null,
                      treaty.signDate?.slice(0, 10),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(treaty.name)}
                  </Text>
                  {signatories.length > 0 ? (
                    <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                      {keepWords(signatories.join(' · '))}
                    </Text>
                  ) : null}
                  {treaty.summary ? (
                    <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                      {keepWords(treaty.summary)}
                    </Text>
                  ) : null}
                  {treaty.termsPreview && treaty.termsPreview.length > 0 ? (
                    <View style={[styles.terms, { backgroundColor: colors.bg.subtle }]}>
                      {treaty.termsPreview.map((term) => (
                        <Text
                          key={term.id}
                          style={[Typography.bodySm, { color: colors.text.secondary }]}
                        >
                          {keepWords(
                            `제${term.order}조${term.title ? ` ${term.title}` : ''}${term.isSecret ? ' (비밀)' : ''} — ${term.excerpt}`,
                          )}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>
              )
            })}
          </View>
        </DetailSection>
      ) : null}

      {warDeclarations.length > 0 ? (
        <DetailSection
          icon="flag-outline"
          title="선전포고"
          count={warDeclarations.length}
        >
          <View>
            {warDeclarations.map((declaration, declarationIndex) => {
              const title = declaration.displayTitle
              const namesBoth =
                title.includes(declaration.declaringCountryName) &&
                title.includes(declaration.targetCountryName)
              return (
                <View
                  key={declaration.id}
                  style={[
                    styles.block,
                    declarationIndex > 0 && [styles.rowDivider, divider],
                  ]}
                >
                  <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                    {keepWords(title)}
                  </Text>
                  {namesBoth ? null : (
                    <Text style={[Typography.bodySm, { color: colors.text.secondary }]}>
                      {declaration.declaringCountryName} →{' '}
                      {declaration.targetCountryName}
                    </Text>
                  )}
                  {declaration.casusBelli ? (
                    <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                      {keepWords(declaration.casusBelli)}
                    </Text>
                  ) : null}
                </View>
              )
            })}
          </View>
        </DetailSection>
      ) : null}

      {contextLinks.length > 0 ? (
        <DetailSection
          icon="layers-outline"
          title="법령과 환경"
          count={contextLinks.length}
        >
          <View>
            {contextLinks.map((link, linkIndex) => (
              <View
                key={link.id}
                style={[
                  styles.block,
                  linkIndex > 0 && [styles.rowDivider, divider],
                ]}
              >
                <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
                  {[
                    CONTEXT_DOMAIN_LABELS[link.domain],
                    CONTEXT_ROLE_LABELS[link.role],
                    link.sideName,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                  {keepWords(link.title)}
                </Text>
                {link.note || link.subtitle ? (
                  <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                    {keepWords(link.note ?? link.subtitle ?? '')}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </DetailSection>
      ) : null}

      <EntityConnectionsCard
        kind="event"
        entityId={event.id}
        title="그 밖에 이어진 기록"
        shownIds={shownIds}
      />
      {takesComments ? (
        <CommentsSection
          eventId={event.id}
          writing={writingComment}
          onWritingChange={setWritingComment}
        />
      ) : null}

      <AddTiles
        tiles={[
          ...(relationsLoading || relations.length > 0
            ? []
            : [
                {
                  key: 'relation',
                  icon: 'git-compare-outline' as const,
                  label: '이어진 사건',
                  hint: '무엇이 이 일을 불렀고 무엇으로 이어졌는지 이어요',
                  onPress: () => setPickerOpen(true),
                },
              ]),
          {
            key: 'causes',
            icon: 'sparkles',
            label: 'AI로 앞뒤 찾기',
            hint: '이 일의 원인과 결과가 된 사건을 찾아 드려요',
            onPress: onFindCauses,
          },
          ...(takesComments && commentsQuery.data?.length === 0
            ? [
                {
                  key: 'comment',
                  icon: 'chatbubble-outline' as const,
                  label: '한마디',
                  hint: '떠오른 생각이나 나중에 확인할 것을 적어 두세요',
                  onPress: () => setWritingComment(true),
                },
              ]
            : []),
        ]}
      />

      {pickerOpen ? (
        <EventLinkPicker
          title="이을 사건"
          excludeIds={
            new Set([event.id, ...relations.map((relation) => relation.event.id)])
          }
          onPick={(candidate) =>
            setRelationTarget({
              kind: 'new',
              eventId: candidate.id,
              title: candidate.title,
            })
          }
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
      {relationTarget ? (
        <RelationSheet
          eventId={event.id}
          target={relationTarget}
          onClose={() => setRelationTarget(null)}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  stack: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  block: { gap: 3, paddingVertical: 11 },
  rowDivider: { borderTopWidth: 1 },
  terms: { borderRadius: Radii.sm, padding: 11, gap: 6, marginTop: 4 },
})
