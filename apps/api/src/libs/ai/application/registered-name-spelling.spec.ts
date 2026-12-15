import {
  alignRegisteredSpellings,
  buildSpellingReplacements,
  foldNameSpelling,
  spellingVariants,
} from './registered-name-spelling'

describe('foldNameSpelling', () => {
  it('첫 글자 킬 → 힐, 핵심 이름 끝 리히 → 리크 (서수는 그대로)', () => {
    expect(foldNameSpelling('킬데베르트1세')).toBe('힐데베르트1세')
    expect(foldNameSpelling('테우데리히 2세')).toBe('테우데리크 2세')
    expect(foldNameSpelling('킬데리히')).toBe('힐데리크')
    expect(foldNameSpelling('클로타르 1세')).toBe('클로타르 1세')
  })
})

describe('spellingVariants', () => {
  it('등록 이름의 다른 표기 — 자기 자신은 빼고', () => {
    expect(spellingVariants('힐데베르트 1세')).toEqual(['킬데베르트 1세'])
    expect(spellingVariants('힐데리크 3세').sort()).toEqual(['킬데리크 3세', '킬데리히 3세', '힐데리히 3세'].sort())
  })
  it('흔들림 자리가 없거나 너무 짧으면 없음', () => {
    expect(spellingVariants('클로비스 1세')).toEqual([])
    expect(spellingVariants('힐다')).toEqual([])
  })
})

describe('buildSpellingReplacements + alignRegisteredSpellings', () => {
  const replacements = buildSpellingReplacements([
    '힐데베르트 1세',
    '힐데베르트 2세',
    '힐페리크 1세',
    '테우데리크 2세',
  ])

  it('AI 글의 다른 표기를 등록 표기로 — 서수 붙은 이름과 핵심 이름 둘 다, 조사는 그대로', () => {
    const text = '킬데베르트 1세는 킬페리크 1세와 다투었고, 훗날 킬데베르트 가문의 테우데리히 2세가 뒤를 이었다.'
    expect(alignRegisteredSpellings(text, replacements)).toBe(
      '힐데베르트 1세는 힐페리크 1세와 다투었고, 훗날 힐데베르트 가문의 테우데리크 2세가 뒤를 이었다.',
    )
  })

  it('다른 낱말 안의 같은 글자는 건드리지 않는다', () => {
    expect(alignRegisteredSpellings('스킬데베르트', replacements)).toBe('스킬데베르트')
  })

  it('다른 표기가 그 자체로 등록 이름이면 바꾸지 않는다', () => {
    const withBoth = buildSpellingReplacements(['힐페리크 1세', '킬페리크 2세'])
    expect(alignRegisteredSpellings('킬페리크 2세', withBoth)).toBe('킬페리크 2세')
    expect(alignRegisteredSpellings('킬페리크 1세', withBoth)).toBe('힐페리크 1세')
  })
})
