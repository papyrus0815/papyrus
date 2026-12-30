/**
 * 가족 단계의 가계도 — 부모 · 본인 · 배우자 · 형제자매 · 자녀의 자리.
 * 빈 자리는 점선 얼굴과 점선 이음줄로 비어 있고, 사람을 고르면 얼굴이 들어오며 줄이 이어진다.
 * 고르는 칸(InlineSearchSelect)은 호출부(FamilySection)가 자리 안에 넣어 준다.
 */
import React from 'react'

import { FiUser } from 'react-icons/fi'
import styled, { type DefaultTheme, css } from 'styled-components'

import type { PersonResponseDto } from '@/shared/api/persons'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { getUploadImageUrl } from '@/shared/api/upload'

import { personLifespanLabel } from '../relation-search-options'

const FACE = 56
const SELF_FACE = 76
/** 세대 사이 이음줄 높이 */
const STEM = 26
const NARROW = '@container family-tree (max-width: 620px)'

export function personPhotoUrl(person: PersonResponseDto | null | undefined): string | null {
  const raw = person?.profileImageUrl?.trim()
  return raw ? getUploadImageUrl(raw) || raw : null
}

function Face({ src, name, size }: { src: string | null; name: string; size: number }) {
  return (
    <FaceCircle $size={size} $filled={Boolean(name)} aria-hidden>
      {src ? <img src={src} alt="" loading="lazy" /> : name ? name.trim().charAt(0) : <FiUser />}
    </FaceCircle>
  )
}

interface FamilySeatProps {
  label: string
  person: PersonResponseDto | null
  /** 이음줄이 뻗는 쪽 */
  side: 'left' | 'right'
  children: React.ReactNode
}

/** 부모 자리 — 얼굴 아래에 고르는 칸 */
export function ParentSeat({ label, person, side, children }: FamilySeatProps) {
  return (
    <ParentSeatBox $side={side} $filled={Boolean(person)}>
      <Face src={personPhotoUrl(person)} name={person ? getPersonDisplayName(person) : ''} size={FACE} />
      <SeatLabel>{label}</SeatLabel>
      {children}
      <SeatMeta>{person ? seatMeta(person) : ''}</SeatMeta>
    </ParentSeatBox>
  )
}

/** 배우자 자리 — 얼굴 옆에 고르는 칸 */
export function SpouseSeat({
  label,
  person,
  children,
  action,
}: Omit<FamilySeatProps, 'side'> & { action?: React.ReactNode }) {
  return (
    <SpouseSeatBox $filled={Boolean(person)}>
      <Face src={personPhotoUrl(person)} name={person ? getPersonDisplayName(person) : ''} size={FACE} />
      <div>
        <SeatLabel>{label}</SeatLabel>
        {children}
        {(person || action) && (
          <SpouseFoot>
            <SeatMeta>{person ? seatMeta(person) : ''}</SeatMeta>
            {action}
          </SpouseFoot>
        )}
      </div>
    </SpouseSeatBox>
  )
}

function seatMeta(person: PersonResponseDto): string {
  return [personLifespanLabel(person), person.country?.name].filter(Boolean).join(' · ')
}

export function SelfNode({ name, photoUrl, years }: { name: string; photoUrl: string | null; years: string }) {
  return (
    <>
      <Face src={photoUrl} name={name} size={SELF_FACE} />
      <SelfName data-empty={!name || undefined}>{name || '이 인물'}</SelfName>
      {years && <SeatMeta>{years}</SeatMeta>}
    </>
  )
}

const RELATIVES_SHOWN = 6

