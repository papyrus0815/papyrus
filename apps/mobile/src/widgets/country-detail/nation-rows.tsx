import React from 'react'
import type { Ionicons } from '@expo/vector-icons'
import type { NationTenure } from '@/src/shared/api/nation-records.types'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { tenureTitle } from '@/src/widgets/person-detail/tenure.lib'
import { joinDots, spanText, tenureEnd, tenureStart } from './nation.lib'

const FIRST_VISIBLE = 8

export interface NationRow {
  key: string
  title: string
  meta?: string | null
  detail?: string | null
  /** 없으면 묶음의 그림을 쓴다 */
  leading?: React.ReactNode
  hint?: string
  onPress?: () => void
}

/** 나라에 딸린 기록 한 묶음. 비었으면 그리지 않는다 */
export function NationSection({
  icon,
  title,
  rows,
  addLabel,
  onAdd,
}: {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  rows: readonly NationRow[]
  addLabel?: string
  onAdd?: () => void
}) {
  if (rows.length === 0) return null
  return (
    <DetailSection
      icon={icon}
      title={title}
      count={rows.length}
      rightAction={
        onAdd ? <SectionAddButton label={addLabel ?? title} onPress={onAdd} /> : null
      }
    >
      <RowGroup
        items={rows}
        keyOf={(row) => row.key}
        firstVisible={FIRST_VISIBLE}
        renderRow={(row) => (
          <ListRow
            leading={row.leading ?? <RowIcon name={icon} />}
            title={row.title}
            titleLines={2}
            meta={row.meta}
            detail={row.detail}
            detailLines={2}
            accessibilityHint={row.hint}
            onPress={row.onPress}
          />
        )}
      />
    </DetailSection>
  )
}

/** 자리를 지낸 사람 한 줄 — 누르면 그 사람에게 간다 */
export function tenureRow(tenure: NationTenure, showsNation: boolean): NationRow {
  const { person } = tenure
  const personName = person ? formatPersonDisplayName(person) : '이름 모를 사람'
  // 왕호가 있으면 사람들이 아는 그 이름을 앞세운다
  const title = tenure.regnalName || personName
  return {
    key: tenure.id,
    title,
    meta: joinDots(
      tenure.ordinal ? `제${tenure.ordinal}대` : null,
      tenureTitle(tenure),
      spanText(tenureStart(tenure), tenureEnd(tenure)),
    ),
    detail: joinDots(
      title === personName ? null : personName,
      showsNation ? tenure.historicalCountry?.name : null,
    ),
    leading: <AvatarThumb uri={person?.profileImageUrl} name={personName} size={44} />,
    onPress: person ? () => nav.toPersonDetail(person.id) : undefined,
  }
}

/** 오늘날 나라에서 볼 때만 '어느 옛 나라의 것인지'를 덧붙인다 */
export const eraNation = (
  record: { historicalCountry?: { name: string | null } | null },
  showsNation: boolean,
) => (showsNation ? (record.historicalCountry?.name ?? null) : null)
