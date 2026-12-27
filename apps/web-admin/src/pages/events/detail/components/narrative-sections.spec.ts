/**
 * 배경·전개가 **한 배열(eventSections)을 나눠 쓰는** 구조의 계약을 고정한다.
 *
 * 서버는 PUT마다 eventSections를 통째로 delete-and-recreate한다 — 그래서 여기서
 * 가장 위험한 회귀는 "배경 단락을 고쳤더니 전개 단락이 통째로 사라지는" 것이다.
 * 아래 테스트는 그 한 줄(두 묶음을 항상 합쳐 보낸다)을 잠근다.
 */
import { sanitizeRichTextHtml } from '@/shared/lib/sanitize-rich-text-html'

import {
  AFTERMATH_TYPE,
  BACKGROUND_TYPE,
  backgroundLength,
  isBackgroundSection,
  LONG_BACKGROUND_CHARS,
  mergeSectionPayload,
  NARRATIVE_TYPE,
  plainTextLength,
  sectionKindOf,
  shouldCollapseBackground,
  shouldCollapseLongSection,
  type SectionRow,
  splitTitlePeriod,
  extractBodyLeadPeriod,
  formatPeriodLabel,
  syncRowsWithServer,
  addHeadingAnchors,
  deriveParagraphTitle,
  detectSummaryBackgroundOverlap,
  extractProseHeadings,
  splitHtmlParagraphBlocks,
} from './narrative-sections.lib'

const row = (over: Partial<SectionRow> = {}): SectionRow => ({
  key: `k-${Math.random()}`,
  title: '제목',
  content: '<p>본문</p>',
  ...over,
})

describe('배경/전개 분류', () => {
  it("sectionType이 'background'일 때만 배경이다", () => {
    expect(isBackgroundSection(BACKGROUND_TYPE)).toBe(true)
    expect(isBackgroundSection(NARRATIVE_TYPE)).toBe(false)
  })

  /* 레거시 값 — 등록 폼은 'content'로, 아주 예전 행은 null로 저장했다. 둘 다 전개다. */
  it('레거시 sectionType(content·null)은 전개로 본다', () => {
    expect(isBackgroundSection('content')).toBe(false)
    expect(isBackgroundSection(null)).toBe(false)
    expect(isBackgroundSection(undefined)).toBe(false)
  })
})

describe('여파 분류', () => {
  /* 시드가 여파 장(章)을 'aftermath'로 쓴다 — 예전엔 전개로 떨어져 전개 단락 사이에 섞였다. */
  it("'aftermath'는 여파, 'process'는 전개다", () => {
    expect(sectionKindOf(AFTERMATH_TYPE)).toBe('aftermath')
    expect(sectionKindOf('process')).toBe('narrative')
    expect(sectionKindOf(BACKGROUND_TYPE)).toBe('background')
    expect(sectionKindOf(null)).toBe('narrative')
  })
})

