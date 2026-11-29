import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  FiArrowUpRight,
  FiChevronLeft,
  FiChevronRight,
  FiX,
  FiZoomIn,
  FiZoomOut,
} from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import { DIGIT_DISPLAY, RADIUS } from '@/entities/event/ui/ledger-tokens'
import { getUploadImageUrl } from '@/shared/api/upload'
import { useBodyScrollLock } from '@/shared/hooks/use-body-scroll-lock.hook'
import { useFocusTrap } from '@/shared/hooks/use-focus-trap.hook'

export interface LightboxSlide {
  imageUrl: string
  caption?: string | null
  source?: string | null
}

interface EventImageLightboxProps {
  slides: ReadonlyArray<LightboxSlide>
  index: number | null
  onChangeIndex: (nextIndex: number | null) => void
  /** 히어로에서 열었을 때 '자료 탭에서 관리' 보조 진입점 */
  onManageInMediaTab?: () => void
}

/**
 * 사건 사료 이미지 전체화면 뷰어 (포털).
 * - 키보드 ← / → 슬라이드 전환 · Esc 닫기 · 더블클릭 또는 상단 버튼 1.85배 확대(줌)
 * - 히어로 대표 이미지(HeroThumbnail)와 미디어 갤러리(DetailAppendix)가 함께 공유한다.
 */
export function EventImageLightbox({
  slides,
  index,
  onChangeIndex,
  onManageInMediaTab,
}: EventImageLightboxProps) {
  const isOpen = index !== null && index >= 0 && index < slides.length
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [zoomed, setZoomed] = useState(false)

  useFocusTrap(hostRef, isOpen)
  useBodyScrollLock(isOpen)

  useEffect(() => {
    setZoomed(false)
  }, [index])

  const close = useCallback(() => onChangeIndex(null), [onChangeIndex])

  const step = useCallback(
    (delta: -1 | 1) => {
      if (index === null || slides.length < 2) return
      onChangeIndex((index + delta + slides.length) % slides.length)
    },
    [index, slides.length, onChangeIndex],
  )

  useEffect(() => {
    if (!isOpen) return undefined
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault()
        close()
      } else if (keyEvent.key === 'ArrowLeft' && slides.length > 1) {
        keyEvent.preventDefault()
        step(-1)
      } else if (keyEvent.key === 'ArrowRight' && slides.length > 1) {
        keyEvent.preventDefault()
        step(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, slides.length, close, step])

  if (!isOpen || index === null) return null

  const current = slides[index]
  const src = getUploadImageUrl(current.imageUrl) || current.imageUrl

  return createPortal(
    <Overlay
      ref={hostRef}
      role="dialog"
      aria-modal="true"
      aria-label="사료 이미지 확대 보기"
      onClick={close}
    >
      <TopBar onClick={(clickEvent) => clickEvent.stopPropagation()}>
        <Counter>
          {slides.length > 1 ? `${index + 1} / ${slides.length}` : '사료 이미지'}
        </Counter>
        <TopActions>
          {onManageInMediaTab && (
            <ManageBtn
              type="button"
              onClick={() => {
                close()
                onManageInMediaTab()
              }}
            >
              자료 탭 관리
              <FiArrowUpRight size={13} aria-hidden />
            </ManageBtn>
          )}
          <IconBtn
            type="button"
            onClick={() => setZoomed((prev) => !prev)}
            aria-label={zoomed ? '원래 크기로 축소' : '크게 확대'}
            title={zoomed ? '축소' : '확대'}
          >
            {zoomed ? <FiZoomOut /> : <FiZoomIn />}
          </IconBtn>
          <IconBtn type="button" onClick={close} aria-label="닫기" title="닫기 (Esc)">
            <FiX />
          </IconBtn>
        </TopActions>
      </TopBar>

      {slides.length > 1 && (
        <NavArrow
          type="button"
          $side="left"
          onClick={(clickEvent) => {
            clickEvent.stopPropagation()
            step(-1)
          }}
          aria-label="이전 이미지"
          title="이전 이미지 (←)"
        >
          <FiChevronLeft />
        </NavArrow>
      )}

      <Stage
        $zoomed={zoomed}
        onClick={(clickEvent) => {
          clickEvent.stopPropagation()
          setZoomed((prev) => !prev)
        }}
      >
        <SlideImg
          key={src}
          src={src}
          alt={current.caption ?? ''}
          decoding="async"
          $zoomed={zoomed}
        />
      </Stage>

      {slides.length > 1 && (
        <NavArrow
          type="button"
          $side="right"
          onClick={(clickEvent) => {
            clickEvent.stopPropagation()
            step(1)
          }}
          aria-label="다음 이미지"
          title="다음 이미지 (→)"
        >
          <FiChevronRight />
        </NavArrow>
      )}

      {(current.caption || current.source) && (
        <CaptionBar onClick={(clickEvent) => clickEvent.stopPropagation()}>
          {current.caption && <CaptionMain>{current.caption}</CaptionMain>}
          {current.source && <CaptionSource>출처: {current.source}</CaptionSource>}
        </CaptionBar>
      )}
    </Overlay>,
    document.body,
  )
}

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const scaleIn = keyframes`
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
`

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(10, 11, 15, 0.88);
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 64px 48px 56px;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${fadeIn} 0.18s ease both;
  }

  @media (max-width: 640px) {
    padding: 56px 16px 48px;
  }
