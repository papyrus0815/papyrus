import React, { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQuery } from '@tanstack/react-query'
import type { EventContextLink } from '@/src/shared/api/event-extras.types'
import { eventsApi, qk } from '@/src/shared/api/endpoints'
import type { EventItem, EventRelationItem } from '@/src/shared/api/types'
import { formatEventPeriod, formatStructuredDate } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Radii, Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { DashedSlot } from '@/src/shared/ui/form-fields'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { EntityConnectionsCard } from '@/src/widgets/entity-graph/entity-connections-card'
import { CommentsSection } from './comments-section'
import { EventLinkPicker } from './event-link-picker'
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

/** 연관 — 앞뒤로 이어진 사건, 조약, 선전포고, 배경이 된 것들, 한마디 */
export function ContextTab({
  event,
  relations,
  relationsLoading,
  contextLinks,
  onFindCauses,
}: {
  event: EventItem
  relations: readonly EventRelationItem[]
  relationsLoading: boolean
  contextLinks: readonly EventContextLink[]
  onFindCauses: () => void
}) {
  const { colors } = useTheme()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [relationTarget, setRelationTarget] = useState<RelationTarget | null>(null)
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
        {relationsLoading ? (
          <ActivityIndicator size="small" color={colors.brand.primary} />
        ) : null}
        {sortedRelations.length > 0 ? (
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
        ) : null}
        <DashedSlot
          icon="sparkles"
          label="AI로 원인과 결과 찾기"
          hint="무엇이 이 일을 불렀고 무엇으로 이어졌는지 찾아요"
          onPress={onFindCauses}
        />
      </DetailSection>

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

      <EntityConnectionsCard kind="event" entityId={event.id} title="이어진 기록" />
      {/* 서버는 하위 사건의 한마디를 받지 않는다 */}
      {event.parentEventId ? null : <CommentsSection eventId={event.id} />}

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

const DEPARTMENT_ROLE_LABELS: Record<string, string> = {
  ISSUER: '발령·작성',
  RECIPIENT: '수령·집행',
  PRINCIPAL: '주체',
  PARTICIPANT: '관여',
}

const CABINET_ROLE_LABELS: Record<string, string> = {
  ORIGIN: '발단',
  PARTY: '당사자',
  MEDIATOR: '중재자',
  AFFECTED: '영향받음',
}

/** 참여 탭의 기관과 내각 */
export function AgenciesSection({ event }: { event: EventItem }) {
  const { colors } = useTheme()
  const departmentsQuery = useQuery({
    queryKey: qk.events.departments(event.id),
    queryFn: () => eventsApi.getDepartments(event.id),
  })
  const rows = [
    ...(departmentsQuery.data ?? []).map((link) => ({
      id: link.id,
      name: link.department?.name ?? link.militaryUnit?.name ?? '이름 없는 기관',
      facts: [
        DEPARTMENT_ROLE_LABELS[link.role],
        link.militaryUnit?.historicalCountry?.name ??
          link.militaryUnit?.country?.name,
      ],
      note: link.roleDescription,
    })),
    ...(event.cabinetEvents ?? []).map((link) => ({
      id: link.id,
      name: link.cabinet?.name ?? '이름 없는 내각',
      facts: ['내각', link.role ? CABINET_ROLE_LABELS[link.role] : null],
      note: link.note,
    })),
  ]
  if (rows.length === 0) return null
  return (
    <DetailSection icon="podium-outline" title="기관과 내각" count={rows.length}>
      <View>
        {rows.map((row, rowIndex) => (
          <View
            key={row.id}
            style={[
              styles.block,
              rowIndex > 0 && [
                styles.rowDivider,
                { borderTopColor: colors.border.hairline },
              ],
            ]}
          >
            <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
              {keepWords(row.name)}
            </Text>
            {row.facts.some(Boolean) ? (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {row.facts.filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            {row.note ? (
              <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                {keepWords(row.note)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </DetailSection>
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
