import React from 'react'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { PersonRegisterViewModal } from './person-register-view-modal'

const navigateMock = jest.fn()
jest.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
  useLocation: () => ({ pathname: '/country/mod-kr', search: '?tab=persons' }),
}))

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

const mockAssistPersonForm = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => {
  const actual = jest.requireActual('@/shared/api/ai-copilot')
  return {
    ...actual,
    assistPersonForm: (...args: unknown[]) => mockAssistPersonForm(...args),
  }
})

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
const yiSunSinDraft = {
  surname: '이',
  name: '순신',
  middleName: null,
  nameDisplayOrder: 'korean',
  originalName: '李舜臣',
  surnameMeaning: '李 = 오얏 이',
  nameMeaning: '舜 = 순임금 순, 臣 = 신하 신',
  middleNameMeaning: null,
  gender: 'MALE',
  matchedCountryId: null,
  matchedHistoricalCountryId: 'hist-joseon',
  matchedCountryName: '조선',
  suggestedCountryName: '조선',
  matchedDynastyId: 'dyn-yi',
  matchedDynastyName: '덕수 이씨',
  suggestedDynastyName: '덕수 이씨',
  matchedReligionId: 'rel-conf',
  matchedReligionName: '유교',
  suggestedReligionName: '유교',
  birth: {
    era: 'AD',
    year: 1545,
    month: 4,
    day: 28,
    isUnknown: false,
    isApproximate: false,
  },
  birthNote: null,
  isAlive: false,
  death: {
    era: 'AD',
    year: 1598,
    month: 12,
    day: 16,
    isUnknown: false,
    isApproximate: false,
  },
  deathType: 'BATTLE',
  deathCause: '노량해전 유탄 피격',
  deathNote: null,
  floruitEra: null,
  floruitStartYear: null,
  floruitEndYear: null,
  birthPlace: {
    modernName: '서울 인현동',
    historicalLabel: '한성부 건천동',
    latitude: 37.5642,
    longitude: 126.9942,
    modernAddress: '서울특별시 중구 인현동',
    matchedPlaceId: 'place-1',
    matchedCityId: null,
    matchedAdminDivisionId: null,
  },
  deathPlace: null,
  burialPlace: null,
  burialNote: null,
  nicknames: [{ nickname: '충무', type: 'POSTHUMOUS_NAME', reason: '시호' }],
  countryAffiliations: [],
  father: null,
  mother: null,
  adoptiveFather: null,
  adoptiveMother: null,
  spouses: [],
  illegitimate: false,
  birthOrder: null,
  genderBirthOrder: 3,
  influence: 95,
  biography: '조선 중기의 무신.',
  sections: [],
  modelName: 'gemini-3-flash-preview',
  fallbackNotice: null,
  latencyMs: 320,
}

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  HTMLElement.prototype.scrollTo = jest.fn()
})

beforeEach(() => {
  mockAssistPersonForm.mockReset()
  window.localStorage.clear()
})

function renderPersonModal(editPersonId?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onClose = jest.fn()
  return renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <PersonRegisterViewModal
        isOpen
        onClose={onClose}
        editPersonId={editPersonId}
      />
    </QueryClientProvider>,
  )
}

