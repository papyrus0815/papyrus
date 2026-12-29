/**
 * 상세 › 연관의 '연결 지도' (2D 편집 마인드맵 ↔ 3D 인과 성운 마인드맵 통합).
 *
 * - 묶음 사건(최상위 포함):
 *   - 2D: 아래 사건 전부가 이은 관련 사건을 원인 → 결과 사슬로(기본, chain-mindmap.lib) 또는 소속 구조 나무로 편집·조망
 *   - 3D: 바닥 360° 방사형 소속 가지 + 공중 인과 광섬유 아크 + 공통 핵심 인물·국가 위성 연결고리를 한 화면에 동시 투영
 * - 단일 사건:
 *   - 2D: 그 사건을 가운데 두고 상위·하위·관련(1~2단) 편집·조망
 *   - 3D: 왼쪽(선행 원인·상위) ↔ 중심 태양 ↔ 오른쪽(파생 결과·하위) 3D 에고 성운 + 클릭 시 새 중심으로 끝없이 재전개
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { LuCircleHelp, LuListTree, LuMap, LuOrbit, LuWorkflow } from 'react-icons/lu'
import { useNavigate } from 'react-router-dom'
import styled, { useTheme } from 'styled-components'

import { getEventOverview, getEventRelationGraph } from '@/shared/api/event-overview'
import { eventKeys } from '@/shared/api/event-query-keys'
import { pathKeys } from '@/shared/router'
import { useInlineReadOnly } from '@/shared/ui/inline-edit'
import { metaText } from '@/pages/events/styles/theme'

import { buildGantt, collectionGroups, orderedDescendants, outlineNumbers } from '../overview/event-overview.lib'
import { groupColor } from '../overview/overview.styles'
import { buildChainMindmap } from './chain-mindmap.lib'
import { buildEgoMindmap } from './ego-mindmap.lib'
import { buildCollectionConstellation3D, buildEgoConstellation3D } from './mindmap-3d.lib'
import { type RelationType, buildSurveyMindmap, defaultCollapsed } from './survey-mindmap.lib'
import { useMindmapRelationActions } from './use-mindmap-relation-actions'

const MindmapCanvas = lazy(() => import('./mindmap-canvas'))
const Mindmap3DCanvas = lazy(() => import('./mindmap-3d-canvas'))

interface LinkedHover {
  /** 연관 목록과 함께 가리키는 사건 — 목록 줄에 올리면 지도 마디가 진해진다 */
  hotId?: string | null
  onHover?: (id: string | null) => void
}

export function EventRelationMindmap({
  eventId,
  isCollection = false,
  hotId,
  onHover,
}: { eventId: string; isCollection?: boolean } & LinkedHover) {
  return isCollection ? (
    <CollectionMindmap eventId={eventId} hotId={hotId} onHover={onHover} />
  ) : (
    <EgoMindmap eventId={eventId} hotId={hotId} onHover={onHover} />
  )
}

