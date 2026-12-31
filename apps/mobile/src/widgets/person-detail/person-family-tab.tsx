import React, { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type {
  FamilyLinkKind,
  PersonBriefRef,
  PersonDetail,
} from '@/src/shared/api/types'
import { formatStructuredDate } from '@/src/shared/lib/date'
import { toDateField } from '@/src/shared/lib/date-field'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ActionSheet } from '@/src/shared/ui/action-sheet'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { showDialog } from '@/src/shared/ui/dialog'
import { ListRow, RowGroup } from '@/src/shared/ui/list-row'
import { AvatarThumb, EmptyState } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { NativeFamilyTree } from '@/src/widgets/family-tree/native-family-tree'
import {
  birthYearOf,
  KIN_KIND_LABELS,
  KIN_ROLES,
  type KinRole,
  marriageRankLabel,
  type SpouseRelation,
  unlinkNotice,
} from './kin.lib'
import { KinFinder } from './kin-finder'
import { KinPicker } from './kin-picker'
import { KinSheet, type KinTarget } from './kin-sheet'

interface FamilyRow {
  kind: FamilyLinkKind
  ref: PersonBriefRef
  relation?: SpouseRelation
}

export function familyRowsOf(person: PersonDetail): FamilyRow[] {
  const row = (kind: FamilyLinkKind, ref?: PersonBriefRef | null): FamilyRow[] =>
    ref ? [{ kind, ref }] : []
  return [
    ...row('father', person.father),
    ...row('mother', person.mother),
    ...row('adoptiveFather', person.adoptiveFather),
    ...row('adoptiveMother', person.adoptiveMother),
    ...(person.spouseRelations ?? []).flatMap((relation) =>
      row('spouse', relation.spouse).map((entry) => ({ ...entry, relation })),
    ),
    ...(person.children ?? []).flatMap((child) => row('child', child)),
    ...(person.siblings ?? []).flatMap((sibling) => row('sibling', sibling)),
  ]
}

