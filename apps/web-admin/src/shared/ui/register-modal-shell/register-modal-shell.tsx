/**
 * 등록 폼 모달의 공용 셸 — 배경/블러/그림자 톤이 정해진 정제 스타일.
 * 공용 @/shared/ui/modal(glass 16px)과 구분 — 22px radius·맥시멈 그림자 톤다운.
 *
 * 사용처: 인물·군주·정당·내각·관직·역대수반 등 등록 모달이 외곽 통일을 위해 import.
 * (export 심볼명에 'PersonRegisterModal*' 접두가 남아 있는 건 legacy — 의미는 "등록 모달 공용".)
 */
import React from 'react'

import { motion } from 'framer-motion'
import styled from 'styled-components'

import { glassCardMixin } from '@/shared/styles/mixins'
import { Z_INDEX } from '@/shared/styles/z-index'

export const PersonRegisterModalOverlay = styled(motion.div)<{
  /**
   * 박스가 ≤768px에서 화면을 꽉 채울 때는 오버레이 padding도 0이어야 한다.
   * flex 컨테이너의 padding이 남아 있으면 `width: 100vw`를 줘도 flex 아이템이
   * 콘텐츠 박스(=뷰포트 − padding×2)로 줄어든다. 실측: 390 뷰포트에서 342px로 눌려
   * **같은 폼의 페이지 판(390)보다 오히려 좁아졌다.**
   */
  $fullBleedOnMobile?: boolean
}>`
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  z-index: ${Z_INDEX.MODAL_OVERLAY};

  ${({ $fullBleedOnMobile }) =>
    $fullBleedOnMobile
      ? `
    @media (max-width: 768px) {
      padding: 0;
    }
  `
      : ''}
`

/**
 * 큰 작업 창(사건 등록·인물 등록) 크기 — 두 모달이 같은 값을 쓴다. 따로 적어 두었더니 사건 1480/1200px·92vh,
 * 인물 1440/1040px·90vh로 어긋나, 사건 등록 안에서 인물 등록을 열 때마다 상자가 줄었다 늘었다.
 */
export const WORKSPACE_REGISTER_MODAL_SIZE = {
  /** 2단 분할 */
  splitWidth: 'min(1480px, 96vw)',
  /** 1단 보기 */
  singleWidth: 'min(1200px, 96vw)',
  height: '92vh',
} as const

export const PersonRegisterModalBox = styled(motion.div)<{
  /** 기본: min(960px, 96vw) — 좁은 폼은 min(520px, 96vw) 등 */
  $maxWidth?: string
  /** 기본 560px — 짧은 폼은 auto */
  $minHeight?: string
  /**
   * 지정 시 `height: min(값, 최대 높이)` 로 바깥 박스 높이 고정(탭 전환 등).
   * 콘텐츠는 `PersonRegisterModalFormScroll` 안에서만 스크롤.
   */
  $height?: string
  /** 최대 높이 — 기본 90vh. 큰 작업 창은 WORKSPACE_REGISTER_MODAL_SIZE.height */
  $maxHeight?: string
  /**
   * ≤768px에서 화면을 꽉 채운다(opt-in).
   *
   * 기본값(`min(960px,96vw)` + `max-height:90vh` + 오버레이 padding 24px)은 390×844에서
   * 본문 세로가 약 630px밖에 안 남아 **같은 폼의 페이지 판(716px)보다 좁아진다**.
   * 긴 폼을 모바일에서 다룰 모달은 이 옵션을 켜서 페이지보다 넓은 지면을 확보한다.
   * `dvh`를 쓰는 이유 — 모바일 주소창 높이만큼 하단 푸터가 잘리기 때문.
   */
  $fullBleedOnMobile?: boolean
}>`
  ${({ theme }) => glassCardMixin(theme)}
  width: ${({ $maxWidth }) => $maxWidth ?? 'min(960px, 96vw)'};
  max-height: ${({ $maxHeight }) => $maxHeight ?? '90vh'};
  ${({ $height, $minHeight, $maxHeight }) =>
    $height
      ? `
    height: min(${$height}, ${$maxHeight ?? '90vh'});
    min-height: min(${$height}, ${$maxHeight ?? '90vh'});
  `
      : `
    min-height: ${$minHeight ?? '560px'};
  `}
  border-radius: 16px;
  z-index: ${Z_INDEX.MODAL_CONTENT};
  display: flex;
  flex-direction: column;
  overflow: hidden;

  /*
   * 안에서 다른 등록 폼을 열었을 때(RegisterModal의 nestChildRegisterModals) — 자기 내용은 자리만
   * 지키고(스크롤·입력값 유지) 가린다. visibility라 레이아웃이 그대로 남아 돌아오면 보던 자리다.
   * 속성은 RegisterModal이 DOM에 직접 단다(닫히는 순간 포커스 복원보다 먼저 풀려야 해서).
   */
  &[data-nested-open='true'] > *:not([data-register-modal-slot]) {
    visibility: hidden;
  }

  ${({ $fullBleedOnMobile }) =>
    $fullBleedOnMobile
      ? `
    @media (max-width: 768px) {
      width: 100vw;
      height: 100dvh;
      min-height: 100dvh;
      max-height: none;
      border-radius: 0;
      border: none;
    }
  `
      : ''}
`

