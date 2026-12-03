import { editDistance, isNearSpelling, toJamoTokens } from './korean-name-similarity'

describe('korean-name-similarity', () => {
  it('음절을 초성·중성·종성으로 푼다', () => {
    expect(toJamoTokens('한')).toHaveLength(3)
    expect(toJamoTokens('드')).toHaveLength(2)
    expect(editDistance(toJamoTokens('드'), toJamoTokens('트'))).toBe(1)
  })

  it('외래어 표기 흔들림은 같은 이름으로 본다', () => {
    expect(isNearSpelling('아르파드', '아르파트')).toBe(true)
    expect(isNearSpelling('로마노프', '로마노브')).toBe(true)
    expect(isNearSpelling('브라간사', '브라간자')).toBe(true)
  })

  it('짧은 이름·두 군데 이상 다른 이름은 다른 이름', () => {
    // 본관+성씨 — 한 자모 차이가 곧 다른 가문
    expect(isNearSpelling('청주한', '청주안')).toBe(false)
    expect(isNearSpelling('합스부르크', '호엔촐레른')).toBe(false)
    expect(isNearSpelling('아르파드', '아르마냐크')).toBe(false)
  })
})
