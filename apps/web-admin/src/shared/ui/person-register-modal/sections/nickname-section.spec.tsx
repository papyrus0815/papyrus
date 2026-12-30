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
  it('단추 없이 빈 줄에 바로 쓰고, 쓰면 다음 빈 줄이 이어진다', () => {
    renderWithTheme(<Harness initial={[]} />)
    const nameInputs = () => screen.getAllByRole('textbox', { name: '별칭' })
    expect(nameInputs()).toHaveLength(1)
    expect(latest.rows).toEqual([]) // 빈 줄은 값이 아니다
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    const first = nameInputs()[0]
    first.focus()
    fireEvent.change(first, { target: { value: '충무공' } })
    expect(latest.rows).toEqual([{ nickname: '충무공', type: '', reason: '' }])
    expect(nameInputs()).toHaveLength(2)
    expect(nameInputs()[0]).toHaveFocus()

    // 도로 지운 줄이 마지막이면 빈 줄을 또 세우지 않는다
    fireEvent.change(first, { target: { value: '' } })
    expect(nameInputs()).toHaveLength(1)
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
