import '@testing-library/jest-dom'
import { useState } from 'react'

import { fireEvent, render, screen } from '@testing-library/react'
import { ThemeProvider } from 'styled-components'

import { getTheme } from '@/shared/styles/theme'

import { type CareerDateValue, EMPTY_CAREER_DATE } from './career-date'
import { CareerDateField } from './career-date-field'

// 달력의 효과음 파일(mp3)은 jest가 읽지 못한다
jest.mock('@/shared/hooks/use-click-sound.hook', () => ({
  useClickSound: () => jest.fn(),
}))

let latest: CareerDateValue = EMPTY_CAREER_DATE
let hasError = false

function Harness() {
  const [value, setValue] = useState<CareerDateValue>(EMPTY_CAREER_DATE)
  latest = value
  return (
    <ThemeProvider theme={getTheme('light')}>
      <CareerDateField
        label="시작일"
        value={value}
        onChange={setValue}
        onErrorChange={(next) => {
          hasError = next
        }}
      />
    </ThemeProvider>
  )
}

const type = (placeholder: string, text: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), {
    target: { value: text },
  })

describe('CareerDateField', () => {
  it('연도만 치면 연도만 아는 날짜가 된다', () => {
    render(<Harness />)
    type('연도', '1950')
    expect(latest).toMatchObject({ iso: '1950-01-01', precision: 'year' })
    expect(hasError).toBe(false)
  })

  it('잠깐 틀린 날짜가 되어도 친 글자를 지우지 않는다', () => {
    render(<Harness />)
    type('연도', '1950')
    type('일', '3')
    expect(hasError).toBe(true)
    expect(screen.getByPlaceholderText('연도')).toHaveValue('1950')
    type('월', '3')
    expect(hasError).toBe(false)
    expect(latest).toMatchObject({ iso: '1950-03-03', precision: 'day' })
  })

  it('1000년 이전은 칸을 떠난 뒤 알린다', () => {
    render(<Harness />)
    const year = screen.getByPlaceholderText('연도')
    fireEvent.focus(year)
    type('연도', '962')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.blur(year)
    expect(screen.getByRole('alert')).toHaveTextContent('1000년 이전')
    expect(hasError).toBe(true)
  })
})
