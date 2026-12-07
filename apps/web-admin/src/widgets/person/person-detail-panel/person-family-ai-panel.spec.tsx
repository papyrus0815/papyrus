import React from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { PersonFamilyAiPanel } from './person-family-ai-panel'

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

beforeEach(() => {
  mockFind.mockReset().mockResolvedValue(RESPONSE)
  mockLink.mockReset().mockResolvedValue({})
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
