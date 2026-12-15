import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { genderForRole, PersonFamilyAiPanel } from './person-family-ai-panel'

jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/api.service', () => ({}))
jest.mock('@/shared/ui/ai-form-assist-bar/ai-model-preference', () => ({
  getSavedPreferredAiModel: () => undefined,
}))

const mockFind = jest.fn()
jest.mock('@/shared/api/person-family-assist', () => ({
  findPersonFamilyWithAi: (...args: unknown[]) => mockFind(...args),
}))
const mockLink = jest.fn()
jest.mock('@/shared/api/persons', () => ({
  linkPersonFamily: (...args: unknown[]) => mockLink(...args),
}))
const mockAssist = jest.fn()
jest.mock('@/shared/api/ai-copilot', () => ({
  assistPersonForm: (...args: unknown[]) => mockAssist(...args),
}))
jest.mock('@/shared/ui/toast', () => ({ notify: { success: jest.fn(), error: jest.fn() } }))
/** 등록 모달 대역 — 받은 초안을 보여 주고 '저장'을 누르면 인물 id를 알린다 */
jest.mock('@/widgets/country/country-list/ui/person-register-view-modal', () => ({
  PersonRegisterViewModal: (props: {
    initialAiDraft?: { prompt: string; response: { name: string; gender: string | null } }
    initialCountryId?: string | null
    onPersonCreated?: (personId: string) => void
    onClose: () => void
  }) => (
    <div role="dialog" aria-label="인물 등록">
      <span>초안 {props.initialAiDraft?.response.name}</span>
      <span>성별 {props.initialAiDraft?.response.gender ?? '없음'}</span>
      <span>국적 {props.initialCountryId}</span>
      <button type="button" onClick={() => props.onPersonCreated?.('anpyeong')}>
        저장
      </button>
      <button type="button" onClick={props.onClose}>
        닫기
      </button>
    </div>
  ),
}))

/** 기존 인물 피커 대역 — 선택 버튼 클릭 시 기존 DB 인물을 반환한다 */
jest.mock('@/shared/ui/person-picker', () => ({
  PersonPickerModal: (props: {
    title?: string
    initialQuery?: string
    onSelect: (personId: string, personName: string) => void
    onClose: () => void
  }) => (
    <div role="dialog" aria-label="기존 인물 선택">
      <span>{props.title}</span>
      <span>초기검색 {props.initialQuery}</span>
      <button type="button" onClick={() => props.onSelect('existing-anpyeong', '이용(안평대군)')}>
        기존인물확정
      </button>
      <button type="button" onClick={props.onClose}>
        취소
      </button>
    </div>
  ),
}))

const match = (personId: string, name: string, lifeLabel: string) => ({ personId, name, lifeLabel, gender: null })
const base = {
  originalName: null,
  lifeLabel: null,
  evidence: null,
  matches: [],
  current: null,
  marriageRank: null,
  siblingLineage: null,
  isAdoptive: false,
}

const RESPONSE = {
  modelName: 'test',
  fallbackNotice: null,
  errorDetail: null,
  latencyMs: 3000,
  candidates: [
    { ...base, role: 'father', name: '태종', status: 'CONFLICT', matches: [match('taejong', '이방원', '1367–1422')], current: match('other', '이성계', '1335–1408') },
    { ...base, role: 'spouse', name: '소헌왕후', status: 'MATCHED', marriageRank: 'PRIMARY', matches: [match('soheon', '심씨', '1395–1446')], evidence: '1408년 혼인했다.' },
    { ...base, role: 'child', name: '문종', status: 'AMBIGUOUS', matches: [match('munjong-a', '이향', '1414–1452'), match('munjong-b', '이향', '1420–1460')] },
    { ...base, role: 'child', name: '안평대군', status: 'UNREGISTERED', lifeLabel: '1418–1453' },
    { ...base, role: 'sibling', name: '양녕대군', status: 'MATCHED', siblingLineage: 'FULL', matches: [match('yangnyeong', '이제', '1394–1462')] },
    { ...base, role: 'mother', name: '원경왕후', status: 'LINKED', matches: [match('wongyeong', '민씨', '1365–1420')] },
  ],
}

