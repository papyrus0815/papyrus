import '@testing-library/jest-dom'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { TenureRegisterPanel } from './tenure-register-panel'

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))

jest.mock('@/shared/api/client', () => ({
  getApiConnection: () => ({ host: 'http://localhost:8000' }),
  apiConnection: { host: 'http://localhost:8000' },
}))

const mockUsePoliticalSystems = jest.fn(() => ({ data: [] as unknown[] }))
jest.mock('@/entities/political-system/api', () => ({
  usePoliticalSystems: () => mockUsePoliticalSystems(),
}))

jest.mock('@/shared/api/chamber', () => ({
  chamberApi: { list: jest.fn().mockResolvedValue([]) },
  chamberKeys: { list: () => ['chambers'] },
  chamberLabel: (chamber: { name: string }) => chamber.name,
  labelChamberRole: (roleName: string) => roleName,
}))

jest.mock('@/shared/lib/government-position/derive-scoped-definition', () => ({
  deriveCountryScopedPositionDefinition: jest.fn(),
  ScopedDefinitionError: class ScopedDefinitionError extends Error {},
}))

jest.mock('@/features/country/api', () => ({
  useCountries: () => ({
    data: [
      { id: 'kr', name: '대한민국', flagEmoji: '🇰🇷', isoCode: 'KOR' },
      { id: 'us', name: '미국', flagEmoji: '🇺🇸', isoCode: 'USA' },
    ],
  }),
}))

jest.mock('@/shared/lib/use-historical-country-scope', () => ({
  useHistoricalCountryScope: ({ countryId }: { countryId: string }) => ({
    historicalCountries:
      countryId === 'kr'
        ? [
            { id: 'joseon', name: '조선' },
            { id: 'goryeo', name: '고려' },
          ]
        : [],
    historicalCountriesLoaded: true,
  }),
}))

jest.mock('@/features/historical-country/use-historical-countries.hook', () => ({
  useHistoricalCountries: () => ({
    data: [
      {
        id: 'joseon',
        name: '조선',
        startEra: 'AD',
        startYear: 1392,
        endEra: 'AD',
        endYear: 1897,
        stateType: 'MONARCHY',
      },
      {
        id: 'goryeo',
        name: '고려',
        startEra: 'AD',
        startYear: 918,
        endEra: 'AD',
        endYear: 1392,
        stateType: 'MONARCHY',
      },
    ],
  }),
}))

jest.mock('@/shared/api/person-career', () => ({
  personCareerApi: {
    getPositionDefinitionsForPicker: jest.fn().mockResolvedValue({
      definitions: [
        {
          id: 'def-president',
          title: '대통령',
          titleEn: 'President',
          positionType: 'HEAD_OF_STATE',
          isMonarchical: false,
          isGeneric: false,
        },
        {
          id: 'def-pm',
          title: '영의정',
          titleEn: 'Chief State Councillor',
          positionType: 'HEAD_OF_GOVERNMENT',
          isMonarchical: false,
          isGeneric: false,
        },
      ],
      recentTitles: [],
    }),
    getCabinets: jest.fn().mockResolvedValue([]),
    getTenuresByPersonId: jest.fn().mockResolvedValue([]),
    getElectionCandidacyOptionsForTenure: jest.fn().mockResolvedValue([]),
    addGovernmentPositionTenure: jest.fn().mockResolvedValue({ id: 'new-tenure' }),
  },
}))

jest.mock('@/shared/api/administration-department', () => ({
  administrationDepartmentApi: {
    getByCountryId: jest.fn().mockResolvedValue([
      { id: 'dept-mnd', name: '국방부', abbreviation: '국방부', kind: 'MINISTRY' },
    ]),
    getByHistoricalCountryId: jest.fn().mockResolvedValue([
      { id: 'dept-byeongjo', name: '병조', abbreviation: null, kind: 'MINISTRY' },
    ]),
    getCategories: jest.fn().mockResolvedValue([]),
  },
}))

