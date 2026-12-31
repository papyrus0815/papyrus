import React from 'react'
import { EventDomainMark } from '@/src/entities/event/event-card'
import type { RecordKind } from '@/src/shared/lib/nav'
import { AvatarThumb } from '@/src/shared/ui/primitives'

/** 사건은 분야 그림, 사람은 둥근 얼굴, 나라는 네모난 문장 */
export function RecordThumb({
  kind,
  title,
  imageUrl,
  emoji,
  domain,
  size = 44,
}: {
  kind: RecordKind
  title: string
  imageUrl?: string | null
  emoji?: string | null
  domain?: string | null
  size?: number
}) {
  if (kind === 'event' && !imageUrl && domain)
    return <EventDomainMark domain={domain} size={size} />
  return (
    <AvatarThumb
      uri={imageUrl}
      name={title}
      emoji={emoji}
      icon={kind === 'event' ? 'book-outline' : undefined}
      size={size}
      rounded={kind !== 'country' && kind !== 'historicalCountry'}
    />
  )
}
