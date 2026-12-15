import '@testing-library/jest-dom'
import { fireEvent, screen, within } from '@testing-library/react'

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))

import type { FamilyTreeData, FamilyTreePerson } from '@/shared/api/persons-family-tree'
import { renderWithTheme } from '@/shared/test/render-with-theme'

import { PersonGenealogyInfographic } from './person-genealogy-infographic'

function makeFtPerson(
  id: string,
  name: string,
  overrides: Partial<FamilyTreePerson> = {},
): FamilyTreePerson {
  return {
    id,
    isOwned: true,
    name,
    gender: 'MALE',
    fatherId: null,
    motherId: null,
    adoptiveFatherId: null,
    adoptiveMotherId: null,
    ...overrides,
  }
}

describe('PersonGenealogyInfographic — 가계도 개선 검증', () => {
  it('생가·양가 병존 시 보조 부모를 상단 바로 분리해 친형제 혈연선이 끊기지 않고 계보 전환이 동작한다', () => {
    const treeData: FamilyTreeData = {
      egoId: 'ego-1',
      nodes: [
        makeFtPerson('bio-father', '생부왕', { gender: 'MALE' }),
        makeFtPerson('bio-mother', '생모비', { gender: 'FEMALE' }),
        makeFtPerson('adopt-father', '양부왕', { gender: 'MALE' }),
        makeFtPerson('adopt-mother', '양모비', { gender: 'FEMALE' }),
        makeFtPerson('ego-1', '주인공', {
          gender: 'MALE',
          fatherId: 'bio-father',
          motherId: 'bio-mother',
          adoptiveFatherId: 'adopt-father',
          adoptiveMotherId: 'adopt-mother',
        }),
        makeFtPerson('full-sib', '친동생', {
          gender: 'MALE',
          fatherId: 'bio-father',
          motherId: 'bio-mother',
        }),
      ],
      edges: [
        { source: 'bio-father', target: 'ego-1', type: 'parent-child', lineage: 'biological' },
        { source: 'bio-mother', target: 'ego-1', type: 'parent-child', lineage: 'biological' },
        { source: 'adopt-father', target: 'ego-1', type: 'parent-child', lineage: 'adoptive' },
        { source: 'adopt-mother', target: 'ego-1', type: 'parent-child', lineage: 'adoptive' },
        { source: 'bio-father', target: 'full-sib', type: 'parent-child', lineage: 'biological' },
        { source: 'bio-mother', target: 'full-sib', type: 'parent-child', lineage: 'biological' },
      ],
    }

    const { container } = renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'ego-1', name: '주인공', gender: 'MALE' }}
        familyTreeData={treeData}
      />,
    )

    // 양부모는 트리 줄기를 끊지 않고 상단 병존 계보 바에 렌더
    const secondaryBar = screen.getByLabelText('병존 계보 부모')
    expect(within(secondaryBar).getByText('입양(양가) 부모')).toBeInTheDocument()
    expect(within(secondaryBar).getByText('양부왕')).toBeInTheDocument()
    expect(within(secondaryBar).getByText('양모비')).toBeInTheDocument()

    // 생가·양가 병존 상태에서도 친형제가 부모 혈연선([data-parents-line-drop])에 정상 동승
    const lineDropCells = container.querySelectorAll('[data-parents-line-drop]')
    expect(lineDropCells).toHaveLength(1)

    // 보조 계보 바에서 양가 트리로 전환 시 생부모가 보조 바로 이동
    fireEvent.click(within(secondaryBar).getByRole('button', { name: /이 계보로 가계도 전환/ }))
    expect(within(secondaryBar).getByText('본생(생가) 부모')).toBeInTheDocument()
    expect(within(secondaryBar).getByText('생부왕')).toBeInTheDocument()
  })

  it('다중 혼인에서 일부 자녀의 생모가 미상이어도 확인된 배우자별 소생 묶음 간격과 귀속 칩이 유지된다', () => {
    const treeData: FamilyTreeData = {
      egoId: 'king-1',
      nodes: [
        makeFtPerson('king-1', '국왕', { gender: 'MALE' }),
        makeFtPerson('queen-a', '제1왕비', { gender: 'FEMALE' }),
        makeFtPerson('queen-b', '제2왕비', { gender: 'FEMALE' }),
        makeFtPerson('prince-a1', '제1왕자', {
          gender: 'MALE',
          birthYear: 1400,
          fatherId: 'king-1',
          motherId: 'queen-a',
        }),
        makeFtPerson('prince-b1', '제2왕자', {
          gender: 'MALE',
          birthYear: 1402,
          fatherId: 'king-1',
          motherId: 'queen-b',
        }),
        makeFtPerson('prince-unknown', '생모미상왕자', {
          gender: 'MALE',
          birthYear: 1405,
          fatherId: 'king-1',
          motherId: null,
        }),
      ],
      edges: [
        { source: 'king-1', target: 'queen-a', type: 'spouse', marriageRank: 'PRIMARY' },
        { source: 'king-1', target: 'queen-b', type: 'spouse', marriageRank: 'SECONDARY' },
        { source: 'king-1', target: 'prince-a1', type: 'parent-child' },
        { source: 'queen-a', target: 'prince-a1', type: 'parent-child' },
        { source: 'king-1', target: 'prince-b1', type: 'parent-child' },
        { source: 'queen-b', target: 'prince-b1', type: 'parent-child' },
        { source: 'king-1', target: 'prince-unknown', type: 'parent-child' },
      ],
    }

    renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'king-1', name: '국왕', gender: 'MALE' }}
        familyTreeData={treeData}
      />,
    )

    expect(screen.getByText('제1왕비 소생')).toBeInTheDocument()
    expect(screen.getByText('제2왕비 소생')).toBeInTheDocument()
    expect(screen.getByText('생모미상왕자')).toBeInTheDocument()
  })

  it('세대 깊이 토글(전체 세대 ↔ 직계 집중)과 후손 칩 펼치기가 연동된다', () => {
    const treeData: FamilyTreeData = {
      egoId: 'ego-2',
      nodes: [
        makeFtPerson('gp-1', '친조부왕', { gender: 'MALE' }),
        makeFtPerson('father-2', '아버지왕', { gender: 'MALE', fatherId: 'gp-1' }),
        makeFtPerson('ego-2', '본인왕', { gender: 'MALE', fatherId: 'father-2' }),
        makeFtPerson('child-2', '아들왕자', { gender: 'MALE', fatherId: 'ego-2' }),
        makeFtPerson('grand-2', '손자왕손', { gender: 'MALE', fatherId: 'child-2' }),
      ],
      edges: [
        { source: 'gp-1', target: 'father-2', type: 'parent-child' },
        { source: 'father-2', target: 'ego-2', type: 'parent-child' },
        { source: 'ego-2', target: 'child-2', type: 'parent-child' },
        { source: 'child-2', target: 'grand-2', type: 'parent-child' },
      ],
    }

    renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'ego-2', name: '본인왕', gender: 'MALE' }}
        familyTreeData={treeData}
      />,
    )

    expect(screen.getByText('친조부왕')).toBeInTheDocument()
    expect(screen.getByText('손자왕손')).toBeInTheDocument()

    // 직계 집중 전환 시 조부모와 손자녀가 숨겨지고 부모·본인·자녀만 남는다
    fireEvent.click(screen.getByRole('button', { name: '직계 집중' }))
    expect(screen.queryByText('친조부왕')).not.toBeInTheDocument()
    expect(screen.queryByText('손자왕손')).not.toBeInTheDocument()
    expect(screen.getByText('아버지왕')).toBeInTheDocument()
    expect(screen.getByText('아들왕자')).toBeInTheDocument()

    // 자녀 카드의 후손 칩을 누르면 전체 세대로 복귀하며 후손이 펼쳐진다
    fireEvent.click(screen.getByRole('button', { name: /후손 1명/ }))
    expect(screen.getByText('손자왕손')).toBeInTheDocument()
  })

  it('추정 배우자 정식 등록·단독 부모 반대편 추가·피벗 이동 및 미렌더 scope 배너 억제가 동작한다', () => {
    const onPivotPerson = jest.fn()
    const onPromoteInferredSpouse = jest.fn()
    const onQuickAddParent = jest.fn()

    const treeData: FamilyTreeData = {
      egoId: 'ego-3',
      nodes: [
        makeFtPerson('father-3', '단독아버지', { gender: 'MALE' }),
        makeFtPerson('ego-3', '본인3', { gender: 'MALE', fatherId: 'father-3' }),
        makeFtPerson('inf-spouse', '추정배우자', { gender: 'FEMALE' }),
        makeFtPerson('child-3', '자녀3', {
          gender: 'FEMALE',
          fatherId: 'ego-3',
          motherId: 'inf-spouse',
        }),
      ],
      edges: [
        { source: 'father-3', target: 'ego-3', type: 'parent-child' },
        { source: 'ego-3', target: 'inf-spouse', type: 'spouse', inferred: true },
        { source: 'ego-3', target: 'child-3', type: 'parent-child' },
        { source: 'inf-spouse', target: 'child-3', type: 'parent-child' },
      ],
      truncations: [
        { scope: 'nephews', took: 80, limit: 80 },
        { scope: 'spouse-parents', took: 80, limit: 80 },
      ],
    }

    renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'ego-3', name: '본인3', gender: 'MALE' }}
        familyTreeData={treeData}
        onPivotPerson={onPivotPerson}
        onPromoteInferredSpouse={onPromoteInferredSpouse}
        onQuickAddParent={onQuickAddParent}
      />,
    )

    // 미렌더 scope(조카·처가 부모)만 절단됐을 때는 유령 배너가 뜨지 않아야 함
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // 단독 아버지 옆 '+ 어머니 추가' 클릭
    fireEvent.click(screen.getByRole('button', { name: '+ 어머니 추가' }))
    expect(onQuickAddParent).toHaveBeenCalledWith('mother')

    // 추정 배우자 카드 내 '정식 등록' 클릭
    fireEvent.click(screen.getByRole('button', { name: '추정배우자 정식 배우자 등록' }))
    expect(onPromoteInferredSpouse).toHaveBeenCalledWith('inf-spouse')

    // 카드 우상단 피벗 액션 클릭
    fireEvent.click(screen.getByRole('button', { name: '단독아버지 중심으로 가계도 이동' }))
    expect(onPivotPerson).toHaveBeenCalledWith('father-3')
  })

  it('외가 이부형제 우측 분기선([data-mother-line-drop]), 추정 생몰년(년경), 중복 조상(계보 수렴) 기본 접힘·펼치기가 동작한다', () => {
    const treeData: FamilyTreeData = {
      egoId: 'ego-dup',
      nodes: [
        makeFtPerson('shared-ggp', '공통증조부', { gender: 'MALE' }),
        makeFtPerson('shared-gp', '공통조부', {
          gender: 'MALE',
          fatherId: 'shared-ggp',
          birthYear: 1320,
          isBirthDateApproximate: true,
          deathYear: 1380,
          isAlive: false,
        }),
        makeFtPerson('father-dup', '친아버지', {
          gender: 'MALE',
          fatherId: 'shared-gp',
        }),
        makeFtPerson('mother-dup', '친어머니', {
          gender: 'FEMALE',
          fatherId: 'shared-gp',
        }),
        makeFtPerson('step-father', '전남편부친', { gender: 'MALE' }),
        makeFtPerson('ego-dup', '주인공왕', {
          gender: 'MALE',
          fatherId: 'father-dup',
          motherId: 'mother-dup',
        }),
        makeFtPerson('maternal-half-sib', '외가이부형', {
          gender: 'MALE',
          fatherId: 'step-father',
          motherId: 'mother-dup',
        }),
      ],
      edges: [
        { source: 'shared-ggp', target: 'shared-gp', type: 'parent-child' },
        { source: 'shared-gp', target: 'father-dup', type: 'parent-child' },
        { source: 'shared-gp', target: 'mother-dup', type: 'parent-child' },
        { source: 'father-dup', target: 'ego-dup', type: 'parent-child' },
        { source: 'mother-dup', target: 'ego-dup', type: 'parent-child' },
        { source: 'step-father', target: 'maternal-half-sib', type: 'parent-child' },
        { source: 'mother-dup', target: 'maternal-half-sib', type: 'parent-child' },
      ],
    }

    const { container } = renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'ego-dup', name: '주인공왕', gender: 'MALE' }}
        familyTreeData={treeData}
      />,
    )

    // 1. 추정 생몰년('1320년경–1380') 표시 확인
    expect(screen.getAllByText('1320년경–1380').length).toBeGreaterThanOrEqual(1)

    // 2. 친어머니를 공유하고 아버지가 다른 이부형제가 우측 어머니 분기선 셀([data-mother-line-drop])에 배치됨
    const motherDropCells = container.querySelectorAll('[data-mother-line-drop]')
    expect(motherDropCells).toHaveLength(1)
    expect(motherDropCells[0]).toHaveTextContent('외가이부형')

    // 3. 친가(FF)와 외가(MF) 양쪽에 등장하는 '공통조부'의 외가 쪽 보조 가지가 기본 접혀 있어 '공통증조부'는 1번만 렌더됨
    expect(screen.getAllByText('공통증조부')).toHaveLength(1)
    const expandDupBtn = screen.getByRole('button', {
      name: '공통조부 동일 조상 윗세대 펼치기',
    })
    fireEvent.click(expandDupBtn)
    expect(screen.getAllByText('공통증조부')).toHaveLength(2)
  })

  it('자녀 다중 배우자 모달과 손자녀 소생 귀속 칩, 가계도 내 검색 자동 펼침 및 군주 재위 강조가 동작한다', () => {
    const onPersonClick = jest.fn()
    const treeData: FamilyTreeData = {
      egoId: 'king-root',
      nodes: [
        makeFtPerson('king-root', '태조왕', {
          gender: 'MALE',
          regnalName: '태조',
        }),
        makeFtPerson('crown-prince', '세자왕', {
          gender: 'MALE',
          regnalName: '문종',
          fatherId: 'king-root',
        }),
        makeFtPerson('consort-1', '제1세자빈', { gender: 'FEMALE' }),
        makeFtPerson('consort-2', '제2세자빈', { gender: 'FEMALE' }),
        makeFtPerson('grandson-1', '장손왕자', {
          gender: 'MALE',
          fatherId: 'crown-prince',
          motherId: 'consort-1',
        }),
        makeFtPerson('grandson-2', '차손왕자', {
          gender: 'MALE',
          fatherId: 'crown-prince',
          motherId: 'consort-2',
        }),
      ],
      edges: [
        { source: 'king-root', target: 'crown-prince', type: 'parent-child' },
        {
          source: 'crown-prince',
          target: 'consort-1',
          type: 'spouse',
          marriageRank: 'PRIMARY',
        },
        {
          source: 'crown-prince',
          target: 'consort-2',
          type: 'spouse',
          marriageRank: 'SECONDARY',
        },
        { source: 'crown-prince', target: 'grandson-1', type: 'parent-child' },
        { source: 'consort-1', target: 'grandson-1', type: 'parent-child' },
        { source: 'crown-prince', target: 'grandson-2', type: 'parent-child' },
        { source: 'consort-2', target: 'grandson-2', type: 'parent-child' },
      ],
    }

    renderWithTheme(
      <PersonGenealogyInfographic
        ego={{ id: 'king-root', name: '태조왕', gender: 'MALE', regnalName: '태조' }}
        familyTreeData={treeData}
        onPersonClick={onPersonClick}
      />,
    )

    // 1. 손자녀 카드에 자녀의 다중 배우자 소생 귀속 칩 노출
    expect(screen.getByText('제1세자빈 소생')).toBeInTheDocument()
    expect(screen.getByText('제2세자빈 소생')).toBeInTheDocument()

    // 2. 자녀 배우자 카드의 '다른 배우자 +1명 ▸' 클릭 시 전체 배우자 및 소생 손자녀 모달 오픈
    fireEvent.click(screen.getByRole('button', { name: '다른 배우자 1명 더 보기' }))
    const modalDialog = screen.getByRole('dialog')
    expect(within(modalDialog).getByText('제2세자빈')).toBeInTheDocument()
    expect(within(modalDialog).getByRole('button', { name: '차손왕자' })).toBeInTheDocument()
    fireEvent.click(within(modalDialog).getByRole('button', { name: '차손왕자' }))
    expect(onPersonClick).toHaveBeenCalledWith('grandson-2')

    // 3. 군주 2명 이상 존재 시 '♛ 재위 강조' 토글 및 'PNG 저장' 버튼 노출
    const monarchToggleBtn = screen.getByRole('button', { name: /재위 강조/ })
    expect(monarchToggleBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(monarchToggleBtn)
    expect(monarchToggleBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /PNG 저장/ })).toBeInTheDocument()

    // 4. 직계 집중 모드에서 접혀 있던 손자녀('차손왕자')를 검색하면 자동으로 전체 세대로 펼쳐지고 1/1 매칭됨
    fireEvent.click(screen.getByRole('button', { name: '직계 집중' }))
    expect(screen.queryByText('차손왕자')).not.toBeInTheDocument()
    const searchInput = screen.getByLabelText('가계도 내 인물 검색')
    fireEvent.change(searchInput, { target: { value: '차손왕자' } })
    expect(screen.getByText('차손왕자')).toBeInTheDocument()
    expect(screen.getByText('1/1')).toBeInTheDocument()
  })
})
