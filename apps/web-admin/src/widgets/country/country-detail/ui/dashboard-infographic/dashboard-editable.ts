import { createContext, useContext } from 'react'

/**
 * 대시보드를 '채울 수 있는 사람'(주인)이 보고 있는가.
 * 채우기 단추(수반 등록·정당 추가)와 '아직 없는 기록' 줄은 주인에게만 의미가 있다 —
 * 공개 열람(아직 없음)이 생기면 그 화면에서 Provider로 false를 내려 한 번에 숨긴다. 기본은 주인.
 */
export const DashboardEditableContext = createContext(true)

export function useDashboardEditable(): boolean {
  return useContext(DashboardEditableContext)
}
