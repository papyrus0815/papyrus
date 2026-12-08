/**
 * /persons-timeline
 * /persons-timeline/:personId
 *
 * 인물 대시보드 — 인포그래픽 6뷰 (매트릭스/은하계/세기별/왕조/능력치/기록 비교).
 * 인물 상세는 같은 페이지에서 PersonDetailPanel로 렌더.
 * 목록에서 인물을 누르면 우측 상세 패널(PersonSplitView)이 열린다 — 사건 목록과 같은 분할.
 *
 * 목록·상세 모두 좌측 사이드바 없이 전체 폭으로 그리며, 상세 지면의 인물 간 빠른 이동과 검색은
 * 상단 네비바의 PersonTopSearchBar가 담당한다.
 * 목록 지면의 상세 필터 시트는 이 페이지가 소유하고 툴바 '필터'로 연다.
 * (구 단독 상세 `/persons/:id`는 이 지면으로 통합 — app/legacy-redirects.tsx가 흡수)
 *
 * URL 쿼리(useFilterUrlSync 가 store와 양방향 동기화):
 *   view, q, era, region, field, countries, alive, minInf, sort, order
 *   + 기록 비교(view=records): recordPersonIds, fromYear(포함), toYear(배타) — 부호 연도
 *
 * 국가 상세 → "이 나라 인물 보기"는 ?countries=<id>로 진입 → 일반 필터 스코프로 적용됨
 * (별도 카드 전용 모드 없음 — 인포그래픽 + 필터로 통일).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { motion } from 'framer-motion'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import styled from 'styled-components'

import { goBackOr, pathKeys } from '@/shared/router'
import { PersonRegisterViewModal } from '@/widgets/country/country-list/ui/person-register-view-modal'
import { PersonDetailPanel } from '@/widgets/person/person-detail-panel/person-detail-panel'
import { useRecentPersonsStore } from '@/widgets/person/person-list'
import { PersonSplitView } from '@/widgets/person/person-side-panel/person-side-panel'
import {
  filterPersons,
  makeSortFnWithPinned,
  PersonInfographicPane,
  useAdaptedPersons,
  usePersonInfographicFilterStore,
} from '@/widgets/person-infographic'

const SCROLL_KEY = 'person-list-scroll'
const SELECTED_PERSON_KEY = 'person-list-selected-id'

function readInitialSelectedPerson(): string | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('selected')
    if (fromUrl && fromUrl.trim()) return fromUrl.trim()
    const fromSession = sessionStorage.getItem(SELECTED_PERSON_KEY)
    return fromSession && fromSession.trim() ? fromSession.trim() : null
  } catch {
    return null
  }
}

/** 가장 가까운 스크롤 가능 조상(overflow-y auto/scroll) — 실제 스크롤은 window가 아니라 레이아웃 Content. */
function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const oy = getComputedStyle(node).overflowY
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return node
    node = node.parentElement
  }
  return null
}