describe('mergeSectionPayload', () => {
  it('전개를 고쳐도 여파 단락이 payload에 남고, order는 배경 → 전개 → 여파', () => {
    const merged = mergeSectionPayload(
      [row({ title: '배경1', sectionType: BACKGROUND_TYPE })],
      [row({ title: '전개1', sectionType: 'process' })],
      [row({ title: '여파1', sectionType: AFTERMATH_TYPE })],
    )
    expect(merged.map((section) => [section.title, section.order, section.sectionType])).toEqual([
      ['배경1', 0, BACKGROUND_TYPE],
      ['전개1', 1, 'process'],
      ['여파1', 2, AFTERMATH_TYPE],
    ])
  })

  it('배경 한 단락만 고쳐도 전개 단락이 payload에 그대로 실린다', () => {
    const merged = mergeSectionPayload(
      [row({ title: '배경1', sectionType: BACKGROUND_TYPE })],
      [
        row({ title: '전개1', sectionType: NARRATIVE_TYPE }),
        row({ title: '전개2', sectionType: NARRATIVE_TYPE }),
      ],
      [],
    )
    expect(merged.map((section) => section.title)).toEqual([
      '배경1',
      '전개1',
      '전개2',
    ])
  })

  it('order는 배경 → 전개 순 통산 — 다음 GET의 분리·정렬을 되돌린다', () => {
    const merged = mergeSectionPayload(
      [row({ title: '배경1' }), row({ title: '배경2' })],
      [row({ title: '전개1' })],
      [],
    )
    expect(merged.map((section) => section.order)).toEqual([0, 1, 2])
    expect(merged.map((section) => section.sectionType)).toEqual([
      BACKGROUND_TYPE,
      BACKGROUND_TYPE,
      NARRATIVE_TYPE,
    ])
  })

  it('sectionType이 없는 row는 자기 묶음의 타입을 받는다', () => {
    const merged = mergeSectionPayload(
      [row({ sectionType: undefined })],
      [row({ sectionType: undefined })],
      [row({ sectionType: undefined })],
    )
    expect(merged[0].sectionType).toBe(BACKGROUND_TYPE)
    expect(merged[1].sectionType).toBe(NARRATIVE_TYPE)
    expect(merged[2].sectionType).toBe(AFTERMATH_TYPE)
  })

  it('"+추가"만 누른 빈 row는 서버로 새지 않는다', () => {
    const merged = mergeSectionPayload(
      [row({ title: '배경1' }), row({ title: '', content: '' })],
      [],
      [],
    )
    expect(merged).toHaveLength(1)
  })

  it('제목이 비어도 본문이 있으면 그대로 보낸다 — 빈 제목을 대체하지 않는다', () => {
    const merged = mergeSectionPayload(
      [row({ title: '   ', content: '<p>내용</p>' })],
      [],
      [],
    )
    expect(merged).toEqual([
      {
        title: '',
        content: '<p>내용</p>',
        order: 0,
        sectionType: BACKGROUND_TYPE,
      },
    ])
  })
})

