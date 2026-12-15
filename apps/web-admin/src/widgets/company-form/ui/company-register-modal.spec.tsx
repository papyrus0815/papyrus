import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { CompanyRegisterModal } from './company-register-modal'

const mockGetById = jest.fn()
const mockCreate = jest.fn()
const mockUpdate = jest.fn()
const mockAssistCompanyForm = jest.fn()

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/military-unit', () => ({}))
jest.mock('@/shared/api/company', () => ({
  companyApi: {
    getById: (...args: unknown[]) => mockGetById(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
  },
}))
jest.mock('@/shared/api/company-ai-assist', () => ({
  assistCompanyForm: (...args: unknown[]) => mockAssistCompanyForm(...args),
}))
jest.mock('@/shared/api/city', () => ({
  cityApi: { searchCities: jest.fn(async () => []) },
}))
jest.mock('@/shared/api/countries', () => ({
  getAllCountries: jest.fn(async () => [
    { id: 'gb', name: '영국' },
    { id: 'de', name: '독일' },
  ]),
}))
jest.mock('@/shared/api/historical-countries', () => ({
  getAllHistoricalCountries: jest.fn(async () => [
    { id: 'hc-england', name: '잉글랜드 왕국', startEra: 'AD', startYear: 927, endEra: 'AD', endYear: 1707, parentModernCountryIds: ['gb'] },
    { id: 'hc-bund', name: '독일 연방', startEra: 'AD', startYear: 1815, endEra: 'AD', endYear: 1866, parentModernCountryIds: ['de'] },
    { id: 'hc-reich', name: '독일 제국', startEra: 'AD', startYear: 1871, endEra: 'AD', endYear: 1918, parentModernCountryIds: ['de'] },
  ]),
}))
jest.mock('@/shared/ui/person-picker', () => ({
  PersonPickerButton: ({
    selectedLabel,
  }: {
    selectedLabel?: string | null
  }) => <button type="button">{selectedLabel || '창립자 고르기'}</button>,
}))

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
})

beforeEach(() => {
  mockGetById.mockReset()
  mockCreate.mockReset()
  mockUpdate.mockReset()
  mockAssistCompanyForm.mockReset()
})

function renderModal(props: Partial<React.ComponentProps<typeof CompanyRegisterModal>> = {}) {
  const onClose = jest.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CompanyRegisterModal isOpen onClose={onClose} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onClose }
}

