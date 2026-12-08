import styled, { css } from 'styled-components'
import type { DefaultTheme } from 'styled-components'

import { getCabinetsSectionPalette } from '@/shared/styles/country-detail-palette'

/** styled 내부에서 테마당 팔레트 1회만 조회 */
function sectionPalette(theme: DefaultTheme) {
  return getCabinetsSectionPalette(theme.mode === 'dark')
}

export const FillRoot = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
`

export const SimpleBox = styled.div<{ $border: 'dashed' | 'solid' | 'none' }>`
  padding: 40px 28px;
  text-align: center;
  font-size: 13.5px;
  border-radius: 6px;
  ${({ theme, $border }) => {
    const palette = sectionPalette(theme)
    const borderValue =
      $border === 'none'
        ? 'none'
        : $border === 'dashed'
          ? `1px dashed ${palette.borderMid}`
          : `1px solid ${palette.border}`
    return css`
      color: ${palette.textMuted};
      background: ${theme.mode === 'dark' ? 'transparent' : palette.bgSubtle};
      border: ${borderValue};
    `
  }}
`

export const FeatureCardWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 500px;
`

export const FeatureCardInner = styled.div<{
  $cardBorder: boolean
  $flat: boolean
}>`
  ${({ theme, $cardBorder, $flat }) => {
    const palette = sectionPalette(theme)
    return css`
      padding: 36px 28px;
      border-radius: 8px;
      text-align: center;
      background: ${theme.mode === 'dark' && $flat
        ? 'transparent'
        : palette.cardBg};
      border: ${$cardBorder ? `1px solid ${palette.border}` : 'none'};
    `
  }}
`

export const FeatureCardIconWrap = styled.div<{ $flat?: boolean }>`
  width: 48px;
  height: 48px;
  margin: 0 auto 16px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const FeatureCardTitle = styled.h3`
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: ${({ theme }) => sectionPalette(theme).text};
`

export const FeatureCardDesc = styled.p`
  margin: 0 0 20px;
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => sectionPalette(theme).textMuted};
  max-width: 420px;
  margin-left: auto;
  margin-right: auto;
`

export const PrimaryButton = styled.button<{ $flat?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 16px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  transition: background 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.button.hover};
  }
`

export const SpotlightRoot = styled.div<{ $fill: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 36px 20px 40px;
  text-align: center;
  box-sizing: border-box;
  ${({ $fill }) =>
    $fill
      ? css`
          flex: 1;
          min-height: 0;
        `
      : css`
          width: 100%;
        `}
`

export const SpotlightIconWrap = styled.div<{ $flat: boolean }>`
  width: 52px;
  height: 52px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme, $flat }) =>
    $flat ? 'transparent' : theme.mode === 'dark' ? '#222222' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const SpotlightTextBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 360px;
`

export const SpotlightTitle = styled.span`
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: ${({ theme }) => sectionPalette(theme).text};
`

export const SpotlightDesc = styled.span`
  font-size: 13px;
  line-height: 1.55;
  color: ${({ theme }) => sectionPalette(theme).textMuted};
`

export const SpotlightActionsRow = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
  margin-top: 4px;
`

export const SecondaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 15px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`
