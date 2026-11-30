/**
 * 사건 등록 폼의 머리 — **배경·테두리 없는 오픈 에디토리얼 스테이지**.
 *
 * 무거운 어두운 배경 상자나 테두리 없이 열린 화면 위에 바로 사건명·부제를 큼지막하게 쓴다:
 * - 분야를 고를 때마다 오른쪽 위에 **분야 상징 워터마크**가 탄성 있게 교체되며 은은하게 떠다니고,
 *   강조 잉크 색(`--hero-rgb`)이 제목 포커스 밑줄과 요약 알약에 살아 움직인다.
 * - 표지 이미지를 올렸을 때만 테두리 없는 깨끗한 와이드 배너가 제목 위에 펼쳐진다.
 * - 기간·장소·참여국·상위를 채울 때마다 아래에 **실시간 요약 알약**이 통통 튀며 붙는다.
 */
import React, { useState } from 'react'

import type { IconType } from 'react-icons'
import { FiCamera, FiImage, FiTrash2 } from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

export interface EventHeroProps {
  /** 표지 그림 주소(업로드 전엔 blob: 미리보기) — 빈 문자열이면 표지 배너 숨김 */
  src: string
  uploading: boolean
  onPick: () => void
  onFile: (file: File) => void
  onRemove: () => void
  onImageError?: () => void
  /** 분야 색 'R, G, B' — 없으면 앱 남색 */
  toneRgb?: string | null
  /** 분야 아이콘 — 오른쪽 위에 은은하게 떠다니며 성격을 보여 준다 */
  Icon?: IconType | null
  topLeft?: React.ReactNode
  footer?: React.ReactNode
  /** 표지 그림을 받지 않는 등록(선거 등) — 표지 단추·끌어 놓기·표지 안내를 모두 끈다 */
  coverEnabled?: boolean
  /** 요약 알약이 아직 없을 때 자리 문구 */
  footerPlaceholder?: string
  children: React.ReactNode
}

export function EventHero({
  src,
  uploading,
  onPick,
  onFile,
  onRemove,
  onImageError,
  toneRgb,
  Icon,
  topLeft,
  footer,
  coverEnabled = true,
  footerPlaceholder = '기간 · 위치 · 참여국을 채우면 여기에 요약 알약이 통통 붙어요',
  children,
}: EventHeroProps) {
  const [dragOver, setDragOver] = useState(false)
  const hasImage = coverEnabled && Boolean(src)
  const activeRgb = toneRgb || '99, 102, 241'

  return (
    <Hero
      data-testid="event-cover-field"
      style={{ '--hero-rgb': activeRgb } as React.CSSProperties}
      onDragOver={(dragEvent) => {
        if (!coverEnabled) return
        if (!Array.from(dragEvent.dataTransfer?.types ?? []).includes('Files')) {
          return
        }
        dragEvent.preventDefault()
        if (!dragOver) setDragOver(true)
      }}
      onDragLeave={(dragEvent) => {
        if (
          !dragEvent.currentTarget.contains(
            dragEvent.relatedTarget as Node | null,
          )
        ) {
          setDragOver(false)
        }
      }}
      onDrop={(dropEvent) => {
        if (!coverEnabled) return
        const file = dropEvent.dataTransfer.files?.[0]
        if (!file) return
        dropEvent.preventDefault()
        setDragOver(false)
        onFile(file)
      }}
    >
      {!hasImage && Icon && (
        <Glyph key={activeRgb} aria-hidden>
          <Icon />
        </Glyph>
      )}

      {hasImage && (
        <CoverBanner>
          <img key={src} src={src} alt="" onError={onImageError} />
        </CoverBanner>
      )}

      <TopBar>
        <TopLeft>{topLeft}</TopLeft>
        {coverEnabled ? (
        <CoverActions>
          {hasImage ? (
            <>
              <CoverActionBtn
                type="button"
                onClick={onPick}
                aria-label="대표 이미지 바꾸기"
                aria-describedby="event-cover-hint"
              >
                <FiCamera size={13} aria-hidden />
                {uploading ? '올리는 중…' : '표지 바꾸기'}
              </CoverActionBtn>
              <CoverActionBtn
                type="button"
                $danger
                aria-label="썸네일 제거"
                onClick={onRemove}
              >
                <FiTrash2 size={13} aria-hidden />
              </CoverActionBtn>
            </>
          ) : (
            <CoverActionBtn
              type="button"
              onClick={onPick}
              aria-label="대표 이미지 올리기"
              aria-describedby="event-cover-hint"
            >
              <FiImage size={13} aria-hidden />
              표지 이미지
            </CoverActionBtn>
          )}
        </CoverActions>
        ) : null}
      </TopBar>

      <Body>{children}</Body>

      <Footer>
        <FooterPillsSlot data-placeholder={footerPlaceholder}>{footer}</FooterPillsSlot>
        {coverEnabled ? (
          <CoverHint id="event-cover-hint">
            {hasImage
              ? '대표 이미지 · 목록·상세 머리'
              : '표지: 끌어 놓기 · ⌘V · 10MB 이하'}
          </CoverHint>
        ) : null}
      </Footer>

      {dragOver && (
        <DropVeil aria-hidden>
          <FiImage size={20} />
          여기에 놓아 표지로 등록
        </DropVeil>
      )}
    </Hero>
  )
}

