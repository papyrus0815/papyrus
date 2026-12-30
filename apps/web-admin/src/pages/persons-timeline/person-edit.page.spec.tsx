import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

import PersonEditPage, { parsePersonStep } from './person-edit.page'

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))

jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({}),
  apiConnection: {},
}))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
  uploadImage: jest.fn(),
  validateImageFile: jest.fn(),
}))
jest.mock('@/entities/gamification', () => ({
  onContentRegistered: jest.fn(),
}))
jest.mock('@/entities/person/api', () => ({
  invalidatePersonCaches: jest.fn(),
}))
jest.mock('@/shared/ui/headquarters-location-field', () => ({
  HeadquartersMapPreview: () => null,
  HeadquartersPinPickerModal: () => null,
}))

jest.mock('@/shared/api/countries', () => ({
  getAllCountries: jest
    .fn()
    .mockResolvedValue([
      { id: 'mod-kr', name: '대한민국', defaultNameDisplayOrder: 'korean' },
    ]),
}))

jest.mock('@/shared/api/historical-countries', () => ({
  getAllHistoricalCountries: jest.fn().mockResolvedValue([
    {
      id: 'hist-joseon',
      name: '조선',
      enName: 'Joseon',
      startEra: 'AD',
      startYear: 1392,
      endEra: 'AD',
      endYear: 1897,
      parentModernCountryIds: ['mod-kr'],
    },
  ]),
}))

jest.mock('@/shared/api/dynasty', () => ({
  dynastyApi: {
    getAll: jest
      .fn()
      .mockResolvedValue([{ id: 'dyn-yi', name: '덕수 이씨', memberCount: 5 }]),
  },
}))

jest.mock('@/shared/api/religions', () => ({
  getAllReligions: jest
    .fn()
    .mockResolvedValue([{ id: 'rel-conf', name: '유교' }]),
}))

jest.mock('@/shared/api/persons', () => ({
  getAllPersons: jest.fn().mockResolvedValue([]),
  createPerson: jest.fn(),
  updatePerson: jest.fn(),
}))

jest.mock('@/shared/api/persons-detail', () => ({
  getPersonDetailById: jest.fn(),
}))

jest.mock('@/shared/api/place', () => ({
  placeApi: {
    getConfig: jest.fn().mockResolvedValue({
      googleMapsWebApiKey: null,
      hasServerGooglePlacesKey: false,
    }),
    suggest: jest.fn().mockResolvedValue([]),
    list: jest.fn().mockResolvedValue([]),
  },
}))

jest.mock('@/shared/api/city', () => ({
  cityApi: {
    searchPlaces: jest.fn().mockResolvedValue([]),
  },
}))

// 5단계(재위·재임)는 저장된 인물의 재임 API·재임 등록 패널을 끌어온다 — 여기선 단계 전환만 본다
jest.mock('@/shared/ui/person-register-modal/person-tenure-step', () => ({
  PersonTenureStep: ({
    person,
    variant,
  }: {
    person: { id: string; aiTenures?: unknown[] }
    variant?: string
  }) => (
    <div data-testid="person-tenure-step">
      {variant}:{person.id} ai:{person.aiTenures?.length ?? 0}
    </div>
  ),
}))
// 7단계(인간관계)는 인물 상세의 관계 섹션을 끌어온다 — 여기선 단계 전환·배지만 본다
jest.mock(
  '@/widgets/person/person-relationship-step/person-relationship-step',
  () => ({
    personRelationshipsQueryKey: (personId: string) => [
      'person-detail',
      personId,
      'human-relationships',
    ],
    PersonRelationshipStep: ({
      person,
      variant,
    }: {
      person: { id: string; aiRelationships?: unknown[] }
      variant?: string
    }) => (
      <div data-testid="person-relationship-step">
        {variant}:{person.id} ai:{person.aiRelationships?.length ?? 0}
      </div>
    ),
  }),
)
jest.mock('@/widgets/person/person-career-step/person-career-step', () => ({
  PersonCareerStep: ({
    person,
    variant,
  }: {
    person: { id: string }
    variant?: string
  }) => (
    <div data-testid="person-career-step">
      {variant}:{person.id}
    </div>
  ),
}))

jest.mock('@/shared/api/person-human-relationships', () => {
  const actual = jest.requireActual('@/shared/api/person-human-relationships')
  return {
    ...actual,
    getHumanRelationships: jest
      .fn()
      .mockResolvedValue([{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }]),
  }
})
jest.mock('@/shared/api/person-career', () => ({
  personCareerApi: {
    getTenuresByPersonId: jest
      .fn()
      .mockResolvedValue([{ id: 't1' }, { id: 't2' }]),
  },
}))

/** AI 인물 초안 응답(이순신) — 신규·수정 테스트가 같이 쓴다 */

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  HTMLElement.prototype.scrollTo = jest.fn()
})

beforeEach(() => window.localStorage.clear())

