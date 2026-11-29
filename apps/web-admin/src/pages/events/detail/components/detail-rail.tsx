import { useEffect, useMemo, useRef, useState } from 'react'

import * as S from '../styles'
import { scrollToAnchor } from './scroll-to-anchor'
import { type OutlineItem } from './section-outline.lib'

interface DetailRailProps {
  sections: OutlineItem[]
  /** 개요 서사 예상 읽기 시간(분) — 있으면 '목차' 옆에 조용히 표기 */
  readingMinutes?: number | null
}

/** 섹션 머리가 이 선(뷰포트 상단에서 px)을 넘어가면 '지금 읽는 중'으로 본다. */
const READING_LINE = 120

/**
 * 펼친 단락 목록의 상한 — 묶음의 전개는 하위 사건이 단락이라 1차대전은 18줄이 전부 서서 장부 칼럼을 넘쳤고,
 * 본문 전개 목록과 같은 내용을 한 번 더 늘어놓았다. 지금 읽는 자리 둘레 8줄만 두고 나머지는 '전체 N건'으로 연다.
 */
const SUB_CAP = 8

/**
 * 목차 — 우측 장부 칼럼(S.Aside) 안의 섹션 내비.
 *
 * sticky·스크롤은 Aside가 소유한다. 여기는 '현재 위치 + 점프' 단일 책무.
 *
 * 번호 단락(배경·전개의 1·2·3)은 그 섹션을 읽는 동안에만 아래로 펼친다 — 한국전쟁의
 * '전개'는 10,800px(약 12화면)인데 목차에는 '전개' 한 줄뿐이라, 그 안에서 지금 몇 번째
 * 단락인지·다음 단락이 무엇인지 알 수 없었다.
 */
