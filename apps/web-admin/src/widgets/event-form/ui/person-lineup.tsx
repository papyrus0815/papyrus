/**
 * 참여 인물 고르기 — 그해의 인물들이 초상으로 서 있고, 누르면 사건에 들어온다.
 *
 * 예전엔 검색 칸 아래 이름 칩 세 개라 사람을 고르는 느낌이 없었다. 참여 국가 단계의 지도처럼
 * 실물(초상)이 먼저 보이고, 고른 사람은 제자리에서 진영색 테두리로 켜진다.
 */
import { useLayoutEffect, useRef, useState } from 'react'

import { FiCheck, FiUserPlus } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import * as S from '@/pages/events/create/event-create.styles'
import { getUploadImageUrl } from '@/shared/api/upload'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import type { PickerPerson } from '@/shared/ui/person-picker/person-picker.lib'

import { ageLabel, type EventMoment, LINEUP_FIRST, officeLabel } from '../lib/person-lineup-model'

/** 초상 — 사진이 없거나 깨지면 이름 첫 글자 */
export function PersonPortrait({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const url = src ? getUploadImageUrl(src) || src : null
  return (
    <Portrait aria-hidden>
      {url && broken !== url ? (
        <img src={url} alt="" loading="lazy" draggable={false} onError={() => setBroken(url)} />
      ) : (
        <span>{name.trim().charAt(0) || '?'}</span>
      )}
    </Portrait>
  )
}

/**
 * 고르면 위쪽 진영 칸에 '미배정' 줄이 생겨 초상 줄이 그만큼 밀린다 — 다음 사람을 잘못 누르게 되므로
 * 밀린 만큼 화면을 굴려 초상을 누른 자리에 붙들어 둔다.
 */
export function useHoldInPlace(chosenIds: ReadonlySet<string>) {
  const stageRef = useRef<HTMLDivElement>(null)
  const heldTopRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const stage = stageRef.current
    const heldTop = heldTopRef.current
    heldTopRef.current = null
    if (!stage || heldTop === null) return
    const moved = stage.getBoundingClientRect().top - heldTop
    if (Math.abs(moved) < 1) return
    let scroller = stage.parentElement
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement
    }
    const target = scroller ?? document.scrollingElement
    if (target) target.scrollTop += moved
  }, [chosenIds])
  const hold = () => {
    heldTopRef.current = stageRef.current?.getBoundingClientRect().top ?? null
  }
  return { stageRef, hold }
}

