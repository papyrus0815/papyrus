/**
 * 인간관계 — 성향별 얼굴 줄 / 시간 막대 보기.
 *
 * 카드를 격자로 늘어놓으면 모든 관계가 같은 무게로 읽혀 표처럼 보였다.
 * 첫 화면은 얼굴(사진)과 이름·한 줄만 두고, 자세한 내용(친밀도·시기·근거·메모·수정)은
 * 사람을 눌렀을 때 그 묶음 아래에 펼친다. 시간 막대 보기는 언제 누구와 얽혔는지를 보여 준다.
 */
import { type ReactNode } from 'react'

import type { IconType } from 'react-icons'
import {
  LuGraduationCap,
  LuHeartHandshake,
  LuSwords,
  LuUsers,
} from 'react-icons/lu'
import styled, { css } from 'styled-components'

import {
  AFFINITY_SPECTRUM,
  type PersonHumanRelationshipItem,
  type PersonRelationshipTag,
  RELATIONSHIP_TAG_META,
} from '@/shared/api/person-human-relationships'
import { getUploadImageUrl } from '@/shared/api/upload'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'

export type RelToneGroup = 'positive' | 'negative' | 'mentor' | 'neutral'

export const REL_GROUP_ORDER: RelToneGroup[] = [
  'positive',
  'negative',
  'mentor',
  'neutral',
]

export const REL_GROUP_META: Record<
  RelToneGroup,
  { title: string; Icon: IconType }
> = {
  positive: { title: '협력·우호', Icon: LuHeartHandshake },
  negative: { title: '대립·적대', Icon: LuSwords },
  mentor: { title: '스승·제자', Icon: LuGraduationCap },
  neutral: { title: '그 밖의 관계', Icon: LuUsers },
}

/** 묶음 색 — 얼굴 테두리·막대·묶음 아이콘이 같은 색을 쓴다 */
export function relToneColor(group: RelToneGroup, isDark: boolean): string {
  if (group === 'positive') return isDark ? '#34d399' : '#059669'
  if (group === 'negative') return isDark ? '#f87171' : '#dc2626'
  if (group === 'mentor') return isDark ? '#a78bfa' : '#7c3aed'
  return isDark ? '#94a3b8' : '#64748b'
}

/**
 * 성향 묶음. 스승·제자는 유형으로, 나머지는 친밀도로 가른다.
 * 친밀도를 일부러 0(중립)으로 둔 관계는 중립, 기록이 없을 때만 태그 성향을 빌린다.
 */
export function relToneGroupOf(
  rel: Pick<
    PersonHumanRelationshipItem,
    'relationshipType' | 'affinityLevel' | 'tags'
  >,
): RelToneGroup {
  if (rel.relationshipType === 'MENTOR') return 'mentor'
  const affinity = rel.affinityLevel
  if (affinity != null) {
    if (affinity >= 1) return 'positive'
    if (affinity <= -1) return 'negative'
    return 'neutral'
  }
  const tones = (rel.tags ?? []).map((tag) => RELATIONSHIP_TAG_META[tag]?.tone)
  if (tones.includes('negative')) return 'negative'
  if (tones.includes('positive')) return 'positive'
  return 'neutral'
}

/** ISO('YYYY-…', BC는 '-' 접두) → 부호 있는 연도. 없거나 못 읽으면 null */
export function isoYear(iso: string | null | undefined): number | null {
  if (!iso) return null
  const match = /^(-?)(\d{1,6})/.exec(iso)
  if (!match) return null
  const year = Number(match[2])
  if (!Number.isFinite(year)) return null
  return match[1] ? -year : year
}

export function formatYearLabel(year: number): string {
  return year < 0 ? `BC ${-year}` : String(year)
}

/** 얼굴 아래 한 줄용 기간 — '1865–1867' / '1591–' / '–1916' */
export function formatYearSpan(
  startIso: string | null,
  endIso: string | null,
): string {
  const startYear = isoYear(startIso)
  const endYear = isoYear(endIso)
  if (startYear != null && endYear != null) {
    return startYear === endYear
      ? formatYearLabel(startYear)
      : `${formatYearLabel(startYear)}–${formatYearLabel(endYear)}`
  }
  if (startYear != null) return `${formatYearLabel(startYear)}–`
  if (endYear != null) return `–${formatYearLabel(endYear)}`
  return ''
}

