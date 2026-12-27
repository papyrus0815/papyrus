import { type DragEventHandler, useId, useLayoutEffect, useRef, useState } from 'react'
import { type IconType } from 'react-icons'
import { FiChevronDown, FiPlus } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { domainAccent } from '@/entities/event/model/event-domain'

import {
  ledgerAccent,
  ledgerAccentHover,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerSubtleFill,
  MOTION,
  RADIUS,
  withAlpha,
} from '@/entities/event/ui/ledger-tokens'

export interface EventEmptyAction {
  label: string
  onClick: () => void
  Icon?: IconType
  disabled?: boolean
}

export interface EventEmptyFeature {
  Icon: IconType
  title: string
  description: string
}

export interface EventEmptyQuietLink {
  label: string
  onClick: () => void
}

interface EventTabEmptyStateProps {
  id?: string
  /** 사건 분야 — 아이콘 동그라미를 분야 색으로 물들인다(없으면 무채색) */
  domain?: string | null
  Icon: IconType
  title: string
  description: string
  primaryAction?: EventEmptyAction
  secondaryAction?: EventEmptyAction
  /** 주·보조 버튼 외 보조 진입 경로 — 버튼 테두리 없이 조용한 텍스트 링크로 표시 */
  quietLinks?: EventEmptyQuietLink[]
  features?: EventEmptyFeature[]
  dragActive?: boolean
  onDragOver?: DragEventHandler<HTMLDivElement>
  onDragLeave?: DragEventHandler<HTMLDivElement>
  onDrop?: DragEventHandler<HTMLDivElement>
  ariaLabel?: string
}

/**
 * 사건 상세 빈 탭 표준 화면(Empty State) — 국가 상세(CountryTabEmptyState)와 동일한 문법.
 *
 * 데이터가 하나도 없는 탭에서 여러 빈 하위 섹션·가로 구분선·버튼 뭉치를 한꺼번에 늘어놓지 않고,
 * 가운데 아이콘 · '아직 … 없습니다' 제목 · 한두 줄 설명 · 대표 시작 버튼 1개(+ 필요 시 보조 버튼 1개)만 두어
 * 한눈에 '데이터가 비어 있는 화면'임을 인지하고 클릭 한 번으로 바로 작성·연결을 시작하게 한다.
 * 하단에는 기록 시 채워지는 항목을 테두리·버튼 없는 아이콘 안내 목록으로 조용히 보여준다.
 */
/** 본문 아래 여백(사건 상세 Body padding-bottom)만큼은 비워 두어 빈 화면 때문에 스크롤이 생기지 않게 */
const BOTTOM_RESERVE = 116
/** 남은 공간이 이보다 좁으면(모바일·긴 머리) 가운데 맞춤 없이 내용 높이만 */
const MIN_FILL = 300

function scrollParentOf(node: HTMLElement): HTMLElement {
  let cur = node.parentElement
  while (cur && cur !== document.body) {
    const { overflowY } = window.getComputedStyle(cur)
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return cur
    cur = cur.parentElement
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/**
 * 탭 아래 남은 화면 높이 — 빈 안내가 탭 바로 밑에 붙어 아래 2/3가 휑하던 것을, 남은 공간의 가운데에 세운다.
 * 스크롤 위치와 무관하게 '맨 위로 올렸을 때 화면 바닥까지'로 잰다. 요약 펼치기·창 크기 변경에 다시 잰다.
 */
function useRemainingHeight() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [height, setHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node || typeof window === 'undefined') return
    const scroller = scrollParentOf(node)
    const isRoot = scroller === document.scrollingElement || scroller === document.documentElement
    const measure = () => {
      const rect = node.getBoundingClientRect()
      const scrollerTop = isRoot ? 0 : scroller.getBoundingClientRect().top
      const viewport = isRoot ? window.innerHeight : scroller.clientHeight
      const top = rect.top - scrollerTop + scroller.scrollTop
      const room = Math.floor(viewport - top - BOTTOM_RESERVE)
      setHeight(room >= MIN_FILL ? room : null)
    }
    measure()
    window.addEventListener('resize', measure)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    const content = isRoot ? document.body : scroller.firstElementChild
    if (observer && content) observer.observe(content)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [])

  return { ref, height }
}

