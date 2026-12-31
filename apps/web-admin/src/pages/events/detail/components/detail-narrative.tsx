import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { FiCpu, FiPlus } from 'react-icons/fi'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentSubtle,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'

import { type UpdateEventDto } from '@/shared/api/events'
import { confirm } from '@/shared/ui/confirm-dialog'

import * as S from '../styles'
import { type EventDetail, type EventDetailSection } from '../use-event-detail'
import { HeaderControlBtn } from './actors/actors.styles'
import { InlineRichText } from './inline'
import {
  AddSectionButton,
  AFTERMATH_TYPE,
  BACKGROUND_TYPE,
  backgroundLength,
  deriveParagraphTitle,
  detectSummaryBackgroundOverlap,
  hasNonEmptySectionRows,
  isBlankUncommittedRow,
  isOptimisticSectionId,
  LEAD_CLAMP_CHARS,
  mergeSectionPayload,
  NARRATIVE_TYPE,
  NarrativeSectionList,
  plainTextLength,
  readProseHtml,
  sectionKindOf,
  splitHtmlParagraphBlocks,
  type SectionKind,
  type SectionRow,
  syncRowsWithServer,
} from './narrative-sections'
import { CollapseEndBar, CollapseHeaderToggle, useSectionCollapse } from './section-collapse'
import { EventNarrativeAiComposer } from './event-background-ai-composer'
import { ParagraphAiUpgradePanel } from './paragraph-ai-upgrade-panel'
import { ParagraphReformatPanel } from './paragraph-reformat-panel'

interface DetailNarrativeProps {
  event: EventDetail
  onPatch: (patch: UpdateEventDto) => void
  /** 본문 내 인물 멘션/엔티티 링크 클릭 → 페이지 레벨 인물 모달. */
  onPersonClick?: (personId: string) => void
  /** 본문 내 사건 엔티티 링크 클릭 → 페이지 레벨 사건 미리보기 모달. */
  onEventClick?: (eventId: string) => void
  /**
   * 본문에 *인물* 엔티티를 링크했을 때 호출 → 참여 행위자 자동 등록.
   * 페이지가 relatedPersons 병합(중복 무시)을 담당. 표시명·프로필 이미지를 함께
   * 넘겨 낙관적 갱신이 인물 캐시 적재 없이도 즉시 이름·아바타를 렌더하도록 한다.
   */
  onPersonEntityLink?: (person: {
    id: string
    name: string
    imageUrl?: string | null
  }) => void
  /**
   * 세 섹션 각각을 그릴지 — 내용이 없는 섹션은 본문에서 빠지고 페이지 끝의 '더 채울 수
   * 있는 것'으로 접힌다(판정은 section-outline.lib). 미지정이면 셋 다 그린다.
   */
  visible?: { background: boolean; narrative: boolean; aftermath: boolean }
  /**
   * 묶음 사건의 전개 자리 — 주어지면 전개 단락 섹션 대신 이것을 배경과 여파 사이에 그린다
   * (묶음 사건의 전개는 하위 사건이다).
   */
  developmentSlot?: ReactNode
  /** 배경과 전개 사이에 꽂는 자리 — '왜'를 읽은 뒤 '누가 언제 들어왔나'·지도가 전개로 이어진다 */
  campaignAtlasSlot?: ReactNode
  /** 단일 사건의 '하위 사건으로 나누기' — 전개 머리에 진입점을 단다 */
  onRequestSplit?: () => void
  /** 개요 시작 안내·하단 항목 열기에서 눌렀을 때 바로 입력기를 연다(2번 클릭 방지) */
  autoStartTarget?: { kind: SectionKind; seq: number; openAi?: boolean } | null
  /** 본문 구절 드래그('이 구절 물어보기') 등에서 넘어온 AI 질문·보충 요청 */
  inquiryRequest?: {
    kind: SectionKind
    seq: number
    excerpt?: string | null
    sectionIndex?: number | null
  } | null
  /** 일괄 AI 서술 작성 패널('AI로 배경·전개·여파 쓰기')이 반영한 갈래들을 즉시 펼치고 빈 요약 편집기를 접는 신호 */
  expandSignal?: {
    kinds: SectionKind[]
    seq: number
  } | null
}

/**
 * 본문 인라인 편집 — 배경·여파(rich text), eventSections(array) 각각 개별 편집.
 *
 * - 배경: 요약 본문 1개(event.background) + 번호 단락(eventSections/sectionType=background)
 * - 전개: 번호 단락(배경·여파가 아닌 sectionType 전부)
 * - 여파: 요약 본문 1개(event.aftermath) + 번호 단락(eventSections/sectionType=aftermath)
 *
 * eventSections는 server가 통째로 delete-and-recreate라 *어떤 변경이든* 배경·전개·여파
 * 세 묶음을 **하나의 배열로 합쳐** PUT한다(order는 배경 → 전개 → 여파 순 통산).
 */
