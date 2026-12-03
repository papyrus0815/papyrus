import { renderHook } from '@testing-library/react'

import { pathKeys } from '@/shared/router'

import { useRichTextProseClick } from './use-rich-text-prose-click'

// 사건 링크 경로는 API를 부르지 않는다 — 클라이언트(import.meta)를 끌어오지 않도록 차단.
jest.mock('@/shared/api/dynasty', () => ({ dynastyApi: {} }))
jest.mock('@/shared/api/glossary', () => ({ getGlossaryTermById: jest.fn() }))
jest.mock('@/shared/api/military-unit', () => ({ militaryUnitApi: {} }))
jest.mock('@/shared/api/political-party', () => ({ politicalPartyApi: {} }))

function clickOnEventLink(handleProseClick: (event: React.MouseEvent) => void) {
  const host = document.createElement('div')
  host.innerHTML =
    '<p>앞 문장 <span class="entity-link" data-entity-type="event" data-entity-id="evt-42">사라예보 사건</span></p>'
  const link = host.querySelector('.entity-link') as HTMLElement
  const preventDefault = jest.fn()
  handleProseClick({
    target: link,
    preventDefault,
    clientX: 0,
    clientY: 0,
  } as unknown as React.MouseEvent)
  return { preventDefault }
}

describe('useRichTextProseClick — 사건 엔티티 링크', () => {
  it('onEventClick이 있으면 라우팅 대신 콜백으로 사건 id를 넘긴다', () => {
    const navigate = jest.fn()
    const onEventClick = jest.fn()
    const { result } = renderHook(() =>
      useRichTextProseClick({ navigate, onPersonClick: jest.fn(), onEventClick }),
    )

    const { preventDefault } = clickOnEventLink(result.current.handleProseClick)

    expect(onEventClick).toHaveBeenCalledWith('evt-42')
    expect(navigate).not.toHaveBeenCalled()
    expect(preventDefault).toHaveBeenCalled()
  })

  it('onEventClick이 없으면 기존처럼 사건 상세로 이동한다', () => {
    const navigate = jest.fn()
    const { result } = renderHook(() =>
      useRichTextProseClick({ navigate, onPersonClick: jest.fn() }),
    )

    clickOnEventLink(result.current.handleProseClick)

    expect(navigate).toHaveBeenCalledWith(pathKeys.events.detail('evt-42'))
  })
})
