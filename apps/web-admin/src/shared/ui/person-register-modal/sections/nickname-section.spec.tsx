import React, { useState } from 'react'

import '@testing-library/jest-dom'
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import { type NicknameRow, NicknameSection } from './nickname-section'

const latest: { rows: NicknameRow[] } = { rows: [] }

function Harness({ initial }: { initial: NicknameRow[] }) {
  const [rows, setRows] = useState(initial)
  latest.rows = rows
  return <NicknameSection rows={rows} setRows={setRows} markDirty={jest.fn()} />
}

describe('NicknameSection', () => {
  it('추가하면 새 줄이 생기고 이름 칸에 커서가 간다', () => {
    renderWithTheme(<Harness initial={[]} />)
    fireEvent.click(screen.getByRole('button', { name: '별칭 추가' }))
    expect(screen.getByRole('textbox', { name: '별칭' })).toHaveFocus()
    fireEvent.change(screen.getByRole('textbox', { name: '별칭' }), { target: { value: '충무공' } })
    expect(latest.rows).toEqual([{ nickname: '충무공', type: '', reason: '' }])
  })

  it('유래에 붙여넣은 줄바꿈은 한 줄로 펴고, 고른 줄만 지운다', () => {
    renderWithTheme(
      <Harness
        initial={[
          { nickname: '가', type: '', reason: '' },
          { nickname: '나', type: '', reason: '' },
        ]}
      />,
    )
    fireEvent.change(screen.getAllByRole('textbox', { name: '별칭 이유' })[1], {
      target: { value: '첫 줄\n둘째 줄' },
    })
    expect(latest.rows[1].reason).toBe('첫 줄 둘째 줄')
    fireEvent.click(screen.getByRole('button', { name: "별칭 '가' 삭제" }))
    expect(latest.rows.map((row) => row.nickname)).toEqual(['나'])
  })
})
