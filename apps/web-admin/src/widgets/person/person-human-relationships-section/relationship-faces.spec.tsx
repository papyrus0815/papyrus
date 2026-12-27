import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import {
  RelationshipFaceGroups,
  RelationshipTimeline,
  buildTimelineRows,
  formatYearSpan,
  groupRelationshipsByTone,
  relRoleLabel,
  relToneGroupOf,
} from './relationship-faces'

import type { PersonHumanRelationshipItem } from '@/shared/api/person-human-relationships'
import { renderWithTheme } from '@/shared/test/render-with-theme'

jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (path: string) => `/uploads/${path}` }))
// 관계 API 모듈이 끌어오는 클라이언트(import.meta) — 이 테스트는 상수·타입만 쓴다
jest.mock('@/shared/api/client', () => ({ getApiConnection: jest.fn() }))

function makeRel(
  id: string,
  name: string,
  overrides: Partial<PersonHumanRelationshipItem> = {},
): PersonHumanRelationshipItem {
  return {
    id,
    relationshipType: 'GENERAL',
    affinityLevel: null,
    trustLevel: null,
    powerDynamic: null,
    formality: null,
    isMutual: false,
    startDate: null,
    endDate: null,
    note: null,
    fromPersonId: 'ego',
    toPersonId: `p-${id}`,
    otherPerson: { id: `p-${id}`, name } as PersonHumanRelationshipItem['otherPerson'],
    mentorPerspective: null,
    subjectivePerspective: 'SUBJECT',
    tags: [],
    ...overrides,
  } as PersonHumanRelationshipItem
}

const ally = makeRel('r1', '언드라시', {
  affinityLevel: 1,
  tags: ['COLLEAGUE', 'ALLY'],
  startDate: '1867-01-01',
  endDate: '1879-01-01',
})
const closeAlly = makeRel('r2', '데아크', { affinityLevel: 2, startDate: '1865-01-01', endDate: '1867-01-01' })
const rival = makeRel('r3', '스탈린', { affinityLevel: -2, tags: ['RIVAL'], startDate: '1918-01-01' })
const teacher = makeRel('r4', '스승님', { relationshipType: 'MENTOR', mentorPerspective: 'MENTOR' })
const neutral = makeRel('r5', '회첸도르프', { affinityLevel: 0, tags: ['ALLY'], startDate: '1906-01-01', endDate: '1916-01-01' })
const tagOnly = makeRel('r6', '태그만', { tags: ['ENEMY'] })

describe('relationship-faces 도우미', () => {
  it('스승·제자는 유형으로, 나머지는 친밀도로 — 친밀도가 없을 때만 태그 성향을 빌린다', () => {
    expect(relToneGroupOf(ally)).toBe('positive')
    expect(relToneGroupOf(rival)).toBe('negative')
    expect(relToneGroupOf(teacher)).toBe('mentor')
    // 일부러 중립(0)으로 둔 관계는 '협력자' 태그가 있어도 중립
    expect(relToneGroupOf(neutral)).toBe('neutral')
    expect(relToneGroupOf(tagOnly)).toBe('negative')
  })

  it('묶음은 우호→대립→스승→그 밖 순, 안에서는 친밀도가 강한 관계 먼저', () => {
    const groups = groupRelationshipsByTone([neutral, ally, teacher, rival, closeAlly])
    expect(groups.map((entry) => entry.group)).toEqual(['positive', 'negative', 'mentor', 'neutral'])
    expect(groups[0].rels.map((rel) => rel.id)).toEqual(['r2', 'r1'])
  })

  it('얼굴 아래 한 마디는 대표 태그, 스승·제자, 없으면 친밀도 이름', () => {
    expect(relRoleLabel(ally)).toBe('협력자·맹우')
    expect(relRoleLabel(teacher)).toBe('스승')
    expect(relRoleLabel(closeAlly)).toBe('매우 우호')
  })

  it('기간은 연도만 — 끝이 없거나 시작이 없는 경우도 짧게', () => {
    expect(formatYearSpan('1865-01-01', '1867-01-01')).toBe('1865–1867')
    expect(formatYearSpan('1918-01-01', null)).toBe('1918–')
    expect(formatYearSpan(null, '1916-03-02')).toBe('–1916')
    expect(formatYearSpan('-0050-01-01', '-0044-03-15')).toBe('BC 50–BC 44')
    expect(formatYearSpan('1900-01-01', '1900-06-01')).toBe('1900')
    expect(formatYearSpan(null, null)).toBe('')
  })

  it('시간 막대: 기간 없는 관계는 따로, 축은 10년 단위, 끝없는 관계는 축 끝까지', () => {
    const { rows, undated, axisStart, axisEnd } = buildTimelineRows([ally, rival, teacher, closeAlly])
    expect(undated.map((rel) => rel.id)).toEqual(['r4'])
    expect(rows.map((row) => row.rel.id)).toEqual(['r2', 'r1', 'r3'])
    expect([axisStart, axisEnd]).toEqual([1860, 1920])
    const rivalRow = rows.find((row) => row.rel.id === 'r3')
    expect(rivalRow?.isOpenEnded).toBe(true)
    expect(rivalRow?.endYear).toBe(1920)
  })
})