jest.mock('@/shared/api/military-unit', () => ({
  militaryUnitApi: {
    getByCountryId: jest.fn().mockResolvedValue([
      {
        id: 'unit-jcs',
        name: '합동참모본부',
        abbreviation: '합참',
        unitType: 'HIGH_COMMAND',
        branch: 'JOINT',
      },
    ]),
    getByHistoricalCountryId: jest.fn().mockResolvedValue([
      {
        id: 'unit-samdo',
        name: '삼도수군통제영',
        abbreviation: '통제영',
        unitType: 'FLEET',
        branch: 'NAVY',
      },
    ]),
    create: jest.fn().mockResolvedValue({
      id: 'unit-created',
      name: '전라좌수영',
    }),
  },
}))

jest.mock('@/shared/api/election', () => ({
  getPoliticalParties: jest.fn().mockResolvedValue([
    { id: 'party-1', name: '한국독립당', shortName: '한독당' },
  ]),
  labelElectionType: (electionType: string) => electionType,
}))

jest.mock('@/shared/api/persons-detail', () => ({
  getPersonDetailById: jest.fn().mockResolvedValue({
    id: 'person-1',
    name: '이순신',
    birthEra: 'AD',
    birthYear: 1545,
    birthMonth: 4,
    birthDay: 28,
    deathEra: 'AD',
    deathYear: 1598,
    deathMonth: 12,
    deathDay: 16,
    countryAffiliations: [
      {
        historicalCountryId: 'joseon',
        historicalCountry: { id: 'joseon', name: '조선' },
      },
      {
        countryId: 'kr',
        country: { id: 'kr', name: '대한민국', flagEmoji: '🇰🇷' },
      },
    ],
  }),
}))

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url?: string) => url ?? '',
}))

jest.mock('@/shared/api/invalidate-tenure', () => ({
  invalidateTenureQueries: jest.fn(),
}))

jest.mock('@/widgets/country/country-detail/ui/cabinet-event-attach-modal', () => ({
  CabinetEventAttachModal: () => null,
}))

jest.mock('@/shared/ui/event-picker-modal/event-picker-modal', () => ({
  EventPickerModal: () => null,
}))

jest.mock('@/shared/ui/country-picker', () => ({
  CountryPicker: () => null,
}))

const mockConfirm = jest.fn()
jest.mock('@/shared/ui/confirm-dialog', () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}))

const mockAssistTenureForm = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  assistTenureForm: (...args: unknown[]) => mockAssistTenureForm(...args),
}))

function renderPanel(props: Partial<React.ComponentProps<typeof TenureRegisterPanel>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onClose = jest.fn()
  const onSuccess = jest.fn()
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <TenureRegisterPanel
        personId="person-1"
        open={true}
        onClose={onClose}
        onSuccess={onSuccess}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { onClose, onSuccess }
}

