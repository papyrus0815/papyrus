import React from 'react'

import '@testing-library/jest-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import {
  RegisterFooterStatus,
  RegisterSectionJumpNav,
} from '@/shared/ui/register-modal-shell/register-modal-chrome'

import { PartyFormModal } from './party-form-modal'

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({ useClickSound: () => jest.fn() }))
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/api/military-unit', () => ({}))
jest.mock('@/entities/political-system/api', () => ({ usePoliticalSystems: () => ({ data: [] }) }))
jest.mock('@/shared/api/political-party', () => ({
  /* 상수·라벨(종류·이름 유형·법적 지위)은 실제 모듈 그대로 — 네트워크만 막는다 */
  ...jest.requireActual('@/shared/api/political-party'),
  politicalPartyApi: {
    getById: jest.fn(async () => ({
      id: 'spd',
      name: '독일 사회민주당',
      shortName: 'SPD',
      localName: null,
      ideology: '사회민주주의, 노동',
      position: 'CENTER_LEFT',
      kind: 'PARTY',
      foundedEra: 'AD',
      foundedYear: 1875,
      foundedMonth: 5,
      foundedDay: 27,
      foundedPrecision: 'day',
      foundedDate: '1875-05-27T12:00:00.000Z',
      dissolvedDate: null,
      logoUrl: null,
      brandColor: '#e3000f',
    })),
    getIdeologies: jest.fn(async () => [
      {
        id: 'link-1',
        partyId: 'spd',
        ideologyId: 'socdem',
        isPrimary: true,
        sortOrder: 0,
        ideology: { id: 'socdem', name: '사회민주주의', category: 'IDEOLOGY' },
      },
    ]),
  },
}))

jest.mock('@/shared/api/countries', () => ({
  getAllCountries: jest.fn(async () => [{ id: 'de', name: '독일', flagEmoji: '🇩🇪' }]),
}))
jest.mock('@/shared/api/historical-countries', () => ({
  getAllHistoricalCountries: jest.fn(async () => [{ id: 'weimar', name: '바이마르 공화국' }]),
}))

/** 이념 고르기(카탈로그 조회)가 react-query를 쓴다 */
const withQuery = (node: React.ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>
)
jest.mock('@/shared/api/ideology', () => ({
  ...jest.requireActual('@/shared/api/ideology'),
  ideologyApi: {
    list: jest.fn(async () => [
      { id: 'socdem', name: '사회민주주의', englishName: 'Social democracy', category: 'IDEOLOGY', aliases: [] },
      { id: 'marxism', name: '마르크스주의', englishName: 'Marxism', category: 'IDEOLOGY', aliases: [] },
    ]),
    create: jest.fn(async (body: { name: string }) => ({ id: 'new-ideology', name: body.name, category: 'IDEOLOGY' })),
  },
}))
jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
  uploadImage: jest.fn(),
  validateImageFile: jest.fn(),
}))

describe('등록 모달 크롬 조립품', () => {
  it('섹션 이동 — 배지(✓·숫자)와 현재 위치', () => {
    const onJump = jest.fn()
    renderWithTheme(
      <RegisterSectionJumpNav
        sections={[
          { id: 'basic', label: '기본 정보', badge: '✓' },
          { id: 'leg', label: '의회·임기', badge: '2' },
          { id: 'stats', label: '집계·설명', badge: null },
        ]}
        activeId="leg"
        onJump={onJump}
      />,
    )
    expect(screen.getByRole('button', { name: /의회·임기/ })).toHaveAttribute('aria-current', 'location')
    expect(screen.getByText('✓')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /집계·설명/ }))
    expect(onJump).toHaveBeenCalledWith('stats')
  })

  it('상태줄 — 빠진 필수 → 이동 알약, 문제 → 경고, 다 차면 준비 완료 + 단축키', () => {
    const onJump = jest.fn()
    const { rerender } = renderWithTheme(
      <RegisterFooterStatus missing={['명칭', '투표일']} onJumpToMissing={onJump} readyLabel="등록 준비 완료" shortcuts={[]} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /필수 입력: 명칭/ }))
    expect(onJump).toHaveBeenCalled()
    expect(screen.getByText('외 1건')).toBeInTheDocument()

    rerender(
      <RegisterFooterStatus missing={[]} problem="해산일이 설립일보다 앞설 수 없습니다." readyLabel="등록 준비 완료" shortcuts={[]} />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('해산일이 설립일보다')

    rerender(
      <RegisterFooterStatus missing={[]} readyLabel="등록 준비 완료" shortcuts={[{ keys: '⌘↵', label: '저장' }]} />,
    )
    expect(screen.getByText('등록 준비 완료')).toBeInTheDocument()
    expect(screen.getByText('⌘↵')).toBeInTheDocument()
  })
})

