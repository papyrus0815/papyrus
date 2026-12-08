import styled, { keyframes, css } from 'styled-components'

import { Z_INDEX } from '@/shared/styles/z-index'

// --- 액센트 토큰 ---
// 전면 레드 대신 "복구 가능" 톤의 앰버를 단일 액센트로 사용.
// 표면은 뉴트럴 글래스, 액센트는 상태/주요 액션에만 한정한다.
const ACCENT = '#f59e0b' // amber-500
const ACCENT_STRONG = '#d97706' // amber-600
const ACCENT_GLOW = 'rgba(245, 158, 11, 0.28)'

// --- 키프레임 애니메이션 ---
const slideUp = keyframes`
  from {
    opacity: 0;
    transform: translateY(40px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const float = keyframes`
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
`

const pulse = keyframes`
  0%, 100% { 
    transform: scale(1);
    opacity: 1;
  }
  50% { 
    transform: scale(1.05);
    opacity: 0.8;
  }
`

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`

const slideDown = keyframes`
  from {
    opacity: 0;
    transform: translateY(-20px);
    max-height: 0;
  }
  to {
    opacity: 1;
    transform: translateY(0);
    max-height: 500px;
  }
`

// --- 메인 컴포넌트 ---
export const Wrapper = styled.div.attrs({ role: 'alert' })<{
  $isVisible: boolean
}>`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.LOADING_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
  /* 카드가 뷰포트보다 길어도(예: dev 스택트레이스) 잘리지 않고 스크롤되도록 */
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 24px;
  background: #141414;

  opacity: ${({ $isVisible }) => ($isVisible ? 1 : 0)};
  transition: opacity 0.25s ease;

  /* 전정기관 장애 사용자 배려 — 무한 애니메이션·전환 정지 */
  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &,
    & * {
      animation: none !important;
      transition-duration: 0.01ms !important;
    }
  }
`

export const FloatingElements = styled.div`
  display: none;
`

export const ErrorCard = styled.div<{ $isVisible: boolean }>`
  position: relative;
  margin: auto;
  max-width: 580px;
  width: 100%;
  background: #1c1c1c;
  border: 1px solid #2c2c2c;
  border-radius: 8px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
  overflow: hidden;
  padding: 2.25rem 2rem;

  transform: ${({ $isVisible }) =>
    $isVisible ? 'translateY(0)' : 'translateY(12px)'};
  opacity: ${({ $isVisible }) => ($isVisible ? 1 : 0)};
  transition: transform 0.25s ease, opacity 0.25s ease;

  @media (max-width: 768px) {
    padding: 1.75rem 1.25rem;
    max-width: 92%;
  }
`

export const IllustrationContainer = styled.div`
  display: flex;
  justify-content: center;
  margin-bottom: 2rem;
`

export const ErrorIllustration = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
`

export const Robot = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
`

export const RobotHead = styled.div`
  width: 64px;
  height: 64px;
  background: #242424;
  border: 1px solid #333333;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 6px;
`

export const RobotEye = styled.div<{ $isBlinking?: boolean; $delay?: number }>`
  width: 10px;
  height: 10px;
  background: rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  ${({ $isBlinking, $delay = 0 }) =>
    $isBlinking &&
    css`
      animation: ${pulse} 2s ease-in-out infinite;
      animation-delay: ${$delay}s;
    `}
`

export const RobotMouth = styled.div`
  width: 24px;
  height: 12px;
  background: rgba(255, 255, 255, 0.6);
  border-radius: 0 0 12px 12px;
`

export const HeartIcon = styled.div`
  width: 30px;
  height: 30px;
  color: ${ACCENT};
  animation: ${pulse} 2s ease-in-out infinite;
  filter: drop-shadow(0 4px 8px ${ACCENT_GLOW});
`

export const ContentContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 24px;
`

export const MainContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  align-items: center;
  text-align: center;
`

export const StatusBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.32);
  color: #fcd34d;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 650;
  width: fit-content;
  letter-spacing: 0.02em;
  text-transform: uppercase;
`

export const StatusDot = styled.div`
  width: 6px;
  height: 6px;
  background: #f59e0b;
  border-radius: 50%;
