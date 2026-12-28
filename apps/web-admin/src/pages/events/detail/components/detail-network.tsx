import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from 'react-router-dom'
import { FiChevronDown, FiChevronUp, FiFileText, FiGitMerge, FiLayers, FiPlus, FiShuffle, FiTag } from 'react-icons/fi'
import { LuList, LuNetwork, LuWorkflow } from 'react-icons/lu'
import styled from 'styled-components'

import { toParticipants, useEvents } from '@/entities/event/model'

import {
  type EventLinkCandidate,
  type UpdateEventDto,
  updateEvent,
} from '@/shared/api/events'
import { isoToDateInput } from '@/shared/lib/iso-date'
import { confirm } from '@/shared/ui/confirm-dialog'
import { SelectModal, type SelectOption } from '@/shared/ui/select-modal/select-modal'
import { notify } from '@/shared/ui/toast'

import * as S from '../styles'
import * as NetStyles from './detail-network.styles'
import { listEventContextLinks } from '@/shared/api/event-context-links'
import { getEventOverview } from '@/shared/api/event-overview'

import { type EventDetail, eventKeys } from '../use-event-detail'
import { eventRelationKeys, useEventRelations } from '../use-event-relations'
import { ChildrenBlock } from './children-block'
import { parseDateTokens } from './collection-development.lib'
import {
  compareEventStart,
  crossPatchErrorMessage,
  fetchEventCommentCountSafe,
  focusNextRemovalTarget,
} from './detail-network.lib'
import { KeywordsBlock } from './keywords-block'
import { NetworkZone, ZoneTail } from './network-zone'
import {
  CollapsedActorChipBtn,
  CollapsedActorSlot,
  HeaderControlBtn,
} from './actors/actors.styles'
import { EventRelationMindmap } from '../../mindmap/event-relation-mindmap'
import { EventTabEmptyState } from './event-tab-empty-state'
import { RelatedHelp } from './related-help'
import { sectionKindOf } from './narrative-sections.lib'
import { keywordSuggestions } from './related-suggestions.lib'
import { ParentBlock } from './parent-block'
import { RelatedBlock } from './related-block'
import type { CausalCreatePreset } from './related-causal-ai-panel'
import { useLinkCandidatePicker } from './use-link-candidate-picker'

/**
 * '새 하위 사건 만들기' 등록 모달 — lazy 마운트. 등록 폼 청크(gzip 약 19KB)는
 * 버튼을 누르는 소수만 필요하므로 상세 초기 번들에 얹지 않는다(등록 모달 자체의
 * lazy 본문 정책과 동일한 근거).
 */
const LazyEventRegisterModal = lazy(() =>
  import('@/widgets/event-form/ui/event-register-modal').then((module) => ({
    default: module.EventRegisterModal,
  })),
)

interface DetailNetworkProps {
  readOnly?: boolean
  /** 연관 탭 전체에 아직 연결된 데이터가 없을 때 — 단일 빈 상태 화면을 세운다 */
  fullTabEmpty?: boolean
  onOpenLinksWorkspace?: () => void
  /** 조약이 아직 없을 때 '+ 조약' 칩 — 페이지 아래 '더 채울 수 있는 것'과 두 곳에 나뉘어 있던 추가 자리를 이 줄로 모은다 */
  onAddTreaty?: () => void
  /** 배경 맥락(지형·법령·기후·자원)이 비었을 때 하단 통합 디렉터리에서 바로 열기 */
  onAddContextLink?: () => void
  contextLinksOpened?: boolean
  event: EventDetail
  /** opts.savedLabel — 저장 토스트 문구 교체(대상명을 박아야 하는 patch용) */
  onPatch: (patch: UpdateEventDto, opts?: { savedLabel?: string }) => void
  /** 단일 사건의 '하위 사건으로 나누기' — 단일은 하위를 두지 않으므로 하위 블록 대신 이 진입점을 단다 */
  onRequestSplit?: () => void
  /** 묶음 사건의 하위 사건 목록 정본인 '개요 › 전개'로 이동 */
  onJumpToDevelopment?: () => void
}

/**
 * 사건 기간 → 하위 모으기 후보 창(가운데 연도 ± 반폭 + 여유 5년). 서버 창 상한은 500년.
 * 시작이 없으면 null(최근 수정순 그대로).
 */
function periodNear(event: EventDetail): { year: number; window: number } | null {
  const start = parseDateTokens(event.startDate)
  if (!start) return null
  const end = parseDateTokens(event.endDate) ?? start
  const half = Math.ceil(Math.abs(end.year - start.year) / 2)
  return { year: Math.round((start.year + end.year) / 2), window: Math.min(half + 5, 500) }
}

/** 승격 픽커의 '모든 상위 해제' 탈출구 옵션 값 — 사건 id와 충돌하지 않는 sentinel. */
const PROMOTE_CLEAR_ALL_VALUE = '__clear-all-parents__'

/**
 * 사건의 계층·횡적 네트워크 — 상위 사건 + 하위 사건 + 키워드.
 *
 * 상위는 지정/변경/해제하는 단일 링크 행. 하위는 시간 순으로 정렬된 카드 그리드로,
 * 각 카드 클릭 시 해당 사건 상세로(카드 상한 초과분은 '더 보기'로 펼침).
 * 키워드는 inline chip — 칩의 ✕로 제거, "+" 인풋으로 추가. 별도 폼 X.
 *
 * 표시 지면은 parent-block/children-block/keywords-block으로 분할 — 이 컨테이너는
 * 블록을 가로지르는 상태(선택모달 4종·검색 파이프라인·confirm 연쇄 patch 조립)만 가진다.
 */
type NetworkBlock = 'parent' | 'children' | 'related' | 'keywords'

/** 연관 섹션의 블록 — 배열 순서가 화면 순서이고 '연결 추가' 칩 순서다 */
const NETWORK_BLOCKS: ReadonlyArray<{ id: NetworkBlock; label: string; hint: string }> = [
  { id: 'parent', label: '상위 사건', hint: '이 사건을 품는 더 큰 사건(묶음)' },
  { id: 'children', label: '하위 사건', hint: '이 사건 안에서 일어난 작은 사건' },
  { id: 'related', label: '관련 사건', hint: '묶음과 별개로 원인·결과로 이어진 다른 사건(직접 계기·배경·대응)' },
  { id: 'keywords', label: '키워드', hint: '이 사건을 찾고 묶는 낱말' },
]

/**
 * BC·고대 구조화 시작 — 응답에는 있지만 EventDetail·HistoricalEvent 타입엔 선언이 없다(startDate가 null인 사건의 진실).
 * 관련 사건 모달의 같은 시기·방향 추정이 BC 사건에서도 서게 넓혀 읽는다.
 */
const structuredStart = (node: object) => node as { startEra?: string | null; startYear?: number | null }

/** v2 — 기본이 '묶음은 펼침'→'접힘'으로 바뀌어 예전 기억을 버린다 */
const MAP_STORAGE_KEY = 'event-relation-map:v2'

