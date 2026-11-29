/**
 * 상위 연대기 인터랙티브 스텝퍼 (ParentFlowStrip).
 *
 * 의미 불명확한 실선 하나 대신, 상위 사건에 속한 전체 하위 사건(1..N)을
 * 시간축 위의 마디(Node)로 시각화한다:
 *  - 마디 위를 마우스로 훑으면(Scrubbing) 해당 순번·날짜·사건명이 즉시 하단 프리뷰 바에 표시되고,
 *    클릭 한 번으로 시간 여행하듯 그 사건으로 건너뛴다.
 *  - 평소에는 바로 앞·뒤 하위 사건 빠른 이동 버튼('[', ']' 단축키 지원)을 보여 준다.
 *  - 가로줄(border-top/bottom) 없이 은은한 서피스 카드 하나로 깔끔하게 묶는다.
 */
import { useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiArrowRight,
  FiArrowUpRight,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
} from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import styled, { keyframes } from 'styled-components'

import { eventDomainDef } from '@/entities/event/model/event-domain'
import {
  DIGIT_DISPLAY,
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHoverFill,
  ledgerSubtleFill,
  withAlpha,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { eventKeys } from '@/shared/api/event-query-keys'
import { getEventsByParentId } from '@/shared/api/events'
import { pathKeys } from '@/shared/router'

import { type EventDetail, usePrefetchEventDetail } from '../use-event-detail'
import type { EventPhase } from './event-phase.lib'
import { buildParentFlowLayout, type FlowStepItem } from './parent-flow-strip.lib'

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable || Boolean(target.closest('[contenteditable="true"]'))
}

