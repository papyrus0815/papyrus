import '@testing-library/jest-dom'

import { fireEvent, render, screen } from '@testing-library/react'
import { ThemeProvider } from 'styled-components'

import { getTheme } from '@/shared/styles/theme'

import { AiBatchRegisterModal, type AiBatchReady } from './ai-batch-register-modal'
import { EventAiComposer, type EventAiComposerProps } from './event-ai-composer'

const wrap = (node: React.ReactNode) =>
  render(<ThemeProvider theme={getTheme('light')}>{node}</ThemeProvider>)

const composer = (over: Partial<EventAiComposerProps> = {}): EventAiComposerProps => ({
  seedText: '워털루 전투',
  loading: false,
  scope: 'full',
  onScopeChange: jest.fn(),
  overwrite: false,
  onOverwriteChange: jest.fn(),
  summary: null,
  filled: {},
  onJumpToFilled: jest.fn(),
  errorMessage: null,
  diagnostics: [],
  onRun: jest.fn(),
  ...over,
})

describe('AI 도우미', () => {
  it('사건을 물어보고 채우며, 덮어쓰기는 설정에서 켠다', () => {
    const props = composer()
    wrap(<EventAiComposer {...props} />)
    expect(screen.getByLabelText('어떤 사건인가요?')).toHaveValue('워털루 전투')
    fireEvent.click(screen.getByRole('button', { name: '양식 자동 채우기' }))
    expect(props.onRun).toHaveBeenCalledWith('워털루 전투', expect.any(String))

    fireEvent.click(screen.getByRole('button', { name: '전체 · 빈 칸만' }))
    fireEvent.click(screen.getByRole('radio', { name: '덮어쓰기' }))
    expect(props.onOverwriteChange).toHaveBeenCalledWith(true)
  })

  it('채운 뒤에는 접혀 채운 칸을 보여 주고, 고쳐서 다시 채울 수 있다', () => {
    const props = composer({ summary: '2개 항목 반영', filled: { title: 'a', sides: '1' }, onUndo: jest.fn() })
    wrap(<EventAiComposer {...props} />)
    expect(screen.getByText('2가지를 채웠습니다')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '진영' }))
    expect(props.onJumpToFilled).toHaveBeenCalledWith('sides', 4)
    fireEvent.click(screen.getByRole('button', { name: '이전 값으로 되돌리기' }))
    expect(props.onUndo).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '고쳐서 다시 채우기' }))
    expect(screen.getByLabelText('어떤 사건인가요?')).toHaveValue('워털루 전투')
  })
})

it('한 번에 등록하기 전에 명단에서 뺀 것은 등록하지 않는다', () => {
  const onRegister = jest.fn()
  const ready = {
    countries: [{ name: '나사우 공국' }],
    units: [],
    persons: [{ name: '미셸 네' }, { name: '토머스 픽턴' }],
    organizations: [],
  } as unknown as AiBatchReady
  wrap(<AiBatchRegisterModal ready={ready} onClose={jest.fn()} onRegister={onRegister} />)
  fireEvent.click(screen.getByRole('checkbox', { name: /미셸 네/ }))
  expect(onRegister).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '2건 등록' }))
  expect(onRegister).toHaveBeenCalledWith({
    countries: [{ name: '나사우 공국' }],
    units: [],
    persons: [{ name: '토머스 픽턴' }],
    organizations: [],
  })
})