describe('syncRowsWithServer', () => {
  const nextKey = () => 'new-key'

  it('길이가 같으면 키를 보존한다 — 편집 중 input이 remount되지 않도록', () => {
    const prev = [row({ key: 'a', title: '1', serverId: 'srv-1' })]
    const next = syncRowsWithServer(
      prev,
      [{ id: 'srv-1', title: '1', content: '<p>본문</p>', sectionType: null }],
      nextKey,
    )
    expect(next[0].key).toBe('a')
  })

  /* 인라인 편집 중(pendingCommit: true)인 단락은 아직 이전 상태를 담은 응답에 덮이지 않는다. */
  it('사용자가 막 친 값(pendingCommit)은 이전 상태를 담은 응답에 덮이지 않는다', () => {
    const prev = [
      row({ key: 'a', title: '새로 친 제목', serverId: 'srv-1', pendingCommit: true }),
    ]
    const next = syncRowsWithServer(
      prev,
      [{ id: 'srv-2', title: '옛 제목', content: '<p>본문</p>' }],
      nextKey,
    )
    expect(next[0].title).toBe('새로 친 제목')
    expect(next[0].serverId).toBe('srv-2')
  })

  it('외부 AI 일괄 반영·교체로 새 단락이 들어오면 새로고침 없이 즉시 새 제목·본문으로 갱신된다', () => {
    const prev = [
      row({ key: 'a', title: '이전 단락', content: '<p>이전 본문</p>', serverId: 'srv-old' }),
    ]
    const next = syncRowsWithServer(
      prev,
      [{ id: 'srv-new', title: 'AI 새 단락', content: '<p>AI 새 본문</p>', sectionType: 'narrative' }],
      nextKey,
    )
    expect(next).toHaveLength(1)
    expect(next[0].key).toBe('a')
    expect(next[0].serverId).toBe('srv-new')
    expect(next[0].title).toBe('AI 새 단락')
    expect(next[0].content).toBe('<p>AI 새 본문</p>')
  })

  it('전개 쓰기로 열린 빈 자리표시 단락이 있을 때 AI 단락이 반영되면 빈 줄이 새 단락을 덮어쓰지 않는다', () => {
    const emptyPlaceholder = row({ key: 'empty-1', title: '', content: '', sectionType: 'narrative' })
    const singleReplaced = syncRowsWithServer(
      [emptyPlaceholder],
      [{ id: 'srv-ai-1', title: '발단', content: '<p>전개 1단락 본문</p>', sectionType: 'narrative' }],
      nextKey,
    )
    expect(singleReplaced).toHaveLength(1)
    expect(singleReplaced[0].title).toBe('발단')
    expect(singleReplaced[0].content).toBe('<p>전개 1단락 본문</p>')

    const multiReplaced = syncRowsWithServer(
      [emptyPlaceholder],
      [
        { id: 'srv-ai-1', title: '발단', content: '<p>1단락</p>', sectionType: 'narrative' },
        { id: 'srv-ai-2', title: '결말', content: '<p>2단락</p>', sectionType: 'narrative' },
      ],
      nextKey,
    )
    expect(multiReplaced.map((item) => item.title)).toEqual(['발단', '결말'])
  })

  it('서버에서 삭제·교체된 기존 단락(serverId 보유)은 길이 불일치 시 되살아나지 않는다', () => {
    const prev = [
      row({ key: 'a', title: '옛 1', serverId: 'srv-1' }),
      row({ key: 'b', title: '옛 2', serverId: 'srv-2' }),
    ]
    const next = syncRowsWithServer(
      prev,
      [
        { id: 'srv-3', title: '새 1', content: '<p>새 본문 1</p>' },
        { id: 'srv-4', title: '새 2', content: '<p>새 본문 2</p>' },
        { id: 'srv-5', title: '새 3', content: '<p>새 본문 3</p>' },
      ],
      nextKey,
    )
    expect(next.map((item) => item.title)).toEqual(['새 1', '새 2', '새 3'])
  })

  it('낙관적 임시 ID(opt-sec-*)는 mergeSectionPayload 직렬화 시 서버 id로 보내지 않는다', () => {
    const merged = mergeSectionPayload(
      [row({ serverId: 'opt-sec-0-background', title: 'AI 배경 1', content: '<p>내용</p>' })],
      [row({ serverId: 'real-srv-1', title: '기존 전개 1', content: '<p>전개</p>' })],
      [],
    )
    expect(merged[0]).not.toHaveProperty('id')
    expect(merged[1].id).toBe('real-srv-1')
  })

  it('아직 commit되지 않은 빈 tail row는 유실되지 않는다', () => {
    const prev = [
      row({ key: 'a', title: '1', serverId: 'srv-1' }),
      row({ key: 'b', title: '', content: '' }),
    ]
    const next = syncRowsWithServer(
      prev,
      [{ id: 'srv-1', title: '1', content: '<p>본문</p>' }],
      nextKey,
    )
    expect(next).toHaveLength(2)
    expect(next[1].key).toBe('b')
  })
})

