import styled from 'styled-components'

import { BRAND_MARK } from '@/shared/ui/papyrus-mark'

/** 이보다 좁으면 왼쪽 표지를 접고 작은 로고만 남긴다 */
const NARROW = '@media (max-width: 959px)'

export const Shell = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  min-height: 100vh;
  min-height: 100dvh;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;

  ${NARROW} {
    grid-template-columns: minmax(0, 1fr);
  }
`

/* ─── 왼쪽 표지 ─── */

export const Cover = styled.section`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
  background: ${BRAND_MARK.background};
  color: #ffffff;
  text-align: center;

  ${NARROW} {
    display: none;
  }
`

export const CoverTitle = styled.h2`
  margin: 20px 0 0;
  font-size: clamp(26px, 2.5vw, 34px);
  font-weight: 800;
  line-height: 1.35;
  letter-spacing: -0.03em;
`

export const Shelves = styled.ul`
  display: grid;
  gap: 10px;
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
  font-size: 15.5px;
  line-height: 1.5;
  text-align: left;

  li {
    display: grid;
    grid-template-columns: 92px auto;
    gap: 14px;
  }

  strong {
    font-weight: 700;
    text-align: right;
  }
`

/* ─── 오른쪽 입구 ─── */

export const Entrance = styled.main`
  display: flex;
  flex-direction: column;
  padding: max(20px, env(safe-area-inset-top)) 24px
    max(20px, env(safe-area-inset-bottom));
`

export const Tools = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-height: 40px;
`

export const Tool = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const Volume = styled.input`
  width: 72px;
  height: 3px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.border.medium};
  appearance: none;
  cursor: pointer;

  &::-webkit-slider-thumb {
    appearance: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.text.secondary};
  }

  &::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border: none;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.text.secondary};
  }

  @media (max-width: 480px) {
    display: none;
  }
`

export const Door = styled.div`
  width: 100%;
  max-width: 380px;
  margin: auto;
  padding: 24px 0 56px;
`

export const SmallMark = styled.div`
  display: none;
  align-items: center;
  justify-content: center;
  width: 80px;
  height: 80px;
  margin-bottom: 20px;
  border-radius: 26px;
  background: ${BRAND_MARK.background};

  ${NARROW} {
    display: flex;
  }
`

export const Hello = styled.h1`
  margin: 0;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.35;
  letter-spacing: -0.03em;
`

export const Question = styled.p`
  margin: 4px 0 32px;
  font-size: 16px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`
