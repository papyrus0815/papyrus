/**
 * 등록 모달 크롬(헤더 섹션 이동 · 푸터 상태줄) — 사건 등록 모달에서 다듬어진 조각을 공용으로.
 *
 * 사건 등록 모달(`widgets/event-form/ui/event-register-modal.tsx`)이 원본이고, 재임·재위 등록
 * 패널이 두 번째 소비자다. 사건 모달은 아직 자기 파일 안의 로컬 사본을 쓴다 — 옮길 때 값은
 * 그대로라 픽셀 변화가 없다.
 *
 * - 헤더: 섹션 이동 알약(`SectionJumpNav`) + 초기화(`HeaderResetBtn`)
 * - 푸터 좌측: 빠진 필수 칸으로 **이동하는** 버튼(`FooterJumpButton`) 또는 준비 완료 + 단축키
 * - `useModalSubmitShortcut`: ⌘/Ctrl+Enter 저장, ⇧ 추가 시 '등록 후 계속'
 */
import { useEffect, type RefObject } from 'react'

import styled from 'styled-components'

import { PersonRegisterModalPrimaryBtn } from './register-modal-shell'

export const HeaderActionsBar = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  margin-right: 4px;
  min-width: 0;

  @media (max-width: 768px) {
    gap: 6px;
    margin-right: 2px;
  }
`

export const SectionJumpNav = styled.nav`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#161616' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};

  @media (max-width: 768px) {
    display: none;
  }
`

export const SectionJumpBtn = styled.button<{ $active?: boolean }>`
  height: 24px;
  padding: 0 9px;
  border: none;
  border-radius: 4px;
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? '#262626' : '#ffffff') : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? '#262626'
          : '#ffffff'
        : theme.colors.hover};
    outline: none;
  }
`

export const HeaderResetBtn = styled.button`
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;

  @media (max-width: 768px) {
    display: none;
  }

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(239, 68, 68, 0.28)'};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2')};
    outline: none;
  }
`

/**
 * 헤더 '2단 분할 / 1단 보기' 전환 — 사건 등록 모달의 같은 버튼(값 동일).
 * 1180px 미만에선 분할이 의미 없어 숨긴다(모달이 한 열로 떨어진다).
 */
export const LayoutModeToggleBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  /* 테 없는 알약 — 켜짐은 옅은 면, 꺼짐은 글자만 */
  border-radius: 999px;
  border: none;
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'
      : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;

  @media (max-width: 1180px) {
    display: none;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.075)'};
  }
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

export const FooterHint = styled.div<{ $warning?: boolean }>`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  margin: 0;
  font-size: 12px;
  font-weight: ${({ $warning }) => ($warning ? 600 : 400)};
  line-height: 1.4;
  color: ${({ $warning, theme }) =>
    $warning ? theme.colors.text.secondary : theme.colors.text.tertiary};

  @media (max-width: 768px) {
    display: none;
  }
`

export const FooterJumpButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.075)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

export const FooterJumpArrow = styled.span`
  font-size: 11.5px;
  opacity: 0.85;
`

export const FooterMissingCount = styled.span`
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : '#e5e5e5'};
`

export const FooterReadyGroup = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`

export const FooterReadyBadge = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const FooterShortcutItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FooterKbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 19px;
  padding: 0 5px;
  border-radius: 5px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
`

export const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  margin-left: auto;
`

/**
 * ⌘/Ctrl + Enter 저장, ⌘/Ctrl + Shift + Enter '등록 후 계속'.
 *
 * 이 모달 위에 다른 모달(국가 선택·달력·사건 선택)이 떠 있으면 무시한다 — 그 창의 Enter가
 * 뒤의 폼을 저장해 버리면 안 된다. 판정은 사건 등록 모달과 같다: 이벤트 대상이 우리 스크롤
 * 컨테이너를 품지 않은 다이얼로그 안이거나, aria-modal 다이얼로그가 둘 이상이면 건너뛴다.
 */
export function useModalSubmitShortcut({
  enabled,
  scrollContainerRef,
  onSubmit,
}: {
  enabled: boolean
  scrollContainerRef: RefObject<HTMLElement | null>
  onSubmit: (options: { continueAfterSave: boolean }) => void
}): void {
  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'Enter') return
      if (event.defaultPrevented) return
      const targetElement = event.target instanceof Element ? event.target : null
      const closestDialog = targetElement?.closest('[role="dialog"]')
      if (
        closestDialog &&
        scrollContainerRef.current &&
        !closestDialog.contains(scrollContainerRef.current)
      ) {
        return
      }
      if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return
      event.preventDefault()
      onSubmit({ continueAfterSave: event.shiftKey })
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, scrollContainerRef, onSubmit])
}

