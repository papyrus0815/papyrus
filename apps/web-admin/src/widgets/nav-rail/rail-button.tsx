/**
 * Google AI Studio 스타일 좌측 사이드바 내비게이션 버튼 (순수 뉴트럴 모노크롬 톤).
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
  $accent?: boolean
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
        <IconWrap $active={!!active}>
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
  left: calc(var(--nav-rail-width, 64px) + 6px);
  transform: translateY(-50%);
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#2a2a2a' : '#1f1f1f'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#ebebeb' : '#ffffff')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? '#3d3d3d' : 'rgba(255, 255, 255, 0.08)'};
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  z-index: ${Z_INDEX.NAV};
`

const Slot = styled.div<{ $collapsed: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: ${({ $collapsed }) => ($collapsed ? 'center' : 'stretch')};
  width: 100%;
`

const IconWrap = styled.span<{ $active: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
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
  gap: ${({ $collapsed }) => ($collapsed ? '0' : '10px')};
  width: ${({ $collapsed }) => ($collapsed ? '38px' : '100%')};
  height: ${({ $collapsed }) => ($collapsed ? '38px' : '34px')};
  padding: ${({ $collapsed }) => ($collapsed ? '0' : '0 10px')};
  border-radius: ${({ $collapsed }) => ($collapsed ? '10px' : '8px')};
  cursor: pointer;
  flex-shrink: 0;
  font-family: inherit;
  font-weight: ${({ $active }) => ($active ? 600 : 450)};
  transition:
    background-color 0.12s ease,
    color 0.12s ease;

  ${({ theme, $active }) => {
    const isDark = theme.mode === 'dark'
    const activeBg = isDark ? '#282828' : '#eaeaea'
    const hoverBg = isDark
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(0, 0, 0, 0.045)'

    return css`
      border: none;
      background: ${$active ? activeBg : 'transparent'};
      color: ${$active
        ? theme.colors.text.primary
        : theme.colors.text.secondary};

      &:hover {
        background: ${$active ? activeBg : hoverBg};
        color: ${theme.colors.text.primary};
      }
    `
  }}

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.active};
    outline-offset: 2px;
  }
`
