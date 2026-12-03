import { findSimilarDynasty, isNearSpelling } from './korean-name-similarity'

const dynasties = [
  { id: 'arpad', name: '아르파드 왕조' },
  { id: 'habsburg', name: '합스부르크 가문' },
  { id: 'cheongju-han', name: '청주 한씨' },
]

describe('findSimilarDynasty', () => {
  it('꼬리만 다른 같은 가문', () => {
    expect(findSimilarDynasty('합스부르크 왕가', dynasties)?.id).toBe(
      'habsburg',
    )
  })

  it('표기가 한 자모 다른 가문', () => {
    expect(findSimilarDynasty('아르파트 가문', dynasties)?.id).toBe('arpad')
  })

  it('짧은 본관+성씨는 한 자모 차이도 다른 가문', () => {
    expect(isNearSpelling('청주한', '청주안')).toBe(false)
    expect(findSimilarDynasty('청주 안씨', dynasties)).toBeNull()
  })

  it('없는 가문은 null', () => {
    expect(findSimilarDynasty('부르봉 가문', dynasties)).toBeNull()
  })
})