const TAG_PRIORITY: PersonRelationshipTag[] = [
  'ALLY',
  'CLOSE_FRIEND',
  'FRIEND',
  'LOVER',
  'PATRON',
  'CLIENT',
  'RIVAL',
  'ENEMY',
  'COLLEAGUE',
  'RELATIVE',
  'OTHER',
]

/** 얼굴 아래 역할 한 마디 — 스승/제자, 대표 태그, 없으면 친밀도 이름 */
export function relRoleLabel(rel: PersonHumanRelationshipItem): string {
  if (rel.relationshipType === 'MENTOR') {
    return rel.mentorPerspective === 'MENTOR' ? '스승' : '제자'
  }
  const tags = rel.tags ?? []
  const leadTag = TAG_PRIORITY.find((tag) => tags.includes(tag))
  if (leadTag) return RELATIONSHIP_TAG_META[leadTag].label
  if (rel.affinityLevel != null)
    return AFFINITY_SPECTRUM[rel.affinityLevel]?.label ?? ''
  return ''
}

/** 묶음 안 순서 — 친밀도가 강한(양·음 모두) 관계 먼저, 같으면 이른 시작 순 */
function compareWithinGroup(
  left: PersonHumanRelationshipItem,
  right: PersonHumanRelationshipItem,
): number {
  const strength =
    Math.abs(right.affinityLevel ?? 0) - Math.abs(left.affinityLevel ?? 0)
  if (strength !== 0) return strength
  const leftYear = isoYear(left.startDate) ?? Number.POSITIVE_INFINITY
  const rightYear = isoYear(right.startDate) ?? Number.POSITIVE_INFINITY
  return leftYear - rightYear
}

export function groupRelationshipsByTone(
  rels: PersonHumanRelationshipItem[],
): Array<{ group: RelToneGroup; rels: PersonHumanRelationshipItem[] }> {
  const buckets = new Map<RelToneGroup, PersonHumanRelationshipItem[]>()
  for (const rel of rels) {
    const group = relToneGroupOf(rel)
    const bucket = buckets.get(group) ?? []
    bucket.push(rel)
    buckets.set(group, bucket)
  }
  return REL_GROUP_ORDER.filter((group) => buckets.has(group)).map((group) => ({
    group,
    rels: [...(buckets.get(group) ?? [])].sort(compareWithinGroup),
  }))
}

function otherPhotoUrl(rel: PersonHumanRelationshipItem): string | null {
  const raw = rel.otherPerson.profileImageUrl
  if (!raw) return null
  return getUploadImageUrl(raw) || raw
}

function PersonFace({
  rel,
  group,
  size,
}: {
  rel: PersonHumanRelationshipItem
  group: RelToneGroup
  size: number
}) {
  const name = getPersonDisplayName(rel.otherPerson)
  const photo = otherPhotoUrl(rel)
  return (
    <FaceAvatar $group={group} $size={size} aria-hidden="true">
      {photo ? (
        <img src={photo} alt="" loading="lazy" />
      ) : (
        <span>{name.slice(0, 1)}</span>
      )}
    </FaceAvatar>
  )
}

// ─── 얼굴 줄 ─────────────────────────────────────────────