describe('PersonRegisterViewModal — AI 인물 초안 도우미', () => {
  it('헤더의 AI 초안 버튼으로 도우미 패널을 열고 초안을 반영한 뒤 이전 값으로 되돌릴 수 있다', async () => {
    mockAssistPersonForm.mockResolvedValue(yiSunSinDraft)

    renderPersonModal()

    const headerBtn = screen.getByRole('button', { name: /AI 초안/ })
    fireEvent.click(headerBtn)

    expect(
      screen.getByRole('region', { name: 'AI 인물 초안 도우미' }),
    ).toBeInTheDocument()

    const promptInput = screen.getByPlaceholderText(/인물 이름\(예: 이순신/)
    fireEvent.change(promptInput, {
      target: { value: '충무공 이순신 (1545~1598)' },
    })

    fireEvent.click(screen.getByRole('button', { name: /양식 자동 채우기/ }))

    const surnameInput = screen.getByPlaceholderText(
      '홍 (없으면 비움)',
    ) as HTMLInputElement
    const nameInput = screen.getByPlaceholderText('길동') as HTMLInputElement

    await waitFor(() => {
      expect(mockAssistPersonForm).toHaveBeenCalledTimes(1)
      expect(surnameInput.value).toBe('이')
      expect(nameInput.value).toBe('순신')
    })
    expect(screen.getByDisplayValue('李舜臣')).toBeInTheDocument()
    expect(screen.getByDisplayValue('충무')).toBeInTheDocument()

    // 되돌리기 버튼 클릭 시 초기 빈 상태로 복원
    fireEvent.click(
      screen.getAllByRole('button', { name: /이전 값으로 되돌리기/ })[0],
    )
    expect(surnameInput.value).toBe('')
    expect(nameInput.value).toBe('')
  })

  it('이름 칸에만 풀네임(이순신)을 입력하고 인라인 빠른 채우기를 누르면 성(이)과 이름(순신)으로 중복 없이 분리한다', async () => {
    mockAssistPersonForm.mockResolvedValue({
      surname: '이',
      name: '순신',
      middleName: null,
      nameDisplayOrder: 'korean',
      originalName: '李舜臣',
      surnameMeaning: null,
      nameMeaning: null,
      middleNameMeaning: null,
      gender: 'MALE',
      matchedCountryId: null,
      matchedHistoricalCountryId: 'hist-joseon',
      matchedCountryName: '조선',
      suggestedCountryName: '조선',
      matchedDynastyId: null,
      matchedDynastyName: null,
      suggestedDynastyName: null,
      matchedReligionId: null,
      matchedReligionName: null,
      suggestedReligionName: null,
      birth: {
        era: 'AD',
        year: 1545,
        month: null,
        day: null,
        isUnknown: false,
        isApproximate: false,
      },
      birthNote: null,
      isAlive: false,
      death: {
        era: 'AD',
        year: 1598,
        month: null,
        day: null,
        isUnknown: false,
        isApproximate: false,
      },
      deathType: 'BATTLE',
      deathCause: null,
      deathNote: null,
      floruitEra: null,
      floruitStartYear: null,
      floruitEndYear: null,
      birthPlace: null,
      deathPlace: null,
      burialPlace: null,
      burialNote: null,
      nicknames: [],
      countryAffiliations: [],
      father: null,
      mother: null,
      adoptiveFather: null,
      adoptiveMother: null,
      spouses: [],
      illegitimate: false,
      birthOrder: null,
      genderBirthOrder: null,
      influence: null,
      biography: null,
      sections: [],
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      latencyMs: 210,
    })

    renderPersonModal()

    const nameInput = screen.getByPlaceholderText('길동') as HTMLInputElement
    fireEvent.change(nameInput, { target: { value: '이순신' } })

    const quickFillBtn = await screen.findByRole('button', {
      name: /입력한 ‘이순신’ 기준으로 나머지 칸 자동 채우기/,
    })
    fireEvent.click(quickFillBtn)

    await waitFor(() => {
      expect(mockAssistPersonForm).toHaveBeenCalledTimes(1)
    })

    const surnameInput = screen.getByPlaceholderText(
      '홍 (없으면 비움)',
    ) as HTMLInputElement
    expect(surnameInput.value).toBe('이')
    expect(nameInput.value).toBe('순신')
  })
})

describe('PersonRegisterViewModal — 단계형 신규 등록', () => {
  it('AI 초안의 약력을 약력 칸에 채우고, 2단계에서 [지금 등록]으로 저장하면 5단계(재위·재임)가 "등록 완료" 제목과 [완료하고 닫기]로 이어진다', async () => {
    mockAssistPersonForm.mockResolvedValue(yiSunSinDraft)
    const { createPerson } = jest.requireMock('@/shared/api/persons') as {
      createPerson: jest.Mock
    }
    createPerson.mockResolvedValue({
      id: 'person-yi',
      surname: '이',
      name: '순신',
      nameDisplayOrder: 'korean',
      biography: '조선 중기의 무신.',
    })

    const onClose = jest.fn()
    renderWithTheme(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <PersonRegisterViewModal isOpen onClose={onClose} />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /AI 초안/ }))
    fireEvent.change(screen.getByPlaceholderText(/인물 이름\(예: 이순신/), {
      target: { value: '이순신' },
    })
    fireEvent.click(screen.getByRole('button', { name: /양식 자동 채우기/ }))

    expect(
      await screen.findByDisplayValue('조선 중기의 무신.'),
    ).toBeInTheDocument()

    // 필수 칸은 1단계에만 있다 — 2단계부터는 남은 단계를 건너뛰고 바로 저장할 수 있다
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    const submitBtn = await screen.findByRole('button', { name: '지금 등록' })
    await waitFor(() => expect(submitBtn).toBeEnabled())
    fireEvent.click(submitBtn)

    await waitFor(() => expect(createPerson).toHaveBeenCalledTimes(1))
    expect(createPerson.mock.calls[0][0]).toMatchObject({
      biography: '조선 중기의 무신.',
    })

    // 같은 모달이 5단계로 이어진다 — 제목이 '등록 완료'로 바뀌어 새 등록창처럼 보이지 않는다
    expect(await screen.findByTestId('person-tenure-step')).toBeInTheDocument()
    expect(screen.getByText(/등록 완료/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '완료하고 닫기' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('한 단계에 한 묶음 — 1 기본(이름·약력 포함) → 2 생몰 → 3 소속 → 4 가족으로 넘어가고, 5~7단계는 저장 전엔 잠겨 있다', async () => {
    renderPersonModal()

    expect(
      await screen.findByRole('button', { name: /^5단계 재위·재임/ }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /^7단계 인간관계/ }),
    ).toBeDisabled()
    // 좌우 2단 분할 단추는 걷었다
    expect(
      screen.queryByRole('button', { name: /2단 분할|1단 보기/ }),
    ).not.toBeInTheDocument()

    const visibleGroups = () =>
      [
        'person-form-group-basic',
        'person-form-group-names',
        'person-form-group-biography',
        'person-form-group-life',
        'person-form-group-affiliation',
        'person-form-group-family',
      ].filter(
        (groupId) => !document.getElementById(groupId)?.closest('[hidden]'),
      )

    expect(visibleGroups()).toEqual([
        'person-form-group-basic',
        'person-form-group-names',
        'person-form-group-biography',
      ])
    // 1단계는 '취소'와 '다음'만 — 이전·지금 등록은 없다
    expect(
      screen.queryByRole('button', { name: '이전' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '지금 등록' }),
    ).not.toBeInTheDocument()

    for (const expectedGroups of [
      ['person-form-group-life'],
      ['person-form-group-affiliation'],
      ['person-form-group-family'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: '다음' }))
      await waitFor(() => expect(visibleGroups()).toEqual(expectedGroups))
    }
    // 4단계(가족)에선 '다음' 대신 등록 — 필수(이름·국적·성별)가 비어 있으면 막힌다
    expect(
      screen.queryByRole('button', { name: '다음' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^인물 등록/ })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: '이전' }))
    await waitFor(() =>
      expect(visibleGroups()).toEqual(['person-form-group-affiliation']),
    )
    // 단계 목록으로 바로 건너뛴다
    fireEvent.click(screen.getByRole('button', { name: /^1단계 기본/ }))
    await waitFor(() =>
      expect(visibleGroups()).toEqual([
        'person-form-group-basic',
        'person-form-group-names',
        'person-form-group-biography',
      ]),
    )
  })

  it('수정 모드는 잠금 없이 5단계(재위·재임)로 바로 가고, 기록 수가 단계 목록에 붙는다', async () => {
    const { getPersonDetailById } = jest.requireMock(
      '@/shared/api/persons-detail',
    ) as { getPersonDetailById: jest.Mock }
    getPersonDetailById.mockResolvedValue({
      id: 'person-1',
      name: '순신',
      surname: '이',
      gender: 'MALE',
      countryId: 'mod-kr',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })
    renderPersonModal('person-1')

    const tenurePill = await screen.findByRole('button', {
      name: /^5단계 재위·재임/,
    })
    await waitFor(() => expect(tenurePill).toHaveTextContent('2'))
    expect(tenurePill).toBeEnabled()

    fireEvent.click(tenurePill)

    expect(await screen.findByTestId('person-tenure-step')).toHaveTextContent(
      'edit:person-1 ai:0',
    )
    // 수정 모드 푸터는 단계와 상관없이 '수정 완료'
    expect(
      screen.getByRole('button', { name: '수정 완료' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '다음' }),
    ).not.toBeInTheDocument()
  })

  it('수정 모드 6단계(경력·학력) 배지는 학력·경력·수상을 더한 수다', async () => {
    const { getPersonDetailById } = jest.requireMock(
      '@/shared/api/persons-detail',
    ) as { getPersonDetailById: jest.Mock }
    getPersonDetailById.mockResolvedValue({
      id: 'person-1',
      name: '순신',
      surname: '이',
      gender: 'MALE',
      countryId: 'mod-kr',
      educations: [{ id: 'edu-1' }],
      careers: [{ id: 'car-1', kind: 'military' }, { id: 'car-2', kind: 'legal' }],
      awards: [{ id: 'aw-1' }],
    })
    renderPersonModal('person-1')

    const careerPill = await screen.findByRole('button', {
      name: /^6단계 경력·학력/,
    })
    await waitFor(() => expect(careerPill).toHaveTextContent('4'))
    fireEvent.click(careerPill)
    expect(await screen.findByTestId('person-career-step')).toHaveTextContent(
      'edit:person-1',
    )
    expect(screen.getByText(/학력·경력·수상은 추가·수정할/)).toBeInTheDocument()
  })

  it('수정 모드는 7단계(인간관계)로도 바로 가고, 관계 수가 단계 목록에 붙는다', async () => {
    const { getPersonDetailById } = jest.requireMock(
      '@/shared/api/persons-detail',
    ) as { getPersonDetailById: jest.Mock }
    getPersonDetailById.mockResolvedValue({
      id: 'person-1',
      name: '순신',
      surname: '이',
      gender: 'MALE',
      countryId: 'mod-kr',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })
    renderPersonModal('person-1')

    const relationshipPill = await screen.findByRole('button', {
      name: /^7단계 인간관계/,
    })
    await waitFor(() => expect(relationshipPill).toHaveTextContent('3'))
    expect(relationshipPill).toBeEnabled()

    fireEvent.click(relationshipPill)

    expect(
      await screen.findByTestId('person-relationship-step'),
    ).toHaveTextContent('edit:person-1 ai:0')
    expect(screen.queryByTestId('person-tenure-step')).not.toBeInTheDocument()
    expect(screen.getByText(/인간관계는 추가·수정할/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '수정 완료' }),
    ).toBeInTheDocument()
  })

  it('수정 모드에서 AI 초안을 적용하면 그 재위·재임·인간관계 후보가 5·7단계로 넘어간다', async () => {
    const { getPersonDetailById } = jest.requireMock(
      '@/shared/api/persons-detail',
    ) as { getPersonDetailById: jest.Mock }
    getPersonDetailById.mockResolvedValue({
      id: 'person-1',
      name: '순신',
      surname: '이',
      gender: 'MALE',
      countryId: 'mod-kr',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })
    mockAssistPersonForm.mockResolvedValue({
      ...yiSunSinDraft,
      tenures: [{ positionTitle: '삼도수군통제사' }],
      relationships: [{ personName: '류성룡' }, { personName: '원균' }],
    })
    renderPersonModal('person-1')
    await screen.findByRole('button', { name: /^7단계 인간관계/ })

    fireEvent.click(screen.getByRole('button', { name: /AI 초안/ }))
    fireEvent.change(screen.getByPlaceholderText(/인물 이름\(예: 이순신/), {
      target: { value: '이순신' },
    })
    fireEvent.click(screen.getByRole('button', { name: /양식 자동 채우기/ }))
    await waitFor(() => expect(mockAssistPersonForm).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(screen.getByDisplayValue('李舜臣')).toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: /^5단계 재위·재임/ }))
    expect(await screen.findByTestId('person-tenure-step')).toHaveTextContent(
      'edit:person-1 ai:1',
    )
    fireEvent.click(screen.getByRole('button', { name: /^7단계 인간관계/ }))
    expect(
      await screen.findByTestId('person-relationship-step'),
    ).toHaveTextContent('edit:person-1 ai:2')
  })
})