describe('TenureRegisterPanel 사건등록 모달(EventRegisterModal) 레이아웃 정렬 & 통합 국가 선택 UX', () => {
  it('사건등록 모달과 동일한 FormGroup(기본 정보 · 경위 및 연결) 구조와 인물 생몰년·소속 국가 인라인 링크를 표시한다', async () => {
    renderPanel()

    expect(screen.getByRole('heading', { name: '기본 정보' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '경위 및 연결' })).toBeInTheDocument()
    // '관직 재임/군주 재위' 구분 토글은 1f1768dd5에서 제거 — 대신 헤더에 섹션 이동 알약
    const sectionNav = screen.getByRole('navigation', { name: '폼 섹션 이동' })
    expect(sectionNav).toHaveTextContent('기본 정보')
    expect(sectionNav).toHaveTextContent('경위 및 연결')
    // 국가·정체는 그 자리에서 펼쳐 검색하는 드롭다운(예전엔 국가 선택 창)
    const countryTrigger = screen.getByRole('button', { name: '국가·정체' })
    expect(countryTrigger).toHaveAttribute('aria-haspopup', 'listbox')
    expect(countryTrigger).toHaveTextContent('국가 선택 (역사적 국가 · 현대 국가)')
    // 취임·퇴임 경위 서술은 넉넉한 Textarea(rows=3)로 제공된다
    const appointmentTextarea = screen.getByLabelText('취임 상세')
    const endReasonTextarea = screen.getByLabelText('퇴임 사유 상세')
    expect(appointmentTextarea.tagName).toBe('TEXTAREA')
    expect(endReasonTextarea.tagName).toBe('TEXTAREA')
    expect(appointmentTextarea).toHaveAttribute('rows', '3')
    expect(endReasonTextarea).toHaveAttribute('rows', '3')

    // 인물 상세가 로드되면 인물 칩 옆 생몰년 요약과 소속 국가 인라인 링크가 표시된다
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '조선' })).toBeInTheDocument()
    })
    expect(screen.getByText(/1545\.04\.28 출생 ~ 1598\.12\.16 사망/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '대한민국' })).toBeInTheDocument()
  })

  it('인물 소속 국가 인라인 링크와 사망일 채우기 링크로 빠르게 값을 채울 수 있다 (이모지 미표시)', async () => {
    renderPanel()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '조선' })).toBeInTheDocument()
    })

    // 현대 국가 '대한민국' 인라인 칩 클릭 → 드롭다운에 이모지 없이 대한민국 · 현대
    fireEvent.click(screen.getByRole('button', { name: '대한민국' }))
    const countryTrigger = screen.getByRole('button', { name: '국가·정체' })
    expect(countryTrigger.textContent).toMatch(/^대한민국\s*현대/)
    expect(countryTrigger.textContent).not.toMatch(/🇰🇷|🏛️|🌐/)

    // 역사적 국가 '조선' 인라인 칩 클릭 → 조선 · 존속기간
    fireEvent.click(screen.getByRole('button', { name: '조선' }))
    expect(countryTrigger.textContent).toMatch(/^조선\s*1392/)
    expect(countryTrigger.textContent).not.toMatch(/🇰🇷|🏛️|🌐/)

    // 사망일 원클릭 채우기 클릭 → 퇴임일 채움 및 퇴임 사유 셀렉트에 DEATH_IN_OFFICE 자동 선택
    fireEvent.click(screen.getByRole('button', { name: /사망일\(1598\.12\.16\)을 퇴임일로 채우기/ }))
    expect(screen.getByLabelText('퇴임 사유')).toHaveAttribute('data-value', 'DEATH_IN_OFFICE')
  })

  it('직책 선택 버튼을 누르면 바로 아래에 검색 가능한 드롭다운이 열리고 검색어로 직책을 고를 수 있다', async () => {
    renderPanel()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /직책 선택/ })).toBeInTheDocument()
    })

    // 직책 트리거 클릭 → 인라인 검색 드롭다운(listbox) 오픈
    fireEvent.click(screen.getByRole('button', { name: /직책 선택/ }))
    const searchInput = screen.getByRole('textbox', { name: '직책명 검색' })
    expect(searchInput).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /대통령/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /영의정/ })).toBeInTheDocument()

    // '영의정' 검색 → 대통령 숨겨지고 영의정만 표시
    fireEvent.change(searchInput, { target: { value: '영의정' } })
    expect(screen.queryByRole('option', { name: /대통령/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /영의정/ }))

    // 선택 후 드롭다운이 닫히고 트리거에 '영의정' 표시
    expect(screen.queryByRole('textbox', { name: '직책명 검색' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /영의정/ })).toBeInTheDocument()
  })
})

