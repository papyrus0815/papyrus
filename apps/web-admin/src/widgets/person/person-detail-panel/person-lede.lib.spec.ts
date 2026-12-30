import { personLede } from './person-lede.lib'

describe('personLede — 이름 아래 요약', () => {
  it('전기 절이 없으면 약력이 본문으로 나오므로 비운다', () => {
    expect(personLede('군인이자 정치가.', [])).toBe('')
    expect(personLede('군인이자 정치가.', null)).toBe('')
  })

  it('전기 절이 따로 있으면 약력을 평문으로 돌려준다', () => {
    expect(
      personLede('<p>군인이자 <b>정치가</b>.</p><p>대헤트만 &amp; 성주</p>', [{ content: '<p>다른 글</p>' }]),
    ).toBe('군인이자 정치가. 대헤트만 & 성주')
  })

  it('절 안에 같은 글이 있으면 두 번 읽히지 않게 비운다', () => {
    expect(personLede('군인이자 정치가.', [{ content: '<p>군인이자 <i>정치가</i>. 이어서…</p>' }])).toBe('')
  })
})