`

const TopBar = styled.div`
  position: absolute;
  top: 16px;
  left: 20px;
  right: 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  z-index: 2;
`

const Counter = styled.span`
  ${DIGIT_DISPLAY}
  padding: 4px 10px;
  border-radius: ${RADIUS.PILL};
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.9);
  font-size: 12px;
  font-weight: 600;
`

const TopActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const ManageBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: ${RADIUS.PILL};
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.22);
  }
`

const IconBtn = styled.button`
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;

  &:hover,
  &:focus-visible {
    background: rgba(255, 255, 255, 0.24);
    transform: scale(1.05);
    outline: none;
  }

  svg {
    width: 17px;
    height: 17px;
  }
`

const Stage = styled.div<{ $zoomed: boolean }>`
  max-width: 100%;
  max-height: 78vh;
  overflow: ${({ $zoomed }) => ($zoomed ? 'auto' : 'visible')};
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: ${({ $zoomed }) => ($zoomed ? 'zoom-out' : 'zoom-in')};
`

const SlideImg = styled.img<{ $zoomed: boolean }>`
  max-width: 100%;
  max-height: 78vh;
  object-fit: contain;
  border-radius: 4px;
  transform: scale(${({ $zoomed }) => ($zoomed ? 1.75 : 1)});
  transform-origin: center center;
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);

  @media (prefers-reduced-motion: no-preference) {
    animation: ${scaleIn} 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const NavArrow = styled.button<{ $side: 'left' | 'right' }>`
  position: absolute;
  top: 50%;
  ${({ $side }) => ($side === 'left' ? 'left: 18px;' : 'right: 18px;')}
  transform: translateY(-50%);
  z-index: 2;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  cursor: pointer;
  transition: background 0.16s ease, transform 0.16s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.24);
    transform: translateY(-50%) scale(1.06);
  }

  svg {
    width: 20px;
    height: 20px;
  }

  @media (max-width: 640px) {
    ${({ $side }) => ($side === 'left' ? 'left: 8px;' : 'right: 8px;')}
    width: 36px;
    height: 36px;
  }
`

const CaptionBar = styled.div`
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  max-width: 720px;
  text-align: center;
`

const CaptionMain = styled.div`
  color: #ffffff;
  font-size: 13.5px;
  line-height: 1.5;
`

const CaptionSource = styled.div`
  color: rgba(255, 255, 255, 0.68);
  font-size: 12px;
`