/** 묶음 — 아래 전체 나무 + 모든 연결(조망 응답) */
function CollectionMindmap({ eventId, hotId, onHover }: { eventId: string } & LinkedHover) {
  const navigate = useNavigate()
  const theme = useTheme()
  /* 읽기 모드 — 편집 안내·잇기 손잡이·'이을 사건' 서랍을 감춘다 */
  const readOnly = useInlineReadOnly()
  const [dimension, setDimension] = useState<'2d' | '3d'>('2d')
  const [showActors3D, setShowActors3D] = useState(true)
  /* 기본 = 관련 사건 사슬. 처음엔 소속 나무 전체를 기본으로 했다가 "관련된 사건을 보는 마인드맵이 아닌가"로 바로잡음 */
  const [mode, setMode] = useState<'chains' | 'all'>('chains')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [hiddenTypes] = useState<ReadonlySet<RelationType>>(() => new Set())
  const { data, isLoading, isError } = useQuery({
    queryKey: eventKeys.overview(eventId),
    queryFn: () => getEventOverview(eventId),
    staleTime: 30_000,
  })
  const relationActions = useMindmapRelationActions()
  /* 처음 받은 때 한 번 — 국면·깊은 묶음을 접은 채로 시작(펼친 상태는 그 뒤로 사람이 정한다) */
  const [seeded, setSeeded] = useState(false)
  useEffect(() => {
    if (!data || seeded) return
    setCollapsed(defaultCollapsed(data.root, data.descendants))
    setSeeded(true)
  }, [data, seeded])

  const prepared = useMemo(() => {
    if (!data) return null
    const gantt = buildGantt(data.root, data.descendants, 'children')
    const ordered = orderedDescendants(gantt)
    return {
      ordered,
      numberById: outlineNumbers(ordered, data.root.id),
      grouping: collectionGroups(ordered, gantt),
      dateLabelById: new Map(gantt.rows.map((row) => [row.node.id, row.dateLabel])),
    }
  }, [data])

  const mindmap = useMemo(() => {
    if (!data || !prepared || dimension !== '2d') return null
    const groupIndex = new Map(prepared.grouping.groups.map((group) => [group.id, group.index]))
    const colorOf = (id: string) => {
      const groupId = prepared.grouping.groupIdOf.get(id)
      const index = groupId !== undefined ? groupIndex.get(groupId) : undefined
      return index !== undefined ? groupColor(index, theme.mode) : null
    }
    if (mode === 'chains') {
      return buildChainMindmap({
        root: data.root,
        ordered: prepared.ordered,
        relations: data.relations ?? [],
        numberById: prepared.numberById,
        colorOf,
        groupOf: (id) => prepared.grouping.groupIdOf.get(id) ?? null,
        hiddenTypes,
      })
    }
    return buildSurveyMindmap({
      root: data.root,
      ordered: prepared.ordered,
      relations: data.relations ?? [],
      numberById: prepared.numberById,
      dateLabelById: prepared.dateLabelById,
      colorOf,
      groupOf: (id) => prepared.grouping.groupIdOf.get(id) ?? null,
      mode: 'all',
      collapsed,
      hiddenTypes,
    })
  }, [data, prepared, theme.mode, mode, collapsed, hiddenTypes, dimension])

  const constellation3D = useMemo(() => {
    if (!data || !prepared || dimension !== '3d') return null
    const groupIndex = new Map(prepared.grouping.groups.map((group) => [group.id, group.index]))
    const colorOf = (id: string) => {
      const groupId = prepared.grouping.groupIdOf.get(id)
      const index = groupId !== undefined ? groupIndex.get(groupId) : undefined
      return index !== undefined ? groupColor(index, theme.mode) : null
    }
    return buildCollectionConstellation3D({
      root: data.root,
      ordered: prepared.ordered,
      relations: data.relations ?? [],
      numberById: prepared.numberById,
      colorOf,
      hiddenTypes,
      includeActors: showActors3D,
    })
  }, [data, prepared, theme.mode, hiddenTypes, dimension, showActors3D])

  if (isLoading) return <Loading>연결 지도를 모으는 중…</Loading>
  if (isError || !data || !prepared) return <Note>연결 지도를 불러오지 못했습니다.</Note>
  const relationCount = data.relations?.length ?? 0

  return (
    <Wrap>
      <Toolbar>
        <Switch role="group" aria-label="마인드맵 차원 전환">
          <button
            type="button"
            aria-pressed={dimension === '2d'}
            onClick={() => setDimension('2d')}
            aria-label="2D 지도"
            data-tip="2D 지도 — 평면 마인드맵, 선을 누르면 이어진 이유"
          >
            <LuMap aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={dimension === '3d'}
            onClick={() => setDimension('3d')}
            aria-label="3D 인과 성운"
            data-tip="3D 인과 성운 — 소속 나무 위로 원인 → 결과 아치를 입체로, 끌어서 돌려 보기"
          >
            <LuOrbit aria-hidden />
          </button>
        </Switch>

        {dimension === '2d' && (
          <>
            <Switch role="group" aria-label="지도 보기">
              <button
                type="button"
                aria-pressed={mode === 'chains'}
                onClick={() => setMode('chains')}
                aria-label={`원인 → 결과 사슬 ${relationCount}`}
                data-tip={`원인 → 결과 사슬 ${relationCount} — 하위 사건끼리 이은 관련 사건을 원인에서 결과로`}
              >
                <LuWorkflow aria-hidden />
                {relationCount}
              </button>
              <button
                type="button"
                aria-pressed={mode === 'all'}
                onClick={() => setMode('all')}
                aria-label="소속 구조"
                data-tip="소속 구조 — 묶음 → 국면 → 사건 나무 위에 연결"
              >
                <LuListTree aria-hidden />
              </button>
            </Switch>
            {mode === 'all' && (
              <Switch role="group" aria-label="펼침">
                <button
                  type="button"
                  aria-pressed={collapsed.size > 0}
                  onClick={() => setCollapsed(defaultCollapsed(data.root, data.descendants))}
                >
                  국면까지
                </button>
                <button
                  type="button"
                  aria-pressed={collapsed.size === 0}
                  onClick={() => setCollapsed(new Set())}
                >
                  모두 펼치기
                </button>
              </Switch>
            )}
            <HelpTip
              text={
                mode === 'chains'
                  ? `원인 → 결과 사슬 · 색 = 묶음 · 선을 누르면 이유${readOnly ? '' : ' · 마디 끝 ●을 끌어 놓으면 새 연결'}`
                  : '묶음 → 국면 → 사건 나무 위에 연결 · ▸를 누르면 펼침'
              }
            />
          </>
        )}

      </Toolbar>

      {dimension === '2d' && mindmap && (
        <Suspense fallback={<Loading>지도를 싣는 중…</Loading>}>
          <MindmapCanvas
            data={mindmap}
            /* 이을 사건 칸이 함께 서도 목록이 보이게 하한 440 */
            height={mode === 'all' ? 600 : Math.min(620, Math.max(440, 140 + mindmap.specs.size * 24))}
            onOpen={(id) => navigate(pathKeys.events.detail(id.startsWith('ext:') ? id.slice(4) : id))}
            onToggle={(id) =>
              setCollapsed((previous) => {
                const next = new Set(previous)
                if (next.has(id)) next.delete(id)
                else next.add(id)
                return next
              })
            }
            hotId={hotId}
            onHover={onHover}
            fullscreenTitle={`${data.root.title} — 연결 지도`}
            candidates={!readOnly && 'candidates' in mindmap ? mindmap.candidates : undefined}
            onCreateRelation={readOnly ? undefined : relationActions.create}
            onUpdateRelation={readOnly ? undefined : relationActions.update}
            onDeleteRelation={readOnly ? undefined : relationActions.remove}
          />
        </Suspense>
      )}

      {dimension === '3d' && constellation3D && (
        <Suspense fallback={<Loading>3D 인과 성운을 구성하는 중…</Loading>}>
          <Mindmap3DCanvas
            model={constellation3D}
            height={580}
            hotId={hotId}
            onHover={onHover}
            onOpen={(nodeId, node) => {
              if (node.kind === 'actor-person') {
                navigate(pathKeys.personsTimelineDetail(node.entityId))
                return
              }
              if (node.kind === 'actor-country' && node.actorCountryKind === 'modern') {
                navigate(pathKeys.countryDetail(node.entityId))
                return
              }
              navigate(pathKeys.events.detail(nodeId.startsWith('ext:') ? nodeId.slice(4) : nodeId))
            }}
            actorsEnabled={showActors3D}
            helpNote="바닥 원반 = 소속 가지 · 공중 아치 = 원인 → 결과 사슬 · 위성 = 여러 사건을 잇는 공통 인물·국가"
            onToggleActors={() => setShowActors3D((prev) => !prev)}
          />
        </Suspense>
      )}
    </Wrap>
  )
}

