/**
 * 최상위 사건 조망의 패널들. 상태(거르기·강조)는 페이지가 갖고, 여기는 그리기만 한다.
 *
 * 패널끼리 **같은 번호**를 쓴다 — 간트의 줄 번호 = 매트릭스의 열 번호 = 점검표의 줄 번호.
 * 한 패널에서 사건에 마우스를 올리면(`hotId`) 세 패널 모두 그 사건을 칠한다.
 */
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  LuCheck,
  LuChevronDown,
  LuChevronRight,
  LuCircleHelp,
  LuFlower2,
  LuGroup,
  LuMaximize2,
  LuMinimize2,
  LuWorkflow,
} from 'react-icons/lu'

import { Link } from 'react-router-dom'
import styled, { useTheme } from 'styled-components'

import { domainAccent, domainLabel } from '@/entities/event/model/event-domain'
import {
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
  withAlpha,
} from '@/entities/event/ui/ledger-tokens'
import type { EventOverviewNode, EventOverviewRelation } from '@/shared/api/event-overview'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { pathKeys } from '@/shared/router'

import {
  CHECK_COLUMNS,
  type ContextLinkAggregate,
  type CountBar,
  type CoverageGap,
  type DeployedWeaponAggregate,
  type GanttFit,
  type GanttLayout,
  type MatrixCountry,
  type MetricRow,
  type MilitaryUnitAggregate,
  type MissingRootCountry,
  type OverviewGrouping,
  SINGLES_GROUP_KEY,
  type PeriodFilter,
  type TimeBin,
  type PersonAggregate,
  type WarDeclarationFlow,
  applicableCountByColumn,
  checkNode,
  chooseLabelPlace,
  compareOutline,
  checkFillHref,
  checkScore,
  emptyCountByColumn,
  groupRuns,
  roleLabel,
  roleTone,
} from './event-overview.lib'
import { type RegroupCandidate, RegroupBar } from '../detail/components/collection-regroup'
import { withSideColors } from '../detail/components/side-colors'
import { SIDE_UNIT_ROLE_LABEL } from '../detail/components/side-orbat.lib'
import { SIDE_OUTCOME_LABEL } from '../detail/components/side-outcome'
import { militaryUnitTypeLabelKo } from '@/shared/lib/military-unit-type-label'

import { type AccessionMarker } from '../detail/components/contemporary-heads.lib'
import { toAxisSpan } from '../detail/components/development-timeline.lib'
import { type EventPhase, datedPhases, phaseRangeLabel } from '../detail/components/event-phase.lib'
import { GanttLinks } from './overview-gantt-links'
import * as S from './overview.styles'

/** 사건 하나가 지금 걸러진 집합 밖인가 — 집합이 없으면 아무것도 흐리지 않는다 */
const isDimmed = (visibleIds: Set<string> | null, id: string) =>
  visibleIds !== null && !visibleIds.has(id)

interface HoverProps {
  hotId: string | null
  onHover: (id: string | null) => void
  /** 사건 모달 열기 — 조망을 떠나지 않는다 */
  onOpen: (id: string) => void
}

// ─── 전개 간트 ─────────────────────────────────────────────────────────────

type TreeGuideKind = 'pass' | 'tee' | 'elbow' | 'stem'

/**
 * 들여쓰기 가지선 — 줄마다 단계(2단계부터)별로 무엇을 긋나.
 * - 자기 단계: 형제가 뒤에 더 있으면 ├(tee), 마지막이면 └(elbow)
 * - 조상 단계: 그 조상에게 뒤 형제가 있으면 세로선이 지나간다(pass), 없으면 비운다
 * 순서는 화면 줄 순서(트리 순) 그대로.
 */
function buildTreeGuides(
  nodes: EventOverviewNode[],
): Map<string, Array<{ level: number; kind: TreeGuideKind }>> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  /** 뒤에 같은 부모의 형제가 또 나오는 사건 */
  const hasLaterSibling = new Set<string>()
  const seenParents = new Set<string>()
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const parentKey = nodes[index].parentEventId ?? ''
    if (seenParents.has(parentKey)) hasLaterSibling.add(nodes[index].id)
    seenParents.add(parentKey)
  }
  const hasShownChild = new Set(nodes.map((node) => node.parentEventId ?? ''))
  const guides = new Map<string, Array<{ level: number; kind: TreeGuideKind }>>()
  for (const node of nodes) {
    const list: Array<{ level: number; kind: TreeGuideKind }> = []
    // 자식이 보이는 줄 — 점 아래로 줄기를 내려 첫 자식의 가지선과 잇는다
    if (hasShownChild.has(node.id)) list.push({ level: node.depth + 1, kind: 'stem' })
    if (node.depth >= 2) list.push({ level: node.depth, kind: hasLaterSibling.has(node.id) ? 'tee' : 'elbow' })
    let ancestor = node.depth >= 2 && node.parentEventId ? byId.get(node.parentEventId) : undefined
    while (ancestor && ancestor.depth >= 2) {
      if (hasLaterSibling.has(ancestor.id)) list.push({ level: ancestor.depth, kind: 'pass' })
      ancestor = ancestor.parentEventId ? byId.get(ancestor.parentEventId) : undefined
    }
    if (list.length > 0) guides.set(node.id, list)
  }
  return guides
}