/** 이미 이어져 있는 사람들(형제자매·자녀) — 보여 주기만 한다 */
export function RelativeFaces({ title, people }: { title: string; people: PersonResponseDto[] }) {
  if (people.length === 0) return null
  const hiddenCount = people.length - RELATIVES_SHOWN
  return (
    <>
      <SeatLabel as="h4">{`${title} ${people.length}명`}</SeatLabel>
      <RelativeList aria-label={title}>
        {people.slice(0, RELATIVES_SHOWN).map((person) => {
          const name = getPersonDisplayName(person)
          return (
            <li key={person.id} title={[name, personLifespanLabel(person)].filter(Boolean).join(' · ')}>
              <Face src={personPhotoUrl(person)} name={name} size={38} />
              <span>{name}</span>
            </li>
          )
        })}
      </RelativeList>
      {hiddenCount > 0 && <SeatMeta>외 {hiddenCount}명</SeatMeta>}
    </>
  )
}

/** 이어진 줄은 실선, 빈 자리로 가는 줄은 점선 */
const line = (theme: DefaultTheme, isFilled: boolean) =>
  isFilled ? `solid ${theme.colors.text.tertiary}` : `dashed ${theme.colors.border.dark}`

const lineColor = css<{ $filled?: boolean }>`
  ${({ theme, $filled = true }) => line(theme, $filled)}
`

export const Tree = styled.div`
  container: family-tree / inline-size;
  position: relative;
  margin-top: 8px;
`

export const Generation = styled.div<{ $split: boolean }>`
  display: grid;
  grid-template-columns: ${({ $split }) => ($split ? '1fr 1fr' : 'minmax(0, 600px)')};
  justify-content: center;

  ${NARROW} {
    grid-template-columns: minmax(0, 1fr);
  }
`

/** 부부 한 쌍 — 두 얼굴을 잇는 가로줄 가운데서 아래로 줄기가 내려간다 */
export const Couple = styled.div<{ $filled: boolean }>`
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding-bottom: ${STEM - 8}px;

  &::after {
    content: '';
    position: absolute;
    left: 50%;
    top: ${FACE / 2}px;
    bottom: 0;
    border-left: 1.5px ${lineColor};
  }
  & + & {
    ${NARROW} {
      padding-top: 16px;

      &::after {
        top: 0;
      }
    }
  }
`

/** 친부모와 양부모, 두 줄기를 본인 위에서 모은다 */
export const Junction = styled.div<{ $filled: boolean }>`
  display: grid;
  grid-template-columns: 1fr 1fr;
  margin: 0 25% -1.5px;

  &::before,
  &::after {
    content: '';
    border-top: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};
  }
  &::after {
    border-top: 1.5px ${lineColor};
  }
  ${NARROW} {
    display: none;
  }
`

export const AdoptiveToggle = styled.button`
  position: absolute;
  top: 0;
  right: 0;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: none;
    border-radius: 6px;
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }
  ${NARROW} {
    position: static;
    display: flex;
    margin: 0 0 8px auto;
  }
`

const FaceCircle = styled.span<{ $size: number; $filled: boolean }>`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: 50%;
  overflow: hidden;
  border: 1.5px ${lineColor};
  background: ${({ theme, $filled }) => ($filled ? theme.colors.background.secondary : 'transparent')};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: ${({ $size }) => Math.round($size * 0.38)}px;
  font-weight: 700;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
  }
`

const SeatLabel = styled.span`
  margin: 0;
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SeatMeta = styled.span`
  min-height: 16px;
  font-size: 11.5px;
  line-height: 16px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

/** 자리는 좁아도 후보 목록은 이름·생몰년이 읽히는 폭으로 */
const wideList = (side: 'left' | 'right') => css`
  [role='listbox'] {
    width: max(100%, min(340px, 82vw));
    left: ${side === 'left' ? '0' : 'auto'};
    right: ${side === 'left' ? 'auto' : '0'};
  }
`

