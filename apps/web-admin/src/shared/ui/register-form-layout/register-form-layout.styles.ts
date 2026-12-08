/**
 * 역대 수반 기본정보/업적 폼과 인물 등록 폼 공용 레이아웃 스타일
 * - FormCardWrapper, FormHeader, 탭(TabNavigation/TabButton), FormRows, FieldRow 등
 * - 두 폼이 동일한 디자인을 쓰도록 공용으로 분리
 */
import styled from 'styled-components'

import { glassOrSolidMixin } from '@/shared/styles/mixins'
import { PillTabButton, PillTabNav } from '@/shared/ui/tab/tab.styles'

export const BORDER_COLOR = '#e5e5e5'
export const FOCUS_COLOR = '#171717'
export const TEXT_PRIMARY = '#171717'
export const TEXT_SECONDARY = '#666666'
export const TEXT_MUTED = '#737373'

export const FormCardWrapper = styled.div`
  background: ${({ theme }) => theme.colors.background.primary};
  border-radius: 0;
  box-shadow: none;
  border: none;
  overflow: visible;
  padding: 0;
  min-height: 100%;
  display: flex;
  flex-direction: column;
`

export const FormHeader = styled.div`
  position: sticky;
  top: 0;
  z-index: 12;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  padding: 6px clamp(16px, 4vw, 40px);
  background: ${({ theme }) => theme.colors.background.primary};
  border-bottom: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  flex-wrap: wrap;
`

export const FormHeaderTitle = styled.h2`
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.015em;
  flex: 1;
  min-width: 0;
`

export const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  transition:
    color 0.14s ease,
    background 0.14s ease,
    border-color 0.14s ease;
  order: 0;
  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f4f4f4')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  svg {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
  }
`

export const SubmitButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
  box-shadow: none;
  &:hover:not(:disabled) {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#dcdcdc' : '#2c2c2c')};
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

/** @alias PillTabNav — 폼 레이아웃용 탭 컨테이너 */
export const TabNavigation = PillTabNav

/** @alias PillTabButton — 폼 레이아웃용 탭 버튼 */
export const TabButton = PillTabButton

export const FormSectionInner = styled.div`
  padding: 28px 0px 32px;
  display: flex;
  flex-direction: column;
  gap: 0;
`

export const FormRows = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0;

  /* 맨 아래 필드 줄은 하단 구분선 없음 */
  & > *:last-child {
    border-bottom: none;
  }
`

export const FieldRow = styled.div`
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  align-items: start;
  padding: 20px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    padding: 20px 0;
  }
`

export const FieldLabel = styled.label`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  padding-top: 10px;
  @media (max-width: 768px) {
    padding-top: 0;
  }
`

export const FieldControl = styled.div<{ $variant?: 'person' | 'datePair' }>`
  min-width: 0;
  max-width: ${(p) =>
    p.$variant === 'person'
      ? '360px'
      : p.$variant === 'datePair'
        ? '480px'
        : '360px'};
`

export const DateFieldsRow = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 10px 12px;
  max-width: 480px;
  & > button {
    max-width: 100%;
  }
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
`

export const DateFieldBtn = styled.button<{ $hasValue?: boolean }>`
  width: 100%;
  max-width: 380px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  font-size: 14px;
  color: ${({ $hasValue, theme }) =>
    $hasValue ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#202020' : '#fafafa'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    border-color: ${FOCUS_COLOR};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  span {
    flex: 1;
  }
  > svg:first-child {
    color: ${({ theme }) => theme.colors.text.tertiary};
    flex-shrink: 0;
  }
  > svg:last-child {
    color: ${({ theme }) => theme.colors.text.tertiary};
    flex-shrink: 0;
  }
`

export const FieldHint = styled.span`
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.4;
`

/** 이름 표시 순서 컨트롤 — 이름 입력 아래 보조 줄. 작은 라벨 + 세그먼트. */
export const NameOrderControl = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
`

export const NameOrderLabel = styled.label`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/**
 * 필수 마커 — 라벨 옆에 작은 dot. 라벨이 있다면 시각적으로 균형, 안 보면 그냥 배경.
 * 텍스트("*"·"필수")는 스크린리더 전용으로 sr-only.
 */
export const Required = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 5px;
  height: 5px;
  margin-left: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.alert.danger.fg};
  vertical-align: 0.18em;
  /* sr-only 텍스트 — "*" 또는 "필수" — 화면엔 dot만 */
  font-size: 0;
  color: transparent;
  overflow: hidden;
`

/** 공용 Input — FormInput 컴포넌트 직접 re-export */
export { FormInput as Input } from '@/shared/ui/form-input/form-input'

export const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  input[type='checkbox'] {
    width: 16px;
    height: 16px;
    accent-color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    cursor: pointer;
  }
  label {
    font-size: 14px;
    color: ${({ theme }) => theme.colors.text.primary};
    cursor: pointer;
    user-select: none;
  }
`

// ---------------------------------------------------------------------------
// 공용 폼 필드 컴포넌트 — 현대국가/역사국가/인물/사건 폼에서 공통 사용
// ---------------------------------------------------------------------------

/** 공용 Textarea — FormTextarea 컴포넌트 직접 re-export */
export { FormTextarea as Textarea } from '@/shared/ui/form-input/form-input'

/** 선택 버튼 (값 선택 트리거) */
export const SelectBtn = styled.button<{
  $hasValue?: boolean
  $error?: boolean
}>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  max-width: 380px;
  padding: 9px 12px;
  font-size: 14px;
  color: ${({ $hasValue, theme }) =>
    $hasValue ? theme.colors.text.primary : theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#202020' : '#fafafa'};
  border: 1px solid
    ${({ $error, theme }) =>
      $error
        ? theme.colors.alert.danger.fg
        : theme.mode === 'dark'
          ? '#2c2c2c'
          : '#e0e0e0'};
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  outline: none;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;
  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  svg {
    flex-shrink: 0;
    opacity: 0.6;
  }
  &:hover {
    border-color: ${({ $error, theme }) =>
      $error ? theme.colors.alert.danger.fg : theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
    svg {
      opacity: 1;
    }
  }
  &:focus-visible {
    border-color: ${FOCUS_COLOR};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
  }
`

/** 에러 메시지 */
export const ErrorMessage = styled.span`
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: #ea4335;
`

/** 썸네일 원형 업로드 영역 */
export const ThumbnailCircle = styled.label<{ $hasImage?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  overflow: hidden;
  background: ${({ $hasImage, theme }) =>
    $hasImage
      ? theme.mode === 'dark'
        ? '#202020'
        : '#ffffff'
      : theme.mode === 'dark'
        ? '#1f1f1f'
        : '#fafafa'};
  border: 1px ${({ $hasImage }) => ($hasImage ? 'solid' : 'dashed')}
    ${({ $hasImage, theme }) =>
      $hasImage
        ? theme.colors.border.default
        : theme.mode === 'dark'
          ? '#3a3a3a'
          : '#d4d4d4'};
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color 0.16s ease,
    background 0.16s ease;
  box-shadow: none;
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  svg {
    color: ${({ theme }) => theme.colors.text.secondary};
    width: 32px;
    height: 32px;
  }
  &:hover {
    border-color: ${({ theme }) => (theme.mode === 'dark' ? '#737373' : '#737373')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
    box-shadow: none;
  }
`

/** 썸네일 힌트 텍스트 */
export const ThumbnailHint = styled.p`
  margin: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.4;
`