export function GanttPanel({
  root = null,
  hideFiltered = false,
  grouping,
  foldedGroups,
  onToggleGroup: toggleGroup,
  gantt,
  gaps,
  fit,
  onFitChange,
  visibleIds,
  hotId,
  onHover,
  onOpen,
  accessions = [],
  rootPhases = [],
  relations = [],
  showLinks = false,
  zoomLabel = null,
  onToggleLinks,
}: HoverProps & {
  /** 하위 사건끼리의 관련 사건 — 주면 머리에 '연결' 토글, 켜면 막대 사이 화살표 */
  relations?: ReadonlyArray<EventOverviewRelation>
  showLinks?: boolean
  /** 축을 시기로 확대했으면 그 시기 이름 — 머리 줄에 알린다(되돌리기는 거르기 칩 ×) */
  zoomLabel?: string | null
  onToggleLinks?: () => void
  /** 참여국 국가원수의 즉위·취임 — 축의 왕관과 줄마다 점선 */
  accessions?: AccessionMarker[]
  /** 조망을 연 사건의 국면 — 축 아래 '국면' 띠 한 줄 */
  rootPhases?: EventPhase[]
  /**
   * 걸리지 않은 줄을 흐리지 않고 뺀다 — 묶음을 고르면 '그 묶음만 보기'라 다른 줄 8개가 흐린 채
   * 자리를 차지할 이유가 없다. 나라·세부·시기 거르기는 흐리기(맥락 유지) 그대로.
   */
  hideFiltered?: boolean
  /**
   * 상위 사건 — 주면 '묶음 만들기'가 선다: 줄을 골라 새 묶음으로 묶거나 기존 묶음 밑으로 옮긴다
   * (개요 › 전개의 RegroupBar와 같은 길). 조망에서 함께 묶일 것이 보이는데 묶으려면 전개로 가야 했다.
   */
  root?: { id: string; domain?: string | null } | null
  /** 묶음 — 묶음 줄을 머리로 세우고, 그 아래 줄에 묶음 선·기간 띠를 깐다 */
  grouping: OverviewGrouping
  /**
   * 접은 묶음 — 머리 줄(묶음 자신)만 남기고 아래 줄을 감춘다. 상태는 조망 지면이 든다:
   * 패널 안에 두면 다른 탭에 다녀오는 순간(패널이 내려갔다 다시 서며) 다 펼쳐졌다.
   */
  foldedGroups: Set<string>
  onToggleGroup: (groupId: string) => void
  gantt: GanttLayout
  /** 상위 기간 중 하위가 덮지 않는 구간 */
  gaps: CoverageGap[]
  fit: GanttFit
  onFitChange: (fit: GanttFit) => void
  numberById: Map<string, string>
  visibleIds: Set<string> | null
}) {
  const theme = useTheme()
  const groupById = new Map(grouping.groups.map((group) => [group.id, group]))
  const shownRows = gantt.rows.filter((row) => {
    if (hideFiltered && visibleIds && !visibleIds.has(row.node.id)) return false
    /* 축을 시기로 확대했으면 그 시기 밖 줄은 뺀다 — 1942년을 보는데 205줄 중 150줄이 회색 끝 표지였다 */
    if (zoomLabel && row.offWindow) return false
    const groupId = grouping.groupIdOf.get(row.node.id)
    return !groupId || groupId === row.node.id || !foldedGroups.has(groupId)
  })
  const hiddenCount = hideFiltered && visibleIds ? gantt.rows.filter((row) => !visibleIds.has(row.node.id)).length : 0
  const offWindowCount = zoomLabel ? gantt.rows.filter((row) => row.offWindow).length : 0
  /** 묶음 띠의 끝 — 그 묶음의 마지막으로 보이는 줄(띠 아래를 조금 띄운다) */
  const lastShownOfGroup = new Map<string, string>()
  for (const row of shownRows) {
    const groupId = grouping.groupIdOf.get(row.node.id)
    if (groupId) lastShownOfGroup.set(groupId, row.node.id)
  }
  const treeGuides = buildTreeGuides(shownRows.map((row) => row.node))
  /** 묶음 만들기 — 고르는 중인가, 무엇을 골랐나 */
  const [regrouping, setRegrouping] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [guideOpen, setGuideOpen] = useState(false)
  const guideRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!guideOpen) return undefined
    const onPointerDown = (event: MouseEvent) => {
      if (guideRef.current && !guideRef.current.contains(event.target as Node)) {
        setGuideOpen(false)
      }
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGuideOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onEscape)
    }
  }, [guideOpen])
  const togglePick = (id: string) =>
    setPicked((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const endRegroup = () => {
    setRegrouping(false)
    setPicked(new Set())
  }
  const allNodes = [...gantt.rows.map((row) => row.node), ...gantt.farOff.map((entry) => entry.node), ...gantt.undated]
  const toCandidate = (node: EventOverviewNode): RegroupCandidate => ({
    id: node.id,
    title: node.title,
    isCollection: node.kind === 'COLLECTION',
    startDate: node.startDate,
    startDatePrecision: node.startDatePrecision,
    endDate: node.endDate,
    endDatePrecision: node.endDatePrecision,
  })
  /** 고른 것과 그 아래 — 그 밑으로는 옮길 수 없다(순환) */
  const pickedSubtree = new Set<string>(picked)
  for (let grew = true; grew; ) {
    grew = false
    for (const node of allNodes) {
      if (node.parentEventId && pickedSubtree.has(node.parentEventId) && !pickedSubtree.has(node.id)) {
        pickedSubtree.add(node.id)
        grew = true
      }
    }
  }
  /** 트랙 실제 폭 — 날짜 라벨이 들어갈 자리를 픽셀로 판정한다(축 행과 트랙 열의 폭이 같다) */
  const axisRef = useRef<HTMLDivElement>(null)
  const [trackPx, setTrackPx] = useState(420)
  useEffect(() => {
    const element = axisRef.current
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => setTrackPx(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  /**
   * 상위 사건의 시작·끝 선 — 띠가 있어도 긋는다. 띠만으로는 1차대전 개전 7.28이 축 끝의 옅은 회색이라
   * 거의 보이지 않았고, 그 대신 10줄에 '기간 전' 표지가 반복됐다. 선이 축에 서면 줄 표지는 뺀다.
   */
  const edges = gantt.parentEdges
  const edgeSides = new Set(edges.map((edge) => edge.side))
  const showOutsideTag = (outside: 'before' | 'after') =>
    outside === 'before' ? !edgeSides.has('start') : !edgeSides.has('end')
  /** 즉위·취임 — 지금 축 안에 드는 것만. 축 값은 막대와 같은 천문 연도 실수 */
  const accessionPoints = accessions.flatMap((marker) => {
    const span = toAxisSpan({
      id: marker.key,
      title: marker.name,
      startDate: marker.startDate,
      startDatePrecision: marker.startPrecision,
    })
    if (!span) return []
    const pct = gantt.toPct(span.from)
    if (pct < 0 || pct > 100) return []
    const where = marker.countries.length > 0 ? `${marker.countries.join('·')} ` : ''
    return [
      {
        key: marker.key,
        pct,
        glyph: marker.verb === '즉위' ? '♛' : '★',
        label: `${where}${marker.name}${marker.title ? ` ${marker.title}` : ''} ${marker.verb}${
          marker.predecessor ? ` (${marker.predecessor} 다음)` : ''
        }`,
      },
    ]
  })
  /**
   * 가까이 붙은 표지는 하나로 — 접은 빈 구간(≈) 안의 즉위 셋(동인도회사 1707·1714·1727)이 한 점에 겹쳐 쌓였다.
   * 축 폭의 1.5% 안이면 묶고, 툴팁에 모두 적는다. 둘 이상이면 왕관 옆에 수.
   */
  const accessionMarks = accessionPoints.reduce<
    Array<{ key: string; pct: number; glyph: string; label: string; count: number }>
  >((marks, point) => {
    const last = marks[marks.length - 1]
    /* 왕관 폭(약 18px) 안에 붙으면 하나로 — %로만 재면 좁은 축에서 이웃 묶음끼리 또 겹쳤다 */
    const mergePct = trackPx > 0 ? (18 / trackPx) * 100 : 1.5
    if (last && Math.abs(point.pct - last.pct) < mergePct) {
      last.label = `${last.label}\n${point.label}`
      last.count += 1
      if (point.glyph === '♛') last.glyph = '♛'
      return marks
    }
    marks.push({ ...point, count: 1 })
    return marks
  }, [])
  /** 국면 → 축 위 구간(%) — 화면 밖은 자르고, 다 밖이면 뺀다 */
  const chapterSegments = (phases: ReadonlyArray<EventPhase> | undefined) =>
    datedPhases(phases ?? []).flatMap((dated) => {
      const span = toAxisSpan({
        id: dated.phase.id,
        title: dated.phase.title,
        startDate: dated.startDate,
        startDatePrecision: dated.startDatePrecision,
        endDate: dated.endDate,
        endDatePrecision: dated.endDatePrecision,
      })
      if (!span) return []
      const left = Math.max(0, gantt.toPct(span.from))
      const right = Math.min(100, gantt.toPct(span.to))
      if (right <= left) return []
      return [
        {
          key: dated.phase.id,
          position: dated.position,
          label: `${dated.position}국면 · ${dated.phase.title}${phaseRangeLabel(dated.phase) ? ` (${phaseRangeLabel(dated.phase)})` : ''}`,
          title: dated.phase.title,
          left,
          width: right - left,
        },
      ]
    })
  const rootChapters = chapterSegments(rootPhases)
  /** 막대 색 = 분야 — 둘 이상일 때만 범례(하나뿐이면 색이 가르는 게 없다). 많은 순 */
  const domainCounts = new Map<string, number>()
  for (const row of gantt.rows) domainCounts.set(row.node.domain, (domainCounts.get(row.node.domain) ?? 0) + 1)
  const domainsShown = [...domainCounts].sort((left, right) => right[1] - left[1])
  /** 빗금은 지금 축 안에 드는 부분만 — 하위에 맞춘 축이면 대개 화면 밖이라 경고 줄이 대신 말한다 */
  const hatches = gaps
    .map((gap) => ({
      left: Math.max(0, gantt.toPct(gap.from)),
      right: Math.min(100, gantt.toPct(gap.to)),
    }))
    .filter((hatch) => hatch.right > hatch.left)
  const outsideCount = gantt.rows.filter((row) => row.outside).length
  const guideClauses = [
    gantt.parentBand
      ? '회색 띠 = 상위 사건의 기간'
      : edges.length > 0
        ? '세로 선 = 상위 사건의 시작·끝'
        : '축 전체가 상위 사건의 기간 안',
    '점선 막대 = 연·월만 아는 불확정 날짜(그 기간 어딘가)',
    gantt.undated.length > 0
      ? `날짜 없음 ${gantt.undated.length}건은 '기록 점검' 탭에 표시`
      : null,
    outsideCount > 0
      ? edges.length > 0
        ? `상위 기간 밖 ${outsideCount}건 (시작·끝 선 바깥)`
        : `상위 기간 밖 ${outsideCount}건 (제목 뒤 '기간 전·후' 표지)`
      : null,
    accessionMarks.length > 0
      ? '♛ · ★ 점선 = 참여국 국가원수 즉위·취임 (마우스 오버 시 이름 표시)'
      : null,
    gantt.breaks.length > 0
      ? '≈ 기호 = 사건이 없는 긴 빈 구간을 접어 표시'
      : null,
    showLinks && relations.length > 0
      ? '화살표 연결 = 실선(직접 계기) · 긴 점선(배경) · 점선(같은 국면·그 밖)'
      : null,
  ].filter((item): item is string => item !== null)

  return (
    <S.Panel $wide id="overview-gantt" aria-labelledby="overview-gantt-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-gantt-title">전개</S.PanelTitle>
        {/* 머리 도구는 오른쪽 한 덩어리로 — space-between에 낱낱이 흩어져 '연결'·'?'가 가운데 떠 있었다 */}
        <GanttTools>
        {root && (
          <S.RegroupToggle
            type="button"
            data-edit-only=""
            aria-pressed={regrouping}
            $active={regrouping}
            onClick={() => (regrouping ? endRegroup() : setRegrouping(true))}
          >
            {regrouping ? <LuCheck aria-hidden="true" /> : <LuGroup aria-hidden="true" />}
            {regrouping ? '고르기 끝' : '묶음 만들기'}
          </S.RegroupToggle>
        )}
        {onToggleLinks && relations.length > 0 && (
          <S.RegroupToggle
            type="button"
            aria-pressed={showLinks}
            $active={showLinks}
            onClick={onToggleLinks}
            aria-label={`연결 ${relations.length}`}
            title={`연결 ${relations.length} — 하위 사건끼리 이어 둔 관련 사건(직접 계기·배경·대응…)을 막대 사이 화살표로`}
          >
            <LuWorkflow aria-hidden="true" />
            {relations.length}
          </S.RegroupToggle>
        )}
        <GanttGuideAnchor ref={guideRef}>
          <GanttGuideToggle
            type="button"
            $active={guideOpen}
            aria-expanded={guideOpen}
            aria-haspopup="dialog"
            onClick={() => setGuideOpen((open) => !open)}
            aria-label="기호 안내"
            title="기호 안내"
          >
            <LuCircleHelp size={16} aria-hidden="true" />
          </GanttGuideToggle>
          {guideOpen && (
            <GanttGuidePopover role="dialog" aria-label="전개 간트 기호 안내">
              <GanttGuideTitle>간트 기호 안내</GanttGuideTitle>
              <GanttGuideList>
                {guideClauses.map((clause) => (
                  <li key={clause}>{clause}</li>
                ))}
              </GanttGuideList>
            </GanttGuidePopover>
          )}
        </GanttGuideAnchor>
        {zoomLabel && (
          <GanttFilterStatusBadge>
            {zoomLabel} 확대 · 외 {offWindowCount}건 숨김
          </GanttFilterStatusBadge>
        )}
        {hiddenCount > 0 && (
          <GanttFilterStatusBadge>
            묶음 밖 {hiddenCount}건 숨김
          </GanttFilterStatusBadge>
        )}
        <S.ViewSwitch role="group" aria-label="시간축 범위">
          <S.ViewSwitchItem
            type="button"
            $active={fit === 'children'}
            aria-pressed={fit === 'children'}
            onClick={() => onFitChange('children')}
            aria-label="맞춤"
            title="맞춤 — 하위 사건이 있는 기간만, 막대가 넓게 보인다"
          >
            <LuMinimize2 aria-hidden="true" />
          </S.ViewSwitchItem>
          <S.ViewSwitchItem
            type="button"
            $active={fit === 'parent'}
            aria-pressed={fit === 'parent'}
            onClick={() => onFitChange('parent')}
            aria-label="전체 기간"
            title="전체 기간 — 이 사건의 시작부터 끝까지"
          >
            <LuMaximize2 aria-hidden="true" />
          </S.ViewSwitchItem>
        </S.ViewSwitch>
        </GanttTools>
        {domainsShown.length > 1 && (
          <S.DomainLegend aria-label="막대 색 — 분야">
            {domainsShown.map(([domain, count]) => (
              <li key={domain}>
                <S.CategoryDot $color={domainAccent(domain, theme.mode)} aria-hidden="true" />
                {domainLabel(domain)}
                <S.Muted> {count}</S.Muted>
              </li>
            ))}
          </S.DomainLegend>
        )}
        {/* 국면 이름은 범례 한 줄에 — 축 위 띠는 칸 폭에 맞춰 이름이 잘렸다('3 전환점 — 스'). 띠에는 번호만, 넓으면 이름도 */}
        {/* 날짜가 상위 기간과 동떨어진 하위 — 대개 연도 오타(1790→1890). 축에서 빼고 여기서 고치러 간다 */}
        {gantt.farOff.length > 0 && (
          <S.GapNotice role="note">
            <span>
              날짜가 상위 기간과 크게 동떨어진 하위 <strong>{gantt.farOff.length}건</strong>은 그래프에서 뺐습니다 —
              연도를 잘못 입력하지 않았는지 확인하세요.
            </span>
            {gantt.farOff.map((entry) => (
              <S.TextButton key={entry.node.id} type="button" onClick={() => onOpen(entry.node.id)}>
                {entry.dateLabel} {entry.node.title}
              </S.TextButton>
            ))}
          </S.GapNotice>
        )}
        {gaps.length > 0 && (
          <S.GapNotice role="note">
            <span>
              하위 사건이 없는 구간{' '}
              {gaps.map((gap, index) => (
                <span key={gap.label}>
                  {index > 0 && ', '}
                  <strong>{gap.label}</strong> (상위 기간의 {Math.round(gap.share * 100)}%)
                </span>
              ))}
            </span>
            {/* 하위에 맞춘 축은 공백이 대개 화면 밖(빗금이 끝에 한 줄기만 걸리기도 한다) — 늘 길을 준다 */}
            {fit === 'children' && (
              <S.TextButton type="button" onClick={() => onFitChange('parent')}>
                상위 기간 전체로 보기
              </S.TextButton>
            )}
          </S.GapNotice>
        )}
      </S.PanelHead>
      {regrouping && root && (
        <S.RegroupArea>
          {picked.size === 0 ? (
            <S.PanelNote>묶을 사건을 줄 왼쪽 상자로 고르세요 — 새 묶음으로 묶거나 기존 묶음 밑으로 옮깁니다.</S.PanelNote>
          ) : (
            <RegroupBar
              parent={root}
              selected={allNodes.filter((node) => picked.has(node.id)).map(toCandidate)}
              candidates={allNodes
                .filter((node) => node.kind === 'COLLECTION' && !pickedSubtree.has(node.id))
                .map(toCandidate)}
              onDone={endRegroup}
              onCancel={endRegroup}
            />
          )}
        </S.RegroupArea>
      )}
      {gantt.rows.length === 0 ? (
        <S.Empty>날짜가 있는 하위 사건이 없습니다.</S.Empty>
      ) : (
        <S.GanttScroll>
          <S.GanttGrid role="list" aria-label="하위 사건 시간축" style={{ position: 'relative' }}>
            <S.GanttAxisCorner aria-hidden="true" />
            <S.GanttAxis aria-hidden="true" ref={axisRef} $withAccessions={accessionMarks.length > 0}>
              {edges.map((edge) => (
                <S.ParentEdgeMark key={edge.side} $side={edge.side} style={{ left: `${edge.pct}%` }}>
                  {edge.label}
                </S.ParentEdgeMark>
              ))}
              {gantt.parentBand && edges.length === 0 && (
                <S.ParentBandMark
                  style={{
                    left: `${gantt.parentBand.leftPct}%`,
                    width: `${gantt.parentBand.widthPct}%`,
                  }}
                />
              )}
              {gantt.breaks.map((axisBreak) => (
                <S.AxisBreak
                  key={axisBreak.from}
                  title={`${axisBreak.label} — 빈 구간을 접어 그렸습니다`}
                  style={{ left: `${axisBreak.pct}%` }}
                >
                  ≈
                </S.AxisBreak>
              ))}
              {accessionMarks.map((mark) => (
                <S.AccessionMark key={mark.key} title={mark.label} aria-label={mark.label} style={{ left: `${mark.pct}%` }}>
                  {mark.glyph}
                  {mark.count > 1 && <small>{mark.count}</small>}
                </S.AccessionMark>
              ))}
              {gantt.ticks.map((tick) => (
                <S.GanttTick
                  key={`${tick.pct}-${tick.label}`}
                  $align={tick.align}
                  style={{ left: `${tick.pct}%` }}
                >
                  {tick.label}
                </S.GanttTick>
              ))}
            </S.GanttAxis>
            {/* 국면(목차) — 사건 막대가 아니라 이 사건을 나눈 장. 축 바로 아래 한 줄 */}
            {rootChapters.length > 0 && (
              <>
                <S.ChapterLaneLabel aria-hidden="true">국면</S.ChapterLaneLabel>
                <S.ChapterLane role="listitem" aria-label={`국면 ${rootChapters.length}개`}>
                  {rootChapters.map((segment) => (
                    <S.ChapterSegment
                      key={segment.key}
                      title={segment.label}
                      data-even={segment.position % 2 === 0 || undefined}
                      style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
                    >
                      <b>{segment.position}</b>
                      {/* 좁은 칸은 번호만 — 이름은 위 범례·툴팁에 */}
                      {segment.width >= 16 && segment.title}
                    </S.ChapterSegment>
                  ))}
                </S.ChapterLane>
              </>
            )}
            {shownRows.map((row) => {
              /*
               * 줄무늬·해마다 세로선·상위 시작 점선·즉위 점선·묶음 국면 점선을 줄마다 긋던 것을 걷었다 —
               * 48줄에 선이 여섯 겹이라 막대가 선 속에 묻혔다. 연도·상위 시작·즉위는 축 위 표지가 말한다.
               */
              const groupId = grouping.groupIdOf.get(row.node.id)
              const group = groupId ? groupById.get(groupId) : undefined
              const isGroupHead = group !== undefined && group.id === row.node.id
              const groupTone = group ? S.groupColor(group.index, theme.mode) : null
              const groupBand =
                group?.span !== null && group !== undefined && group.span
                  ? {
                      left: Math.max(0, gantt.toPct(group.span.from)),
                      right: Math.min(100, gantt.toPct(group.span.to)),
                    }
                  : null
              const dim = isDimmed(visibleIds, row.node.id)
              const hot = hotId === row.node.id
              const color = domainAccent(row.node.domain, theme.mode)
              // 라벨이 막대 오른쪽에 붙되, 오른쪽 끝에 가까우면 막대 왼쪽 안쪽으로 들인다
              // 날짜 라벨 자리: 막대 오른쪽 → (오른쪽 끝이면) 왼쪽 → (양쪽 다 없으면) 막대 안.
              // 25년짜리 차관처럼 축 전체를 덮는 막대는 왼쪽에 두면 제목 열 밑으로 잘렸다('14.7.28')
              const labelLeft = row.leftPct + row.widthPct
              const labelPlace = chooseLabelPlace({
                leftPct: row.leftPct,
                widthPct: row.widthPct,
                trackPx,
                label: row.dateLabel,
                uncertain: row.uncertain,
              })
              return (
                <div
                  key={row.node.id}
                  role="listitem"
                  style={{ display: 'contents' }}
                  onMouseEnter={() => onHover(row.node.id)}
                  onMouseLeave={() => onHover(null)}
                >
                  <S.GanttLabel
                    $depth={row.node.depth}
                    $dim={dim}
                    $hot={hot}
                    $groupHead={isGroupHead}
                  >
                    {/* 접기 칸 — 묶음 머리 줄만 단추, 나머지는 빈 칸이라 번호 열이 줄마다 같은 자리 */}
                    {regrouping ? (
                      <S.RowPick
                        type="checkbox"
                        checked={picked.has(row.node.id)}
                        onChange={() => togglePick(row.node.id)}
                        aria-label={`${row.node.title} 고르기`}
                      />
                    ) : isGroupHead && group ? (
                      <S.GroupFold
                        type="button"
                        aria-expanded={!foldedGroups.has(group.id)}
                        aria-label={`${group.title} 묶음 ${foldedGroups.has(group.id) ? '펼치기' : '접기'}`}
                        onClick={() => toggleGroup(group.id)}
                      >
                        {foldedGroups.has(group.id) ? <LuChevronRight aria-hidden="true" /> : <LuChevronDown aria-hidden="true" />}
                      </S.GroupFold>
                    ) : (
                      <S.FoldSlot aria-hidden="true" />
                    )}
                    {/* 하위는 제목을 한 단계씩 들이고 상위에서 내려오는 가지선을 긋는다 */}
                    {(row.node.depth >= 2 || treeGuides.has(row.node.id)) && (
                      <S.TreeIndent $levels={row.node.depth - 1} aria-hidden="true">
                        {(treeGuides.get(row.node.id) ?? []).map((guide) => (
                          <S.TreeGuide key={guide.level} $level={guide.level} $kind={guide.kind} />
                        ))}
                      </S.TreeIndent>
                    )}
                    <S.CategoryDot $color={color} title={domainLabel(row.node.domain)} />
                    <S.RowTitleButton
                      type="button"
                      onClick={() => onOpen(row.node.id)}
                      title={[
                        row.node.title,
                        row.dateLabel,
                        row.parentTitle ? `${row.parentTitle}의 하위` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      onFocus={() => onHover(row.node.id)}
                      onBlur={() => onHover(null)}
                    >
                      {row.node.title}
                    </S.RowTitleButton>
                    {/* 상위 기간 밖 — 예전엔 줄 맨 왼쪽 주황 세로선이었다(묶음 왼쪽 색선과 같은 문법이라
                        함께 걷어 냄). 이제 제목 뒤 작은 글자 표지 */}
                    {row.outside && showOutsideTag(row.outside) && (
                      <S.OutsideTag
                        title={
                          row.outside === 'before'
                            ? '기간 전 — 상위 사건이 시작하기 전에 시작. 상위 기간을 넓힐지, 전사(前史)인지 확인'
                            : '기간 후 — 상위 사건이 끝난 뒤까지 이어짐. 상위 기간을 넓힐지 확인'
                        }
                      >
                        {row.outside === 'before' ? '기간 전' : '기간 후'}
                      </S.OutsideTag>
                    )}
                    {isGroupHead && group && groupTone && (
                      <S.GroupTag $color={groupTone} title={`묶음 · 하위 ${group.memberIds.length}건`}>
                        {group.memberIds.length}
                      </S.GroupTag>
                    )}
                  </S.GanttLabel>
                  {/* 막대 영역은 마우스 보조 진입점 — 키보드는 왼쪽 제목 버튼 */}
                  <S.GanttTrack
                    $dim={dim}
                    $hot={hot}
                    aria-hidden="true"
                    onClick={() => onOpen(row.node.id)}
                  >
                    {groupBand && groupTone && (
                      <S.GroupBand
                        $color={groupTone}
                        $head={isGroupHead}
                        style={{
                          left: `${groupBand.left}%`,
                          width: `${Math.max(0.4, groupBand.right - groupBand.left)}%`,
                          bottom: lastShownOfGroup.get(group?.id ?? '') === row.node.id ? 4 : 0,
                        }}
                      />
                    )}
                    {hatches.map((hatch) => (
                      <S.GapHatch
                        key={hatch.left}
                        style={{ left: `${hatch.left}%`, width: `${hatch.right - hatch.left}%` }}
                      />
                    ))}
                    {gantt.breaks.map((axisBreak) => (
                      <S.BreakBand
                        key={axisBreak.from}
                        style={{ left: `${axisBreak.pct - S.BREAK_HALF_PCT}%`, width: `${S.BREAK_HALF_PCT * 2}%` }}
                      />
                    ))}
                    {row.offWindow ? (
                      /* 확대한 축 밖 — 막대 대신 그 쪽 끝에 날짜와 화살표만(빈 줄로 두면 '날짜 없음'과 구별이 안 된다) */
                      <S.BarLabel
                        $inside={false}
                        $pinned={false}
                        style={
                          row.offWindow === 'before'
                            ? { left: 0, opacity: 0.6 }
                            : { right: 0, paddingLeft: 0, paddingRight: 4, opacity: 0.6 }
                        }
                      >
                        {row.offWindow === 'before' ? `‹ ${row.dateLabel}` : `${row.dateLabel} ›`}
                      </S.BarLabel>
                    ) : (
                      <>
                    <S.Bar
                      data-gantt-bar={row.node.id}
                      $color={color}
                      $uncertain={row.uncertain}
                      $point={row.isPoint}
                      style={{ left: `${row.leftPct}%`, width: row.isPoint ? undefined : `${row.widthPct}%` }}
                    />
                    <S.BarLabel
                      data-hot={hot || undefined}
                      $inside={labelPlace === 'inside' && !row.uncertain}
                      $pinned={labelPlace === 'pinned'}
                      style={
                        labelPlace === 'pinned'
                          ? { right: 4 }
                          : labelPlace === 'right'
                          ? { left: `${labelLeft}%` }
                          : labelPlace === 'left'
                            ? { right: `${100 - row.leftPct}%`, paddingLeft: 0, paddingRight: 8 }
                            : { right: `${100 - labelLeft}%`, paddingLeft: 0, paddingRight: 10 }
                      }
                    >
                      {row.dateLabel}
                    </S.BarLabel>
                      </>
                    )}
                  </S.GanttTrack>
                </div>
              )
            })}
            {showLinks && relations.length > 0 && (
              <GanttLinks
                relations={relations}
                hotId={hotId}
                layoutKey={`${fit}|${[...foldedGroups].join(',')}|${visibleIds ? [...visibleIds].length : 'all'}|${hideFiltered}`}
              />
            )}
          </S.GanttGrid>
        </S.GanttScroll>
      )}
    </S.Panel>
  )
}

// ─── 참여국 매트릭스 · 선전포고 흐름 ─────────────────────────────────────────

export function WarDeclarationFlowPanel({
  flow,
  numberById,
  selectedCountryKey,
  onSelectCountry,
  visibleIds,
  hotId,
  onHover,
  onOpen,
}: HoverProps & {
  flow: WarDeclarationFlow
  numberById: Map<string, string>
  selectedCountryKey: string | null
  onSelectCountry: (key: string | null) => void
  visibleIds: Set<string> | null
}) {
  const theme = useTheme()
  const leadColor = S.toneColor('lead', theme.mode)
  const targetColor = S.toneColor('target', theme.mode)
  const { declarations, milestones } = flow

  if (declarations.length === 0 && milestones.length === 0) return null

  const summaryParts = [
    declarations.length > 0 ? `선전포고·개전 정본 ${declarations.length}건` : null,
    milestones.length > 0 ? `참전·이탈 시점 ${milestones.length}건` : null,
    '나라를 누르면 그 나라로 거르고, 연결된 보조 사건이 있으면 상세를 연다',
  ].filter(Boolean)

  return (
    <S.Panel $wide id="overview-war-declarations" aria-labelledby="overview-war-declarations-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-war-declarations-title">선전포고 · 참전 흐름</S.PanelTitle>
        <S.PanelNote>{summaryParts.join(' · ')}</S.PanelNote>
      </S.PanelHead>

      {declarations.length > 0 && (
        <S.Scroll>
          <S.Table aria-label="선전포고·개전 시간순 목록">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">시점</th>
                <th scope="col">선포국 ──▶ 대상국</th>
                <th scope="col">개전 명분 · 보조 사건</th>
              </tr>
            </thead>
            <tbody>
              {declarations.map((item, idx) => {
                const hasLinkedEvent = Boolean(item.eventId)
                const dimmed = hasLinkedEvent && isDimmed(visibleIds, item.eventId)
                return (
                  <S.ChecklistRow
                    key={item.rowKey ?? `${item.eventId || idx}`}
                    $hot={hasLinkedEvent && hotId === item.eventId}
                    style={dimmed ? { opacity: 0.42 } : undefined}
                    onMouseEnter={() => {
                      if (hasLinkedEvent) onHover(item.eventId)
                    }}
                    onMouseLeave={() => {
                      if (hasLinkedEvent) onHover(null)
                    }}
                    onClick={() => {
                      if (hasLinkedEvent) onOpen(item.eventId)
                    }}
                  >
                    <td>
                      <S.Muted>
                        {hasLinkedEvent
                          ? (numberById.get(item.eventId) ?? idx + 1)
                          : idx + 1}
                      </S.Muted>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {item.dateLabel}
                    </td>
                    <td onClick={(clickEvent) => clickEvent.stopPropagation()}>
                      <span
                        style={{
                          display: 'inline-flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '4px 6px',
                        }}
                      >
                        {item.initiators.length > 0 ? (
                          item.initiators.map((country, index) => {
                            const active = selectedCountryKey === country.key
                            return (
                              <Fragment key={country.key}>
                                {index > 0 && <S.Muted>·</S.Muted>}
                                <S.TextButton
                                  type="button"
                                  onClick={() => onSelectCountry(active ? null : country.key)}
                                  style={{
                                    color: leadColor,
                                    textDecoration: active ? 'underline' : undefined,
                                    fontStyle: country.kind === 'historical' ? 'italic' : undefined,
                                  }}
                                  title="선포국 — 눌러서 이 나라 사건만 거르기"
                                >
                                  {country.flagEmoji ? `${country.flagEmoji} ` : ''}
                                  {country.name}
                                </S.TextButton>
                              </Fragment>
                            )
                          })
                        ) : item.others.length > 0 ? (
                          item.others.map((country, index) => {
                            const active = selectedCountryKey === country.key
                            return (
                              <Fragment key={country.key}>
                                {index > 0 && <S.Muted>·</S.Muted>}
                                <S.TextButton
                                  type="button"
                                  onClick={() => onSelectCountry(active ? null : country.key)}
                                  style={{
                                    textDecoration: active ? 'underline' : undefined,
                                    fontStyle: country.kind === 'historical' ? 'italic' : undefined,
                                  }}
                                >
                                  {country.flagEmoji ? `${country.flagEmoji} ` : ''}
                                  {country.name}
                                </S.TextButton>
                              </Fragment>
                            )
                          })
                        ) : (
                          <S.Muted>미지정</S.Muted>
                        )}
                        {(item.initiators.length > 0 || item.targets.length > 0) && (
                          <S.Muted aria-label="선전포고 대상">──▶</S.Muted>
                        )}
                        {item.targets.length > 0 ? (
                          item.targets.map((country, index) => {
                            const active = selectedCountryKey === country.key
                            return (
                              <Fragment key={country.key}>
                                {index > 0 && <S.Muted>·</S.Muted>}
                                <S.TextButton
                                  type="button"
                                  onClick={() => onSelectCountry(active ? null : country.key)}
                                  style={{
                                    color: targetColor,
                                    textDecoration: active ? 'underline' : undefined,
                                    fontStyle: country.kind === 'historical' ? 'italic' : undefined,
                                  }}
                                  title="대상국(피선포) — 눌러서 이 나라 사건만 거르기"
                                >
                                  {country.flagEmoji ? `${country.flagEmoji} ` : ''}
                                  {country.name}
                                </S.TextButton>
                              </Fragment>
                            )
                          })
                        ) : item.initiators.length > 0 ? (
                          <S.Muted>대상국 미지정</S.Muted>
                        ) : null}
                      </span>
                    </td>
                    <td>
                      {item.eventId ? (
                        <S.RowTitleButton
                          type="button"
                          style={{ whiteSpace: 'normal' }}
                          onClick={(clickEvent) => {
                            clickEvent.stopPropagation()
                            onOpen(item.eventId)
                          }}
                        >
                          {item.title}
                        </S.RowTitleButton>
                      ) : (
                        <span style={{ fontWeight: 600 }}>{item.title}</span>
                      )}
                      {(item.casusBelli || item.chamberVoteLabel) && (
                        <div style={{ marginTop: 2, fontSize: 11.5 }}>
                          <S.Muted>
                            {[item.chamberVoteLabel, item.casusBelli]
                              .filter(Boolean)
                              .join(' · ')}
                          </S.Muted>
                        </div>
                      )}
                    </td>
                  </S.ChecklistRow>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}

      {milestones.length > 0 && (
        <S.Scroll>
          <S.Table aria-label="상위 전쟁 국가별 가담·이탈 시점">
            <thead>
              <tr>
                <th scope="col">시점</th>
                <th scope="col">구분</th>
                <th scope="col">국가</th>
                <th scope="col">경위 · 사유</th>
              </tr>
            </thead>
            <tbody>
              {milestones.map((milestone) => {
                const active = selectedCountryKey === milestone.country.key
                return (
                  <tr key={milestone.key}>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {milestone.dateLabel}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong
                        style={{
                          color: milestone.kind === 'join' ? leadColor : targetColor,
                          fontSize: 12,
                        }}
                      >
                        {milestone.kind === 'join' ? '참전·가담' : '이탈·강화'}
                      </strong>
                    </td>
                    <td>
                      <S.TextButton
                        type="button"
                        onClick={() => onSelectCountry(active ? null : milestone.country.key)}
                        style={{
                          textDecoration: active ? 'underline' : undefined,
                          fontStyle: milestone.country.kind === 'historical' ? 'italic' : undefined,
                        }}
                      >
                        {milestone.country.flagEmoji ? `${milestone.country.flagEmoji} ` : ''}
                        {milestone.country.name}
                      </S.TextButton>
                      {milestone.sideName && <S.Muted> ({milestone.sideName})</S.Muted>}
                    </td>
                    <td>{milestone.reason ?? <S.Muted>—</S.Muted>}</td>
                  </tr>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
    </S.Panel>
  )
}

/**
 * 가로로 넘치는 표 — 아직 오른쪽에 열이 남아 있으면 오른쪽 끝을 흐려 '더 있다'를 알린다.
 * 하위 12번째 열부터 화면 밖이었는데 스크롤바 말고는 단서가 없었다(맥은 스크롤바도 숨는다).
 */
function EdgeFadeScroll({ children }: { children: ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [moreRight, setMoreRight] = useState(false)
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return undefined
    const measure = () => setMoreRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 2)
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    if (element.firstElementChild) observer?.observe(element.firstElementChild)
    return () => {
      element.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [])
  return (
    <S.EdgeFadeFrame data-more-right={moreRight || undefined}>
      <S.Scroll ref={scrollRef}>{children}</S.Scroll>
    </S.EdgeFadeFrame>
  )
}

export function CountryMatrixPanel(props: Parameters<typeof CountryMatrixTable>[0]) {
  const { hideFiltered = false, visibleIds, events } = props
  if (!hideFiltered || !visibleIds) return <CountryMatrixTable {...props} />
  // 묶음 거르기 — 묶음 밖 열은 빼고, 몇 개를 뺐는지 패널 안내에 남긴다
  return (
    <CountryMatrixTable
      {...props}
      events={events.filter((event) => visibleIds.has(event.id))}
      hiddenColumns={events.filter((event) => !visibleIds.has(event.id)).length}
    />
  )
}

function CountryMatrixTable({
  hiddenColumns = 0,
  grouping,
  missing,
  attaching,
  onAttachMissing,
  matrix,
  events,
  numberById,
  selectedCountryKey,
  onSelectCountry,
  visibleIds,
  hotId,
  onHover,
  onOpen,
}: HoverProps & {
  /**
   * 거르기 결과 — 간트·점검표처럼 걸리지 않은 열을 흐리고 나라별 건수를 걸린 사건으로만 센다.
   * 예전엔 이 패널만 거르기를 몰라 '전투만'을 걸어도 18열·원래 건수 그대로였다.
   */
  visibleIds: Set<string> | null
  /** 묶음 — 열 위에 묶음 머리 줄, 묶음 경계에 세로 선 */
  grouping: OverviewGrouping
  /** 걸리지 않은 열을 흐리지 않고 뺀다(묶음 거르기) — 간트와 같은 규칙 */
  hideFiltered?: boolean
  /** 뺀 열 수 — 안내에만 쓴다(래퍼가 채운다) */
  hiddenColumns?: number
  /** 하위에만 나오고 상위엔 안 걸린 나라 */
  missing: MissingRootCountry[]
  attaching: boolean
  onAttachMissing: () => void
  matrix: MatrixCountry[]
  events: EventOverviewNode[]
  numberById: Map<string, string>
  selectedCountryKey: string | null
  onSelectCountry: (key: string | null) => void
}) {
  const theme = useTheme()
  const tones = ['lead', 'target', 'statehood', 'neutral'] as const
  /** 걸린 사건 중 이 나라가 나오는 수 — 거르기가 없으면 전체 건수 */
  const shownCount = (country: MatrixCountry) =>
    visibleIds
      ? [...country.roleByEvent.keys()].filter((id) => visibleIds.has(id)).length
      : country.eventCount
  const maxCount = Math.max(1, ...matrix.map(shownCount))
  /** 상위 자신에 참여국이 하나도 없으면 '상위' 열은 통째로 빈칸이라 그리지 않는다 */
  const showRootColumn = matrix.some((country) => country.inRoot)
  /**
   * 하위 사건에 한 번도 안 나오는 나라(상위에만 걸림) — 1차대전 15개국 중 9개국이 '상위' 점 하나뿐인
   * 빈 줄이라 표 절반이 비어 있었다. 한 줄로 접고 이름만 보인다. 고른 나라는 접어도 남긴다.
   */
  const [rootOnlyOpen, setRootOnlyOpen] = useState(false)
  const rootOnly = matrix.filter((country) => country.eventCount === 0)
  const foldRootOnly = rootOnly.length >= 3 && !rootOnlyOpen
  const shownRows = foldRootOnly
    ? matrix.filter((country) => country.eventCount > 0 || country.key === selectedCountryKey)
    : matrix
  const foldedNames = rootOnly.filter((country) => country.key !== selectedCountryKey)
  /** 묶음 구간 — 열 순서(간트 순)에서 같은 묶음이 이어지는 칸들 */
  const hasGroups = grouping.groups.length > 0
  const groupById = new Map(grouping.groups.map((group) => [group.id, group]))
  const runs = hasGroups ? groupRuns(events.map((event) => event.id), grouping) : []
  /** 묶음 경계 열 — 그 열 왼쪽에 묶음 색 선 */
  const boundaryColor = new Map<string, string>()
  for (const run of runs) {
    if (run.start === 0 && !showRootColumn) continue
    const group = run.groupId ? groupById.get(run.groupId) : undefined
    boundaryColor.set(
      events[run.start].id,
      group ? S.groupColor(group.index, theme.mode) : theme.colors.border.default,
    )
  }
  const boundaryStyle = (id: string) => {
    const color = boundaryColor.get(id)
    return color ? { boxShadow: `inset 2px 0 0 ${color}` } : undefined
  }
  return (
    <S.Panel $wide id="overview-matrix" aria-labelledby="overview-matrix-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-matrix-title">참여국 × 하위 사건</S.PanelTitle>
        <S.PanelNote>
          열 번호 = 사건 번호('전개' 탭과 같음, 3 아래는 3-1) · 나라를 누르면 그 나라가 낀 사건만 남는다
          {visibleIds && ' · 건수는 걸린 사건 기준'}
          {hiddenColumns > 0 && ` · 묶음 밖 ${hiddenColumns}건은 열에서 뺐다`}
        </S.PanelNote>
      </S.PanelHead>
      {matrix.length === 0 ? (
        <S.Empty>참여국이 기록된 하위 사건이 없습니다.</S.Empty>
      ) : (
        <>
          {missing.length > 0 && (
            <S.PanelNotice role="note">
              <span>
                상위 사건에 걸리지 않은 나라 <strong>{missing.length}개</strong> —{' '}
                {missing
                  .slice(0, 4)
                  .map((country) => `${country.name}(${country.eventCount})`)
                  .join(' · ')}
                {missing.length > 4 && ` 외 ${missing.length - 4}`}. 나라별 사건 목록·국가 대시보드에서 이
                사건이 빠진다.
              </span>
              <S.TextButton type="button" onClick={onAttachMissing} disabled={attaching}>
                {attaching ? '거는 중…' : `상위에도 ${missing.length}개국 걸기`}
              </S.TextButton>
            </S.PanelNotice>
          )}
          <S.Legend>
            {tones.map((tone) => (
              <span key={tone}>
                <S.RoleMark
                  $color={S.toneColor(tone, theme.mode)}
                  $hollow={tone === 'neutral'}
                  aria-hidden="true"
                />
                {S.ROLE_TONE_COLOR[tone].label}
              </span>
            ))}
          </S.Legend>
          <EdgeFadeScroll>
            <S.MatrixTable>
              <thead>
                {hasGroups && (
                  <tr>
                    <S.MatrixCountryCell aria-hidden="true" />
                    {showRootColumn && <th aria-hidden="true" />}
                    {runs.map((run) => {
                      const group = run.groupId ? groupById.get(run.groupId) : undefined
                      return (
                        <S.MatrixGroupHead
                          key={`${run.groupId ?? 'single'}-${run.start}`}
                          colSpan={run.length}
                          scope="colgroup"
                          $color={group ? S.groupColor(group.index, theme.mode) : null}
                          title={group ? `${group.title} — 묶음 ${group.memberIds.length}건` : '개별 사건'}
                        >
                          {group ? group.title : '개별'}
                        </S.MatrixGroupHead>
                      )
                    })}
                  </tr>
                )}
                <tr>
                  <S.MatrixCountryCell scope="col">
                    <S.Muted style={{ fontSize: 11, padding: '0 4px' }}>나라 (하위 N건)</S.Muted>
                  </S.MatrixCountryCell>
                  {showRootColumn && (
                    <S.MatrixHeadCell scope="col" title="상위 사건 자신에서의 배역">
                      상위
                    </S.MatrixHeadCell>
                  )}
                  {events.map((event) => (
                    <S.MatrixHeadCell
                      key={event.id}
                      style={boundaryStyle(event.id)}
                      scope="col"
                      title={event.title}
                      $hot={hotId === event.id}
                      $dim={isDimmed(visibleIds, event.id)}
                      onMouseEnter={() => onHover(event.id)}
                      onMouseLeave={() => onHover(null)}
                    >
                      <button
                        type="button"
                        onClick={() => onOpen(event.id)}
                        aria-label={`${numberById.get(event.id)}번 ${event.title} 열기`}
                      >
                        {numberById.get(event.id)}
                      </button>
                    </S.MatrixHeadCell>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((country) => {
                  const active = selectedCountryKey === country.key
                  const count = shownCount(country)
                  return (
                    <tr key={country.key}>
                      <S.MatrixCountryCell scope="row">
                        <S.CountryButton
                          type="button"
                          $active={active}
                          $dim={visibleIds !== null && count === 0 && !active}
                          aria-pressed={active}
                          onClick={() => onSelectCountry(active ? null : country.key)}
                          title={`${country.name}${country.kind === 'historical' ? ' (역사 국가)' : ''}${
                            visibleIds ? ` — 걸린 사건 중 ${count}건(전체 ${country.eventCount}건)` : ''
                          } — 눌러서 이 나라가 낀 사건만 보기`}
                        >
                          <span>
                            {country.flagEmoji ? `${country.flagEmoji} ` : ''}
                            {country.name}
                          </span>
                          <S.CountBadge $pct={(count / maxCount) * 100}>{count}</S.CountBadge>
                        </S.CountryButton>
                      </S.MatrixCountryCell>
                      {showRootColumn && (
                        <S.MatrixCell $hot={false}>
                          {country.inRoot ? (
                            <S.RoleMark
                              $color={S.toneColor(roleTone(country.rootRole), theme.mode)}
                              $hollow={roleTone(country.rootRole) === 'neutral'}
                              title={`상위 사건 — ${roleLabel(country.rootRole)}`}
                            />
                          ) : null}
                        </S.MatrixCell>
                      )}
                      {events.map((event) => {
                        const has = country.roleByEvent.has(event.id)
                        const role = country.roleByEvent.get(event.id) ?? null
                        return (
                          <S.MatrixCell
                            key={event.id}
                            style={boundaryStyle(event.id)}
                            $hot={hotId === event.id}
                            $dim={isDimmed(visibleIds, event.id)}
                            onMouseEnter={() => onHover(event.id)}
                            onMouseLeave={() => onHover(null)}
                            onClick={() => onOpen(event.id)}
                          >
                            {has && (
                              <S.RoleMark
                                $color={S.toneColor(roleTone(role), theme.mode)}
                                $hollow={roleTone(role) === 'neutral'}
                                title={`${event.title} — ${roleLabel(role, event.type)}`}
                                role="img"
                                aria-label={`${numberById.get(event.id)}번 ${event.title}: ${roleLabel(role, event.type)}`}
                              />
                            )}
                          </S.MatrixCell>
                        )
                      })}
                    </tr>
                  )
                })}
                {rootOnly.length >= 3 && (
                  <tr>
                    <S.RootOnlyCell colSpan={1 + (showRootColumn ? 1 : 0) + events.length}>
                      <S.RootOnlyToggle
                        type="button"
                        aria-expanded={rootOnlyOpen}
                        onClick={() => setRootOnlyOpen((open) => !open)}
                      >
                        <span aria-hidden="true">{rootOnlyOpen ? '▾' : '▸'}</span>
                        {rootOnlyOpen ? (
                          '하위에 안 나오는 나라 접기'
                        ) : (
                          <>
                            <strong>상위에만 걸린 나라 {foldedNames.length}곳</strong>
                            <S.Muted>
                              {foldedNames
                                .map((country) => `${country.flagEmoji ? `${country.flagEmoji} ` : ''}${country.name}`)
                                .join(' · ')}
                            </S.Muted>
                          </>
                        )}
                      </S.RootOnlyToggle>
                    </S.RootOnlyCell>
                  </tr>
                )}
              </tbody>
            </S.MatrixTable>
          </EdgeFadeScroll>
        </>
      )}
    </S.Panel>
  )
}

// ─── 분포 ──────────────────────────────────────────────────────────────────

/**
 * 세부 분야 + 시기 — 한 패널.
 *
 * 세부는 **정렬된 가로 막대**(세부마다 한 줄, 길이 = 건수, 누르면 거르기). 예전 한 줄 누적 막대는 구간 색을
 * 그 세부의 최다 분야 색으로 칠해, 1차대전처럼 세부 5개 중 3개가 '군사'면 같은 색 구간이 붙어 2px 틈으로만
 * 갈렸다 — 비율이 읽히지 않았고, 아래 범례 칩이 이미 같은 숫자를 말하고 있었다.
 *
 * 시기는 폭 전체 막대 — '진행 중'(옅게) 안에 '새로 시작'(진하게). 거르기가 걸리면 전체를 옅은 윤곽으로
 * 남기고 걸린 사건만 채운다(예전엔 거르기를 무시하고 전체만 그렸다).
 */
/**
 * 시기 띠 — 연표(간트) 바로 위, 같은 시간축에 선 얇은 분포. 예전엔 48줄 간트 아래(스크롤 1,800px 밑)에
 * 큰 검은 막대·'새 N' 두 줄 숫자·'최대 37건' 척도로 따로 서 있어, 시기를 골라 옮겨 가는 길잡이 노릇을 못 했다.
 * 막대는 상위 사건 분야 색(진행 중 = 옅게, 새로 시작 = 진하게), 숫자는 막대 위 하나만 — 나머지는 툴팁.
 */
function PeriodStrip({
  axis,
  bins,
  filtered,
  selectedPeriod,
  onSelectPeriod,
  accent,
}: {
  axis: GanttLayout
  bins: TimeBin[]
  filtered: boolean
  selectedPeriod: PeriodFilter | null
  onSelectPeriod?: (period: PeriodFilter | null) => void
  accent: string
}) {
  const maxActive = Math.max(1, ...bins.map((bin) => bin.active))
  const anySelected = selectedPeriod !== null
  return (
    <S.PeriodStrip id="overview-period" aria-labelledby="overview-period-title">
      <S.Scroll>
        <S.GanttGrid>
          <S.PeriodLabel>
            <S.PeriodTitle id="overview-period-title" title="칸을 누르면 아래 연표가 그 시기로 확대됩니다 · 다시 누르면 풀림">
              시기 분포
            </S.PeriodTitle>
            <S.PeriodLegend aria-hidden="true">
              <span>
                <S.PeriodSwatch style={{ background: withAlpha(accent, 0.28) }} />
                진행 중
              </span>
              <span>
                <S.PeriodSwatch style={{ background: withAlpha(accent, 0.82) }} />
                새로 시작
              </span>
              {filtered && (
                <span>
                  <S.PeriodSwatch $ghost />
                  거르기 전 전체
                </span>
              )}
            </S.PeriodLegend>
          </S.PeriodLabel>
          <div>
            <S.PeriodBars role="group" aria-label="시기별 하위 사건 — 진행 중과 새로 시작. 누르면 그 시기로 거른다">
              {bins.map((bin) => {
                const left = Math.max(0, axis.toPct(bin.from))
                const right = Math.min(100, axis.toPct(bin.to))
                const active = filtered ? bin.matchedActive : bin.active
                const started = filtered ? bin.matchedStarted : bin.started
                const isSelected = anySelected && Math.abs((selectedPeriod as PeriodFilter).from - bin.from) < 1e-3
                return (
                  <S.PeriodColumn
                    key={bin.label}
                    type="button"
                    style={{ left: `${left}%`, width: `${Math.max(0.3, right - left)}%` }}
                    data-selected={isSelected || undefined}
                    data-dim={(anySelected && !isSelected) || undefined}
                    $accent={accent}
                    aria-pressed={isSelected}
                    disabled={!onSelectPeriod || bin.active === 0}
                    onClick={() => onSelectPeriod?.(isSelected ? null : { from: bin.from, to: bin.to })}
                    aria-label={
                      filtered
                        ? `${bin.label}: 걸린 사건 중 진행 중 ${active}건·새로 시작 ${started}건 (전체 진행 중 ${bin.active}건)`
                        : `${bin.label}: 진행 중 ${active}건, 새로 시작 ${started}건`
                    }
                    title={
                      filtered
                        ? `${bin.label} — 걸린 사건 진행 중 ${active} · 새로 시작 ${started} (전체 ${bin.active})`
                        : `${bin.label} — 진행 중 ${active} · 새로 시작 ${started}`
                    }
                  >
                    {(active > 0 || (filtered && bin.active > 0)) && (
                      <S.PeriodCount aria-hidden="true">{active}</S.PeriodCount>
                    )}
                    {/* 바닥 8% — 1~3건짜리 시기가 선 한 줄로 사라지지 않게 */}
                    <S.PeriodStack style={{ height: bin.active === 0 ? 0 : `${8 + (bin.active / maxActive) * 64}%` }}>
                      {filtered && <S.GhostBar />}
                      <S.PeriodActive
                        style={{
                          height: `${bin.active === 0 ? 0 : (active / bin.active) * 100}%`,
                          background: withAlpha(accent, 0.28),
                        }}
                      >
                        <S.PeriodStarted
                          style={{ height: `${active === 0 ? 0 : (started / active) * 100}%`, background: withAlpha(accent, 0.82) }}
                        />
                      </S.PeriodActive>
                    </S.PeriodStack>
                  </S.PeriodColumn>
                )
              })}
            </S.PeriodBars>
            <S.HistogramTickRow aria-hidden="true">
              {axis.breaks.map((axisBreak) => (
                <S.AxisBreak key={axisBreak.from} title={axisBreak.label} style={{ left: `${axisBreak.pct}%` }}>
                  ≈
                </S.AxisBreak>
              ))}
              {axis.ticks.map((tick) => (
                <S.GanttTick key={`${tick.pct}-${tick.label}`} $align={tick.align} style={{ left: `${tick.pct}%` }}>
                  {tick.label}
                </S.GanttTick>
              ))}
            </S.HistogramTickRow>
          </div>
        </S.GanttGrid>
      </S.Scroll>
    </S.PeriodStrip>
  )
}

export function DistributionPanel({
  part,
  axis = null,
  matchedTypes = null,
  types,
  bins,
  selectedType,
  onSelectType,
  filtered = false,
  selectedPeriod = null,
  onSelectPeriod,
  domain = null,
}: {
  /** 상위 사건 분야 — 시기 띠 막대 색(간트 막대와 같은 계열) */
  domain?: string | null
  types: CountBar[]
  bins: TimeBin[]
  selectedType: string | null
  onSelectType: (key: string | null) => void
  /** 나라·세부 거르기가 걸렸나 — 시기 막대가 걸린 사건만 채운다 */
  filtered?: boolean
  /** 고른 시기 — 그 막대를 강조하고, 다시 누르면 푼다 */
  selectedPeriod?: PeriodFilter | null
  /** 시기 막대 누르기 → 그 시기에 진행 중이던 사건만 남긴다 */
  onSelectPeriod?: (period: PeriodFilter | null) => void
  /**
   * 어느 쪽을 그리나 — 조망 탭이 성격별로 갈리면서 시기는 '전개'(시간) 탭, 세부는 '구성' 탭으로 갔다.
   */
  part: 'types' | 'period'
  /**
   * 간트 축 — 주면 시기 막대를 간트와 **같은 시간축**(같은 제목 열 폭·같은 트랙)에 세운다. 바로 위 간트의
   * 막대 아래에 그 시기의 밀도가 오도록. 예전엔 칸을 폭에 고르게 나눠, 간트의 7월과 막대의 7월이 어긋났다.
   */
  axis?: GanttLayout | null
  /**
   * 거르기가 걸렸을 때 세부별 걸린 사건 수 — 막대를 걸린 몫만 채우고 전체는 윤곽으로 남긴다.
   * 예전엔 묶음을 골라도 이 패널만 20건 전체를 셌다(다른 패널은 12건).
   */
  matchedTypes?: Map<string, number> | null
}) {
  const theme = useTheme()
  const total = types.reduce((sum, bar) => sum + bar.count, 0)
  const maxType = Math.max(1, ...types.map((bar) => bar.count))
  const maxActive = Math.max(1, ...bins.map((bin) => bin.active))
  const colorOf = (bar: CountBar) => domainAccent(bar.domain, theme.mode)
  /* 간트 축이 있으면 연표 위 얇은 '시기 띠' — 고르면 아래 연표가 그 시기로 확대된다 */
  if (part === 'period' && axis && bins.length > 0) {
    return (
      <PeriodStrip
        axis={axis}
        bins={bins}
        filtered={filtered}
        selectedPeriod={selectedPeriod}
        onSelectPeriod={onSelectPeriod}
        accent={domainAccent(domain, theme.mode)}
      />
    )
  }
  return (
    <S.Panel $wide id={`overview-${part}`} aria-labelledby={`overview-${part}-title`}>
      <S.PanelHead>
        <S.PanelTitle id={`overview-${part}-title`}>{part === 'types' ? '세부 분야' : '시기 분포'}</S.PanelTitle>
        <S.PanelNote>
          {part === 'types'
            ? '어떤 일이 많았나 — 막대를 누르면 그 세부만 남는다'
            : '칸을 누르면 그 시기만'}
        </S.PanelNote>
      </S.PanelHead>

      {part !== 'types' ? null : total === 0 ? (
        <S.Empty>하위 사건이 없어 분포가 아직 없습니다.</S.Empty>
      ) : (
        <S.TypeBarList aria-label="세부 분야별 하위 사건 수">
          {types.map((bar) => {
            const active = selectedType === bar.key
            return (
              <li key={bar.key}>
                <S.TypeBarRow
                  type="button"
                  $active={active}
                  $dim={selectedType !== null && !active}
                  aria-pressed={active}
                  onClick={() => onSelectType(active ? null : bar.key)}
                >
                  <S.TypeBarName>
                    <S.CategoryDot $color={colorOf(bar)} aria-hidden="true" />
                    {bar.label}
                  </S.TypeBarName>
                  <S.TypeBarTrack aria-hidden="true">
                    {matchedTypes && (
                      <S.TypeBarGhost style={{ width: `${(bar.count / maxType) * 100}%` }} />
                    )}
                    <S.TypeBarFill
                      $color={colorOf(bar)}
                      $empty={matchedTypes !== null && (matchedTypes.get(bar.key) ?? 0) === 0}
                      style={{
                        width: `${(((matchedTypes ? matchedTypes.get(bar.key) : bar.count) ?? 0) / maxType) * 100}%`,
                      }}
                    />
                  </S.TypeBarTrack>
                  <S.TypeBarCount>
                    {matchedTypes ? (
                      <>
                        {matchedTypes.get(bar.key) ?? 0}
                        <S.Muted> / {bar.count}</S.Muted>
                      </>
                    ) : (
                      <>
                        {bar.count}
                        <S.Muted> · {Math.round((bar.count / Math.max(1, total)) * 100)}%</S.Muted>
                      </>
                    )}
                  </S.TypeBarCount>
                </S.TypeBarRow>
              </li>
            )
          })}
        </S.TypeBarList>
      )}

      {part === 'period' && bins.length > 0 && (
        <>
          <S.ChartLegend aria-hidden="true">
            <span>
              <S.LegendSwatch $tone="active" /> 그 시기에 진행 중
            </span>
            <span>
              <S.LegendSwatch $tone="started" /> 새로 시작
            </span>
            {filtered && (
              <span>
                <S.LegendSwatch $tone="ghost" /> 거르기 전 전체
              </span>
            )}
          </S.ChartLegend>
          {(() => {
          const histogram = (
          <S.Histogram
            role="group"
            aria-label="시기별 하위 사건 — 진행 중과 새로 시작. 누르면 그 시기로 거른다"
            $aligned={axis !== null}
          >
            {bins.map((bin) => {
              const left = axis ? Math.max(0, axis.toPct(bin.from)) : 0
              const right = axis ? Math.min(100, axis.toPct(bin.to)) : 0
              const placed = axis
                ? { position: 'absolute' as const, left: `${left}%`, width: `${Math.max(0.3, right - left)}%`, top: 0, bottom: 0, padding: '0 1px' }
                : undefined
              const active = filtered ? bin.matchedActive : bin.active
              const started = filtered ? bin.matchedStarted : bin.started
              const isSelected =
                selectedPeriod !== null && Math.abs(selectedPeriod.from - bin.from) < 1e-3
              return (
                <S.HistogramColumn
                  key={bin.label}
                  type="button"
                  style={placed}
                  $selected={isSelected}
                  aria-pressed={isSelected}
                  disabled={!onSelectPeriod || bin.active === 0}
                  onClick={() =>
                    onSelectPeriod?.(isSelected ? null : { from: bin.from, to: bin.to })
                  }
                  aria-label={
                    filtered
                      ? `${bin.label}: 걸린 사건 중 진행 중 ${active}건·새로 시작 ${started}건 (전체 진행 중 ${bin.active}건)`
                      : `${bin.label}: 진행 중 ${active}건, 새로 시작 ${started}건`
                  }
                  title={
                    filtered
                      ? `${bin.label} — 걸린 사건 진행 중 ${active} · 새로 시작 ${started} (전체 ${bin.active})`
                      : `${bin.label} — 진행 중 ${active} · 새로 시작 ${started}`
                  }
                >
                  {(active > 0 || (filtered && bin.active > 0)) && (
                    <S.HistogramCount aria-hidden="true">
                      {active}
                      {/* 전부 새로 시작이면 막대가 통째로 진한 색이라 '새 N'은 같은 말 반복 */}
                      {started > 0 && started !== active && <S.HistogramStarted>새 {started}</S.HistogramStarted>}
                    </S.HistogramCount>
                  )}
                  {/* 쌓음 높이 = 전체(거르기 전) — 그 안에서 걸린 몫을 바닥부터 채운다. 숫자는 막대 바로 위 */}
                  <S.HistogramStack style={{ height: `${(bin.active / maxActive) * 74}%` }}>
                    {filtered && <S.GhostBar />}
                    <S.ActiveBar $pct={bin.active === 0 ? 0 : (active / bin.active) * 100}>
                      <S.StartedBar $pct={active === 0 ? 0 : (started / active) * 100} />
                    </S.ActiveBar>
                  </S.HistogramStack>
                </S.HistogramColumn>
              )
            })}
          </S.Histogram>
          )
          if (!axis) return histogram
          // 간트와 같은 격자 — 왼쪽 제목 열 자리에 척도, 오른쪽 트랙에 막대와 간트 눈금
          return (
            <S.Scroll>
              <S.GanttGrid>
                <S.HistogramScale aria-hidden="true">
                  <span title="막대 높이 = 그 시기에 진행 중인 하위 사건 수">최대 {maxActive}건</span>
                </S.HistogramScale>
                <div>
                  {histogram}
                  <S.HistogramTickRow aria-hidden="true">
                    {axis.breaks.map((axisBreak) => (
                      <S.AxisBreak key={axisBreak.from} title={axisBreak.label} style={{ left: `${axisBreak.pct}%` }}>
                        ≈
                      </S.AxisBreak>
                    ))}
                    {axis.ticks.map((tick) => (
                      <S.GanttTick key={`${tick.pct}-${tick.label}`} $align={tick.align} style={{ left: `${tick.pct}%` }}>
                        {tick.label}
                      </S.GanttTick>
                    ))}
                  </S.HistogramTickRow>
                </div>
              </S.GanttGrid>
            </S.Scroll>
          )
          })()}
          {axis ? null : bins.length <= 16 ? (
            <S.HistogramLabels aria-hidden="true">
              {bins.map((bin) => (
                <span key={bin.label}>{bin.label}</span>
              ))}
            </S.HistogramLabels>
          ) : (
            <S.HistogramAxis aria-hidden="true">
              <span>{bins[0].label}</span>
              <span>{bins[Math.floor(bins.length / 2)].label}</span>
              <span>{bins[bins.length - 1].label}</span>
            </S.HistogramAxis>
          )}
        </>
      )}
    </S.Panel>
  )
}

// ─── 인물·진영·수치 ────────────────────────────────────────────────────────

export function PersonsPanel({
  persons,
  numberById,
  visibleIds = null,
  wide = false,
  onOpen,
  onPersonClick,
}: {
  persons: PersonAggregate[]
  numberById: Map<string, string>
  visibleIds?: Set<string> | null
  onOpen: (id: string) => void
  /** 이름 → 인물 모달. 없으면 이름은 글자로만 */
  onPersonClick?: (personId: string) => void
  /** 짝(진영·수치)이 접혀 혼자 설 때는 한 줄을 다 쓴다 — 오른쪽 반이 비지 않게 */
  wide?: boolean
}) {
  const shownPersons = visibleIds
    ? persons
        .map((item) => ({
          ...item,
          events: item.events.filter((ev) => !numberById.has(ev.id) || visibleIds.has(ev.id)),
        }))
        .filter((item) => item.events.length > 0)
    : persons
  return (
    <S.Panel $wide={wide} id="overview-people" aria-labelledby="overview-persons-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-persons-title">인물</S.PanelTitle>
        <S.PanelNote>{shownPersons.length > 0 ? `${shownPersons.length}명 · 많이 나오는 순` : ''}</S.PanelNote>
      </S.PanelHead>
      {shownPersons.length === 0 ? (
        <S.Empty>하위 사건에 참여 인물이 아직 없습니다.</S.Empty>
      ) : (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">인물</th>
                <th scope="col">나오는 사건</th>
              </tr>
            </thead>
            <tbody>
              {shownPersons.map(({ person, events, causalDeath }) => {
                const displayName = getPersonDisplayName({
                  name: person.name ?? '',
                  surname: person.surname,
                  middleName: person.middleName,
                  nameDisplayOrder: person.nameDisplayOrder,
                  country: { defaultNameDisplayOrder: person.defaultNameDisplayOrder },
                })
                return (
                <tr key={person.personId}>
                  <td>
                    <OverviewPersonNameWrap>
                      {onPersonClick ? (
                        <S.RowTitleButton
                          type="button"
                          onClick={() => onPersonClick(person.personId)}
                          aria-label={`${displayName} 인물 정보 열기`}
                        >
                          {displayName}
                        </S.RowTitleButton>
                      ) : (
                        displayName
                      )}
                      {causalDeath && (
                        <OverviewDeathPill
                          title={
                            [
                              `${causalDeath.eventTitle} — ${causalDeath.label}`,
                              causalDeath.dateLabel,
                              causalDeath.cause,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          }
                        >
                          <LuFlower2 size={10.5} aria-hidden />
                          <span>
                            {causalDeath.label}
                            {causalDeath.dateLabel ? ` · ${causalDeath.dateLabel}` : ''}
                          </span>
                        </OverviewDeathPill>
                      )}
                    </OverviewPersonNameWrap>
                  </td>
                  <td>
                    {events.map((eventItem, index) => {
                      const eventKilled = Boolean(
                        eventItem.deathAtEvent && eventItem.deathAtEvent.violent !== false,
                      )
                      return (
                        <span key={eventItem.id}>
                          {index > 0 && ', '}
                          <S.RowTitleButton
                            type="button"
                            onClick={() => onOpen(eventItem.id)}
                            style={{ whiteSpace: 'normal' }}
                          >
                            {numberById.has(eventItem.id) ? `${numberById.get(eventItem.id)}. ` : ''}
                            {eventItem.title}
                          </S.RowTitleButton>
                          {(eventItem.role || eventKilled) && (
                            <S.Muted>
                              {' ('}
                              {[
                                eventItem.role,
                                eventKilled ? eventItem.deathAtEvent?.label : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                              {')'}
                            </S.Muted>
                          )}
                        </span>
                      )
                    })}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
    </S.Panel>
  )
}

const OverviewPersonNameWrap = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
`

const OverviewDeathPill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3.5px;
  padding: 1px 7px;
  border-radius: ${RADIUS.PILL};
  font-size: 10.5px;
  font-weight: 700;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e4e4e7' : '#27272a')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(244, 244, 245, 0.09)' : 'rgba(24, 24, 27, 0.055)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(244, 244, 245, 0.2)' : 'rgba(24, 24, 27, 0.16)'};
  cursor: ${({ title }) => (title ? 'help' : 'default')};
`

export function MilitaryUnitsPanel({
  units,
  numberById,
  visibleIds = null,
  selectedUnitId = null,
  onSelectUnit,
  onOpen,
  wide = false,
}: {
  units: MilitaryUnitAggregate[]
  numberById: Map<string, string>
  visibleIds?: Set<string> | null
  selectedUnitId?: string | null
  onSelectUnit?: (unitId: string | null) => void
  onOpen: (id: string) => void
  wide?: boolean
}) {
  const shownUnits = visibleIds
    ? units
        .map((unitItem) => ({
          ...unitItem,
          events: unitItem.events.filter((ev) => !numberById.has(ev.id) || visibleIds.has(ev.id)),
        }))
        .filter((unitItem) => unitItem.events.length > 0 || unitItem.militaryUnitId === selectedUnitId)
    : units
  return (
    <S.Panel $wide={wide} id="overview-units" aria-labelledby="overview-units-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-units-title">참전 군사 부대</S.PanelTitle>
        <S.PanelNote>
          {shownUnits.length > 0
            ? `${shownUnits.length}개 부대 · 부대명을 누르면 그 부대가 참전한 전투만 거르고, ↗를 누르면 부대 총람 상세로 이동합니다`
            : ''}
        </S.PanelNote>
      </S.PanelHead>
      {shownUnits.length === 0 ? (
        <S.Empty>하위 사건에 등록된 참전 군사 부대가 아직 없습니다.</S.Empty>
      ) : (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">부대 · 편제</th>
                <th scope="col">소속 진영</th>
                <th scope="col">참전 전투 ({shownUnits.reduce((sum, item) => sum + item.events.length, 0)})</th>
              </tr>
            </thead>
            <tbody>
              {shownUnits.map((unitItem) => {
                const isSelected = selectedUnitId === unitItem.militaryUnitId
                const typeLabel = unitItem.unitType
                  ? militaryUnitTypeLabelKo(unitItem.unitType)
                  : null
                return (
                  <tr
                    key={unitItem.militaryUnitId}
                    style={
                      isSelected
                        ? { background: 'rgba(128, 128, 128, 0.08)' }
                        : undefined
                    }
                  >
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <S.RowTitleButton
                          type="button"
                          onClick={() =>
                            onSelectUnit?.(isSelected ? null : unitItem.militaryUnitId)
                          }
                          title="이 부대가 참전한 전투만 조망 전체에서 거르기"
                          style={{ fontWeight: isSelected ? 700 : 600 }}
                        >
                          ⚔️ {unitItem.name}
                        </S.RowTitleButton>
                        {typeLabel && <S.Muted>({typeLabel})</S.Muted>}
                        <Link
                          to={pathKeys.militaryUnitDetail(unitItem.militaryUnitId)}
                          title={`${unitItem.name} 부대 상세 대시보드 열기`}
                          style={{ fontSize: 11, textDecoration: 'none' }}
                        >
                          상세 ↗
                        </Link>
                      </div>
                    </td>
                    <td>
                      <S.SideChip $color={unitItem.sideColor ?? '#6e6e6e'}>
                        {unitItem.sideName}
                      </S.SideChip>
                    </td>
                    <td>
                      {unitItem.events.map((ev, index) => {
                        const roleText =
                          ev.role && ev.role in SIDE_UNIT_ROLE_LABEL
                            ? SIDE_UNIT_ROLE_LABEL[ev.role as keyof typeof SIDE_UNIT_ROLE_LABEL]
                            : null
                        return (
                          <span key={ev.id}>
                            {index > 0 && ', '}
                            <S.RowTitleButton
                              type="button"
                              onClick={() => onOpen(ev.id)}
                              style={{ whiteSpace: 'normal' }}
                            >
                              {numberById.has(ev.id) ? `${numberById.get(ev.id)}. ` : ''}
                              {ev.title}
                            </S.RowTitleButton>
                            {roleText && <S.Muted> ({roleText})</S.Muted>}
                          </span>
                        )
                      })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
    </S.Panel>
  )
}

interface OverviewDeployedUnitItem {
  id: string
  militaryUnitId: string
  name: string
  unitType: string | null
  role: string | null
}

interface OverviewDeployedWeaponItem {
  id: string
  assetName: string
  quantity: number | null
}

interface OverviewSideEntry {
  id: string
  name: string
  color?: string | null
  sortOrder?: number | null
  outcome?: string | null
  outcomeNote?: string | null
  deployedUnits?: OverviewDeployedUnitItem[]
  deployedWeapons?: OverviewDeployedWeaponItem[]
  countries?: Array<{ name?: string | null }>
}

function parseSingleMetricChunk(text: string): number | null {
  const cleaned = text.replace(/약|추정|최소|최대|이상|이하/g, '').trim()
  const regex = /(\d[\d,]*(?:\.\d+)?)\s*(억|백만|만|천)?/g
  const matches = [...cleaned.matchAll(regex)]
  if (matches.length === 0) return null

  const hasUnit = matches.some((m) => Boolean(m[2]))
  if (hasUnit) {
    let total = 0
    for (const m of matches) {
      const raw = Number.parseFloat(m[1]!.replace(/,/g, ''))
      if (!Number.isFinite(raw)) continue
      const unit = m[2]
      const mult =
        unit === '억'
          ? 1e8
          : unit === '백만'
            ? 1e6
            : unit === '만'
              ? 1e4
              : unit === '천'
                ? 1e3
                : 1
      total += raw * mult
    }
    return total > 0 ? total : null
  }

  const first = Number.parseFloat(matches[0]![1]!.replace(/,/g, ''))
  return Number.isFinite(first) && first > 0 ? first : null
}

/** 수치 표시 문자열에서 비례 막대용 대표 실수 추출 ("40,000~60,000명" → 50000, "12.5만" → 125000) */
function parseMetricNumericValue(display: string): number | null {
  if (!display) return null
  const rangeParts = display.split(/\s*(?:[~–—]|(?<=\d|[만억천백])\s*-\s*(?=\d))\s*/)
  if (rangeParts.length === 2) {
    const low = parseSingleMetricChunk(rangeParts[0]!)
    const high = parseSingleMetricChunk(rangeParts[1]!)
    if (low != null && high != null) return (low + high) / 2
  }
  return parseSingleMetricChunk(display)
}

/**
 * 진영 · 수치 — 다른 패널과 **같은 번호**를 달고, 제목을 누르면 사건 모달이 열리며, 마우스를 올리면
 * 세 패널이 함께 칠해진다. 예전엔 제목 글자뿐이라 이 패널만 번호 체계 밖에 있었다.
 * 줄 순서도 번호순(상위 사건 자신은 맨 위 '상위').
 */
export function SidesMetricsPanel({
  root,
  descendants,
  metrics,
  numberById,
  visibleIds = null,
  wide = false,
  hotId,
  onHover,
  onOpen,
}: HoverProps & {
  root: EventOverviewNode
  descendants: EventOverviewNode[]
  metrics: MetricRow[]
  numberById: Map<string, string>
  visibleIds?: Set<string> | null
  wide?: boolean
}) {
  const theme = useTheme()
  const mode = theme.mode === 'dark' ? 'dark' : 'light'

  /** 상위 = 0, 하위 = 전개 번호, 번호 없는 것(이론상 없음)은 맨 뒤 */
  const orderOf = (id: string) => (id === root.id ? '0' : (numberById.get(id) ?? '99999'))
  const filteredDescendants = visibleIds
    ? descendants.filter((node) => visibleIds.has(node.id))
    : descendants
  const withSides = [root, ...filteredDescendants]
    .filter((node) => node.sides.length > 0)
    .sort((left, right) => compareOutline(orderOf(left.id), orderOf(right.id)))
  const sortedMetrics = metrics
    .filter((row) => !visibleIds || row.eventId === root.id || visibleIds.has(row.eventId))
    .map((row, index) => ({ row, index }))
    .sort(
      (left, right) =>
        compareOutline(orderOf(left.row.eventId), orderOf(right.row.eventId)) || left.index - right.index,
    )
    .map(({ row }) => row)

  // 사건별 진영명·참전국 → 진영 대표 색상 매핑
  const sideColorByEvent = new Map<string, Map<string, string>>()
  for (const node of [root, ...descendants]) {
    const rawSides = (node.sides ?? []) as OverviewSideEntry[]
    if (rawSides.length === 0) continue
    const map = new Map<string, string>()
    for (const side of withSideColors(rawSides)) {
      if (side.name) map.set(side.name, side.color)
      for (const c of side.countries ?? []) {
        if (c.name && !map.has(c.name)) map.set(c.name, side.color)
      }
    }
    sideColorByEvent.set(node.id, map)
  }

  // 비례 비교 기준값: 같은 사건·같은 항목 내 대립 진영(또는 참전국)이 2개 이상이면 맞대결 기준, 아니면 동일 항목 전체 최대값
  const numericValues = sortedMetrics.map((row) => parseMetricNumericValue(row.display))
  const headToHeadStats = new Map<string, { max: number; sum: number; count: number }>()
  const metricWideMax = new Map<string, number>()

  sortedMetrics.forEach((row, idx) => {
    const val = numericValues[idx]
    if (val == null || val <= 0) return
    const scopeKind = row.subjectKind === 'EVENT' ? 'EVENT' : 'OPPOSING'
    const key = `${row.eventId}::${row.metricName}::${scopeKind}`
    const cur = headToHeadStats.get(key) ?? { max: 0, sum: 0, count: 0 }
    cur.max = Math.max(cur.max, val)
    cur.sum += val
    cur.count += 1
    headToHeadStats.set(key, cur)

    metricWideMax.set(
      row.metricName,
      Math.max(metricWideMax.get(row.metricName) ?? 0, val),
    )
  })

  /** 번호 칸 + 제목 칸 — 상위는 모달 대상이 아니라 글자로만 */
  const renderEventCells = (id: string, title: string) =>
    id === root.id ? (
      <>
        <td>
          <S.Muted>상위</S.Muted>
        </td>
        <td>{title}</td>
      </>
    ) : (
      <>
        <td>
          <S.Muted>{numberById.get(id) ?? '—'}</S.Muted>
        </td>
        <td>
          <S.RowTitleButton
            type="button"
            style={{ whiteSpace: 'normal' }}
            onClick={(clickEvent) => {
              // 줄 클릭과 겹쳐 두 번 열리지 않게
              clickEvent.stopPropagation()
              onOpen(id)
            }}
          >
            {title}
          </S.RowTitleButton>
        </td>
      </>
    )
  const rowProps = (id: string) =>
    id === root.id
      ? { $hot: false, style: { cursor: 'default' } }
      : {
          $hot: hotId === id,
          onMouseEnter: () => onHover(id),
          onMouseLeave: () => onHover(null),
          onClick: () => onOpen(id),
        }

  return (
    <S.Panel $wide={wide} id="overview-sides" aria-labelledby="overview-sides-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-sides-title">진영 · 수치</S.PanelTitle>
      </S.PanelHead>
      {withSides.length === 0 ? (
        <S.Empty>진영이 나뉜 사건이 아직 없습니다.</S.Empty>
      ) : (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">사건</th>
                <th scope="col">진영</th>
              </tr>
            </thead>
            <tbody>
              {withSides.map((node) => (
                <S.ChecklistRow key={node.id} {...rowProps(node.id)}>
                  {renderEventCells(node.id, node.title)}
                  <td>
                    {/* 진영마다 그 진영 색 칩 + 승패 결과 + 투입 부대 요약 */}
                    <S.SideChips>
                      {withSideColors((node.sides ?? []) as OverviewSideEntry[]).map((side, index) => {
                        const outcomeText =
                          side.outcome && side.outcome in SIDE_OUTCOME_LABEL
                            ? SIDE_OUTCOME_LABEL[side.outcome as keyof typeof SIDE_OUTCOME_LABEL]
                            : null
                        const units = side.deployedUnits ?? []
                        return (
                          <Fragment key={side.id}>
                            {index > 0 && <S.SideVersus aria-label="대">↔</S.SideVersus>}
                            <S.SideChip
                              $color={side.color}
                              title={
                                [
                                  outcomeText
                                    ? `${outcomeText}${side.outcomeNote ? ` (${side.outcomeNote})` : ''}`
                                    : null,
                                  units.length > 0
                                    ? `투입 부대 ${units.length}개: ${units
                                        .map((unitItem) => {
                                          const typeLabel = unitItem.unitType
                                            ? militaryUnitTypeLabelKo(unitItem.unitType)
                                            : null
                                          const roleText =
                                            unitItem.role && unitItem.role in SIDE_UNIT_ROLE_LABEL
                                              ? SIDE_UNIT_ROLE_LABEL[unitItem.role as keyof typeof SIDE_UNIT_ROLE_LABEL]
                                              : null
                                          const meta = [typeLabel, roleText].filter(Boolean).join('·')
                                          return meta ? `${unitItem.name}(${meta})` : unitItem.name
                                        })
                                        .join(', ')}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' — ') || undefined
                              }
                            >
                              {side.name}
                              {outcomeText ? ` · ${outcomeText}` : ''}
                              {units.length > 0 ? ` (부대 ${units.length})` : ''}
                            </S.SideChip>
                          </Fragment>
                        )
                      })}
                    </S.SideChips>
                    {(() => {
                      const typedSides = (node.sides ?? []) as OverviewSideEntry[]
                      const allUnits = typedSides.flatMap((side) => side.deployedUnits ?? [])
                      const allWeapons = typedSides.flatMap((side) => side.deployedWeapons ?? [])
                      const extNode = node as typeof node & {
                        contextLinks?: Array<{ id: string; entityName: string }>
                      }
                      const ctxLinks: Array<{ id: string; entityName: string }> =
                        extNode.contextLinks ?? []
                      if (allUnits.length === 0 && allWeapons.length === 0 && ctxLinks.length === 0) {
                        return null
                      }
                      return (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 6px', marginTop: 4, fontSize: 11 }}>
                          {allUnits.slice(0, 6).map((unitItem) => (
                            <Link
                              key={unitItem.id}
                              to={pathKeys.militaryUnitDetail(unitItem.militaryUnitId)}
                              onClick={(clickEvent) => clickEvent.stopPropagation()}
                              style={{ textDecoration: 'none', color: 'inherit', opacity: 0.85 }}
                              title="부대 상세로 이동"
                            >
                              ⚔️ {unitItem.name}
                            </Link>
                          ))}
                          {allUnits.length > 6 && <S.Muted>+{allUnits.length - 6}부대</S.Muted>}
                          {allWeapons.slice(0, 4).map((weaponItem) => (
                            <S.Muted key={weaponItem.id}>
                              🛡️ {weaponItem.assetName}
                              {weaponItem.quantity != null ? `(${weaponItem.quantity.toLocaleString()})` : ''}
                            </S.Muted>
                          ))}
                          {ctxLinks.slice(0, 3).map((ctxItem) => (
                            <S.Muted key={ctxItem.id}>🌐 {ctxItem.entityName}</S.Muted>
                          ))}
                        </div>
                      )
                    })()}
                  </td>
                </S.ChecklistRow>
              ))}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
      {sortedMetrics.length === 0 ? (
        <S.Empty>사상자·병력 같은 수치가 아직 없습니다 — 사건 전체·진영·참여국 어디에도.</S.Empty>
      ) : (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">사건</th>
                <th scope="col">누구</th>
                <th scope="col">항목</th>
                <th scope="col">값 · 비례 비교</th>
              </tr>
            </thead>
            <tbody>
              {sortedMetrics.map((row, index) => {
                const numVal = numericValues[index]
                const eventSideMap = sideColorByEvent.get(row.eventId)
                const matchedSideColor =
                  row.subject && eventSideMap
                    ? (eventSideMap.get(row.subject) ?? null)
                    : null
                const barColor = matchedSideColor ?? ledgerAccent(mode)

                const scopeKind = row.subjectKind === 'EVENT' ? 'EVENT' : 'OPPOSING'
                const groupStat = headToHeadStats.get(
                  `${row.eventId}::${row.metricName}::${scopeKind}`,
                )
                const isOpposingComparison =
                  scopeKind === 'OPPOSING' && (groupStat?.count ?? 0) >= 2
                const scaleMax = isOpposingComparison
                  ? (groupStat?.max ?? 0)
                  : (metricWideMax.get(row.metricName) ?? groupStat?.max ?? 0)
                const barPct =
                  numVal != null && numVal > 0 && scaleMax > 0
                    ? Math.max(5, Math.min(100, Math.round((numVal / scaleMax) * 100)))
                    : null
                const sharePct =
                  isOpposingComparison &&
                  numVal != null &&
                  groupStat &&
                  groupStat.sum > 0
                    ? Math.round((numVal / groupStat.sum) * 100)
                    : null

                return (
                  <S.ChecklistRow
                    key={`${row.eventId}-${row.metricName}-${index}`}
                    {...rowProps(row.eventId)}
                  >
                    {renderEventCells(row.eventId, row.eventTitle)}
                    <td>
                      {row.subject ? (
                        matchedSideColor ? (
                          <S.SideChip $color={matchedSideColor}>
                            {row.subject}
                          </S.SideChip>
                        ) : (
                          row.subject
                        )
                      ) : (
                        <S.Muted>사건 전체</S.Muted>
                      )}
                    </td>
                    <td>{row.metricName}</td>
                    <td>
                      {barPct != null ? (
                        <MetricCompareCell>
                          <MetricBarTrack aria-hidden="true">
                            <MetricBarFill
                              style={{
                                width: `${barPct}%`,
                                background: withAlpha(
                                  barColor,
                                  mode === 'dark' ? 0.72 : 0.78,
                                ),
                                borderRight: `2px solid ${barColor}`,
                              }}
                            />
                          </MetricBarTrack>
                          <MetricValueText>
                            <strong>{row.display}</strong>
                            {sharePct != null && (
                              <MetricShareBadge $color={barColor}>
                                {sharePct}%
                              </MetricShareBadge>
                            )}
                          </MetricValueText>
                        </MetricCompareCell>
                      ) : (
                        <MetricValueOnly>{row.display}</MetricValueOnly>
                      )}
                    </td>
                  </S.ChecklistRow>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
    </S.Panel>
  )
}

const CONTEXT_KIND_LABELS: Record<
  ContextLinkAggregate['entityKind'],
  { icon: string; label: string }
> = {
  LAW: { icon: '📜', label: '법령·작전지침' },
  SOCIAL_PHENOMENON: { icon: '🌀', label: '사회현상·사상' },
  NATURAL_FEATURE: { icon: '⛰️', label: '자연지형·하천' },
  INFRASTRUCTURE: { icon: '🛤️', label: '인프라·방어선' },
  CLIMATE: { icon: '❄️', label: '기후·기상' },
  RESOURCE: { icon: '🛢️', label: '자원·전략물자' },
  COMPANY_FACILITY: { icon: '🏭', label: '군수공장·시설' },
}

const CONTEXT_ROLE_LABELS: Record<string, string> = {
  OBJECTIVE: '목표',
  OBSTACLE: '제약·장애',
  INSTRUMENT: '수단·도구',
  CAUSE: '원인',
  BACKGROUND: '배경',
  OUTCOME: '결과',
  OTHER: '맥락',
}

const WEAPON_KIND_LABELS: Record<
  DeployedWeaponAggregate['assetKind'],
  { icon: string; label: string }
> = {
  GROUND_VEHICLE: { icon: '🛡️', label: '기갑·차량' },
  AIRCRAFT: { icon: '✈️', label: '항공기' },
  WEAPON: { icon: '🔫', label: '화포·보병화기' },
  NAVAL_VESSEL: { icon: '🚢', label: '함선' },
}

export function ContextAndWeaponsPanel({
  contextLinks,
  weapons,
  rootId,
  numberById,
  visibleIds = null,
  onOpen,
  wide = false,
}: {
  contextLinks: ContextLinkAggregate[]
  weapons: DeployedWeaponAggregate[]
  rootId: string
  numberById: Map<string, string>
  visibleIds?: Set<string> | null
  onOpen: (id: string) => void
  wide?: boolean
}) {
  const shownContexts = visibleIds
    ? contextLinks
        .map((item) => ({
          ...item,
          events: item.events.filter((ev) => ev.id === rootId || visibleIds.has(ev.id)),
        }))
        .filter((item) => item.events.length > 0)
    : contextLinks

  const shownWeapons = visibleIds
    ? weapons
        .map((item) => ({
          ...item,
          events: item.events.filter((ev) => ev.id === rootId || visibleIds.has(ev.id)),
        }))
        .filter((item) => item.events.length > 0)
    : weapons

  if (shownContexts.length === 0 && shownWeapons.length === 0) return null

  return (
    <S.Panel $wide={wide} id="overview-context-weapons" aria-labelledby="overview-context-weapons-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-context-weapons-title">
          다차원 초유기체 맥락 · 핵심 투입 병기
        </S.PanelTitle>
        <S.PanelNote>
          {[
            shownContexts.length > 0 ? `7대 도메인 맥락 ${shownContexts.length}건` : null,
            shownWeapons.length > 0 ? `투입 병기·장비 ${shownWeapons.length}종` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </S.PanelNote>
      </S.PanelHead>

      {shownContexts.length > 0 && (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">도메인</th>
                <th scope="col">맥락 항목</th>
                <th scope="col">작용한 사건 · 역할</th>
              </tr>
            </thead>
            <tbody>
              {shownContexts.map((item) => {
                const kindMeta = CONTEXT_KIND_LABELS[item.entityKind]
                return (
                  <tr key={item.key}>
                    <td>
                      <S.Muted>
                        {kindMeta.icon} {kindMeta.label}
                      </S.Muted>
                    </td>
                    <td>
                      <strong>{item.entityName}</strong>
                    </td>
                    <td>
                      {item.events.map((ev, index) => {
                        const roleText = CONTEXT_ROLE_LABELS[ev.role] ?? ev.role
                        return (
                          <span key={`${ev.id}-${ev.role}-${index}`}>
                            {index > 0 && ', '}
                            {ev.id === rootId ? (
                              <span>[상위] {ev.title}</span>
                            ) : (
                              <S.RowTitleButton
                                type="button"
                                onClick={() => onOpen(ev.id)}
                                style={{ whiteSpace: 'normal' }}
                              >
                                {numberById.has(ev.id) ? `${numberById.get(ev.id)}. ` : ''}
                                {ev.title}
                              </S.RowTitleButton>
                            )}
                            <S.Muted>
                              {' '}
                              ({roleText}
                              {ev.sideName ? ` · ${ev.sideName}` : ''})
                            </S.Muted>
                          </span>
                        )
                      })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}

      {shownWeapons.length > 0 && (
        <S.Scroll>
          <S.Table>
            <thead>
              <tr>
                <th scope="col">병기·장비</th>
                <th scope="col">운용 진영</th>
                <th scope="col">투입 사건 · 수량</th>
              </tr>
            </thead>
            <tbody>
              {shownWeapons.map((item) => {
                const kindMeta = WEAPON_KIND_LABELS[item.assetKind]
                return (
                  <tr key={item.key}>
                    <td>
                      {kindMeta.icon} <strong>{item.assetName}</strong>{' '}
                      <S.Muted>({kindMeta.label})</S.Muted>
                    </td>
                    <td>
                      <S.SideChip $color={item.sideColor ?? '#6e6e6e'}>{item.sideName}</S.SideChip>
                    </td>
                    <td>
                      {item.events.map((ev, index) => (
                        <span key={`${ev.id}-${index}`}>
                          {index > 0 && ', '}
                          {ev.id === rootId ? (
                            <span>[상위] {ev.title}</span>
                          ) : (
                            <S.RowTitleButton
                              type="button"
                              onClick={() => onOpen(ev.id)}
                              style={{ whiteSpace: 'normal' }}
                            >
                              {numberById.has(ev.id) ? `${numberById.get(ev.id)}. ` : ''}
                              {ev.title}
                            </S.RowTitleButton>
                          )}
                          {ev.quantity != null && (
                            <S.Muted> ({ev.quantity.toLocaleString()}기)</S.Muted>
                          )}
                        </span>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </S.Table>
        </S.Scroll>
      )}
    </S.Panel>
  )
}

// ─── 기록 점검표 ───────────────────────────────────────────────────────────

const CHECK_MARK = { full: '●', partial: '◐', empty: '–', na: '·' } as const
const CHECK_TEXT = { full: '채움', partial: '일부', empty: '비어 있음', na: '이 갈래엔 해당 없음' } as const

export function ChecklistPanel({
  selectedGroup = null,
  onSelectGroup,
  grouping,
  order,
  onOrderChange,
  events,
  numberById,
  visibleIds,
  hotId,
  onHover,
  onOpen,
}: HoverProps & {
  /** 번호순 | 빈 칸 많은 순 — 점검은 '어디부터 채울까'라서 뒤쪽이 자주 필요하다(URL ?order=) */
  order: 'number' | 'gaps'
  onOrderChange: (order: 'number' | 'gaps') => void
  /** 번호순일 때 묶음마다 머리 줄(묶음 이름·평균 채움) */
  grouping: OverviewGrouping
  /** 고른 묶음(?group=) — 묶음별 채움 요약에서 강조 */
  selectedGroup?: string | null
  /** 묶음별 채움 요약의 줄을 누르면 그 묶음으로 거른다 */
  onSelectGroup?: (key: string | null) => void
  events: EventOverviewNode[]
  numberById: Map<string, string>
  visibleIds: Set<string> | null
}) {
  const filtered = visibleIds ? events.filter((event) => visibleIds.has(event.id)) : events
  const scored = filtered.map((event) => {
    const checks = checkNode(event)
    return { event, checks, score: checkScore(checks) }
  })
  const shown =
    order === 'gaps'
      ? [...scored].sort((left, right) => left.score.pct - right.score.pct)
      : scored
  const emptyCounts = emptyCountByColumn(filtered)
  const applicableCounts = applicableCountByColumn(filtered)
  const theme = useTheme()
  /** 묶음 머리 줄 — 번호순에서만(빈 칸 순은 묶음을 가로질러 섞인다). 줄 시작 index → 머리 */
  const groupHeadAt = new Map<number, { label: string; color: string | null; count: number; avg: number }>()
  if (order === 'number' && grouping.groups.length > 0) {
    const groupById = new Map(grouping.groups.map((group) => [group.id, group]))
    for (const run of groupRuns(
      shown.map((item) => item.event.id),
      grouping,
    )) {
      const slice = shown.slice(run.start, run.start + run.length)
      const group = run.groupId ? groupById.get(run.groupId) : undefined
      groupHeadAt.set(run.start, {
        label: group ? group.title : '개별 사건',
        color: group ? S.groupColor(group.index, theme.mode) : null,
        // 묶음 칩·간트 꼬리표와 같은 수 — 묶음 자신은 세지 않는다
        count: slice.filter((item) => item.event.id !== run.groupId).length,
        avg: Math.round(slice.reduce((sum, item) => sum + item.score.pct, 0) / Math.max(1, slice.length)),
      })
    }
  }
  /**
   * 묶음별 채움 요약 — 어느 묶음부터 채울지. 거르기와 무관하게 전체에서 센다(고르는 자리라서).
   * 가장 많이 빈 칸 하나를 함께 말한다('인물 11칸 빔').
   */
  const groupFill =
    grouping.groups.length === 0
      ? []
      : [
          ...grouping.groups.map((group) => ({
            key: group.id,
            label: group.title,
            color: S.groupColor(group.index, theme.mode),
            ids: [group.id, ...group.memberIds],
          })),
          ...(grouping.singleIds.length > 0
            ? [{ key: SINGLES_GROUP_KEY, label: '개별 사건', color: null, ids: grouping.singleIds }]
            : []),
        ].map((entry) => {
          const nodes = events.filter((event) => entry.ids.includes(event.id))
          const scores = nodes.map((node) => checkScore(checkNode(node)).pct)
          const empties = emptyCountByColumn(nodes)
          const worst = CHECK_COLUMNS.map((column) => ({ column, empty: empties[column.key] }))
            .filter((item) => item.empty > 0)
            .sort((left, right) => right.empty - left.empty)[0]
          return {
            ...entry,
            // 묶음 칩·간트 꼬리표와 같은 수 — 묶음 자신은 세지 않는다(채움 평균에는 넣는다)
            count: nodes.filter((node) => node.id !== entry.key).length,
            avg: Math.round(scores.reduce((sum, pct) => sum + pct, 0) / Math.max(1, scores.length)),
            worst: worst ? `${worst.column.label} ${worst.empty}건 빔` : '빈 칸 없음',
          }
        })
  return (
    <S.Panel $wide id="overview-checklist" aria-labelledby="overview-checklist-title">
      <S.PanelHead>
        <S.PanelTitle id="overview-checklist-title">기록 점검</S.PanelTitle>
        <S.ViewSwitch role="group" aria-label="점검표 순서">
          <S.ViewSwitchItem
            type="button"
            $active={order === 'number'}
            aria-pressed={order === 'number'}
            onClick={() => onOrderChange('number')}
          >
            번호순
          </S.ViewSwitchItem>
          <S.ViewSwitchItem
            type="button"
            $active={order === 'gaps'}
            aria-pressed={order === 'gaps'}
            onClick={() => onOrderChange('gaps')}
          >
            빈 칸 많은 순
          </S.ViewSwitchItem>
        </S.ViewSwitch>
        <S.PanelNote style={{ flexBasis: '100%' }}>
          ● 채움 · ◐ 일부(연·월만 아는 날짜) · – 비어 있음 · · 해당 없음(외교·정치 사건의 수치 등) —
          머리글 아래 숫자는 그 칸이 빈 사건 수 · 빈 칸을 누르면 그 사건 문서의 해당 자리로 간다
        </S.PanelNote>
      </S.PanelHead>
      {groupFill.length > 0 && (
        <S.GroupFillList aria-label="묶음별 채움 — 누르면 그 묶음만 본다">
          {groupFill.map((entry) => {
            const active = selectedGroup === entry.key
            return (
              <li key={entry.key}>
                <S.GroupFillRow
                  type="button"
                  aria-pressed={active}
                  $active={active}
                  disabled={!onSelectGroup}
                  onClick={() => onSelectGroup?.(active ? null : entry.key)}
                >
                  <S.GroupFillName>
                    {entry.color && <S.GroupDot $color={entry.color} aria-hidden="true" />}
                    <span>{entry.label}</span>
                    <S.Muted>{entry.count}건</S.Muted>
                  </S.GroupFillName>
                  <S.FillBar $pct={entry.avg} aria-hidden="true" />
                  <S.GroupFillPct>{entry.avg}%</S.GroupFillPct>
                  <S.GroupFillWorst>{entry.worst}</S.GroupFillWorst>
                </S.GroupFillRow>
              </li>
            )
          })}
        </S.GroupFillList>
      )}
      <S.Scroll>
        <S.Table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">하위 사건</th>
              <th scope="col">채움</th>
              {CHECK_COLUMNS.map((column) => (
                <S.CheckHead key={column.key} scope="col" title={column.hint}>
                  {column.label}
                  <br />
                  {emptyCounts[column.key] > 0 ? (
                    <S.EmptyCount
                      $severe={emptyCounts[column.key] * 2 > applicableCounts[column.key]}
                      title={`${column.label}이(가) 빈 사건 ${emptyCounts[column.key]}건`}
                    >
                      {emptyCounts[column.key]}
                    </S.EmptyCount>
                  ) : (
                    <S.Muted style={{ fontSize: 11 }}>✓</S.Muted>
                  )}
                </S.CheckHead>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ event, checks, score }, index) => {
              const pct = score.pct
              const head = groupHeadAt.get(index)
              return (
                <Fragment key={event.id}>
                {head && (
                  <S.ChecklistGroupRow $color={head.color}>
                    <td colSpan={3 + CHECK_COLUMNS.length}>
                      {head.label}
                      <span>
                        {head.count}건 · 평균 채움 {head.avg}%
                      </span>
                    </td>
                  </S.ChecklistGroupRow>
                )}
                <S.ChecklistRow
                  $hot={hotId === event.id}
                  onMouseEnter={() => onHover(event.id)}
                  onMouseLeave={() => onHover(null)}
                  onClick={() => onOpen(event.id)}
                >
                  <td>
                    <S.Muted>{numberById.get(event.id) ?? '—'}</S.Muted>
                  </td>
                  <td>
                    <S.RowTitleButton
                      type="button"
                      onClick={(clickEvent) => {
                        // 줄 클릭과 겹쳐 두 번 열리지 않게
                        clickEvent.stopPropagation()
                        onOpen(event.id)
                      }}
                    >
                      {/* 하위는 단계만큼 들여 └ 로 상위에 매단다(간트 가지선과 같은 뜻) */}
                      {event.depth >= 2 && (
                        <S.ListIndent $levels={event.depth - 1} aria-hidden="true">
                          └
                        </S.ListIndent>
                      )}
                      {event.title}
                    </S.RowTitleButton>
                  </td>
                  <S.FillCell title={`해당하는 ${score.applicable}칸 중 ${score.filled}칸`}>
                    <S.FillBar $pct={pct} aria-hidden="true" />
                    <span>{pct}%</span>
                  </S.FillCell>
                  {CHECK_COLUMNS.map((column) => {
                    const state = checks[column.key]
                    return (
                      <S.CheckCell key={column.key} $state={state} title={`${column.label}: ${CHECK_TEXT[state]}`}>
                        {state === 'empty' || state === 'partial' ? (
                          // 빈 칸은 채우러 가는 길 — 그 사건 문서의 해당 섹션으로(줄 클릭=모달과 겹치지 않게 막는다)
                          <S.FillLink
                            to={checkFillHref(pathKeys.events.detail(event.id), column.key)}
                            onClick={(clickEvent) => clickEvent.stopPropagation()}
                            title={`${event.title} — ${column.label} 채우러 가기`}
                          >
                            <span aria-hidden="true">{CHECK_MARK[state]}</span>
                            <S.VisuallyHidden>
                              {CHECK_TEXT[state]} — {column.label} 채우러 가기
                            </S.VisuallyHidden>
                          </S.FillLink>
                        ) : (
                          <>
                            <span aria-hidden="true">{CHECK_MARK[state]}</span>
                            <S.VisuallyHidden>{CHECK_TEXT[state]}</S.VisuallyHidden>
                          </>
                        )}
                      </S.CheckCell>
                    )
                  })}
                </S.ChecklistRow>
                </Fragment>
              )
            })}
          </tbody>
        </S.Table>
      </S.Scroll>
    </S.Panel>
  )
}

const GanttTools = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
`

const GanttGuideAnchor = styled.div`
  position: relative;
  display: inline-flex;
`

const GanttGuideToggle = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 999px;
  border: none;
  background: ${({ $active, theme }) => {
    const m = theme.mode === 'dark' ? 'dark' : 'light'
    return $active ? ledgerAccentSubtle(m) : 'transparent'
  }};
  color: ${({ $active, theme }) => {
    const m = theme.mode === 'dark' ? 'dark' : 'light'
    return $active ? ledgerAccent(m) : theme.colors.text.secondary
  }};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: none;
  transition:
    background ${MOTION.fast} ease,
    border-color ${MOTION.fast} ease,
    color ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      ledgerHoverFill(theme.mode === 'dark' ? 'dark' : 'light')};
  }
  &:focus-visible {
    outline: 2px solid
      ${({ theme }) => ledgerAccent(theme.mode === 'dark' ? 'dark' : 'light')};
    outline-offset: 1px;
  }
`

const GanttGuidePopover = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 25;
  width: min(360px, 84vw);
  padding: 10px 12px;
  border-radius: ${RADIUS.MD};
  border: 1px solid
    ${({ theme }) =>
      ledgerHairlineStrong(theme.mode === 'dark' ? 'dark' : 'light')};
  background: ${({ theme }) =>
    ledgerBackground(theme.mode === 'dark' ? 'dark' : 'light')};
  box-shadow: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const GanttGuideTitle = styled.div`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  padding-bottom: 4px;
  border-bottom: 1px solid
    ${({ theme }) => ledgerHairline(theme.mode === 'dark' ? 'dark' : 'light')};
`

const GanttGuideList = styled.ul`
  margin: 0;
  padding: 0 0 0 15px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const GanttFilterStatusBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid
    ${({ theme }) =>
      ledgerAccentBorder(theme.mode === 'dark' ? 'dark' : 'light')};
  background: ${({ theme }) =>
    ledgerAccentSubtle(theme.mode === 'dark' ? 'dark' : 'light')};
  color: ${({ theme }) =>
    ledgerAccent(theme.mode === 'dark' ? 'dark' : 'light')};
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: none;
`

const MetricCompareCell = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 190px;
`

const MetricBarTrack = styled.span`
  flex: 1;
  min-width: 72px;
  max-width: 180px;
  height: 8px;
  border-radius: 3px;
  background: ${({ theme }) =>
    ledgerSubtleFill(theme.mode === 'dark' ? 'dark' : 'light')};
  border: 1px solid
    ${({ theme }) => ledgerHairline(theme.mode === 'dark' ? 'dark' : 'light')};
  overflow: hidden;
  box-shadow: none;
`

const MetricBarFill = styled.span`
  display: block;
  height: 100%;
  border-radius: 2px;
  transition: width ${MOTION.normal} ease;
`

const MetricValueText = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;

  strong {
    font-size: 12px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const MetricShareBadge = styled.span<{ $color: string }>`
  ${DIGIT_DISPLAY}
  padding: 1px 5px;
  border-radius: ${RADIUS.XS};
  font-size: 10px;
  font-weight: 700;
  color: ${({ $color }) => $color};
  background: ${({ $color, theme }) =>
    withAlpha($color, theme.mode === 'dark' ? 0.18 : 0.12)};
  border: 1px solid
    ${({ $color, theme }) =>
      withAlpha($color, theme.mode === 'dark' ? 0.42 : 0.32)};
`

const MetricValueOnly = styled.span`
  ${DIGIT_DISPLAY}
`