export function DetailNetwork({
  readOnly = false,
  fullTabEmpty = false,
  onOpenLinksWorkspace,
  event,
  onPatch,
  onRequestSplit,
  onJumpToDevelopment,
  onAddTreaty,
  onAddContextLink,
  contextLinksOpened = false,
}: DetailNetworkProps) {
  /** 단일 사건은 하위를 가질 수 없다(서버 강제) — 하위 블록·모으기·새로 만들기를 내지 않는다 */
  const isCollection = event.kind === 'COLLECTION'
  const queryClient = useQueryClient()
  // 섹션 부제의 '관련 N' — RelatedBlock과 같은 캐시를 읽는다(추가 요청 없음)
  const relatedQuery = useEventRelations(event.id)
  const contextLinksQuery = useQuery({
    queryKey: ['events', 'context-links', event.id],
    queryFn: () => listEventContextLinks(event.id),
    staleTime: 30_000,
  })
  /*
   * 묶음 — 아래 사건들끼리의 관계 수(조망 응답, 전개·조망과 같은 캐시). 지도는 이 수가 있을 때만 의미가 있고,
   * 탭 머리 '연관 4'(하위 수)만으론 지도에 그려진 아래 연결 43개가 보이지 않았다.
   */
  const { data: overview } = useQuery({
    queryKey: eventKeys.overview(event.id),
    queryFn: () => getEventOverview(event.id),
    enabled: event.kind === 'COLLECTION',
    staleTime: 30_000,
  })
  const descendantRelationCount = overview?.relations?.length ?? 0
  /** 지도·목록이 함께 가리키는 사건 — 목록 줄에 올리면 지도 마디가, 지도 마디에 올리면 목록 줄이 진해진다 */
  const [hotEventId, setHotEventId] = useState<string | null>(null)
  /**
   * 연결 지도 펼침 — 단일 사건은 아래 인과 흐름과 똑같은 내용을 빈 캔버스에 한 번 더 그려 3중 중복이 되므로
   * 기본은 접어 두고 사용자가 '관계망 지도 보기'를 눌렀을 때만 펼친다. 묶음 사건(하위 연결 전체 조망)만 데스크톱 기본 펼침.
   */
  const [mapShown, setMapShownState] = useState(() => {
    try {
      const saved = window.localStorage.getItem(MAP_STORAGE_KEY)
      if (saved) return saved === 'shown'
    } catch {
      /* 저장소가 막혀도 아래 기본값으로 */
    }
    /* 기본은 접힘 — 묶음도. 지도는 하위 사건끼리의 연결이라 이 사건의 원인·결과보다 뒤 */
    return false
  })
  const setMapShown = (next: boolean) => {
    setMapShownState(next)
    try {
      window.localStorage.setItem(MAP_STORAGE_KEY, next ? 'shown' : 'hidden')
    } catch {
      /* 저장소가 막혀도 이번 화면은 바뀐다 */
    }
  }

  /* '새 하위 사건 만들기' — 기존 사건 연결(SelectModal)이 아니라 등록 모달을
   * initialParent={현재 사건}으로 열어, 고아 생성→상세 이동→수동 연결 3단계를
   * 등록 1단계로 줄인다. */
  const [createChildOpen, setCreateChildOpen] = useState(false)
  const [createRelatedOpen, setCreateRelatedOpen] = useState(false)
  /** AI 미등록 제안으로 연 등록 창 — 제목·연도·관계 프리필. null이면 기본('계기가 된 사건') */
  const [createRelatedPreset, setCreateRelatedPreset] = useState<CausalCreatePreset | null>(null)
  const openCreateRelated = (preset?: CausalCreatePreset) => {
    setCreateRelatedPreset(preset ?? null)
    setCreateRelatedOpen(true)
  }
  const [relatedPickerSeq, setRelatedPickerSeq] = useState(0)
  /* 관련 사건 보기 방식 — 블록 안 줄이 아니라 구역 머리 아이콘 둘로 */
  const [relatedViewMode, setRelatedViewMode] = useState<'board' | 'list'>('board')
  const childAddBtnRef = useRef<HTMLButtonElement | null>(null)

  /**
   * 뒤로가기 미저장 보호 — 브라우저 뒤로가기는 이 모달을 우회 언마운트해 작성분을
   * 조용히 소실시킨다. 카탈로그 호스트(useEventRegisterModalUrl)의 useBlocker 규약을
   * 이 모달 하나에만 최소로 이식한다: 모달 열림 ∧ dirty일 때만 라우터 이동을 막고
   * 표준 confirm으로 진행/취소를 받는다. 모달 자체의 닫기(X·취소·Esc)는 이미 확인을
   * 받은 뒤 dirty를 내리고 오므로 여기서 두 번 묻지 않는다.
   */
  const createChildDirtyRef = useRef(false)
  const handleCreateChildDirtyChange = useCallback((isDirty: boolean) => {
    createChildDirtyRef.current = isDirty
  }, [])
  useEffect(() => {
    // 닫힘(정상 닫기·저장 완료) 후에는 dirty를 반드시 내린다 — 남으면 이후의
    // 아무 이동이나 계속 막힌다(호스트 훅과 동일한 방어).
    if (!createChildOpen && !createRelatedOpen) createChildDirtyRef.current = false
  }, [createChildOpen, createRelatedOpen])
  const createChildBlocker = useBlocker(
    () => (createChildOpen || createRelatedOpen) && createChildDirtyRef.current,
  )
  // blocked 진입당 confirm 1회만 — 비동기 confirm 대기 중 리렌더로 다이얼로그 중복 방지.
  const createChildPromptingRef = useRef(false)
  useEffect(() => {
    if (createChildBlocker.state !== 'blocked') {
      createChildPromptingRef.current = false
      return
    }
    if (createChildPromptingRef.current) return
    createChildPromptingRef.current = true
    confirm({
      title: '확인',
      message: '저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?',
    }).then((confirmed) => {
      if (confirmed) {
        createChildDirtyRef.current = false
        createChildBlocker.proceed()
      } else {
        createChildBlocker.reset()
      }
    })
  }, [createChildBlocker])

  /**
   * 새 하위 사건 저장 성공 — 폼 본체가 목록(lists/count) 무효화와 새 사건 상세 시딩을
   * 이미 끝낸 뒤 불린다. 여기서는 부모(현재 사건) 상세를 무효화해 하위 그리드에 즉시
   * 반영한다(계층 patch mutation의 detailKey + eventKeys.lists() 무효화 패턴 복제).
   */
  const handleChildCreated = () => {
    queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
    queryClient.invalidateQueries({ queryKey: eventKeys.lists() })
  }
  const handleRelatedCreated = () => {
    queryClient.invalidateQueries({ queryKey: eventRelationKeys.all })
    queryClient.invalidateQueries({ queryKey: ['events', 'overview'] })
    queryClient.invalidateQueries({ queryKey: ['events', 'relation-graph'] })
    queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
    queryClient.invalidateQueries({ queryKey: eventKeys.lists() })
  }
  const children = useMemo(
    () =>
      (event.childEvents ?? [])
        .slice()
        .sort((first, second) =>
          compareEventStart(first.startDate, second.startDate),
        ),
    [event.childEvents],
  )
  const keywords = (event.keywords ?? []).filter(
    (keyword): keyword is string =>
      typeof keyword === 'string' && keyword.trim().length > 0,
  )

  /* 상위·하위·추가 상위 사건 연결 모달 열림 상태 — 검색 파이프라인(useLinkCandidatePicker)의
   * enabled·디바운스 리셋 키와 SelectModal 렌더가 함께 쓰므로 컨테이너 소유. */
  const [parentModalOpen, setParentModalOpen] = useState(false)
  const [childModalOpen, setChildModalOpen] = useState(false)
  const [extrasModalOpen, setExtrasModalOpen] = useState(false)
  // 상위 해제 시 승격 대상 선택 픽커 — 추가 상위 2개 이상일 때만 열림(검색 미사용).
  const [promotePickerOpen, setPromotePickerOpen] = useState(false)

  const childIds = useMemo(
    () => children.map((child) => child.id),
    [children],
  )
  // confirm 대기 등 비동기 구간에서 클로저의 stale childIds로 patch를 만들면
  // 직전에 추가된 연결이 소리 없이 풀린다 — patch 시점엔 항상 최신 목록을 참조.
  const childIdsRef = useRef(childIds)
  useEffect(() => {
    childIdsRef.current = childIds
  }, [childIds])

  /**
   * ── 하위 사건 '모으기' 스테이징 (docs/event-root-designation-review.md 배치2) ──
   *
   * 예전엔 체크 한 번마다 ⑴ 최대 3연속 confirm ⑵ 전체목록 PUT 왕복이 돌았다. 흩어진
   * 사건 5건을 한 앵커 아래로 모으려면 왕복 5회 + confirm 최대 15회다. 실제로 그래서
   * 트리가 안 만들어지고 있었다(1914~18 생존 루트 6건 중 5건이 미연결 — 검토 근인 3).
   *
   * 모달이 열려 있는 동안 선택은 **로컬에만 쌓이고**, 확정 시 한 번의 confirm + 한 번의
   * PUT으로 나간다. 서버 계약이 이미 `childEventIds` 전체목록 규약이라 API 변경이 0이고,
   * 트랜잭션이라 부분 성공이 없다(전부 반영 아니면 전부 미반영).
   *
   * null = 스테이징 안 함(모달 닫힘). 열릴 때 현재 목록으로 시드한다.
   */
  const [pendingChildIds, setPendingChildIds] = useState<string[] | null>(null)
  const stagedChildIds = pendingChildIds ?? childIds
  const stagedAdded = useMemo(
    () => stagedChildIds.filter((id) => !childIds.includes(id)),
    [stagedChildIds, childIds],
  )
  const stagedRemoved = useMemo(
    () => childIds.filter((id) => !stagedChildIds.includes(id)),
    [stagedChildIds, childIds],
  )
  const stagedDirty = stagedAdded.length > 0 || stagedRemoved.length > 0

  /* 추가 상위(EventParentLink) — 주 상위 외 다중 상위. 서버가 소프트삭제 부모를
   * 걸러 연결 오래된 순으로 내려준다(칩 순서 = 해제 시 승격 기본 제안 순서). */
  const extraParents = useMemo(
    () => event.extraParents ?? [],
    [event.extraParents],
  )
  const extraIds = useMemo(
    () => extraParents.map((extra) => extra.id),
    [extraParents],
  )
  // childIdsRef와 동일한 stale-캡처 방지 미러 — confirm 등 await 구간을 거친 patch
  // 조립(승격·해제 플로우)이 항상 최신 목록을 참조하도록 선제 배선.
  const extraIdsRef = useRef(extraIds)
  useEffect(() => {
    extraIdsRef.current = extraIds
  }, [extraIds])

  /* 추가 하위(역방향 엣지) id 집합 — childIds와 대칭. 상위/추가 상위 후보에서 걸러
   * 직계 2-cycle(선택 즉시 서버 409 스냅백)을 선차단한다. */
  const extraChildIds = useMemo(
    () => (event.extraChildren ?? []).map((extraChild) => extraChild.id),
    [event.extraChildren],
  )

  /* 링크 후보 검색 파이프라인 — SelectModal 3종(상위/하위/추가 상위)이 공유. */
  const {
    candidates,
    eventsLoading,
    eventsError,
    searchPending,
    refetchCandidates,
    setSearchTerm,
    parentOptions,
    childOptions,
    extrasOptions,
    truncationHint,
  } = useLinkCandidatePicker({
    eventId: event.id,
    parentEventId: event.parentEventId,
    childIds,
    extraIds,
    extraChildIds,
    parentModalOpen,
    childModalOpen,
    extrasModalOpen,
    childNear: periodNear(event),
  })

  // 크로스 사건 mutation 진행 가드 — confirm 연쇄·PUT 왕복 동안 재클릭 차단.
  const crossLinkPendingRef = useRef(false)

  /* [PD4-NOTICE] 댓글 은닉 전이 고지 진행 가드 — 댓글 수 조회 + confirm 대기 동안
   * 재클릭이 고지·patch를 중복 발사하지 않게 차단(모달은 한 번에 하나만 열리므로
   * setParent·toggleChild가 하나를 공유해도 충돌 없음). */
  const commentNoticePendingRef = useRef(false)

  /**
   * 제3선택 — 후보의 기존 상위 P를 유지한 채 이 사건을 후보의 '추가 상위'로 연결.
   * *대상 사건* 스코프의 크로스 mutation이라 onPatch(자기 사건 채널) 대신 updateEvent를
   * 직접 호출한다. 후보의 주 상위 P가 살아 있는 분기라 INV-2(추가 상위는 주 상위 전제)는
   * 자동 성립. 대상 사건 스코프라 undo 미탑재(V7-1) — 성공 토스트만. 실패(순환 409 등)는
   * use-event-mutation과 동일한 본문 message 추출로 안내.
   */
  const linkThisAsExtraParentOf = async (candidate: EventLinkCandidate) => {
    if (crossLinkPendingRef.current) return
    crossLinkPendingRef.current = true
    try {
      await updateEvent(candidate.id, {
        extraParentEventIds: [
          ...(candidate.extraParents ?? []).map((extra) => extra.id),
          event.id,
        ],
      } as UpdateEventDto)
      /* 수동 무효화 — use-event-mutation의 계층 무효화 블록 미러(자기 자신 제외
       * predicate) + 목록 + 자기 상세(이 사건의 '추가 하위' 행 갱신). */
      queryClient.invalidateQueries({
        queryKey: eventKeys.detailAll(),
        predicate: (query) => query.queryKey[1] !== event.id,
      })
      queryClient.invalidateQueries({ queryKey: eventKeys.lists() })
      queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
      notify.success(`'${candidate.title}'을(를) 추가 하위로 연결했습니다`)
    } catch (error) {
      notify.error(`추가 상위 연결 실패: ${crossPatchErrorMessage(error)}`)
    } finally {
      crossLinkPendingRef.current = false
    }
  }

  /**
   * 모달 닫기 — 스테이징을 버린다. 고른 것이 있으면 한 번 확인한다(무성 유실 방지).
   * 확인 없이 버리면 5건을 고른 뒤 Esc 한 번에 전부 사라진다.
   */
  const closeChildModal = async () => {
    if (stagedDirty) {
      const discard = await confirm({
        title: '선택 취소',
        message: `고른 ${stagedAdded.length + stagedRemoved.length}건이 저장되지 않았습니다. 그대로 닫을까요?`,
        confirmLabel: '닫기',
      })
      if (!discard) return
    }
    setPendingChildIds(null)
    setChildModalOpen(false)
    setSearchTerm('')
  }

  /**
   * 하위 픽커의 체크 토글 — **로컬 스테이징만.** 서버 왕복도 confirm도 없다.
   * 확인·커밋은 `commitStagedChildren`이 한 번에 처리한다.
   */
  const toggleStagedChild = (childId: string) => {
    setPendingChildIds((previous) => {
      const base = previous ?? childIdsRef.current
      return base.includes(childId)
        ? base.filter((id) => id !== childId)
        : [...base, childId]
    })
  }

  /**
   * 스테이징된 선택을 **한 번의 confirm + 한 번의 PUT**으로 확정.
   *
   * 확인 문구는 세 사실을 한 다이얼로그에 모은다(예전엔 항목마다 최대 3연속 confirm):
   *  ⑴ 몇 건을 편입하는가  ⑵ 그중 몇 건이 다른 상위에서 옮겨오는가
   *  ⑶ 댓글이 몇 개 숨겨지는가(루트였던 사건을 하위로 붙이면 서버 댓글 게이트에 걸린다)
   *
   * 예외 하나 — 옮겨올 대상이 **정확히 1건**이면 기존 연쇄 confirm을 그대로 쓴다.
   * '이동 거절 → 기존 상위 유지한 채 추가 상위로 연결'이라는 제3선택이 거기에만 있고,
   * 여러 건을 한꺼번에 처리할 땐 그 분기를 물어볼 자리가 없기 때문이다(기능 유실 방지).
   */
  const commitStagedChildren = async () => {
    if (!stagedDirty) {
      setChildModalOpen(false)
      setSearchTerm('')
      return
    }
    const addedCandidates = stagedAdded.map(
      (id) => candidates.find((item) => item.id === id) ?? null,
    )
    const movers = addedCandidates.filter(
      (candidate): candidate is NonNullable<typeof candidate> =>
        Boolean(candidate?.parentEventId) &&
        candidate?.parentEventId !== event.id,
    )

    // 단건 이동 — 제3선택(추가 상위로 연결)이 살아 있는 기존 연쇄 흐름으로 위임.
    if (movers.length === 1 && stagedAdded.length === 1 && stagedRemoved.length === 0) {
      const only = movers[0]
      const moveConfirmed = await confirm({
        title: '하위 사건 이동',
        message: `'${only.title}'은(는) 현재 '${
          only.parentEventTitle ?? '다른 사건'
        }'의 하위 사건입니다. 그 연결을 끊고 이 사건의 하위로 옮길까요?\n(취소하면 기존 상위를 유지한 채 연결하는 선택지를 이어서 묻습니다.)`,
        confirmLabel: '이동',
      })
      if (!moveConfirmed) {
        const keepBoth = await confirm({
          title: '추가 상위로 연결',
          message: `'${
            only.parentEventTitle ?? '다른 사건'
          }' 상위를 유지한 채 이 사건에도 연결할까요?`,
          confirmLabel: '추가 상위로 연결',
        })
        if (keepBoth) await linkThisAsExtraParentOf(only)
        setPendingChildIds(null)
        setChildModalOpen(false)
        setSearchTerm('')
        return
      }
    }

    /* [PD4-NOTICE] 루트였던 사건을 하위로 붙이면 서버 댓글 게이트('살아있는 주 상위 없음'만
     * 댓글 대상)에 걸려 그 사건 댓글이 read까지 404로 숨는다(데이터 보존 · 상위 해제 시 복원).
     * 편입 대상 중 루트인 것들의 댓글 수만 합산해 한 줄로 고지한다. */
    const rootAdded = addedCandidates.filter(
      (candidate): candidate is NonNullable<typeof candidate> =>
        Boolean(candidate) && !candidate?.parentEventId,
    )
    let hiddenCommentCount = 0
    if (rootAdded.length > 0) {
      const counts = await Promise.all(
        rootAdded.map((candidate) => fetchEventCommentCountSafe(candidate.id)),
      )
      hiddenCommentCount = counts.reduce((sum, count) => sum + count, 0)
    }

    const lines: string[] = []
    if (stagedAdded.length > 0) {
      lines.push(`${stagedAdded.length}건을 '${event.title}'의 하위로 편입합니다.`)
    }
    if (stagedRemoved.length > 0) {
      lines.push(`${stagedRemoved.length}건의 하위 연결을 해제합니다.`)
    }
    if (movers.length > 0) {
      lines.push(`· 그중 ${movers.length}건은 다른 상위에서 옮겨옵니다`)
    }
    if (hiddenCommentCount > 0) {
      lines.push(
        `· 편입된 사건의 댓글 ${hiddenCommentCount}개가 숨겨집니다(상위 해제 시 복원)`,
      )
    }
    const confirmed = await confirm({
      title: '하위 사건 편입',
      message: lines.join('\n'),
      confirmLabel:
        stagedAdded.length > 0 ? `${stagedAdded.length}건 편입` : '해제',
    })
    if (!confirmed) return

    /**
     * 커밋은 **스테이징 결과가 아니라 최신 목록에 델타를 다시 적용**해 만든다.
     * 모달이 열려 있는 동안 다른 경로(승격·해제)가 childEventIds를 바꿨을 수 있는데,
     * 스테이징 배열을 그대로 보내면 그 변경을 조용히 되돌린다(lost update).
     * ⚠️ 그래도 서버 쪽 동시 편집까지 막지는 못한다 — 전체목록 PUT 규약의 한계.
     */
    const latest = childIdsRef.current
    const next = [
      ...latest.filter((id) => !stagedRemoved.includes(id)),
      ...stagedAdded.filter((id) => !latest.includes(id)),
    ]
    onPatch(
      { childEventIds: next },
      {
        savedLabel:
          stagedAdded.length > 0
            ? `${stagedAdded.length}건을 '${event.title}' 하위로 편입`
            : `하위 연결 ${stagedRemoved.length}건 해제`,
      },
    )
    setPendingChildIds(null)
    setChildModalOpen(false)
    setSearchTerm('')
  }

  /* 추가 상위 칩 제거 버튼 포커스 이양용 ref — 렌더는 ParentBlock, 이양 로직
   * (removeExtraParent)은 컨테이너라 여기서 소유해 내려보낸다. */
  const extraRemoveRefs = useRef(new Map<string, HTMLButtonElement>())
  const extrasAddRef = useRef<HTMLButtonElement | null>(null)

  /**
   * 상위 사건 지정/변경/해제. 해제는 null을 명시 전송해야 FK가 비워진다.
   *
   * [PD4-NOTICE] 이 사건이 실질 루트(생존 parentEvent 없음 — 유령 주 상위 포함)일 때
   * 상위를 *지정*하면 서버 댓글 게이트('살아있는 주 상위 없음'만 댓글 대상)에 의해
   * 이 사건 댓글이 read까지 404로 숨는다(데이터 보존·상위 해제 시 복원). 전이 직전에
   * 댓글 수를 조회해 1개 이상이면 confirm — 확인 시에만 patch, 0개면 무고지 현행 흐름.
   * 이미 하위인 상태의 상위 '변경'은 전이가 없어(이미 숨음) 고지하지 않는다.
   */
  const setParent = async (parentId: string | null) => {
    if (parentId && !event.parentEvent) {
      if (commentNoticePendingRef.current) return
      commentNoticePendingRef.current = true
      try {
        const commentCount = await fetchEventCommentCountSafe(event.id)
        if (commentCount > 0) {
          const proceed = await confirm({
            title: '상위 사건 지정',
            message: `이 사건에 달린 댓글 ${commentCount}개가 상위 지정 동안 숨겨집니다.\n상위를 해제하면 다시 표시됩니다. 계속할까요?`,
            confirmLabel: '지정',
          })
          // 거절 시 무동작 — 모달은 열어 둔다(다른 후보 선택·닫기 선택권 유지).
          if (!proceed) return
        }
      } finally {
        commentNoticePendingRef.current = false
      }
    }
    onPatch({ parentEventId: parentId } as UpdateEventDto)
    setParentModalOpen(false)
    setSearchTerm('')
  }

  const parentEvent = event.parentEvent

  /** 추가 상위 토글 — 엣지 추가는 아무것도 끊지 않으므로 confirm 없음(모달 유지). */
  const toggleExtraParent = (targetId: string) => {
    const latest = extraIdsRef.current
    const next = latest.includes(targetId)
      ? latest.filter((id) => id !== targetId)
      : [...latest, targetId]
    onPatch({ extraParentEventIds: next } as UpdateEventDto)
  }

  const removeExtraParent = (targetId: string) => {
    focusNextRemovalTarget(
      extraRemoveRefs.current,
      extraIdsRef.current,
      targetId,
      extrasAddRef.current,
    )
    onPatch({
      extraParentEventIds: extraIdsRef.current.filter((id) => id !== targetId),
    } as UpdateEventDto)
  }

  /**
   * 대표로 승격 — 주↔부를 한 patch로 swap(서버 불변식 한 번에 통과·undo 원자 복원).
   * 강등되는 직전 주 상위는 *생존 객체*(parentEvent)가 있을 때만 extras로 편입 —
   * 유령(소프트삭제) 주 상위면 자연 탈락해 FK만 교체된다(스칼라 기준 조립 금지).
   */
  const promoteExtraParent = (targetId: string) => {
    const remaining = extraIdsRef.current.filter((id) => id !== targetId)
    const demoted = parentEvent ? [parentEvent.id] : []
    onPatch({
      parentEventId: targetId,
      extraParentEventIds: [...demoted, ...remaining],
    } as UpdateEventDto)
  }

  /** 주+추가 상위 일괄 해제 — danger confirm 경유 후 원자 patch(서버 clearAll). */
  const confirmClearAllParents = async () => {
    const snapshot = extraIdsRef.current
    const clearAll = await confirm({
      title: '모든 상위 해제',
      message: `현재 상위와 추가 상위 ${snapshot.length}개 연결을 모두 해제할까요?`,
      confirmLabel: '모두 해제',
      danger: true,
    })
    if (!clearAll) return
    // 해제는 런타임에 parentEventId:null 명시 전송(DTO 타입은 string이라 캐스트 —
    // setParent와 동일 사유). extras []와 한 patch = 서버 clearAll 원자 처리.
    onPatch({
      parentEventId: null,
      extraParentEventIds: [],
    } as unknown as UpdateEventDto)
  }

  /* 승격 픽커 옵션 — 첫 항목 = 연결 오래된 순(서버 정렬) 기본 제안. SelectOption엔
   * 위험 스타일이 없어 '모든 상위 해제'는 선택 후 danger confirm 경유로 위험 신호 유지. */
  const promoteOptions = useMemo<SelectOption[]>(
    () => [
      ...extraParents.map((extra, index) => ({
        value: extra.id,
        label: extra.title || '(제목 동기화 중)',
        description:
          index === 0 ? '기본 제안 — 가장 오래된 연결' : undefined,
      })),
      {
        value: PROMOTE_CLEAR_ALL_VALUE,
        label: '모든 상위 해제',
        description: '승격 없이 현재 상위·추가 상위 연결을 모두 해제',
      },
    ],
    [extraParents],
  )

  /** 승격 픽커 선택 처리 — 원자 swap patch(칩 '승격'과 동일 형상) 또는 전체 해제. */
  const handlePromotePick = async (pickedId: string) => {
    setPromotePickerOpen(false)
    if (pickedId === PROMOTE_CLEAR_ALL_VALUE) {
      await confirmClearAllParents()
      return
    }
    // 픽커가 열려 있던 사이 목록이 변했을 수 있어 ref 최신값으로 patch 조립.
    const latest = extraIdsRef.current
    onPatch({
      parentEventId: pickedId,
      extraParentEventIds: latest.filter((id) => id !== pickedId),
    } as UpdateEventDto)
  }

  /**
   * 주 상위 해제 — 추가 상위가 있으면 서버가 409(INV-2)로 거부하므로 patch 발사 전
   * 가로채 처리 방식을 묻는다(낙관 깜빡임→409 스냅백 방지):
   *  - 추가 상위 2개 이상 — 승격 대상 선택 픽커(SelectModal, '모든 상위 해제' 탈출구 포함)
   *  - 추가 상위 1개 — 연쇄 confirm: ① 그 엣지 승격+해제 ② 거절 시 주+추가 일괄 해제
   *    원자 patch ③ 둘 다 거절 — 무동작.
   */
  const releaseParent = async () => {
    const snapshot = extraIdsRef.current
    if (snapshot.length === 0) {
      // 해제(null)는 댓글 은닉 전이가 아니라 고지 없이 즉시 통과한다.
      await setParent(null)
      return
    }
    if (snapshot.length >= 2) {
      setPromotePickerOpen(true)
      return
    }
    const firstExtra =
      extraParents.find((extra) => extra.id === snapshot[0]) ?? null
    const promote = await confirm({
      title: '상위 사건 해제',
      message: `추가 상위 ${snapshot.length}개가 함께 연결되어 있습니다.\n'${
        firstExtra?.title ?? '첫 번째 추가 상위'
      }'을(를) 새 대표 상위로 승격하고 현재 상위를 해제할까요?`,
      confirmLabel: '승격하고 해제',
    })
    // confirm 대기 사이 목록이 변했을 수 있어 ref 최신값으로 patch 조립.
    if (promote) {
      const latest = extraIdsRef.current
      if (latest.length === 0) {
        await setParent(null)
        return
      }
      onPatch({
        parentEventId: latest[0],
        extraParentEventIds: latest.slice(1),
      } as UpdateEventDto)
      return
    }
    await confirmClearAllParents()
  }

  /* 섹션 부제 — 상위(있으면)·자식·키워드를 요약. 과거엔 자식·키워드만 세어, 상위만 있고
   * 자식·키워드가 없는 사건은 부제가 통째 사라졌다(관계 신호 은닉). 다중 상위는
   * '상위 1+N', 주 상위 부재/유령 + 추가 상위 잔존은 '상위 0+N'으로 상태를 드러낸다. */
  const relatedCount = relatedQuery.data?.length ?? 0

  /*
   * 같은 키워드의 사건 — 관련 사건으로 이을 후보. 키워드가 둘 이상일 때만 사건 전부(하위 포함)를 받는다.
   * 상위·하위·형제·이미 이은 관련 사건은 뺀다(이미 이어져 있다).
   */
  const suggestionsWanted = keywords.length >= 2
  const { events: allEvents } = useEvents({ autoLoadAll: true, includeSubEvents: true, enabled: suggestionsWanted })
  const suggestions = useMemo(() => {
    if (!suggestionsWanted || allEvents.length === 0) return []
    const linked = new Set<string>([
      ...(event.parentEventId ? [event.parentEventId] : []),
      ...extraParents.map((parent) => parent.id),
      ...children.map((child) => child.id),
      ...(event.extraChildren ?? []).map((child) => child.id),
      ...(relatedQuery.data ?? []).map((relation) => relation.event.id),
      ...(event.parentEventId
        ? allEvents.filter((other) => other.parentEventId === event.parentEventId).map((other) => other.id)
        : []),
    ])
    return keywordSuggestions(
      { id: event.id, title: event.title, keywords },
      allEvents.map((other) => ({
        id: other.id,
        title: other.title,
        keywords: other.keywords ?? [],
        parentEventId: other.parentEventId ?? null,
        startDate: other.startDate ?? null,
        startDatePrecision: other.startDatePrecision ?? null,
        startEra: structuredStart(other).startEra ?? null,
        startYear: structuredStart(other).startYear ?? null,
      })),
      linked,
    )
  }, [suggestionsWanted, allEvents, event, extraParents, children, relatedQuery.data, keywords])
  /** 상위·하위로 이미 이어진 사건 — 관련 사건 연결 모달 후보에서 뺀다(같은 쌍을 두 갈래로 잇지 않게) */
  const hierarchyIds = useMemo(
    () =>
      new Set<string>([
        ...(event.parentEventId ? [event.parentEventId] : []),
        ...extraParents.map((parent) => parent.id),
        ...children.map((child) => child.id),
        ...(event.extraChildren ?? []).map((child) => child.id),
      ]),
    [event.parentEventId, extraParents, children, event.extraChildren],
  )
  /** 전개 단락 수 — 나눌 단락이 둘 이상일 때만 연관 탭에 '하위 사건으로 나누기'를 세운다 */
  const narrativeCount = (event.eventSections ?? []).filter(
    (section) => sectionKindOf(section.sectionType) === 'narrative',
  ).length

  /**
   * 블록 접기 — 내용 있는 블록만 그리고, 빈 블록은 아래 '연결 추가' 칩 한 줄로 모은다.
   * 예전엔 키워드만 있는 사건(한국전쟁: 키워드 58)도 '상위 사건 지정·최상위로 지정·추가 상위·
   * 하위 사건 추가·새 하위 만들기·관련 사건 연결' 빈 편집 블록 3개가 그대로 섰다.
   * 칩을 누르면 그 블록이 펼쳐지고(블록의 기존 지정·추가 버튼을 그대로 쓴다), 한 번 보인
   * 블록은 이 방문 동안 유지한다 — 마지막 키워드를 지운 순간 블록이 사라지지 않게.
   */
  const blockFilled: Record<NetworkBlock, boolean> = {
    parent:
      Boolean(parentEvent) ||
      extraParents.length > 0 ||
      Boolean(event.parentEventId),
    children: children.length > 0 || (event.extraChildren?.length ?? 0) > 0,
    related: relatedCount > 0 || suggestions.length > 0,
    keywords: keywords.length > 0,
  }
  const [shownBlocks, setShownBlocks] = useState<ReadonlySet<NetworkBlock>>(
    () => new Set(),
  )
  const filledKey = NETWORK_BLOCKS.map((block) =>
    blockFilled[block.id] ? '1' : '0',
  ).join('')
  useEffect(() => {
    setShownBlocks((prev) => {
      const missing = NETWORK_BLOCKS.filter(
        (block, index) => filledKey[index] === '1' && !prev.has(block.id),
      )
      if (missing.length === 0) return prev
      const next = new Set(prev)
      for (const block of missing) next.add(block.id)
      return next
    })
  }, [filledKey])
  /* 상위 소속·하위(묶음)·관련 사건은 빈 상태여도 바로 노출해 2단계 펼치기 클릭 없이 즉시 연결할 수 있게 한다 */
  const isBlockShown = (block: NetworkBlock) =>
    block === 'parent' ||
    block === 'related' ||
    (block === 'children' && isCollection) ||
    blockFilled[block] ||
    shownBlocks.has(block)
  const foldedBlocks = NETWORK_BLOCKS.filter(
    (block) => !isBlockShown(block.id) && (isCollection || block.id !== 'children'),
  )

  /*
   * 연결 지도는 관련 사건이 있을 때만 — 관계 0인 사건(발미)은 지도 330px에 '상위 — 이 사건' 두 마디뿐이라 바로 아래
   * 소속 칸과 같은 말이었다. 묶음은 아래 사건들끼리의 연결이 있으면.
   */
  const mapAvailable = relatedCount > 0 || (isCollection && descendantRelationCount > 0)
  const descendantContextCount = (overview?.descendants ?? []).reduce(
    (sum, node) => sum + (node.contextLinks?.length ?? 0),
    0,
  )
  const showContextLinkSlot =
    Boolean(onAddContextLink) &&
    !contextLinksOpened &&
    !contextLinksQuery.isError &&
    (contextLinksQuery.data?.length ?? 0) === 0 &&
    descendantContextCount === 0

  const showFullEmptyState = fullTabEmpty && !mapAvailable
  const hasParentLink = Boolean(parentEvent) || extraParents.length > 0
  const showParentSlot = !hasParentLink && !readOnly
  const showSplitSlot = !isCollection && Boolean(onRequestSplit) && narrativeCount >= 2 && !readOnly

  return (
    <NetworkSection id="network">
      {showFullEmptyState ? (
        <>
          <EventTabEmptyState
            domain={event.domain}
            Icon={FiGitMerge}
            ariaLabel="연관 사건·조약 빈 상태"
            title="아직 연결된 연관 사건 · 조약이 없습니다"
            description={
              readOnly
                ? '이 사건에 연결된 상위·하위·관련 사건이나 조약 기록이 없습니다.'
                : '원인·결과로 얽힌 다른 사건이나 상위 묶음 사건, 체결된 조약을 연결하면 이 사건을 역사적 흐름 속에서 입체적으로 읽을 수 있습니다.'
            }
            primaryAction={
              !readOnly
                ? {
                    label: '인과 · 관련 사건 연결',
                    Icon: FiPlus,
                    onClick: () => setRelatedPickerSeq((seq) => seq + 1),
                  }
                : undefined
            }
            secondaryAction={
              !readOnly
                ? isCollection
                  ? {
                      label: '하위 사건 모으기',
                      Icon: FiLayers,
                      onClick: () => setChildModalOpen(true),
                    }
                  : {
                      label: '상위 사건 지정',
                      Icon: FiLayers,
                      onClick: () => setParentModalOpen(true),
                    }
                : undefined
            }
            quietLinks={
              !readOnly
                ? [
                    ...(isCollection
                      ? [{ label: '새 하위 사건 등록', onClick: () => setCreateChildOpen(true) }]
                      : []),
                    ...(onAddTreaty ? [{ label: '조약 추가', onClick: onAddTreaty }] : []),
                    ...(onOpenLinksWorkspace
                      ? [{ label: '키워드 · 배경 맥락 추가', onClick: onOpenLinksWorkspace }]
                      : []),
                  ]
                : undefined
            }
            features={
              readOnly
                ? undefined
                : [
                    {
                      Icon: FiShuffle,
                      title: '원인 · 결과 인과 연결',
                      description: '이 사건을 촉발한 앞선 사건과 이 사건이 낳은 후속 사건을 방향과 사유로 잇습니다.',
                    },
                    {
                      Icon: FiLayers,
                      title: '상위 · 하위 계보 구조',
                      description: '전쟁·혁명 같은 큰 묶음 사건과 그 안의 세부 사건을 상하 계보로 연결합니다.',
                    },
                    {
                      Icon: FiFileText,
                      title: '체결 · 비준 · 파기 조약',
                      description: '사건의 계기나 결과로 맺어진 조약·협정을 연결해 조항과 서명국을 함께 봅니다.',
                    },
                    {
                      Icon: FiTag,
                      title: '주제 키워드 · 배경 맥락',
                      description: '검색용 키워드와 지형·법령·기후·자원 등 구조적 배경 맥락을 함께 묶습니다.',
                    },
                  ]
            }
          />
          <RelatedBlock
            modalOnly
            eventId={event.id}
            eventTitle={event.title}
            self={{
              startDate: event.startDate ?? null,
              startDatePrecision: event.startDatePrecision ?? null,
              startEra: structuredStart(event).startEra ?? null,
              startYear: structuredStart(event).startYear ?? null,
              parentEventId: event.parentEventId ?? null,
            }}
            hierarchyIds={hierarchyIds}
            suggestions={suggestions}
            onOpenCreateRelated={openCreateRelated}
            openPickerSeq={relatedPickerSeq}
          />
        </>
      ) : (
        <>

      {/* 소속이 있을 때만 줄을 세운다 — 비어 있으면 아래 '더 추가'의 '큰 사건' 칩 하나로 */}
      {hasParentLink && (
        <ParentBlock
          event={event}
          extraParents={extraParents}
          onOpenParentModal={() => setParentModalOpen(true)}
          onOpenExtrasModal={() => setExtrasModalOpen(true)}
          onReleaseParent={() => void releaseParent()}
          onPromoteExtraParent={promoteExtraParent}
          onRemoveExtraParent={removeExtraParent}
          onPatch={onPatch}
          extraRemoveRefs={extraRemoveRefs}
          extrasAddRef={extrasAddRef}
        />
      )}


      {/* 하위 사건 구역 — 읽기 모드에선 '전개 연표로 →' 안내 한 줄뿐이라 감춘다(모으기·등록은 편집 도구) */}
      {isCollection && !readOnly && (
      <NetworkZone
        kind="hierarchy"
        icon={<FiLayers />}
        title="하위 사건"
        titleId="network-zone-hierarchy"
        actions={
          isCollection && (children.length > 0 || (event.extraChildren?.length ?? 0) > 0) ? (
            <>
              <HeaderControlBtn
                ref={childAddBtnRef}
                type="button"
                onClick={() => setChildModalOpen(true)}
              >
                <FiPlus /> 모으기
              </HeaderControlBtn>
              <HeaderControlBtn
                type="button"
                onClick={() => setCreateChildOpen(true)}
              >
                <FiPlus /> 새로 등록
              </HeaderControlBtn>
            </>
          ) : undefined
        }
      >
      {/* 묶음 사건: 하위 사건 전체 목록·국면 편집은 '개요 › 전개'가 정본이므로 중복 나열하지 않고 한 줄 연결로 안내 */}
      {isCollection && isBlockShown('children') && (
        children.length > 0 && onJumpToDevelopment ? (
          <ChildHierarchyJumpBar>
            <span>
              <strong>{children.length + (event.extraChildren?.length ?? 0)}건</strong> · 개요의 전개 연표에서 순서대로 다뤄요
            </span>
            <ChildHierarchyJumpBtn type="button" onClick={onJumpToDevelopment}>
              전개 연표로 →
            </ChildHierarchyJumpBtn>
          </ChildHierarchyJumpBar>
        ) : (
          <ChildrenBlock
            childEvents={children}
            extraChildren={event.extraChildren ?? []}
            onPatch={onPatch}
            addButtonRef={childAddBtnRef}
            onOpenCreateChild={() => setCreateChildOpen(true)}
            onOpenGather={() => setChildModalOpen(true)}
          />
        )
      )}
      </NetworkZone>
      )}

      {/* 관련 사건 — 상위/하위가 아닌 별개 사건끼리의 연결(계기·배경·대응·같은 국면) */}
      {isBlockShown('related') && (
        <NetworkZone
          kind="related"
          icon={<FiShuffle />}
          title="인과 · 관련 사건"
          titleId="network-related-label"
          extra={<RelatedHelp />}
          actions={
            <>
              {relatedCount > 0 && relatedViewMode === 'list' && (
                <HeaderControlBtn
                  type="button"
                  onClick={() => setRelatedPickerSeq((seq) => seq + 1)}
                  aria-label="관련 사건 추가"
                  title="관련 사건 추가"
                >
                  <FiPlus />
                </HeaderControlBtn>
              )}
              {relatedCount > 0 && (
                <>
                  <HeaderControlBtn
                    type="button"
                    $active={relatedViewMode === 'board'}
                    aria-pressed={relatedViewMode === 'board'}
                    onClick={() => setRelatedViewMode('board')}
                    aria-label="흐름으로 보기"
                    title="흐름으로 — 원인 → 이 사건 → 결과 세 칸"
                  >
                    <LuWorkflow />
                  </HeaderControlBtn>
                  <HeaderControlBtn
                    type="button"
                    $active={relatedViewMode === 'list'}
                    aria-pressed={relatedViewMode === 'list'}
                    onClick={() => setRelatedViewMode('list')}
                    aria-label={`목록으로 보기 (${relatedCount})`}
                    title={`목록으로 보기 · 사유까지 (${relatedCount})`}
                  >
                    <LuList />
                  </HeaderControlBtn>
                </>
              )}
              {mapAvailable && !isCollection && (
                <HeaderControlBtn
                  type="button"
                  $active={mapShown}
                  aria-expanded={mapShown}
                  onClick={() => setMapShown(!mapShown)}
                  aria-label={mapShown ? '관계망 지도 접기' : '관계망 지도 보기'}
                  title={mapShown ? '관계망 지도 접기' : '관계망 지도 — 이 사건을 가운데 두고 이어진 사건을 그림으로'}
                >
                  <LuNetwork />
                </HeaderControlBtn>
              )}
            </>
          }
        >
        <RelatedBlock
          eventId={event.id}
          eventTitle={event.title}
          self={{
            startDate: event.startDate ?? null,
            startDatePrecision: event.startDatePrecision ?? null,
            startEra: structuredStart(event).startEra ?? null,
            startYear: structuredStart(event).startYear ?? null,
            parentEventId: event.parentEventId ?? null,
          }}
          hierarchyIds={hierarchyIds}
          suggestions={suggestions}
          onOpenCreateRelated={openCreateRelated}
          hotEventId={hotEventId}
          onHoverEvent={mapShown && mapAvailable ? setHotEventId : undefined}
          openPickerSeq={relatedPickerSeq}
          viewMode={relatedViewMode}
          onViewModeChange={setRelatedViewMode}
        />
        </NetworkZone>
      )}

      {/*
       * 연결 지도 — 이 사건의 원인·결과(위 인과 구역) 다음. 예전엔 맨 위에서 화면을 다 차지해, 이 사건 자체의 인과가
       * 맨 아래로 밀렸다. 묶음은 '하위 사건끼리 연결 N' 구역으로 접어 두고(기본 접힘) 눌러서 편다.
       */}
      {isCollection && mapAvailable && descendantRelationCount > 0 && (
        <NetworkZone
          kind="related"
          icon={<LuNetwork />}
          title={`하위 사건끼리 연결 ${descendantRelationCount}`}
          titleId="network-descendant-map-label"
          actions={
            <HeaderControlBtn
              type="button"
              $active={mapShown}
              aria-expanded={mapShown}
              onClick={() => setMapShown(!mapShown)}
              aria-label={mapShown ? '연결 지도 접기' : '연결 지도 펼치기'}
              title={mapShown ? '연결 지도 접기' : '연결 지도 펼치기'}
            >
              {mapShown ? <FiChevronUp /> : <FiChevronDown />}
            </HeaderControlBtn>
          }
        >
          {mapShown ? (
            <EventRelationMindmap eventId={event.id} isCollection hotId={hotEventId} onHover={setHotEventId} />
          ) : null}
        </NetworkZone>
      )}
      {!isCollection && mapShown && mapAvailable && (
        <EventRelationMindmap eventId={event.id} hotId={hotEventId} onHover={setHotEventId} />
      )}

      <ZoneTail>
      {isBlockShown('keywords') && (
        <KeywordsBlock keywords={keywords} onPatch={onPatch} />
      )}

      {(foldedBlocks.length > 0 || onAddTreaty || showContextLinkSlot || showParentSlot || showSplitSlot) && (
        <AdditionalLinksSection aria-label="연결 추가">
          <AdditionalLinksLabel>더 추가</AdditionalLinksLabel>
          <AdditionalLinksList>
            {showParentSlot && (
              <CollapsedActorSlot>
                <CollapsedActorChipBtn
                  type="button"
                  onClick={() => setParentModalOpen(true)}
                  title="‘제2차 세계대전 › 노르망디 상륙작전’처럼 이 사건이 더 큰 전쟁·혁명·연속 사건의 일부라면 소속 사건을 지정합니다"
                >
                  <FiPlus size={12} aria-hidden />
                  큰 사건
                </CollapsedActorChipBtn>
              </CollapsedActorSlot>
            )}
            {showSplitSlot && (
              <CollapsedActorSlot>
                <CollapsedActorChipBtn
                  type="button"
                  onClick={onRequestSplit}
                  title={`전개 단락 ${narrativeCount}개를 하위 사건으로 나눕니다 — 여러 국면으로 이뤄진 사건이라면 묶음 사건이 됩니다`}
                >
                  <FiLayers size={12} aria-hidden />
                  하위 사건으로 나누기
                </CollapsedActorChipBtn>
              </CollapsedActorSlot>
            )}
            {onAddTreaty && (
              <CollapsedActorSlot>
                <CollapsedActorChipBtn
                  type="button"
                  onClick={onAddTreaty}
                  title="이 사건에서 체결·비준·파기된 조약을 연결하거나 새로 만듭니다"
                >
                  <FiPlus size={12} aria-hidden />
                  조약
                </CollapsedActorChipBtn>
              </CollapsedActorSlot>
            )}
            {foldedBlocks.map((block) => (
              <CollapsedActorSlot key={block.id}>
                <CollapsedActorChipBtn
                  type="button"
                  onClick={() => setShownBlocks((prev) => new Set(prev).add(block.id))}
                  title={block.hint}
                >
                  <FiPlus size={12} aria-hidden />
                  {block.label}
                </CollapsedActorChipBtn>
              </CollapsedActorSlot>
            ))}
            {showContextLinkSlot && (
              <CollapsedActorSlot>
                <CollapsedActorChipBtn
                  type="button"
                  onClick={onAddContextLink}
                  title="이 사건에 작용한 지형·기반시설·법령·기후·자원·사회 현상을 연결합니다"
                >
                  <FiPlus size={12} aria-hidden />
                  배경 요인
                </CollapsedActorChipBtn>
              </CollapsedActorSlot>
            )}
          </AdditionalLinksList>
        </AdditionalLinksSection>
      )}
      </ZoneTail>
        </>
      )}

      <SelectModal
        isOpen={parentModalOpen}
        onClose={() => {
          setParentModalOpen(false)
          setSearchTerm('')
        }}
        title="상위 사건 지정"
        options={parentOptions}
        selectedValue={event.parentEventId ?? undefined}
        onSelect={(id) => void setParent(id)}
        searchable
        searchPlaceholder="사건명으로 검색 (하위 사건 포함)"
        isLoading={eventsLoading}
        isSearching={searchPending}
        hasError={eventsError}
        onRetry={() => void refetchCandidates()}
        onQueryChange={setSearchTerm}
        headerExtra={truncationHint}
      />
      {/* 하위 '모으기' — 선택은 로컬에 쌓이고, 헤더의 확정 버튼이 한 번에 커밋한다.
          닫기(X·Esc·배경)는 스테이징을 버린다 — dirty면 확인을 한 번 받는다. */}
      <SelectModal
        isOpen={childModalOpen}
        onClose={() => {
          void closeChildModal()
        }}
        title="하위 사건 모으기"
        options={childOptions}
        multiple
        selectedValues={stagedChildIds}
        onSelect={toggleStagedChild}
        searchable
        searchPlaceholder="사건명으로 검색 (하위 사건 포함)"
        isLoading={eventsLoading}
        isSearching={searchPending}
        hasError={eventsError}
        onRetry={() => void refetchCandidates()}
        onQueryChange={setSearchTerm}
        headerExtra={
          <NetStyles.StageBar>
            <NetStyles.HelperNote>
              {stagedDirty
                ? [
                    stagedAdded.length > 0 ? `편입 ${stagedAdded.length}건` : null,
                    stagedRemoved.length > 0
                      ? `해제 ${stagedRemoved.length}건`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : '연결할 사건을 골라 주세요 — 여러 건을 한 번에 모을 수 있습니다'}
            </NetStyles.HelperNote>
            <NetStyles.StageCommitBtn
              type="button"
              disabled={!stagedDirty}
              onClick={() => void commitStagedChildren()}
            >
              {stagedAdded.length > 0
                ? `${stagedAdded.length}건을 하위로 편입`
                : stagedRemoved.length > 0
                  ? `${stagedRemoved.length}건 해제`
                  : '변경 없음'}
            </NetStyles.StageCommitBtn>
            {truncationHint}
          </NetStyles.StageBar>
        }
      />
      {/* 추가 상위 연결 — 엣지 추가는 아무것도 끊지 않으므로 confirm 없음.
          이미 연결된 후보는 체크 표시, 재클릭 시 해제 토글. */}
      <SelectModal
        isOpen={extrasModalOpen}
        onClose={() => {
          setExtrasModalOpen(false)
          setSearchTerm('')
        }}
        title="추가 상위 연결"
        options={extrasOptions}
        multiple
        selectedValues={extraIds}
        onSelect={(id) => toggleExtraParent(id)}
        searchable
        searchPlaceholder="사건명으로 검색 (하위 사건 포함)"
        isLoading={eventsLoading}
        isSearching={searchPending}
        hasError={eventsError}
        onRetry={() => void refetchCandidates()}
        onQueryChange={setSearchTerm}
        headerExtra={truncationHint}
      />
      {/* 상위 해제 시 승격 대상 선택 — 추가 상위 2개 이상일 때만 열림. 후보가 소수라
          검색 미탑재, '모든 상위 해제'는 선택 후 danger confirm 경유. */}
      <SelectModal
        isOpen={promotePickerOpen}
        onClose={() => setPromotePickerOpen(false)}
        title="새 대표 상위 선택"
        options={promoteOptions}
        onSelect={(pickedId) => void handlePromotePick(pickedId)}
      />

      {/* 새 하위 사건 등록 — 열 때만 마운트(폼 청크 lazy 로드), 닫으면 언마운트. */}
      {createChildOpen && (
        <Suspense fallback={null}>
          <LazyEventRegisterModal
            isOpen
            onClose={() => setCreateChildOpen(false)}
            initialParent={{ id: event.id, title: event.title, domain: event.domain }}
            onSaved={handleChildCreated}
            // 뒤로가기 미저장 보호(위 useBlocker)의 dirty 신호원.
            onDirtyChange={handleCreateChildDirtyChange}
          />
        </Suspense>
      )}
      {/* 새 관련 사건 등록 — 현재 사건을 '계기가 된 사건'으로 미리 담아 연다.
          AI 미등록 제안이면 제목·연도와 그 관계(새 사건 기준 방향)·사유를 담는다. */}
      {createRelatedOpen && (
        <Suspense fallback={null}>
          <LazyEventRegisterModal
            isOpen
            onClose={() => {
              setCreateRelatedOpen(false)
              setCreateRelatedPreset(null)
            }}
            initialDomain={event.domain}
            initialCountries={toParticipants(
              event.relatedCountries as Parameters<typeof toParticipants>[0],
              event.relatedHistoricalCountries as Parameters<typeof toParticipants>[1],
            )}
            initialRelatedEvents={[
              {
                relatedEventId: event.id,
                title: event.title,
                dateLabel: isoToDateInput(event.endDate ?? event.startDate) || undefined,
                relationType: createRelatedPreset?.relationType ?? 'LED_TO',
                direction: createRelatedPreset?.direction ?? 'incoming',
                ...(createRelatedPreset?.description
                  ? { description: createRelatedPreset.description }
                  : {}),
              },
            ]}
            initialSeriesPrefill={
              createRelatedPreset
                ? {
                    title: createRelatedPreset.title,
                    startDate: createRelatedPreset.startDate,
                    startDatePrecision: createRelatedPreset.startDate ? 'year' : null,
                  }
                : undefined
            }
            onSaved={handleRelatedCreated}
            onDirtyChange={handleCreateChildDirtyChange}
          />
        </Suspense>
      )}
    </NetworkSection>
  )
}


const NetworkSection = styled(S.Section)`
  gap: 68px;

  @media (max-width: 768px) {
    gap: 48px;
  }
`

const ChildHierarchyJumpBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  font-size: 13.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ChildHierarchyJumpBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const AdditionalLinksSection = styled.div.attrs({ 'data-edit-only': '' } as Record<string, string>)`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 4px 0;
`

const AdditionalLinksLabel = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const AdditionalLinksList = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
`