export function ParentFlowStrip({ event }: { event: EventDetail }) {
  const parent = event.parentEvent
  const prefetchEvent = usePrefetchEventDetail()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [scrubStep, setScrubStep] = useState<FlowStepItem | null>(null)

  useEffect(() => {
    setDrawerOpen(false)
    setScrubStep(null)
  }, [event.id])

  const { data: siblings = [] } = useQuery({
    queryKey: eventKeys.siblings(event.parentEventId),
    queryFn: () => getEventsByParentId(event.parentEventId as string),
    enabled: Boolean(event.parentEventId),
    staleTime: 60_000,
  })

  const layout = useMemo(() => {
    if (!parent) return null
    return buildParentFlowLayout(
      {
        id: parent.id,
        title: parent.title,
        startDate: parent.startDate,
        startDatePrecision: parent.startDatePrecision,
        endDate: parent.endDate,
        endDatePrecision: parent.endDatePrecision,
        phases: (parent.phases ?? []) as EventPhase[],
      },
      siblings,
      {
        id: event.id,
        title: event.title,
        startDate: event.startDate,
        startDatePrecision: event.startDatePrecision,
        endDate: event.endDate,
        endDatePrecision: event.endDatePrecision,
        phaseId: (event as { phaseId?: string | null }).phaseId ?? null,
      },
    )
  }, [parent, siblings, event])

  const prevStep = layout && layout.position > 1 ? layout.steps[layout.position - 2] : null
  const nextStep = layout && layout.position < layout.count ? layout.steps[layout.position] : null

  useEffect(() => {
    if (!prevStep && !nextStep) return undefined
    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey) return
      if (isEditableElement(keyEvent.target)) return
      if (document.querySelector('[role="dialog"]')) return
      if (keyEvent.key === '[' && prevStep) {
        keyEvent.preventDefault()
        navigate(pathKeys.events.detail(prevStep.id), { viewTransition: true })
      } else if (keyEvent.key === ']' && nextStep) {
        keyEvent.preventDefault()
        navigate(pathKeys.events.detail(nextStep.id), { viewTransition: true })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prevStep, nextStep, navigate])

  if (!parent || !layout) return null

  const domain = eventDomainDef(event.domain)
  const accentLight = domain.color
  const accentDark = domain.dark ?? domain.color
  const fillPct =
    layout.count > 1
      ? Math.round(((layout.position - 1) / (layout.count - 1)) * 100)
      : 100

  const parentTooltip = layout.parentSpanLabel
    ? `${parent.title} (${layout.parentSpanLabel})`
    : parent.title

  const parentFlowHref =
    parent.kind === 'SINGLE'
      ? `${pathKeys.events.detail(parent.id)}#narrative`
      : `${pathKeys.events.detail(parent.id)}?tab=survey`

  /* 마디가 너무 많을 때(> 36건)는 현재 사건 주변 32개 창을 보여 주고 양끝 생략 표시 */
  const MAX_VISIBLE_NODES = 36
  const windowedSteps = useMemo(() => {
    if (layout.steps.length <= MAX_VISIBLE_NODES) {
      return { items: layout.steps, clippedStart: false, clippedEnd: false }
    }
    const half = Math.floor(MAX_VISIBLE_NODES / 2)
    const startIdx = Math.max(
      0,
      Math.min(layout.position - 1 - half, layout.steps.length - MAX_VISIBLE_NODES),
    )
    const endIdx = startIdx + MAX_VISIBLE_NODES
    return {
      items: layout.steps.slice(startIdx, endIdx),
      clippedStart: startIdx > 0,
      clippedEnd: endIdx < layout.steps.length,
    }
  }, [layout.steps, layout.position])

  return (
    <Pod aria-label={`상위 사건 ${parent.title}의 하위 사건 흐름`}>
      <Head>
        <Where>
          <ParentBadgeLink
            to={pathKeys.events.detail(parent.id)}
            viewTransition
            onMouseEnter={() => prefetchEvent(parent.id)}
            onFocus={() => prefetchEvent(parent.id)}
            title={parentTooltip}
          >
            {parent.title}
          </ParentBadgeLink>

          <SequenceToggle
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="parent-flow-drawer"
            onClick={() => setDrawerOpen((open) => !open)}
            title="클릭하여 전체 하위 사건 목차 펼치기/접기"
          >
            <span>
              연대기 <Num>{layout.count}</Num>건 중{' '}
              <CurrentPos $color={accentLight} $colorDark={accentDark}>
                {layout.position}번째
              </CurrentPos>
            </span>
            <ChevronIcon $open={drawerOpen} aria-hidden />
          </SequenceToggle>

          {layout.relativeTiming && <TimingPill>{layout.relativeTiming}</TimingPill>}
          {layout.phase && <SubtleMeta>· {layout.phase}</SubtleMeta>}
        </Where>

        <OverviewJumpLink
          to={parentFlowHref}
          viewTransition
          onMouseEnter={() => prefetchEvent(parent.id)}
          onFocus={() => prefetchEvent(parent.id)}
          title={`${parent.title}의 하위 사건 전체 조망 보기`}
        >
          전체 흐름
          <FiArrowUpRight size={12} aria-hidden />
        </OverviewJumpLink>
      </Head>

      {/* 인터랙티브 타임라인 스텝퍼 트랙 — 마우스로 각 마디를 훑으면 날짜·사건명을 즉시 미리 보여 준다 */}
      {layout.count > 1 && (
        <StepperStage onMouseLeave={() => setScrubStep(null)}>
          <StepperTrackWrap>
            <StepperRail aria-hidden>
              <StepperRailFill
                $color={accentLight}
                $colorDark={accentDark}
                style={{ width: `${fillPct}%` }}
              />
            </StepperRail>
            <StepperNodes role="list" aria-label="시간순 연대기 마디 탐색">
              {windowedSteps.clippedStart && <ClipEllipsis aria-hidden>…</ClipEllipsis>}
              {windowedSteps.items.map((step) => {
                const isScrubbed = scrubStep?.id === step.id
                const stepLabel = `${step.order}/${layout.count} ${step.shortDate ? `(${step.shortDate}) ` : ''}${step.title}`
                if (step.current) {
                  return (
                    <StepNodeSlot key={step.id} role="listitem">
                      <CurrentNodePin
                        $color={accentLight}
                        $colorDark={accentDark}
                        title={`${stepLabel} — 현재 보고 있는 사건`}
                        onMouseEnter={() => setScrubStep(null)}
                      >
                        <span>{step.order}</span>
                      </CurrentNodePin>
                    </StepNodeSlot>
                  )
                }
                const nodeState: 'past' | 'future' =
                  step.order < layout.position ? 'past' : 'future'
                return (
                  <StepNodeSlot key={step.id} role="listitem">
                    <StepNodeLink
                      to={pathKeys.events.detail(step.id)}
                      viewTransition
                      aria-label={stepLabel}
                      $state={nodeState}
                      $scrubbed={isScrubbed}
                      $color={accentLight}
                      $colorDark={accentDark}
                      onMouseEnter={() => {
                        setScrubStep(step)
                        prefetchEvent(step.id)
                      }}
                      onFocus={() => {
                        setScrubStep(step)
                        prefetchEvent(step.id)
                      }}
                      onBlur={() => setScrubStep(null)}
                    >
                      <StepDot
                        $state={nodeState}
                        $scrubbed={isScrubbed}
                        $color={accentLight}
                        $colorDark={accentDark}
                      />
                    </StepNodeLink>
                  </StepNodeSlot>
                )
              })}
              {windowedSteps.clippedEnd && <ClipEllipsis aria-hidden>…</ClipEllipsis>}
            </StepperNodes>
          </StepperTrackWrap>

          {scrubStep && !scrubStep.current ? (
            <ScrubPreviewLink
              key={scrubStep.id}
              to={pathKeys.events.detail(scrubStep.id)}
              viewTransition
              $color={accentLight}
              $colorDark={accentDark}
            >
              <ScrubBadge $color={accentLight} $colorDark={accentDark}>
                {scrubStep.order}번째
              </ScrubBadge>
              {scrubStep.shortDate && <ScrubDate>{scrubStep.shortDate}</ScrubDate>}
              <ScrubTitle>{scrubStep.title}</ScrubTitle>
              <ScrubAction>
                이동 <FiArrowRight size={11} aria-hidden />
              </ScrubAction>
            </ScrubPreviewLink>
          ) : (
            (prevStep || nextStep) && (
              <NeighborRow>
                {prevStep ? (
                  <NeighborLink
                    to={pathKeys.events.detail(prevStep.id)}
                    viewTransition
                    onMouseEnter={() => prefetchEvent(prevStep.id)}
                    onFocus={() => prefetchEvent(prevStep.id)}
                    title={
                      prevStep.dateLabel
                        ? `${prevStep.order}/${layout.count} · ${prevStep.title} (${prevStep.dateLabel}) — 단축키 [`
                        : `${prevStep.order}/${layout.count} · ${prevStep.title} — 단축키 [`
                    }
                    aria-label={`이전 하위 사건: ${prevStep.title}`}
                  >
                    <FiChevronLeft aria-hidden />
                    <OrderNum>{prevStep.order}</OrderNum>
                    <NeighborTitle>{prevStep.title}</NeighborTitle>
                    <KeyHint aria-hidden>[</KeyHint>
                  </NeighborLink>
                ) : (
                  <span aria-hidden />
                )}

                {nextStep && (
                  <NeighborLink
                    to={pathKeys.events.detail(nextStep.id)}
                    viewTransition
                    $alignEnd
                    onMouseEnter={() => prefetchEvent(nextStep.id)}
                    onFocus={() => prefetchEvent(nextStep.id)}
                    title={
                      nextStep.dateLabel
                        ? `${nextStep.order}/${layout.count} · ${nextStep.title} (${nextStep.dateLabel}) — 단축키 ]`
                        : `${nextStep.order}/${layout.count} · ${nextStep.title} — 단축키 ]`
                    }
                    aria-label={`다음 하위 사건: ${nextStep.title}`}
                  >
                    <KeyHint aria-hidden>]</KeyHint>
                    <OrderNum>{nextStep.order}</OrderNum>
                    <NeighborTitle>{nextStep.title}</NeighborTitle>
                    <FiChevronRight aria-hidden />
                  </NeighborLink>
                )}
              </NeighborRow>
            )
          )}
        </StepperStage>
      )}

      <DrawerOuter id="parent-flow-drawer" $open={drawerOpen}>
        <DrawerInner>
          <DrawerList role="list" aria-label={`${parent.title} 하위 사건 전체 목록`}>
            {layout.steps.map((step) => (
              <li key={step.id}>
                {step.current ? (
                  <DrawerCurrentItem aria-current="page">
                    <DrawerOrder $current>{String(step.order).padStart(2, '0')}</DrawerOrder>
                    {step.shortDate && <DrawerDate>{step.shortDate}</DrawerDate>}
                    <DrawerTitle $current>{step.title}</DrawerTitle>
                  </DrawerCurrentItem>
                ) : (
                  <DrawerItemLink
                    to={pathKeys.events.detail(step.id)}
                    viewTransition
                    onMouseEnter={() => prefetchEvent(step.id)}
                    onFocus={() => prefetchEvent(step.id)}
                  >
                    <DrawerOrder>{String(step.order).padStart(2, '0')}</DrawerOrder>
                    {step.shortDate && <DrawerDate>{step.shortDate}</DrawerDate>}
                    <DrawerTitle>{step.title}</DrawerTitle>
                  </DrawerItemLink>
                )}
              </li>
            ))}
          </DrawerList>
        </DrawerInner>
      </DrawerOuter>
    </Pod>
  )
}