describe('TenureRegisterPanel 셸 — 사건 등록 모달과 같은 닫기 확인·필수 입력 이동·등록 후 계속', () => {
  beforeEach(() => {
    mockConfirm.mockReset()
    mockUsePoliticalSystems.mockReturnValue({ data: [] })
    jest.requireMock('@/shared/api/person-career').personCareerApi.addGovernmentPositionTenure.mockClear()
  })

  it('아무것도 안 건드렸으면 취소가 확인 없이 바로 닫는다', async () => {
    const { onClose } = renderPanel()
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('입력한 뒤 닫으려 하면 확인을 받고, 거절하면 열린 채로 남는다', async () => {
    mockConfirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { onClose } = renderPanel()
    fireEvent.change(screen.getByPlaceholderText(/재임 관련 특이사항/), {
      target: { value: '임진왜란 중 삼도수군통제사' },
    })

    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('국가·정체 드롭다운을 펼쳐 검색하고 고르면 국가가 정해진다', async () => {
    // jsdom에는 scrollIntoView가 없다 — 드롭다운이 강조 항목을 보이게 할 때 부른다
    Element.prototype.scrollIntoView = jest.fn()
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: '국가·정체' }))
    const search = await screen.findByRole('combobox')
    fireEvent.change(search, { target: { value: '조선' } })
    const option = await screen.findByRole('option', { name: /조선/ })
    expect(screen.queryByRole('option', { name: /대한민국/ })).not.toBeInTheDocument()
    fireEvent.click(option)
    expect(screen.getByRole('button', { name: '국가·정체' })).toHaveTextContent(/^조선/)
  })

  it('푸터의 필수 입력 버튼이 가장 위의 빈칸으로 데려가고 남은 개수를 알린다', async () => {
    renderPanel()
    const jump = await screen.findByRole('button', { name: /필수 입력: 국가/ })
    expect(jump).toHaveTextContent('외 2건')
    fireEvent.click(jump)
    expect(screen.getByRole('button', { name: '국가·정체' })).toHaveFocus()
  })

  it('등록 후 계속 — 저장하고 창을 남기며 국가·직위는 두고 기간만 비운다, 닫을 때 onSuccess', async () => {
    const { onClose, onSuccess } = renderPanel()
    const api = jest.requireMock('@/shared/api/person-career').personCareerApi

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '대한민국' })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: '대한민국' }))
    fireEvent.click(screen.getByRole('button', { name: /직책 선택/ }))
    fireEvent.click(screen.getByRole('option', { name: /대통령/ }))
    const startYear = screen.getAllByRole('textbox', { name: '연도' })[0]
    fireEvent.change(startYear, { target: { value: '1592' } })

    fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))
    await waitFor(() => expect(api.addGovernmentPositionTenure).toHaveBeenCalledTimes(1))
    await waitFor(() => {
      expect(screen.getAllByRole('textbox', { name: '연도' })[0]).toHaveValue('')
    })
    expect(onClose).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '국가·정체' })).toHaveTextContent(/^대한민국/)
    expect(screen.getByRole('button', { name: /대통령/ })).toBeInTheDocument()

    // 저장분이 있으니 '취소'가 아니라 '닫기' — 닫으면 그제야 호스트에 성공을 알린다
    const footerClose = screen
      .getAllByRole('button', { name: '닫기' })
      .find((button) => button.textContent === '닫기')
    expect(footerClose).toBeDefined()
    fireEvent.click(footerClose as HTMLElement)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('4-트랙 소속 구분에서 군사 사령부·부대 트랙을 선택하면 MilitaryUnit·계급·지휘 보직을 함께 저장한다', async () => {
    const { onSuccess } = renderPanel()
    const api = jest.requireMock('@/shared/api/person-career').personCareerApi

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '조선' })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: '조선' }))

    const militaryTrackRadio = screen.getByRole('radio', {
      name: /군사 사령부 · 부대/,
    })
    fireEvent.click(militaryTrackRadio)
    expect(militaryTrackRadio).toHaveAttribute('aria-checked', 'true')

    const unitDropbox = await screen.findByLabelText('소속 군사 사령부·부대')
    fireEvent.click(unitDropbox)
    fireEvent.click(await screen.findByRole('option', { name: /삼도수군통제영/ }))

    fireEvent.click(screen.getByRole('button', { name: '사령관' }))
    fireEvent.click(screen.getByRole('button', { name: '원수' }))

    const startYear = screen.getAllByRole('textbox', { name: '연도' })[0]
    fireEvent.change(startYear, { target: { value: '1593' } })

    fireEvent.click(screen.getByRole('button', { name: '재임 등록' }))

    await waitFor(() => expect(api.addGovernmentPositionTenure).toHaveBeenCalledTimes(1))
    expect(api.addGovernmentPositionTenure).toHaveBeenCalledWith(
      expect.objectContaining({
        personId: 'person-1',
        historicalCountryId: 'joseon',
        positionType: 'MILITARY_COMMANDER',
        militaryUnitId: 'unit-samdo',
        title: '삼도수군통제영 사령관',
        rankTitle: '원수',
      }),
    )
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })

  it('정체(PoliticalSystem)가 등록된 국가로 수반 등록 시 공식 수반 직위 카탈로그와 취임 방식이 자동으로 기본 세팅된다', async () => {
    mockUsePoliticalSystems.mockReturnValue({
      data: [
        {
          id: 'ps-kr-6',
          name: '제6공화국',
          countryId: 'kr',
          historicalCountryId: null,
          isCurrent: true,
          governmentForm: 'PRESIDENTIAL',
          headSelectionMethod: 'DIRECT',
          headOfStatePositionId: 'def-president',
          headOfStatePosition: {
            id: 'def-president',
            title: '대통령',
            positionType: 'HEAD_OF_STATE',
            isMonarchical: false,
          },
          headOfStateHasPower: true,
        },
      ],
    })

    renderPanel({ initialCountryId: 'kr' })

    await waitFor(() => {
      expect(document.getElementById('tenure-field-position')).toHaveTextContent(
        '대통령',
      )
    })
    expect(screen.getByLabelText('취임 방식')).toHaveAttribute(
      'data-value',
      'DIRECT_ELECTION',
    )
  })
})

