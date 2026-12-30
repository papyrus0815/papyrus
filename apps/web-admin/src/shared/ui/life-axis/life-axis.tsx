/**
 * 생애 축 — 인물 등록 5·6단계(재위·재임 / 학력·경력·수상)의 기록 줄이 함께 쓰는 자리표.
 * 머리(LifeAxisHead)에 태어난 해와 떠난 해가 서고, 기록 줄마다 같은 축 위에 구간(LifeTrack)이 놓인다.
 */
import type { ReactNode } from 'react'

import styled, { css } from 'styled-components'

import { type LifeAxisRange, type LifeSpan, axisPercent, lifePointYear, placeSpan } from './life-axis.lib'

export const LIFE_ROW_NARROW = '@container life-rows (max-width: 640px)'

/** 이 안의 줄들은 이름 | 축 | 기간 | 단추 네 칸을 공유한다 */
export const LifeRows = styled.div`
  container: life-rows / inline-size;
`

export const lifeRowGrid = css`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) 168px var(--life-actions, 30px);
  align-items: center;
  gap: 4px 18px;

  ${LIFE_ROW_NARROW} {
    grid-template-columns: minmax(0, 1fr) auto;
  }
`

interface LifeAxisHeadProps {
  axis: LifeAxisRange
  /** 축 위에 겹쳐 보일 구간 전부 */
  spans: ReadonlyArray<LifeSpan>
}

export function LifeAxisHead({ axis, spans }: LifeAxisHeadProps) {
  const birthLeft = axis.birth ? axisPercent(axis, axis.birth.value) : 0
  const deathLeft = axis.death ? axisPercent(axis, axis.death.value) : 100
  const isEmpty = spans.length === 0
  return (
    <HeadBox $wide={isEmpty} aria-hidden>
      <HeadLabels>
        <span>
          {axis.birth ? (
            <>
              <strong>{lifePointYear(axis.birth)}</strong> 출생
            </>
          ) : (
            '출생 미상'
          )}
        </span>
        <span>
          {axis.death ? (
            <>
              <strong>{lifePointYear(axis.death)}</strong> 사망
            </>
          ) : axis.isAlive ? (
            '지금'
          ) : (
            '사망 미상'
          )}
        </span>
      </HeadLabels>
      <HeadLine>
        <Base style={{ left: `${birthLeft}%`, right: `${100 - deathLeft}%` }} />
        {spans.map((span, index) => {
          const place = span.isPoint ? null : placeSpan(axis, span)
          return place && <Overlay key={index} style={{ left: `${place.left}%`, width: `${place.width}%` }} />
        })}
        <EndDot $filled={Boolean(axis.birth)} style={{ left: `${birthLeft}%` }} />
        <EndDot $filled={Boolean(axis.death)} style={{ left: `${deathLeft}%` }} />
      </HeadLine>
    </HeadBox>
  )
}

interface LifeTrackProps {
  axis: LifeAxisRange | null
  span: LifeSpan
  /** 구간 뒤에 옅게 깔리는 기간(나라가 있던 동안) */
  backdrop?: LifeSpan
  /** 재위처럼 두드러질 구간 */
  strong?: boolean
  /** 한 시점 기록의 표시(메달) */
  marker?: ReactNode
}

/** 기록 줄 하나의 축 — 기간 글이 옆에 있어 화면낭독기에는 숨긴다 */
export function LifeTrack({ axis, span, backdrop, strong = false, marker }: LifeTrackProps) {
  if (!axis) return <TrackBox aria-hidden />
  const place = placeSpan(axis, span)
  const point = span.isPoint ? span.start : null
  const backdropPlace = backdrop ? placeSpan(axis, backdrop) : null
  return (
    <TrackBox aria-hidden>
      <Base style={{ left: 0, right: 0 }} />
      {backdropPlace && backdropPlace.width > 0 && (
        <Backdrop
          $fade={backdropPlace.fade}
          style={{ left: `${backdropPlace.left}%`, width: `${backdropPlace.width}%` }}
        />
      )}
      {point ? (
        <Marker style={{ left: `${axisPercent(axis, point.value)}%` }}>{marker}</Marker>
      ) : (
        place && (
          <Segment
            $strong={strong}
            $fade={place.fade}
            style={{ left: `${place.left}%`, width: `${place.width}%` }}
          />
        )
      )}
    </TrackBox>
  )
}

const HeadBox = styled.div<{ $wide: boolean }>`
  grid-column: ${({ $wide }) => ($wide ? '1 / -1' : '2')};
  min-width: 0;

  ${LIFE_ROW_NARROW} {
    grid-column: 1 / -1;
  }
`

const HeadLabels = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    font-size: 13px;
    font-weight: 750;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const HeadLine = styled.div`
  position: relative;
  height: 10px;
`

const Base = styled.span`
  position: absolute;
  top: 50%;
  border-top: 1.5px solid ${({ theme }) => theme.colors.border.dark};
  transform: translateY(-50%);
`

const Overlay = styled.span`
  position: absolute;
  top: 3px;
  height: 4px;
  min-width: 4px;
  border-radius: 2px;
  background: ${({ theme }) => theme.colors.text.primary};
`

const EndDot = styled.span<{ $filled: boolean }>`
  position: absolute;
  top: 0;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 2px solid ${({ $filled, theme }) => ($filled ? theme.colors.text.primary : theme.colors.border.dark)};
  background: ${({ $filled, theme }) => ($filled ? theme.colors.text.primary : theme.colors.background.primary)};
`

const TrackBox = styled.span`
  position: relative;
  display: block;
  height: 22px;
  min-width: 0;
`

const Segment = styled.span<{ $strong: boolean; $fade: 'left' | 'right' | null }>`
  position: absolute;
  top: 6px;
  height: 10px;
  min-width: 6px;
  border-radius: 5px;
  background: ${({ $strong, theme }) => ($strong ? theme.colors.text.primary : theme.colors.text.tertiary)};
  ${({ $fade }) =>
    $fade &&
    css`
      mask-image: linear-gradient(to ${$fade}, #000 30%, transparent);
    `}
`

const Backdrop = styled.span<{ $fade: 'left' | 'right' | null }>`
  position: absolute;
  top: 3px;
  height: 16px;
  border-radius: 5px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.09)'};
  ${({ $fade }) =>
    $fade &&
    css`
      mask-image: linear-gradient(to ${$fade}, #000 30%, transparent);
    `}
`

const Marker = styled.span`
  position: absolute;
  top: 0;
  width: 22px;
  height: 22px;
  margin-left: -11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.text.primary};
  color: ${({ theme }) => theme.colors.background.primary};
`
