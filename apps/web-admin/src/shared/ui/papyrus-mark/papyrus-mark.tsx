import styled, { css, keyframes } from 'styled-components'

/** 휴대폰 앱 로고와 같은 색 — apps/mobile tokens.ts의 BrandMark */
export const BRAND_MARK = {
  background: '#6366f1',
  roll: '#ffffff',
  sheet: '#fff6e0',
  ink: '#34378f',
  cheek: '#ffb4a2',
} as const

/** happy 웃음 · sorry 시무룩 · bye 눈 감음 */
export type MarkMood = 'happy' | 'sorry' | 'bye'

interface PapyrusMarkProps {
  size: number
  mood?: MarkMood
  /** 처음 나타날 때 말린 두루마리가 펼쳐진다 */
  unrolls?: boolean
}

/** 로고 — 웃는 두루마리. 좌표는 앱의 papyrus-mark.tsx와 같다. 바탕은 쓰는 쪽이 칠한다 */
export function PapyrusMark({
  size,
  mood = 'happy',
  unrolls = false,
}: PapyrusMarkProps) {
  return (
    <Mark
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      aria-hidden="true"
      $unrolls={unrolls}
    >
      <rect
        className="sheet"
        x="292"
        y="258"
        width="440"
        height="508"
        fill={BRAND_MARK.sheet}
      />
      <g className="face">
        <circle className="eye" cx="426" cy="488" r="31" data-shut={mood === 'bye'} />
        <circle className="eye" cx="598" cy="488" r="31" data-shut={mood === 'bye'} />
        <circle cx="362" cy="562" r="30" fill={BRAND_MARK.cheek} />
        <circle cx="662" cy="562" r="30" fill={BRAND_MARK.cheek} />
        <path
          d={
            mood === 'sorry'
              ? 'M462 622a50 50 0 0 1 100 0'
              : 'M462 548a50 50 0 0 0 100 0'
          }
          fill="none"
          stroke={BRAND_MARK.ink}
          strokeWidth="24"
        />
      </g>
      <rect
        className="roll-top"
        x="202"
        y="196"
        width="620"
        height="124"
        rx="62"
        fill={BRAND_MARK.roll}
      />
      <rect
        className="roll-bottom"
        x="202"
        y="704"
        width="620"
        height="124"
        rx="62"
        fill={BRAND_MARK.roll}
      />
    </Mark>
  )
}

const openSheet = keyframes`
  from { transform: scaleY(0.28); }
`
const openTop = keyframes`
  from { transform: translateY(184px); }
`
const openBottom = keyframes`
  from { transform: translateY(-184px); }
`
const showFace = keyframes`
  from { opacity: 0; }
`
const OPENING = '0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.15s backwards'

const Mark = styled.svg<{ $unrolls: boolean }>`
  display: block;
  flex-shrink: 0;

  .sheet,
  .eye {
    transform-box: fill-box;
    transform-origin: center;
  }

  .eye {
    fill: ${BRAND_MARK.ink};
    transition: transform 0.16s ease;
  }

  .eye[data-shut='true'] {
    transform: scaleY(0.2);
  }

  ${({ $unrolls }) =>
    $unrolls &&
    css`
      @media (prefers-reduced-motion: no-preference) {
        .sheet {
          animation: ${openSheet} ${OPENING};
        }
        .roll-top {
          animation: ${openTop} ${OPENING};
        }
        .roll-bottom {
          animation: ${openBottom} ${OPENING};
        }
        .face {
          animation: ${showFace} 0.3s ease 0.6s backwards;
        }
      }
    `}
`