const DRAFT = {
  name: '용',
  surname: '이',
  middleName: null,
  nameDisplayOrder: null,
  originalName: null,
  gender: null,
  isAlive: false,
  birth: { era: 'AD', year: 1418 },
  death: { era: 'AD', year: 1453 },
}

beforeEach(() => {
  mockFind.mockReset().mockResolvedValue(RESPONSE)
  mockLink.mockReset().mockResolvedValue({})
  mockAssist.mockReset().mockResolvedValue(DRAFT)
})

describe('PersonFamilyAiPanel', () => {
  it('연결 가능만 기본으로 고르고, 다른 인물이 있는 자리는 이유만 보인다', async () => {
    renderWithTheme(<PersonFamilyAiPanel personId="sejong" personGender="MALE" onClose={jest.fn()} onApplied={jest.fn()} />)
    expect(await screen.findByText('심씨')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /심씨 배우자로 연결/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /이제 형제자매로 연결/ })).toBeChecked()
    expect(screen.getByText(/지금 아버지: 이성계\(1335–1408\)/)).toBeInTheDocument()
    expect(screen.getByText('이미 연결됨')).toBeInTheDocument()
    expect(screen.getByText('미등록')).toBeInTheDocument()
    // 동명이인은 누구인지 고르기 전엔 고를 수 없다
    expect(screen.getByRole('checkbox', { name: /문종 자녀로 연결/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: '고른 2명 연결' })).toBeEnabled()
  })

  it('동명이인을 고르면 함께 잇고, 부모 → 배우자 → 자녀 → 형제 순서로 연결한다', async () => {
    const onApplied = jest.fn()
    renderWithTheme(<PersonFamilyAiPanel personId="sejong" personGender="MALE" onClose={jest.fn()} onApplied={onApplied} />)
    fireEvent.click(await screen.findByRole('radio', { name: /이향 \(1420–1460\)/ }))
    fireEvent.click(screen.getByRole('button', { name: '고른 3명 연결' }))
    await waitFor(() => expect(onApplied).toHaveBeenCalled())
    expect(mockLink.mock.calls).toEqual([
      ['sejong', { kind: 'spouse', targetId: 'soheon', marriageRank: 'PRIMARY' }],
      ['sejong', { kind: 'child', targetId: 'munjong-b', parentSlot: 'father', isAdoptive: false }],
      ['sejong', { kind: 'sibling', targetId: 'yangnyeong', siblingLineage: 'FULL' }],
    ])
    expect(await screen.findByText(/3명 연결했어요/)).toBeInTheDocument()
  })

  it('성별이 없으면 자녀는 이을 수 없다고 알리고 고르지 못하게 한다', async () => {
    renderWithTheme(<PersonFamilyAiPanel personId="sejong" personGender={null} onClose={jest.fn()} onApplied={jest.fn()} />)
    fireEvent.click(await screen.findByRole('radio', { name: /이향 \(1414–1452\)/ }))
    expect(screen.getByRole('checkbox', { name: /문종 자녀로 연결/ })).toBeDisabled()
    expect(screen.getByText(/성별이 없어 자녀는 이을 수 없어요/)).toBeInTheDocument()
  })
})

