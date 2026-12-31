import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { EventDepartmentLink } from '@/src/shared/api/event-extras.types'
import type { EventItem } from '@/src/shared/api/types'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { AGENCY_ROLES, getAgency, getAgencyCountry } from './agencies.lib'

const CABINET_ROLE_LABELS: Record<string, string> = {
  ORIGIN: '발단',
  PARTY: '당사자',
  MEDIATOR: '중재자',
  AFFECTED: '영향받음',
}

interface AgencyRow {
  id: string
  name: string
  aside: string | null
  note: string | null | undefined
  link?: EventDepartmentLink
}

/** 기관과 내각 — 누가 내리고 누가 받았는지 한 일끼리 모아 본다 */
export function AgenciesSection({
  event,
  links,
  onAdd,
  onEdit,
}: {
  event: EventItem
  links: readonly EventDepartmentLink[]
  onAdd: () => void
  onEdit: (link: EventDepartmentLink) => void
}) {
  const { colors } = useTheme()
  const cabinets = event.cabinetEvents ?? []
  const countryNames = new Set(links.map((link) => getAgencyCountry(getAgency(link))))
  // 모두 같은 나라면 줄마다 되풀이하지 않고 위에 한 번만 적는다
  const sharedCountry =
    links.length > 1 && cabinets.length === 0 && countryNames.size === 1
      ? [...countryNames][0]
      : null

  const groups: { label: string; rows: AgencyRow[] }[] = [
    ...AGENCY_ROLES.map((role) => ({
      label: role.label,
      rows: links
        .filter((link) => link.role === role.key)
        .map((link): AgencyRow => {
          const agency = getAgency(link)
          return {
            id: link.id,
            name: agency?.name ?? '이름 없는 기관',
            aside: sharedCountry ? null : getAgencyCountry(agency),
            note: link.roleDescription,
            link,
          }
        }),
    })),
    {
      label: '내각',
      rows: cabinets.map((cabinet) => ({
        id: cabinet.id,
        name: cabinet.cabinet?.name ?? '이름 없는 내각',
        aside: cabinet.role ? (CABINET_ROLE_LABELS[cabinet.role] ?? null) : null,
        note: cabinet.note,
      })),
    },
  ].filter((group) => group.rows.length > 0)
  if (groups.length === 0) return null

  return (
    <DetailSection
      icon="podium-outline"
      title={cabinets.length > 0 ? '기관과 내각' : '기관'}
      count={links.length + cabinets.length}
      rightAction={<SectionAddButton label="기관 추가" onPress={onAdd} />}
    >
      {sharedCountry ? (
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          모두 {keepWords(sharedCountry)}
        </Text>
      ) : null}
      {groups.map((group, groupIndex) => (
        <View
          key={group.label}
          style={
            groupIndex > 0
              ? [styles.divided, { borderTopColor: colors.border.hairline }]
              : null
          }
        >
          <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
            {group.label}
          </Text>
          {group.rows.map((row) => (
            <Pressable
              key={row.id}
              accessibilityRole={row.link ? 'button' : undefined}
              accessibilityHint={row.link ? '눌러서 고칩니다' : undefined}
              disabled={!row.link}
              onPress={() => {
                if (!row.link) return
                haptics.selection()
                onEdit(row.link)
              }}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[Typography.titleMd, { color: colors.text.primary }]}>
                {keepWords(row.name)}
                {row.aside ? (
                  <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                    {'  '}
                    {keepWords(row.aside)}
                  </Text>
                ) : null}
              </Text>
              {row.note ? (
                <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
                  {keepWords(row.note)}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ))}
    </DetailSection>
  )
}

const styles = StyleSheet.create({
  divided: { borderTopWidth: 1, paddingTop: 12 },
  row: { gap: 2, paddingVertical: 7 },
})
