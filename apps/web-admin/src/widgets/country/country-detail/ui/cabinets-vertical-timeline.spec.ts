import { buildTimelineIntervals, timelineTickStep } from './cabinets-vertical-timeline'

const NOW = 2026.9

describe('buildTimelineIntervals — 축 눈금과 빈 세월', () => {
  it('과거순: 두 취임 사이를 지나간 십 년 눈금, 공백 없으면 간격 0', () => {
    const intervals = buildTimelineIntervals(
      [
        { startYearFrac: 1885.97, endYearFrac: 1888.33 },
        { startYearFrac: 1888.33, endYearFrac: 1889.8 },
        { startYearFrac: 1891.3, endYearFrac: 1892.6 },
      ],
      NOW,
    )
    expect(intervals[0]).toEqual({ spacerPx: 0, dashed: false, ticks: [] })
    expect(intervals[1]).toEqual({ spacerPx: 0, dashed: false, ticks: [] })
    expect(intervals[2].ticks).toEqual([1890])
    expect(intervals[2].dashed).toBe(true)
  })

  it('44년 기록 공백은 점선 + 간격 상한 + 그 사이 눈금 전부', () => {
    const intervals = buildTimelineIntervals(
      [
        { startYearFrac: 1900.8, endYearFrac: 1901.36 },
        { startYearFrac: 1945.63, endYearFrac: 1945.77 },
      ],
      NOW,
    )
    expect(intervals[1]).toEqual({ spacerPx: 56, dashed: true, ticks: [1910, 1920, 1930, 1940] })
  })

  it('최신순: 눈금은 내려가는 순서, 빈 세월은 거꾸로 잰다', () => {
    const intervals = buildTimelineIntervals(
      [
        { startYearFrac: 1945.63, endYearFrac: 1945.77 },
        { startYearFrac: 1900.8, endYearFrac: 1901.36 },
      ],
      NOW,
    )
    expect(intervals[1].ticks).toEqual([1940, 1930, 1920, 1910])
    expect(intervals[1].dashed).toBe(true)
  })

  it('진행 중(퇴임 없음) 행 뒤는 오늘을 끝으로 보고, 날짜 없는 행은 건너뛴다', () => {
    const intervals = buildTimelineIntervals(
      [
        { startYearFrac: 2020.1, endYearFrac: null },
        { startYearFrac: null, endYearFrac: null },
        { startYearFrac: 2025.5, endYearFrac: null },
      ],
      NOW,
    )
    expect(intervals[1]).toEqual({ spacerPx: 0, dashed: false, ticks: [] })
    expect(intervals[2]).toEqual({ spacerPx: 0, dashed: false, ticks: [] })
  })

  it('눈금 간격은 목록 폭에 따라 10 · 50 · 100년', () => {
    expect(timelineTickStep(70)).toBe(10)
    expect(timelineTickStep(300)).toBe(50)
    expect(timelineTickStep(900)).toBe(100)
  })
})