describe('PersonRegisterViewModal — 빠른 등록(mode="quick")', () => {
  function renderQuickModal(onClose = jest.fn()) {
    renderWithTheme(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <PersonRegisterViewModal
          isOpen
          mode="quick"
          onClose={onClose}
          initialCountryId="mod-kr"
        />
      </QueryClientProvider>,
    )
    return onClose
  }

  beforeEach(() => navigateMock.mockReset())

  it('1단계만 보이고 단계 목록·다음 단추 없이 바로 등록할 수 있다', async () => {
    const { createPerson } = jest.requireMock('@/shared/api/persons') as {
      createPerson: jest.Mock
    }
    createPerson.mockReset()
    createPerson.mockResolvedValue({ id: 'person-q', surname: '', name: '길동' })
    renderQuickModal()

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다음' })).toBeNull()
    // 1단계에 합친 이름 상세·약력은 빠른 등록에선 숨긴다 — 필수 칸만
    const isHidden = (groupId: string) =>
      Boolean(document.getElementById(groupId)?.closest('[hidden]'))
    expect(isHidden('person-form-group-basic')).toBe(false)
    expect(isHidden('person-form-group-names')).toBe(true)
    expect(isHidden('person-form-group-biography')).toBe(true)

    fireEvent.change(screen.getByPlaceholderText('길동'), {
      target: { value: '길동' },
    })
    fireEvent.click(screen.getByRole('radio', { name: /^남/ }))
    const submitBtn = screen.getByRole('button', { name: /^인물 등록/ })
    await waitFor(() => expect(submitBtn).toBeEnabled())
    fireEvent.click(submitBtn)

    await waitFor(() => expect(createPerson).toHaveBeenCalledTimes(1))
    // 저장 뒤 단계 대신 완료 다이얼로그
    expect(await screen.findByText('인물 등록 완료')).toBeInTheDocument()
    expect(screen.queryByTestId('person-tenure-step')).not.toBeInTheDocument()
  })

  it('자세히 쓰기 — 디바운스를 기다리지 않고 임시저장한 뒤 등록 페이지로 옮긴다', async () => {
    const onClose = renderQuickModal()
    // 폼 초기화 뒤 dirty 추적이 켜지는 프레임을 기다린다
    await new Promise((resolve) => requestAnimationFrame(resolve))
    fireEvent.change(screen.getByPlaceholderText('길동'), {
      target: { value: '길동' },
    })
    fireEvent.click(screen.getByRole('button', { name: '자세히 쓰기' }))

    const saved = JSON.parse(
      window.localStorage.getItem('papyrus:person-register-draft:new') ?? '{}',
    )
    expect(saved.data).toMatchObject({ name: '길동', countryId: 'mod-kr' })
    expect(onClose).toHaveBeenCalled()
    expect(navigateMock).toHaveBeenCalledWith(
      '/persons-timeline/create/',
      expect.objectContaining({
        state: expect.objectContaining({
          from: '/country/mod-kr?tab=persons',
          handoff: { photo: null, tenures: [], relationships: [] },
        }),
      }),
    )
  })

  it('아무것도 안 쓰고 자세히 쓰기를 누르면 나라만 주소로 넘긴다', () => {
    renderQuickModal()
    fireEvent.click(screen.getByRole('button', { name: '자세히 쓰기' }))
    expect(navigateMock).toHaveBeenCalledWith(
      '/persons-timeline/create/?countryId=mod-kr',
      { state: { from: '/country/mod-kr?tab=persons', handoff: undefined } },
    )
  })
})