describe('미등록 후보 등록', () => {
  it('AI 초안을 받아 등록 모달을 열고, 저장한 인물을 연결 가능으로 골라 함께 잇는다', async () => {
    const onApplied = jest.fn()
    renderWithTheme(
      <PersonFamilyAiPanel
        personId="sejong"
        personGender="MALE"
        personName="세종"
        defaultCountryId="joseon"
        onClose={jest.fn()}
        onApplied={onApplied}
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: '안평대군 인물 등록' }))
    const dialog = await screen.findByRole('dialog', { name: '인물 등록' })
    expect(mockAssist).toHaveBeenCalledWith(
      expect.objectContaining({
        promptOrText: '안평대군',
        contextHint: '세종의 자녀 · 생몰 1418–1453',
        countryId: 'joseon',
        excludePersonId: 'sejong',
      }),
    )
    expect(dialog).toHaveTextContent('초안 용')
    expect(dialog).toHaveTextContent('국적 joseon')
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    // 모달은 저장 뒤 '다른 인물 등록'도 된다 — 두 번째 저장은 후보에 잇지 않는다
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    expect(await screen.findByText('방금 등록')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '이용 자녀로 연결' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: '고른 3명 연결' }))
    await waitFor(() => expect(onApplied).toHaveBeenCalled())
    expect(mockLink.mock.calls).toContainEqual([
      'sejong',
      { kind: 'child', targetId: 'anpyeong', parentSlot: 'father', isAdoptive: false },
    ])
  })

  it('초안이 성별을 비우면 역할로 아는 성별을 채워 연다', async () => {
    mockFind.mockResolvedValue({
      ...RESPONSE,
      candidates: [{ ...base, role: 'mother', name: '원경왕후', status: 'UNREGISTERED' }],
    })
    renderWithTheme(<PersonFamilyAiPanel personId="sejong" personGender="MALE" onClose={jest.fn()} onApplied={jest.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: '원경왕후 인물 등록' }))
    expect(await screen.findByRole('dialog', { name: '인물 등록' })).toHaveTextContent('성별 FEMALE')
  })

  it('역할로 아는 성별 — 부·양부 남, 모·양모 여, 배우자는 반대, 자녀·형제는 모름', () => {
    expect(genderForRole('father', null)).toBe('MALE')
    expect(genderForRole('adoptiveMother', 'MALE')).toBe('FEMALE')
    expect(genderForRole('spouse', 'MALE')).toBe('FEMALE')
    expect(genderForRole('spouse', 'FEMALE')).toBe('MALE')
    expect(genderForRole('spouse', null)).toBeNull()
    expect(genderForRole('child', 'MALE')).toBeNull()
  })

  it('미등록 후보에서 기존 인물 찾기로 수동 매칭하고 자녀의 반대편 부모(생모)를 지정해 연결할 수 있다', async () => {
    const onApplied = jest.fn()
    renderWithTheme(
      <PersonFamilyAiPanel
        personId="sejong"
        personGender="MALE"
        existingSpouses={[{ id: 'shinbin-kim', label: '신빈 김씨 (후궁·측실)' }]}
        onClose={jest.fn()}
        onApplied={onApplied}
      />,
    )

    fireEvent.click(await screen.findByRole('button', { name: '안평대군 기존 인물에서 찾기' }))
    const pickerDialog = await screen.findByRole('dialog', { name: '기존 인물 선택' })
    expect(pickerDialog).toHaveTextContent('자녀 — 기존 인물에서 찾기')
    fireEvent.click(screen.getByRole('button', { name: '기존인물확정' }))

    expect(await screen.findByText('기존 인물 선택됨')).toBeInTheDocument()
    const coParentSelect = screen.getByLabelText('이용(안평대군) 반대편 부모 선택')
    fireEvent.change(coParentSelect, { target: { value: 'shinbin-kim' } })

    fireEvent.click(screen.getByRole('button', { name: '고른 3명 연결' }))
    await waitFor(() => expect(onApplied).toHaveBeenCalled())
    expect(mockLink.mock.calls).toContainEqual([
      'sejong',
      {
        kind: 'child',
        targetId: 'existing-anpyeong',
        parentSlot: 'father',
        isAdoptive: false,
        otherParentId: 'shinbin-kim',
      },
    ])
  })
})