export function DetailNarrative({
  event,
  onPatch,
  onPersonClick,
  onEventClick,
  onPersonEntityLink,
  visible = ALL_VISIBLE,
  developmentSlot,
  campaignAtlasSlot,
  onRequestSplit,
  autoStartTarget = null,
  inquiryRequest = null,
  expandSignal = null,
}: DetailNarrativeProps) {
  /* 본문(배경·여파·섹션) 공통 — 인물 링크 삽입 시에만 행위자 등록으로 잇는다. */
  const handleEntityLink = useCallback(
    (item: { type: string; id: string; name: string; data?: unknown }) => {
      if (item.type !== 'person') return
      const imageUrl = (item.data as { imageUrl?: string | null } | null)
        ?.imageUrl
      onPersonEntityLink?.({ id: item.id, name: item.name, imageUrl })
    },
    [onPersonEntityLink],
  )
  /**
   * 클라이언트 임시 키 생성기. 모듈 스코프 mutable counter는 HMR에서 취약하므로
   * 컴포넌트 인스턴스의 ref로 둔다. Date.now()와 함께라 충돌 위험은 사실상 없음.
   */
  const counterRef = useRef(0)
  const nextKey = useCallback(
    () => `s-${Date.now()}-${++counterRef.current}`,
    [],
  )

  const serverSections = useMemo<EventDetailSection[]>(
    () =>
      (event.eventSections ?? [])
        .slice()
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0)),
    [event.eventSections],
  )

  const serverBackground = useMemo(
    () =>
      serverSections.filter(
        (section) => sectionKindOf(section.sectionType) === 'background',
      ),
    [serverSections],
  )
  const serverNarrative = useMemo(
    () =>
      serverSections.filter(
        (section) => sectionKindOf(section.sectionType) === 'narrative',
      ),
    [serverSections],
  )
  const serverAftermath = useMemo(
    () =>
      serverSections.filter(
        (section) => sectionKindOf(section.sectionType) === 'aftermath',
      ),
    [serverSections],
  )

  /* sections는 reorder/add/remove 작업이 묶여 있어 로컬 state 유지.
     server invalidate → refetch 되면 다시 로컬 상태로 동기화. */
  const toRows = useCallback(
    (sections: EventDetailSection[]): SectionRow[] =>
      sections.map((section) => ({
        key: nextKey(),
        serverId: isOptimisticSectionId(section.id) ? undefined : section.id,
        title: section.title ?? '',
        content: section.content ?? '',
        sectionType: section.sectionType,
        subjectEventId: section.subjectEventId ?? null,
        pendingCommit: false,
      })),
    [nextKey],
  )

  const [backgroundRows, setBackgroundRows] = useState<SectionRow[]>(() =>
    toRows(serverBackground),
  )
  const [narrativeRows, setNarrativeRows] = useState<SectionRow[]>(() =>
    toRows(serverNarrative),
  )
  const [aftermathRows, setAftermathRows] = useState<SectionRow[]>(() =>
    toRows(serverAftermath),
  )

  /**
   * 연속 AI 반영·단락 편집 시 같은 렌더 주기 안에서도 형제 갈래의 최신 단락 배열을 참조하도록
   * ref를 항상 동기화한다(옛 클로저로 다른 갈래 단락이 누락되는 회귀 방지).
   */
  const latestRowsRef = useRef({
    background: backgroundRows,
    narrative: narrativeRows,
    aftermath: aftermathRows,
  })
  latestRowsRef.current = {
    background: backgroundRows,
    narrative: narrativeRows,
    aftermath: aftermathRows,
  }

  /**
   * 마지막 in-flight commit 시점의 *로컬 rows 길이* 기준으로 positional join을 한다.
   * (race 시나리오는 syncRowsWithServer 주석 참고 — 사용자가 막 친 값이 이전 상태를
   * 담은 응답으로 덮이지 않도록 prev 우선 판정.)
   */
  useEffect(() => {
    setBackgroundRows((prev) => syncRowsWithServer(prev, serverBackground, nextKey))
  }, [serverBackground, nextKey])
  useEffect(() => {
    setNarrativeRows((prev) => syncRowsWithServer(prev, serverNarrative, nextKey))
  }, [serverNarrative, nextKey])
  useEffect(() => {
    setAftermathRows((prev) => syncRowsWithServer(prev, serverAftermath, nextKey))
  }, [serverAftermath, nextKey])

  const triggerIncrementalEventSync = useCallback((targetEventId: string) => {
    window.setTimeout(() => {
      void import('@/shared/api/ai-copilot')
        .then((mod) =>
          mod.syncAiVectorsIncremental({ eventIds: [targetEventId] }),
        )
        .catch(() => {})
    }, 650)
  }, [])

  /**
   * 배경·전개·여파 세 묶음을 한 배열로 직렬화해 patch 호출.
   * 합치는 규칙(빈 row 제외·order 통산)은 mergeSectionPayload가 단일 출처.
   */
  const commit = useCallback(
    (
      nextBackground: SectionRow[],
      nextNarrative: SectionRow[],
      nextAftermath: SectionRow[],
    ) => {
      latestRowsRef.current = {
        background: nextBackground,
        narrative: nextNarrative,
        aftermath: nextAftermath,
      }
      setBackgroundRows(nextBackground)
      setNarrativeRows(nextNarrative)
      setAftermathRows(nextAftermath)
      onPatch({
        eventSections: mergeSectionPayload(nextBackground, nextNarrative, nextAftermath),
      })
    },
    [onPatch],
  )

  /** 묶음 하나에 대한 추가·수정·삭제·이동 핸들러 묶음. */
  const makeHandlers = (
    rows: SectionRow[],
    sectionType: string,
    commitPair: (nextRows: SectionRow[]) => void,
    setRows: (nextRows: SectionRow[]) => void,
  ) => ({
    add: () => {
      /* 빈 row를 *로컬에만* 추가 — 사용자가 내용을 채우기 전엔 server로 안 보냄.
         빈 row는 commit의 filter에서 자동 제거. */
      const key = nextKey()
      setRows([...rows, { key, title: '', content: '', sectionType }])
      /* 만든 행위가 곧 '여기에 쓰겠다'는 뜻 — 제목 입력을 열어 둔 채로 띄운다. */
      setAutoEditKey(key)
    },
    change: (index: number, patch: Partial<SectionRow>) => {
      commitPair(
        rows.map((row, rowIndex) =>
          rowIndex === index ? { ...row, ...patch, pendingCommit: true } : row,
        ),
      )
    },
    remove: async (index: number) => {
      const row = rows[index]
      // 내용이 있는 단락은 무확인 파괴를 막는다(빈 단락은 즉시 제거).
      const hasContent = Boolean(
        row && (row.title.trim() || row.content.replace(/<[^>]*>/g, '').trim()),
      )
      if (hasContent) {
        const ok = await confirm({
          title: '단락 삭제',
          message: '이 단락을 삭제할까요? 입력한 내용이 사라집니다.',
          danger: true,
        })
        if (!ok) return
      }
      commitPair(rows.filter((_, rowIndex) => rowIndex !== index))
    },
    move: (index: number, direction: -1 | 1) => {
      const target = index + direction
      if (target < 0 || target >= rows.length) return
      const next = rows.slice()
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      commitPair(next)
    },
  })

  const background = makeHandlers(
    backgroundRows,
    BACKGROUND_TYPE,
    (next) => commit(next, latestRowsRef.current.narrative, latestRowsRef.current.aftermath),
    setBackgroundRows,
  )
  const narrative = makeHandlers(
    narrativeRows,
    NARRATIVE_TYPE,
    (next) => commit(latestRowsRef.current.background, next, latestRowsRef.current.aftermath),
    setNarrativeRows,
  )
  const aftermath = makeHandlers(
    aftermathRows,
    AFTERMATH_TYPE,
    (next) => commit(latestRowsRef.current.background, latestRowsRef.current.narrative, next),
    setAftermathRows,
  )

  /**
   * 방금 '단락 추가'로 만든 단락의 key — 그 단락의 제목 입력만 열린 채로 뜬다.
   * 배경·전개·여파가 한 값을 나눠 쓴다(동시에 두 곳에 새 단락을 만들 수는 없다).
   */
  const [autoEditKey, setAutoEditKey] = useState<string | null>(null)
  const [openAiKind, setOpenAiKind] = useState<SectionKind | null>(null)
  /**
   * AI 초안을 열 때 그 섹션의 요약 편집기를 접는 신호 — '배경·여파 쓰기'로 저절로 열린 빈 편집기가
   * AI 초안 패널 아래 그대로 떠 있지 않게. 고친 것이 있으면 편집기가 스스로 남는다.
   */
  const [leadCloseSignal, setLeadCloseSignal] = useState<Record<SectionKind, number>>({
    background: 0,
    narrative: 0,
    aftermath: 0,
  })
  const closeLeadEditor = useCallback((kind: SectionKind) => {
    setLeadCloseSignal((prev) => ({ ...prev, [kind]: prev[kind] + 1 }))
  }, [])
  const toggleAiComposer = (kind: SectionKind) => {
    if (openAiKind !== kind) {
      closeLeadEditor(kind)
    }
    setOpenAiKind((prev) => (prev === kind ? null : kind))
  }
  const [paragraphSignal, setParagraphSignal] = useState<{
    kind: SectionKind
    sectionIndex: number | null
    seq: number
    excerpt?: string | null
  } | null>(null)
  const inquirySeqRef = useRef(0)
  const lastHandledStartSeqRef = useRef(0)
  const lastHandledInquirySeqRef = useRef(0)
  const lastHandledExpandSeqRef = useRef(0)

  useEffect(() => {
    if (!autoStartTarget || autoStartTarget.seq === lastHandledStartSeqRef.current) return
    lastHandledStartSeqRef.current = autoStartTarget.seq
    if (autoStartTarget.openAi) {
      closeLeadEditor(autoStartTarget.kind)
      setOpenAiKind(autoStartTarget.kind)
      return
    }
    if (autoStartTarget.kind === 'narrative' && !developmentSlot && narrativeRows.length === 0) {
      const key = nextKey()
      setNarrativeRows([{ key, title: '', content: '', sectionType: NARRATIVE_TYPE }])
      setAutoEditKey(key)
    }
  }, [autoStartTarget, closeLeadEditor, developmentSlot, narrativeRows.length, nextKey])

  /**
   * 긴 본문 줄여 보기(배경·전개·여파) — 이제 주제별 가로 탭으로 지면이 분리되었으므로
   * 첫 진입 시 본문을 멋대로 접어 가리지 않고 기본 펼침(false)으로 둔다.
   * 단락이 여럿이거나 본문이 길 때는 헤더 우측 토글 버튼으로 사용자가 원할 때 요약 목차처럼 접어 볼 수 있다.
   */
  const backgroundChars = backgroundLength(event.background, backgroundRows)
  const narrativeChars = backgroundLength(null, narrativeRows)
  const aftermathChars = backgroundLength(event.aftermath, aftermathRows)
  const backgroundFold = useSectionCollapse('background', false, backgroundChars)
  const narrativeFold = useSectionCollapse(
    'narrative',
    false,
    narrativeChars,
    narrativeRows.length >= 2,
  )
  const aftermathFold = useSectionCollapse('aftermath', false, aftermathChars)

  /**
   * 단락을 다른 섹션으로 — 빼서 그 섹션 끝에 붙이고 종류(sectionType)만 바꾼다. 세 묶음을 한 번에 저장하므로
   * (mergeSectionPayload) 단락 id·본문·하위 사건 연결은 그대로다.
   */
  const rowsOf = { background: backgroundRows, narrative: narrativeRows, aftermath: aftermathRows } as const
  const foldOf = { background: backgroundFold, narrative: narrativeFold, aftermath: aftermathFold } as const

  useEffect(() => {
    if (!expandSignal || expandSignal.seq === lastHandledExpandSeqRef.current) {
      return
    }
    lastHandledExpandSeqRef.current = expandSignal.seq
    setAutoEditKey(null)
    for (const kind of expandSignal.kinds) {
      foldOf[kind].setCollapsed(false)
      closeLeadEditor(kind)
    }
  }, [expandSignal, backgroundFold, narrativeFold, aftermathFold, closeLeadEditor])

  useEffect(() => {
    if (
      !inquiryRequest ||
      inquiryRequest.seq === lastHandledInquirySeqRef.current
    ) {
      return
    }
    lastHandledInquirySeqRef.current = inquiryRequest.seq
    foldOf[inquiryRequest.kind].setCollapsed(false)
    setParagraphSignal({
      kind: inquiryRequest.kind,
      sectionIndex: inquiryRequest.sectionIndex ?? null,
      seq: ++inquirySeqRef.current,
      excerpt: inquiryRequest.excerpt ?? null,
    })
  }, [inquiryRequest, backgroundFold, narrativeFold, aftermathFold])

  /** '요약+항목으로 바꾸기'를 연 단락 — 한 번에 하나만. 단락을 옮겨도 따라가게 위치 대신 key로 */
  const [reformatTarget, setReformatTarget] = useState<{
    kind: SectionKind
    rowKey: string
  } | null>(null)
  const renderReformat = (
    kind: SectionKind,
    label: string,
    rowItem: SectionRow,
    rowIndex: number,
    change: (index: number, patch: Partial<SectionRow>) => void,
  ) =>
    reformatTarget?.kind === kind && reformatTarget.rowKey === rowItem.key ? (
      <ParagraphReformatPanel
        eventId={event.id}
        paragraphLabel={`${label} ${rowIndex + 1}단락`}
        paragraphTitle={rowItem.title}
        paragraphContentHtml={rowItem.content}
        onApply={(contentHtml) => {
          change(rowIndex, { content: contentHtml })
          triggerIncrementalEventSync(event.id)
        }}
        onClose={() => setReformatTarget(null)}
      />
    ) : null

  const openParagraphUpgrade = useCallback(
    (kind: SectionKind, sectionIndex: number | null = null) => {
      foldOf[kind].setCollapsed(false)
      setParagraphSignal({
        kind,
        sectionIndex,
        seq: ++inquirySeqRef.current,
        excerpt: null,
      })
    },
    [backgroundFold, narrativeFold, aftermathFold],
  )
  const moveBetween = (from: SectionKind, index: number, to: SectionKind) => {
    const row = rowsOf[from][index]
    if (!row || from === to) return
    const next: Record<SectionKind, SectionRow[]> = { ...rowsOf }
    next[from] = rowsOf[from].filter((_, rowIndex) => rowIndex !== index)
    next[to] = [...rowsOf[to], { ...row, sectionType: SECTION_TYPE_OF[to] }]
    commit(next.background, next.narrative, next.aftermath)
    /* 옮겨 간 섹션이 접혀 있으면 펼친다 — 방금 옮긴 단락이 어디 갔는지 보이게 */
    foldOf[to].setCollapsed(false)
  }
  /**
   * 묶음에 남은 전개 단락을 한 번에 배경으로 — 서버는 하나라도 남으면 저장을 거부하므로 낱개로는 못 옮긴다.
   */
  const moveStrayToBackground = () => {
    commit(
      [...backgroundRows, ...narrativeRows.map((row) => ({ ...row, sectionType: SECTION_TYPE_OF.background }))],
      [],
      aftermathRows,
    )
    backgroundFold.setCollapsed(false)
  }
  /** 이 섹션에서 갈 수 있는 곳 — 묶음 사건은 전개가 하위 사건이라 전개로는 못 간다 */
  const targetsFrom = (from: SectionKind) =>
    (['background', 'narrative', 'aftermath'] as const)
      .filter((kind) => kind !== from && !(kind === 'narrative' && developmentSlot))
      .map((kind) => ({ kind, label: SECTION_MOVE_LABEL[kind] }))

  /* 나눌 단락이 있어야 나누기다 — 한 단락짜리 전개는 연관 탭의 안내로 충분하다 */
  const canSplit = Boolean(onRequestSplit) && narrativeRows.length >= 2

  const hasLeadOverlap = useMemo(
    () => detectSummaryBackgroundOverlap(event.description, event.background),
    [event.description, event.background],
  )
  const backgroundBlocks = useMemo(
    () => splitHtmlParagraphBlocks(event.background),
    [event.background],
  )
  const canExtractNarrativeFromBackground =
    !developmentSlot &&
    !event.deletedAt &&
    narrativeRows.length === 0 &&
    backgroundBlocks.length >= 2

  const extractNarrativeFromBackground = () => {
    if (backgroundBlocks.length < 2) return
    const [leadBlock, ...restBlocks] = backgroundBlocks
    const createdRows: SectionRow[] = restBlocks.map((blockHtml, idx) => ({
      key: nextKey(),
      title: deriveParagraphTitle(blockHtml, idx),
      content: blockHtml,
      sectionType: NARRATIVE_TYPE,
      pendingCommit: true,
    }))
    latestRowsRef.current = {
      ...latestRowsRef.current,
      narrative: createdRows,
    }
    setAutoEditKey(null)
    setNarrativeRows(createdRows)
    narrativeFold.setCollapsed(false)
    onPatch({
      background: leadBlock,
      eventSections: mergeSectionPayload(
        latestRowsRef.current.background,
        createdRows,
        latestRowsRef.current.aftermath,
      ),
    })
  }

  return (
    <>
      {/* 배경 — 요약 본문 1개 + 번호 단락. */}
      {visible.background && (
        <S.Section id="background" ref={backgroundFold.ref}>
          <S.SectionHeaderGroup>
            <S.SectionHeader>
              <S.SectionTitle>배경</S.SectionTitle>
              {/* 한 단락뿐이면 '1단락'은 말할 것이 없다 */}
              {backgroundRows.length > 1 && (
                <S.SectionSubtitle>{backgroundRows.length}단락</S.SectionSubtitle>
              )}
              <S.SectionActions>
                {backgroundFold.canCollapse && (
                  <CollapseHeaderToggle
                    collapsed={backgroundFold.collapsed}
                    bodyId="background-body"
                    onToggle={() => backgroundFold.setCollapsed((prev) => !prev)}
                  />
                )}
                {!event.deletedAt && (
                  <AiHeaderBtn
                    type="button"
                    $active={openAiKind === 'background'}
                    data-edit-only=""
                  data-edit-action={backgroundRows.length > 0 && openAiKind !== 'background' ? '' : undefined}
                    onClick={() => {
                      backgroundFold.setCollapsed(false)
                      toggleAiComposer('background')
                    }}
                  >
                    <FiCpu size={13} aria-hidden />
                    AI 배경 초안
                  </AiHeaderBtn>
                )}
                <HeaderControlBtn
                  type="button"
                  title="배경 서술을 연도·소주제별 번호 단락으로 나누어 추가합니다"
                  data-edit-only=""
                  data-edit-action={backgroundRows.length > 0 ? '' : undefined}
                  onClick={() => {
                    backgroundFold.setCollapsed(false)
                    background.add()
                  }}
                >
                  <FiPlus size={13} aria-hidden />
                  {backgroundRows.length === 0 ? '소주제 단락' : '단락 추가'}
                </HeaderControlBtn>
              </S.SectionActions>
            </S.SectionHeader>
          </S.SectionHeaderGroup>
          {!event.deletedAt && openAiKind === 'background' && (
            <EventNarrativeAiComposer
              eventId={event.id}
              eventTitle={event.title}
              targetKind="background"
              hasExistingLead={Boolean(event.background?.trim())}
              hasExistingSections={hasNonEmptySectionRows(backgroundRows)}
              onClose={() => setOpenAiKind(null)}
              onApply={({ mode, leadSummaryHtml, sections }) => {
                const createdRows: SectionRow[] = sections.map((sec) => ({
                  key: nextKey(),
                  title: sec.title,
                  content: sec.contentHtml,
                  sectionType: BACKGROUND_TYPE,
                  pendingCommit: true,
                }))
                const baseBackgroundRows = latestRowsRef.current.background.filter(
                  (rowItem) => !isBlankUncommittedRow(rowItem),
                )
                const nextBg =
                  mode === 'lead-only'
                    ? baseBackgroundRows
                    : mode === 'sections-replace'
                      ? createdRows
                      : [...baseBackgroundRows, ...createdRows]
                latestRowsRef.current = {
                  ...latestRowsRef.current,
                  background: nextBg,
                }
                setAutoEditKey(null)
                setBackgroundRows(nextBg)
                backgroundFold.setCollapsed(false)
                setOpenAiKind(null)
                if (mode === 'both' || mode === 'lead-only') {
                  closeLeadEditor('background')
                }

                const patchPayload: UpdateEventDto = {}
                if (mode === 'both' || mode === 'lead-only') {
                  patchPayload.background = leadSummaryHtml
                }
                if (mode !== 'lead-only' && (createdRows.length > 0 || mode === 'sections-replace')) {
                  patchPayload.eventSections = mergeSectionPayload(
                    nextBg,
                    latestRowsRef.current.narrative,
                    latestRowsRef.current.aftermath,
                  )
                }
                onPatch(patchPayload)
                triggerIncrementalEventSync(event.id)
              }}
            />
          )}
          {!event.deletedAt && (hasLeadOverlap || canExtractNarrativeFromBackground) && (
            <BackgroundAssistBar role="note">
              <span>
                {hasLeadOverlap && canExtractNarrativeFromBackground
                  ? `위의 사건 요약과 첫 도입부가 겹치고, 전개가 비어 있는 채 문단 ${backgroundBlocks.length}개가 모두 배경에 들어 있습니다.`
                  : hasLeadOverlap
                    ? '배경의 첫 도입부가 위의 사건 요약과 중복됩니다. 배경에는 사건 직전의 원인·정세를 적어 주세요.'
                    : `전개 단락이 비어 있고 배경에 ${backgroundBlocks.length}개 문단이 함께 적혀 있습니다.`}
              </span>
              {canExtractNarrativeFromBackground && (
                <AssistActionBtn type="button" onClick={extractNarrativeFromBackground}>
                  뒷문단 {backgroundBlocks.length - 1}개 전개로 분리
                </AssistActionBtn>
              )}
            </BackgroundAssistBar>
          )}
          <div id="background-body">
          {/* 요약 본문은 타임라인의 첫 마디 — 번호 단락과 한 선에 꿴다 */}
          <NarrativeSectionList
            rows={backgroundRows}
            onFieldChange={background.change}
            onMove={background.move}
            onRemove={background.remove}
            onPersonClick={onPersonClick}
            onEventClick={onEventClick}
            onEntityLink={handleEntityLink}
            labelPrefix="배경"
            bodyPlaceholder="눌러서 배경 본문 쓰기"
            anchorPrefix="background"
            autoEditKey={autoEditKey}
            moveTargets={targetsFrom('background')}
            onMoveToSection={(index, kind) => moveBetween('background', index, kind)}
            onAskRow={
              !event.deletedAt
                ? (rowIndex) => openParagraphUpgrade('background', rowIndex)
                : undefined
            }
            onReformatRow={
              !event.deletedAt
                ? (rowIndex) => {
                    const rowKey = rowsOf.background[rowIndex]?.key
                    if (rowKey) setReformatTarget({ kind: 'background', rowKey })
                  }
                : undefined
            }
            onAskLead={
              !event.deletedAt && Boolean(event.background?.trim())
                ? () => openParagraphUpgrade('background', null)
                : undefined
            }
            renderRowFooter={
              !event.deletedAt
                ? (rowItem, rowIndex) => (
                    <>
                    <ParagraphAiUpgradePanel
                      eventId={event.id}
                      targetKind="background"
                      paragraphLabel={`배경 ${rowIndex + 1}단락`}
                      paragraphIndex={rowIndex}
                      paragraphTitle={rowItem.title}
                      paragraphContentHtml={rowItem.content}
                      allowTitleEdit
                      currentLeadHtml={event.background}
                      allSections={backgroundRows.map((secRow) => ({
                        title: secRow.title,
                        contentHtml: secRow.content,
                      }))}
                      externalOpenSignal={
                        paragraphSignal?.kind === 'background' &&
                        paragraphSignal.sectionIndex === rowIndex
                          ? {
                              seq: paragraphSignal.seq,
                              excerpt: paragraphSignal.excerpt,
                            }
                          : null
                      }
                      onUpgradeParagraph={({ title: nextTitle, contentHtml }) => {
                        background.change(rowIndex, {
                          title: nextTitle,
                          content: contentHtml,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                      onAppendToParagraph={(appendHtml) => {
                        background.change(rowIndex, {
                          content: `${rowItem.content}${appendHtml}`,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                    />
                      {renderReformat('background', '배경', rowItem, rowIndex, background.change)}
                    </>
                  )
                : undefined
            }
            collapsed={backgroundFold.collapsed}
            clampLead={plainTextLength(event.background) > LEAD_CLAMP_CHARS}
            onRequestExpand={() => backgroundFold.setCollapsed(false)}
            lead={
              Boolean(event.background?.trim()) || backgroundRows.length === 0 ? (
                <S.SectionBody>
                  <InlineRichText
                    value={event.background ?? ''}
                    /* 비우면 빈 문자열을 보내 컬럼을 비운다(`|| undefined`는 서버가 무시). */
                    onSave={(next) => onPatch({ background: next })}
                    placeholder={
                      backgroundRows.length === 0
                        ? '사건이 일어나게 된 배경·원인과 직전 정세를 기록하세요 (긴 글은 우상단 ‘소주제 단락’으로 나눌 수 있습니다)'
                        : '배경 전체 도입 요약'
                    }
                    label="배경 서술"
                    closeSignal={leadCloseSignal.background}
                    autoOpen={
                      autoStartTarget?.kind === 'background' &&
                      !autoStartTarget?.openAi &&
                      !event.background?.trim()
                    }
                    onPersonClick={onPersonClick}
                    onEventClick={onEventClick}
                    onEntityLink={handleEntityLink}
                    transformReadHtml={readProseHtml}
                  />
                  {!event.deletedAt && Boolean(event.background?.trim()) && (
                    <ParagraphAiUpgradePanel
                      eventId={event.id}
                      targetKind="background"
                      paragraphLabel="배경 도입"
                      paragraphIndex={null}
                      paragraphTitle="배경 도입"
                      paragraphContentHtml={event.background ?? ''}
                      allowTitleEdit={false}
                      currentLeadHtml={event.background}
                      allSections={backgroundRows.map((secRow) => ({
                        title: secRow.title,
                        contentHtml: secRow.content,
                      }))}
                      externalOpenSignal={
                        paragraphSignal?.kind === 'background' &&
                        paragraphSignal.sectionIndex === null
                          ? {
                              seq: paragraphSignal.seq,
                              excerpt: paragraphSignal.excerpt,
                            }
                          : null
                      }
                      onUpgradeParagraph={({ contentHtml }) => {
                        onPatch({ background: contentHtml })
                        triggerIncrementalEventSync(event.id)
                      }}
                      onAppendToParagraph={(appendHtml) => {
                        onPatch({
                          background: `${event.background ?? ''}${appendHtml}`,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                    />
                  )}
                </S.SectionBody>
              ) : undefined
            }
          />
          </div>
          <CollapseEndBar
            label="배경"
            collapsed={backgroundFold.collapsed}
            canCollapse={backgroundFold.canCollapse}
            bodyId="background-body"
            rowCount={backgroundRows.length}
            chars={backgroundChars}
            onExpand={() => backgroundFold.setCollapsed(false)}
            onCollapseFromEnd={backgroundFold.collapseFromEnd}
          />
          {backgroundRows.length >= 2 && !backgroundFold.collapsed && (
            <AddSectionButton
              onClick={() => {
                backgroundFold.setCollapsed(false)
                background.add()
              }}
              label="다음 배경 단락 이어 추가"
            />
          )}
        </S.Section>
      )}

      {/* 묶음에 남은 전개 단락 — 시드·직접 입력으로만 생긴다. 조용히 숨기면 이 사건의 본문 저장이 영문 모르게 막힌다 */}
      {developmentSlot && narrativeRows.length > 0 && (
        <StrayNotice role="alert">
          <b>전개 단락 {narrativeRows.length}개가 남아 있어 이 사건의 배경·여파 단락이 저장되지 않습니다.</b> 묶음
          사건의 전개는 하위 사건이 맡습니다.
          <StrayList>
            {narrativeRows.map((row) => (
              <li key={row.key}>{row.title.trim() || '제목 없는 단락'}</li>
            ))}
          </StrayList>
          <HeaderControlBtn type="button" onClick={moveStrayToBackground}>
            모두 배경으로 옮기기
          </HeaderControlBtn>
        </StrayNotice>
      )}
      {campaignAtlasSlot}

      {/* 묶음 사건 — 전개는 하위 사건(배경과 여파 사이의 같은 자리) */}
      {developmentSlot}

      {/* 전개 — 번호 단락. 비어 있어도 +추가 진입점. */}
      {!developmentSlot && visible.narrative && (
        <S.Section id="narrative" ref={narrativeFold.ref}>
          <S.SectionHeaderGroup>
            <S.SectionHeader>
              <S.SectionTitle>전개</S.SectionTitle>
              {narrativeRows.length > 1 && (
                <S.SectionSubtitle>{narrativeRows.length}단락</S.SectionSubtitle>
              )}
              <S.SectionActions>
                {narrativeFold.canCollapse && (
                  <CollapseHeaderToggle
                    collapsed={narrativeFold.collapsed}
                    bodyId="narrative-body"
                    onToggle={() => narrativeFold.setCollapsed((prev) => !prev)}
                    collapsedLabel="본문 펼치기"
                    expandedLabel="제목만 보기"
                  />
                )}
                {canSplit && (
                  <HeaderControlBtn
                    type="button"
                    data-edit-only=""
                    onClick={onRequestSplit}
                    $active={narrativeRows.length >= 5}
                  >
                    하위 사건으로 나누기
                  </HeaderControlBtn>
                )}
                {!event.deletedAt && (
                  <AiHeaderBtn
                    type="button"
                    $active={openAiKind === 'narrative'}
                    data-edit-only=""
                  data-edit-action={narrativeRows.length > 0 && openAiKind !== 'narrative' ? '' : undefined}
                    onClick={() => {
                      narrativeFold.setCollapsed(false)
                      toggleAiComposer('narrative')
                    }}
                  >
                    <FiCpu size={13} aria-hidden />
                    AI 전개 초안
                  </AiHeaderBtn>
                )}
                {narrativeRows.length > 0 && (
                  <HeaderControlBtn
                    type="button"
                    data-edit-action=""
                    onClick={() => {
                      narrativeFold.setCollapsed(false)
                      narrative.add()
                    }}
                  >
                    <FiPlus size={13} aria-hidden />
                    단락 추가
                  </HeaderControlBtn>
                )}
              </S.SectionActions>
            </S.SectionHeader>
          </S.SectionHeaderGroup>
          {!event.deletedAt && openAiKind === 'narrative' && (
            <EventNarrativeAiComposer
              eventId={event.id}
              eventTitle={event.title}
              targetKind="narrative"
              hasExistingLead={false}
              hasExistingSections={hasNonEmptySectionRows(narrativeRows)}
              onClose={() => setOpenAiKind(null)}
              onApply={({ mode, sections }) => {
                const createdRows: SectionRow[] = sections.map((sec) => ({
                  key: nextKey(),
                  title: sec.title,
                  content: sec.contentHtml,
                  sectionType: NARRATIVE_TYPE,
                  pendingCommit: true,
                }))
                const baseNarrativeRows = latestRowsRef.current.narrative.filter(
                  (rowItem) => !isBlankUncommittedRow(rowItem),
                )
                const nextNarr =
                  mode === 'sections-replace'
                    ? createdRows
                    : [...baseNarrativeRows, ...createdRows]
                latestRowsRef.current = {
                  ...latestRowsRef.current,
                  narrative: nextNarr,
                }
                setAutoEditKey(null)
                setNarrativeRows(nextNarr)
                narrativeFold.setCollapsed(false)
                setOpenAiKind(null)
                if (createdRows.length > 0 || mode === 'sections-replace') {
                  onPatch({
                    eventSections: mergeSectionPayload(
                      latestRowsRef.current.background,
                      nextNarr,
                      latestRowsRef.current.aftermath,
                    ),
                  })
                  triggerIncrementalEventSync(event.id)
                }
              }}
            />
          )}
          {narrativeRows.length === 0 ? (
            /* AI 초안 패널이 열려 있으면 빈 안내는 숨김 — 같은 자리에 '쓰는 길'이 두 개 겹쳐 보였다 */
            openAiKind === 'narrative' ? null : (
            <S.EmptyGuide>
              <S.EmptyGuideBody>
                <S.EmptyGuideTitle>아직 작성된 전개 단락이 없습니다</S.EmptyGuideTitle>
                <S.EmptyGuideDesc>
                  발단·전환점·결말 순으로 단락을 나누어 적으면 우측 목차와 타임라인이 자동으로 생성됩니다.
                </S.EmptyGuideDesc>
              </S.EmptyGuideBody>
              <S.EmptyGuideActions>
                <S.EmptyPrimaryAction type="button" onClick={narrative.add}>
                  <FiPlus aria-hidden />
                  첫 전개 단락 작성
                </S.EmptyPrimaryAction>
              </S.EmptyGuideActions>
            </S.EmptyGuide>
            )
          ) : (
            <div id="narrative-body">
            <NarrativeSectionList
              rows={narrativeRows}
              onFieldChange={narrative.change}
              onMove={narrative.move}
              onRemove={narrative.remove}
              onPersonClick={onPersonClick}
              onEventClick={onEventClick}
              onEntityLink={handleEntityLink}
              labelPrefix="전개"
              bodyPlaceholder="눌러서 전개 본문 쓰기"
              anchorPrefix="narrative"
              autoEditKey={autoEditKey}
              moveTargets={targetsFrom('narrative')}
              onMoveToSection={(index, kind) => moveBetween('narrative', index, kind)}
              onAskRow={
                !event.deletedAt
                  ? (rowIndex) => openParagraphUpgrade('narrative', rowIndex)
                  : undefined
              }
              onReformatRow={
                !event.deletedAt
                  ? (rowIndex) => {
                    const rowKey = rowsOf.narrative[rowIndex]?.key
                    if (rowKey) setReformatTarget({ kind: 'narrative', rowKey })
                  }
                  : undefined
              }
              renderRowFooter={
                !event.deletedAt
                  ? (rowItem, rowIndex) => (
                      <>
                      <ParagraphAiUpgradePanel
                        eventId={event.id}
                        targetKind="narrative"
                        paragraphLabel={`전개 ${rowIndex + 1}단락`}
                        paragraphIndex={rowIndex}
                        paragraphTitle={rowItem.title}
                        paragraphContentHtml={rowItem.content}
                        allowTitleEdit
                        allSections={narrativeRows.map((secRow) => ({
                          title: secRow.title,
                          contentHtml: secRow.content,
                        }))}
                        externalOpenSignal={
                          paragraphSignal?.kind === 'narrative' &&
                          paragraphSignal.sectionIndex === rowIndex
                            ? {
                                seq: paragraphSignal.seq,
                                excerpt: paragraphSignal.excerpt,
                              }
                            : null
                        }
                        onUpgradeParagraph={({
                          title: nextTitle,
                          contentHtml,
                        }) => {
                          narrative.change(rowIndex, {
                            title: nextTitle,
                            content: contentHtml,
                          })
                          triggerIncrementalEventSync(event.id)
                        }}
                        onAppendToParagraph={(appendHtml) => {
                          narrative.change(rowIndex, {
                            content: `${rowItem.content}${appendHtml}`,
                          })
                          triggerIncrementalEventSync(event.id)
                        }}
                      />
                        {renderReformat('narrative', '전개', rowItem, rowIndex, narrative.change)}
                      </>
                    )
                  : undefined
              }
              collapsed={narrativeFold.collapsed}
              onRequestExpand={() => narrativeFold.setCollapsed(false)}
              timeline
            />
            </div>
          )}
          <CollapseEndBar
            label="전개"
            collapsed={narrativeFold.collapsed}
            canCollapse={narrativeFold.canCollapse}
            bodyId="narrative-body"
            rowCount={narrativeRows.length}
            chars={narrativeChars}
            onExpand={() => narrativeFold.setCollapsed(false)}
            onCollapseFromEnd={narrativeFold.collapseFromEnd}
          />
          {narrativeRows.length >= 2 && !narrativeFold.collapsed && (
            <AddSectionButton
              onClick={() => {
                narrativeFold.setCollapsed(false)
                narrative.add()
              }}
              label="다음 전개 단락 이어 추가"
            />
          )}
        </S.Section>
      )}

      {/* 여파 — 배경과 같은 규약: 요약 본문 1개 + 번호 단락. */}
      {visible.aftermath && (
        <S.Section id="aftermath" ref={aftermathFold.ref}>
          <S.SectionHeaderGroup>
            <S.SectionHeader>
              <S.SectionTitle>여파</S.SectionTitle>
              {aftermathRows.length > 1 && (
                <S.SectionSubtitle>{aftermathRows.length}단락</S.SectionSubtitle>
              )}
              <S.SectionActions>
                {aftermathFold.canCollapse && (
                  <CollapseHeaderToggle
                    collapsed={aftermathFold.collapsed}
                    bodyId="aftermath-body"
                    onToggle={() => aftermathFold.setCollapsed((prev) => !prev)}
                  />
                )}
                {!event.deletedAt && (
                  <AiHeaderBtn
                    type="button"
                    $active={openAiKind === 'aftermath'}
                    data-edit-only=""
                  data-edit-action={aftermathRows.length > 0 && openAiKind !== 'aftermath' ? '' : undefined}
                    onClick={() => {
                      aftermathFold.setCollapsed(false)
                      toggleAiComposer('aftermath')
                    }}
                  >
                    <FiCpu size={13} aria-hidden />
                    AI 여파 초안
                  </AiHeaderBtn>
                )}
                <HeaderControlBtn
                  type="button"
                  title="여파 서술을 소주제별 번호 단락으로 나누어 추가합니다"
                  data-edit-only=""
                  data-edit-action={aftermathRows.length > 0 ? '' : undefined}
                  onClick={() => {
                    aftermathFold.setCollapsed(false)
                    aftermath.add()
                  }}
                >
                  <FiPlus size={13} aria-hidden />
                  {aftermathRows.length === 0 ? '소주제 단락' : '단락 추가'}
                </HeaderControlBtn>
              </S.SectionActions>
            </S.SectionHeader>
          </S.SectionHeaderGroup>
          {!event.deletedAt && openAiKind === 'aftermath' && (
            <EventNarrativeAiComposer
              eventId={event.id}
              eventTitle={event.title}
              targetKind="aftermath"
              hasExistingLead={Boolean(event.aftermath?.trim())}
              hasExistingSections={hasNonEmptySectionRows(aftermathRows)}
              onClose={() => setOpenAiKind(null)}
              onApply={({ mode, leadSummaryHtml, sections }) => {
                const createdRows: SectionRow[] = sections.map((sec) => ({
                  key: nextKey(),
                  title: sec.title,
                  content: sec.contentHtml,
                  sectionType: AFTERMATH_TYPE,
                  pendingCommit: true,
                }))
                const baseAftermathRows = latestRowsRef.current.aftermath.filter(
                  (rowItem) => !isBlankUncommittedRow(rowItem),
                )
                const nextAfter =
                  mode === 'lead-only'
                    ? baseAftermathRows
                    : mode === 'sections-replace'
                      ? createdRows
                      : [...baseAftermathRows, ...createdRows]
                latestRowsRef.current = {
                  ...latestRowsRef.current,
                  aftermath: nextAfter,
                }
                setAutoEditKey(null)
                setAftermathRows(nextAfter)
                aftermathFold.setCollapsed(false)
                setOpenAiKind(null)
                if (mode === 'both' || mode === 'lead-only') {
                  closeLeadEditor('aftermath')
                }

                const patchPayload: UpdateEventDto = {}
                if (mode === 'both' || mode === 'lead-only') {
                  patchPayload.aftermath = leadSummaryHtml
                }
                if (mode !== 'lead-only' && (createdRows.length > 0 || mode === 'sections-replace')) {
                  patchPayload.eventSections = mergeSectionPayload(
                    latestRowsRef.current.background,
                    latestRowsRef.current.narrative,
                    nextAfter,
                  )
                }
                onPatch(patchPayload)
                triggerIncrementalEventSync(event.id)
              }}
            />
          )}
          {/* 요약 본문은 타임라인의 첫 마디 — 번호 단락과 한 선에 꿴다 */}
          <div id="aftermath-body">
          <NarrativeSectionList
            rows={aftermathRows}
            onFieldChange={aftermath.change}
            onMove={aftermath.move}
            onRemove={aftermath.remove}
            onPersonClick={onPersonClick}
            onEventClick={onEventClick}
            onEntityLink={handleEntityLink}
            labelPrefix="여파"
            bodyPlaceholder="눌러서 여파 본문 쓰기"
            anchorPrefix="aftermath"
            autoEditKey={autoEditKey}
            moveTargets={targetsFrom('aftermath')}
            onMoveToSection={(index, kind) => moveBetween('aftermath', index, kind)}
            onAskRow={
              !event.deletedAt
                ? (rowIndex) => openParagraphUpgrade('aftermath', rowIndex)
                : undefined
            }
            onReformatRow={
              !event.deletedAt
                ? (rowIndex) => {
                    const rowKey = rowsOf.aftermath[rowIndex]?.key
                    if (rowKey) setReformatTarget({ kind: 'aftermath', rowKey })
                  }
                : undefined
            }
            onAskLead={
              !event.deletedAt && Boolean(event.aftermath?.trim())
                ? () => openParagraphUpgrade('aftermath', null)
                : undefined
            }
            renderRowFooter={
              !event.deletedAt
                ? (rowItem, rowIndex) => (
                    <>
                    <ParagraphAiUpgradePanel
                      eventId={event.id}
                      targetKind="aftermath"
                      paragraphLabel={`여파 ${rowIndex + 1}단락`}
                      paragraphIndex={rowIndex}
                      paragraphTitle={rowItem.title}
                      paragraphContentHtml={rowItem.content}
                      allowTitleEdit
                      currentLeadHtml={event.aftermath}
                      allSections={aftermathRows.map((secRow) => ({
                        title: secRow.title,
                        contentHtml: secRow.content,
                      }))}
                      externalOpenSignal={
                        paragraphSignal?.kind === 'aftermath' &&
                        paragraphSignal.sectionIndex === rowIndex
                          ? {
                              seq: paragraphSignal.seq,
                              excerpt: paragraphSignal.excerpt,
                            }
                          : null
                      }
                      onUpgradeParagraph={({ title: nextTitle, contentHtml }) => {
                        aftermath.change(rowIndex, {
                          title: nextTitle,
                          content: contentHtml,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                      onAppendToParagraph={(appendHtml) => {
                        aftermath.change(rowIndex, {
                          content: `${rowItem.content}${appendHtml}`,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                    />
                      {renderReformat('aftermath', '여파', rowItem, rowIndex, aftermath.change)}
                    </>
                  )
                : undefined
            }
            collapsed={aftermathFold.collapsed}
            clampLead={plainTextLength(event.aftermath) > LEAD_CLAMP_CHARS}
            onRequestExpand={() => aftermathFold.setCollapsed(false)}
            lead={
              Boolean(event.aftermath?.trim()) || aftermathRows.length === 0 ? (
                <S.SectionBody>
                  <InlineRichText
                    value={event.aftermath ?? ''}
                    /* 비우면 빈 문자열을 보내 컬럼을 비운다(`|| undefined`는 서버가 무시). */
                    onSave={(next) => onPatch({ aftermath: next })}
                    placeholder={
                      aftermathRows.length === 0
                        ? '사건 직후의 결과와 제도·국제질서·후속 사건에 미친 파장을 기록하세요 (긴 글은 우상단 ‘소주제 단락’으로 나눌 수 있습니다)'
                        : '여파 전체 도입 요약'
                    }
                    label="여파 서술"
                    closeSignal={leadCloseSignal.aftermath}
                    autoOpen={
                      autoStartTarget?.kind === 'aftermath' &&
                      !autoStartTarget?.openAi &&
                      !event.aftermath?.trim()
                    }
                    onPersonClick={onPersonClick}
                    onEventClick={onEventClick}
                    onEntityLink={handleEntityLink}
                    transformReadHtml={readProseHtml}
                  />
                  {!event.deletedAt && Boolean(event.aftermath?.trim()) && (
                    <ParagraphAiUpgradePanel
                      eventId={event.id}
                      targetKind="aftermath"
                      paragraphLabel="여파 도입"
                      paragraphIndex={null}
                      paragraphTitle="여파 도입"
                      paragraphContentHtml={event.aftermath ?? ''}
                      allowTitleEdit={false}
                      currentLeadHtml={event.aftermath}
                      allSections={aftermathRows.map((secRow) => ({
                        title: secRow.title,
                        contentHtml: secRow.content,
                      }))}
                      externalOpenSignal={
                        paragraphSignal?.kind === 'aftermath' &&
                        paragraphSignal.sectionIndex === null
                          ? {
                              seq: paragraphSignal.seq,
                              excerpt: paragraphSignal.excerpt,
                            }
                          : null
                      }
                      onUpgradeParagraph={({ contentHtml }) => {
                        onPatch({ aftermath: contentHtml })
                        triggerIncrementalEventSync(event.id)
                      }}
                      onAppendToParagraph={(appendHtml) => {
                        onPatch({
                          aftermath: `${event.aftermath ?? ''}${appendHtml}`,
                        })
                        triggerIncrementalEventSync(event.id)
                      }}
                    />
                  )}
                </S.SectionBody>
              ) : undefined
            }
          />
          </div>
          <CollapseEndBar
            label="여파"
            collapsed={aftermathFold.collapsed}
            canCollapse={aftermathFold.canCollapse}
            bodyId="aftermath-body"
            rowCount={aftermathRows.length}
            chars={aftermathChars}
            onExpand={() => aftermathFold.setCollapsed(false)}
            onCollapseFromEnd={aftermathFold.collapseFromEnd}
          />
          {aftermathRows.length >= 2 && !aftermathFold.collapsed && (
            <AddSectionButton
              onClick={() => {
                aftermathFold.setCollapsed(false)
                aftermath.add()
              }}
              label="다음 여파 단락 이어 추가"
            />
          )}
        </S.Section>
      )}
    </>
  )
}

const ALL_VISIBLE = { background: true, narrative: true, aftermath: true }

const SECTION_TYPE_OF: Record<SectionKind, string> = {
  background: BACKGROUND_TYPE,
  narrative: NARRATIVE_TYPE,
  aftermath: AFTERMATH_TYPE,
}
/** 옮기기 메뉴 문구 — 조사까지(받침 있는 '배경'은 '으로', '전개'·'여파'는 '로') */
const SECTION_MOVE_LABEL: Record<SectionKind, string> = {
  background: '배경으로 옮기기',
  narrative: '전개로 옮기기',
  aftermath: '여파로 옮기기',
}

/**
 * 빈 전개 안내 — InlineRichText의 빈 안내(기울임 · text.tertiary · 누르면 쓰기)와 같은 조판.
 * 버튼이지만 버튼처럼 보이지 않게: 본문 자리에 놓인 '여기에 쓰세요' 한 줄이다.
 */
const StrayNotice = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => theme.colors.error};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.06)'};
  font-size: 13.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.primary};
`

const StrayList = styled.ul`
  margin: 0;
  padding-left: 18px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const BackgroundAssistBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin: 0 0 12px;
  padding: 10px 14px;
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const AssistActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.091)' : 'rgba(128, 128, 128, 0.08)')};
  }
`

const AiHeaderBtn = styled(HeaderControlBtn).attrs({ 'data-edit-only': '' } as Record<string, string>)`
  border-color: ${({ theme, $active }) =>
    $active
      ? ledgerAccent(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.234)'
        : 'rgba(128, 128, 128, 0.28)'};
  background: ${({ theme, $active }) =>
    $active
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.13)'
        : 'rgba(128, 128, 128, 0.12)'
      : ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-weight: 650;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.143)'
        : 'rgba(128, 128, 128, 0.14)'};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`
