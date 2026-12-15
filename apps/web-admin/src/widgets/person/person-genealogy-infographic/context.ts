import { createContext, useContext } from 'react'
import type { FamilyTreePerson } from '@/shared/api/persons-family-tree'
import type { KinshipInfo } from './kinship'

/**
 * familyTreeData.nodes 의 id→FamilyTreePerson 룩업.
 * 주 사용처: NodePerson 카드(부모·형제·배우자·자녀)가 country 필드를 갖지 않을 때
 * 같은 ID로 BFS 응답에서 country/sovereignCountry 정보를 보완.
 */
export const FamilyTreeLookupContext = createContext<Map<string, FamilyTreePerson>>(
  new Map(),
)

/**
 * 기준 인물(ego) 대비 각 노드 ID의 친족 호칭·촌수 룩업.
 * CardHoverInfo에서 모든 카드 툴팁 상단에 '기준 관계'를 자동 표시하는 데 사용.
 */
export const KinshipLookupContext = createContext<Map<string, KinshipInfo>>(
  new Map(),
)

/**
 * 각 노드 ID의 배우자 표시명 배열 룩업.
 * CardHoverInfo에서 조상·형제·자녀·후손 카드의 호버 버블에 '배우자' 라인을 자동 표시하는 데 사용.
 */
export const SpouseNamesLookupContext = createContext<Map<string, string[]>>(
  new Map(),
)

/**
 * 기준 인물(ego) 전환(피벗) 핸들러 컨텍스트.
 * 제공되면 기준 인물 외 열람 가능한 모든 카드 우상단에 '이 인물을 기준으로 가계도 보기' 빠른 액션이 노출된다.
 */
export const PivotPersonContext = createContext<{
  egoId?: string | null
  onPivotPerson?: ((personId: string) => void) | null
}>({})

/**
 * 트리 전역 시각 필터·하이라이트 컨텍스트 (검색 일치·군주 계승 강조·중복 조상 동시 강조).
 */
export const TreeVisualStateContext = createContext<{
  searchMatchedIds?: ReadonlySet<string> | null
  activeSearchTargetId?: string | null
  monarchFocusMode?: boolean
  duplicatePersonIds?: ReadonlySet<string> | null
  hoveredDuplicatePersonId?: string | null
  onHoverDuplicatePerson?: ((personId: string | null) => void) | null
}>({})

export type UnlinkRelationPayload = {
  kind:
    | 'father'
    | 'mother'
    | 'adoptiveFather'
    | 'adoptiveMother'
    | 'spouse'
    | 'child'
    | 'sibling'
  targetId: string
  targetName: string
}

export type UnlinkRelationHandler = (payload: UnlinkRelationPayload) => void

/**
 * 이 노드의 상세를 현재 계정이 열 수 있는지 (서버 isOwned 기반).
 * BFS 응답(lookup)에 있고 isOwned=false면 클릭 비활성(열면 404) → false 반환.
 * lookup에 없으면(로딩중·직접prop 전용 노드) 정보가 없으므로 제한하지 않음(true).
 */
export function useNodeOpenable(id?: string | null): boolean {
  const lookup = useContext(FamilyTreeLookupContext)
  if (!id) return true
  return lookup.get(id)?.isOwned !== false
}