/* ───────────────────────── 움직임 ───────────────────────── */

const glyphSpring = keyframes`
  0% { opacity: 0; transform: rotate(-22deg) scale(0.72) translateY(8px); }
  100% { opacity: 1; transform: rotate(-12deg) scale(1) translateY(0); }
`

const float = keyframes`
  0%, 100% { transform: rotate(-12deg) translateY(0); }
  50% { transform: rotate(-8deg) translateY(-6px); }
`

const pillPop = keyframes`
  from { opacity: 0; transform: translateY(5px) scale(0.9); }
  to { opacity: 1; transform: none; }
`

const reveal = keyframes`
  from { opacity: 0; transform: scale(1.03); }
  to { opacity: 1; transform: none; }
`

/** 실시간 요약 알약 — 테두리 없이 분야 색 기운만 머금은 알약이 통통 튀며 붙는다 */
export const HeroPill = styled.span<{ $clickable?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) =>
    `rgba(var(--hero-rgb), ${theme.mode === 'dark' ? 0.18 : 0.09})`};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#e2e8f0' : 'rgb(var(--hero-rgb))'};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  transition:
    background-color 0.16s ease,
    transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1);

  ${({ $clickable, theme }) =>
    $clickable &&
    `
      &:hover {
        transform: translateY(-1px);
        background: rgba(var(--hero-rgb), ${theme.mode === 'dark' ? 0.28 : 0.16});
      }
      &:active {
        transform: scale(0.96);
      }
      &:focus-visible {
        outline: 2px solid rgb(var(--hero-rgb));
        outline-offset: 2px;
      }
    `}

  @media (prefers-reduced-motion: no-preference) {
    animation: ${pillPop} 0.34s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  svg {
    flex: none;
  }
`

/* ───────────────────────── 조판 (배경·테두리 0) ───────────────────────── */

const Hero = styled.section`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0 0 14px;
  padding: 4px 0 8px;
  background: transparent;
  border: none;
  box-shadow: none;
`

const CoverBanner = styled.div`
  position: relative;
  width: 100%;
  height: 168px;
  border-radius: 14px;
  overflow: hidden;
  border: none;

  > img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;

    @media (prefers-reduced-motion: no-preference) {
      animation: ${reveal} 0.42s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
  }
`

const Glyph = styled.span`
  position: absolute;
  right: 4px;
  top: 10px;
  pointer-events: none;
  display: inline-flex;
  color: ${({ theme }) =>
    `rgba(var(--hero-rgb), ${theme.mode === 'dark' ? 0.18 : 0.12})`};
  transform: rotate(-12deg);

  svg {
    width: 96px;
    height: 96px;
    stroke-width: 1.5;
  }

  @media (prefers-reduced-motion: no-preference) {
    animation:
      ${glyphSpring} 0.44s cubic-bezier(0.34, 1.56, 0.64, 1) both,
      ${float} 8s ease-in-out 0.44s infinite;
  }
`

const TopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
`

const TopLeft = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

const CoverActions = styled.div`
  display: inline-flex;
  gap: 6px;
  flex: none;
`

const CoverActionBtn = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: none;
  background: ${({ $danger, theme }) =>
    $danger
      ? theme.mode === 'dark'
        ? 'rgba(239, 68, 68, 0.18)'
        : 'rgba(239, 68, 68, 0.09)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ $danger, theme }) =>
    $danger ? theme.colors.error : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease,
    transform 0.12s ease;

  &:hover {
    color: ${({ $danger, theme }) =>
      $danger ? theme.colors.error : theme.colors.text.primary};
    background: ${({ $danger, theme }) =>
      $danger
        ? theme.mode === 'dark'
          ? 'rgba(239, 68, 68, 0.28)'
          : 'rgba(239, 68, 68, 0.15)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.12)'
          : 'rgba(15, 23, 42, 0.09)'};
  }
  &:active {
    transform: scale(0.95);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const Body = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
`

const Footer = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
`

const FooterPillsSlot = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;

  &:empty::before {
    content: attr(data-placeholder);
    font-size: 12px;
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const CoverHint = styled.span`
  margin-left: auto;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;

  @media (max-width: 560px) {
    display: none;
  }
`

const DropVeil = styled.div`
  position: absolute;
  inset: -4px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 14px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(99, 102, 241, 0.18)'
      : 'rgba(99, 102, 241, 0.09)'};
  color: ${({ theme }) => theme.colors.primary};
  font-size: 14px;
  font-weight: 700;
  pointer-events: none;
`