const scrubFade = keyframes`
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
`

const Pod = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 4px 0 0;
  padding: 11px 14px;
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};

  @container eventdetail (max-width: 639px) {
    gap: 7px;
    padding: 10px 12px;
  }
`

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  font-size: 12.5px;
  line-height: 1.45;
`

const Where = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
`

const ParentBadgeLink = styled(Link)`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

const SequenceToggle = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border: none;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => theme.colors.background.primary};
  font: inherit;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const ChevronIcon = styled(FiChevronDown)<{ $open: boolean }>`
  width: 12px;
  height: 12px;
  color: ${metaText};
  transform: rotate(${({ $open }) => ($open ? '180deg' : '0deg')});
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Num = styled.span`
  ${DIGIT_DISPLAY}
  font-weight: 600;
`

const CurrentPos = styled.strong<{ $color: string; $colorDark: string }>`
  ${DIGIT_DISPLAY}
  font-weight: 800;
  color: ${({ theme, $color, $colorDark }) =>
    theme.mode === 'dark' ? $colorDark : $color};
`

const TimingPill = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)'};
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${metaText};
`

const SubtleMeta = styled.span`
  color: ${metaText};
  font-size: 12px;
  font-variant-numeric: tabular-nums;
`

const OverviewJumpLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 600;
  color: ${metaText};
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.15s ease;

  svg {
    transition: transform 0.16s ease;
  }

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => ledgerAccent(theme.mode)};

    svg {
      transform: translate(1.5px, -1.5px);
    }
  }