/** 단일 사건 — 가운데 두고 상위·하위·관련 1~2단 */
function EgoMindmap({ eventId, hotId, onHover }: { eventId: string } & LinkedHover) {
  const navigate = useNavigate()
  const readOnly = useInlineReadOnly()
  const [dimension, setDimension] = useState<'2d' | '3d'>('2d')
  const [focusCenterId, setFocusCenterId] = useState(eventId)
  const [hopsChoice, setHops] = useState<1 | 2 | null>(null)

  useEffect(() => {
    setFocusCenterId(eventId)
  }, [eventId])

  const activeGraphTargetId = dimension === '3d' ? focusCenterId : eventId

  const { data, isLoading, isError } = useQuery({
    queryKey: eventKeys.relationGraph(activeGraphTargetId),
    queryFn: () => getEventRelationGraph(activeGraphTargetId, 2),
    staleTime: 30_000,
  })
  /*
   * 기본 단수 — 바로 이어진 사건이 넉넉하면(4개 이상) 한 단으로 시작해 아래 목록과 같은 것을 보인다. 지롱드파는 두 단으로 시작해
   * 목록 7건 위에 지도 24마디가 섰다. 바로 이어진 것이 적으면 관련의 관련까지 보여야 맥락이 선다
   */
  const nearCount = data?.nodes.filter((node) => node.hop === 1).length ?? 0
  const hops: 1 | 2 = hopsChoice ?? (nearCount >= 4 ? 1 : 2)
  const mindmap = useMemo(
    () => (data && dimension === '2d' ? buildEgoMindmap(data, hops) : null),
    [data, hops, dimension],
  )
  const constellation3D = useMemo(
    () => (data && dimension === '3d' ? buildEgoConstellation3D(data, hops) : null),
    [data, hops, dimension],
  )
  const relationActions = useMindmapRelationActions()
  const relationCount = data?.relations.length ?? 0
  const farCount = data?.nodes.filter((node) => node.hop === 2).length ?? 0

  if (isLoading) return <Loading>연결 지도를 모으는 중…</Loading>
  if (isError || !data) return <Note>연결 지도를 불러오지 못했습니다.</Note>
  if (data.nodes.length <= 1 && activeGraphTargetId === eventId) {
    return <Note>아직 이 사건과 이어진 상위·하위·관련 사건이 없습니다 — 아래에서 이으면 여기에 지도로 그려집니다.</Note>
  }

  return (
    <Wrap>
      <Toolbar>
        <Switch role="group" aria-label="마인드맵 차원 전환">
          <button
            type="button"
            aria-pressed={dimension === '2d'}
            onClick={() => {
              setDimension('2d')
              setFocusCenterId(eventId)
            }}
            aria-label="2D 지도"
            data-tip="2D 지도 — 평면 마인드맵, 선을 누르면 이어진 이유"
          >
            <LuMap aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={dimension === '3d'}
            onClick={() => setDimension('3d')}
            aria-label="3D 인과 성운"
            data-tip="3D 인과 성운 — 소속 나무 위로 원인 → 결과 아치를 입체로, 끌어서 돌려 보기"
          >
            <LuOrbit aria-hidden />
          </button>
        </Switch>

        <Switch role="group" aria-label="관련 사건 몇 단까지">
          <button
            type="button"
            aria-pressed={hops === 1}
            onClick={() => setHops(1)}
            data-tip="바로 — 이 사건과 직접 이어진 사건만"
          >
            바로
          </button>
          <button
            type="button"
            aria-pressed={hops === 2}
            onClick={() => setHops(2)}
            disabled={farCount === 0}
            data-tip={farCount > 0 ? `한 단 더 — 이어진 사건에 또 이어진 ${farCount}건까지` : '한 단 더 이어진 사건이 없습니다'}
          >
            한 단 더{farCount > 0 ? ` +${farCount}` : ''}
          </button>
        </Switch>

        {dimension === '3d' && focusCenterId !== eventId && (
          <ResetCenterBtn type="button" onClick={() => setFocusCenterId(eventId)}>
            처음 사건으로
          </ResetCenterBtn>
        )}

        {dimension === '2d' && (
          <HelpTip
            text={`왼쪽 = 상위·원인, 오른쪽 = 하위·결과 · 관계 ${relationCount}개 · 선을 누르면 이유${readOnly ? '' : ' · 마디 끝 ●을 끌어 놓으면 새 연결'}${data.truncated ? ' · 마디가 많아 일부만' : ''}`}
          />
        )}
      </Toolbar>

      {dimension === '2d' && mindmap && (
        <Suspense fallback={<Loading>지도를 싣는 중…</Loading>}>
          <MindmapCanvas
            data={mindmap}
            height={560}
            minHeight={260}
            onOpen={(id) => navigate(pathKeys.events.detail(id))}
            hotId={hotId}
            onHover={onHover}
            fullscreenTitle={`${data.nodes.find((node) => node.id === data.centerId)?.title ?? ''} — 연결 지도`}
            onCreateRelation={readOnly ? undefined : relationActions.create}
            onUpdateRelation={readOnly ? undefined : relationActions.update}
            onDeleteRelation={readOnly ? undefined : relationActions.remove}
          />
        </Suspense>
      )}

      {dimension === '3d' && constellation3D && (
        <Suspense fallback={<Loading>3D 인과 성운을 구성하는 중…</Loading>}>
          <Mindmap3DCanvas
            model={constellation3D}
            height={560}
            hotId={hotId}
            onHover={onHover}
            onOpen={(id) => navigate(pathKeys.events.detail(id))}
            onRecenter={(nextCenterId) => setFocusCenterId(nextCenterId)}
            helpNote="왼쪽 = 원인·상위 · 가운데 = 이 사건 · 오른쪽 = 결과·하위 (마디를 누르면 새 중심으로)"
          />
        </Suspense>
      )}
    </Wrap>
  )
}

const Wrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
`

const Switch = styled.div`
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15, 23, 42, 0.045)')};

  button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 11px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    font: inherit;
    font-size: 12.5px;
    color: ${({ theme }) => theme.colors.text.secondary};
    cursor: pointer;

    &[aria-pressed='true'] {
      font-weight: 700;
      color: ${({ theme }) => theme.colors.text.primary};
      background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#ffffff')};
    }
    svg {
      width: 15px;
      height: 15px;
    }
    &:disabled {
      cursor: default;
      opacity: 0.5;
    }
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.primary};
    }
  }
`

/** 지도 풀이 — 도구 줄을 덮던 긴 설명 한 줄을 '?' 툴팁으로 */
function HelpTip({ text }: { text: string }) {
  return (
    <HelpGlyph role="img" aria-label={text} data-tip={text} tabIndex={0}>
      <LuCircleHelp aria-hidden />
    </HelpGlyph>
  )
}

const HelpGlyph = styled.span`
  display: inline-flex;
  align-items: center;
  color: ${metaText};
  cursor: help;
  svg {
    width: 16px;
    height: 16px;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    border-radius: 50%;
  }
`

const ResetCenterBtn = styled.button`
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  border: none;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15, 23, 42, 0.045)')};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
`

const Note = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${metaText};
`

const Loading = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 200px;
  border-radius: 12px;
  font-size: 13px;
  color: ${metaText};
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0, 0, 0, 0.04)')};
`