export function RelationshipFaceGroups({
  rels,
  selectedId,
  onSelect,
  renderDetail,
}: {
  rels: PersonHumanRelationshipItem[]
  selectedId: string | null
  onSelect: (relId: string | null) => void
  renderDetail: (rel: PersonHumanRelationshipItem) => ReactNode
}) {
  const groups = groupRelationshipsByTone(rels)
  return (
    <GroupStack>
      {groups.map(({ group, rels: groupRels }) => {
        const { title, Icon } = REL_GROUP_META[group]
        const selectedRel =
          groupRels.find((rel) => rel.id === selectedId) ?? null
        return (
          <section key={group} aria-label={title}>
            <GroupHead>
              <GroupIcon $group={group} aria-hidden="true">
                <Icon size={14} />
              </GroupIcon>
              <GroupTitle>{title}</GroupTitle>
              <GroupCount>{groupRels.length}</GroupCount>
            </GroupHead>
            <FaceRow>
              {groupRels.map((rel) => {
                const name = getPersonDisplayName(rel.otherPerson)
                const role = relRoleLabel(rel)
                const span = formatYearSpan(rel.startDate, rel.endDate)
                const isSelected = rel.id === selectedId
                return (
                  <li key={rel.id}>
                    <FaceButton
                      type="button"
                      $group={group}
                      $selected={isSelected}
                      aria-pressed={isSelected}
                      aria-label={`${name} 관계 자세히`}
                      title={rel.note ?? undefined}
                      onClick={() => onSelect(isSelected ? null : rel.id)}
                    >
                      <PersonFace rel={rel} group={group} size={64} />
                      <FaceName>{name}</FaceName>
                      {role && <FaceSub>{role}</FaceSub>}
                      {span && <FaceYears>{span}</FaceYears>}
                    </FaceButton>
                  </li>
                )
              })}
            </FaceRow>
            {selectedRel && (
              <DetailList>{renderDetail(selectedRel)}</DetailList>
            )}
          </section>
        )
      })}
    </GroupStack>
  )
}

// ─── 시간 막대 ───────────────────────────────────────────

type TimelineRow = {
  rel: PersonHumanRelationshipItem
  group: RelToneGroup
  startYear: number
  endYear: number
  isOpenEnded: boolean
}

/** 기간이 있는 관계를 막대 행으로, 없는 관계는 따로 — 막대 축 범위도 함께 */
export function buildTimelineRows(rels: PersonHumanRelationshipItem[]): {
  rows: TimelineRow[]
  undated: PersonHumanRelationshipItem[]
  axisStart: number
  axisEnd: number
} {
  const dated: Array<
    Omit<TimelineRow, 'endYear' | 'isOpenEnded'> & { endYear: number | null }
  > = []
  const undated: PersonHumanRelationshipItem[] = []
  for (const rel of rels) {
    const startYear = isoYear(rel.startDate)
    const endYear = isoYear(rel.endDate)
    if (startYear == null && endYear == null) {
      undated.push(rel)
      continue
    }
    dated.push({
      rel,
      group: relToneGroupOf(rel),
      startYear: (startYear ?? endYear) as number,
      endYear,
    })
  }
  if (dated.length === 0) return { rows: [], undated, axisStart: 0, axisEnd: 0 }
  const knownYears = dated.flatMap((row) => [
    row.startYear,
    row.endYear ?? row.startYear,
  ])
  const minYear = Math.min(...knownYears)
  const maxYear = Math.max(...knownYears)
  // 10년 단위로 넓혀 눈금이 깔끔하게 — 한 해짜리 축이면 앞뒤로 5년
  let axisStart = Math.floor(minYear / 10) * 10
  let axisEnd = Math.ceil(maxYear / 10) * 10
  if (axisEnd - axisStart < 10) {
    axisStart -= 5
    axisEnd += 5
  }
  const rows = dated
    .map((row) => ({
      ...row,
      // 끝이 없는 관계는 축 끝까지 흐리게 이어 '계속됨'을 보인다
      isOpenEnded: row.endYear == null,
      endYear: row.endYear ?? axisEnd,
    }))
    .sort(
      (left, right) =>
        left.startYear - right.startYear || left.endYear - right.endYear,
    )
  return { rows, undated, axisStart, axisEnd }
}

function axisTicks(axisStart: number, axisEnd: number): number[] {
  const span = axisEnd - axisStart
  const step = span > 120 ? 50 : span > 60 ? 20 : 10
  const ticks: number[] = []
  for (
    let year = Math.ceil(axisStart / step) * step;
    year <= axisEnd;
    year += step
  )
    ticks.push(year)
  return ticks
}