export function PersonLineup({
  label,
  people,
  others = [],
  moment,
  chosenIds,
  colorOf,
  onToggle,
  onCreate,
  playClickSound,
}: {
  label: string
  people: ReadonlyArray<PickerPerson>
  /** 참여국 밖의 같은 시기 인물 — 따로 펴야 보인다 */
  others?: ReadonlyArray<PickerPerson>
  moment: EventMoment | null
  chosenIds: ReadonlySet<string>
  /** 고른 인물의 진영색 — 아직 진영이 없으면 null */
  colorOf: (personId: string) => string | null
  onToggle: (person: PickerPerson) => void
  onCreate?: () => void
  playClickSound?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [othersOpen, setOthersOpen] = useState(false)
  const { stageRef, hold } = useHoldInPlace(chosenIds)
  const shown = expanded ? people : people.slice(0, LINEUP_FIRST)
  const hiddenCount = people.length - LINEUP_FIRST

  const drawFigure = (person: PickerPerson) => {
    const name = getPersonDisplayName(person)
    const chosen = chosenIds.has(person.id)
    const age = ageLabel(person, moment)
    const office = officeLabel(person, moment)
    return (
      <Figure
        key={person.id}
        type="button"
        aria-pressed={chosen}
        aria-label={`추천 인물 ${name} ${chosen ? '빼기' : '추가'}`}
        title={name}
        style={{ '--side': colorOf(person.id) ?? undefined } as React.CSSProperties}
        onClick={() => {
          hold()
          onToggle(person)
        }}
      >
        <span className="frame">
          <PersonPortrait src={person.profileImageUrl} name={name} />
          {chosen && (
            <span className="check" aria-hidden>
              <FiCheck size={12} strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="name">{name}</span>
        {office ? (
          <span className="meta office">{office}</span>
        ) : (
          person.country?.name && <span className="meta">{person.country.name}</span>
        )}
        {age && <span className="meta">{age}</span>}
      </Figure>
    )
  }

  return (
    <>
      <Stage ref={stageRef} role="group" aria-label={`${label} 추천`}>
        {shown.map(drawFigure)}
        {onCreate && (
          <Figure
            type="button"
            $blank
            aria-label={`${label} 새 인물 등록`}
            title="새 인물 등록 — 검색 목록 맨 아래 '새 인물로 빠른 등록'과 같다"
            onClick={onCreate}
          >
            <span className="frame">
              <Portrait aria-hidden $blank>
                <FiUserPlus size={22} />
              </Portrait>
            </span>
            <span className="name">새 인물 등록</span>
            <span className="meta">명단에 없는 사람</span>
          </Figure>
        )}
      </Stage>
      {(hiddenCount > 0 || others.length > 0) && (
        <MoreRow>
          {hiddenCount > 0 && (
            <MoreButton
              type="button"
              aria-label={expanded ? '추천 인물 접기' : `추천 인물 ${hiddenCount}건 더 보기`}
              onClick={() => {
                playClickSound?.()
                setExpanded((previous) => !previous)
              }}
            >
              {expanded ? '접기' : `${hiddenCount}명 더 보기`}
            </MoreButton>
          )}
          {others.length > 0 && (
            <MoreButton
              type="button"
              aria-expanded={othersOpen}
              onClick={() => {
                playClickSound?.()
                setOthersOpen((previous) => !previous)
              }}
            >
              같은 시기 다른 나라 {others.length}명 {othersOpen ? '접기' : '보기'}
            </MoreButton>
          )}
        </MoreRow>
      )}
      {othersOpen && others.length > 0 && (
        <Stage role="group" aria-label={`${label} 같은 시기 다른 나라`}>
          {others.map(drawFigure)}
        </Stage>
      )}
    </>
  )
}

export const Stage = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 14px 12px;

  @media (max-width: 640px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px 10px;
  }
`

export const Portrait = styled.span<{ $blank?: boolean }>`
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: inherit;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 26px;
  font-weight: 700;
  background: ${({ $blank, theme }) =>
    $blank
      ? 'transparent'
      : theme.mode === 'dark'
        ? '#26262a'
        : '#eef0f4'};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
  }
`

export const Figure = styled.button<{ $blank?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;

  .frame {
    position: relative;
    display: block;
    aspect-ratio: 1 / 1.12;
    margin-bottom: 7px;
    border-radius: 14px;
    box-shadow: 0 0 0 1px ${({ theme }) => S.getC(theme).border.light};
    transition: box-shadow 0.14s ease;
  }
  ${({ $blank, theme }) =>
    $blank &&
    css`
      .frame {
        box-shadow: none;
        border: 1px dashed ${theme.colors.border.default};
      }
    `}

  .check {
    position: absolute;
    right: 7px;
    bottom: 7px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: #ffffff;
    background: var(--side, #52525b);
    box-shadow: 0 0 0 2px #ffffff;
  }

  .name {
    overflow: hidden;
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 13px;
    font-weight: 650;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  .meta {
    overflow: hidden;
    margin-top: 1px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11.5px;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .office {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    color: ${({ theme }) => theme.colors.text.secondary};
    white-space: normal;
    word-break: keep-all;
  }

  &:hover .frame {
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.text.tertiary};
  }
  &[aria-pressed='true'] .frame {
    box-shadow: 0 0 0 3px var(--side, ${({ theme }) => theme.colors.text.secondary});
  }
  &&:focus,
  &&:focus-visible {
    outline: none;
    box-shadow: none;
  }
  &:focus-visible .frame {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 4px;
  }
`

const MoreRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
`

const MoreButton = styled.button`
  height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
