import {
  buildComposeInstruction,
  type ComposedDraft,
  dropFutureSections,
  firstYearInTitle,
  normalizeKinds,
  parseComposeResponse,
  removeRepeatedSentences,
} from '../domain/event-narrative-compose'

describe('사건 서술 한 번에 — 갈래·응답', () => {
  it('묶음 사건은 전개를 빼고, 순서는 배경→전개→여파로 맞춘다', () => {
    expect(normalizeKinds(['aftermath', 'background'], false)).toEqual(['background', 'aftermath'])
    expect(normalizeKinds(undefined, true)).toEqual(['background', 'aftermath'])
    expect(normalizeKinds(['narrative', 'bogus'], false)).toEqual(['narrative'])
  })

  it('응답을 읽을 때 빈 단락은 버리고 전개의 요약은 받지 않는다', () => {
    const draft = parseComposeResponse(
      JSON.stringify({
        background: { lead: ' 도입 ', sections: [{ title: '원인', content: '내용' }, { title: '', content: 'x' }] },
        narrative: { lead: '쓰면 안 됨', sections: [{ title: '개전', content: '내용' }] },
      }),
      ['background', 'narrative'],
    )
    expect(draft?.background).toEqual({ lead: '도입', sections: [{ title: '원인', content: '내용' }] })
    expect(draft?.narrative?.lead).toBe('')
    expect(parseComposeResponse('not json', ['background'])).toBeNull()
  })

  it('최근 사건이면 장기 평가 금지, 오늘 날짜를 알려 준다', () => {
    const recent = buildComposeInstruction({ kinds: ['aftermath'], format: 'prose', todayIso: '2026-12-07', isRecent: true })
    expect(recent).toContain('오늘은 2026-12-07')
    expect(recent).toContain("'역사적 평가'")
    expect(recent).not.toContain('최소 300자')
  })
})

describe('사건 서술 한 번에 — 걸러내기', () => {
  it('소제목 시기가 올해 뒤인 단락을 뺀다', () => {
    expect(firstYearInTitle('신냉전적 공존의 고착화 (2027년 이후)')).toBe(2027)
    expect(firstYearInTitle('카르타고 멸망 (기원전 146년)')).toBe(-146)
    expect(firstYearInTitle('제목만')).toBeNull()
    const draft: ComposedDraft = {
      aftermath: {
        lead: '',
        sections: [
          { title: '무역 휴전 (2026년 10월)', content: 'a' },
          { title: '역사적 평가 (2027년 이후)', content: 'b' },
        ],
      },
    }
    expect(dropFutureSections(draft, 2026)).toBe(1)
    expect(draft.aftermath?.sections.map((section) => section.title)).toEqual(['무역 휴전 (2026년 10월)'])
  })

  it('앞 갈래·이미 써 둔 글과 거의 같은 문장은 빼고, 비게 된 단락은 지운다', () => {
    const repeated = '정상회담 직전인 2026년 9월 21일 비무장지대 내 지뢰 폭발 사건이 발생하며 한반도의 군사적 긴장이 최고조에 달했습니다.'
    const draft: ComposedDraft = {
      background: { lead: '', sections: [{ title: '한반도 긴장', content: repeated }] },
      narrative: {
        lead: '',
        sections: [
          { title: '셋째 날', content: `${repeated.replace('달했습니다', '달했다')} 양국 정상은 9월 26일 공동 성명을 발표했습니다.` },
          { title: '반복뿐', content: repeated },
        ],
      },
      aftermath: { lead: '회담은 트럼프 행정부 2기의 출범 이후 고조된 양국 간 무역 갈등을 관리하기 위한 자리였습니다.', sections: [] },
    }
    const result = removeRepeatedSentences(draft, [
      '이번 회담은 트럼프 행정부 2기의 출범 이후 고조된 양국 간 무역 갈등을 관리하기 위한 자리였습니다.',
    ])
    expect(result.removed).toBe(3)
    expect(draft.background?.sections).toHaveLength(1)
    expect(draft.narrative?.sections).toEqual([{ title: '셋째 날', content: '양국 정상은 9월 26일 공동 성명을 발표했습니다.' }])
    expect(draft.aftermath?.lead).toBe('')
  })

  it('짧은 연결문과 목록 줄의 다른 내용은 그대로 둔다', () => {
    const draft: ComposedDraft = {
      background: { lead: '', sections: [{ title: 'a', content: '전투가 끝났다.' }] },
      narrative: {
        lead: '',
        sections: [{ title: 'b', content: '전투가 끝났다.\n* 소련 참전: 8월 9일 소련이 만주로 진격했다.\n* 묵살 표기: 7월 28일 스즈키 총리가 선언을 묵살한다고 말했다.' }],
      },
    }
    expect(removeRepeatedSentences(draft, []).removed).toBe(0)
    expect(draft.narrative?.sections[0].content.split('\n')).toHaveLength(3)
  })
})