describe('CompanyRegisterModal — 사건 등록 모달 문법', () => {
  it('점 머리글 4섹션 + 헤더 섹션 이동 알약 + 2단 보기 전환 + 상태 칩을 렌더한다', () => {
    renderModal()

    for (const heading of ['기본 정보', '소속·인물', '기간·링크', '소개']) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    }
    expect(screen.getByRole('navigation', { name: '폼 섹션 이동' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1단 세로 보기로 전환' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('radio', { name: '활동 중' })).toHaveAttribute('aria-checked', 'true')
  })

  it('기업명이 비면 푸터가 필수 칸 이동 알약을 띄우고 저장을 막는다', () => {
    renderModal()

    expect(screen.getByRole('button', { name: /필수 입력: 기업명/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '기업 등록' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '영국 동인도회사' } })
    expect(screen.getByText('등록 준비 완료')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '기업 등록' })).toBeEnabled()
  })

  it('웹사이트가 http(s)://로 시작하지 않으면 칸 아래 오류 + 저장 막힘', () => {
    renderModal()
    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '크루프' } })
    fireEvent.change(screen.getByLabelText(/공식 웹사이트/), { target: { value: 'krupp.de' } })

    expect(screen.getAllByText('공식 웹사이트는 http(s)://로 시작해야 합니다.').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '기업 등록' })).toBeDisabled()
  })

  it('등록 후 계속은 3지 다이얼로그 없이 폼을 비우고 국가 기본값은 유지한다', async () => {
    mockCreate.mockResolvedValue({ id: 'c1', name: '영국 동인도회사' })
    renderModal({ defaultCountryId: 'gb' })

    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '영국 동인도회사' } })
    fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1))
    expect(mockCreate.mock.calls[0][0]).toMatchObject({ name: '영국 동인도회사', countryId: 'gb', status: 'ACTIVE' })
    await waitFor(() => expect(screen.getByLabelText(/기업명/)).toHaveValue(''))
    expect(screen.queryByText('기업 등록 완료')).not.toBeInTheDocument()
  })

  it('수정 저장은 건드리지 않은 날짜 칸을 보내지 않는다(칸이 못 담는 기존 날짜 보존)', async () => {
    mockGetById.mockResolvedValue({
      id: 'c9',
      name: '곤고구미',
      status: 'ACTIVE',
      foundedAt: '-000578-01-01T00:00:00.000Z',
      dissolvedAt: null,
      countryId: 'jp',
    })
    mockUpdate.mockResolvedValue({ id: 'c9', name: '곤고구미 (金剛組)' })
    renderModal({ companyId: 'c9' })

    await waitFor(() => expect(screen.getByLabelText(/기업명/)).toHaveValue('곤고구미'))
    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '곤고구미 (金剛組)' } })
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }))

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    const payload = mockUpdate.mock.calls[0][1]
    expect(payload).not.toHaveProperty('foundedAt')
    expect(payload).not.toHaveProperty('dissolvedAt')
    expect(payload).not.toHaveProperty('description')
    expect(payload).toMatchObject({ name: '곤고구미 (金剛組)', countryId: 'jp' })
  })

  it('소속 국가는 한 칸 — 역사 국가만 소속인 기업은 현대 국가 없이 그대로 저장한다', async () => {
    mockGetById.mockResolvedValue({
      id: 'c2',
      name: '디스콘토-게젤샤프트',
      status: 'MERGED',
      foundedAt: '1851-01-01T00:00:00.000Z',
      dissolvedAt: null,
      countryId: null,
      historicalCountryId: 'hc-reich',
    })
    mockUpdate.mockResolvedValue({ id: 'c2', name: '디스콘토-게젤샤프트' })
    renderModal({ companyId: 'c2' })

    await waitFor(() => expect(screen.getByLabelText(/기업명/)).toHaveValue('디스콘토-게젤샤프트'))
    expect(screen.queryByText('현대 국가', { selector: 'span' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('독일 제국')).toBeInTheDocument())

    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '디스콘토 게젤샤프트' } })
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect(mockUpdate.mock.calls[0][1]).toMatchObject({ countryId: null, historicalCountryId: 'hc-reich' })
  })

  it('현대 국가인데 설립 연도가 그 나라 성립 전이면 그 시대 역사 국가를 제안하고, 고르면 현대 국가 칸을 비운다', async () => {
    mockGetById.mockResolvedValue({
      id: 'c3',
      name: '크루프',
      status: 'ACTIVE',
      foundedAt: '1851-03-01T00:00:00.000Z',
      dissolvedAt: null,
      countryId: 'de',
      historicalCountryId: null,
    })
    mockUpdate.mockResolvedValue({ id: 'c3', name: '크루프' })
    renderModal({ companyId: 'c3' })

    const suggestion = await screen.findByRole('button', { name: '독일 연방' })
    expect(screen.getByText('1851년 설립이면')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '독일 제국' })).not.toBeInTheDocument()

    fireEvent.click(suggestion)
    fireEvent.click(screen.getByRole('button', { name: '수정 완료' }))
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1))
    expect(mockUpdate.mock.calls[0][1]).toMatchObject({ countryId: null, historicalCountryId: 'hc-bund' })
  })
})

