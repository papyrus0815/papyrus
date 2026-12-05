import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { EventFormGroundingStrip, groundingInputFromDraft } from './event-form-grounding-strip'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))

const mockFind = jest.fn()
jest.mock('@/shared/api/event-form-grounding', () => ({
  findEventFormGrounding: (...args: unknown[]) => mockFind(...args),
}))

const input = {
  title: '강화도 조약',
  startDate: '1876-02-27',
  personNames: ['신헌', '윤자승'],
  countryNames: ['조선'],
}

beforeEach(() => mockFind.mockReset())

describe('groundingInputFromDraft', () => {
  it('매칭된 인물과 미등록 인물, 참여국 이름을 모두 확인 대상으로 삼는다', () => {
    expect(
      groundingInputFromDraft({
        title: ' 강화도 조약 ',
        startDate: '1876-02-27',
        domain: 'DIPLOMACY',
        persons: [{ name: '신헌' }],
        unmatchedPersons: [{ name: '윤자승' }],
        participants: [{ name: '조선' }],
      } as never),
    ).toEqual({
      title: '강화도 조약',
      startDate: '1876-02-27',
      domain: 'DIPLOMACY',
      personNames: ['신헌', '윤자승'],
      countryNames: ['조선'],
    })
    expect(groundingInputFromDraft({ title: '' } as never)).toBeNull()
  })
})

describe('EventFormGroundingStrip', () => {
  it('항목마다 근거가 있으면 근거 번호, 없으면 확인 필요로 보이고 근거를 펼쳐 볼 수 있다', async () => {
    mockFind.mockResolvedValue({
      refs: [
        { refKey: 'G1', title: '강화도 조약 체결 과정', locator: '체결 과정', docKind: 'EVENT_SECTION', snippet: '1876년 신헌이 회담했다.', yearLabel: '1876', sourceTier: null },
      ],
      checks: [
        { kind: 'date', label: '1876년', refKeys: ['G1'] },
        { kind: 'person', label: '신헌', refKeys: ['G1'] },
        { kind: 'person', label: '윤자승', refKeys: [] },
        { kind: 'country', label: '조선', refKeys: [] },
      ],
      latencyMs: 10,
    })
    renderWithTheme(<EventFormGroundingStrip input={input} onDismiss={jest.fn()} />)
    expect(mockFind).toHaveBeenCalledWith(input)
    expect(await screen.findByText('관련 기록 1건 · 확인됨 2 · 확인 필요 2')).toBeInTheDocument()
    expect(screen.getAllByText('확인 필요')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: '근거 1건 보기' }))
    expect(screen.getByText('1876년 신헌이 회담했다.')).toBeInTheDocument()
  })

  it('관련 기록이 없으면 직접 확인하라고 알린다', async () => {
    mockFind.mockResolvedValue({ refs: [], checks: [{ kind: 'person', label: '신헌', refKeys: [] }], latencyMs: 1 })
    renderWithTheme(<EventFormGroundingStrip input={input} onDismiss={jest.fn()} />)
    expect(await screen.findByText(/관련 기록이 없습니다/)).toBeInTheDocument()
  })

  it('근거 찾기가 실패하면 띠를 세우지 않는다', async () => {
    mockFind.mockRejectedValue(new Error('down'))
    const { container } = renderWithTheme(<EventFormGroundingStrip input={input} onDismiss={jest.fn()} />)
    await screen.findByRole('note').catch(() => null)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(container).toBeEmptyDOMElement()
  })
})