describe('splitTitlePeriod', () => {
  it('제목 끝 줄표 뒤 날짜도 떼어 날짜 줄로 올린다', () => {
    expect(splitTitlePeriod('휴전 — 2025-06-24')).toEqual({ title: '휴전', period: '2025-06-24' })
    expect(splitTitlePeriod('개전 – 1950년 6월 25일')).toEqual({ title: '개전', period: '1950년 6월 25일' })
    expect(splitTitlePeriod('철수 - 1953-07 ~ 1953-08')).toEqual({ title: '철수', period: '1953-07 ~ 1953-08' })
  })

  it('줄표 뒤가 날짜가 아니거나 낱말 속 숫자면 그대로 둔다', () => {
    expect(splitTitlePeriod('개전 — 라이징 라이언 작전')).toEqual({ title: '개전 — 라이징 라이언 작전', period: null })
    expect(splitTitlePeriod('결과 — 6월 14일~21일의 상호 공습전')).toEqual({
      title: '결과 — 6월 14일~21일의 상호 공습전',
      period: null,
    })
    expect(splitTitlePeriod('F-15 요격전')).toEqual({ title: 'F-15 요격전', period: null })
  })

  it('제목 앞 날짜도 시기로 뗀다', () => {
    expect(splitTitlePeriod('1997년 7월 8일 NATO 정상회의 초청')).toEqual({
      title: 'NATO 정상회의 초청',
      period: '1997년 7월 8일',
    })
    expect(splitTitlePeriod('1872-10-14 개통식 — 천황 친림').period).toBe('1872-10-14')
    expect(splitTitlePeriod('1970년대: 투기꾼의 아수라장')).toEqual({ title: '투기꾼의 아수라장', period: '1970년대' })
    expect(splitTitlePeriod('1874~1880년 코베 측 확장').period).toBe('1874~1880년')
    expect(splitTitlePeriod('1867년 11월 9일(음력 10월 14일) 니조성 의식').title).toBe('니조성 의식')
    expect(splitTitlePeriod('1914년 6월 ~ 7월: 7월 위기')).toEqual({
      title: '7월 위기',
      period: '1914년 6월 ~ 7월',
    })
  })

  it('제목에 날짜가 없을 때 본문 첫머리에서 시기를 뽑는다', () => {
    expect(extractBodyLeadPeriod('<p>1914년 6월 28일 오스트리아-헝가리 황태자 부부가 피격되었다.</p>')).toBe(
      '1914년 6월 28일',
    )
    expect(extractBodyLeadPeriod('<p>6월 28일에는 사라예보에서 사건이 일어났다.</p>')).toBe('6월 28일')
    expect(extractBodyLeadPeriod('<p>날짜 없이 시작하는 단락 본문이다.</p>')).toBeNull()
  })

  it('낱말에 붙은 연도와 숫자로 시작하는 이름은 그대로', () => {
    expect(splitTitlePeriod('1949년의 위기').period).toBeNull()
    expect(splitTitlePeriod('1067mm 협궤 채택').period).toBeNull()
    expect(splitTitlePeriod('3대 조건').period).toBeNull()
  })

  it('제목 끝 연도 괄호를 시기로 뗀다', () => {
    expect(splitTitlePeriod('배경 — 국공내전 4년의 누적 (1945-1949)')).toEqual({
      title: '배경 — 국공내전 4년의 누적',
      period: '1945-1949',
    })
    expect(splitTitlePeriod('결렬 과정 (1912년 2월 말~3월)').period).toBe('1912년 2월 말~3월')
    expect(splitTitlePeriod('숙청과 건국 (서기 493년)').period).toBe('서기 493년')
    expect(splitTitlePeriod('스탈린의 분쟁(1945-08-15~22)')).toEqual({
      title: '스탈린의 분쟁',
      period: '1945-08-15~22',
    })
  })

  it('이름이 앞선 괄호·괄호뿐인 제목·괄호 없는 제목은 그대로', () => {
    const named = '제1차 디미트리아드(First Dymitriad, 1604~1606년)'
    expect(splitTitlePeriod(named)).toEqual({ title: named, period: null })
    expect(splitTitlePeriod('(1950)')).toEqual({ title: '(1950)', period: null })
    expect(splitTitlePeriod('개전 배경')).toEqual({ title: '개전 배경', period: null })
  })
})

describe('긴 배경 줄여 보기', () => {
  it('글자수는 태그를 걷고 공백을 접어 센다', () => {
    expect(plainTextLength('<p>가나&nbsp;다</p>\n<p>  라</p>')).toBe(6)
    expect(plainTextLength(null)).toBe(0)
    expect(plainTextLength('<p></p>')).toBe(0)
  })

  it('배경 길이 = 요약 + 단락 제목·본문', () => {
    expect(
      backgroundLength('<p>12345</p>', [
        row({ title: '개전', content: '<p>abc</p>' }),
        row({ title: '', content: '<p>de</p>' }),
      ]),
    ).toBe(5 + 2 + 3 + 2)
  })

  it('길어도 뒤에 읽을 본문이 없으면 줄이지 않는다(배경이 곧 본문 전부)', () => {
    expect(
      shouldCollapseBackground({ length: LONG_BACKGROUND_CHARS * 10, hasFollowingContent: false }),
    ).toBe(false)
  })

  it('길고 뒤에 본문이 있을 때만 줄인다', () => {
    expect(
      shouldCollapseBackground({ length: LONG_BACKGROUND_CHARS + 1, hasFollowingContent: true }),
    ).toBe(true)
    expect(
      shouldCollapseBackground({ length: LONG_BACKGROUND_CHARS, hasFollowingContent: true }),
    ).toBe(false)
  })
})

