import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from 'styled-components'

import { getTheme } from '@/shared/styles/theme'

import { type EventDetail } from '../use-event-detail'
import { type EventPersonEntry } from './actors/actors.lib'
import {
  sharedEndingOf,
  WarDeclarationEnding,
  WarDeclarationRow,
  type WarDeclarationRowData,
} from './war-declaration-row'
import { hasVersusBoard, isEveryoneOnBoard, peopleBySide, shortSideName } from './war-ledger-strip'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))

type Side = NonNullable<EventDetail['sides']>[number]

const side = (id: string, name: string, countryIds: string[]) =>
  ({
    id,
    name,
    participants: countryIds.map((countryId) => ({ participantId: `${id}-${countryId}`, countryId: null, historicalCountryId: countryId, name: countryId })),
  }) as unknown as Side

const person = (id: string, historicalCountryId: string | null, sideId: string | null = null) =>
  ({ id, personId: id, historicalCountryId, countryId: null, sideId }) as unknown as EventPersonEntry

const declaration = (overrides: Partial<WarDeclarationRowData> = {}): WarDeclarationRowData => ({
  id: 'wd-1',
  kind: 'FORMAL_DECLARATION',
  casusBelli: '최후통첩 거부',
  declaringCountryId: null,
  declaringHistoricalCountryId: 'france',
  declaringCountryName: '프랑스 제2제국',
  declaringFlagEmoji: null,
  targetCountryId: null,
  targetHistoricalCountryId: 'russia',
  targetCountryName: '러시아 제국',
  targetFlagEmoji: null,
  declaredEra: 'AD',
  declaredYear: 1854,
  declaredMonth: 3,
  declaredDay: 27,
  declaredPrecision: 'day',
  terminationKind: 'PEACE_TREATY',
  endedEra: 'AD',
  endedYear: 1856,
  endedMonth: 3,
  endedDay: 30,
  ...overrides,
})

const renderUi = (node: React.ReactNode) =>
  render(
    <ThemeProvider theme={getTheme('light')}>
      <MemoryRouter>{node}</MemoryRouter>
    </ThemeProvider>,
  )

describe('대진표 — 인물의 진영', () => {
  const allied = side('allied', '동맹국 측', ['france', 'britain'])
  const russia = side('russia-side', '러시아 측', ['russia'])

  it('진영을 안 정한 인물은 소속 나라가 선 진영에 세운다', () => {
    const placed = peopleBySide([allied, russia], [person('napoleon', 'france'), person('nicholas', 'russia')])
    expect(placed.get('allied')?.map((entry) => entry.id)).toEqual(['napoleon'])
    expect(placed.get('russia-side')?.map((entry) => entry.id)).toEqual(['nicholas'])
  })

  it('직접 정한 진영이 소속 나라보다 먼저다', () => {
    const placed = peopleBySide([allied, russia], [person('defector', 'france', 'russia-side')])
    expect(placed.get('allied')).toBeUndefined()
    expect(placed.get('russia-side')).toHaveLength(1)
  })

  it('편을 바꿔 양쪽에 선 나라의 인물은 어느 쪽에도 넣지 않는다', () => {
    const placed = peopleBySide(
      [side('axis', '추축국', ['italy']), side('allies', '연합국', ['italy'])],
      [person('someone', 'italy')],
    )
    expect(placed.size).toBe(0)
  })

  it('한 사람이라도 자리를 못 찾으면 오른쪽 칸의 주요 인물을 남긴다', () => {
    const event = (relatedPersons: EventPersonEntry[]) =>
      ({ sides: [allied, russia], relatedPersons }) as unknown as EventDetail
    expect(isEveryoneOnBoard(event([person('napoleon', 'france')]))).toBe(true)
    expect(isEveryoneOnBoard(event([person('napoleon', 'france'), person('envoy', null)]))).toBe(false)
    expect(isEveryoneOnBoard(event([]))).toBe(false)
  })

  it('이름을 안 지은 진영뿐이면 대진표를 세우지 않는다', () => {
    const event = { sides: [side('one', '진영 1', []), side('two', '진영 2', [])] } as unknown as EventDetail
    expect(hasVersusBoard(event)).toBe(false)
  })

  it('나라가 아래에 설 때만 이름 끝 괄호를 뗀다', () => {
    expect(shortSideName('동맹국 측 (오스만·프랑스)', true)).toBe('동맹국 측')
    expect(shortSideName('동맹국 측 (오스만·프랑스)', false)).toBe('동맹국 측 (오스만·프랑스)')
    expect(shortSideName('(임시)', true)).toBe('(임시)')
  })
})

describe('개전 기록 줄', () => {
  it('모두 같은 끝이면 한 번만 말한다', () => {
    const ending = sharedEndingOf([declaration(), declaration({ id: 'wd-2' })])
    expect(ending).toEqual({ dateLabel: '1856.03.30', kindLabel: '강화·평화 조약' })
    const { container } = renderUi(<WarDeclarationEnding ending={ending!} />)
    expect(container).toHaveTextContent('모두 1856.03.30에 끝남 · 강화·평화 조약')
  })

  it('하나라도 끝이 다르거나 조약이 걸려 있거나 한 줄뿐이면 줄마다 적는다', () => {
    expect(sharedEndingOf([declaration()])).toBeNull()
    expect(sharedEndingOf([declaration(), declaration({ endedYear: 1857 })])).toBeNull()
    expect(
      sharedEndingOf([declaration(), declaration({ peaceTreaty: { id: 'treaty', name: '파리 조약' } })]),
    ).toBeNull()
  })

  it('나라를 누르면 그 나라가 열리고, 보고 있는 사건으로 가는 링크는 만들지 않는다', () => {
    const onCountryClick = jest.fn()
    renderUi(
      <WarDeclarationRow
        declaration={declaration({ narrativeEventId: 'here', narrativeEventTitle: '지금 이 사건', warEvent: { id: 'war', title: '크림 전쟁' } })}
        hiddenEventIds={['here']}
        onCountryClick={onCountryClick}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '러시아 제국' }))
    expect(onCountryClick).toHaveBeenCalledWith('russia')
    expect(screen.queryByText(/지금 이 사건/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /크림 전쟁/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /고치기/ })).not.toBeInTheDocument()
  })
})