// ─── 조립품 — 위 부품을 사건 등록 모달과 같은 모양으로 묶은 것(선거·정당 등록 모달) ─────────

/** 섹션 이동 알약 안의 배지 — 사건 모달 SectionJumpBadge('✓' = 필수 완료, 숫자 = 채운 칸) */
export const SectionJumpBadge = styled.span<{ $done?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  background: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.2)'
        : 'rgba(16, 185, 129, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : '#e5e5e5'};
  color: ${({ $done, theme }) =>
    $done ? (theme.mode === 'dark' ? '#6ee7b7' : '#047857') : theme.colors.text.primary};
`

const BadgedSectionJumpBtn = styled(SectionJumpBtn)`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

export interface RegisterSectionLink {
  id: string
  label: string
  /** '✓'(필수 완료) · 숫자(채운 칸 수) · null(표시 없음) */
  badge?: string | null
}

export function RegisterSectionJumpNav({
  sections,
  activeId,
  onJump,
  ariaLabel = '폼 섹션 이동',
}: {
  sections: ReadonlyArray<RegisterSectionLink>
  activeId: string
  onJump: (sectionId: string) => void
  ariaLabel?: string
}) {
  return (
    <SectionJumpNav aria-label={ariaLabel}>
      {sections.map((section) => {
        const isActive = section.id === activeId
        return (
          <BadgedSectionJumpBtn
            key={section.id}
            type="button"
            $active={isActive}
            aria-current={isActive ? 'location' : undefined}
            onClick={() => onJump(section.id)}
          >
            <span>{section.label}</span>
            {section.badge ? (
              <SectionJumpBadge $done={section.badge === '✓'} aria-hidden="true">
                {section.badge}
              </SectionJumpBadge>
            ) : null}
          </BadgedSectionJumpBtn>
        )
      })}
    </SectionJumpNav>
  )
}

/**
 * 스크롤 중 지금 보이는 섹션 — 컨테이너 위 96px 선을 넘은 마지막 섹션(사건 모달과 같은 문턱).
 * 맨 아래까지 내리면 마지막 섹션(짧은 마지막 묶음이 문턱에 못 닿아도 켜지게).
 */
export function activeSectionAt(container: HTMLElement, sectionIds: ReadonlyArray<string>): string {
  const threshold = container.getBoundingClientRect().top + 96
  let currentId = sectionIds[0] ?? ''
  for (const sectionId of sectionIds) {
    const element = document.getElementById(sectionId)
    if (element && element.getBoundingClientRect().top <= threshold) currentId = sectionId
  }
  const scrollable = container.scrollHeight > container.clientHeight
  const atBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 4
  return scrollable && atBottom ? (sectionIds[sectionIds.length - 1] ?? currentId) : currentId
}

const FooterProblem = styled.span`
  color: ${({ theme }) => theme.colors.error};
`

export interface RegisterFooterShortcut {
  keys: string
  label: string
}

/**
 * 푸터 왼쪽 상태 — 빠진 필수가 있으면 그 칸으로 가는 알약, 순서·형식 오류면 경고 문장,
 * 다 채웠으면 '등록 준비 완료' + 단축키.
 */
export function RegisterFooterStatus({
  missing,
  onJumpToMissing,
  problem,
  readyLabel,
  shortcuts,
}: {
  /** 비어 있는 필수 항목 이름(앞에서부터) */
  missing: ReadonlyArray<string>
  onJumpToMissing?: () => void
  /** 필수는 다 찼지만 저장할 수 없는 이유(날짜 순서·형식 등) */
  problem?: string | null
  readyLabel: string
  shortcuts: ReadonlyArray<RegisterFooterShortcut>
}) {
  if (missing.length > 0) {
    return (
      <FooterHint $warning>
        <FooterJumpButton
          type="button"
          onClick={onJumpToMissing}
          title="클릭하면 해당 필수 입력 칸으로 이동합니다"
        >
          <span>필수 입력: {missing[0]}</span>
          {missing.length > 1 ? <FooterMissingCount>외 {missing.length - 1}건</FooterMissingCount> : null}
          <FooterJumpArrow aria-hidden="true">→</FooterJumpArrow>
        </FooterJumpButton>
      </FooterHint>
    )
  }
  if (problem) {
    return (
      <FooterHint $warning role="alert">
        <FooterProblem>{problem}</FooterProblem>
      </FooterHint>
    )
  }
  return (
    <FooterHint>
      <FooterReadyGroup>
        <FooterReadyBadge>{readyLabel}</FooterReadyBadge>
        {shortcuts.map((shortcut) => (
          <FooterShortcutItem key={shortcut.keys}>
            <FooterKbd>{shortcut.keys}</FooterKbd>
            <span>{shortcut.label}</span>
          </FooterShortcutItem>
        ))}
      </FooterReadyGroup>
    </FooterHint>
  )
}

