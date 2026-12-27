/**
 * 사건 상세 히어로 우상단 통합 관리 메뉴(⋯).
 *
 * 기존에 히어로 우상단 버튼들·우측 장부 '+ 메타 항목 추가'·하단 영역에 중복으로 흩어져 있던
 * 부가 표제/메타 추가 및 사건 구조·단축키·삭제 동작을 한 곳의 정돈된 메뉴로 통합한다.
 */
import { useEffect, useRef, useState } from 'react'

import {
  FiCalendar,
  FiCommand,
  FiCornerLeftUp,
  FiGlobe,
  FiHelpCircle,
  FiImage,
  FiLink2,
  FiMoreHorizontal,
  FiRefreshCw,
  FiTrash2,
  FiType,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'

export function EventActionsMenu({
  onDelete,
  parentTitle,
  onDetachFromParent,
  onAddSubtitle,
  onAddOriginalTitle,
  onAddOriginalDate,
  onAddSeries,
  onAddPrimaryImage,
  kindLabel,
  onOpenKindGuide,
  onOpenShortcuts,
  onCopyCitation,
}: {
  onDelete: () => void
  parentTitle?: string | null
  onDetachFromParent?: () => void
  onAddSubtitle?: () => void
  onAddOriginalTitle?: () => void
  onAddOriginalDate?: () => void
  onAddSeries?: () => void
  onAddPrimaryImage?: () => void
  kindLabel?: string
  onOpenKindGuide?: () => void
  onOpenShortcuts?: () => void
  /** 사건 제목·시기·링크 한 줄 인용 복사 — 상단 막대에 따로 서던 단추를 메뉴 맨 위로 */
  onCopyCitation?: () => void
}) {
  const [open, setOpen] = useState(false)
  const hostRef = useRef<HTMLSpanElement>(null)
  const hasQuickAdds = Boolean(
    onAddSubtitle ||
      onAddOriginalTitle ||
      onAddOriginalDate ||
      onAddSeries ||
      onAddPrimaryImage,
  )
  const hasGuideOrStructure = Boolean(
    onOpenKindGuide || (parentTitle && onDetachFromParent) || onOpenShortcuts,
  )

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (pointerEvent: MouseEvent) => {
      if (!hostRef.current?.contains(pointerEvent.target as Node)) setOpen(false)
    }
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <Host ref={hostRef}>
      <Trigger
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="사건 구조 및 관리 메뉴"
        title="인용 복사 · 사건 구조 · 단축키 · 삭제"
        onClick={() => setOpen((prev) => !prev)}
      >
        <FiMoreHorizontal aria-hidden />
      </Trigger>
      {open && (
        <Menu role="menu">
          {onCopyCitation && (
            <>
              <MenuItem
                type="button"
                role="menuitem"
                title="사건 제목·시기·링크를 한 줄 인용문으로 복사"
                onClick={() => {
                  setOpen(false)
                  onCopyCitation()
                }}
              >
                <FiLink2 aria-hidden />
                인용 · 링크 복사
              </MenuItem>
              {(hasQuickAdds || hasGuideOrStructure) && <MenuDivider role="separator" />}
            </>
          )}
          {hasQuickAdds && <SectionLabel>표제 · 부가 정보</SectionLabel>}
          {onAddSubtitle && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddSubtitle()
              }}
            >
              <FiType aria-hidden />
              부제 · 이칭 추가
            </MenuItem>
          )}
          {onAddOriginalTitle && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddOriginalTitle()
              }}
            >
              <FiGlobe aria-hidden />
              원어 사건명 추가
            </MenuItem>
          )}
          {onAddOriginalDate && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddOriginalDate()
              }}
            >
              <FiCalendar aria-hidden />
              원 사료 날짜 (음력·구력)
            </MenuItem>
          )}
          {onAddSeries && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddSeries()
              }}
            >
              <FiRefreshCw aria-hidden />
              정기 시리즈 · 회차 연결
            </MenuItem>
          )}
          {onAddPrimaryImage && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddPrimaryImage()
              }}
            >
              <FiImage aria-hidden />
              대표 이미지 추가
            </MenuItem>
          )}

          {hasQuickAdds && hasGuideOrStructure && <MenuDivider role="separator" />}

          {hasGuideOrStructure && <SectionLabel>구조 · 도구</SectionLabel>}
          {onOpenKindGuide && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onOpenKindGuide()
              }}
            >
              <FiHelpCircle aria-hidden />
              {/* '사건 구조 변경 · 안내 (단일 사건)'은 메뉴 폭에서 두 줄로 꺾였다 */}
              <span title="단일 사건 ↔ 연속·대형 사건 구조 설명과 전환">
                사건 구조{kindLabel ? ` · ${kindLabel}` : ' 안내'}
              </span>
            </MenuItem>
          )}
          {parentTitle && onDetachFromParent && (
            <MenuItem
              type="button"
              role="menuitem"
              title="이 사건을 소속된 큰 사건에서 분리해 독립 사건으로 둡니다"
              onClick={() => {
                setOpen(false)
                onDetachFromParent()
              }}
            >
              <FiCornerLeftUp aria-hidden />
              <MenuText>‘{parentTitle}’ 소속 해제</MenuText>
            </MenuItem>
          )}
          {onOpenShortcuts && (
            <MenuItem
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onOpenShortcuts()
              }}
            >
              <FiCommand aria-hidden />
              키보드 단축키 안내 (?)
            </MenuItem>
          )}

          <MenuDivider role="separator" />
          <MenuItem
            type="button"
            role="menuitem"
            $danger
            onClick={() => {
              setOpen(false)
              onDelete()
            }}
          >
            <FiTrash2 aria-hidden />
            휴지통으로 옮기기
          </MenuItem>
        </Menu>
      )}
    </Host>
  )
}

const SectionLabel = styled.div`
  padding: 5px 10px 3px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: ${metaText};
`

const MenuText = styled.span`
  min-width: 0;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const Host = styled.span`
  position: relative;
  display: inline-flex;
`

const Trigger = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: ${RADIUS.SM};
  border: 1px solid transparent;
  background: transparent;
  color: ${metaText};
  cursor: pointer;

  svg {
    width: 15px;
    height: 15px;
  }
  &:hover,
  &[aria-expanded='true'] {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const MenuDivider = styled.div`
  height: 1px;
  margin: 4px 6px;
  background: ${({ theme }) => ledgerHairline(theme.mode)};
`

const Menu = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 25;
  min-width: 214px;
  padding: 5px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark' ? '0 12px 32px rgba(0, 0, 0, 0.55)' : '0 12px 32px rgba(0, 0, 0, 0.12)'};
`

const MenuItem = styled.button<{ $danger?: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: ${RADIUS.XS};
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  text-align: left;
  color: ${({ theme, $danger }) => ($danger ? theme.colors.error : theme.colors.text.primary)};
  cursor: pointer;

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    opacity: 0.8;
  }
  &:hover,
  &:focus-visible {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0, 0, 0, 0.05)')};
    outline: none;
  }
`