export function EventTabEmptyState({
  id,
  domain,
  Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  quietLinks,
  features,
  dragActive = false,
  onDragOver,
  onDragLeave,
  onDrop,
  ariaLabel,
}: EventTabEmptyStateProps) {
  const PrimaryIcon = primaryAction?.Icon ?? FiPlus
  const SecondaryIcon = secondaryAction?.Icon
  /*
   * 빈 탭 하나에 제목·설명·단추 둘·바로가기 서넛·'기록하면 채워지는 내용'이 한꺼번에 서서 무엇부터 누를지
   * 보이지 않았다. 처음엔 주 단추(+ 보조 하나)만 — 나머지 바로가기와 안내는 '다른 기록'을 눌러야 편다.
   */
  const extraCount = (quietLinks?.length ?? 0) + (features?.length ?? 0)
  const [extrasOpen, setExtrasOpen] = useState(false)
  const extrasId = useId()
  const fill = useRemainingHeight()

  return (
    <EmptyRoot
      ref={fill.ref}
      data-fill={fill.height != null || undefined}
      style={fill.height != null ? { minHeight: fill.height } : undefined}
      id={id}
      role={ariaLabel ? 'region' : undefined}
      aria-label={ariaLabel}
      $droppable={Boolean(onDrop)}
      $dragActive={dragActive}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <EmptyHero>
        <EmptyIconCircle aria-hidden $domain={domain ?? null}>
          <Icon size={26} />
        </EmptyIconCircle>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDesc>{description}</EmptyDesc>
        {(primaryAction || secondaryAction) && (
          <EmptyActions>
            {primaryAction && (
              <PrimaryBtn
                type="button"
                onClick={primaryAction.onClick}
                disabled={primaryAction.disabled}
              >
                <PrimaryIcon size={14} aria-hidden />
                {primaryAction.label}
              </PrimaryBtn>
            )}
            {secondaryAction && (
              <SecondaryBtn
                type="button"
                onClick={secondaryAction.onClick}
                disabled={secondaryAction.disabled}
              >
                {SecondaryIcon && <SecondaryIcon size={14} aria-hidden />}
                {secondaryAction.label}
              </SecondaryBtn>
            )}
          </EmptyActions>
        )}
        {extraCount > 0 && (
          <ExtrasToggle
            type="button"
            aria-expanded={extrasOpen}
            aria-controls={extrasId}
            data-open={extrasOpen || undefined}
            onClick={() => setExtrasOpen((open) => !open)}
          >
            {extrasOpen ? '접기' : '다른 기록'}
            <FiChevronDown aria-hidden />
          </ExtrasToggle>
        )}
      </EmptyHero>

      {extraCount > 0 && extrasOpen && (
        <ExtrasPanel id={extrasId}>
          {quietLinks && quietLinks.length > 0 && (
            <QuietLinkRow>
              {quietLinks.map((item) => (
                <QuietLinkBtn key={item.label} type="button" onClick={item.onClick}>
                  <FiPlus aria-hidden />
                  {item.label}
                </QuietLinkBtn>
              ))}
            </QuietLinkRow>
          )}
          {features && features.length > 0 && (
            <FeatureList aria-label="기록하면 채워지는 내용">
              {features.map((feature) => {
                const FeatureIcon = feature.Icon
                return (
                  <FeatureItem key={feature.title}>
                    <FeatureIconBox aria-hidden>
                      <FeatureIcon size={15} />
                    </FeatureIconBox>
                    <FeatureCopy>
                      <strong>{feature.title}</strong>
                      <span>{feature.description}</span>
                    </FeatureCopy>
                  </FeatureItem>
                )
              })}
            </FeatureList>
          )}
        </ExtrasPanel>
      )}
    </EmptyRoot>
  )
}

