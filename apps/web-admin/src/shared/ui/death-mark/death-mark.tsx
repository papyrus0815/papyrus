import { LuFlower2 } from 'react-icons/lu'
import styled from 'styled-components'

/** 사건 중 숨진 참여 인물 한 명 — 서버 목록 응답의 `deathsAtEvent` 원소 */
export interface DeathAtEventEntry {
  personId: string
  name: string
  /** '전사' · '처형' · '피살' · '자결' · '사망' */
  label: string
  /** '2025.6.13' */
  dateLabel: string | null
}

/** 툴팁에 이름을 세우는 최대 인원 — 넘치면 '외 N명' */
const TIP_NAME_LIMIT = 6

/**
 * 툴팁 글 — 첫 줄 제목, 이어서 한 줄에 한 명('이름 · 전사 6.13').
 * 날짜는 연도를 떼어 낸다(행의 연도·날짜 열이 이미 말한다). 연도만 있으면 그대로 둔다.
 */
export function describeDeathsTip(deaths: ReadonlyArray<DeathAtEventEntry>): string {
  const lines = deaths.slice(0, TIP_NAME_LIMIT).map((death) => {
    const date = death.dateLabel ? shortDeathDate(death.dateLabel) : null
    return `${death.name} · ${death.label}${date ? ` ${date}` : ''}`
  })
  const overflow = deaths.length - TIP_NAME_LIMIT
  if (overflow > 0) lines.push(`외 ${overflow}명`)
  return [`사건 중 숨진 인물 ${deaths.length}명`, ...lines].join('\n')
}

/** '2025.6.13' → '6.13', '2025.6' → '6월', '2025' → '2025' */
function shortDeathDate(dateLabel: string): string {
  const parts = dateLabel.split('.')
  if (parts.length >= 3) return `${parts[parts.length - 2]}.${parts[parts.length - 1]}`
  if (parts.length === 2) return `${parts[1]}월`
  return dateLabel
}

interface DeathMarkProps {
  deaths: ReadonlyArray<DeathAtEventEntry> | null | undefined
  className?: string
}

/**
 * 사건 중 숨진 인물 표지 — 조화(꽃) 아이콘 + 인원. 이름·사인·날짜는 툴팁으로.
 * 해골·붉은색 같은 자극적인 기호 대신 옅은 글자색의 꽃 한 송이로 정중하게 둔다.
 */
export function DeathMark({ deaths, className }: DeathMarkProps) {
  if (!deaths || deaths.length === 0) return null
  const names = deaths.map((death) => `${death.name} ${death.label}`).join(', ')
  return (
    <Mark
      className={className}
      role="img"
      data-tip={describeDeathsTip(deaths)}
      aria-label={`사건 중 숨진 인물 ${deaths.length}명: ${names}`}
    >
      <LuFlower2 size={12} aria-hidden="true" />
      <span aria-hidden="true">{deaths.length}</span>
    </Mark>
  )
}

const Mark = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  padding: 1px 7px 1px 6px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'};
  cursor: default;

  & > svg {
    opacity: 0.8;
  }
`