export default function PersonsTimelinePage() {
  const navigate = useNavigate()
  const params = useParams<{ personId?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const personId = params.personId ?? null
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null)

  // 최근 방문 인물 캐시 — 사이드바 '최근' 빠른 접근 그룹용
  const pushRecentPerson = useRecentPersonsStore((store) => store.push)
  useEffect(() => {
    if (personId) pushRecentPerson(personId)
  }, [personId, pushRecentPerson])

  /** 카드 → 상세 → 뒤로 왔을 때 스크롤 위치 복원 (실제 스크롤 컨테이너 기준) */
  const scrollElRef = useRef<HTMLElement | null>(null)
  const setScrollSentinel = useCallback((node: HTMLDivElement | null) => {
    if (node) scrollElRef.current = findScrollParent(node)
  }, [])

  useEffect(() => {
    if (personId) return // 상세 화면에서는 추적/복원 안 함
    const el = scrollElRef.current
    if (!el) return

    // 복원 — 비동기 콘텐츠(react-query + 페이드인)로 높이가 늦게 차므로,
    // 목표 위치까지 스크롤 가능해질 때까지 몇 프레임 재시도 후 클램프.
    // (필터로 리스트가 짧아졌으면 maxTop으로 클램프돼 바닥 튐/0 초기화를 방지)
    let restoreRaf = 0
    let cancelled = false
    const saved = sessionStorage.getItem(SCROLL_KEY)
    const target = saved != null ? Number(saved) : NaN
    if (Number.isFinite(target) && target > 0) {
      let attempts = 0
      const tryRestore = () => {
        if (cancelled) return
        const maxTop = el.scrollHeight - el.clientHeight
        if (maxTop < target && attempts < 20) {
          attempts += 1
          restoreRaf = requestAnimationFrame(tryRestore)
          return
        }
        el.scrollTop = Math.min(target, Math.max(0, maxTop))
      }
      restoreRaf = requestAnimationFrame(tryRestore)
    }

    // 리스트가 떠 있는 동안 위치 추적 (rAF throttle)
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        sessionStorage.setItem(SCROLL_KEY, String(el.scrollTop))
      })
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelled = true
      if (restoreRaf) cancelAnimationFrame(restoreRaf)
      el.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [personId])

  const openDetail = useCallback(
    (id: string) => navigate(pathKeys.personsTimelineDetail(id)),
    [navigate],
  )

  // 목록 지면의 인물 클릭 → 우측 블러 오버레이 드로어(사건 목록과 동일한 포털 드로어).
  // 패널 헤더의 '상세 페이지'로 전용 상세 진입. 목록 스크롤·필터·선택 상태가 그대로 남는다.
  const [panelPersonId, setPanelPersonId] = useState<string | null>(() =>
    readInitialSelectedPerson(),
  )
  const [activePanelPersonId, setActivePanelPersonId] = useState<string | null>(
    () => readInitialSelectedPerson(),
  )

  const allPeople = useAdaptedPersons()
  const scopes = usePersonInfographicFilterStore((state) => state.scopes)
  const minInfluence = usePersonInfographicFilterStore(
    (state) => state.minInfluence,
  )
  const aliveFilter = usePersonInfographicFilterStore(
    (state) => state.aliveFilter,
  )
  const pinnedOnly = usePersonInfographicFilterStore(
    (state) => state.pinnedOnly,
  )
  const query = usePersonInfographicFilterStore((state) => state.query)
  const sort = usePersonInfographicFilterStore((state) => state.sort)
  const groupBy = usePersonInfographicFilterStore((state) => state.groupBy)
  const eraGroupOrder = usePersonInfographicFilterStore(
    (state) => state.eraGroupOrder,
  )
  const pinnedList = usePersonInfographicFilterStore((state) => state.pinned)
  const storeTogglePin = usePersonInfographicFilterStore(
    (state) => state.togglePin,
  )
  const pinnedSet = useMemo(() => new Set(pinnedList), [pinnedList])

  const orderedPersonIds = useMemo(() => {
    if (personId) return []
    const filtered = filterPersons(allPeople, {
      scopes,
      minInfluence,
      aliveFilter,
      query,
      pinnedOnly,
      pinnedIds: pinnedSet,
    })
    const reverse =
      groupBy === 'century'
        ? (sort === 'year' || sort === 'deathYear') && eraGroupOrder === 'asc'
        : eraGroupOrder === 'asc'
    const sortFn = makeSortFnWithPinned(pinnedSet, sort, reverse)
    return filtered
      .slice()
      .sort(sortFn)
      .map((person) => person.id)
  }, [
    personId,
    allPeople,
    scopes,
    minInfluence,
    aliveFilter,
    query,
    pinnedOnly,
    pinnedSet,
    groupBy,
    sort,
    eraGroupOrder,
  ])

  const syncSelectedParam = useCallback(
    (nextSelectedId: string | null) => {
      setSearchParams(
        (previousParams) => {
          const currentSelected = previousParams.get('selected')
          if ((currentSelected ?? null) === nextSelectedId) {
            return previousParams
          }
          const nextParams = new URLSearchParams(previousParams)
          if (nextSelectedId) {
            nextParams.set('selected', nextSelectedId)
          } else {
            nextParams.delete('selected')
          }
          return nextParams
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  // 마운트 시 sessionStorage 복원값과 URL(?selected=) 정합화 + 브라우저 뒤로가기/외부 링크 동기화
  const urlSelectedParam = searchParams.get('selected')
  const prevUrlSelectedRef = useRef<string | null>(urlSelectedParam)
  useEffect(() => {
    if (personId) return
    if (panelPersonId && !urlSelectedParam && prevUrlSelectedRef.current === null) {
      syncSelectedParam(panelPersonId)
      return
    }
    if (urlSelectedParam === prevUrlSelectedRef.current) return
    prevUrlSelectedRef.current = urlSelectedParam
    const nextSelected = urlSelectedParam?.trim() || null
    setPanelPersonId(nextSelected)
    setActivePanelPersonId(nextSelected)
    try {
      if (nextSelected) {
        sessionStorage.setItem(SELECTED_PERSON_KEY, nextSelected)
      } else {
        sessionStorage.removeItem(SELECTED_PERSON_KEY)
      }
    } catch {
      /* ignore */
    }
  }, [personId, panelPersonId, urlSelectedParam, syncSelectedParam])

  // 패널로 연 인물도 URL(?selected=)·'최근 본 인물'·세션에 기록 — 공유·새로고침·상세 복귀 시 유지
  const openPersonPanel = useCallback(
    (id: string) => {
      prevUrlSelectedRef.current = id
      setPanelPersonId(id)
      setActivePanelPersonId(id)
      pushRecentPerson(id)
      syncSelectedParam(id)
      try {
        sessionStorage.setItem(SELECTED_PERSON_KEY, id)
      } catch {
        /* ignore */
      }
    },
    [pushRecentPerson, syncSelectedParam],
  )
  const handlePanelPersonShown = useCallback(
    (id: string) => {
      prevUrlSelectedRef.current = id
      setActivePanelPersonId(id)
      pushRecentPerson(id)
      syncSelectedParam(id)
      try {
        sessionStorage.setItem(SELECTED_PERSON_KEY, id)
      } catch {
        /* ignore */
      }
    },
    [pushRecentPerson, syncSelectedParam],
  )
  const closePersonPanel = useCallback(() => {
    prevUrlSelectedRef.current = null
    setPanelPersonId(null)
    setActivePanelPersonId(null)
    syncSelectedParam(null)
    try {
      sessionStorage.removeItem(SELECTED_PERSON_KEY)
    } catch {
      /* ignore */
    }
  }, [syncSelectedParam])
  const openEditModal = useCallback((id: string) => {
    setEditingPersonId(id)
    setEditModalOpen(true)
  }, [])

  return (
    <>
      {personId ? (
        <DetailWrap>
          <PersonDetailPanel
            key={personId}
            personId={personId}
            syncDocumentTitle
            // 라벨이 '뒤로'인 컨트롤 — 실제로 뒤로 가야 한다. 이 지면이 유일한 인물
            // 상세가 되면서 가계도·기업·국가 상세 등 대시보드 밖 진입이 전부 여기로
            // 들어온다. 목록으로 고정 이동시키면 그 맥락이 사라진다.
            onClose={() => goBackOr(navigate, pathKeys.personsTimeline())}
            onEdit={(id) => {
              setEditingPersonId(id)
              setEditModalOpen(true)
            }}
            onAdd={() => {
              setEditingPersonId(null)
              setEditModalOpen(true)
            }}
            onLinkedPersonClick={openDetail}
            closeLabel="뒤로"
          />
        </DetailWrap>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          style={{ width: '100%', minHeight: '100%' }}
        >
          <div ref={setScrollSentinel} aria-hidden style={{ height: 0 }} />
          <PersonSplitView
            personId={panelPersonId}
            onClose={closePersonPanel}
            onOpenDetail={openDetail}
            onPersonShown={handlePanelPersonShown}
            onEdit={openEditModal}
            orderedPersonIds={orderedPersonIds}
            onSelectPerson={openPersonPanel}
            pinnedIds={pinnedSet}
            onTogglePin={storeTogglePin}
            suspendFocusTrap={editModalOpen}
          >
            <PersonInfographicPane
              onPersonClick={openPersonPanel}
              selectedPersonId={activePanelPersonId ?? panelPersonId}
            />
          </PersonSplitView>
        </motion.div>
      )}

      <PersonRegisterViewModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        editPersonId={editingPersonId}
        onSuccess={() => setEditModalOpen(false)}
      />
    </>
  )
}

const DetailWrap = styled.div`
  padding: 0;
  min-height: 100%;
  background: ${({ theme }) => theme.colors.background.primary};
`
