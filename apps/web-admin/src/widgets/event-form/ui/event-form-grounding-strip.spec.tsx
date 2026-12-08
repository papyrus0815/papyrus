import React from 'react'

import '@testing-library/jest-dom'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import {
  AiDraftReviewBar,
  type EventFormGrounding,
  EventFormGroundingChecks,
  groundingInputFromDraft,
  personGroundingOf,
  useEventFormGrounding,
} from './event-form-grounding-strip'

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

const RESULT = {
  refs: [
    { refKey: 'G1', title: '강화도 조약 체결 과정', locator: '체결 과정', docKind: 'EVENT_SECTION', snippet: '1876년 신헌이 회담했다.', yearLabel: '1876', sourceTier: null },
    { refKey: 'G2', title: '조선의 개항', locator: null, docKind: 'EVENT_SECTION', snippet: '조선은 문호를 열었다.', yearLabel: null, sourceTier: null },
  ],
  checks: [
    { kind: 'date' as const, label: '1876년', refKeys: ['G1'] },
    { kind: 'person' as const, label: '신헌', refKeys: ['G1'] },
    { kind: 'person' as const, label: '윤자승', refKeys: [] },
    { kind: 'country' as const, label: '조선', refKeys: ['G2'] },
  ],
  latencyMs: 10,
}

const ready: EventFormGrounding = { result: RESULT, loading: false, failed: false }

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

function GroundingHarness({ kinds }: { kinds: Array<'date' | 'person' | 'country'> }) {
  const grounding = useEventFormGrounding(input)
  return <EventFormGroundingChecks grounding={grounding} kinds={kinds} />
}

describe('useEventFormGrounding + EventFormGroundingChecks', () => {
  it('칸마다 그 칸의 항목만 — 근거 번호 또는 확인 필요, 그 칸이 가리키는 기록만 펼친다', async () => {
    mockFind.mockResolvedValue(RESULT)
    renderWithTheme(<GroundingHarness kinds={['person']} />)
    expect(mockFind).toHaveBeenCalledWith(input)
    expect(await screen.findByText('신헌')).toBeInTheDocument()
    expect(screen.getByText('윤자승')).toBeInTheDocument()
    expect(screen.getByText('확인 필요')).toBeInTheDocument()
    expect(screen.queryByText('1876년')).not.toBeInTheDocument()
    expect(screen.queryByText('조선')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '근거 1건 보기' }))
    expect(screen.getByText('1876년 신헌이 회담했다.')).toBeInTheDocument()
    expect(screen.queryByText('조선은 문호를 열었다.')).not.toBeInTheDocument()
  })

  it('다른 자리에서 보여 주는 이름은 빼고, 근거 찾기가 실패하면 아무것도 그리지 않는다', async () => {
    renderWithTheme(
      <EventFormGroundingChecks grounding={ready} kinds={['person']} excludeLabels={['윤 자승']} />,
    )
    expect(screen.getByText('신헌')).toBeInTheDocument()
    expect(screen.queryByText('윤자승')).not.toBeInTheDocument()

    mockFind.mockRejectedValue(new Error('down'))
    const { container } = renderWithTheme(<GroundingHarness kinds={['date']} />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(container).toBeEmptyDOMElement()
  })

  it('personGroundingOf는 띄어쓰기를 무시하고 이름의 근거 번호를 준다', () => {
    expect(personGroundingOf(ready, '신 헌')).toEqual(['G1'])
    expect(personGroundingOf(ready, '윤자승')).toEqual([])
    expect(personGroundingOf(ready, '박규수')).toBeUndefined()
  })
})

describe('AiDraftReviewBar', () => {
  it('반영 요약, 남은 일(누르면 그 칸으로), 근거 확인 필요, 되돌리기·다시 쓰기를 한 줄에 둔다', () => {
    const onJump = jest.fn()
    const onUndo = jest.fn()
    const onReopen = jest.fn()
    renderWithTheme(
      <AiDraftReviewBar
        summaryNote="13개 항목 반영"
        onUndo={onUndo}
        onReopen={onReopen}
        onDismiss={jest.fn()}
        grounding={ready}
        items={[
          { key: 'persons', label: '미등록 인물', count: 3, onJump },
          { key: 'organizations', label: '미등록 조직', count: 0, onJump: jest.fn() },
        ]}
      />,
    )
    expect(screen.getByText('13개 항목 반영')).toBeInTheDocument()
    expect(screen.queryByText(/미등록 조직/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /미등록 인물/ }))
    expect(onJump).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /근거 확인 필요/ }))
    expect(screen.getByText(/아카이브에 근거가 없는 항목 — 인물 윤자승/)).toBeInTheDocument()
    expect(screen.getByText('조선은 문호를 열었다.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /이전 값으로 되돌리기/ }))
    expect(onUndo).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /다시 쓰기/ }))
    expect(onReopen).toHaveBeenCalled()
  })
})
