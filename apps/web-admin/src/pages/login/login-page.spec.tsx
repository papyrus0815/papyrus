import '@testing-library/jest-dom'

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from 'styled-components'

import { getTheme } from '@/shared/styles/theme'
import { useThemeStore } from '@/shared/styles/theme.store'

const mockLogin = jest.fn()
const mockUpdateToken = jest.fn()
const mockSetSession = jest.fn()
const mockSetPersistMode = jest.fn()

jest.mock('@/shared/assets/sound/login bgm.mp3', () => 'login-bgm-stub.mp3')

jest.mock('@/shared/hooks/use-bgm.hook', () => ({
  useBgm: () => ({
    volume: 0.1,
    isMuted: false,
    handleVolumeChange: jest.fn(),
    handleMuteToggle: jest.fn(),
  }),
}))

jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))

jest.mock('@/entities/session/session.api', () => ({
  sessionApi: {
    login: (...args: unknown[]) => mockLogin(...args),
  },
}))

jest.mock('@/shared/api/api.service', () => ({
  nestiaApiService: {
    updateToken: (...args: unknown[]) => mockUpdateToken(...args),
  },
}))

jest.mock('@/entities/session/session.store', () => ({
  setSessionPersistMode: (...args: unknown[]) => mockSetPersistMode(...args),
  useSessionStore: (
    selector: (state: { setSession: typeof mockSetSession }) => unknown,
  ) => selector({ setSession: mockSetSession }),
}))

import LoginPage from './login-page.ui'

function renderLoginPage() {
  return render(
    <ThemeProvider theme={getTheme('dark')}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useThemeStore.setState({ mode: 'dark' })
  })

  it('소개, 화면·소리 단추, 로그인 폼을 렌더링한다', () => {
    renderLoginPage()

    expect(
      screen.getByRole('heading', { name: '어서 오세요' }),
    ).toBeInTheDocument()
    expect(screen.getByText('나라와 인물')).toBeInTheDocument()
    expect(screen.getByLabelText('아이디')).toBeInTheDocument()
    expect(screen.getByLabelText('비밀번호')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '밝은 화면으로' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '로그인' }),
    ).toBeInTheDocument()
  })

  it('상단 테마 토글 클릭 시 다크/라이트 모드를 전환하고 비밀번호 표시 토글이 동작한다', () => {
    renderLoginPage()

    const themeButton = screen.getByRole('button', {
      name: '밝은 화면으로',
    })
    fireEvent.click(themeButton)
    expect(useThemeStore.getState().mode).toBe('light')

    const passwordInput = screen.getByLabelText('비밀번호') as HTMLInputElement
    expect(passwordInput.type).toBe('password')

    fireEvent.click(screen.getByRole('button', { name: '비밀번호 보기' }))
    expect(passwordInput.type).toBe('text')
  })

  it('401 인증 실패 시 단추 위에 이유를 알리고 다시 적으면 사라진다', async () => {
    mockLogin.mockRejectedValueOnce({ status: 401 })
    renderLoginPage()

    fireEvent.change(screen.getByLabelText('아이디'), {
      target: { value: 'historian' },
    })
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: 'wrong-pass' },
    })
    fireEvent.click(screen.getByRole('button', { name: '로그인' }))

    expect(
      await screen.findByText(
        '아이디나 비밀번호가 맞지 않아요.',
      ),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: 'retry-pass' },
    })

    await waitFor(() => {
      expect(
        screen.queryByText(
          '아이디나 비밀번호가 맞지 않아요.',
        ),
      ).not.toBeInTheDocument()
    })
  })

  it('로그인 성공 시 토큰·세션 유지 모드를 반영한다', async () => {
    mockLogin.mockResolvedValueOnce({ accessToken: 'jwt-token-123' })
    renderLoginPage()

    fireEvent.change(screen.getByLabelText('아이디'), {
      target: { value: '  archivist  ' },
    })
    fireEvent.change(screen.getByLabelText('비밀번호'), {
      target: { value: 'secret-1234' },
    })
    fireEvent.click(screen.getByRole('button', { name: '로그인' }))

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        account: 'archivist',
        password: 'secret-1234',
      })
      expect(mockUpdateToken).toHaveBeenCalledWith('jwt-token-123')
      expect(mockSetPersistMode).toHaveBeenCalledWith(true)
      expect(mockSetSession).toHaveBeenCalledWith({
        token: 'jwt-token-123',
        username: 'archivist',
      })
    })
  })
})