const EmptyRoot = styled.div<{ $droppable: boolean; $dragActive: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  width: 100%;
  padding: 40px 24px 32px;
  border-radius: ${RADIUS.MD};
  border: 1.5px dashed transparent;
  transition:
    border-color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  ${({ $droppable, $dragActive, theme }) =>
    $droppable &&
    $dragActive &&
    css`
      border-color: ${ledgerAccent(theme.mode)};
      background: ${ledgerAccentSubtle(theme.mode)};
    `}

  /* 남은 공간을 채울 땐 가운데 — 아래 여백을 조금 더 주어 눈으로 보는 가운데(약 45%)에 선다 */
  &[data-fill] {
    justify-content: center;
    padding-bottom: 72px;
  }

  @media (max-width: 640px) {
    padding: 32px 16px 24px;
    gap: 20px;
  }
`

const EmptyHero = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 500px;
`

/* 회색 원 안의 기본 그림 → 분야 색을 옅게 머금은 둥근 사각(스퀘어클) — 사건마다 제 색으로 반긴다 */
const EmptyIconCircle = styled.div<{ $domain: string | null }>`
  width: 64px;
  height: 64px;
  border-radius: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 18px;
  background: ${({ theme, $domain }) =>
    $domain ? withAlpha(domainAccent($domain, theme.mode), theme.mode === 'dark' ? 0.16 : 0.12) : ledgerAccentSubtle(theme.mode)};
  color: ${({ theme, $domain }) => ($domain ? domainAccent($domain, theme.mode) : ledgerAccent(theme.mode))};
  transform: rotate(-4deg);
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);

  /* 빈 화면에 마우스를 올리면 살짝 바로 선다 */
  ${EmptyRoot}:hover & {
    transform: rotate(0deg) scale(1.04);
  }

  @media (prefers-reduced-motion: reduce) {
    transform: none;
    transition: none;
  }
`

const EmptyTitle = styled.h2`
  margin: 0 0 8px;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -0.015em;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EmptyDesc = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  word-break: keep-all;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const EmptyActions = styled.div`
  margin-top: 22px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
`

const PrimaryBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 18px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? ledgerBackground('dark') : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background ${MOTION.fast} ease, opacity ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const SecondaryBtn = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 16px;
  /* 보조는 테두리 상자 대신 옅은 알약 — 주 단추(채운 알약)와 모양으로 위계가 갈린다 */
  border: 1px solid transparent;
  border-radius: 999px;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color ${MOTION.fast} ease,
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const ExtrasToggle = styled.button`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 14px;
  padding: 4px 8px;
  border: none;
  border-radius: 999px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition: color ${MOTION.fast} ease;

  svg {
    width: 13px;
    height: 13px;
    transition: transform 0.2s ease;
  }

  &[data-open] svg {
    transform: rotate(180deg);
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const ExtrasPanel = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  width: 100%;
  max-width: 720px;
`

const QuietLinkRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
`

const QuietLinkBtn = styled.button`
  appearance: none;
  border: none;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.035)')};
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px 5px 10px;
  border-radius: 999px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};

  svg {
    width: 12px;
    height: 12px;
    opacity: 0.7;
  }
  cursor: pointer;
  transition:
    color ${MOTION.fast} ease,
    background ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)')};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const FeatureList = styled.ul`
  width: 100%;
  max-width: 720px;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 32px;

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
`

const FeatureItem = styled.li`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
`

const FeatureIconBox = styled.span`
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin-top: 1px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FeatureCopy = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  strong {
    font-size: 13px;
    font-weight: 650;
    line-height: 1.4;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 12.5px;
    line-height: 1.55;
    word-break: keep-all;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`
