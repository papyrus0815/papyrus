import React, { useCallback, useEffect, useState } from 'react'

import { useForm } from 'react-hook-form'
import { FiEye, FiEyeOff } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { sessionApi } from '@/entities/session/session.api'
import {
  setSessionPersistMode,
  useSessionStore,
} from '@/entities/session/session.store'
import { nestiaApiService } from '@/shared/api/api.service'
import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { queryClient } from '@/shared/queryClient'
import { pathKeys } from '@/shared/router'
import type { MarkMood } from '@/shared/ui/papyrus-mark'
import { zodResolver } from '@hookform/resolvers/zod'

import * as S from './credential-login.styles'

const loginSchema = z.object({
  account: z
    .string()
    .min(1, '아이디를 적어 주세요.')
    .max(50, '아이디는 50자까지 쓸 수 있어요.'),
  password: z
    .string()
    .min(1, '비밀번호를 적어 주세요.')
    .max(100, '비밀번호는 100자까지 쓸 수 있어요.'),
  rememberMe: z.boolean().default(true),
})

type LoginFormData = z.infer<typeof loginSchema>

export interface CredentialLoginFormProps {
  onError?: (error: string) => void
  /** 입력하는 동안 로고의 표정 */
  onMoodChange?: (mood: MarkMood) => void
}

export const getLoginErrorMessage = (error: unknown): string => {
  const errObj = error as { status?: number; statusCode?: number; message?: string } | null
  const status = errObj?.status ?? errObj?.statusCode
  if (status) {
    switch (status) {
      case 401:
        return '아이디나 비밀번호가 맞지 않아요.'
      case 403:
        return '이 계정으로는 들어올 수 없어요.'
      case 429:
        return '여러 번 틀려서 잠시 쉬어야 해요. 조금 뒤에 다시 해 주세요.'
      default:
        return `서버가 제대로 대답하지 않아요. 잠시 뒤에 다시 해 주세요. (${status})`
    }
  }

  if (errObj?.message) {
    if (
      errObj.message.includes('Failed to fetch') ||
      errObj.message.includes('Network') ||
      errObj.message.includes('Failed to construct')
    ) {
      return '서버에 닿지 못했어요. 서버가 켜져 있는지 확인해 주세요.'
    }
  }

  return '들어가다가 걸려 넘어졌어요. 잠시 뒤에 다시 해 주세요.'
}

const CredentialLoginFormComponent = function ({
  onError,
  onMoodChange,
}: CredentialLoginFormProps) {
  const navigate = useNavigate()
  const setSession = useSessionStore((state) => state.setSession)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    clearErrors,
  } = useForm<LoginFormData>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(loginSchema) as any,
    defaultValues: {
      account: '',
      password: '',
      rememberMe: true,
    },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })

  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [typingPassword, setTypingPassword] = useState(false)

  const problem =
    submitError ??
    (errors.account && errors.password
      ? '아이디와 비밀번호를 적어 주세요.'
      : (errors.account ?? errors.password)?.message) ??
    null

  // 비밀번호를 치는 동안은 눈을 감고, 보이게 해 두면 같이 본다
  const mood: MarkMood = problem
    ? 'sorry'
    : typingPassword && !showPassword
      ? 'bye'
      : 'happy'
  useEffect(() => {
    onMoodChange?.(mood)
  }, [mood, onMoodChange])

  const handleCapsLockCheck = useCallback(
    (keyEvent: React.KeyboardEvent<HTMLInputElement>) => {
      if (typeof keyEvent.getModifierState === 'function') {
        setCapsLockOn(keyEvent.getModifierState('CapsLock'))
      }
    },
    [],
  )

  const onSubmit = async (formData: LoginFormData) => {
    clearErrors()
    setSubmitError(null)

    try {
      const { accessToken } = await sessionApi.login({
        account: formData.account.trim(),
        password: formData.password,
      })

      if (accessToken) {
        nestiaApiService.updateToken(accessToken)
        setSessionPersistMode(formData.rememberMe)
        // 같은 탭에서 계정을 바꾸면 이전 계정의 목록 캐시가 남아 그대로 보인다 — 새 세션은 빈 캐시로.
        queryClient.clear()
        setSession({ token: accessToken, username: formData.account.trim() })
        navigate(pathKeys.home(), { replace: true })
      } else {
        const missingTokenMsg =
          '서버가 들어갈 열쇠를 주지 않았어요. 잠시 뒤에 다시 해 주세요.'
        setSubmitError(missingTokenMsg)
        onError?.(missingTokenMsg)
      }
    } catch (caughtError: unknown) {
      const normalizedMessage = getLoginErrorMessage(caughtError)
      setSubmitError(normalizedMessage)
      onError?.(normalizedMessage)
    }
  }

  const togglePasswordVisibility = useCallback(() => {
    setShowPassword((prev) => !prev)
  }, [])

  const playClickSound = useClickSound()

  const accountRegister = register('account', {
    onChange: () => {
      if (submitError) setSubmitError(null)
    },
  })
  const passwordRegister = register('password', {
    onChange: () => {
      if (submitError) setSubmitError(null)
    },
  })

  return (
    <S.LoginForm onSubmit={handleSubmit(onSubmit)} noValidate>
      <S.Line $invalid={Boolean(submitError ?? errors.account)}>
        <S.Input
          {...accountRegister}
          aria-label="아이디"
          placeholder="아이디"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={Boolean(errors.account)}
          aria-describedby="login-notice"
          readOnly={isSubmitting}
          autoFocus
        />
      </S.Line>
      <S.Line $invalid={Boolean(submitError ?? errors.password)}>
        <S.Input
          {...passwordRegister}
          type={showPassword ? 'text' : 'password'}
          aria-label="비밀번호"
          placeholder="비밀번호"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          aria-describedby="login-notice"
          onKeyDown={handleCapsLockCheck}
          onKeyUp={handleCapsLockCheck}
          onFocus={() => setTypingPassword(true)}
          onBlur={(blurEvent) => {
            void passwordRegister.onBlur(blurEvent)
            setCapsLockOn(false)
            setTypingPassword(false)
          }}
          readOnly={isSubmitting}
        />
        <S.PasswordToggle
          type="button"
          onClick={togglePasswordVisibility}
          // 누를 때 입력칸이 초점을 잃지 않게
          onMouseDown={(mouseEvent) => mouseEvent.preventDefault()}
          aria-label={showPassword ? '비밀번호 가리기' : '비밀번호 보기'}
          title={showPassword ? '비밀번호 가리기' : '비밀번호 보기'}
        >
          {showPassword ? <FiEye size={19} /> : <FiEyeOff size={19} />}
        </S.PasswordToggle>
      </S.Line>

      <S.Notice id="login-notice">
        {problem ? (
          <span role="alert">{problem}</span>
        ) : capsLockOn ? (
          <span role="status">Caps Lock이 켜져 있어요.</span>
        ) : null}
      </S.Notice>

      <S.SubmitButton
        type="submit"
        disabled={isSubmitting}
        onClick={playClickSound}
      >
        {isSubmitting ? <S.Spinner aria-hidden="true" /> : null}
        {isSubmitting ? '문을 여는 중' : '로그인'}
      </S.SubmitButton>

      <S.Stay>
        <input
          type="checkbox"
          {...register('rememberMe')}
          disabled={isSubmitting}
        />
        로그인 유지
        <span>함께 쓰는 컴퓨터라면 꺼 두세요</span>
      </S.Stay>
    </S.LoginForm>
  )
}

export const CredentialLoginForm = React.memo(CredentialLoginFormComponent)

export default CredentialLoginForm