describe('CompanyRegisterModal — AI 초안 도우미', () => {
  const eicAssistResponse = {
    belongsElsewhere: null,
    name: '영국 동인도회사',
    shortName: 'EIC',
    localName: 'East India Company',
    status: 'DISSOLVED' as const,
    foundedAt: '1600-12-31',
    foundedYearRaw: 1600,
    dissolvedAt: '1874-06-01',
    dissolvedYearRaw: 1874,
    websiteUrl: null,
    affiliation: {
      countryId: null,
      historicalCountryId: 'hc-england',
      name: '잉글랜드 왕국',
    },
    founder: { id: 'p-smythe', name: '토머스 스마이스' },
    unmatchedFounderName: null,
    headquartersCity: { id: 'city-london', name: '런던' },
    unmatchedCityName: null,
    description: '1600년 엘리자베스 1세의 칙허로 설립된 잉글랜드의 특허 무역 회사이다.',
    duplicateOf: null,
    unmatchedNotes: [],
    modelName: 'gemini-3-flash-preview',
    fallbackNotice: null,
    errorDetail: null,
    diagnostics: [],
    latencyMs: 1100,
  }

  it('기업명 아래 빠른 채우기로 약칭·원어명·상태·소속 역사국가·창립자·본사 도시·설립/해산일·소개를 채우고 한 번에 되돌린다', async () => {
    mockAssistCompanyForm.mockResolvedValue(eicAssistResponse)
    mockCreate.mockResolvedValue({ id: 'c-eic', name: '영국 동인도회사' })
    renderModal({ defaultCountryId: 'gb' })

    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: '영국 동인도회사' } })
    fireEvent.click(
      screen.getByRole('button', {
        name: /‘영국 동인도회사’ 기준으로 나머지 칸 자동 채우기/,
      }),
    )

    await waitFor(() =>
      expect(screen.getByDisplayValue('East India Company')).toBeInTheDocument(),
    )
    expect(mockAssistCompanyForm.mock.calls[0][0]).toMatchObject({
      promptOrText: '영국 동인도회사',
      contextCountryId: 'gb',
    })
    expect(screen.getByDisplayValue('EIC')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '해산' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('잉글랜드 왕국')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '토머스 스마이스' })).toBeInTheDocument()
    expect(screen.getByDisplayValue(/특허 무역 회사/)).toBeInTheDocument()

    // 원클릭 되돌리기 시 AI 적용 전 기본 상태(활동 중, 현대 국가 gb, 빈 칸)로 복원된다
    fireEvent.click(screen.getByRole('button', { name: /이전 값으로 되돌리기/ }))
    expect(screen.queryByDisplayValue('East India Company')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '활동 중' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: '창립자 고르기' })).toBeInTheDocument()
  })

  it('정당·국제기구 등 기업이 아닌 대상으로 판별되면 폼을 채우지 않고 전용 화면을 안내한다', async () => {
    mockAssistCompanyForm.mockResolvedValue({
      ...eicAssistResponse,
      belongsElsewhere: 'INTERNATIONAL_ORG',
      name: '북대서양조약기구',
    })
    renderModal()

    fireEvent.change(screen.getByLabelText(/기업명/), { target: { value: 'NATO' } })
    fireEvent.click(screen.getByRole('button', { name: /자동 채우기/ }))

    await waitFor(() =>
      expect(screen.getAllByText(/기구·조직 화면/).length).toBeGreaterThan(0),
    )
    expect(screen.queryByDisplayValue('East India Company')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/기업명/)).toHaveValue('NATO')
  })

  it('헤더 AI 초안 버튼으로 패널을 열어 실행하고 중복 기업 경고를 표시한다', async () => {
    mockAssistCompanyForm.mockResolvedValue({
      ...eicAssistResponse,
      duplicateOf: { id: 'c-existing', name: '영국 동인도회사' },
    })
    renderModal()

    fireEvent.click(screen.getByRole('button', { name: /AI 초안/ }))
    const promptBox = screen.getByPlaceholderText(/엔비디아\(NVDA\), 삼성전자/)
    fireEvent.change(promptBox, { target: { value: '영국 동인도회사' } })
    fireEvent.click(screen.getByRole('button', { name: /양식 자동 채우기/ }))

    await waitFor(() =>
      expect(screen.getByDisplayValue('East India Company')).toBeInTheDocument(),
    )
    expect(screen.getByText(/같은 기업일 수 있습니다 — 중복 등록이 아닌지 확인/)).toBeInTheDocument()
  })

  it('사건 미등록 후보에서 autoRunAi + aiContextHint로 열리면 클릭 없이 사건 문맥을 포함해 AI 초안을 자동 채운다', async () => {
    mockAssistCompanyForm.mockResolvedValue(eicAssistResponse)
    renderModal({
      defaultName: '영국 동인도회사',
      defaultCountryId: 'gb',
      autoRunAi: true,
      aiContextHint: '플라시 전투',
    })

    await waitFor(() =>
      expect(screen.getByDisplayValue('East India Company')).toBeInTheDocument(),
    )
    expect(mockAssistCompanyForm).toHaveBeenCalledTimes(1)
    expect(mockAssistCompanyForm.mock.calls[0][0]).toMatchObject({
      promptOrText: '영국 동인도회사 (관련 역사 사건: 플라시 전투)',
      currentName: '영국 동인도회사',
      contextCountryId: 'gb',
    })
    expect(screen.getByDisplayValue('EIC')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '해산' })).toHaveAttribute('aria-checked', 'true')
  })

  it('미리 받아 둔 initialAiDraft가 넘어오면 API 재호출 없이 즉시 초안을 반영하고 되돌리기도 지원한다', async () => {
    renderModal({
      defaultName: '영국 동인도회사',
      initialAiDraft: eicAssistResponse,
    })

    await waitFor(() =>
      expect(screen.getByDisplayValue('East India Company')).toBeInTheDocument(),
    )
    expect(mockAssistCompanyForm).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '토머스 스마이스' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /이전 값으로 되돌리기/ }))
    expect(screen.queryByDisplayValue('East India Company')).not.toBeInTheDocument()
  })
})
