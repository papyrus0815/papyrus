import { canAiFill, listAiFilled, untouchedAiFields } from './ai-filled'

describe('AI가 채운 칸', () => {
  it('사람이 적은 글은 지키고, 빈 칸과 AI가 쓴 그대로인 칸만 다시 쓴다', () => {
    expect(canAiFill('', undefined, false)).toBe(true)
    expect(canAiFill('내가 적은 이름', undefined, false)).toBe(false)
    expect(canAiFill('AI 이름', 'AI 이름', false)).toBe(true)
    expect(canAiFill('AI 이름을 고침', 'AI 이름', false)).toBe(false)
    expect(canAiFill('내가 적은 이름', undefined, true)).toBe(true)
  })
  it('사람이 고친 칸은 표시에서 빠진다', () => {
    const marks = untouchedAiFields(
      { title: '워털루 전투', location: '워털루', persons: '3' },
      { title: '워털루 전투', location: '벨기에 워털루' },
    )
    expect([...marks]).toEqual(['title'])
  })
  it('채운 칸을 단계 순서로 늘어놓는다', () => {
    expect(listAiFilled({ keywords: 'a', title: 'b', sides: '2' }).map((field) => field.label)).toEqual([
      '사건명',
      '진영',
      '키워드',
    ])
  })
})
