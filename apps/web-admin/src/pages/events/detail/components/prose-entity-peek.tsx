import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LuFlower2 } from 'react-icons/lu'

import styled, { keyframes } from 'styled-components'

import { EVENT_COUNTRY_ROLE_OPTIONS } from '@/entities/event/model/country-participant'
import {
  RADIUS,
  ledgerAccent,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { getUploadImageUrl } from '@/shared/api/upload'

import { type EventDetail, usePrefetchEventDetail } from '../use-event-detail'
import { type EventPersonEntry, personNameOf } from './actors/actors.lib'

const ENTITY_TRIGGER_SELECTOR = '.mention, .entity-link'

interface ProseEntityHoverPeekProps {
  containerRef: RefObject<HTMLElement | null>
  event: EventDetail
}

type ProsePeekPayload =
  | {
      kind: 'person'
      name: string
      avatarSrc: string | null
      countryName: string | null
      offices: string[]
      roleText: string | null
      noteText: string | null
      deathLabel: string | null
      deathViolent: boolean
    }
  | {
      kind: 'country'
      name: string
      flagEmoji: string | null
      historical: boolean
      roleLabel: string | null
      detailText: string | null
    }
  | {
      kind: 'event'
      title: string
    }

interface ProsePeekState {
  anchorRect: DOMRect
  payload: ProsePeekPayload
}

const ROLE_LABEL_BY_KEY = new Map<string, string>(
  EVENT_COUNTRY_ROLE_OPTIONS.map((option) => [option.value, option.label]),
)

/**
 * 서사 본문(배경·전개·여파) 속 인라인 인물·국가·사건 링크에 마우스를 올렸을 때
 * 읽기 흐름을 끊지 않고 즉시 맥락을 보여 주는 백과사전식 호버 미니 카드.
 * 연결된 사건 링크에 올리면 백그라운드 프리페치도 함께 수행한다.
 */
export function ProseEntityHoverPeek({ containerRef, event }: ProseEntityHoverPeekProps) {
  const prefetchEvent = usePrefetchEventDetail()
  const [peekState, setPeekState] = useState<ProsePeekState | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const activeAnchorRef = useRef<Element | null>(null)

  const personById = useMemo(() => {
    const map = new Map<string, EventPersonEntry>()
    for (const rawEntry of event.relatedPersons ?? []) {
      const entry = rawEntry as EventPersonEntry
      map.set(entry.personId, entry)
    }
    return map
  }, [event.relatedPersons])

  const countryById = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string
        flagEmoji: string | null
        historical: boolean
        roleLabel: string | null
        detailText: string | null
      }
    >()
    for (const modern of event.relatedCountries ?? []) {
      map.set(modern.id, {
        name: modern.name,
        flagEmoji: modern.flagEmoji ?? null,
        historical: false,
        roleLabel: modern.role ? (ROLE_LABEL_BY_KEY.get(modern.role) ?? null) : null,
        detailText: modern.roleDescription?.trim() || modern.note?.trim() || null,
      })
    }
    for (const historical of event.relatedHistoricalCountries ?? []) {
      map.set(historical.id, {
        name: historical.name,
        flagEmoji: null,
        historical: true,
        roleLabel: historical.role ? (ROLE_LABEL_BY_KEY.get(historical.role) ?? null) : null,
        detailText: historical.roleDescription?.trim() || historical.note?.trim() || null,
      })
    }
    return map
  }, [event.relatedCountries, event.relatedHistoricalCountries])

  const clearPeek = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
    activeAnchorRef.current = null
    setPeekState(null)
  }, [])

  const resolvePayload = useCallback(
    (triggerEl: Element): ProsePeekPayload | null => {
      const entityType =
        triggerEl.getAttribute('data-entity-type') ??
        triggerEl.getAttribute('data-type') ??
        (triggerEl.classList.contains('mention') ? 'person' : null)
      const entityId =
        triggerEl.getAttribute('data-entity-id') ?? triggerEl.getAttribute('data-id')
      const inlineLabel =
        triggerEl.textContent?.trim() ||
        triggerEl.getAttribute('data-entity-name') ||
        triggerEl.getAttribute('data-name') ||
        ''

      if (!entityType || !entityId || !inlineLabel) return null

      if (entityType === 'person') {
        const matched = personById.get(entityId)
        if (!matched) {
          return {
            kind: 'person',
            name: inlineLabel,
            avatarSrc: null,
            countryName: null,
            offices: [],
            roleText: null,
            noteText: null,
            deathLabel: null,
            deathViolent: false,
          }
        }
        const rawAvatar = matched.person?.profileImageUrl
        return {
          kind: 'person',
          name: personNameOf(matched) || inlineLabel,
          avatarSrc: rawAvatar ? getUploadImageUrl(rawAvatar) || rawAvatar : null,
          countryName: matched.participationCountryName?.trim() || null,
          offices: matched.officesAtEvent ?? [],
          roleText: matched.role?.trim() || null,
          noteText: matched.note?.trim() || null,
          deathLabel: matched.deathAtEvent?.label ?? null,
          deathViolent: Boolean(matched.deathAtEvent && matched.deathAtEvent.violent !== false),
        }
      }

      if (entityType === 'country' || entityType === 'historicalCountry') {
        const matchedCountry = countryById.get(entityId)
        return {
          kind: 'country',
          name: matchedCountry?.name ?? inlineLabel,
          flagEmoji: matchedCountry?.flagEmoji ?? null,
          historical: matchedCountry?.historical ?? entityType === 'historicalCountry',
          roleLabel: matchedCountry?.roleLabel ?? null,
          detailText: matchedCountry?.detailText ?? null,
        }
      }

      if (entityType === 'event') {
        prefetchEvent(entityId)
        return {
          kind: 'event',
          title: inlineLabel,
        }
      }

      return null
    },
    [personById, countryById, prefetchEvent],
  )

  useEffect(() => {
    const host = containerRef.current
    if (!host || typeof window === 'undefined') return undefined
    if (window.matchMedia?.('(hover: none)').matches) return undefined

    const onPointerOver = (mouseEvent: MouseEvent) => {
      const rawTarget = mouseEvent.target
      const triggerEl =
        rawTarget instanceof Element ? rawTarget.closest(ENTITY_TRIGGER_SELECTOR) : null
      if (!triggerEl || !host.contains(triggerEl)) {
        if (activeAnchorRef.current) clearPeek()
        return
      }
      if (triggerEl.closest('[data-inline-editing], [contenteditable="true"], #comments')) {
        clearPeek()
        return
      }
      if (activeAnchorRef.current === triggerEl) return

      const payload = resolvePayload(triggerEl)
      if (!payload) {
        clearPeek()
        return
      }

      activeAnchorRef.current = triggerEl
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current)
      const anchorRect = triggerEl.getBoundingClientRect()
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null
        setPeekState({ anchorRect, payload })
      }, 110)
    }

    const onPointerOut = (mouseEvent: MouseEvent) => {
      const related = mouseEvent.relatedTarget
      if (
        activeAnchorRef.current &&
        related instanceof Node &&
        activeAnchorRef.current.contains(related)
      ) {
        return
      }
      if (activeAnchorRef.current) clearPeek()
    }

    const onDismiss = () => clearPeek()

    host.addEventListener('mouseover', onPointerOver)
    host.addEventListener('mouseout', onPointerOut)
    host.addEventListener('mousedown', onDismiss)
    window.addEventListener('scroll', onDismiss, true)
    window.addEventListener('resize', onDismiss)
    return () => {
      host.removeEventListener('mouseover', onPointerOver)
      host.removeEventListener('mouseout', onPointerOut)
      host.removeEventListener('mousedown', onDismiss)
      window.removeEventListener('scroll', onDismiss, true)
      window.removeEventListener('resize', onDismiss)
    }
  }, [containerRef, clearPeek, resolvePayload])

  useEffect(
    () => () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current)
    },
    [],
  )

  if (!peekState || typeof document === 'undefined') return null

  const { anchorRect, payload } = peekState
  const cardWidth = payload.kind === 'event' ? 236 : 268
  const viewportWidth = window.innerWidth
  const clampedLeft = Math.max(
    14,
    Math.min(anchorRect.left + anchorRect.width / 2 - cardWidth / 2, viewportWidth - cardWidth - 14),
  )
  const placeAbove = anchorRect.top > 150
  const topPosition = placeAbove ? anchorRect.top - 8 : anchorRect.bottom + 8

  return createPortal(
    <Card
      $above={placeAbove}
      style={{ left: `${clampedLeft}px`, top: `${topPosition}px`, width: `${cardWidth}px` }}
      aria-hidden
    >
      {payload.kind === 'person' && (
        <>
          <HeadRow>
            <Avatar $memorial={payload.deathViolent}>
              {payload.avatarSrc ? (
                <img src={payload.avatarSrc} alt="" decoding="async" />
              ) : (
                <span>{payload.name.slice(0, 1) || '·'}</span>
              )}
            </Avatar>
            <HeadText>
              <NameText>{payload.name}</NameText>
              {(payload.countryName || payload.deathLabel) && (
                <BadgeRow>
                  {payload.countryName && <Badge>{payload.countryName}</Badge>}
                  {payload.deathLabel && (
                    <MetaSpan>
                      {payload.deathViolent ? <LuFlower2 size={10.5} aria-hidden /> : '기간 중 '}
                      <span>{payload.deathLabel}</span>
                    </MetaSpan>
                  )}
                </BadgeRow>
              )}
            </HeadText>
          </HeadRow>
          {payload.offices.length > 0 && (
            <OfficeLine>당시 {payload.offices.join(' · ')}</OfficeLine>
          )}
          {payload.roleText && <RoleLine>{payload.roleText}</RoleLine>}
          {payload.noteText && <Snippet>{payload.noteText}</Snippet>}
          <FootNote>클릭하여 인물 상세 열기</FootNote>
        </>
      )}

      {payload.kind === 'country' && (
        <>
          <HeadRow>
            {payload.flagEmoji && <FlagSpan>{payload.flagEmoji}</FlagSpan>}
            <HeadText>
              <NameText $italic={payload.historical}>{payload.name}</NameText>
              {(payload.roleLabel || payload.historical) && (
                <BadgeRow>
                  {payload.roleLabel && <Badge>{payload.roleLabel}</Badge>}
                  {payload.historical && <MetaSpan>역사 국가</MetaSpan>}
                </BadgeRow>
              )}
            </HeadText>
          </HeadRow>
          {payload.detailText && <Snippet>{payload.detailText}</Snippet>}
          <FootNote>클릭하여 국가 상세로 이동</FootNote>
        </>
      )}

      {payload.kind === 'event' && (
        <>
          <NameText>{payload.title}</NameText>
          <FootNote>클릭하여 연결된 사건 기록 열기 →</FootNote>
        </>
      )}
    </Card>,
    document.body,
  )
}

