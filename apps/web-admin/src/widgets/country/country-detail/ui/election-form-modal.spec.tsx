import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { ElectionFormModal } from './election-form-modal'

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({ useClickSound: () => jest.fn() }))
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/military-unit', () => ({}))
jest.mock('@/widgets/person/person-detail-panel/person-detail-panel', () => ({ PersonDetailPanel: () => null }))
jest.mock('@/shared/ui/tenure-register-panel/tenure-register-panel', () => ({ TenureRegisterPanel: () => null }))
jest.mock('@/entities/political-system/api', () => ({ usePoliticalSystems: () => ({ data: [] }) }))
jest.mock('@/shared/api/chamber', () => ({
  chamberApi: { list: jest.fn(async () => []) },
  chamberKeys: { list: () => ['chambers'] },
  chamberLabel: (c: { name: string }) => c.name,
  labelChamberRole: (r: string) => r,
}))
/* 리치텍스트 에디터는 jsdom에서 무겁다 — 이 스펙은 폼 조판과 저장 계약만 본다 */
jest.mock('@/shared/ui/rich-text-editor/rich-text-editor', () => ({
  RichTextEditor: ({ placeholder }: { placeholder?: string }) => <div data-testid="rich-text">{placeholder}</div>,
}))

/* jsdom에는 scrollIntoView가 없다 */
beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
})

function renderModal(props: Partial<React.ComponentProps<typeof ElectionFormModal>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onSubmit = jest.fn()
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ElectionFormModal
          electionScope={{ countryId: 'de' }}
          mode="create"
          historicalCountryOptions={[]}
          saving={false}
          onClose={jest.fn()}
          onSubmit={onSubmit}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { onSubmit }
}

/** 1단계 유형 카드 — 고르면 2단계(기본·투표)로 */
function chooseTypeCard(label: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }))
}
/** 1단계를 건너뛰고(당시 정체 추천·기본 유형으로) 2단계로 */
function skipTypeStage() {
  fireEvent.click(screen.getByRole('button', { name: /로 바로 작성/ }))
}
function goToDetailStep() {
  fireEvent.click(screen.getByRole('button', { name: /다음 단계/ }))
}

const UNICAMERAL_SYSTEM = {
  id: 'ps-6th',
  name: '제6공화국',
  countryId: 'de',
  historicalCountryId: null,
  startEra: 'AD',
  startYear: 1988,
  startMonth: 2,
  startDay: 25,
  endEra: null,
  endYear: null,
  endMonth: null,
  endDay: null,
  isCurrent: true,
  governmentForm: 'PRESIDENTIAL',
  legislatureType: 'UNICAMERAL',
  lowerChamberId: 'ch-na',
  lowerHouseName: '국회',
  lowerHouseSeats: 300,
  upperChamberId: null,
  upperHouseName: null,
  upperHouseSeats: null,
  partySystem: 'MULTI_PARTY',
  stateStructure: 'UNITARY',
} as any

beforeEach(() => {
  localStorage.clear()
})

