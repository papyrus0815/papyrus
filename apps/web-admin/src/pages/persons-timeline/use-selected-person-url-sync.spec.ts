import { act, renderHook } from '@testing-library/react'

import { useSelectedPersonUrlSync } from './use-selected-person-url-sync'

/**
 * 라우터처럼 주소 쓰기를 '한 박자 늦게' 반영하는 가짜 URL.
 * writeUrlSelected는 값을 쌓아 두기만 하고, land()를 불러야 주소(urlSelected)가 바뀐다.
 */
function setup(initialUrl: string | null) {
  const pendingWrites: Array<string | null> = []
  const writeUrlSelected = jest.fn((personId: string | null) => {
    pendingWrites.push(personId)
  })
  const panelHistory: Array<string | null> = []
  const hook = renderHook(
    ({ urlSelected }: { urlSelected: string | null }) => {
      const sync = useSelectedPersonUrlSync({ enabled: true, urlSelected, writeUrlSelected })
      panelHistory.push(sync.panelPersonId)
      return sync
    },
    { initialProps: { urlSelected: initialUrl } },
  )
  let url = initialUrl
  const land = () => {
    while (pendingWrites.length > 0) {
      url = pendingWrites.shift() ?? null
      hook.rerender({ urlSelected: url })
    }
  }
  /** 주소가 늦게 바뀌기 전(옛 주소 그대로) 한 번 더 그린다 — 라우터 transition 사이의 렌더 */
  const renderWithStaleUrl = () => hook.rerender({ urlSelected: url })
  return { hook, land, renderWithStaleUrl, panelHistory, writeUrlSelected }
}

beforeEach(() => sessionStorage.clear())

describe('useSelectedPersonUrlSync — 주소가 늦게 반영돼도 드로어가 깜빡이지 않는다', () => {
  it('닫을 때 닫힘 → 다시 열림 → 닫힘이 되지 않는다', () => {
    const { hook, land, renderWithStaleUrl, panelHistory } = setup('p-sejong')
    expect(hook.result.current.panelPersonId).toBe('p-sejong')

    panelHistory.length = 0
    act(() => hook.result.current.closePanel())
    renderWithStaleUrl()
    land()

    expect(panelHistory.every((personId) => personId === null)).toBe(true)
    expect(hook.result.current.panelPersonId).toBeNull()
    expect(sessionStorage.getItem('person-list-selected-id')).toBeNull()
  })

  it('열 때 열림 → 닫힘 → 열림이 되지 않는다', () => {
    const { hook, land, renderWithStaleUrl, panelHistory } = setup(null)
    expect(hook.result.current.panelPersonId).toBeNull()

    panelHistory.length = 0
    act(() => hook.result.current.openPanel('p-yi'))
    renderWithStaleUrl()
    land()

    expect(panelHistory.every((personId) => personId === 'p-yi')).toBe(true)
    expect(sessionStorage.getItem('person-list-selected-id')).toBe('p-yi')
  })

  it('뒤로 가기처럼 바깥에서 바뀐 주소는 드로어에 반영한다', () => {
    const { hook } = setup('p-sejong')
    hook.rerender({ urlSelected: null })
    expect(hook.result.current.panelPersonId).toBeNull()
    hook.rerender({ urlSelected: 'p-yi' })
    expect(hook.result.current.panelPersonId).toBe('p-yi')
    expect(hook.result.current.activePanelPersonId).toBe('p-yi')
  })

  it('세션에만 남은 인물은 복원해 주소에도 적는다', () => {
    sessionStorage.setItem('person-list-selected-id', 'p-taejong')
    const { hook, land, writeUrlSelected } = setup(null)
    expect(hook.result.current.panelPersonId).toBe('p-taejong')
    expect(writeUrlSelected).toHaveBeenCalledWith('p-taejong')
    land()
    expect(hook.result.current.panelPersonId).toBe('p-taejong')
  })
})
