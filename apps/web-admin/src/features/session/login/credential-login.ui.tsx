import React, { useCallback, useState } from 'react'

import { useForm } from 'react-hook-form'
import {
  FiAlertCircle,
  FiArrowRight,
  FiCheck,
  FiEye,
  FiEyeOff,
  FiLock,
  FiUser,
  FiX,
} from 'react-icons/fi'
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
import { zodResolver } from '@hookform/resolvers/zod'

import * as S from './credential-login.styles'

const loginSchema = z.object({
  account: z
    .string()
    .min(1, '아이디를 입력해 주세요.')
    .max(50, '아이디는 50자를 초과할 수 없습니다.'),
  password: z
    .string()
    .min(1, '비밀번호를 입력해 주세요.')
    .max(100, '비밀번호는 100자를 초과할 수 없습니다.'),
  rememberMe: z.boolean().default(true),
})

type LoginFormData = z.infer<typeof loginSchema>

export interface CredentialLoginFormProps {
  onError?: (error: string) => void
}

export const getLoginErrorMessage = (error: unknown): string => {
  const errObj = error as { status?: number; statusCode?: number; message?: string } | null
  const status = errObj?.status ?? errObj?.statusCode
  if (status) {
    switch (status) {
      case 401:
        return '아이디 또는 비밀번호가 일치하지 않습니다. 입력 정보를 다시 확인해 주세요.'
      case 403:
        return '이 워크스페이스에 접근할 권한이 없는 계정입니다.'
      case 404:
        return '인증 서버 경로를 찾을 수 없습니다. 잠시 후 다시 시도해 주세요.'
      case 429:
        return '로그인 시도가 너무 많습니다. 잠시 기다린 뒤 다시 시도해 주세요.'
      case 500:
      case 502:
      case 503:
      case 504:
        return '인증 서버 응답에 일시적인 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.'
      default:
        return '로그인 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.'
    }
  }

  if (errObj?.message) {
    if (
      errObj.message.includes('Failed to fetch') ||
      errObj.message.includes('Network') ||
      errObj.message.includes('Failed to construct')
    ) {
      return '서버에 연결할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.'
    }
  }

  return '로그인 처리 중 알 수 없는 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
}

const CredentialLoginFormComponent = function ({
  onError,
}: CredentialLoginFormProps) {
  const navigate = useNavigate()
  const setSession = useSessionStore((state) => state.setSession)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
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

  const watchedAccount = watch('account')
  const watchedPassword = watch('password')
  const watchedRememberMe = watch('rememberMe')
  const hasFilledCredentials =
    Boolean(watchedAccount?.trim()) && Boolean(watchedPassword?.length)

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
          '인증 토큰을 발급받지 못했습니다. 잠시 후 다시 시도해 주세요.'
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
    <S.LoginFormWrapper>
      <S.LoginForm
        onSubmit={handleSubmit(onSubmit)}
        $hasError={Boolean(submitError)}
        $isLoading={isSubmitting}
        noValidate
      >
        {submitError && (
          <S.ErrorAlert role="alert">
            <S.ErrorIcon aria-hidden="true">
              <FiAlertCircle size={15} />
            </S.ErrorIcon>
            <S.ErrorMessage>{submitError}</S.ErrorMessage>
            <S.ErrorDismissButton
              type="button"
              onClick={() => setSubmitError(null)}
              aria-label="오류 안내 닫기"
            >
              <FiX size={14} />
            </S.ErrorDismissButton>
          </S.ErrorAlert>
        )}

        <S.InputGroup>
          <S.InputField>
            <S.LabelRow>
              <S.InputLabel htmlFor="login-account">아이디</S.InputLabel>
            </S.LabelRow>
            <S.InputWrapper
              $hasValue={Boolean(watchedAccount?.length)}
              $invalid={Boolean(errors.account)}
            >
              <S.InputIcon aria-hidden="true">
                <FiUser size={15} />
              </S.InputIcon>
              <S.Input
                id="login-account"
                {...accountRegister}
                placeholder="계정 아이디 입력"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(errors.account)}
                aria-describedby={
                  errors.account ? 'login-account-error' : undefined
                }
                disabled={isSubmitting}
                autoFocus
              />
            </S.InputWrapper>
            {errors.account && (
              <S.FieldErrorText id="login-account-error" role="alert">
                {errors.account.message}
              </S.FieldErrorText>
            )}
          </S.InputField>

          <S.InputField>
            <S.LabelRow>
              <S.InputLabel htmlFor="login-password">비밀번호</S.InputLabel>
              {capsLockOn && (
                <S.CapsLockBadge role="status">Caps Lock 켜짐</S.CapsLockBadge>
              )}
            </S.LabelRow>
            <S.InputWrapper
              $hasValue={Boolean(watchedPassword?.length)}
              $invalid={Boolean(errors.password)}
            >
              <S.InputIcon aria-hidden="true">
                <FiLock size={15} />
              </S.InputIcon>
              <S.Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                {...passwordRegister}
                placeholder="비밀번호 입력"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'login-password-error' : undefined
                }
                onKeyDown={handleCapsLockCheck}
                onKeyUp={handleCapsLockCheck}
                onBlur={(blurEvent) => {
                  passwordRegister.onBlur(blurEvent)
                  setCapsLockOn(false)
                }}
                disabled={isSubmitting}
              />
              <S.PasswordToggle
                type="button"
                onClick={togglePasswordVisibility}
                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                title={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                disabled={isSubmitting}
              >
                {showPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
              </S.PasswordToggle>
            </S.InputWrapper>
            {errors.password && (
              <S.FieldErrorText id="login-password-error" role="alert">
                {errors.password.message}
              </S.FieldErrorText>
            )}
          </S.InputField>
        </S.InputGroup>

        <S.FormOptions>
          <S.CheckboxLabel htmlFor="remember-me">
            <S.HiddenCheckbox
              type="checkbox"
              id="remember-me"
              {...register('rememberMe')}
              disabled={isSubmitting}
            />
            <S.CustomCheckboxBox $checked={Boolean(watchedRememberMe)} aria-hidden="true">
              {watchedRememberMe && <FiCheck size={11} strokeWidth={3} />}
            </S.CustomCheckboxBox>
            <S.CheckboxTextGroup>
              <S.CheckboxTitle>로그인 상태 유지</S.CheckboxTitle>
              <S.CheckboxHint>공용 기기에서는 해제를 권장합니다</S.CheckboxHint>
            </S.CheckboxTextGroup>
          </S.CheckboxLabel>
        </S.FormOptions>

        <S.SubmitButton
          type="submit"
          disabled={isSubmitting}
          $isReady={hasFilledCredentials}
          $isLoading={isSubmitting}
          onClick={playClickSound}
        >
          <S.ButtonContent>
            {isSubmitting ? (
              <>
                <S.LoadingSpinner aria-hidden="true" />
                <span>로그인 중…</span>
              </>
            ) : (
              <>
                <span>워크스페이스 입장</span>
                <FiArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </S.ButtonContent>
        </S.SubmitButton>
      </S.LoginForm>
    </S.LoginFormWrapper>
  )
}

export const CredentialLoginForm = React.memo(CredentialLoginFormComponent)

export default CredentialLoginForm