const ParentSeatBox = styled.div<{ $side: 'left' | 'right'; $filled: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 0 14px;
  text-align: center;
  ${({ $side }) => wideList($side)}

  &::before {
    content: '';
    position: absolute;
    top: ${FACE / 2}px;
    left: ${({ $side }) => ($side === 'left' ? `calc(50% + ${FACE / 2 + 6}px)` : '0')};
    right: ${({ $side }) => ($side === 'left' ? '0' : `calc(50% + ${FACE / 2 + 6}px)`)};
    border-top: 1.5px ${lineColor};
  }
  input {
    text-align: left;
  }
  ${NARROW} {
    padding: 0 8px;
  }
`

/** 형제자매 | 본인 | 배우자 */
export const SelfRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px minmax(0, 1fr);
  align-items: start;

  /* 큰 등록 창처럼 조금 좁으면 가운데를 줄여 배우자 칸을 넓힌다 */
  @container family-tree (max-width: 820px) {
    grid-template-columns: minmax(0, 1fr) 240px minmax(0, 1fr);
  }
  ${NARROW} {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }
`

export const SelfCell = styled.div<{ $hasParent: boolean; $hasSpouse: boolean }>`
  position: relative;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding-top: ${STEM}px;
  text-align: center;

  /* 부모에게서 내려온 줄기 */
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    height: ${STEM}px;
    border-left: 1.5px ${({ theme, $hasParent }) => line(theme, $hasParent)};
  }
  /* 배우자에게 가는 줄 */
  &::after {
    content: '';
    position: absolute;
    top: ${STEM + SELF_FACE / 2}px;
    left: calc(50% + ${SELF_FACE / 2 + 6}px);
    right: 0;
    border-top: 1.5px ${({ theme, $hasSpouse }) => line(theme, $hasSpouse)};
  }
  ${NARROW} {
    order: 1;

    &::after {
      display: none;
    }
  }
`

/** 배우자가 여럿이라 줄이 길어져도 본인에게서 자녀까지 이어지게 남는 높이를 채운다 */
export const ChildStem = styled.span`
  flex: 1;
  margin: 8px 0 0 1.5px;
  border-left: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};

  ${NARROW} {
    display: none;
  }
`

const SelfName = styled.strong`
  margin-top: 4px;
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};

  &[data-empty] {
    font-weight: 500;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

export const SpouseCell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: ${STEM + SELF_FACE / 2 - FACE / 2}px;

  ${NARROW} {
    order: 2;
    padding-top: 0;
  }
`

const SpouseSeatBox = styled.div<{ $filled: boolean }>`
  position: relative;
  display: flex;
  gap: 12px;
  padding-left: 26px;
  ${wideList('right')}

  /* 본인에게서 오는 줄 */
  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: ${FACE / 2}px;
    width: 20px;
    border-top: 1.5px ${lineColor};
  }
  /* 다음 배우자로 내려가는 줄 */
  &:not(:last-child)::after {
    content: '';
    position: absolute;
    left: 0;
    top: ${FACE / 2}px;
    bottom: -${16 + FACE / 2}px;
    border-left: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};
  }
  & > div {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  ${NARROW} {
    padding-left: 0;

    &::before,
    &:not(:last-child)::after {
      display: none;
    }
  }
`

const SpouseFoot = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2px 10px;
`

/** 부모 줄기에서 갈라져 나온 형제자매 */
export const SiblingCell = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: ${STEM + 8}px 12px 0 0;

  &:empty {
    display: none;
  }
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    right: -140px;

    @container family-tree (max-width: 820px) {
      right: -120px;
    }
    height: ${STEM}px;
    border-top: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};
    border-left: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};
    border-top-left-radius: 10px;
  }
  ${NARROW} {
    order: 3;
    padding: 0;

    &::before {
      display: none;
    }
  }
`

export const ChildrenRow = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: ${STEM + 10}px;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    height: ${STEM + 4}px;
    border-left: 1.5px solid ${({ theme }) => theme.colors.text.tertiary};
  }
  /* 한 줄로 쌓이면 바로 위가 형제자매라 줄기가 엉뚱한 사람에게서 내려온다 */
  ${NARROW} {
    padding-top: 18px;

    &::before {
      display: none;
    }
  }
`

const RelativeList = styled.ul`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 76px;
    font-size: 11.5px;
    line-height: 1.35;
    text-align: center;
    word-break: keep-all;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`
