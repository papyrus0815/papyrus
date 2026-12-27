import { nameHue, nameHueStyle } from './name-tone'

describe('nameHue — 글자 동그라미 색', () => {
  it('같은 이름은 같은 색, 0~359 범위', () => {
    expect(nameHue('헤르치 할레비')).toBe(nameHue('헤르치 할레비'))
    for (const name of ['이란', '알리 하메네이', '', 'Trump']) {
      const hue = nameHue(name)
      expect(hue).toBeGreaterThanOrEqual(0)
      expect(hue).toBeLessThan(360)
    }
  })

  it('인라인 스타일 변수로 건다', () => {
    expect(nameHueStyle('모하마드 바게리')).toEqual({ '--name-hue': String(nameHue('모하마드 바게리')) })
  })
})
