import React from 'react'
import { useBookmarkStore } from '@/src/entities/bookmark/bookmark-store'
import type { Person } from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { useQuickActions } from '@/src/shared/lib/quick-actions-store'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { ListRow } from '@/src/shared/ui/list-row'
import { formatPersonCountry } from './person-country'

function getPrimaryRole(person: Person, skipDynasty: boolean): string | null {
  return (
    person.regnalName ||
    person.sovereignReigns?.[0]?.regnalName ||
    person.sovereignReigns?.[0]?.title ||
    person.governmentTenures?.[0]?.title ||
    person.governmentTenures?.[0]?.positionDefinition?.title ||
    (skipDynasty ? null : person.dynasty?.name) ||
    null
  )
}

/** 목록 한 줄 — 얼굴·이름·생몰년, 그 아래 자리와 나라 */
export function PersonListRow({
  person,
  showInfluence = false,
  skipDynasty = false,
  skipNation,
}: {
  person: Person
  /** 영향력순일 때만 순서의 근거를 오른쪽에 적는다 */
  showInfluence?: boolean
  /** 모두 같은 가문·나라인 목록에서 줄마다 되풀이하지 않는다 */
  skipDynasty?: boolean
  skipNation?: string
}) {
  const isSaved = useBookmarkStore((state) => state.isBookmarked('person', person.id))
  const openActions = useQuickActions((state) => state.open)
  const displayName = formatPersonDisplayName(person)
  const nation = formatPersonCountry(person)
  return (
    <ListRow
      leading={
        <AvatarThumb uri={person.profileImageUrl} name={displayName} size={44} />
      }
      title={displayName}
      meta={formatPersonLifespan(person)}
      detail={[getPrimaryRole(person, skipDynasty), skipNation && nation?.endsWith(skipNation) ? null : nation]
        .filter(Boolean)
        .join(' · ')}
      trailing={
        showInfluence && typeof person.influence === 'number'
          ? String(person.influence)
          : null
      }
      saved={isSaved}
      accessibilityHint="길게 누르면 책갈피·수정·공유"
      onPress={() => nav.toPersonDetail(person.id)}
      onLongPress={() => openActions({ kind: 'person', person })}
    />
  )
}
