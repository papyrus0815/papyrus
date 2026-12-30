/**
 * 인물 등록 7단계의 인간관계 — 본인 얼굴에서 상대 얼굴로 뻗는 선.
 * 선의 색은 성향(우호·적대·사제), 굵기는 친밀도의 세기, 점선은 친밀도 기록 없음이다.
 * 맨 아래 빈 얼굴이 곧 추가 자리. 줄 높이를 고정해(ROW_HEIGHT) 선 좌표와 얼굴이 어긋나지 않는다.
 */
import type { ReactNode } from 'react'

import { FiPlus } from 'react-icons/fi'
import styled, { css, useTheme } from 'styled-components'

import {
  AFFINITY_SPECTRUM,
  AFFINITY_UNKNOWN_META,
  type PersonHumanRelationshipItem,
} from '@/shared/api/person-human-relationships'
import { getUploadImageUrl } from '@/shared/api/upload'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

import {
  type RelToneGroup,
  formatYearSpan,
  groupRelationshipsByTone,
  relRoleLabel,
  relToneColor,
} from './relationship-faces'

const ROW_HEIGHT = 78

export interface RelationshipSelf {
  name: string
  photoUrl?: string | null
}

/** 친밀도 → 선 굵기와 점선 여부 */
export function affinityStroke(level: number | null): { width: number; isDashed: boolean } {
  if (level == null) return { width: 1.5, isDashed: true }
  return { width: [1.5, 2.5, 4.5][Math.min(2, Math.abs(level))], isDashed: false }
}

function Face({ name, photoUrl, size }: { name: string; photoUrl?: string | null; size: number }) {
  return (
    <FaceCircle $size={size} aria-hidden="true">
      {photoUrl ? <img src={getUploadImageUrl(photoUrl) || photoUrl} alt="" loading="lazy" /> : name.slice(0, 1)}
    </FaceCircle>
  )
}

interface RelationshipWebProps {
  self: RelationshipSelf
  rels: PersonHumanRelationshipItem[]
  selectedId: string | null
  onSelect: (relId: string | null) => void
  renderDetail: (rel: PersonHumanRelationshipItem) => ReactNode
  /** 없으면 빈 자리를 두지 않는다(읽기 전용) */
  onAdd?: () => void
}

