/**
 * 전환 판 칸의 '+ 나라' 단추 — 누르면 아직 역할이 없는 참여국 목록이 떠서 하나를 고르면 그 칸에 들어간다.
 *
 * 예전엔 판 아래에 '참여국 빠른 배정' 줄이 따로 있었다(나라마다 손잡이·이름·[+ 성립]·[+ 소멸]).
 * 5개국이면 작은 단추가 15개쯤 두 줄로 넘쳐, 결과(판)보다 조작 줄이 더 빽빽해 시선이 흩어졌다.
 * 이제 칸이 스스로 '여기에 넣기'를 갖고, 판은 '무엇 → 사건 → 무엇' 한 장으로 읽힌다.
 * 건국·멸망(detail-statehood)과 선전포고(detail-war-declaration)가 함께 쓴다.
 */
import { FiPlus } from 'react-icons/fi'
import styled from 'styled-components'

import { PopoverMenu } from '@/shared/ui/popover-menu'

export interface LaneCandidate {
  id: string
  name: string
  historical: boolean
}

interface LaneAddMenuProps {
  /** 칸 이름 — '성립'·'소멸'·'선포국'·'대상국' (메뉴 제목·접근성 라벨) */
  laneLabel: string
  candidates: ReadonlyArray<LaneCandidate>
  onPick: (candidate: LaneCandidate) => void
  /** 툴팁 — 끌어 놓기 같은 다른 방법 안내 */
  tip?: string
}

export function LaneAddMenu({
  laneLabel,
  candidates,
  onPick,
  tip,
}: LaneAddMenuProps) {
  if (candidates.length === 0) return null
  return (
    <PopoverMenu
      align="left"
      size="sm"
      minWidth={180}
      ariaLabel={`${laneLabel}에 참여국 넣기`}
      items={[
        { type: 'section', id: 'head', label: `${laneLabel}에 넣기` },
        ...candidates.map((candidate) => ({
          id: `${candidate.historical ? 'h' : 'c'}:${candidate.id}`,
          label: candidate.name,
          onSelect: () => onPick(candidate),
        })),
      ]}
      renderTrigger={({ isOpen, toggle, ref }) => (
        <AddTrigger
          ref={ref}
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-label={`${laneLabel}에 참여국 넣기`}
          data-tip={tip}
          $open={isOpen}
        >
          <FiPlus aria-hidden />
          나라
        </AddTrigger>
      )}
    />
  )
}

const AddTrigger = styled.button<{ $open: boolean }>`
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme, $open }) =>
    theme.mode === 'dark'
      ? `rgba(255, 255, 255, ${$open ? 0.1 : 0.06})`
      : `rgba(15, 23, 42, ${$open ? 0.075 : 0.045})`};
  transition:
    background 0.14s,
    color 0.14s;

  svg {
    width: 12px;
    height: 12px;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.075)'};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`
