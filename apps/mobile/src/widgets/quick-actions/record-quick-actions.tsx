import React from 'react'
import { Share } from 'react-native'
import {
  useBookmarkStore,
  type BookmarkEntry,
} from '@/src/entities/bookmark/bookmark-store'
import { formatPersonCountry } from '@/src/entities/person/person-country'
import { formatEventPeriod, formatPersonLifespan } from '@/src/shared/lib/date'
import { haptics } from '@/src/shared/lib/haptics'
import { nav } from '@/src/shared/lib/nav'
import {
  useQuickActions,
  type QuickActionTarget,
} from '@/src/shared/lib/quick-actions-store'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { getDomainVisual, getEventMarkDomain } from '@/src/shared/theme/tokens'
import { ActionSheet } from '@/src/shared/ui/action-sheet'

type BookmarkDraft = Omit<BookmarkEntry, 'key' | 'savedAt'>

function describe(target: QuickActionTarget): {
  bookmark: BookmarkDraft
  detail?: string | null
  onEdit: () => void
} {
  if (target.kind === 'event') {
    const { event } = target
    return {
      bookmark: {
        kind: 'event',
        id: event.id,
        title: event.title,
        subtitle: formatEventPeriod(event),
        badge: getDomainVisual(event.domain).label,
        domain: getEventMarkDomain(event.domain, event.type),
        imageUrl: event.thumbnail,
      },
      detail: event.subtitle,
      onEdit: () => nav.toEventEdit(event.id),
    }
  }
  const { person } = target
  return {
    bookmark: {
      kind: 'person',
      id: person.id,
      title: formatPersonDisplayName(person),
      subtitle: formatPersonLifespan(person),
      badge: formatPersonCountry(person) ?? person.dynasty?.name ?? '인물',
      imageUrl: person.profileImageUrl,
    },
    onEdit: () => nav.toPersonEdit(person.id),
  }
}

/** 목록·연표에서 기록을 길게 누르면 뜨는 메뉴 — 앱에 하나만 둔다 */
export function RecordQuickActions() {
  const target = useQuickActions((state) => state.target)
  const visible = useQuickActions((state) => state.visible)
  const close = useQuickActions((state) => state.close)
  const toggleBookmark = useBookmarkStore((state) => state.toggleBookmark)
  const record = target ? describe(target) : null
  const isSaved = useBookmarkStore((state) =>
    record ? state.isBookmarked(record.bookmark.kind, record.bookmark.id) : false,
  )
  if (!record) return null

  const { bookmark, detail, onEdit } = record
  return (
    <ActionSheet
      visible={visible}
      title={bookmark.title}
      onClose={close}
      actions={[
        {
          key: 'bookmark',
          label: isSaved ? '책갈피 빼기' : '책갈피 꽂기',
          icon: isSaved ? 'bookmark' : 'bookmark-outline',
          onPress: () => {
            haptics.success()
            toggleBookmark(bookmark)
          },
        },
        {
          key: 'edit',
          label: '수정',
          icon: 'create-outline',
          onPress: onEdit,
        },
        {
          key: 'share',
          label: '공유',
          icon: 'share-outline',
          onPress: () => {
            void Share.share({
              message: `${bookmark.title}${
                bookmark.subtitle ? ` (${bookmark.subtitle})` : ''
              }${detail ? `\n${detail}` : ''}`,
            })
          },
        },
      ]}
    />
  )
}