const enterAbove = keyframes`
  from {
    opacity: 0;
    transform: translateY(calc(-100% + 4px)) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(-100%) scale(1);
  }
`

const enterBelow = keyframes`
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

const Card = styled.div<{ $above: boolean }>`
  position: fixed;
  z-index: 985;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(22, 24, 31, 0.96)' : 'rgba(255, 255, 255, 0.97)'};
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 28px rgba(0, 0, 0, ${({ theme }) => (theme.mode === 'dark' ? 0.45 : 0.12)});
  transform: ${({ $above }) => ($above ? 'translateY(-100%)' : 'translateY(0)')};

  @media (prefers-reduced-motion: no-preference) {
    animation: ${({ $above }) => ($above ? enterAbove : enterBelow)} 0.18s
      cubic-bezier(0.22, 1, 0.36, 1) both;
  }
`

const HeadRow = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
`

const Avatar = styled.div<{ $memorial?: boolean }>`
  width: 34px;
  height: 34px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 13px;
  font-weight: 700;
  color: ${metaText};
  ${({ $memorial }) => ($memorial ? 'filter: grayscale(82%) contrast(0.95);' : '')}

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

const FlagSpan = styled.span`
  font-size: 20px;
  line-height: 1;
  flex-shrink: 0;
`

const HeadText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const NameText = styled.div<{ $italic?: boolean }>`
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.32;
  font-style: ${({ $italic }) => ($italic ? 'italic' : 'normal')};
  color: ${({ theme }) => theme.colors.text.primary};
`

const BadgeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
`

const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 10.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const MetaSpan = styled.span`
  font-size: 11px;
  color: ${metaText};
`

const OfficeLine = styled.div`
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.4;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const RoleLine = styled.div`
  font-size: 12px;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Snippet = styled.div`
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 11.5px;
  line-height: 1.48;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FootNote = styled.div`
  padding-top: 4px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 10.5px;
  color: ${metaText};
`
