import { readableErrorMessage } from './readable-error'

describe('readableErrorMessage', () => {
  it('전역 예외 필터·Nest 기본·그냥 문장을 모두 읽는다', () => {
    expect(readableErrorMessage(new Error('{"success":false,"error":{"name":"BadRequestException","message":"위치가 필요합니다"}}'))).toBe(
      '위치가 필요합니다',
    )
    expect(readableErrorMessage(new Error('{"statusCode":400,"message":["a","b"]}'))).toBe('a, b')
    expect(readableErrorMessage(new Error('네트워크 오류'))).toBe('네트워크 오류')
    expect(readableErrorMessage(null, '기본')).toBe('기본')
  })
})