// ─── 단계형 등록(사건 모달 3·4단계)의 머리·푸터 조각 — 값은 사건 모달 원본과 같다 ─────────

/**
 * 머리의 '고른 종류 · 변경' 알약(사건 모달 HeaderDomainSwitchBtn). 색은 `--dom-rgb`·`--dom-text`·
 * `--dom-text-dark` 인라인 변수로 — 종류 카드의 색과 같게.
 */
export const HeaderKindSwitchBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      `rgba(var(--dom-rgb, 115, 115, 115), ${theme.mode === 'dark' ? 0.35 : 0.24})`};
  background: ${({ theme }) =>
    `rgba(var(--dom-rgb, 115, 115, 115), ${theme.mode === 'dark' ? 0.18 : 0.08})`};
  color: ${({ theme }) =>
    theme.mode === 'dark'
      ? `var(--dom-text-dark, ${theme.colors.text.primary})`
      : `var(--dom-text, ${theme.colors.text.primary})`};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.14s ease;

  &:hover {
    background: ${({ theme }) =>
      `rgba(var(--dom-rgb, 115, 115, 115), ${theme.mode === 'dark' ? 0.26 : 0.14})`};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

/** 머리의 단계 묶음(사건 모달 '3 기본 · 참여국가' · '4 진영 · 맥락') */
export const HeaderWizardSwitchGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  /* 단계 알약 네 개가 각자 테를 둘러 흩어져 있었다 — 옅은 면 트랙 하나에 담는다 */
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'};
`

export const HeaderWizardStepBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ $active, theme }) =>
    $active ? theme.colors.button.primary : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.button.text : theme.colors.text.secondary};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: ${({ $active }) => ($active ? 'default' : 'pointer')};
  transition:
    border-color 140ms ease,
    background 140ms ease,
    color 140ms ease;

  &:hover:not(:disabled) {
    background: ${({ $active, theme }) =>
      $active
        ? theme.colors.button.primary
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(255, 255, 255, 0.9)'};
    color: ${({ $active, theme }) =>
      $active ? theme.colors.button.text : theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

/** 푸터 '자동 저장됨' 배지 */
export const DraftSavedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#6ee7b7' : '#047857')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.1)'};

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    flex-shrink: 0;
  }
`

/** 필수 진행 점(빠진 필수 알약 앞) */
export const FooterStepDots = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-right: 2px;
`

export const FooterStepDot = styled.span<{ $filled: boolean }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ $filled, theme }) =>
    $filled
      ? theme.colors.text.primary
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.2)'
        : 'rgba(0, 0, 0, 0.18)'};
  transition: background-color 0.2s ease;
`

/** 푸터 '이전 단계' — 테 단추 */
export const WizardFooterStepBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px 0 14px;
  /* 테두리 대신 옅은 면 알약 */
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'};
  color: ${({ theme }) => theme.colors.text.primary};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  transition: background 140ms ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.075)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

/** 푸터 '다음 단계' — 채운 강조 단추 */
export const WizardPrimaryNextBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 36px;
  min-width: 112px;
  padding: 0 18px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  outline: none;
  box-shadow: none;
  font: inherit;
  font-size: 13.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background 140ms ease, opacity 140ms ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.button.hover};
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

/** 주 저장 단추 — 비활성일 때 필수 진행만큼 안쪽이 차오른다(사건 모달 ProgressPrimaryBtn) */
export const ProgressPrimaryBtn = styled(PersonRegisterModalPrimaryBtn)<{ $progress: number }>`
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: 36px;
  padding: 0 18px;
  border-radius: 6px;
  font-size: 13.5px;
  font-weight: 650;
  gap: 7px;
  min-width: 112px;
  box-shadow: none;

  &:disabled {
    opacity: 1;
    color: ${({ theme }) => theme.colors.text.secondary};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f2f2f2')};
    border-color: ${({ theme }) => theme.colors.border.default};
  }
  &:disabled::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    z-index: -1;
    width: ${({ $progress }) => `${Math.round($progress * 100)}%`};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.1)'};
    transition: width 0.35s ease;
  }
`

export const ProgressCount = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
`