describe('ElectionFormModal — 사건 등록 모달 문법(유형 카드 → 2 기본·투표 → 3 의회·서술)', () => {
  it('등록은 유형 카드부터 — 고르면 2단계, 머리 알약으로 카드에 돌아가면 고른 유형이 표시된다', () => {
    renderModal()
    expect(screen.getByRole('heading', { name: '선거 유형' })).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^명칭/)).toBeNull()

    chooseTypeCard('비례대표')
    expect(screen.getByLabelText(/^명칭/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2 기본 · 투표/ })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(screen.getByRole('button', { name: /선거 유형: 비례대표/ }))
    expect(screen.getByRole('heading', { name: '선거 유형' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^비례대표/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('2단계는 기본 정보 | 투표·결과(2단 반반), 3단계는 의회 | 서술 — 머리 단계 알약과 푸터 다음·이전 단계로 오간다', () => {
    renderModal()
    chooseTypeCard('국회·의회 지역구')
    const leftColumn = document.getElementById('election-form-split-left')
    expect(leftColumn).toContainElement(screen.getByRole('heading', { name: '기본 정보' }))
    expect(document.getElementById('election-form-split-right')).toContainElement(
      screen.getByRole('heading', { name: '투표·결과' }),
    )
    expect(screen.getByRole('radiogroup', { name: '상태' })).toBeInTheDocument()
    const pollField = document.getElementById('election-form-poll-date')
    expect(pollField?.querySelector('input[aria-label="연도"]')).toHaveValue(String(new Date().getFullYear()))
    /* 2단계엔 등록 단추 대신 다음 단계 */
    expect(screen.queryByRole('button', { name: '선거 등록' })).toBeNull()

    goToDetailStep()
    expect(screen.getByRole('heading', { name: '의회' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '서술' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /3 의회 · 서술/ })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(screen.getByRole('button', { name: /이전 단계/ }))
    expect(screen.getByRole('heading', { name: '기본 정보' })).toBeInTheDocument()
  })

  it('명칭이 비면 등록이 잠기고 필수 알약이 남는다 — 채우면 카드로 고른 유형·textarea 설명과 함께 등록한다', () => {
    const { onSubmit } = renderModal()
    chooseTypeCard('대통령·수반 직선')
    expect(screen.getByRole('button', { name: /필수 입력: 명칭/ })).toBeInTheDocument()
    goToDetailStep()
    expect(screen.getByRole('button', { name: /선거 등록/ })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /이전 단계/ }))
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '제1대 대통령 선거' } })
    fireEvent.change(screen.getByLabelText(/^회차/), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('radio', { name: '마감' }))
    fireEvent.change(screen.getByPlaceholderText('0 이상 정수'), { target: { value: '300' } })
    goToDetailStep()
    fireEvent.change(screen.getByLabelText(/^설명/), { target: { value: '첫 직선제.\n\n결선 없이 확정.' } })
    expect(screen.getByText(/등록 준비 완료/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^선거 등록/ }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'create',
        body: expect.objectContaining({
          name: '제1대 대통령 선거',
          electionType: 'PRESIDENTIAL_OR_HEAD',
          status: 'FINALIZED',
          totalSeats: 300,
          convocationOrdinal: 1,
          countryId: 'de',
          description: '<p>첫 직선제.</p><p>결선 없이 확정.</p>',
        }),
      }),
    )
    expect(onSubmit.mock.calls[0][0].continueWith).toBeUndefined()
  })

  it('대선은 3단계에 원·의회 종료 칸이 없고 「당선자 임기」만 — 국민투표는 서술만', () => {
    renderModal()
    chooseTypeCard('대통령·수반 직선')
    goToDetailStep()
    expect(screen.getByRole('heading', { name: '당선자 임기' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/^원\(院\)/)).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: /실제 종료/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /선거 유형: 대통령/ }))
    chooseTypeCard('국민투표·다중 안건')
    goToDetailStep()
    expect(screen.queryByRole('heading', { name: '당선자 임기' })).toBeNull()
    expect(screen.getByRole('heading', { name: '서술' })).toBeInTheDocument()
  })

  it('단원제 정체면 지역구가 추천되고 기본 의석이 채워지며, 알약으로 대선에 바꾸면 chamberId를 비워 저장한다', () => {
    const { onSubmit } = renderModal({ politicalSystems: [UNICAMERAL_SYSTEM] })
    expect(screen.getByRole('button', { name: /^국회·의회 지역구/ })).toHaveTextContent('추천')
    skipTypeStage()
    expect(screen.getByText('제6공화국 · 대통령제 · 단원제 · 다당제')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('0 이상 정수')).toHaveValue('300')

    fireEvent.click(screen.getByRole('button', { name: /선거 유형: 국회·의회 지역구/ }))
    chooseTypeCard('대통령·수반 직선')
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '대통령 선거' } })
    goToDetailStep()
    fireEvent.click(screen.getByRole('button', { name: /^선거 등록/ }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ electionType: 'PRESIDENTIAL_OR_HEAD', chamberId: null }),
      }),
    )
  })

  it('양원제·정당명부 비례대표제 정체면 비례대표가 추천되고 제1원(하원) 정원으로 채운다', () => {
    const { onSubmit } = renderModal({
      politicalSystems: [
        {
          ...UNICAMERAL_SYSTEM,
          id: 'ps-bicam-pr',
          name: '네덜란드 입헌군주정',
          startYear: 1917,
          governmentForm: 'CONSTITUTIONAL_MONARCHY',
          legislatureType: 'BICAMERAL',
          electoralSystem: 'PARTY_LIST_PR',
          lowerChamberId: 'ch-tweede-kamer',
          lowerHouseName: '제2원(하원)',
          lowerHouseSeats: 150,
          upperChamberId: 'ch-eerste-kamer',
          upperHouseName: '제1원(상원)',
          upperHouseSeats: 75,
        },
      ],
    })
    expect(screen.getByRole('button', { name: /^비례대표/ })).toHaveTextContent('추천')
    skipTypeStage()
    expect(screen.getByRole('button', { name: /선거 유형: 비례대표/ })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('0 이상 정수')).toHaveValue('150')
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '제2원 총선' } })
    goToDetailStep()
    fireEvent.click(screen.getByRole('button', { name: /^선거 등록/ }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          electionType: 'PARLIAMENTARY_PROPORTIONAL',
          chamberId: 'ch-tweede-kamer',
          totalSeats: 150,
        }),
      }),
    )
  })

  it('등록 후 계속 — 회차 +1, 이름의 「제N대」 +1, 헌법 임기만큼 뒤 투표일로 다음 선거를 넘긴다', () => {
    const { onSubmit } = renderModal({
      politicalSystems: [{ ...UNICAMERAL_SYSTEM, lowerHouseTermYears: 4 }],
    })
    skipTypeStage()
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '제21대 국회의원 선거' } })
    fireEvent.change(screen.getByLabelText(/^회차/), { target: { value: '21' } })
    goToDetailStep()
    fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))
    const payload = onSubmit.mock.calls[0][0]
    const pollYear = new Date().getFullYear()
    expect(payload.continueWith).toEqual(
      expect.objectContaining({
        electionType: 'PARLIAMENTARY_CONSTITUENCY',
        chamberId: 'ch-na',
        convocationOrdinal: '22',
        name: '제22대 국회의원 선거',
      }),
    )
    expect(payload.continueWith.pollDate.slice(0, 4)).toBe(String(pollYear + 4))
  })

  it('넘겨받은 값(carryOver)으로 열면 유형 카드를 건너뛰고 칸이 채워져 있다', () => {
    renderModal({
      carryOver: {
        electionType: 'PARLIAMENTARY_PROPORTIONAL',
        historicalCountryId: '',
        chamberId: '',
        pollDate: '2028-04-12',
        convocationOrdinal: '22',
        name: '제22대 국회의원 선거',
        shortName: '',
      },
    })
    expect(screen.queryByRole('heading', { name: '선거 유형' })).toBeNull()
    expect(screen.getByLabelText(/^명칭/)).toHaveValue('제22대 국회의원 선거')
    expect(screen.getByLabelText(/^회차/)).toHaveValue('22')
    expect(screen.getByRole('button', { name: /선거 유형: 비례대표/ })).toBeInTheDocument()
  })

  it('지난번 쓰다 닫은 초안이 있으면 카드 위에 띠가 뜨고, 이어쓰기를 누르면 칸을 되살려 2단계로 간다', () => {
    localStorage.setItem(
      'papyrus.draft.election:c:de',
      JSON.stringify({ name: '제3대 대통령 선거', electionType: 'PRESIDENTIAL_OR_HEAD', pollDate: '1956-05-15', savedAt: Date.now() }),
    )
    renderModal()
    expect(screen.getByRole('status', { name: '임시 저장된 선거 초안 안내' })).toHaveTextContent('제3대 대통령 선거')
    fireEvent.click(screen.getByRole('button', { name: '임시 저장본 이어쓰기' }))
    expect(screen.getByLabelText(/^명칭/)).toHaveValue('제3대 대통령 선거')
    expect(screen.getByRole('button', { name: /선거 유형: 대통령/ })).toBeInTheDocument()
  })
})