export function RelationshipWeb({ self, rels, selectedId, onSelect, renderDetail, onAdd }: RelationshipWebProps) {
  const theme = useTheme()
  const ordered = groupRelationshipsByTone(rels).flatMap(({ group, rels: groupRels }) =>
    groupRels.map((rel) => ({ rel, group })),
  )
  const lines: Array<{ key: string; color: string; width: number; isDashed: boolean }> = ordered.map(
    ({ rel, group }) => ({
      key: rel.id,
      color: relToneColor(group, theme.mode === 'dark'),
      ...affinityStroke(rel.affinityLevel),
    }),
  )
  if (onAdd) lines.push({ key: 'add', color: theme.colors.border.dark, width: 1.5, isDashed: true })
  const height = lines.length * ROW_HEIGHT
  const selectedRel = rels.find((rel) => rel.id === selectedId) ?? null

  return (
    <div>
      <Web>
        <SelfFace>
          <Face name={self.name} photoUrl={self.photoUrl} size={84} />
          <span>{self.name}</span>
        </SelfFace>
        <Fan viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
          {lines.map((line, index) => {
            const targetY = (index + 0.5) * ROW_HEIGHT
            return (
              <path
                key={line.key}
                d={`M0 ${height / 2} C55 ${height / 2} 45 ${targetY} 100 ${targetY}`}
                fill="none"
                stroke={line.color}
                strokeWidth={line.width}
                strokeDasharray={line.isDashed ? '4 5' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            )
          })}
        </Fan>
        <People>
          {ordered.map(({ rel, group }, index) => {
            const name = getPersonDisplayName(rel.otherPerson)
            const isSelected = rel.id === selectedId
            const affinityLabel =
              rel.affinityLevel == null
                ? AFFINITY_UNKNOWN_META.label
                : AFFINITY_SPECTRUM[rel.affinityLevel]?.label
            return (
              <li key={rel.id}>
                <PersonRow
                  type="button"
                  $selected={isSelected}
                  aria-pressed={isSelected}
                  aria-label={`${name} 관계 자세히`}
                  onClick={() => onSelect(isSelected ? null : rel.id)}
                >
                  <Tie $color={lines[index].color} $width={lines[index].width} $dashed={lines[index].isDashed}>
                    <TieLabel $group={group}>{affinityLabel}</TieLabel>
                  </Tie>
                  <Face name={name} photoUrl={rel.otherPerson.profileImageUrl} size={54} />
                  <Who>
                    <strong>{name}</strong>
                    <span>
                      {[relRoleLabel(rel), formatYearSpan(rel.startDate, rel.endDate)].filter(Boolean).join(' · ')}
                    </span>
                    {rel.note && <small>{rel.note}</small>}
                  </Who>
                </PersonRow>
              </li>
            )
          })}
          {onAdd && (
            <li>
              <PersonRow type="button" $selected={false} aria-label="인간관계 추가" onClick={onAdd}>
                <Tie $color={theme.colors.border.dark} $width={1.5} $dashed />
                <EmptyFace aria-hidden="true">
                  <FiPlus size={18} />
                </EmptyFace>
                <Who>
                  <span>{rels.length === 0 ? '누구와 얽혔나요 — 스승·맹우·후원자·정적' : '또 누구와 얽혔나요'}</span>
                </Who>
              </PersonRow>
            </li>
          )}
        </People>
      </Web>
      {selectedRel && <Detail>{renderDetail(selectedRel)}</Detail>}
    </div>
  )
}

const Web = styled.div`
  container: relationship-web / inline-size;
  display: grid;
  grid-template-columns: 112px minmax(24px, 150px) minmax(0, 1fr);
  align-items: center;

  @media (max-width: 640px) {
    grid-template-columns: 72px 22px minmax(0, 1fr);
  }
`

const SelfFace = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  min-width: 0;

  & > span:last-child {
    position: absolute;
    top: calc(100% + 8px);
    width: 100%;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.35;
    text-align: center;
    word-break: keep-all;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const FaceCircle = styled.span<{ $size: number }>`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: 50%;
  overflow: hidden;
  font-size: ${({ $size }) => Math.round($size * 0.36)}px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#2e2e2e' : '#ececec')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  @media (max-width: 640px) {
    width: ${({ $size }) => Math.round($size * 0.78)}px;
    height: ${({ $size }) => Math.round($size * 0.78)}px;
  }
`

const Fan = styled.svg`
  display: block;
  width: 100%;
  overflow: visible;
`

const People = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
`

const PersonRow = styled.button<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  width: 100%;
  height: ${ROW_HEIGHT}px;
  padding: 0 12px 0 0;
  border: 0;
  border-radius: 0 16px 16px 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;

  /* 전역 '눌린 단추' 면을 걷는다 — 선 위 이름표의 바탕이 도드라진다 */
  &&,
  &&[aria-pressed='true'] {
    background: transparent;
  }
  strong {
    text-decoration: ${({ $selected }) => ($selected ? 'underline' : 'none')};
    text-underline-offset: 4px;
  }
  &:hover strong {
    text-decoration: underline;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: -4px;
  }
`

/** 부챗살의 끝에서 얼굴까지 곧게 이어지는 선 — 그 위에 친밀도 이름이 앉는다 */
const Tie = styled.span<{ $color: string; $width: number; $dashed: boolean }>`
  position: relative;
  flex: 0 0 112px;
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: ${({ $width }) => $width}px;
    transform: translateY(-50%);
    background: ${({ $color }) => $color};
    ${({ $dashed, $color }) =>
      $dashed &&
      css`
        background: repeating-linear-gradient(to right, ${$color} 0 4px, transparent 4px 9px);
      `}
  }

  @media (max-width: 640px) {
    flex-basis: 74px;
  }
`

const TieLabel = styled.span<{ $group: RelToneGroup }>`
  position: relative;
  padding: 2px 7px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  color: ${({ $group, theme }) => relToneColor($group, theme.mode === 'dark')};
  background: ${({ theme }) => theme.colors.background.primary};

  @media (max-width: 640px) {
    padding: 2px 4px;
    font-size: 11px;
  }
`

const EmptyFace = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  box-sizing: border-box;
  border: 1.5px dashed ${({ theme }) => theme.colors.border.dark};
  border-radius: 50%;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 640px) {
    width: 42px;
    height: 42px;
  }
`

const Who = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding-left: 14px;

  strong,
  span,
  small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  strong {
    font-size: 14.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  small {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  /* 좁은 폭 — 메모는 눌러서 펼친 카드에서 읽고, 역할·기간은 잘리지 않게 두 줄까지 */
  @media (max-width: 640px) {
    padding-left: 10px;

    span {
      white-space: normal;
    }
    small {
      display: none;
    }
  }
`

const Detail = styled.ul`
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
`
