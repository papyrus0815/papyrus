import { BadRequestException } from '@nestjs/common'

import {
  AiParagraphReformatService,
  detectPoliteStyle,
  findMissingNumbers,
  hasRichEmbeds,
} from './ai-paragraph-reformat.service'

function makeService(modelText: string | Error) {
  const geminiClient = {
    isConfigured: () => true,
    generateTextOrJson: jest.fn(() =>
      modelText instanceof Error
        ? Promise.reject(modelText)
        : Promise.resolve({ text: modelText, modelName: 'test-model', fallbackNotice: null }),
    ),
  }
  const securityAudit = {
    preparePiiSession: jest.fn((text: string) =>
      Promise.resolve({ maskedText: text, restoreMap: new Map(), redactedCount: 0, categories: [] }),
    ),
    recordAudit: jest.fn(() => Promise.resolve()),
  }
  const service = new AiParagraphReformatService(geminiClient as never, securityAudit as never)
  return { service, geminiClient, securityAudit }
}

const SOURCE =
  '<p>1685년 청군 3,000명이 알바진을 포위했다. 러시아 수비대는 항복했다.</p><p>1686년 러시아가 요새를 다시 세우자 청군이 재차 포위했다.</p>'

describe('AiParagraphReformatService', () => {
  it('요약+목록 응답을 굵은 항목 목록 HTML로 돌려준다', async () => {
    const { service } = makeService(
      JSON.stringify({
        content:
          '청은 두 차례 알바진을 포위했다.\n* 1차 포위: 1685년 청군 3,000명이 포위해 수비대가 항복했다.\n* 2차 포위: 1686년 재건된 요새를 다시 포위했다.',
      }),
    )
    const result = await service.reformatParagraph(
      { eventId: 'ev', title: '알바진 전투', contentHtml: SOURCE },
      'acc',
    )
    expect(result.contentHtml).toBe(
      '<p>청은 두 차례 알바진을 포위했다.</p><ul><li><strong>1차 포위</strong>: 1685년 청군 3,000명이 포위해 수비대가 항복했다.</li><li><strong>2차 포위</strong>: 1686년 재건된 요새를 다시 포위했다.</li></ul>',
    )
    expect(result.missingNumbers).toEqual([])
    expect(result.errorDetail).toBeNull()
  })

  it('원문 숫자가 결과에서 빠지면 알려 준다', async () => {
    const { service } = makeService(
      JSON.stringify({ content: '청은 알바진을 포위했다.\n* 포위: 1685년 포위했다.' }),
    )
    const result = await service.reformatParagraph(
      { eventId: 'ev', title: '알바진', contentHtml: SOURCE },
      'acc',
    )
    expect(result.missingNumbers).toEqual(['3000', '1686'])
  })

  it('링크·사진이 든 단락은 AI를 부르지 않고 거절한다', async () => {
    const { service, geminiClient } = makeService('{}')
    await expect(
      service.reformatParagraph(
        {
          eventId: 'ev',
          title: 't',
          contentHtml: '<p><span data-entity-type="person" data-entity-id="1">강희제</span>가 명했다.</p>',
        },
        'acc',
      ),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(geminiClient.generateTextOrJson).not.toHaveBeenCalled()
  })

  it('모델 오류는 빈 본문과 오류 설명으로 돌려준다', async () => {
    const { service, securityAudit } = makeService(new Error('timeout'))
    const result = await service.reformatParagraph(
      { eventId: 'ev', title: 't', contentHtml: SOURCE },
      'acc',
    )
    expect(result.contentHtml).toBe('')
    expect(result.errorDetail).toBe('timeout')
    expect(securityAudit.recordAudit).toHaveBeenCalled()
  })
})

describe('hasRichEmbeds / findMissingNumbers', () => {
  it('링크·사진·용어 연결을 알아본다', () => {
    expect(hasRichEmbeds('<p>x <img src="a.png"/></p>')).toBe(true)
    expect(hasRichEmbeds('<p><span data-term-id="3">x</span></p>')).toBe(true)
    expect(hasRichEmbeds('<p>평범한 <strong>글</strong></p><ul><li>x</li></ul>')).toBe(false)
  })

  it('한 자리 숫자는 세지 않는다', () => {
    expect(findMissingNumbers('3개 부대, 1689년', '1689년 세 부대')).toEqual([])
    expect(findMissingNumbers('병력 12,000명', '병력 12000명')).toEqual([])
    expect(findMissingNumbers('1945-08-14 통보', '1945년 8월 14일 통보')).toEqual([])
  })

  it('원문 문체를 알아본다', () => {
    expect(detectPoliteStyle('합의였다. 결정했다. 출발점이었습니다.')).toBe(false)
    expect(detectPoliteStyle('충돌했습니다. 번졌습니다.')).toBe(true)
  })
})
