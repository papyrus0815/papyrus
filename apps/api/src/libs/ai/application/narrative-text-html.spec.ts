import { htmlToNarrativeText, narrativeTextToHtml } from './narrative-text-html'

describe('narrativeTextToHtml', () => {
  it('요약 문단 + "* 항목: 내용" 줄을 문단과 굵은 항목 목록으로 바꾼다', () => {
    expect(
      narrativeTextToHtml(
        '포츠담 선언 뒤 일본은 항복을 미뤘다.\n* 묵살 표기: 스즈키 총리가 "묵살"이라 했다.\n* 소련 참전 : 8월 8일 대일 선전포고.',
      ),
    ).toBe(
      '<p>포츠담 선언 뒤 일본은 항복을 미뤘다.</p>' +
        '<ul><li><strong>묵살 표기</strong>: 스즈키 총리가 "묵살"이라 했다.</li>' +
        '<li><strong>소련 참전</strong>: 8월 8일 대일 선전포고.</li></ul>',
    )
  })

  it('AI가 항목을 **굵게** 감싸 와도 같은 모양이 된다', () => {
    expect(narrativeTextToHtml('- **원폭 투하**: 8월 6일 히로시마.')).toBe(
      '<ul><li><strong>원폭 투하</strong>: 8월 6일 히로시마.</li></ul>',
    )
  })

  it('시각(03:00)·숫자 앞부분은 항목으로 보지 않는다', () => {
    expect(narrativeTextToHtml('* 1951-04-11 03:00 해임 발표')).toBe(
      '<ul><li>1951-04-11 03:00 해임 발표</li></ul>',
    )
    expect(narrativeTextToHtml('* 1945: 종전')).toBe('<ul><li>1945: 종전</li></ul>')
  })

  it('산문은 예전처럼 빈 줄로 문단을 나누고 태그를 이스케이프한다', () => {
    expect(narrativeTextToHtml('첫 문단 <b>x</b>\n둘째 줄\n\n둘째 문단')).toBe(
      '<p>첫 문단 &lt;b&gt;x&lt;/b&gt;<br/>둘째 줄</p><p>둘째 문단</p>',
    )
    expect(narrativeTextToHtml('   ')).toBe('')
  })

  it('문단 중간의 **굵게**는 굵은 글씨로, 그 문장은 목록이 아니다', () => {
    expect(narrativeTextToHtml('**포츠담 선언**이 발표되었다.')).toBe(
      '<p><strong>포츠담 선언</strong>이 발표되었다.</p>',
    )
  })
})

describe('htmlToNarrativeText', () => {
  it('목록은 "* 항목: 내용" 줄로 남기고 문단은 빈 줄로 나눈다', () => {
    const html =
      '<p>요약 &amp; 정리</p><ul><li><strong>묵살 표기</strong>: 내용 1</li><li><strong>소련 참전</strong>: 내용 2</li></ul><p>끝</p>'
    expect(htmlToNarrativeText(html)).toBe('요약 & 정리\n\n* 묵살 표기: 내용 1\n* 소련 참전: 내용 2\n\n끝')
  })

  it('되돌리면 같은 HTML이 된다', () => {
    const html = '<p>요약</p><ul><li><strong>항목</strong>: 내용</li></ul>'
    expect(narrativeTextToHtml(htmlToNarrativeText(html))).toBe(html)
  })
})