/** '배우자 · 정실 · 1246년 혼인' */
function metaOf({ kind, relation }: FamilyRow): string {
  if (!relation) return KIN_KIND_LABELS[kind]
  const wedding = toDateField(
    { era: relation.marriageStartEra, year: relation.marriageStartYear },
    relation.marriageStartDate,
  )
  const weddingYear = formatStructuredDate({
    era: wedding.era,
    year: Number(wedding.year) || null,
    precision: 'year',
  })
  return [
    KIN_KIND_LABELS.spouse,
    marriageRankLabel(relation),
    weddingYear ? `${weddingYear} 혼인` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** 가계도와 가족 — 수정 화면으로 가지 않고 이 자리에서 잇고 뺀다 */
export function PersonFamilyTab({ person }: { person: PersonDetail }) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [includeCollaterals, setIncludeCollaterals] = useState(false)
  const [roleMenuOpen, setRoleMenuOpen] = useState(false)
  const [pickingRole, setPickingRole] = useState<KinRole | null>(null)
  const [finderOpen, setFinderOpen] = useState(false)
  const [target, setTarget] = useState<KinTarget | null>(null)

  const familyTreeQuery = useQuery({
    queryKey: [...qk.persons.familyTree(person.id), includeCollaterals] as const,
    queryFn: () => personsApi.getFamilyTree(person.id, includeCollaterals),
  })
  const personsQuery = useQuery({
    queryKey: qk.persons.list(),
    queryFn: () => personsApi.getAll(),
    enabled: roleMenuOpen || pickingRole !== null || target !== null,
  })

  const unlinkMutation = useMutation({
    mutationFn: (row: FamilyRow) =>
      personsApi.unlinkFamily(person.id, row.kind, row.ref.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
    },
    onError: (err) => {
      haptics.error()
      showDialog('가족에서 빼지 못했어요', formatErrorMessage(err))
    },
  })

  const rows = familyRowsOf(person)
  const linkedIds = new Set(rows.map((row) => row.ref.id))
  const roles = KIN_ROLES.filter(({ key }) => {
    if (key === 'father') return !(person.father && person.adoptiveFather)
    if (key === 'mother') return !(person.mother && person.adoptiveMother)
    return true
  })

  const manage = (row: FamilyRow) => {
    if (row.relation) {
      setTarget({ role: 'spouse', saved: row.relation })
      return
    }
    const relativeName = formatPersonDisplayName(row.ref)
    showDialog(
      `${KIN_KIND_LABELS[row.kind]}에서 뺄까요?`,
      unlinkNotice(row.kind, relativeName),
      [
        { text: '그냥 둘래요', style: 'cancel' },
        {
          text: '빼기',
          style: 'destructive',
          onPress: () => unlinkMutation.mutate(row),
        },
      ],
    )
  }

  return (
    <>
      {rows.length === 0 ? (
        <EmptyState
          title="아직 이어진 가족이 없어요"
          description="부모, 배우자, 자녀를 이으면 가계도가 그려져요."
          actionLabel="가족 잇기"
          onAction={() => setRoleMenuOpen(true)}
        />
      ) : (
        <>
          <DetailSection
            icon="git-network-outline"
            title="가계도"
            rightAction={
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: includeCollaterals }}
                hitSlop={10}
                onPress={() => {
                  haptics.selection()
                  setIncludeCollaterals((prev) => !prev)
                }}
                style={styles.collateralToggle}
              >
                <Ionicons
                  name={includeCollaterals ? 'checkbox' : 'square-outline'}
                  size={17}
                  color={includeCollaterals ? colors.brand.primary : colors.text.muted}
                />
                <Text style={[Typography.caption, { color: colors.text.secondary }]}>
                  친척까지
                </Text>
              </Pressable>
            }
          >
            <NativeFamilyTree
              person={person}
              familyTreeData={familyTreeQuery.data}
              onSelectPerson={(targetId) => nav.toPersonDetail(targetId)}
            />
          </DetailSection>
          <DetailSection
            icon="people-outline"
            title="가족"
            count={rows.length}
            rightAction={
              <SectionAddButton label="가족 추가" onPress={() => setRoleMenuOpen(true)} />
            }
          >
            <RowGroup
              items={rows}
              keyOf={(row, index) => `${row.kind}-${row.ref.id}-${index}`}
              renderRow={(row) => {
                const relativeName = formatPersonDisplayName(row.ref)
                return (
                  <ListRow
                    leading={
                      <AvatarThumb
                        uri={row.ref.profileImageUrl}
                        name={relativeName}
                        size={44}
                      />
                    }
                    title={relativeName}
                    meta={metaOf(row)}
                    detail={row.relation?.note}
                    detailLines={2}
                    onPress={() => nav.toPersonDetail(row.ref.id)}
                    action={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          row.relation
                            ? `${relativeName}와의 혼인 고치기`
                            : `${relativeName} 가족에서 빼기`
                        }
                        disabled={unlinkMutation.isPending}
                        hitSlop={10}
                        onPress={() => {
                          haptics.light()
                          manage(row)
                        }}
                        style={styles.more}
                      >
                        <Ionicons
                          name="ellipsis-horizontal"
                          size={18}
                          color={colors.text.muted}
                        />
                      </Pressable>
                    }
                  />
                )
              }}
            />
          </DetailSection>
        </>
      )}

      <ActionSheet
        visible={roleMenuOpen}
        title="누구를 이을까요?"
        actions={[
          {
            key: 'ai',
            label: 'AI로 찾기',
            icon: 'sparkles-outline',
            onPress: () => setFinderOpen(true),
          },
          ...roles.map(({ key, label, icon }) => ({
            key,
            label,
            icon,
            onPress: () => setPickingRole(key),
          })),
        ]}
        onClose={() => setRoleMenuOpen(false)}
      />
      <KinPicker
        role={pickingRole}
        persons={personsQuery.data ?? []}
        loading={personsQuery.isLoading}
        selfId={person.id}
        selfGender={person.gender}
        birthYear={birthYearOf(person)}
        surname={person.surname?.trim() ?? ''}
        nationIds={[person.historicalCountryId, person.countryId].flatMap((id) =>
          id ? [id] : [],
        )}
        dynastyId={person.dynastyId}
        excludedIds={linkedIds}
        canCreate
        onPick={(choice) => {
          if (pickingRole) setTarget({ role: pickingRole, choice })
        }}
        onClose={() => setPickingRole(null)}
      />
      {finderOpen ? (
        <KinFinder
          person={person}
          linkedIds={linkedIds}
          onClose={() => setFinderOpen(false)}
        />
      ) : null}
      {target ? (
        <KinSheet
          person={person}
          persons={personsQuery.data ?? []}
          target={target}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  collateralToggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
})
