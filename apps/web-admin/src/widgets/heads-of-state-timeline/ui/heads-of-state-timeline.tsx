/**
 * 역대 수장 통합 비교 타임라인 — 현대 국가·역사적 국가 모두를 한 화면에서 가로 시간축으로 비교.
 *
 * 핵심 인터랙션은 세로 가이드라인(시간축 클릭 → 그 시점 재임자만 하이라이트).
 * 좌측 핀 패널에서 비교 대상 국가를 직접 고르고, 같은 영토 계승국은 한 행으로 묶어
 * "고려 → 조선 → 대한제국 → 대한민국"처럼 한 줄에 이어 그릴 수 있다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { AnimatePresence, motion } from 'framer-motion'
import {
  FiDownload,
  FiGrid,
  FiHelpCircle,
  FiLink,
  FiMap,
  FiPrinter,
} from 'react-icons/fi'
import styled from 'styled-components'

import { getAllPersons } from '@/shared/api/persons'
import { parseIsoDateParts } from '@/shared/lib/iso-date'
import { pathKeys } from '@/shared/router'
import { Modal, ModalBody } from '@/shared/ui/modal'
import { PersonSelectModal } from '@/shared/ui/person-select-modal/person-select-modal'
import { TenureRegisterPanel } from '@/shared/ui/tenure-register-panel/tenure-register-panel'
import { notify } from '@/shared/ui/toast'
import { YearScrubber, type YearScrubberMilestone } from '@/shared/ui/year-scrubber'

import { Legend } from './legend'
import { PinSidebar } from './pin-sidebar'
import { RangeControls } from './range-controls'
import { TimelineCanvas } from './timeline-canvas'
import { HeadsTooltipProvider } from './tooltip'
import { ContemporaryPanel } from './contemporary-panel'
import { ConcurrentTable } from './concurrent-table'
import { EventSearchModal } from './event-search-modal'
import { LeaderQuickView } from './leader-quick-view'
import { PersonDetailModal } from '@/widgets/person/person-detail-panel/person-detail-modal'
import type { TenureBar } from '../lib/normalize-tenures'
import type { PinnedRow, PinnedSegment } from '../model/types'
import { useAllRowsTenures } from '../api/use-all-rows-tenures'
import { useEventOverlay } from '../model/use-event-overlay'
import {
  copyShareUrl,
  readCategoriesFromUrl,
  useTimelineUrlSync,
} from '../model/use-url-sync'
import { useHeadsOfStateTimelineState } from '../model/use-heads-of-state-timeline-state'
import { useUserPresets } from '../model/use-user-presets'
import { useCategoryFilter } from '../model/use-category-filter'
import { downloadComparisonJson, printComparison } from '../lib/export'
import { pickContemporary } from '../lib/pick-contemporary'
import { readJSON, writeJSON } from '../lib/storage'

const TABLE_OPEN_KEY = 'concurrent-table-open:v2'

export function HeadsOfStateTimeline() {
  return <HeadsOfStateTimelineInner />
}

function HeadsOfStateTimelineInner() {
  const state = useHeadsOfStateTimelineState()
  const rowsTenures = useAllRowsTenures(state.rows)
  const eventOverlay = useEventOverlay()
  const [eventModalOpen, setEventModalOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [highlightPeriod, setHighlightPeriod] = useState<{
    startYear: number
    endYear: number
  } | null>(null)
  const [modalPersonId, setModalPersonId] = useState<string | null>(null)
  const [showRegimeBands, setShowRegimeBands] = useState<boolean>(() =>
    readJSON<boolean>('hos-show-regime-bands:v1', true),
  )
  const [powerHoldersOnly, setPowerHoldersOnly] = useState<boolean>(() =>
    readJSON<boolean>('hos-power-holders-only:v1', false),
  )
  const navigate = useNavigate()
  const userPresets = useUserPresets()
  const categoryFilter = useCategoryFilter()

  // URL `?cat=` 진입 시 한 번만 적용 (이후엔 useTimelineUrlSync가 변경분을 URL로 흘림)
  const urlCatAppliedRef = useRef(false)
  useEffect(() => {
    if (urlCatAppliedRef.current) return
    urlCatAppliedRef.current = true
    const fromUrl = readCategoriesFromUrl()
    if (fromUrl != null) categoryFilter.setFromList(fromUrl)
  }, [categoryFilter])

  // ── 연도 스크러버 · 동시 재위 비교표 (기본 닫힘 — 우측 동시대 패널이 재위 진행도를 함께 표시) ──
  const [tableOpen, setTableOpen] = useState<boolean>(() =>
    readJSON<boolean>(TABLE_OPEN_KEY, false),
  )
  useEffect(() => {
    writeJSON(TABLE_OPEN_KEY, tableOpen)
  }, [tableOpen])
  // 비교표는 타임라인 행 아래에 붙어 화면 밖일 수 있다 — 사용자가 열었을 때만 그쪽으로 스크롤
  const tableAnchorRef = useRef<HTMLDivElement>(null)
  const scrollTableOnOpenRef = useRef(false)
  useEffect(() => {
    if (!tableOpen || !scrollTableOnOpenRef.current) return
    scrollTableOnOpenRef.current = false
    tableAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [tableOpen])

  /** 오버레이에 올린 사건 = 스크러버의 분수령 칩 (연도 미상은 제외) */
  const milestones = useMemo<YearScrubberMilestone[]>(
    () =>
      eventOverlay.events.flatMap((event) => {
        const parts = parseIsoDateParts(event.startDate)
        return parts ? [{ id: event.id, year: parts.year, label: event.title }] : []
      }),
    [eventOverlay.events],
  )

  const concurrentCount = useMemo(() => {
    if (state.highlightYear == null) return 0
    return pickContemporary(state.rows, rowsTenures, state.highlightYear).reduce(
      (sum, entry) =>
        sum + entry.bars.filter((bar) => categoryFilter.isEnabled(bar.positionCategory)).length,
      0,
    )
  }, [state.rows, rowsTenures, state.highlightYear, categoryFilter])

  // 막대 클릭 → 업적 빠른보기 카드(가벼움). 전체 인물 상세는 카드의 버튼으로 한 번 더.
  const [quickViewBar, setQuickViewBar] = useState<TenureBar | null>(null)
  const openBarQuickView = useCallback((bar: TenureBar) => {
    setQuickViewBar(bar)
  }, [])

  // ── 수반/군주 등록 인플레이스: 국가 맥락 → 등록 유형 → 인물 선택 → 공유 등록 패널 ──
  const [registerSegment, setRegisterSegment] = useState<PinnedSegment | null>(
    null,
  )
  const [registerKind, setRegisterKind] = useState<'tenure' | 'reign' | null>(
    null,
  )
  const [registerPersonId, setRegisterPersonId] = useState<string | null>(null)
  const [kindChoiceOpen, setKindChoiceOpen] = useState(false)
  const [personPickerOpen, setPersonPickerOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)

  const { data: registerPersons, isLoading: registerPersonsLoading } = useQuery({
    queryKey: ['persons', 'all'],
    queryFn: getAllPersons,
    enabled: personPickerOpen,
    staleTime: 5 * 60 * 1000,
  })

  const handleRegisterHead = useCallback((segment: PinnedSegment) => {
    setRegisterSegment(segment)
    setRegisterKind(null)
    setRegisterPersonId(null)
    setKindChoiceOpen(true)
  }, [])

  const chooseRegisterKind = useCallback((kind: 'tenure' | 'reign') => {
    setRegisterKind(kind)
    setKindChoiceOpen(false)
    setPersonPickerOpen(true)
  }, [])

  const closeRegisterFlow = useCallback(() => {
    setPanelOpen(false)
    setPersonPickerOpen(false)
    setKindChoiceOpen(false)
    setRegisterPersonId(null)
    setRegisterSegment(null)
    setRegisterKind(null)
  }, [])

  const registerCountryId =
    registerSegment?.kind === 'COUNTRY' ? registerSegment.countryId : undefined
  const registerHistoricalCountryId =
    registerSegment?.kind === 'HISTORICAL' ? registerSegment.countryId : null

  // 행 제거 직후 5초간 undo 가능 — stack에 push, 가장 최근 것부터 pop.
  const undoStackRef = useRef<
    Array<{ row: PinnedRow; index: number; expiresAt: number }>
  >([])
  const UNDO_TIMEOUT_MS = 5000

  const purgeExpiredUndo = useCallback(() => {
    const now = Date.now()
    undoStackRef.current = undoStackRef.current.filter(
      (e) => e.expiresAt > now,
    )
  }, [])

  /** stack의 마지막 제거를 원래 인덱스에 복원 (계승국 묶음 보존) — ⌘Z·토스트 버튼 공용 */
  const restoreLastRemoved = useCallback((): boolean => {
    purgeExpiredUndo()
    const last = undoStackRef.current.pop()
    if (!last) return false
    state.restoreRowAt(last.index, last.row)
    notify.success('복원되었습니다')
    return true
  }, [state, purgeExpiredUndo])

  const handleRemoveRowWithUndo = useCallback(
    (rowId: string) => {
      const idx = state.rows.findIndex((r) => r.rowId === rowId)
      if (idx < 0) return
      const removed = state.rows[idx]!
      undoStackRef.current.push({
        row: removed,
        index: idx,
        expiresAt: Date.now() + UNDO_TIMEOUT_MS,
      })
      state.removeRow(rowId)
      const nameLabel =
        removed.segments.map((s) => s.name).join(' → ') || '행'
      notify.action(
        `"${nameLabel}" 제거됨 (⌘Z)`,
        { label: '복원', onClick: () => restoreLastRemoved() },
        { type: 'info', duration: UNDO_TIMEOUT_MS },
      )
      // timeout으로 자동 만료 — ref 정리만, UI는 영향 없음
      window.setTimeout(purgeExpiredUndo, UNDO_TIMEOUT_MS + 100)
    },
    [state, purgeExpiredUndo, restoreLastRemoved],
  )

  // ⌘Z / Ctrl+Z — 가장 최근 제거 복원
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isUndo =
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !e.shiftKey
      if (!isUndo) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      )
        return
      if (restoreLastRemoved()) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [restoreLastRemoved])

  /** ContemporaryPanel·TimelineCanvas 공용 — personId로 인물 상세 모달을 연다. */
  const openByPersonId = useCallback((personId: string) => {
    setModalPersonId(personId)
  }, [])

  useTimelineUrlSync({
    range: state.range,
    rows: state.rows,
    highlightYear: state.highlightYear,
    categoryFilter: categoryFilter.asList,
    isAllCategoriesEnabled: categoryFilter.isAllEnabled,
    // 딥링크 pins 적용 전에 sink가 돌면 병합 전 보드로 URL을 덮어써 pins가 소실됨
    suspend: state.isApplyingUrlPins,
  })

  // 핀 추가 시 토스트로 시각 피드백 — 추가된 row 갯수 차이로 감지
  const prevRowsLen = useRef(state.rows.length)
  useEffect(() => {
    const diff = state.rows.length - prevRowsLen.current
    if (diff > 0 && prevRowsLen.current > 0) {
      // 0→1 첫 핀은 자동 fit 동작 자체가 시각 피드백이라 토스트 생략, 추가 핀만 알림
      notify.success(`${diff}개 행 추가됨`)
    }
    prevRowsLen.current = state.rows.length
  }, [state.rows.length])

  const totalCountries = state.rows.reduce((acc, r) => acc + r.segments.length, 0)

  const handleCopyUrl = async () => {
    const result = await copyShareUrl()
    if (result.ok) notify.success(result.message)
    else notify.error(result.message)
  }

  const handleDownload = () => {
    if (state.rows.length === 0) {
      notify.warning('저장할 핀이 없습니다')
      return
    }
    downloadComparisonJson({
      rows: state.rows,
      range: state.range,
      highlightYear: state.highlightYear,
      eventOverlayIds: eventOverlay.ids,
    })
    notify.success('JSON 파일로 저장됨')
  }
  const handlePrint = () => {
    printComparison()
  }

  return (
    <HeadsTooltipProvider>
      <Wrapper
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.25, 0.46, 0.45, 0.94] }}
      >
        <Header>
          <HeaderRow>
            <TitleGroup>
              <Title>역대 수장 비교</Title>
              {state.rows.length > 0 && (
                <PinBadge>
                  <strong>{state.rows.length}</strong>행 ·{' '}
                  <strong>{totalCountries}</strong>개국
                </PinBadge>
              )}
              <Subtitle>
                좌측에서 국가를 고르고 시간축의 연도를 클릭해 동시대 수장을 비교하세요.
              </Subtitle>
            </TitleGroup>
            <HeaderActions>
              <AtlasLink
                type="button"
                onClick={() => navigate(pathKeys.headsOfStateAtlas(state.highlightYear))}
                title="같은 연도를 지도로 보기 — 군주 위치·전쟁·동맹"
              >
                <FiMap size={13} />
                <span>지도로 보기</span>
              </AtlasLink>
              <IconButton
                type="button"
                onClick={handleCopyUrl}
                title="현재 비교 상태 URL 복사"
                aria-label="현재 비교 상태 URL 복사"
              >
                <FiLink size={14} />
              </IconButton>
              <IconButton
                type="button"
                onClick={handleDownload}
                title="JSON으로 내려받기"
                aria-label="JSON으로 내려받기"
              >
                <FiDownload size={14} />
              </IconButton>
              <IconButton
                type="button"
                onClick={handlePrint}
                title="인쇄·PDF 저장"
                aria-label="인쇄·PDF 저장"
              >
                <FiPrinter size={14} />
              </IconButton>
              <IconButton
                type="button"
                $active={helpOpen}
                onClick={() => setHelpOpen((v) => !v)}
                title="단축키 도움말"
                aria-label="단축키 도움말"
                aria-expanded={helpOpen}
              >
                <FiHelpCircle size={14} />
              </IconButton>
            </HeaderActions>
          </HeaderRow>
          <AnimatePresence initial={false}>
            {helpOpen && (
              <HelpRow
                key="help"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18 }}
              >
                <HelpItem>
                  <Kbd>드래그</Kbd>
                  <span>시간축 좌우 이동</span>
                </HelpItem>
                <HelpItem>
                  <Kbd>휠</Kbd>
                  <span>가로 pan · </span>
                  <Kbd>Ctrl·⌘ + 휠</Kbd>
                  <span>줌</span>
                </HelpItem>
                <HelpItem>
                  <Kbd>연도 클릭</Kbd>
                  <span>동시대 가이드라인 · </span>
                  <Kbd>ESC</Kbd>
                  <span>해제</span>
                </HelpItem>
              </HelpRow>
            )}
          </AnimatePresence>
        </Header>

        <RangeControls
          range={state.range}
          onRangeChange={state.setRange}
          zoomAnchorYear={state.highlightYear}
          eventOverlayCount={eventOverlay.events.length}
          onOpenEventOverlay={() => setEventModalOpen(true)}
          userPresets={userPresets.list}
          onSaveUserPreset={(label, range) => {
            userPresets.add(label, range)
            notify.success(`"${label}" 저장됨`)
          }}
          onRemoveUserPreset={userPresets.remove}
        />

        {state.rows.length > 0 && (
          <ScrubberRow data-print-hide>
            <YearScrubber
              flush
              value={state.highlightYear}
              min={state.range.startYear}
              max={state.range.endYear}
              onChange={state.setHighlightYear}
              milestones={milestones}
              trailing={
                <>
                  {state.highlightYear != null && (
                    <ConcurrentCount>
                      동시 재위 <strong>{concurrentCount}</strong>명
                    </ConcurrentCount>
                  )}
                  <TableToggle
                    type="button"
                    $active={tableOpen}
                    aria-pressed={tableOpen}
                    onClick={() => {
                      scrollTableOnOpenRef.current = !tableOpen
                      setTableOpen((open) => !open)
                    }}
                  >
                    <FiGrid size={12} />
                    비교표
                  </TableToggle>
                </>
              }
            />
          </ScrubberRow>
        )}

        <LegendRow>
          <Legend
            enabled={categoryFilter.enabled}
            onToggle={categoryFilter.toggle}
            isAllEnabled={categoryFilter.isAllEnabled}
            onReset={categoryFilter.reset}
          />
          <RegimeTogglesGroup aria-label="헌정 체제 및 실권 기준 옵션">
            <TableToggle
              type="button"
              $active={showRegimeBands}
              aria-pressed={showRegimeBands}
              onClick={() =>
                setShowRegimeBands((prev) => {
                  const next = !prev
                  writeJSON('hos-show-regime-bands:v1', next)
                  return next
                })
              }
              title="각 국가 트랙 상단에 제1~6공화국·바이마르 등 헌정 체제 구간 띠를 함께 표시합니다"
            >
              헌정 체제 띠
            </TableToggle>
            <TableToggle
              type="button"
              $active={powerHoldersOnly}
              aria-pressed={powerHoldersOnly}
              onClick={() =>
                setPowerHoldersOnly((prev) => {
                  const next = !prev
                  writeJSON('hos-power-holders-only:v1', next)
                  return next
                })
              }
              title="정체·헌정의 실권 설정(대통령제→대통령, 내각제·입헌군주제→총리)에 따라 당시 실질 행정수반만 남깁니다"
            >
              실권 수반만 보기
            </TableToggle>
          </RegimeTogglesGroup>
        </LegendRow>

        <Body>
          <PinSidebar
            rows={state.rows}
            onAddRow={state.addRow}
            onAddManyRows={state.addManyRows}
            onRemoveRow={handleRemoveRowWithUndo}
            onMoveRow={state.moveRow}
            onReorderRow={state.reorderRow}
            onAddSegmentToRow={state.addSegmentToRow}
            onRemoveSegmentFromRow={state.removeSegmentFromRow}
            onClearAll={state.clearAll}
            onRegisterHead={handleRegisterHead}
          />
          <TimelineCanvas
            rows={state.rows}
            range={state.range}
            onRangeChange={state.setRange}
            highlightYear={state.highlightYear}
            onHighlightYearChange={state.setHighlightYear}
            onPickMany={state.addManyRows}
            rowsTenures={rowsTenures}
            onRemoveRow={handleRemoveRowWithUndo}
            events={eventOverlay.events}
            onSelectBar={openBarQuickView}
            onJumpToCountry={(kind, countryId) => {
              if (kind === 'COUNTRY') {
                navigate(
                  `${pathKeys.personsTimeline()}?countries=${encodeURIComponent(countryId)}`,
                )
              }
              // 역사적 국가는 별도 진입 경로가 admin에 없을 수 있어 토스트로 안내만
              else {
                notify.info('역사적 국가의 인물 등록은 별도 페이지에서 가능합니다')
              }
            }}
            onSelectEvent={(eventId) => {
              navigate(`${pathKeys.events.root()}?selected=${encodeURIComponent(eventId)}`)
            }}
            onHighlightPeriod={setHighlightPeriod}
            highlightPeriod={highlightPeriod}
            isApplyingUrlPins={state.isApplyingUrlPins}
            onRemoveEvent={(id) => {
              eventOverlay.remove(id)
              notify.info('사건을 오버레이에서 제거했습니다')
            }}
            categoryFilter={categoryFilter.isEnabled}
            showRegimeBands={showRegimeBands}
            powerHoldersOnly={powerHoldersOnly}
          />
          <AnimatePresence initial={false}>
            {state.highlightYear != null && state.rows.length > 0 && (
              <ContemporaryPanel
                key="contemporary"
                highlightYear={state.highlightYear}
                rows={state.rows}
                rowsTenures={rowsTenures}
                onClose={() => state.setHighlightYear(null)}
                onSelectPerson={openByPersonId}
                onSelectEvent={(eventId) => {
                  navigate(
                    `${pathKeys.events.root()}?selected=${encodeURIComponent(eventId)}`,
                  )
                }}
              />
            )}
          </AnimatePresence>
        </Body>

        <div ref={tableAnchorRef} />
        {tableOpen && state.highlightYear != null && state.rows.length > 0 && (
          <ConcurrentTable
            year={state.highlightYear}
            rows={state.rows}
            rowsTenures={rowsTenures}
            isCategoryEnabled={categoryFilter.isEnabled}
            onSelectBar={openBarQuickView}
            onClose={() => setTableOpen(false)}
          />
        )}

        <EventSearchModal
          isOpen={eventModalOpen}
          onClose={() => setEventModalOpen(false)}
          alreadyAddedIds={eventOverlay.ids}
          onAddMany={(ids) => ids.forEach(eventOverlay.add)}
        />
        <PersonDetailModal
          personId={modalPersonId}
          onClose={() => setModalPersonId(null)}
        />
        <LeaderQuickView
          bar={quickViewBar}
          onClose={() => setQuickViewBar(null)}
          onOpenPerson={openByPersonId}
        />
        {kindChoiceOpen && (
          <Modal
            isOpen
            onClose={closeRegisterFlow}
            size="narrow"
            title="등록 유형 선택"
            subtitle="이 국가에 무엇을 등록할까요?"
          >
            <ModalBody>
              <KindChoiceRow>
                <KindChoiceButton
                  type="button"
                  onClick={() => chooseRegisterKind('tenure')}
                >
                  <strong>재임 (수반)</strong>
                  <span>대통령·총리 등 행정부 수반</span>
                </KindChoiceButton>
                <KindChoiceButton
                  type="button"
                  onClick={() => chooseRegisterKind('reign')}
                >
                  <strong>재위 (군주)</strong>
                  <span>국왕·황제 등 군주</span>
                </KindChoiceButton>
              </KindChoiceRow>
            </ModalBody>
          </Modal>
        )}
        {personPickerOpen && (
          <PersonSelectModal
            persons={registerPersons ?? []}
            selectedPersonId={registerPersonId ?? ''}
            loading={registerPersonsLoading}
            title={
              registerKind === 'reign'
                ? '군주 등록 — 인물 선택'
                : '수반 등록 — 인물 선택'
            }
            defaultCountryId={registerCountryId}
            onSelect={(personId) => {
              setRegisterPersonId(personId)
              setPersonPickerOpen(false)
              setPanelOpen(true)
            }}
            onClose={() => setPersonPickerOpen(false)}
          />
        )}
        {registerPersonId && registerKind === 'tenure' && (
          <TenureRegisterPanel
            personId={registerPersonId}
            open={panelOpen}
            onClose={closeRegisterFlow}
            initialCountryId={registerCountryId}
            initialHistoricalCountryId={registerHistoricalCountryId}
          />
        )}
        {registerPersonId && registerKind === 'reign' && (
          <TenureRegisterPanel
            personId={registerPersonId}
            defaultMonarchical
            open={panelOpen}
            onClose={closeRegisterFlow}
            initialCountryId={registerCountryId}
            initialHistoricalCountryId={registerHistoricalCountryId}
          />
        )}
      </Wrapper>
    </HeadsTooltipProvider>
  )
}

