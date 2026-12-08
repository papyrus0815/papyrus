/**
 * Google AI Studio 스타일 좌측 사이드바 내비게이션 버튼.
 *
 * - 펼침 모드(`collapsed = false`): 아이콘 + 라벨 + 우측 보조 슬롯(단축키·배지)을 가로로 편 알약(Pill) 행.
 * - 접힘 모드(`collapsed = true`): 40x40 원형 알약 아이콘 버튼 + 우측 body 포털 툴팁.
 */
import React, { useCallback, useRef, useState } from 'react'

import { createPortal } from 'react-dom'
import styled, { css } from 'styled-components'

import { Z_INDEX } from '@/shared/styles/z-index'

interface RailButtonProps {
  label: string
  icon: React.ReactNode
  active?: boolean
  collapsed?: boolean
  onClick?: () => void
  /** 상단 주 액션('+ 사료 리서치' 등) 강조 알약 스타일 */
  $accent?: boolean
  /** 우측 보조 요소(단축키 kbd, 알림 배지 등) */
  trailing?: React.ReactNode
  badge?: React.ReactNode
  'aria-haspopup'?: boolean
  'aria-expanded'?: boolean
}

export function RailButton({
  label,
  icon,
  active,
  collapsed = false,
  onClick,
  $accent,
  trailing,
  badge,
  ...aria
}: RailButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [tooltipTop, setTooltipTop] = useState<number | null>(null)

  const showTooltip = useCallback(() => {
    if (!collapsed) return
    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) setTooltipTop(rect.top + rect.height / 2)
  }, [collapsed])

  const hideTooltip = useCallback(() => setTooltipTop(null), [])

  return (
    <Slot
      $collapsed={collapsed}
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocus={showTooltip}
      onBlur={hideTooltip}
    >
      <Button
        ref={buttonRef}
        type="button"
        $active={!!active}
        $accent={!!$accent}
        $collapsed={collapsed}
        onClick={onClick}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        {...aria}
      >
        <IconWrap $active={!!active} $accent={!!$accent}>
          {icon}
          {collapsed && badge}
        </IconWrap>
        {!collapsed && (
          <>
            <LabelText>{label}</LabelText>
            {(trailing || badge) && (
              <TrailingSlot>
                {badge}
                {trailing}
              </TrailingSlot>
            )}
          </>
        )}
      </Button>
      {collapsed &&
        tooltipTop !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <Tooltip role="tooltip" style={{ top: tooltipTop }}>
            {label}
          </Tooltip>,
          document.body,
        )}
    </Slot>
  )
}

const Tooltip = styled.span`
  position: fixed;
  left: calc(var(--nav-rail-width, 68px) + 6px);
  transform: translateY(-50%);
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2d2f31' : '#1f1f1f'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e3e3e3' : '#ffffff')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#444746' : 'rgba(255, 255, 255, 0.08)'};
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
  z-index: ${Z_INDEX.NAV};
`

const Slot = styled.div<{ $collapsed: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  width: 100%;
`

const IconWrap = styled.span<{ $active: boolean; $accent: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: ${({ theme, $active, $accent }) => {
    if ($accent && $active) {
      return theme.mode === 'dark' ? '#062e6f' : '#ffffff'
    }
    if ($accent) {
      return theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'
    }
    if ($active) {
      return theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'
    }
    return theme.colors.text.secondary
  }};
`

const LabelText = styled.span`
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 13.5px;
  line-height: 1.25;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const TrailingSlot = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  flex-shrink: 0;
`

const Button = styled.button<{
  $active: boolean
  $accent: boolean
  $collapsed: boolean
}>`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: ${({ $collapsed }) =>
    $collapsed ? 'center' : 'flex-start'};
  gap: ${({ $collapsed }) => ($collapsed ? '0' : '11px')};
  width: ${({ $collapsed }) => ($collapsed ? '40px' : '100%')};
  height: ${({ $collapsed }) => ($collapsed ? '40px' : '36px')};
  padding: ${({ $collapsed }) => ($collapsed ? '0' : '0 12px')};
  border-radius: 999px;
  cursor: pointer;
  flex-shrink: 0;
  font-family: inherit;
  font-weight: ${({ $active, $accent }) =>
    $active || $accent ? 600 : 500};
  transition:
    background-color 0.14s ease,
    color 0.14s ease,
    border-color 0.14s ease,
    box-shadow 0.14s ease;

  ${({ theme, $active, $accent }) => {
    const isDark = theme.mode === 'dark'

    if ($accent) {
      const accentBg = $active
        ? isDark
          ? '#a8c7fa'
          : '#0b57d0'
        : isDark
          ? '#242628'
          : '#ffffff'
      const accentColor = $active
        ? isDark
          ? '#062e6f'
          : '#ffffff'
        : isDark
          ? '#e3e3e3'
          : '#1f1f1f'
      const accentBorder = $active
        ? 'transparent'
        : isDark
          ? '#37393b'
          : '#dde3ea'

      return css`
        border: 1px solid ${accentBorder};
        background: ${accentBg};
        color: ${accentColor};
        box-shadow: ${!$active && !isDark
          ? '0 1px 2px rgba(15, 23, 42, 0.05)'
          : 'none'};

        &:hover {
          background: ${$active
            ? isDark
              ? '#c2e7ff'
              : '#0842a0'
            : isDark
              ? '#2d2f31'
              : '#e8f0fe'};
          border-color: ${$active
            ? 'transparent'
            : isDark
              ? '#444746'
              : '#c2d7f8'};
        }
      `
    }

    const activeBg = isDark ? 'rgba(168, 199, 250, 0.16)' : '#d3e3fd'
    const activeColor = isDark ? '#d3e3fd' : '#041e49'
    const hoverBg = isDark
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(31, 31, 31, 0.06)'

    return css`
      border: 1px solid transparent;
      background: ${$active ? activeBg : 'transparent'};
      color: ${$active ? activeColor : theme.colors.text.secondary};

      &:hover {
        background: ${$active ? activeBg : hoverBg};
        color: ${$active ? activeColor : theme.colors.text.primary};
      }
    `
  }}

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.active};
    outline-offset: 2px;
  }
`