const DRAFT_KEY = 'papyrus:person-register-draft:new'

function renderPage(initialEntries: string[]) {
  const router = createMemoryRouter(
    [
      { path: '/persons-timeline/create', element: <PersonEditPage /> },
      { path: '/persons-timeline/:personId/edit', element: <PersonEditPage /> },
      { path: '/persons-timeline/:personId', element: <p>인물 상세 지면</p> },
      { path: '/persons-timeline', element: <p>인물 목록 지면</p> },
    ],
    { initialEntries },
  )
  renderWithTheme(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const nextFrame = () =>
  act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await new Promise((resolve) => requestAnimationFrame(resolve))
  })

describe('인물 등록·수정 페이지', () => {
  it('?step= 해석 — 신규는 4단계까지, 수정은 7단계까지, 나머지는 1단계', () => {
    expect(parsePersonStep('4', false)).toBe(4)
    expect(parsePersonStep('5', false)).toBe(1)
    expect(parsePersonStep('5', true)).toBe(5)
    expect(parsePersonStep('7', true)).toBe(7)
    expect(parsePersonStep('8', true)).toBe(1)
    expect(parsePersonStep('abc', true)).toBe(1)
    expect(parsePersonStep(null, true)).toBe(1)
  })

  it('단계를 옮기면 주소에 남고 히스토리는 쌓이지 않는다', async () => {
    const router = renderPage(['/persons-timeline', '/persons-timeline/create'])
    await nextFrame()
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    await waitFor(() => expect(router.state.location.search).toBe('?step=2'))
    await act(async () => router.navigate(-1))
    expect(screen.getByText('인물 목록 지면')).toBeInTheDocument()
  })

  it('2단계 이후 주소로 다시 열리면(새로고침) 임시저장을 묻지 않고 이어 쓴다', async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        version: 1,
        data: { name: '길동', surname: '홍', gender: 'MALE', countryId: 'mod-kr' },
      }),
    )
    renderPage(['/persons-timeline/create?step=3'])
    await nextFrame()
    expect(screen.getByPlaceholderText('길동')).toHaveValue('길동')
    expect(screen.queryByText('임시 저장된 내용')).not.toBeInTheDocument()
  })

  it('필수 칸이 비었을 때 저장을 누르면 막지 않고 1단계의 그 칸으로 데려간다', async () => {
    const { createPerson } = jest.requireMock('@/shared/api/persons') as {
      createPerson: jest.Mock
    }
    createPerson.mockClear()
    const router = renderPage(['/persons-timeline/create?step=3'])
    await nextFrame()
    fireEvent.click(screen.getByRole('button', { name: /^인물 등록/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?step=1'))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('길동')).toHaveFocus(),
    )
    expect(createPerson).not.toHaveBeenCalled()
  })

  it('저장하면 수정 주소 5단계로 바뀌고 등록 완료 흐름이 이어진다', async () => {
    const { createPerson } = jest.requireMock('@/shared/api/persons') as {
      createPerson: jest.Mock
    }
    createPerson.mockResolvedValue({ id: 'person-9', surname: '홍', name: '길동' })
    const { getPersonDetailById } = jest.requireMock(
      '@/shared/api/persons-detail',
    ) as { getPersonDetailById: jest.Mock }
    getPersonDetailById.mockResolvedValue({
      id: 'person-9',
      name: '길동',
      surname: '홍',
      gender: 'MALE',
      countryId: 'mod-kr',
    })
    const router = renderPage([
      '/persons-timeline',
      '/persons-timeline/create?countryId=mod-kr',
    ])
    await nextFrame()
    fireEvent.change(screen.getByPlaceholderText('길동'), {
      target: { value: '길동' },
    })
    fireEvent.click(screen.getByRole('radio', { name: /^남/ }))
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    const saveNow = await screen.findByRole('button', { name: '인물 등록' })
    await waitFor(() => expect(saveNow).toBeEnabled())
    fireEvent.click(saveNow)

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/persons-timeline/person-9/edit/',
      ),
    )
    expect(router.state.location.search).toBe('?step=5')
    expect(await screen.findByTestId('person-tenure-step')).toHaveTextContent(
      'created:person-9',
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      '등록 완료',
    )
    // 이미 저장된 인물이라 앞 단계도 잠기지 않는다
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^1단계 기본/ })).toBeEnabled(),
    )
    // 다음 → 학력·경력 → 인간관계
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    expect(await screen.findByTestId('person-career-step')).toHaveTextContent(
      'created:person-9',
    )
    expect(router.state.location.search).toBe('?step=6')
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    expect(
      await screen.findByTestId('person-relationship-step'),
    ).toBeInTheDocument()
    expect(router.state.location.search).toBe('?step=7')
    fireEvent.click(screen.getByRole('button', { name: '인물 상세로' }))
    expect(await screen.findByText('인물 상세 지면')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/persons-timeline/person-9/')
  })
})