`

const StepperStage = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const StepperTrackWrap = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  height: 22px;
`

const StepperRail = styled.div`
  position: absolute;
  left: 6px;
  right: 6px;
  top: 50%;
  height: 2px;
  transform: translateY(-50%);
  border-radius: 2px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)'};
  pointer-events: none;
`

const StepperRailFill = styled.div<{ $color: string; $colorDark: string }>`
  height: 100%;
  border-radius: 2px;
  background: ${({ theme, $color, $colorDark }) =>
    theme.mode === 'dark' ? $colorDark : $color};
  opacity: 0.75;
  transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
`

const StepperNodes = styled.ol`
  position: relative;
  z-index: 1;
  list-style: none;
  margin: 0;
  padding: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const StepNodeSlot = styled.li`
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 0;
  min-width: 0;

  &:first-child {
    justify-content: flex-start;
    flex: 0 0 auto;
  }
  &:last-child {
    justify-content: flex-end;
    flex: 0 0 auto;
  }
`

const ClipEllipsis = styled.span`
  font-size: 11px;
  color: ${metaText};
  padding: 0 3px;
`

const CurrentNodePin = styled.span<{ $color: string; $colorDark: string }>`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 5px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme, $color, $colorDark }) =>
    theme.mode === 'dark' ? $colorDark : $color};
  color: #ffffff;
  font-size: 10.5px;
  font-weight: 800;
  box-shadow: 0 0 0 3px
    ${({ theme, $color, $colorDark }) =>
      withAlpha(theme.mode === 'dark' ? $colorDark : $color, 0.24)};
  user-select: none;
`

const StepNodeLink = styled(Link)<{
  $state: 'past' | 'future'
  $scrubbed: boolean
  $color: string
  $colorDark: string
}>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 22px;
  text-decoration: none;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    border-radius: 50%;
  }
`