describe('전개·여파 처음 접힘', () => {
  it('전개는 5,000자 초과, 여파는 2,500자 초과일 때만', () => {
    expect(shouldCollapseLongSection('narrative', 5000)).toBe(false)
    expect(shouldCollapseLongSection('narrative', 5001)).toBe(true)
    expect(shouldCollapseLongSection('aftermath', 2501)).toBe(true)
    expect(shouldCollapseLongSection('aftermath', 2000)).toBe(false)
  })
})

describe('단락 소제목 앵커', () => {
  const html = '<h3>2.1 *모렐* 부임</h3><p>본문</p><h3><br></h3><h4 class="x">A &amp; B</h4>'

  it('빈 소제목을 건너뛰고 번호·라벨을 낸다', () => {
    expect(extractProseHeadings(html, 'narrative-2')).toEqual([
      { id: 'narrative-2-h1', label: '2.1 모렐 부임' },
      { id: 'narrative-2-h2', label: 'A & B' },
    ])
  })

  it('앵커 번호가 목차와 같고, 소독을 거쳐도 남는다', () => {
    const anchored = sanitizeRichTextHtml(addHeadingAnchors(html, 'narrative-2'))
    expect(anchored).toContain('id="narrative-2-h1"')
    expect(anchored).toContain('id="narrative-2-h2"')
  })
})

describe('요약·배경 중복 감지 및 문단 분리', () => {
  it('요약과 배경의 첫 도입부가 같으면 중복으로 감지한다', () => {
    expect(
      detectSummaryBackgroundOverlap(
        '1914년 7월 23일 오후 6시, 주베오그라드 오스트리아-헝가리 공사가 최후통첩을 전달한 사건이다.',
        '<p>1914년 7월 23일 오후 6시, 오스트리아-헝가리 제국이 최후통첩을 전달한 사건이다.</p>',
      ),
    ).toBe(true)
    expect(
      detectSummaryBackgroundOverlap(
        '1914년 7월 23일 오후 6시, 주베오그라드 오스트리아-헝가리 공사가 최후통첩을 전달한 사건이다.',
        '<p>사라예보 황태자 부부 암살 사건 이후 빈 외무부는 독일의 백지수표를 확보했다.</p>',
      ),
    ).toBe(false)
  })

  it('빈 줄로 나뉜 HTML 문단을 손실 없이 분리하고 제목을 뽑는다', () => {
    const blocks = splitHtmlParagraphBlocks(
      '첫 문단 도입부<div><br></div><div>1914년 7월 19일 제2차 빈 공동각료회의 의결에 따라 통첩을 전달했다.</div><div><br></div><div>특히 가장 치명적인 독소 조항은 제5항과 제6항이었다.</div>',
    )
    expect(blocks).toHaveLength(3)
    expect(deriveParagraphTitle(blocks[1], 0)).toContain('1914년 7월 19일')
  })
})

describe('formatPeriodLabel — 단락 시기 ISO 표기를 한국어로', () => {
  it('일·월 정밀도를 바꾼다', () => {
    expect(formatPeriodLabel('2025-06-13')).toBe('2025년 6월 13일')
    expect(formatPeriodLabel('2025-06')).toBe('2025년 6월')
  })

  it('같은 해 범위는 뒤쪽 연도를 뺀다', () => {
    expect(formatPeriodLabel('2025-06-13 ~ 2025-06-24')).toBe('2025년 6월 13일 ~ 6월 24일')
    expect(formatPeriodLabel('1950-06-25 ~ 1953-07-27')).toBe('1950년 6월 25일 ~ 1953년 7월 27일')
  })

  it('기원전과 이미 한글인 표기', () => {
    expect(formatPeriodLabel('-0044-03-15')).toBe('BC 44년 3월 15일')
    expect(formatPeriodLabel('1914년 7월')).toBe('1914년 7월')
  })
})
