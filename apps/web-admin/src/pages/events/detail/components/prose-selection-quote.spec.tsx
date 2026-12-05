import React, { useRef } from 'react'

import '@testing-library/jest-dom'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/shared/test/render-with-theme'

import type { EventDetail } from '../use-event-detail'
import { DetailRail } from './detail-rail'
import { ProseEntityHoverPeek } from './prose-entity-peek'
import {
  estimateReadingMinutes,
  locateSelectionSection,
  ProseSelectionQuote,
} from './prose-selection-quote'
import { scrollToAnchor } from './scroll-to-anchor'

jest.mock('@/shared/api/upload', () => ({
  getUploadImageUrl: (url: string) => url,
}))
jest.mock('../use-event-detail', () => ({
  usePrefetchEventDetail: () => jest.fn(),
}))

describe('estimateReadingMinutes — 서사 예상 읽기 시간 계산', () => {
  it('본문이 짧은 사건(< 180자)은 null을 반환해 불필요한 배지를 숨긴다', () => {
    expect(
      estimateReadingMinutes({
        description: '짧은 한 줄 요약입니다.',
        background: '<p>짧은 배경</p>',
        aftermath: null,
        eventSections: [],
      }),
    ).toBeNull()
  })

  it('HTML 태그를 제거한 순수 글자 수를 합산해 분 단위 읽기 시간을 산출한다', () => {
    const longParagraph = `<p>${'역사적 전개와 외교적 파장을 상세히 기술한 문장입니다. '.repeat(28)}</p>`
    const result = estimateReadingMinutes({
      description: '오스트리아-헝가리가 세르비아에 48시간 시한의 최후통첩을 보낸 사건.',
      background: longParagraph,
      aftermath: longParagraph,
      eventSections: [
        {
          id: 'sec-1',
          title: '10개항 요구 전달',
          content: longParagraph,
          order: 0,
          sectionType: 'narrative',
        },
      ],
    })
    expect(result).not.toBeNull()
    expect(result!.totalChars).toBeGreaterThan(1500)
    expect(result!.minutes).toBeGreaterThanOrEqual(3)
  })
})

describe('locateSelectionSection — 드래그한 구절이 몇 번째 단락인지', () => {
  function mount(html: string) {
    const host = document.createElement('div')
    host.innerHTML = html
    document.body.appendChild(host)
    return host
  }

  it('단락 본문 래퍼(narrative-2-body)·소제목(aftermath-1-h1) 안의 구절도 단락 번호를 읽는다', () => {
    const host = mount(`
      <section id="narrative"><div id="narrative-body">
        <div id="narrative-2"><div id="narrative-2-body"><p id="t1">사라예보에서 총성이 울렸다.</p></div></div>
      </div></section>
      <section id="aftermath"><div id="aftermath-body">
        <div id="aftermath-1"><div id="aftermath-1-body"><h3 id="aftermath-1-h1"><b id="t2">여파</b></h3></div></div>
      </div></section>`)
    expect(locateSelectionSection(host.querySelector('#t1'))).toEqual({
      sectionKind: 'narrative',
      sectionIndex: 1,
    })
    expect(locateSelectionSection(host.querySelector('#t2'))).toEqual({
      sectionKind: 'aftermath',
      sectionIndex: 0,
    })
    host.remove()
  })

  it('번호 단락 밖 배경 요약 줄은 sectionIndex null', () => {
    const host = mount(`<section id="background"><p id="t3">요약 한 문단</p><div id="background-body"></div></section>`)
    expect(locateSelectionSection(host.querySelector('#t3'))).toEqual({
      sectionKind: 'background',
      sectionIndex: null,
    })
    host.remove()
  })
})

describe('DetailRail & scrollToAnchor 도착 하이라이트', () => {
  it('DetailRail에 readingMinutes를 전달하면 "약 N분 분량" 메타 배지를 함께 렌더링한다', () => {
    renderWithTheme(
      <DetailRail
        sections={[
          { id: 'background', label: '배경' },
          { id: 'narrative', label: '전개' },
          { id: 'aftermath', label: '여파' },
        ]}
        readingMinutes={4}
      />,
    )

    expect(screen.getByText('목차')).toBeInTheDocument()
    expect(screen.getByText('약 4분 분량')).toBeInTheDocument()
  })

  it('scrollToAnchor 호출 시 대상 섹션 요소에 data-arrival-flash 속성을 부여한다', () => {
    const section = document.createElement('section')
    section.id = 'aftermath'
    section.scrollIntoView = jest.fn()
    document.body.appendChild(section)

    scrollToAnchor('aftermath', { updateHash: false })

    expect(section.scrollIntoView).toHaveBeenCalled()
    expect(section).toHaveAttribute('data-arrival-flash', 'true')

    document.body.removeChild(section)
  })

  it('ProseSelectionQuote는 선택 영역이 없을 때 아무것도 렌더링하지 않는다', () => {
    function Harness() {
      const boxRef = useRef<HTMLDivElement>(null)
      return (
        <div ref={boxRef}>
          <p>사라예보 사건 이후 빈 정부는 강경 대응으로 기울었다.</p>
          <ProseSelectionQuote
            containerRef={boxRef}
            event={{
              title: '오스트리아-헝가리의 대세르비아 최후통첩',
              startDate: '1914-07-23T18:00:00.000Z',
              endDate: null,
              startDatePrecision: 'day',
              endDatePrecision: null,
            }}
          />
        </div>
      )
    }

    renderWithTheme(<Harness />)
    expect(screen.queryByRole('button', { name: /구절/ })).toBeNull()
  })

  it('본문 안 인물 엔티티 링크에 마우스를 올리면 당시 직위·역할을 담은 미니 카드를 띄운다', () => {
    jest.useFakeTimers()

    const mockEvent = {
      id: 'ev-ultimatum',
      title: '오스트리아-헝가리의 대세르비아 최후통첩',
      relatedPersons: [
        {
          id: 'pe-1',
          personId: 'person-berchtold',
          role: '10개항 최후통첩 초안 작성 주도',
          note: '세르비아가 수락할 수 없도록 강경 조항 삽입',
          participationCountryName: '오스트리아-헝가리 제국',
          officesAtEvent: ['외무장관'],
          person: {
            id: 'person-berchtold',
            name: '레오폴트 베르히톨트',
            surname: null,
            profileImageUrl: null,
          },
        },
      ],
      relatedCountries: [],
      relatedHistoricalCountries: [],
    } as unknown as EventDetail

    function ProseHarness() {
      const containerRef = useRef<HTMLDivElement>(null)
      return (
        <div ref={containerRef}>
          <p>
            빈 회의에서{' '}
            <span
              className="entity-link"
              data-entity-type="person"
              data-entity-id="person-berchtold"
            >
              베르히톨트
            </span>{' '}
            백작은 초안을 확정했다.
          </p>
          <ProseEntityHoverPeek containerRef={containerRef} event={mockEvent} />
        </div>
      )
    }

    renderWithTheme(<ProseHarness />)
    const inlineMention = screen.getByText('베르히톨트')
    fireEvent.mouseOver(inlineMention)
    act(() => {
      jest.advanceTimersByTime(140)
    })

    expect(screen.getByText('레오폴트 베르히톨트')).toBeInTheDocument()
    expect(screen.getByText('당시 외무장관')).toBeInTheDocument()
    expect(screen.getByText('10개항 최후통첩 초안 작성 주도')).toBeInTheDocument()

    jest.useRealTimers()
  })
})