/*
 * 헤더·제목·닫기는 공용 <Modal>과 같은 치수로 맞춘다 — 상세의 등록 모달이 두 토대(Modal·RegisterModal)에
 * 나뉘어 있어 제목이 18/700과 16/600, 닫기가 32와 28px로 모달마다 달랐다(당원 소속·인간관계 vs 수상·경력).
 */
export const PersonRegisterModalHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 24px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`

export const PersonRegisterModalTitle = styled.h2`
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: -0.02em;
`

export const PersonRegisterModalCloseBtn = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: background 0.2s, color 0.2s;

  &:hover {
    background: ${({ theme }) => theme.colors.background.tertiary};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  svg {
    width: 18px;
    height: 18px;
  }
`

/** 안쪽 등록 폼을 그려 넣는 자리 — 바깥 등록 모달 박스를 꽉 덮는다. 비어 있으면 자리도 없다. */
export const RegisterModalNestedSlot = styled.div`
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;

  &:empty {
    display: none;
  }

  > * {
    pointer-events: auto;
  }
`

/** 안쪽 등록 폼 머리의 '← 바깥 폼으로' — 닫기(X) 대신. 닫으면 바깥 폼이 작성하던 그대로 돌아온다. */
export const RegisterModalNestedHeaderLead = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`

export const RegisterModalNestedBackBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  height: 30px;
  padding: 0 11px 0 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s, color 0.2s;

  &:hover {
    background: ${({ theme }) => theme.colors.background.tertiary};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  svg {
    width: 15px;
    height: 15px;
  }
`

const PersonRegisterModalFormScrollBase = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 28px 32px;

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.border.default};
    border-radius: 2px;
  }

  @media (max-width: 768px) {
    padding: 20px 16px;
  }
`

export const PersonRegisterModalFormScroll = React.forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<'div'>
>((props, ref) => (
  <PersonRegisterModalFormScrollBase ref={ref} {...props} />
))

/** 스크롤 밖 하단 고정 — `PersonRegisterModalBox` flex 열에서 `FormScroll` 아래 */
export const PersonRegisterModalStickyFooter = styled.div`
  flex-shrink: 0;
  padding: 14px 28px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.015)' : '#fafbfc'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  @media (max-width: 768px) {
    padding: 12px 16px;
  }
`

export const PersonRegisterModalFormDesc = styled.p`
  margin: 0 0 16px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
`

export const PersonRegisterModalField = styled.div`
  margin-bottom: 18px;
`

export const PersonRegisterModalLabel = styled.label`
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: 6px;
`

export const PersonRegisterModalFormActions = styled.div`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const PersonRegisterModalPrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 18px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: #fff;
  background: ${({ theme }) => theme.colors.primary};
  border: 1px solid transparent;
  border-radius: 8px;
  box-shadow: 0 1px 2px rgba(79, 70, 229, 0.25);
  cursor: pointer;
  transition: background 0.15s ease, opacity 0.15s ease, box-shadow 0.15s ease;
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }
  &:disabled {
    opacity: 0.45;
    box-shadow: none;
    cursor: not-allowed;
  }
`

export const PersonRegisterModalCancelBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 15px;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 8px;
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark' ? 'none' : '0 1px 2px rgba(15, 23, 42, 0.04)'};
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : '#f8fafc'};
  }
  &:disabled {
    opacity: 0.45;
    box-shadow: none;
    cursor: not-allowed;
  }
`

/** person-register-modal Input과 동일한 테두리·반경 (textarea) — 정제 톤 */
export const PersonRegisterModalTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  font-size: 14px;
  line-height: 1.6;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#f9fafb'};
  color: ${({ theme }) => theme.colors.text.primary};
  resize: vertical;
  min-height: 80px;
  font-family: inherit;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
  &:focus {
    outline: none;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#fff'};
    border-color: ${({ theme }) => theme.colors.primary};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`
