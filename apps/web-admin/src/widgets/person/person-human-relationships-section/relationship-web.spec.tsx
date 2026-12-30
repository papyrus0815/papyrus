import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import type { PersonHumanRelationshipItem } from '@/shared/api/person-human-relationships'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { RelationshipWeb, affinityStroke } from './relationship-web'

jest.mock('@/shared/api/upload', () => ({ getUploadImageUrl: (path: string) => path }))
jest.mock('@/shared/api/client', () => ({ getApiConnection: jest.fn() }))

const rel = {
  id: 'r1',
  relationshipType: 'GENERAL',
  affinityLevel: -2,
  tags: ['RIVAL'],
  startDate: '1592-01-01',
  endDate: null,
  note: null,
  otherPerson: { id: 'p2', name: '균', surname: '원', nameDisplayOrder: 'korean' },
} as unknown as PersonHumanRelationshipItem

describe('RelationshipWeb', () => {
  it('선 굵기는 친밀도의 세기, 기록 없음만 점선', () => {
    expect(affinityStroke(-2)).toEqual(affinityStroke(2))
    expect(affinityStroke(2).width).toBeGreaterThan(affinityStroke(1).width)
    expect(affinityStroke(0).isDashed).toBe(false)
    expect(affinityStroke(null).isDashed).toBe(true)
  })

  it('상대를 누르면 고르고, 빈 얼굴이 추가 단추다', () => {
    const onSelect = jest.fn()
    const onAdd = jest.fn()
    renderWithTheme(
      <RelationshipWeb
        self={{ name: '이순신' }}
        rels={[rel]}
        selectedId={null}
        onSelect={onSelect}
        renderDetail={() => null}
        onAdd={onAdd}
      />,
    )
    expect(screen.getByText('매우 적대')).toBeInTheDocument()
    expect(screen.getByText('라이벌 · 1592–')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /관계 자세히/ }))
    expect(onSelect).toHaveBeenCalledWith('r1')
    fireEvent.click(screen.getByRole('button', { name: '인간관계 추가' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('읽기 전용이면 빈 자리가 없다', () => {
    renderWithTheme(
      <RelationshipWeb self={{ name: '이순신' }} rels={[rel]} selectedId={null} onSelect={jest.fn()} renderDetail={() => null} />,
    )
    expect(screen.queryByRole('button', { name: '인간관계 추가' })).toBeNull()
  })
})
