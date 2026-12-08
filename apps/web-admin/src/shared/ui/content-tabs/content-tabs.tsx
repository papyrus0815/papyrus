/**
 * 공통 콘텐츠 탭 — Google AI Studio 세그먼트 알약(Pill) 탭 바
 */
import React from 'react'
import styled from 'styled-components'

export interface ContentTabItem {
  id: string
  label: string
  icon?: React.ReactNode
}

export interface ContentTabsProps {
  tabs: ContentTabItem[]
  activeId: string
  onChange: (id: string) => void
  rightSlot?: React.ReactNode
  equalWidth?: boolean
}

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
`

const TabNav = styled.nav`
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#242628' : '#f0f4f9'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 999px;
  overflow-x: auto;
  overscroll-behavior: contain;

  &::-webkit-scrollbar {
    display: none;
  }
`

const TabButton = styled.button<{ $active: boolean; $equalWidth?: boolean }>`
  flex: ${(p) => (p.$equalWidth !== false ? 1 : '0 0 auto')};
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 34px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 13px;
  font-weight: ${(p) => (p.$active ? 600 : 500)};
  color: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? '#d3e3fd'
        : '#0b57d0'
      : theme.colors.text.secondary};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(168, 199, 250, 0.18)'
        : '#ffffff'
      : 'transparent'};
  box-shadow: ${({ theme, $active }) =>
    $active && theme.mode !== 'dark'
      ? '0 1px 2px rgba(15, 23, 42, 0.08)'
      : 'none'};
  border: none;
  border-radius: 999px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
  white-space: nowrap;

  svg {
    flex-shrink: 0;
  }

  &:hover {
    color: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? '#d3e3fd'
          : '#0b57d0'
        : theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active
        ? theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.22)'
          : '#ffffff'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.05)'
          : 'rgba(31, 31, 31, 0.05)'};
  }

  @media (max-width: 768px) {
    height: 32px;
    padding: 0 12px;
    font-size: 12px;
  }
`

const RightSlot = styled.div`
  flex-shrink: 0;
`

export function ContentTabs({
  tabs,
  activeId,
  onChange,
  rightSlot,
  equalWidth = true,
}: ContentTabsProps) {
  return (
    <Wrapper>
      <TabNav role="tablist">
        {tabs.map((tab) => (
          <TabButton
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeId === tab.id}
            $active={activeId === tab.id}
            $equalWidth={equalWidth}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </TabButton>
        ))}
      </TabNav>
      {rightSlot && <RightSlot>{rightSlot}</RightSlot>}
    </Wrapper>
  )
}
