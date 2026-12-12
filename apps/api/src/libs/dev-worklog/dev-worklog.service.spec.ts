import { BadRequestException } from '@nestjs/common'

import { DevWorklogService } from './dev-worklog.service'

describe('DevWorklogService — 개발자 작업 게시판 서비스', () => {
  const service = new DevWorklogService()

  it('정본 JSON(dev-worklog.json)에서 기록된 작업 내역 목록을 읽는다', () => {
    const entries = service.list()
    expect(Array.isArray(entries)).toBe(true)
    expect(entries.length).toBeGreaterThanOrEqual(5)
    expect(entries[0]).toHaveProperty('title')
    expect(entries[0]).toHaveProperty('category')
    expect(entries[0]).toHaveProperty('status')
  })

  it('제목이나 요약이 비어 있으면 400 예외를 던진다', () => {
    expect(() =>
      service.create({
        title: '   ',
        category: 'EVENT',
        summary: '요약',
      }),
    ).toThrow(BadRequestException)

    expect(() =>
      service.create({
        title: '제목',
        category: 'EVENT',
        summary: '',
      }),
    ).toThrow(BadRequestException)
  })
})