describe('RelationshipFaceGroups', () => {
  it('성향별 묶음에 얼굴을 놓고, 누르면 그 묶음 아래에 자세히 칸을 펼친다', () => {
    const onSelect = jest.fn()
    const { rerender } = renderWithTheme(
      <RelationshipFaceGroups
        rels={[ally, rival]}
        selectedId={null}
        onSelect={onSelect}
        renderDetail={(rel) => <li>자세히:{rel.otherPerson.name}</li>}
      />,
    )
    expect(screen.getByRole('region', { name: '협력·우호' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '대립·적대' })).toBeInTheDocument()
    expect(screen.getByText('1867–1879')).toBeInTheDocument()
    expect(screen.queryByText(/자세히:/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '언드라시 관계 자세히' }))
    expect(onSelect).toHaveBeenCalledWith('r1')

    rerender(
      <RelationshipFaceGroups
        rels={[ally, rival]}
        selectedId="r1"
        onSelect={onSelect}
        renderDetail={(rel) => <li>자세히:{rel.otherPerson.name}</li>}
      />,
    )
    expect(screen.getByText('자세히:언드라시')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '언드라시 관계 자세히' })).toHaveAttribute('aria-pressed', 'true')
    // 다시 누르면 접는다
    fireEvent.click(screen.getByRole('button', { name: '언드라시 관계 자세히' }))
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })
})

describe('RelationshipTimeline', () => {
  it('기간 있는 관계는 막대 행으로, 없는 관계는 기간 미상 칩으로', () => {
    const onSelect = jest.fn()
    renderWithTheme(
      <RelationshipTimeline
        rels={[ally, teacher]}
        selectedId={null}
        onSelect={onSelect}
        renderDetail={() => null}
      />,
    )
    expect(screen.getByRole('list', { name: '관계 시간 막대' })).toBeInTheDocument()
    expect(screen.getByText('기간 미상')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '스승님 관계 자세히' }))
    expect(onSelect).toHaveBeenCalledWith('r4')
    fireEvent.click(screen.getByRole('button', { name: '언드라시 1867–1879 관계 자세히' }))
    expect(onSelect).toHaveBeenLastCalledWith('r1')
  })

  it('기간이 하나도 없으면 안내 한 줄', () => {
    renderWithTheme(
      <RelationshipTimeline rels={[teacher]} selectedId={null} onSelect={jest.fn()} renderDetail={() => null} />,
    )
    expect(screen.getByText('기간이 기록된 관계가 없어요')).toBeInTheDocument()
  })
})