export function RelationshipTimeline({
  rels,
  selectedId,
  onSelect,
  renderDetail,
}: {
  rels: PersonHumanRelationshipItem[]
  selectedId: string | null
  onSelect: (relId: string | null) => void
  renderDetail: (rel: PersonHumanRelationshipItem) => ReactNode
}) {
  const { rows, undated, axisStart, axisEnd } = buildTimelineRows(rels)
  const span = Math.max(1, axisEnd - axisStart)
  const toPct = (year: number) => ((year - axisStart) / span) * 100
  const selectedRel = rels.find((rel) => rel.id === selectedId) ?? null

  return (
    <TimelineRoot>
      {rows.length === 0 ? (
        <TimelineEmpty>기간이 기록된 관계가 없어요</TimelineEmpty>
      ) : (
        <TimelineGrid>
          <TimelineList aria-label="관계 시간 막대">
            {rows.map((row) => {
              const name = getPersonDisplayName(row.rel.otherPerson)
              const left = toPct(row.startYear)
              const width = Math.max(toPct(row.endYear) - left, 1.2)
              const isSelected = row.rel.id === selectedId
              const spanLabel = formatYearSpan(
                row.rel.startDate,
                row.rel.endDate,
              )
              const role = relRoleLabel(row.rel)
              return (
                <li key={row.rel.id}>
                  <TimelineRowButton
                    type="button"
                    $selected={isSelected}
                    aria-pressed={isSelected}
                    aria-label={`${name} ${spanLabel} 관계 자세히`}
                    title={[role, spanLabel].filter(Boolean).join(' · ')}
                    onClick={() => onSelect(isSelected ? null : row.rel.id)}
                  >
                    <TimelineWho>
                      <PersonFace rel={row.rel} group={row.group} size={30} />
                      <TimelineName>{name}</TimelineName>
                    </TimelineWho>
                    <TimelineTrack>
                      <TimelineBar
                        $group={row.group}
                        $openEnded={row.isOpenEnded}
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                      <TimelineBarLabel
                        style={{ left: `${Math.min(left, 82)}%` }}
                      >
                        {spanLabel}
                      </TimelineBarLabel>
                    </TimelineTrack>
                  </TimelineRowButton>
                </li>
              )
            })}
          </TimelineList>
          <TimelineAxis aria-hidden="true">
            <span />
            <TimelineAxisTrack>
              {axisTicks(axisStart, axisEnd).map((year) => (
                <TimelineTick
                  key={year}
                  style={{
                    left: `${toPct(year)}%`,
                    // 양 끝 눈금은 축 안쪽으로 붙여 잘리지 않게
                    transform:
                      toPct(year) <= 0
                        ? 'none'
                        : toPct(year) >= 100
                          ? 'translateX(-100%)'
                          : 'translateX(-50%)',
                  }}
                >
                  {formatYearLabel(year)}
                </TimelineTick>
              ))}
            </TimelineAxisTrack>
          </TimelineAxis>
        </TimelineGrid>
      )}

      {undated.length > 0 && (
        <UndatedBlock>
          <UndatedLabel>기간 미상</UndatedLabel>
          <UndatedRow>
            {undated.map((rel) => {
              const group = relToneGroupOf(rel)
              const name = getPersonDisplayName(rel.otherPerson)
              const isSelected = rel.id === selectedId
              return (
                <UndatedChip
                  key={rel.id}
                  type="button"
                  $selected={isSelected}
                  aria-pressed={isSelected}
                  aria-label={`${name} 관계 자세히`}
                  onClick={() => onSelect(isSelected ? null : rel.id)}
                >
                  <PersonFace rel={rel} group={group} size={24} />
                  {name}
                </UndatedChip>
              )
            })}
          </UndatedRow>
        </UndatedBlock>
      )}

      {selectedRel && <DetailList>{renderDetail(selectedRel)}</DetailList>}
    </TimelineRoot>
  )
}

// ─── styles ──────────────────────────────────────────────

const GroupStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 28px;
`

const GroupHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
`

const GroupIcon = styled.span<{ $group: RelToneGroup }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  color: ${({ $group, theme }) => relToneColor($group, theme.mode === 'dark')};
  background: ${({ $group, theme }) =>
    `${relToneColor($group, theme.mode === 'dark')}1f`};
