import type { EventRelationDirection, EventRelationType } from '@/src/shared/api/types'

/** 두 사건이 이어진 모양 — 앞은 이 사건에서 본 말, 뒤는 반대쪽에서 본 말 */
export const RELATION_TYPES: Record<
  EventRelationType,
  { label: string; outgoing: string; incoming: string; directional: boolean }
> = {
  LED_TO: {
    label: '원인과 결과',
    outgoing: '이 사건이 불러온 일',
    incoming: '이 사건의 원인',
    directional: true,
  },
  INFLUENCED: {
    label: '영향',
    outgoing: '영향을 준 일',
    incoming: '영향을 받은 일',
    directional: true,
  },
  RESPONSE_TO: {
    label: '맞대응',
    outgoing: '이 사건이 맞선 일',
    incoming: '이 사건에 맞선 일',
    directional: true,
  },
  CONCURRENT: {
    label: '같은 때',
    outgoing: '같은 때 벌어진 일',
    incoming: '같은 때 벌어진 일',
    directional: false,
  },
  RELATED: {
    label: '그 밖의 연관',
    outgoing: '서로 이어진 일',
    incoming: '서로 이어진 일',
    directional: false,
  },
}

export function describeRelation(
  type: EventRelationType,
  direction: EventRelationDirection,
): string {
  return RELATION_TYPES[type][direction]
}
