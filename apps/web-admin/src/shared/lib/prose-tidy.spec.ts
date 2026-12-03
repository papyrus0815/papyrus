import { tidyProseHtml } from './prose-tidy'

describe('tidyProseHtml', () => {
  it('빈 단락(<br>·nbsp·공백)과 빈 글꼴을 걷어낸다', () => {
    const html =
      '<p>앞</p><p><br></p><div class="prose-hr" role="separator"></div><p><br></p><p><font color="#000000"></font></p><h2><font color="#000000">1.2 제목</font></h2><p>&nbsp;</p><p>뒤</p>'
    expect(tidyProseHtml(html)).toBe(
      '<p>앞</p><div class="prose-hr" role="separator"></div><h2><font color="#000000">1.2 제목</font></h2><p>뒤</p>',
    )
  })

  it('글자가 있는 단락·목록·표는 그대로', () => {
    const html = '<p>본문 <br>둘째 줄</p><ul><li><br></li></ul><table><tr><td></td></tr></table>'
    expect(tidyProseHtml(html)).toBe(html)
  })

  it('빈 글꼴이 겹쳐 있어도 걷어낸다', () => {
    expect(tidyProseHtml('<p><font><font color="red"></font></font></p><p>x</p>')).toBe('<p>x</p>')
  })

  it('글쓴이가 띄운 빈 줄은 한 줄로 남긴다', () => {
    expect(tidyProseHtml('<p>앞</p><p><br></p><p>뒤</p>')).toBe('<p>앞</p><p><br></p><p>뒤</p>')
  })

  it('연달아 띄운 빈 줄은 한 줄로 줄이고, 빈 <p></p>도 한 줄 높이로 맞춘다', () => {
    expect(tidyProseHtml('<p>앞</p><p><br></p><p>&nbsp;</p><p></p><p>뒤</p>')).toBe(
      '<p>앞</p><p><br></p><p>뒤</p>',
    )
    expect(tidyProseHtml('<p>앞</p><p></p><p>뒤</p>')).toBe('<p>앞</p><p><br></p><p>뒤</p>')
  })

  it('본문 맨 앞·맨 끝과 목록·표·<hr> 옆의 빈 줄은 지운다', () => {
    expect(tidyProseHtml('<p><br></p><p>본문</p><p><br></p><p><br></p>')).toBe('<p>본문</p>')
    expect(tidyProseHtml('<p>앞</p><p><br></p><ul><li>항목</li></ul><p><br></p><p>뒤</p>')).toBe(
      '<p>앞</p><ul><li>항목</li></ul><p>뒤</p>',
    )
    expect(tidyProseHtml('<p>앞</p><p><br></p><hr><p><br></p><p>뒤</p>')).toBe('<p>앞</p><hr><p>뒤</p>')
  })

  it('빈 문자열은 그대로', () => {
    expect(tidyProseHtml('')).toBe('')
  })
})