const StepDot = styled.span<{
  $state: 'past' | 'future'
  $scrubbed: boolean
  $color: string
  $colorDark: string
}>`
  width: ${({ $scrubbed }) => ($scrubbed ? '10px' : '7px')};
  height: ${({ $scrubbed }) => ($scrubbed ? '10px' : '7px')};
  border-radius: 50%;
  background: ${({ theme, $state, $scrubbed, $color, $colorDark }) => {
    const domainColor = theme.mode === 'dark' ? $colorDark : $color
    if ($scrubbed) return domainColor
    if ($state === 'past') return withAlpha(domainColor, theme.mode === 'dark' ? 0.72 : 0.62)
    return theme.mode === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)'
  }};
  box-shadow: ${({ theme, $scrubbed, $color, $colorDark }) =>
    $scrubbed
      ? `0 0 0 3px ${withAlpha(theme.mode === 'dark' ? $colorDark : $color, 0.22)}`
      : 'none'};
  transition:
    width 0.16s cubic-bezier(0.22, 1, 0.36, 1),
    height 0.16s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.15s ease,
    box-shadow 0.16s ease;
`

const ScrubPreviewLink = styled(Link)<{ $color: string; $colorDark: string }>`
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 25px;
  padding: 3px 8px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => theme.colors.background.primary};
  text-decoration: none;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (prefers-reduced-motion: no-preference) {
    animation: ${scrubFade} 0.15s ease both;
  }
`

const ScrubBadge = styled.span<{ $color: string; $colorDark: string }>`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 800;
  color: ${({ theme, $color, $colorDark }) =>
    theme.mode === 'dark' ? $colorDark : $color};
`

const ScrubDate = styled.span`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 11.5px;
  color: ${metaText};
`

const ScrubTitle = styled.span`
  flex: 1;
  min-width: 0;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ScrubAction = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const DrawerOuter = styled.div<{ $open: boolean }>`
  display: grid;
  grid-template-rows: ${({ $open }) => ($open ? '1fr' : '0fr')};
  opacity: ${({ $open }) => ($open ? 1 : 0)};
  transition:
    grid-template-rows 0.26s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.2s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const DrawerInner = styled.div`
  overflow: hidden;
`

const DrawerList = styled.ol`
  list-style: none;
  margin: 4px 0 2px;
  padding: 6px;
  max-height: 216px;
  overflow-y: auto;
  scrollbar-width: thin;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => theme.colors.background.primary};
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 14px;

  @container eventdetail (max-width: 680px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const drawerRowShared = `
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
  padding: 4px 6px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 1.45;
`

const DrawerItemLink = styled(Link)`
  ${drawerRowShared}
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const DrawerCurrentItem = styled.span`
  ${drawerRowShared}
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
`

const DrawerOrder = styled.span<{ $current?: boolean }>`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: ${({ $current, theme }) => ($current ? ledgerAccent(theme.mode) : metaText({ theme }))};
`

const DrawerDate = styled.span`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 10.5px;
  color: ${metaText};
`

const DrawerTitle = styled.span<{ $current?: boolean }>`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: ${({ $current }) => ($current ? 700 : 450)};
`

const NeighborRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  min-height: 25px;
  align-items: center;
  width: 100%;
`

const KeyHint = styled.kbd`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 10px;
  line-height: 15px;
  color: ${metaText};
  opacity: 0;
  transition: opacity 0.15s ease;

  @media (hover: none), (max-width: 768px) {
    display: none;
  }
`

const NeighborLink = styled(Link)<{ $alignEnd?: boolean }>`
  grid-column: ${({ $alignEnd }) => ($alignEnd ? '2' : '1')};
  display: inline-flex;
  align-items: center;
  justify-content: ${({ $alignEnd }) => ($alignEnd ? 'flex-end' : 'flex-start')};
  gap: 5px;
  min-width: 0;
  padding: 2px 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;
  transition: color 0.15s ease;

  svg {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    color: ${metaText};
    transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), color 0.15s ease;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};

    svg {
      color: ${({ theme }) => ledgerAccent(theme.mode)};
      transform: translateX(${({ $alignEnd }) => ($alignEnd ? '3px' : '-3px')});
    }

    ${KeyHint} {
      opacity: 0.75;
    }
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

const OrderNum = styled.span`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};
`

const NeighborTitle = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`