const Wrapper = styled(motion.div)`
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: ${({ theme }) => theme.colors.background.primary};
  font-variant-numeric: tabular-nums;

  @media (prefers-reduced-motion: reduce) {
    /* 페이지 내 모든 트랜지션·애니메이션을 즉시 마무리 — 동작 자체는 보존 */
    *, *::before, *::after {
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
    }
  }

  @media print {
    /* 인쇄 시엔 사이드바·동시대패널·헤더 액션은 숨기고 timeline + 라벨만 노출 */
    [data-print-hide] {
      display: none !important;
    }
    button[aria-label*="도움말"],
    button[aria-label*="복사"],
    button[aria-label*="저장"],
    button[aria-label*="인쇄"] {
      display: none !important;
    }
    height: auto;
    overflow: visible;
  }
`

const Header = styled.header`
  min-height: 42px;
  padding: 6px 16px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  flex-shrink: 0;
  @media (max-width: 760px) {
    padding: 6px 12px;
  }
`

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 30px;
`

const TitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
`

const Title = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
`

const PinBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.secondary};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const HeaderActions = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
`

const IconButton = styled.button<{ $active?: boolean }>`
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.border.dark : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.activeLight : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Subtitle = styled.p`
  margin: 0;
  font-size: 12px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  @media (max-width: 960px) {
    display: none;
  }
`

const HelpRow = styled(motion.div)`
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding: 6px 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc'};
  overflow: hidden;
`

const HelpItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Kbd = styled.kbd`
  display: inline-flex;
  align-items: center;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.medium};
  border-bottom-width: 2px;
  border-radius: 4px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.primary};
`

const ScrubberRow = styled.div`
  flex-shrink: 0;
  padding: 0;
  background: ${({ theme }) => theme.colors.background.primary};
`

const ConcurrentCount = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  strong {
    color: #ef4444;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
`

const TableToggle = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? theme.colors.border.dark : theme.colors.border.light};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.activeLight : theme.colors.background.primary};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const AtlasLink = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const LegendRow = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 6px 16px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.primary};
  @media (max-width: 760px) {
    padding: 6px 12px;
  }
`

const RegimeTogglesGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const Body = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  position: relative;
`

const KindChoiceRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const KindChoiceButton = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 12px 14px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: ${({ theme }) => theme.colors.background.secondary};
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
  strong {
    font-size: 13.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  &:hover {
    border-color: ${({ theme }) => theme.colors.border.dark};
    background: ${({ theme }) => theme.colors.hover};
  }
`