`

const GroupTitle = styled.h4`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const GroupCount = styled.span`
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FaceRow = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const FaceButton = styled.button<{ $group: RelToneGroup; $selected: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 124px;
  padding: 12px 6px 10px;
  border: none;
  border-radius: 18px;
  font-family: inherit;
  text-align: center;
  cursor: pointer;
  color: inherit;
  background: ${({ $selected, theme }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(0,0,0,0.05)'
      : 'transparent'};
  transition:
    background-color 0.15s ease,
    transform 0.15s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
  }
  &:hover > span:first-child {
    transform: translateY(-2px);
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
  ${({ $selected, $group, theme }) =>
    $selected &&
    css`
      & > span:first-child {
        box-shadow:
          0 0 0 3px ${theme.mode === 'dark' ? '#171717' : '#ffffff'},
          0 0 0 5px ${relToneColor($group, theme.mode === 'dark')};
      }
    `}
`

const FaceAvatar = styled.span<{ $group: RelToneGroup; $size: number }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: 999px;
  overflow: hidden;
  /* 묶음 색 고리 — 사진이 없어도 성향이 읽히게 */
  box-shadow: 0 0 0 2px
    ${({ $group, theme }) => `${relToneColor($group, theme.mode === 'dark')}8c`};
  background: ${({ $group, theme }) =>
    `${relToneColor($group, theme.mode === 'dark')}24`};
  color: ${({ $group, theme }) => relToneColor($group, theme.mode === 'dark')};
  font-size: ${({ $size }) => Math.round($size * 0.4)}px;
  font-weight: 750;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

const FaceName = styled.span`
  max-width: 100%;
  font-size: 13px;
  font-weight: 650;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.primary};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: keep-all;
`

const FaceSub = styled.span`
  max-width: 100%;
  font-size: 11.5px;
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const FaceYears = styled.span`
  margin-top: -3px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DetailList = styled.ul`
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  max-width: 760px;
`

const TimelineRoot = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
`

const TimelineEmpty = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TimelineGrid = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const TimelineList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const timelineColumns = css`
  display: grid;
  grid-template-columns: minmax(120px, 200px) 1fr;
  align-items: center;
  gap: 14px;
  @media (max-width: 640px) {
    grid-template-columns: 108px 1fr;
    gap: 8px;
  }
`

const TimelineRowButton = styled.button<{ $selected: boolean }>`
  ${timelineColumns}
  width: 100%;
  min-height: 44px;
  padding: 4px 8px;
  border: none;
  border-radius: 14px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  color: inherit;
  background: ${({ $selected, theme }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(0,0,0,0.05)'
      : 'transparent'};
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 1px;
  }
`

const TimelineWho = styled.span`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`

const TimelineName = styled.span`
  min-width: 0;
  font-size: 13px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

const TimelineTrack = styled.span`
  position: relative;
  display: block;
  height: 30px;
`

const TimelineBar = styled.span<{ $group: RelToneGroup; $openEnded: boolean }>`
  position: absolute;
  top: 4px;
  height: 10px;
  border-radius: 999px;
  background: ${({ $group, $openEnded, theme }) => {
    const color = relToneColor($group, theme.mode === 'dark')
    return $openEnded
      ? `linear-gradient(90deg, ${color} 0%, ${color} 55%, ${color}00 100%)`
      : color
  }};
`

const TimelineBarLabel = styled.span`
  position: absolute;
  top: 16px;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TimelineAxis = styled.div`
  ${timelineColumns}
  padding: 0 8px;
`

const TimelineAxisTrack = styled.span`
  position: relative;
  display: block;
  height: 18px;
`

const TimelineTick = styled.span`
  position: absolute;
  top: 2px;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const UndatedBlock = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`

const UndatedLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const UndatedRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const UndatedChip = styled.button<{ $selected: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 12px 0 4px;
  border: none;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ $selected, theme }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(255,255,255,0.12)'
        : 'rgba(0,0,0,0.09)'
      : theme.colors.background.secondary};
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)'};
  }
`