export function DetailRail({ sections, readingMinutes = null }: DetailRailProps) {
  const navListRef = useRef<HTMLUListElement | null>(null)
  const [glider, setGlider] = useState<{ top: number; height: number } | null>(null)
  /* 문서 순서대로 펼친 앵커 목록 — 부모 다음에 그 단락들. */
  const flatIds = useMemo(
    () =>
      sections.flatMap((section) => [
        section.id,
        ...(section.children ?? []).flatMap((child) => [
          child.id,
          ...(child.headings ?? []).map((heading) => heading.id),
        ]),
      ]),
    [sections],
  )
  const [activeId, setActiveId] = useState<string>(flatIds[0] ?? '')

  useEffect(() => {
    if (flatIds.length === 0) return undefined

    /**
     * 현재 위치 = 머리가 읽는 선을 **마지막으로 넘은** 앵커. 단락은 섹션 안에 들어 있어
     * '가장 위에 있는 것'을 고르면 늘 부모 섹션이 이긴다(예전 판정) — 문서 순서상 가장
     * 뒤의 통과 항목을 고르면 부모·단락이 자연히 갈린다.
     *
     * 이 지면의 스크롤 컨테이너는 window가 아니라 내부 S.Page다. capture로 문서 전체의
     * scroll을 받으면 컨테이너를 몰라도 된다.
     */
    let frame = 0
    const update = () => {
      frame = 0
      let current = flatIds[0]
      for (const id of flatIds) {
        const node = document.getElementById(id)
        /* 줄여 둔 단락 속 소제목은 화면에 없다 — 좌표가 0이라 '이미 지나감'으로 잘못 잡힌다 */
        if (!node || node.closest('[hidden]')) continue
        if (node.getBoundingClientRect().top <= READING_LINE) current = id
      }
      setActiveId(current)
    }
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(update)
    }

    update()
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      document.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', onScroll)
    }
  }, [flatIds])

  const handleNavClick = (id: string) => scrollToAnchor(id)
  /** '전체 N건 보기'로 연 섹션 */
  const [expandedSections, setExpandedSections] = useState<ReadonlySet<string>>(() => new Set())
  const toggleExpanded = (id: string) =>
    setExpandedSections((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  /* 활성 목차 버튼(섹션 또는 하위 단락)의 세로 좌표를 재어 좌측 슬라이딩 인디케이터를 움직인다. */
  useEffect(() => {
    const listEl = navListRef.current
    if (!listEl) return undefined
    const measure = () => {
      const currentBtn = listEl.querySelector<HTMLElement>('[aria-current="location"]')
      if (!currentBtn || currentBtn.offsetHeight === 0) {
        setGlider(null)
        return
      }
      const listRect = listEl.getBoundingClientRect()
      const btnRect = currentBtn.getBoundingClientRect()
      setGlider({
        top: Math.max(0, btnRect.top - listRect.top + 4),
        height: Math.max(12, btnRect.height - 8),
      })
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(listEl)
    return () => observer?.disconnect()
  }, [activeId, sections, expandedSections])

  if (sections.length === 0) return null

  return (
    <S.Rail>
      <S.RailGroup>
        <S.RailGroupHead>
          <S.RailGroupLabel>목차</S.RailGroupLabel>
          {readingMinutes != null && readingMinutes > 0 && (
            <S.RailReadingMeta title="요약·배경·전개·여파 본문 기준 예상 읽기 시간">
              약 {readingMinutes}분 분량
            </S.RailReadingMeta>
          )}
        </S.RailGroupHead>
        <S.RailNavList
          ref={navListRef}
          aria-label="섹션 목차"
          data-has-glider={glider ? 'true' : undefined}
        >
          {glider && (
            <S.RailGlider
              aria-hidden
              style={{
                transform: `translateY(${glider.top}px)`,
                height: `${glider.height}px`,
              }}
            />
          )}
          {sections.map((link) => {
            const children = link.children ?? []
            const childActive = children.some(
              (child) =>
                child.id === activeId || child.headings?.some((heading) => heading.id === activeId),
            )
            const isActive = activeId === link.id || childActive
            return (
              <li key={link.id}>
                <S.RailNavItem
                  type="button"
                  $active={isActive}
                  aria-current={activeId === link.id ? 'location' : undefined}
                  onClick={() => handleNavClick(link.id)}
                >
                  {link.label}
                </S.RailNavItem>
                {isActive && children.length > 0 && (() => {
                  const expanded = expandedSections.has(link.id)
                  const capped = !expanded && children.length > SUB_CAP + 1
                  const activeIndex = children.findIndex(
                    (child) => child.id === activeId || child.headings?.some((heading) => heading.id === activeId),
                  )
                  const windowStart = capped
                    ? Math.max(0, Math.min(activeIndex - 3, children.length - SUB_CAP))
                    : 0
                  const windowEnd = capped ? windowStart + SUB_CAP : children.length
                  return (
                  <>
                  <S.RailSubList aria-label={`${link.label} 단락`}>
                    {children.slice(windowStart, windowEnd).map((child, offset) => {
                      const index = windowStart + offset
                      const headings = child.headings ?? []
                      const inChild = child.id === activeId || headings.some((heading) => heading.id === activeId)
                      /* 국면이 바뀌는 자리에 장 소제목 — 하위 14건이 한 줄로 늘어서던 목차를 장으로 가른다.
                         창의 첫 줄은 앞이 잘렸어도 어느 장인지 보여 준다 */
                      const chapterStarts =
                        child.chapter && (offset === 0 || child.chapter !== children[index - 1]?.chapter)
                      return (
                      <li key={child.id}>
                        {chapterStarts && <S.RailChapterLabel title={child.chapter}>{child.chapter}</S.RailChapterLabel>}
                        <S.RailSubItem
                          type="button"
                          $active={activeId === child.id}
                          aria-current={
                            activeId === child.id ? 'location' : undefined
                          }
                          title={child.label}
                          onClick={() => handleNavClick(child.id)}
                        >
                          <S.RailSubIndex aria-hidden>{child.marker ?? index + 1}</S.RailSubIndex>
                          <S.RailSubLabel>{child.label}</S.RailSubLabel>
                        </S.RailSubItem>
                        {inChild && headings.length > 0 && (
                          <S.RailSubList aria-label={`${child.label} 소제목`}>
                            {headings.map((heading) => (
                              <li key={heading.id}>
                                <S.RailHeadingItem
                                  type="button"
                                  $active={activeId === heading.id}
                                  aria-current={activeId === heading.id ? 'location' : undefined}
                                  title={heading.label}
                                  onClick={() => handleNavClick(heading.id)}
                                >
                                  <S.RailSubLabel>{heading.label}</S.RailSubLabel>
                                </S.RailHeadingItem>
                              </li>
                            ))}
                          </S.RailSubList>
                        )}
                      </li>
                      )
                    })}
                  </S.RailSubList>
                  {(capped || expanded) && (
                    <S.RailMoreButton
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggleExpanded(link.id)}
                    >
                      {expanded ? '줄여 보기' : `전체 ${children.length}건 보기`}
                    </S.RailMoreButton>
                  )}
                  </>
                  )
                })()}
              </li>
            )
          })}
        </S.RailNavList>
      </S.RailGroup>
    </S.Rail>
  )
}