describe('TenureRegisterPanel AI 재임·재위 초안 채우기 및 되돌리기', () => {
  beforeEach(() => {
    mockAssistTenureForm.mockReset()
    mockUsePoliticalSystems.mockReturnValue({ data: [] })
  })

  it('헤더 AI 초안 버튼으로 군주 재위 초안을 채우고 되돌리기로 원복할 수 있다', async () => {
    mockAssistTenureForm.mockResolvedValue({
      matchedCountryId: null,
      matchedHistoricalCountryId: 'joseon',
      matchedCountryName: '조선',
      suggestedCountryName: '조선',
      affiliationTrack: 'HEAD',
      isMonarchical: true,
      matchedPositionDefinition: {
        id: 'def-king',
        title: '국왕',
        titleEn: 'King',
        positionType: 'HEAD_OF_STATE',
        isMonarchical: true,
        isGeneric: false,
      },
      positionType: 'HEAD_OF_STATE',
      customTitle: null,
      customTitleEn: 'King',
      rankTitle: null,
      matchedDepartmentId: null,
      matchedDepartmentName: null,
      suggestedDepartmentName: null,
      matchedMilitaryUnitId: null,
      matchedMilitaryUnitName: null,
      suggestedMilitaryUnitName: null,
      matchedPartyId: null,
      matchedPartyName: null,
      matchedChamberId: null,
      matchedChamberName: null,
      matchedCabinetId: null,
      matchedCabinetName: null,
      matchedAccessionEvent: {
        id: 'ev-sejong-1418',
        title: '태종의 양위와 세종 즉위',
      },
      start: { era: 'AD', year: 1418, month: 8, day: 10 },
      end: { era: 'AD', year: 1450, month: 2, day: 17 },
      isOngoing: false,
      ordinal: 4,
      subTermNumber: null,
      regnalName: '세종',
      dynastyOrdinal: 4,
      appointmentMethod: 'HEREDITARY',
      appointmentDetail: '태종의 선위를 받아 즉위하였다.',
      endReason: 'DEATH_IN_OFFICE',
      endReasonDetail: '재위 32년 만에 승하하였다.',
      notes: '훈민정음 창제.',
      modelName: 'gemini-3-flash-preview',
      fallbackNotice: null,
      latencyMs: 320,
    })

    renderPanel({ defaultMonarchical: true })

    const aiHeaderBtn = screen.getByRole('button', { name: /AI 초안/ })
    fireEvent.click(aiHeaderBtn)

    const panelRegion = screen.getByRole('region', {
      name: 'AI 재위 초안 채우기',
    })
    expect(panelRegion).toBeInTheDocument()

    const promptTextarea = panelRegion.querySelector('textarea')
    expect(promptTextarea).not.toBeNull()
    fireEvent.change(promptTextarea!, {
      target: { value: '조선 제4대 국왕 세종 (1418~1450)' },
    })

    fireEvent.click(screen.getByRole('button', { name: /양식 자동 채우기/ }))

    await waitFor(() => {
      expect(mockAssistTenureForm).toHaveBeenCalledWith(
        expect.objectContaining({
          promptOrText: '조선 제4대 국왕 세종 (1418~1450)',
          personId: 'person-1',
          monarchicalHint: true,
        }),
      )
      expect(
        (document.getElementById('tenure-regnal-name') as HTMLInputElement)
          .value,
      ).toBe('세종')
    })

    expect(
      (document.getElementById('tenure-ordinal') as HTMLInputElement).value,
    ).toBe('4')
    expect(
      (document.getElementById('tenure-dynasty-ordinal') as HTMLInputElement)
        .value,
    ).toBe('4')
    expect(screen.getByLabelText('즉위 상세')).toHaveValue(
      '태종의 선위를 받아 즉위하였다.',
    )
    expect(screen.getByText('태종의 양위와 세종 즉위')).toBeInTheDocument()

    // 인라인 요약 바의 '다시 쓰기' 버튼으로 AI 패널을 다시 열 수 있다
    fireEvent.click(screen.getByRole('button', { name: '다시 쓰기' }))
    expect(
      screen.getByRole('region', { name: 'AI 재위 초안 채우기' }),
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'AI 초안 도우미 닫기' }),
    )

    // 인라인 되돌리기 클릭 시 AI 적용 이전 빈 상태로 복구 검증
    fireEvent.click(screen.getByRole('button', { name: /되돌리기/ }))

    await waitFor(() => {
      expect(
        (document.getElementById('tenure-regnal-name') as HTMLInputElement)
          .value,
      ).toBe('')
    })
    expect(
      (document.getElementById('tenure-ordinal') as HTMLInputElement).value,
    ).toBe('')
  })

  it('2단 분할 <-> 1단 보기 레이아웃 토글과 군주 재위 <-> 원수·수반 재임 스위치 전환이 정상 동작한다', () => {
    window.localStorage.clear()
    renderPanel()

    expect(screen.getByTestId('tenure-form-split-grid')).toBeInTheDocument()
    expect(screen.getByTestId('tenure-form-split-left')).toContainElement(
      screen.getByRole('heading', { name: '기본 정보' }),
    )
    expect(screen.getByTestId('tenure-form-split-right')).toContainElement(
      screen.getByRole('heading', { name: '경위 및 연결' }),
    )

    // 1단 보기로 전환 후 다시 2단 분할로 복귀
    fireEvent.click(screen.getByRole('button', { name: '1단 보기' }))
    expect(
      screen.queryByTestId('tenure-form-split-grid'),
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2단 분할' }))
    expect(screen.getByTestId('tenure-form-split-grid')).toBeInTheDocument()

    // 군주 재위 전환 카드 클릭 → 왕호·왕조 서수 필드 노출 및 제목·버튼 '재위 등록' 전환
    expect(document.getElementById('tenure-regnal-name')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: /군주 재위/ }),
    )
    expect(document.getElementById('tenure-regnal-name')).not.toBeNull()
    expect(document.getElementById('tenure-dynasty-ordinal')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: '재위 등록' }),
    ).toBeInTheDocument()

    // 다시 국가원수 · 정부수반 재임 클릭 → 일반 재임 모드로 복귀
    fireEvent.click(
      screen.getByRole('button', { name: /국가원수 · 정부수반 재임/ }),
    )
    expect(document.getElementById('tenure-regnal-name')).toBeNull()
    expect(
      screen.getByRole('button', { name: '재임 등록' }),
    ).toBeInTheDocument()
  })
})
