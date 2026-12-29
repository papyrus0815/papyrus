import React, { useState } from 'react'

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'

import { renderWithTheme } from '@/shared/test/render-with-theme'
import '@testing-library/jest-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { guessSchoolType, type SchoolPickerOrganization } from './school-options'
import { SchoolPicker } from './school-picker'

const mockCreate = jest.fn()
jest.mock('@/shared/api/client', () => ({ getApiConnection: () => ({}) }))
jest.mock('@/shared/api/organizations', () => ({
  ORGANIZATION_TYPE_LABEL: {
    EDUCATION: '교육·학술기관',
    MILITARY_ACADEMY: '군사교육기관',
    COMPANY: '기업',
  },
  createOrganization: (...args: unknown[]) => mockCreate(...args),
}))
jest.mock('@/shared/ui/toast', () => ({
  notify: { success: jest.fn(), error: jest.fn() },
}))

const seed: SchoolPickerOrganization[] = [
  { id: 'sk', name: 'SK하이닉스', type: 'COMPANY' },
  { id: 'snu', name: '서울 대학교', type: 'EDUCATION' },
]
let server: SchoolPickerOrganization[] = []

function Harness({ onSubmit }: { onSubmit: () => void }) {
  const [value, setValue] = useState('')
  const { data = [] } = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => server,
  })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <SchoolPicker value={value} onChange={setValue} organizations={data} />
      <output>{value}</output>
      <button type="submit">저장</button>
    </form>
  )
}

async function openPicker(onSubmit = jest.fn()) {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <Harness onSubmit={onSubmit} />
    </QueryClientProvider>,
  )
  const input = screen.getByRole('combobox', { name: '학교·교육기관' })
  fireEvent.focus(input)
  await screen.findByRole('option', { name: /서울 대학교/ })
  return input
}

describe('학교 선택기', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    server = [...seed]
  })

  it('학교만 먼저 보이고, 다른 조직은 눌러야 보인다', async () => {
    await openPicker()
    expect(screen.queryByText('SK하이닉스')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '학교가 아닌 조직 1건도 보기' }))
    fireEvent.click(screen.getByRole('option', { name: /SK하이닉스/ }))
    expect(screen.getByRole('status')).toHaveTextContent('sk')
  })

  it('없는 학교는 이름·유형을 확인해 등록하고 바로 고른다 — 학력 폼은 제출되지 않는다', async () => {
    const onSubmit = jest.fn()
    const input = await openPicker(onSubmit)
    mockCreate.mockImplementation(async (_connection, body) => {
      const created = { id: 'new-1', ...body }
      server = [...server, created]
      return created
    })
    fireEvent.change(input, { target: { value: '황포군관학교' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mockCreate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '군사교육기관' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.keyDown(screen.getByRole('textbox', { name: '새 학교 이름' }), {
      key: 'Enter',
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('new-1'))
    expect(mockCreate).toHaveBeenCalledWith(
      {},
      { name: '황포군관학교', type: 'MILITARY_ACADEMY', scope: 'NATIONAL' },
    )
    expect(input).toHaveValue('황포군관학교')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('띄어쓰기만 다른 이름은 이미 있는 학교로 보고 새로 만들지 않는다', async () => {
    const input = await openPicker()
    fireEvent.change(input, { target: { value: '서울대학교' } })
    expect(screen.getByRole('option', { name: /서울 대학교/ })).toBeInTheDocument()
    expect(screen.queryByText(/새 학교로 등록/)).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: '서울대' } })
    fireEvent.click(screen.getByRole('option', { name: /새 학교로 등록/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '새 학교 이름' }), {
      target: { value: '서울대학교' },
    })
    expect(screen.getByRole('button', { name: '학교 등록' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '이것으로 선택' }))
    expect(screen.getByRole('status')).toHaveTextContent('snu')
  })

  it('Esc는 등록 칸만 닫는다 — 바깥(모달 루트)까지 올라가지 않는다', async () => {
    const input = await openPicker()
    const rootEscape = jest.fn()
    const root = input.closest('form') as HTMLFormElement
    root.addEventListener('keydown', rootEscape)
    fireEvent.change(input, { target: { value: '새학교' } })
    fireEvent.click(screen.getByRole('option', { name: /새 학교로 등록/ }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: '새 학교 이름' }), {
      key: 'Escape',
    })
    expect(rootEscape).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('group', { name: '새 학교 등록' }),
    ).not.toBeInTheDocument()
    expect(input).toHaveFocus()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('한글 조합 중 Enter는 아무것도 고르지 않는다', async () => {
    const input = await openPicker()
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('이름으로 유형을 짐작한다', () => {
    expect(guessSchoolType('육군사관학교')).toBe('MILITARY_ACADEMY')
    expect(guessSchoolType('성균관')).toBe('EDUCATION')
  })
})