`

export const Title = styled.h1`
  font-size: 28px;
  font-weight: 700;
  color: #f9fafb;
  margin: 0;
  line-height: 1.2;
  letter-spacing: -0.5px;

  @media (max-width: 768px) {
    font-size: 24px;
  }
`

export const Subtitle = styled.p`
  font-size: 15px;
  color: #d1d5db;
  line-height: 1.6;
  margin: 0;
  max-width: 400px;
`

export const ActionButtons = styled.div`
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 8px;
`

export const ActionButton = styled.button<{
  $variant: 'primary' | 'secondary'
}>`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 18px;
  border-radius: 6px;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
  position: relative;
  overflow: hidden;

  ${({ $variant }) =>
    $variant === 'primary'
      ? css`
          border: 1px solid transparent;
          background: #f0f0f0;
          color: #141414;

          &:hover {
            background: #dcdcdc;
          }
        `
      : css`
          background: transparent;
          color: #e5e5e5;
          border: 1px solid #333333;

          &:hover {
            background: rgba(255, 255, 255, 0.06);
            border-color: #444444;
          }
        `}

  /* 키보드 포커스 가시화 — 에러 화면은 키보드 의존도가 높음 */
  &:focus-visible {
    outline: 2px solid #f0f0f0;
    outline-offset: 2px;
  }
`

export const ButtonIcon = styled.div`
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;

  svg {
    width: 100%;
    height: 100%;
  }
`

export const SidePanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 8px;
`

export const HelpSection = styled.div`
  background: #171717;
  border-radius: 6px;
  padding: 16px;
  border: 1px solid #2a2a2a;
`

export const HelpTitle = styled.h3`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: #f9fafb;
  margin: 0 0 16px 0;
  letter-spacing: 0.3px;
`

/** 타이틀 앞 인라인 아이콘 슬롯 (전구/터미널) */
export const TitleIcon = styled.span`
  display: inline-flex;
  width: 16px;
  height: 16px;
  color: ${ACCENT};
  flex-shrink: 0;
`

export const HelpList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const HelpItem = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: #d1d5db;
  line-height: 1.5;
`

export const HelpIcon = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: ${ACCENT};
  flex-shrink: 0;
`

export const ErrorInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const ErrorBadge = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.28);
  border-radius: 6px;
  color: #fcd34d;
  font-size: 13px;
  font-weight: 600;
`

export const ErrorIcon = styled.span`
  display: inline-flex;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
`

export const DetailsToggle = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px 14px;
  background: #171717;
  border: 1px solid #2c2c2c;
  border-radius: 6px;
  color: #d1d5db;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: #222222;
    border-color: #3a3a3a;
  }

  &:focus-visible {
    outline: 2px solid #f0f0f0;
    outline-offset: 2px;
  }
`

export const ChevronIcon = styled.div<{ $isOpen: boolean }>`
  width: 16px;
  height: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.2s ease;
  transform: ${({ $isOpen }) => ($isOpen ? 'rotate(180deg)' : 'rotate(0deg)')};

  svg {
    width: 100%;
    height: 100%;
  }
`

export const DevDetails = styled.div<{ $isOpen: boolean }>`
  margin-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  padding-top: 20px;
  animation: ${({ $isOpen }) => ($isOpen ? slideDown : 'none')} 0.3s ease;
  overflow: hidden;
`

export const DevHeader = styled.div`
  margin-bottom: 16px;
`

export const DevTitle = styled.h3`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: #f9fafb;
  margin: 0;
  letter-spacing: 0.3px;
`

export const DevContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const ErrorMessage = styled.div`
  padding: 12px 14px;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 6px;
  color: #fca5a5;
  font-weight: 600;
  font-size: 13px;
  line-height: 1.5;
  word-break: break-word;
`

export const StackTrace = styled.pre`
  background: #141414;
  color: #e5e5e5;
  padding: 14px;
  border-radius: 6px;
  font-size: 11px;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
  white-space: pre-wrap;
  word-break: break-all;
  line-height: 1.6;
  max-height: 300px;
  overflow-y: auto;
  border: 1px solid #2a2a2a;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.05);
    border-radius: 3px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.2);
    border-radius: 3px;

    &:hover {
      background: rgba(255, 255, 255, 0.3);
    }
  }
`