/** 1단계 종류 카드 — 고르면 2단계(기본·노선)로 */
function chooseKindCard(label: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }))
}
const goToMarkStep = () => fireEvent.click(screen.getByRole('button', { name: /다음 단계/ }))
const submitButton = () => screen.getByRole('button', { name: /^정당 등록/ })

beforeEach(() => {
  localStorage.clear()
})

describe('PartyFormModal — 사건 등록 모달 흐름(종류 카드 → 2 기본·노선 → 3 표지·색)', () => {
  const renderCreate = (onSubmitCreate: jest.Mock = jest.fn()) =>
    renderWithTheme(
      withQuery(
        <PartyFormModal
          countryId="de"
          mode="create"
          saving={false}
          onClose={jest.fn()}
          onSubmitCreate={onSubmitCreate}
          onSubmitEdit={jest.fn()}
        />,
      ),
    )
  /** 정당 카드를 고르고 2단계로 */
  const renderCreateAtBasic = (onSubmitCreate: jest.Mock = jest.fn()) => {
    const result = renderCreate(onSubmitCreate)
    chooseKindCard('정당')
    return result
  }

  it('등록은 종류 카드부터 — 고르면 2단계, 머리 알약으로 카드에 돌아가면 고른 종류가 표시된다', () => {
    renderCreate()
    expect(screen.getByRole('heading', { name: '정당 종류' })).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^명칭/)).toBeNull()

    chooseKindCard('정치 운동')
    expect(screen.getByLabelText(/^명칭/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2 기본 · 노선/ })).toHaveAttribute('aria-current', 'step')
    fireEvent.click(screen.getByRole('button', { name: /정당 종류: 정치 운동/ }))
    expect(screen.getByRole('button', { name: /^정치 운동/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('2단계는 기본 정보 | 노선, 3단계는 표지 | 미리보기 — 명칭이 비면 필수 알약이 남고 등록이 잠긴다', () => {
    renderCreateAtBasic()
    expect(screen.getByRole('heading', { name: '기본 정보' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '노선' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /필수 입력: 명칭/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^정당 등록/ })).toBeNull()
    goToMarkStep()
    expect(screen.getByRole('heading', { name: '표지' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '미리보기' })).toBeInTheDocument()
    expect(submitButton()).toBeDisabled()
  })

  it('스펙트럼 칩·약칭, 이념은 목록에서 고르고 없으면 새로 만들어 등록한다', async () => {
    const onSubmitCreate = jest.fn()
    renderCreateAtBasic(onSubmitCreate)
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '독일 사회민주당' } })
    fireEvent.change(screen.getByLabelText('약칭'), { target: { value: 'SPD' } })
    const centerLeft = screen.getByRole('radio', { name: '중도좌파' })
    fireEvent.click(centerLeft)
    expect(centerLeft).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: '좌파' }))

    const ideologyInput = screen.getByRole('combobox')
    fireEvent.focus(ideologyInput)
    fireEvent.click(await screen.findByRole('option', { name: /사회민주주의/ }))
    fireEvent.change(ideologyInput, { target: { value: '노동조합주의' } })
    fireEvent.click(await screen.findByRole('option', { name: /「노동조합주의」을 이념 목록에 새로 만들기/ }))
    await screen.findByRole('button', { name: '노동조합주의 빼기' })
    expect(screen.getByLabelText('대표')).toBeInTheDocument()

    goToMarkStep()
    expect(screen.getByText(/등록 준비 완료/)).toBeInTheDocument()
    expect(screen.getByLabelText('정당 표지 미리보기')).toHaveTextContent('SPD · 좌파')
    fireEvent.click(submitButton())
    expect(onSubmitCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '독일 사회민주당',
        shortName: 'SPD',
        kind: 'PARTY',
        position: 'LEFT',
        ideologyIds: ['socdem', 'new-ideology'],
        countryId: 'de',
        historicalCountryId: null,
      }),
    )
  })

  it('붕당·파벌은 스펙트럼 칸이 없고, 창당·해산은 구조화 날짜 — 기원전도 저장하고 해산이 앞서면 막는다', () => {
    const onSubmitCreate = jest.fn()
    renderCreate(onSubmitCreate)
    chooseKindCard('붕당·파벌')
    expect(screen.queryByRole('radio', { name: '중도좌파' })).toBeNull()
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '옵티마테스' } })

    const foundedField = screen.getByLabelText('창당일')
    fireEvent.change(foundedField.querySelector('input[aria-label="연도"]') as HTMLInputElement, {
      target: { value: '133' },
    })
    fireEvent.click(foundedField.querySelector('button[title="서기 ↔ 기원전"]') as HTMLButtonElement)
    const dissolvedField = screen.getByLabelText('해산일')
    fireEvent.change(dissolvedField.querySelector('input[aria-label="연도"]') as HTMLInputElement, {
      target: { value: '200' },
    })
    fireEvent.click(dissolvedField.querySelector('button[title="서기 ↔ 기원전"]') as HTMLButtonElement)
    expect(screen.getAllByText(/보다 앞설 수 없습니다/).length).toBeGreaterThan(0)

    fireEvent.change(dissolvedField.querySelector('input[aria-label="연도"]') as HTMLInputElement, {
      target: { value: '27' },
    })
    goToMarkStep()
    fireEvent.click(submitButton())
    expect(onSubmitCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '옵티마테스',
        kind: 'FACTION',
        founded: { era: 'BC', year: 133 },
        dissolved: { era: 'BC', year: 27 },
      }),
    )
  })

  it('없는 날짜(2월 30일)는 칸 옆에서 막는다', () => {
    renderCreateAtBasic()
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '국민당' } })
    const foundedField = screen.getByLabelText('창당일')
    fireEvent.change(foundedField.querySelector('input[aria-label="연도"]') as HTMLInputElement, { target: { value: '1919' } })
    fireEvent.change(foundedField.querySelector('input[aria-label="월"]') as HTMLInputElement, { target: { value: '02' } })
    fireEvent.change(foundedField.querySelector('input[aria-label="일"]') as HTMLInputElement, { target: { value: '30' } })
    expect(screen.getAllByText('없는 날짜입니다.').length).toBeGreaterThan(0)
    goToMarkStep()
    expect(submitButton()).toBeDisabled()
  })

  it('브랜드 컬러 형식이 틀리면 저장이 잠기고 이유를 하단에 적는다', () => {
    renderCreateAtBasic()
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '국민당' } })
    goToMarkStep()
    fireEvent.change(screen.getByLabelText(/^브랜드 컬러/), { target: { value: '#12' } })
    expect(submitButton()).toBeDisabled()
    expect(screen.getAllByRole('alert').some((element) => /#RRGGBB/.test(element.textContent ?? ''))).toBe(true)
  })

  it('수정 — 카드 없이 2단계에서 불러온 값으로 채우고, 바꾼 게 없으면 닫을 때 묻지 않는다', async () => {
    const onClose = jest.fn()
    renderWithTheme(
      withQuery(
        <PartyFormModal
          countryId="de"
          mode="edit"
          partyId="spd"
          saving={false}
          onClose={onClose}
          onSubmitCreate={jest.fn()}
          onSubmitEdit={jest.fn()}
        />,
      ),
    )
    expect(await screen.findByDisplayValue('독일 사회민주당')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '중도좌파' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: '사회민주주의 빼기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '수정 완료' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(onClose).toHaveBeenCalled()
  })

  it('등록 후 계속 — 성공하면 창을 비우고(종류는 그대로) 2단계 명칭 칸으로, 등록한 정당을 위 띠에 쌓는다', async () => {
    const onSubmitCreate = jest.fn(async () => undefined)
    renderCreate(onSubmitCreate)
    chooseKindCard('붕당·파벌')
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '서인' } })
    fireEvent.change(screen.getByLabelText('약칭'), { target: { value: '서' } })
    goToMarkStep()
    fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))
    expect(onSubmitCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: '서인', shortName: '서', kind: 'FACTION' }),
      { keepOpen: true },
    )
    await waitFor(() => expect(screen.getByText('이 창에서 1개 등록')).toBeInTheDocument())
    expect((screen.getByLabelText(/^명칭/) as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('button', { name: /정당 종류: 붕당·파벌/ })).toBeInTheDocument()
    expect(screen.getByText('닫기', { selector: 'button' })).toBeInTheDocument()
  })

  it('등록 후 계속 — 실패하면 입력을 그대로 둔다', async () => {
    const onSubmitCreate = jest.fn(async () => {
      throw new Error('중복')
    })
    renderCreateAtBasic(onSubmitCreate)
    fireEvent.change(screen.getByLabelText(/^명칭/), { target: { value: '중앙당' } })
    goToMarkStep()
    fireEvent.click(screen.getByRole('button', { name: '등록 후 계속' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '등록 후 계속' })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: /이전 단계/ }))
    expect((screen.getByLabelText(/^명칭/) as HTMLInputElement).value).toBe('중앙당')
    expect(screen.queryByText(/이 창에서/)).not.toBeInTheDocument()
  })

  it('나라가 정해지지 않은 곳(카탈로그·사건)에서 열면 소속 국가를 고른다 — 비우면 필수로 막는다', async () => {
    renderWithTheme(
      withQuery(
        <PartyFormModal
          historicalCountryId="weimar"
          scopeSelectable
          defaultName="독일 국가인민당"
          mode="create"
          saving={false}
          onClose={jest.fn()}
          onSubmitCreate={jest.fn()}
          onSubmitEdit={jest.fn()}
        />,
      ),
    )
    chooseKindCard('정당')
    expect(screen.getByLabelText(/^명칭/)).toHaveValue('독일 국가인민당')
    expect(await screen.findByRole('button', { name: '바이마르 공화국 비우기' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '바이마르 공화국 비우기' }))
    expect(screen.getByRole('button', { name: /필수 입력: 소속 국가/ })).toBeInTheDocument()
  })

  it('국가 상세에서 열면 소속 국가 칸이 없다', () => {
    renderCreateAtBasic()
    expect(screen.queryByText('소속 국가')).toBeNull()
  })

  it('지난번 쓰다 닫은 초안이 있으면 카드 위에 띠가 뜨고, 이어쓰기를 누르면 칸을 되살려 2단계로 간다', () => {
    localStorage.setItem(
      'papyrus.draft.party:c:de',
      JSON.stringify({ name: '독일 중앙당', kind: 'PARTY', savedAt: Date.now() }),
    )
    renderCreate()
    expect(screen.getByRole('status', { name: '임시 저장된 정당 초안 안내' })).toHaveTextContent('독일 중앙당')
    fireEvent.click(screen.getByRole('button', { name: '임시 저장본 이어쓰기' }))
    expect(screen.getByLabelText(/^명칭/)).toHaveValue('독일 중앙당')
  })
})
