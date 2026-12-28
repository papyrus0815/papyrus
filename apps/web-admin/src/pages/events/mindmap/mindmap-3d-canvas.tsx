/**
 * 3D 인과 성운 · 다층 마인드맵 캔버스 (Three.js WebGL + 충돌 회피 정면 HTML 빌보드).
 *
 * - 바닥 동심원 기준 궤도(Orbit Rings): 360° 방사형 소속 나무(묶음 · 시기 · 하위 사건)로 공간 방향 감각을 고정
 * - 공중 인과 광섬유(Causal Light-Arcs): 원인 → 결과 방향으로 빛 입자(Pulse Bead)가 흐르는 입체 아치
 * - 상부 위성 궤도(Actor Satellites): 여러 사건을 동시에 잇는 공통 핵심 인물 · 국가 연결고리
 * - 인과 계보 & 최단 경로 추적: 마디 클릭 시 원인/결과 사슬과 이유를 보여주고, [경로 추적]으로 두 마디 간 최단 다리를 부각
 * - 편의 도구: 마디·인물 빠른 검색 비행, 컨텍스트 유지 전체 화면(Esc 닫기), 더블클릭 즉시 열기, 자동 공전
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  FiExternalLink,
  FiNavigation,
  FiTarget,
  FiX,
} from 'react-icons/fi'
import {
  LuArrowRightLeft,
  LuBox,
  LuCircleDot,
  LuCircleHelp,
  LuGitBranch,
  LuMaximize2,
  LuMinimize2,
  LuOrbit,
  LuRotateCcw,
  LuSearch,
  LuSpline,
  LuUsers,
} from 'react-icons/lu'
import styled, { useTheme } from 'styled-components'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'

import {
  findShortestPath3D,
  type Mind3DConstellationModel,
  type Mind3DEdge,
  type Mind3DNode,
  traceCausalLineage3D,
} from './mindmap-3d.lib'

type Mind3DCameraPreset = 'iso' | 'top' | 'side'

interface CameraGoal {
  position: THREE.Vector3
  target: THREE.Vector3
}

interface ProjectedBillboard {
  id: string
  kind: Mind3DNode['kind']
  number: string | null
  label: string
  yearLabel: string | null
  color: string
  screenX: number
  screenY: number
  roleState: 'focus' | 'path' | 'ancestor' | 'descendant' | 'neighbor' | 'normal'
  pathStepNumber: number | null
}

interface PulseParticleTrack {
  mesh: THREE.Mesh
  curve: THREE.QuadraticBezierCurve3
  phaseOffset: number
  speed: number
}

export interface Mindmap3DCanvasProps {
  model: Mind3DConstellationModel
  height?: number
  hotId?: string | null
  onHover?: (id: string | null) => void
  onOpen: (nodeId: string, node: Mind3DNode) => void
  /** 단일 사건 에고 모드에서 선택한 사건을 새 태양(중심)으로 재전개할 때 */
  onRecenter?: (entityId: string) => void
  /** 대형 사건 모드에서 공통 인물·국가 위성 레이어 토글 지원 여부 */
  actorsEnabled?: boolean
  onToggleActors?: () => void
  /** 그림 풀이 — ? 툴팁 맨 앞(바깥 줄에 ?가 하나 더 서지 않게 여기로 모은다) */
  helpNote?: string
}

function computePresetGoal(preset: Mind3DCameraPreset, maxRadius: number): CameraGoal {
  const span = Math.max(10, maxRadius)
  if (preset === 'top') {
    return {
      position: new THREE.Vector3(0, span * 2.15, 0.06),
      target: new THREE.Vector3(0, 0, 0),
    }
  }
  if (preset === 'side') {
    return {
      position: new THREE.Vector3(0, span * 0.34, span * 1.95),
      target: new THREE.Vector3(0, 1.4, 0),
    }
  }
  return {
    position: new THREE.Vector3(0, span * 1.18, span * 1.62),
    target: new THREE.Vector3(0, 0.6, 0),
  }
}

/** 시점 셋 — 아이콘, 고른 것만 이름 */
const VIEW_PRESETS = [
  { id: 'iso', label: '입체', hint: '입체 — 바닥 소속 나무와 공중 인과 아치를 함께', Icon: LuBox },
  { id: 'top', label: '위에서', hint: '위에서 — 360° 방사형으로 내려다보기', Icon: LuCircleDot },
  { id: 'side', label: '옆에서', hint: '옆에서 — 인과 아치와 인물·국가 층을 강조', Icon: LuArrowRightLeft },
] as const

export function Mindmap3DCanvas({
  model,
  height = 560,
  hotId = null,
  onHover,
  onOpen,
  onRecenter,
  actorsEnabled,
  onToggleActors,
  helpNote,
}: Mindmap3DCanvasProps) {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  const [preset, setPreset] = useState<Mind3DCameraPreset>('iso')
  const [showTree, setShowTree] = useState(true)
  const [showCausal, setShowCausal] = useState(true)
  const [autoOrbit, setAutoOrbit] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)

  const [lockedId, setLockedId] = useState<string | null>(null)
  const [pathStartId, setPathStartId] = useState<string | null>(null)
  const [pathEndId, setPathEndId] = useState<string | null>(null)
  const [pickingPathTarget, setPickingPathTarget] = useState(false)

  const [webglFailed, setWebglFailed] = useState(false)
  const [billboards, setBillboards] = useState<ProjectedBillboard[]>([])

  // 모델 중심이 바뀌면 잠금 및 경로 추적 상태 초기화
  useEffect(() => {
    setLockedId(null)
    setPathStartId(null)
    setPathEndId(null)
    setPickingPathTarget(false)
  }, [model.centerNodeId])

  // Esc 키로 경로 선택 취소 → 전체 화면 닫기 → 마디 잠금 해제 순 처리
  useEffect(() => {
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return
      if (pickingPathTarget) {
        setPickingPathTarget(false)
      } else if (isFullscreen) {
        setIsFullscreen(false)
      } else if (lockedId) {
        setLockedId(null)
        setPathStartId(null)
        setPathEndId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pickingPathTarget, isFullscreen, lockedId])

  const maxOrbitRadius = useMemo(() => {
    const ringMax = model.orbitRings.reduce(
      (acc, ringItem) => Math.max(acc, ringItem.radius),
      10,
    )
    return Math.max(10, ringMax)
  }, [model.orbitRings])

  const nodeById = useMemo(
    () => new Map(model.nodes.map((nodeItem) => [nodeItem.id, nodeItem])),
    [model.nodes],
  )

  const shortestPath = useMemo(() => {
    if (!pathStartId || !pathEndId) return null
    if (!nodeById.has(pathStartId) || !nodeById.has(pathEndId)) return null
    return findShortestPath3D(model, pathStartId, pathEndId)
  }, [model, nodeById, pathStartId, pathEndId])

  const pathStepMap = useMemo(() => {
    const stepMap = new Map<string, number>()
    if (!shortestPath) return stepMap
    shortestPath.orderedNodeIds.forEach((id, idx) => {
      stepMap.set(id, idx + 1)
    })
    return stepMap
  }, [shortestPath])

  const activeFocusId =
    lockedId && nodeById.has(lockedId)
      ? lockedId
      : hotId && nodeById.has(hotId)
        ? hotId
        : null

  const lineage = useMemo(
    () =>
      !shortestPath && activeFocusId
        ? traceCausalLineage3D(model, activeFocusId)
        : null,
    [model, activeFocusId, shortestPath],
  )

  const lockedNode = lockedId ? (nodeById.get(lockedId) ?? null) : null
  const lockedLineage = useMemo(
    () => (lockedNode ? traceCausalLineage3D(model, lockedNode.id) : null),
    [model, lockedNode],
  )

  // 직접 연결된 인과 간선(관계 유형 + 이유 서술 표시용)
  const directCausalDetails = useMemo(() => {
    if (!lockedNode) return { causes: [] as Array<{ edge: Mind3DEdge; node: Mind3DNode }>, effects: [] as Array<{ edge: Mind3DEdge; node: Mind3DNode }> }
    const causes: Array<{ edge: Mind3DEdge; node: Mind3DNode }> = []
    const effects: Array<{ edge: Mind3DEdge; node: Mind3DNode }> = []
    for (const edge of model.edges) {
      if (edge.kind !== 'causal') continue
      if (edge.directed && edge.toId === lockedNode.id) {
        const origin = nodeById.get(edge.fromId)
        if (origin) causes.push({ edge, node: origin })
      } else if (edge.directed && edge.fromId === lockedNode.id) {
        const target = nodeById.get(edge.toId)
        if (target) effects.push({ edge, node: target })
      }
    }
    return { causes, effects }
  }, [lockedNode, model.edges, nodeById])

  const searchMatches = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase()
    if (!trimmed) return []
    return model.nodes
      .filter(
        (item) =>
          item.label.toLowerCase().includes(trimmed) ||
          (item.number ?? '').toLowerCase().includes(trimmed) ||
          (item.yearLabel ?? '').toLowerCase().includes(trimmed) ||
          (item.subtitle ?? '').toLowerCase().includes(trimmed),
      )
      .slice(0, 8)
  }, [model.nodes, searchQuery])

  // Three.js 레퍼런스
  const stageRef = useRef<HTMLDivElement | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const graphGroupRef = useRef<THREE.Group | null>(null)
  const pulseGroupRef = useRef<THREE.Group | null>(null)
  const pulseTracksRef = useRef<PulseParticleTrack[]>([])
  const cameraGoalRef = useRef<CameraGoal | null>(null)

  const modelRef = useRef(model)
  const lineageRef = useRef(lineage)
  const shortestPathRef = useRef(shortestPath)
  const pathStepMapRef = useRef(pathStepMap)
  const lockedIdRef = useRef(lockedId)
  const pickingPathRef = useRef(pickingPathTarget)
  const pathStartRef = useRef(pathStartId)
  const hotIdRef = useRef(hotId)
  const onHoverRef = useRef(onHover)
  const onOpenRef = useRef(onOpen)

  modelRef.current = model
  lineageRef.current = lineage
  shortestPathRef.current = shortestPath
  pathStepMapRef.current = pathStepMap
  lockedIdRef.current = lockedId
  pickingPathRef.current = pickingPathTarget
  pathStartRef.current = pathStartId
  hotIdRef.current = hotId
  onHoverRef.current = onHover
  onOpenRef.current = onOpen

  useEffect(() => {
    const ctrls = controlsRef.current
    if (!ctrls) return
    ctrls.autoRotate = autoOrbit && !lockedId && !pickingPathTarget
    ctrls.autoRotateSpeed = 0.55
  }, [autoOrbit, lockedId, pickingPathTarget])

  const applyPreset = useCallback(
    (nextPreset: Mind3DCameraPreset) => {
      setPreset(nextPreset)
      cameraGoalRef.current = computePresetGoal(nextPreset, maxOrbitRadius)
    },
    [maxOrbitRadius],
  )

  const flyToNode = useCallback((targetNode: Mind3DNode) => {
    const cam = cameraRef.current
    const ctrls = controlsRef.current
    if (!cam || !ctrls) return
    const offset = cam.position.clone().sub(ctrls.target)
    const desiredDist = Math.min(22, Math.max(9.5, offset.length() * 0.85))
    const nextTarget = new THREE.Vector3(
      targetNode.posX,
      targetNode.posY,
      targetNode.posZ,
    )
    const nextPos = nextTarget
      .clone()
      .add(offset.normalize().multiplyScalar(desiredDist))
    nextPos.y = Math.max(2.4, nextPos.y)
    cameraGoalRef.current = { position: nextPos, target: nextTarget }
  }, [])

  const handleNodeInteraction = useCallback(
    (nodeId: string) => {
      const found = nodeById.get(nodeId)
      if (!found) return

      if (pickingPathTarget && pathStartId && nodeId !== pathStartId) {
        setPathEndId(nodeId)
        setPickingPathTarget(false)
        flyToNode(found)
        return
      }

      setPathStartId(null)
      setPathEndId(null)
      setPickingPathTarget(false)
      setLockedId((prev) => (prev === nodeId ? null : nodeId))
      flyToNode(found)
    },
    [nodeById, pickingPathTarget, pathStartId, flyToNode],
  )

  const handleJumpFromSearch = (targetNode: Mind3DNode) => {
    setPathStartId(null)
    setPathEndId(null)
    setPickingPathTarget(false)
    setLockedId(targetNode.id)
    setSearchQuery('')
    setSearchFocused(false)
    flyToNode(targetNode)
  }

  // 1) WebGL 씬 · 카메라 · 컨트롤 초기화
  useEffect(() => {
    const container = stageRef.current
    if (!container) return undefined

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setWebglFailed(true)
      return undefined
    }

    const initW = Math.max(320, container.clientWidth)
    const initH = Math.max(360, container.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(initW, initH)
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.1, 220)
    const initGoal = computePresetGoal('iso', maxOrbitRadius)
    camera.position.copy(initGoal.position)
    cameraRef.current = camera

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 5
    controls.maxDistance = 68
    controls.maxPolarAngle = Math.PI * 0.49
    controls.target.copy(initGoal.target)
    controls.update()
    controlsRef.current = controls

    const stopGoalOnDrag = () => {
      cameraGoalRef.current = null
    }
    controls.addEventListener('start', stopGoalOnDrag)

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.35)
    scene.add(ambientLight)
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15)
    dirLight.position.set(14, 26, 18)
    scene.add(dirLight)

    const graphGroup = new THREE.Group()
    const pulseGroup = new THREE.Group()
    scene.add(graphGroup)
    scene.add(pulseGroup)
    graphGroupRef.current = graphGroup
    pulseGroupRef.current = pulseGroup

    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    let downCoords: { posX: number; posY: number } | null = null

    const pickHitNodeId = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      const hits = raycaster.intersectObjects(graphGroup.children, false)
      const nodeHit = hits.find(
        (hitItem) => typeof hitItem.object.userData?.mindNodeId === 'string',
      )
      return nodeHit ? (nodeHit.object.userData.mindNodeId as string) : null
    }

    const handlePointerDown = (pointerEvent: PointerEvent) => {
      downCoords = { posX: pointerEvent.clientX, posY: pointerEvent.clientY }
    }

    const handlePointerMove = (pointerEvent: PointerEvent) => {
      if (pointerEvent.buttons > 0) return
      const hitId = pickHitNodeId(pointerEvent.clientX, pointerEvent.clientY)
      renderer.domElement.style.cursor = hitId
        ? 'pointer'
        : pickingPathRef.current
          ? 'crosshair'
          : 'grab'
      if (lockedIdRef.current === null && hitId !== hotIdRef.current) {
        onHoverRef.current?.(hitId)
      }
    }

    const handlePointerUp = (pointerEvent: PointerEvent) => {
      if (!downCoords) return
      const moved = Math.hypot(
        pointerEvent.clientX - downCoords.posX,
        pointerEvent.clientY - downCoords.posY,
      )
      downCoords = null
      if (moved > 6) return
      const hitId = pickHitNodeId(pointerEvent.clientX, pointerEvent.clientY)
      if (hitId) {
        const target = modelRef.current.nodes.find((item) => item.id === hitId)
        if (pickingPathRef.current && pathStartRef.current && hitId !== pathStartRef.current) {
          setPathEndId(hitId)
          setPickingPathTarget(false)
        } else {
          setPathStartId(null)
          setPathEndId(null)
          setPickingPathTarget(false)
          setLockedId((prev) => (prev === hitId ? null : hitId))
        }
        if (target) {
          const offset = camera.position.clone().sub(controls.target)
          const clamped = Math.min(22, Math.max(9.5, offset.length() * 0.85))
          const nextTarget = new THREE.Vector3(target.posX, target.posY, target.posZ)
          const nextPos = nextTarget
            .clone()
            .add(offset.normalize().multiplyScalar(clamped))
          nextPos.y = Math.max(2.4, nextPos.y)
          cameraGoalRef.current = { position: nextPos, target: nextTarget }
        }
      } else if (!pickingPathRef.current) {
        setLockedId(null)
        setPathStartId(null)
        setPathEndId(null)
      }
    }

    const handleDoubleClick = (mouseEvent: MouseEvent) => {
      const hitId = pickHitNodeId(mouseEvent.clientX, mouseEvent.clientY)
      if (!hitId) return
      const target = modelRef.current.nodes.find((item) => item.id === hitId)
      if (target && target.openable) {
        onOpenRef.current(target.id, target)
      }
    }

    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointermove', handlePointerMove)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)
    renderer.domElement.addEventListener('dblclick', handleDoubleClick)

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const nextW = Math.max(320, container.clientWidth)
            const nextH = Math.max(360, container.clientHeight)
            camera.aspect = nextW / nextH
            camera.updateProjectionMatrix()
            renderer.setSize(nextW, nextH)
          })
        : null
    resizeObserver?.observe(container)

    let rafId = 0
    let lastBillboardSync = 0
    const projVec = new THREE.Vector3()

    const animate = (timestamp: number) => {
      rafId = window.requestAnimationFrame(animate)

      const goal = cameraGoalRef.current
      if (goal) {
        camera.position.lerp(goal.position, 0.09)
        controls.target.lerp(goal.target, 0.11)
        if (
          camera.position.distanceTo(goal.position) < 0.06 &&
          controls.target.distanceTo(goal.target) < 0.05
        ) {
          camera.position.copy(goal.position)
          controls.target.copy(goal.target)
          cameraGoalRef.current = null
        }
      }

      const elapsedSec = timestamp * 0.001
      for (const track of pulseTracksRef.current) {
        const progress = (elapsedSec * track.speed + track.phaseOffset) % 1
        track.curve.getPoint(progress, track.mesh.position)
      }

      controls.update()
      renderer.render(scene, camera)

      // 110ms 간격으로 우선순위 정렬 + 화면 충돌 회피(Anti-Overlap) HTML 빌보드 투영
      if (timestamp - lastBillboardSync > 110) {
        lastBillboardSync = timestamp
        const stageW = container.clientWidth
        const stageH = container.clientHeight
        const activeLineage = lineageRef.current
        const activePath = shortestPathRef.current
        const activeSteps = pathStepMapRef.current
        const sourceNodes = modelRef.current.nodes
        const camDist = camera.position.distanceTo(controls.target)
        const maxNormalLabels = camDist < 18 ? 30 : sourceNodes.length <= 22 ? 22 : 15

        interface CandidateChip extends ProjectedBillboard {
          priorityScore: number
          ndcDepth: number
          mustShow: boolean
        }

        const candidates: CandidateChip[] = []

        for (const nodeItem of sourceNodes) {
          const stepNum = activeSteps.get(nodeItem.id) ?? null
          let roleState: ProjectedBillboard['roleState'] = 'normal'

          if (activePath) {
            if (stepNum !== null) roleState = 'path'
            else if (nodeItem.kind !== 'center') continue
          } else if (activeLineage) {
            if (nodeItem.id === activeLineage.focusId) roleState = 'focus'
            else if (activeLineage.ancestorNodeIds.has(nodeItem.id)) roleState = 'ancestor'
            else if (activeLineage.descendantNodeIds.has(nodeItem.id)) roleState = 'descendant'
            else if (activeLineage.neighborNodeIds.has(nodeItem.id)) roleState = 'neighbor'
            else if (nodeItem.kind !== 'center') continue
          }

          projVec.set(
            nodeItem.posX,
            nodeItem.posY + nodeItem.radiusSize + 0.25,
            nodeItem.posZ,
          )
          projVec.project(camera)
          if (projVec.z > 1 || projVec.z < -1) continue

          const screenX = Math.round((projVec.x * 0.5 + 0.5) * stageW)
          const screenY = Math.round((-projVec.y * 0.5 + 0.5) * stageH)
          if (screenX < 28 || screenX > stageW - 28 || screenY < 20 || screenY > stageH - 20) {
            continue
          }

          const mustShow =
            roleState === 'focus' ||
            roleState === 'path' ||
            nodeItem.kind === 'center'

          const priorityScore =
            roleState === 'focus'
              ? 100
              : roleState === 'path'
                ? 95
                : nodeItem.kind === 'center'
                  ? 90
                  : roleState === 'ancestor' || roleState === 'descendant'
                    ? 80
                    : nodeItem.kind === 'branch'
                      ? 70
                      : nodeItem.kind === 'actor-person' || nodeItem.kind === 'actor-country'
                        ? 65
                        : roleState === 'neighbor'
                          ? 60
                          : 30

          candidates.push({
            id: nodeItem.id,
            kind: nodeItem.kind,
            number: nodeItem.number,
            label: nodeItem.label,
            yearLabel: nodeItem.yearLabel,
            color: nodeItem.color,
            screenX,
            screenY,
            roleState,
            pathStepNumber: stepNum,
            priorityScore,
            ndcDepth: projVec.z,
            mustShow,
          })
        }

        candidates.sort(
          (left, right) =>
            right.priorityScore - left.priorityScore || left.ndcDepth - right.ndcDepth,
        )

        const placedBoxes: Array<{ cx: number; cy: number }> = []
        const accepted: ProjectedBillboard[] = []
        let normalAccepted = 0

        for (const cand of candidates) {
          if (!cand.mustShow && cand.priorityScore <= 30 && normalAccepted >= maxNormalLabels) {
            continue
          }
          if (!cand.mustShow) {
            const overlaps = placedBoxes.some(
              (box) =>
                Math.abs(cand.screenX - box.cx) < 118 &&
                Math.abs(cand.screenY - box.cy) < 23,
            )
            if (overlaps) continue
          }
          placedBoxes.push({ cx: cand.screenX, cy: cand.screenY })
          if (cand.priorityScore <= 30) normalAccepted += 1
          accepted.push({
            id: cand.id,
            kind: cand.kind,
            number: cand.number,
            label: cand.label,
            yearLabel: cand.yearLabel,
            color: cand.color,
            screenX: cand.screenX,
            screenY: cand.screenY,
            roleState: cand.roleState,
            pathStepNumber: cand.pathStepNumber,
          })
        }

        setBillboards(accepted)
      }
    }
    rafId = window.requestAnimationFrame(animate)

    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      controls.removeEventListener('start', stopGoalOnDrag)
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointermove', handlePointerMove)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      renderer.domElement.removeEventListener('dblclick', handleDoubleClick)
      controls.dispose()
      renderer.dispose()
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement)
      }
      cameraRef.current = null
      controlsRef.current = null
      graphGroupRef.current = null
      pulseGroupRef.current = null
      pulseTracksRef.current = []
    }
  }, [maxOrbitRadius])

  // 2) 궤도 원반 · 마디 구체 · 소속 가지 · 인과 광섬유 아크 · 빛 입자 트랙 갱신
  useEffect(() => {
    const graphGroup = graphGroupRef.current
    const pulseGroup = pulseGroupRef.current
    if (!graphGroup || !pulseGroup) return undefined

    const disposables: Array<{ dispose: () => void }> = []
    graphGroup.clear()
    pulseGroup.clear()
    pulseTracksRef.current = []

    const ringLineColor = isDark ? 0x334155 : 0x94a3b8
    for (const orbit of model.orbitRings) {
      const circlePoints: THREE.Vector3[] = []
      const segments = 72
      for (let step = 0; step <= segments; step += 1) {
        const angle = (step / segments) * Math.PI * 2
        circlePoints.push(
          new THREE.Vector3(
            Math.cos(angle) * orbit.radius,
            -0.04,
            Math.sin(angle) * orbit.radius,
          ),
        )
      }
      const circleGeo = new THREE.BufferGeometry().setFromPoints(circlePoints)
      const circleMat = new THREE.LineBasicMaterial({
        color: ringLineColor,
        transparent: true,
        opacity: isDark ? 0.34 : 0.38,
      })
      disposables.push(circleGeo, circleMat)
      graphGroup.add(new THREE.Line(circleGeo, circleMat))
    }

    const outerSpan = maxOrbitRadius + 1.2
    const axisMat = new THREE.LineBasicMaterial({
      color: ringLineColor,
      transparent: true,
      opacity: isDark ? 0.16 : 0.2,
    })
    const axisXGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-outerSpan, -0.05, 0),
      new THREE.Vector3(outerSpan, -0.05, 0),
    ])
    const axisZGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -0.05, -outerSpan),
      new THREE.Vector3(0, -0.05, outerSpan),
    ])
    disposables.push(axisMat, axisXGeo, axisZGeo)
    graphGroup.add(new THREE.Line(axisXGeo, axisMat))
    graphGroup.add(new THREE.Line(axisZGeo, axisMat))

    const sphereUnitGeo = new THREE.SphereGeometry(1, 22, 22)
    const octaUnitGeo = new THREE.OctahedronGeometry(1.12, 0)
    const haloRingGeo = new THREE.RingGeometry(1.25, 1.58, 28)
    disposables.push(sphereUnitGeo, octaUnitGeo, haloRingGeo)

    for (const nodeItem of model.nodes) {
      const inPath = pathStepMap.has(nodeItem.id)
      const isFocus = !shortestPath && lineage?.focusId === nodeItem.id
      const isAncestor = !shortestPath && (lineage?.ancestorNodeIds.has(nodeItem.id) ?? false)
      const isDescendant = !shortestPath && (lineage?.descendantNodeIds.has(nodeItem.id) ?? false)
      const isNeighbor = !shortestPath && (lineage?.neighborNodeIds.has(nodeItem.id) ?? false)
      const hasSpotlight = Boolean(shortestPath || lineage)
      const isDimmed =
        hasSpotlight &&
        !inPath &&
        !isFocus &&
        !isAncestor &&
        !isDescendant &&
        !isNeighbor &&
        nodeItem.kind !== 'center'

      const displayHex =
        inPath || isFocus
          ? '#facc15'
          : isAncestor
            ? '#38bdf8'
            : isDescendant
              ? '#f97316'
              : nodeItem.color
      const threeColor = new THREE.Color(displayHex)

      const nodeMat = new THREE.MeshPhongMaterial({
        color: threeColor,
        emissive: threeColor,
        emissiveIntensity:
          inPath || isFocus || nodeItem.kind === 'center'
            ? 0.74
            : isAncestor || isDescendant
              ? 0.56
              : isDimmed
                ? 0.08
                : 0.32,
        transparent: true,
        opacity: isDimmed ? 0.14 : 0.96,
      })
      disposables.push(nodeMat)

      const useDiamond =
        nodeItem.kind === 'branch' ||
        nodeItem.kind === 'actor-person' ||
        nodeItem.kind === 'actor-country'
      const mesh = new THREE.Mesh(
        useDiamond ? octaUnitGeo : sphereUnitGeo,
        nodeMat,
      )
      mesh.position.set(nodeItem.posX, nodeItem.posY, nodeItem.posZ)
      const scaleBoost =
        inPath || isFocus ? 1.35 : isAncestor || isDescendant ? 1.15 : 1
      mesh.scale.setScalar(nodeItem.radiusSize * scaleBoost)
      mesh.userData = { mindNodeId: nodeItem.id }
      graphGroup.add(mesh)

      if (inPath || isFocus || nodeItem.kind === 'center') {
        const haloMat = new THREE.MeshBasicMaterial({
          color: threeColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: inPath || isFocus ? 0.88 : 0.45,
        })
        disposables.push(haloMat)
        const haloMesh = new THREE.Mesh(haloRingGeo, haloMat)
        haloMesh.rotation.x = -Math.PI / 2
        haloMesh.position.set(nodeItem.posX, nodeItem.posY - 0.02, nodeItem.posZ)
        haloMesh.scale.setScalar(nodeItem.radiusSize * scaleBoost)
        graphGroup.add(haloMesh)
      }
    }

    const pulseSphereGeo = new THREE.SphereGeometry(0.11, 10, 10)
    disposables.push(pulseSphereGeo)

    let pulseSlot = 0
    for (const edge of model.edges) {
      const inShortestPath = shortestPath?.edgeIds.has(edge.id) ?? false
      if (!inShortestPath && edge.kind === 'tree' && !showTree) continue
      if (!inShortestPath && edge.kind === 'causal' && !showCausal) continue

      const fromNode = nodeById.get(edge.fromId)
      const toNode = nodeById.get(edge.toId)
      if (!fromNode || !toNode) continue

      const isAncestorEdge = !shortestPath && (lineage?.ancestorEdgeIds.has(edge.id) ?? false)
      const isDescendantEdge = !shortestPath && (lineage?.descendantEdgeIds.has(edge.id) ?? false)
      const isNeighborEdge = !shortestPath && (lineage?.neighborEdgeIds.has(edge.id) ?? false)
      const isHighlighted =
        inShortestPath || isAncestorEdge || isDescendantEdge || isNeighborEdge
      const hasSpotlight = Boolean(shortestPath || lineage)
      const isDimmed = hasSpotlight && !isHighlighted

      const startVec = new THREE.Vector3(fromNode.posX, fromNode.posY, fromNode.posZ)
      const endVec = new THREE.Vector3(toNode.posX, toNode.posY, toNode.posZ)
      const midVec = startVec.clone().add(endVec).multiplyScalar(0.5)
      midVec.y = Math.max(fromNode.posY, toNode.posY) + edge.archLift

      const curve = new THREE.QuadraticBezierCurve3(startVec, midVec, endVec)
      const curveGeo = new THREE.BufferGeometry().setFromPoints(
        curve.getPoints(edge.kind === 'causal' || inShortestPath ? 32 : 16),
      )

      const edgeHex = inShortestPath
        ? '#facc15'
        : isAncestorEdge
          ? '#38bdf8'
          : isDescendantEdge
            ? '#f97316'
            : edge.color
      const baseOpacity =
        edge.kind === 'causal'
          ? 0.84
          : edge.kind === 'actor-tether'
            ? 0.42
            : 0.46
      const curveMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(edgeHex),
        transparent: true,
        opacity: isDimmed ? 0.07 : isHighlighted ? 0.98 : baseOpacity,
      })
      disposables.push(curveGeo, curveMat)
      graphGroup.add(new THREE.Line(curveGeo, curveMat))

      if (
        (inShortestPath || (edge.kind === 'causal' && edge.directed)) &&
        !isDimmed &&
        pulseSlot < 64
      ) {
        const pulseMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(isHighlighted ? '#fef08a' : edgeHex),
          transparent: true,
          opacity: isHighlighted ? 0.98 : 0.85,
        })
        disposables.push(pulseMat)
        const pulseMesh = new THREE.Mesh(pulseSphereGeo, pulseMat)
        if (isHighlighted) pulseMesh.scale.setScalar(1.42)
        pulseGroup.add(pulseMesh)
        pulseTracksRef.current.push({
          mesh: pulseMesh,
          curve,
          phaseOffset: (pulseSlot * 0.27) % 1,
          speed: isHighlighted ? 0.48 : 0.3,
        })
        pulseSlot += 1
      }
    }

    return () => {
      for (const item of disposables) item.dispose()
      pulseTracksRef.current = []
    }
  }, [
    model,
    nodeById,
    lineage,
    shortestPath,
    pathStepMap,
    isDark,
    showTree,
    showCausal,
    maxOrbitRadius,
  ])

  const upstreamNodes = useMemo(
    () =>
      lockedLineage
        ? [...lockedLineage.ancestorNodeIds]
            .map((id) => nodeById.get(id))
            .filter((item): item is Mind3DNode => Boolean(item))
        : [],
    [lockedLineage, nodeById],
  )

  const downstreamNodes = useMemo(
    () =>
      lockedLineage
        ? [...lockedLineage.descendantNodeIds]
            .map((id) => nodeById.get(id))
            .filter((item): item is Mind3DNode => Boolean(item))
        : [],
    [lockedLineage, nodeById],
  )

  const neighborNodes = useMemo(
    () =>
      lockedLineage
        ? [...lockedLineage.neighborNodeIds]
            .map((id) => nodeById.get(id))
            .filter((item): item is Mind3DNode => Boolean(item))
        : [],
    [lockedLineage, nodeById],
  )

  const shortestPathNodes = useMemo(
    () =>
      shortestPath
        ? shortestPath.orderedNodeIds
            .map((id) => nodeById.get(id))
            .filter((item): item is Mind3DNode => Boolean(item))
        : [],
    [shortestPath, nodeById],
  )

  const openActionLabel = (target: Mind3DNode) => {
    if (target.kind === 'actor-person') return '인물 상세 열기'
    if (target.kind === 'actor-country') return '국가 상세 열기'
    return '사건 열기'
  }

  const helpText =
    (helpNote ? `${helpNote}\n` : '') +
    `마디 ${model.stats.eventCount} · 인과 ${model.stats.causalEdgeCount}` +
    (model.stats.actorBridgeCount > 0 ? ` · 주역 ${model.stats.actorBridgeCount}` : '') +
    '\n누르면 인과 스포트라이트 · 두 번 누르면 열기 · 빛 흐름 = 원인 → 결과 · 끌어서 돌리기'

  return (
    <>
      {isFullscreen && (
        <FullscreenBackdrop
          aria-hidden
          onClick={() => setIsFullscreen(false)}
        />
      )}
      <Shell
        $height={height}
        $fullscreen={isFullscreen}
        aria-label="3D 인과 성운 마인드맵"
      >
        {/*
          도구 줄 한 줄 — 두 줄에 글자·테두리 단추 열 개가 서 있었다. 시점·층·도구를 아이콘 묶음으로,
          이름은 툴팁, 고른 시점만 이름이 붙는다. 마디 수·조작법은 ? 안으로.
        */}
        <TopBar>
          <BarGroup>
            <IconGroup role="group" aria-label="시점">
              {VIEW_PRESETS.map((item) => (
                <IconToggle
                  key={item.id}
                  type="button"
                  $active={preset === item.id}
                  aria-pressed={preset === item.id}
                  aria-label={item.hint}
                  title={item.hint}
                  onClick={() => applyPreset(item.id)}
                >
                  <item.Icon aria-hidden />
                  {preset === item.id && <span>{item.label}</span>}
                </IconToggle>
              ))}
            </IconGroup>

            <IconGroup role="group" aria-label="보이는 층">
              <IconToggle
                type="button"
                $active={showTree}
                aria-pressed={showTree}
                aria-label="소속 가지"
                title={`소속 가지 — 바닥의 묶음 → 사건 나무 (${showTree ? '눌러서 끄기' : '눌러서 켜기'})`}
                onClick={() => setShowTree((prev) => !prev)}
              >
                <LuGitBranch aria-hidden />
              </IconToggle>
              <IconToggle
                type="button"
                $active={showCausal}
                aria-pressed={showCausal}
                aria-label="인과 아치"
                title={`인과 아치 — 원인에서 결과로 흐르는 빛줄기 (${showCausal ? '눌러서 끄기' : '눌러서 켜기'})`}
                onClick={() => setShowCausal((prev) => !prev)}
              >
                <LuSpline aria-hidden />
              </IconToggle>
              {onToggleActors && (
                <IconToggle
                  type="button"
                  $active={Boolean(actorsEnabled)}
                  aria-pressed={Boolean(actorsEnabled)}
                  aria-label="공통 인물 · 국가"
                  title="공통 인물 · 국가 — 하위 사건 둘 이상에 나오는 인물·나라를 위성으로"
                  onClick={onToggleActors}
                >
                  <LuUsers aria-hidden />
                </IconToggle>
              )}
            </IconGroup>
          </BarGroup>

          <BarGroup>
            <SearchWrap>
              <LuSearch aria-hidden />
              <SearchInput
                type="search"
                value={searchQuery}
                placeholder="찾기"
                aria-label="3D 마인드맵 마디 검색"
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
                onChange={(changeEvent) => setSearchQuery(changeEvent.target.value)}
                onKeyDown={(keyEvent) => {
                  if (keyEvent.key === 'Enter' && searchMatches[0]) {
                    keyEvent.preventDefault()
                    handleJumpFromSearch(searchMatches[0])
                  }
                }}
              />
              {searchFocused && searchMatches.length > 0 && (
                <SearchDropdown role="listbox" aria-label="마디 검색 결과">
                  {searchMatches.map((matchItem) => (
                    <SearchResultBtn
                      key={matchItem.id}
                      type="button"
                      onMouseDown={(mouseEvent) => {
                        mouseEvent.preventDefault()
                        handleJumpFromSearch(matchItem)
                      }}
                    >
                      <ChipDot $color={matchItem.color} />
                      {matchItem.number && <ChipNumber>{matchItem.number}</ChipNumber>}
                      <SearchResultTitle>{matchItem.label}</SearchResultTitle>
                      {matchItem.yearLabel && <ChipYear>{matchItem.yearLabel}</ChipYear>}
                    </SearchResultBtn>
                  ))}
                </SearchDropdown>
              )}
            </SearchWrap>

            <IconGroup role="group" aria-label="도구">
              <IconToggle
                type="button"
                $active={autoOrbit}
                aria-pressed={autoOrbit}
                aria-label="천천히 돌리기"
                title={`천천히 돌리기 — 성운이 저절로 돈다 (${autoOrbit ? '눌러서 멈춤' : '눌러서 시작'})`}
                onClick={() => setAutoOrbit((prev) => !prev)}
              >
                <LuOrbit aria-hidden />
              </IconToggle>
              <IconToggle
                type="button"
                aria-label="처음 각도로"
                title="처음 각도로 — 선택·경로 추적도 풀기"
                onClick={() => {
                  setLockedId(null)
                  setPathStartId(null)
                  setPathEndId(null)
                  setPickingPathTarget(false)
                  applyPreset('iso')
                }}
              >
                <LuRotateCcw aria-hidden />
              </IconToggle>
              <IconToggle
                type="button"
                $active={isFullscreen}
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? '전체 화면 닫기' : '전체 화면'}
                title={isFullscreen ? '전체 화면 닫기 (Esc)' : '전체 화면 — 크게 보기, Esc로 닫기'}
                onClick={() => setIsFullscreen((prev) => !prev)}
              >
                {isFullscreen ? <LuMinimize2 aria-hidden /> : <LuMaximize2 aria-hidden />}
              </IconToggle>
            </IconGroup>
            <HelpGlyph role="img" tabIndex={0} aria-label={helpText} title={helpText}>
              <LuCircleHelp aria-hidden />
            </HelpGlyph>
          </BarGroup>
        </TopBar>

        <StageArea>
          {webglFailed ? (
            <FallbackBox role="status">
              <strong>WebGL 3D 가속을 사용할 수 없는 환경입니다.</strong>
              <span>상단 전환에서 2D 연결 지도를 이용해 주세요.</span>
            </FallbackBox>
          ) : (
            <CanvasMount ref={stageRef}>
              {pickingPathTarget && lockedNode && (
                <PathPickBanner role="status">
                  <FiNavigation size={12} aria-hidden />
                  <span>
                    <strong>{lockedNode.label}</strong>에서 이어질 도착 마디를 클릭하세요
                  </span>
                  <BannerCancelBtn
                    type="button"
                    onClick={() => setPickingPathTarget(false)}
                  >
                    취소
                  </BannerCancelBtn>
                </PathPickBanner>
              )}

              {billboards.map((chip) => {
                const fullNode = nodeById.get(chip.id)
                return (
                  <BillboardChip
                    key={chip.id}
                    type="button"
                    $roleState={chip.roleState}
                    $isActor={
                      chip.kind === 'actor-person' || chip.kind === 'actor-country'
                    }
                    style={{
                      left: `${chip.screenX}px`,
                      top: `${chip.screenY}px`,
                    }}
                    onMouseEnter={() => {
                      if (!lockedId) onHover?.(chip.id)
                    }}
                    onMouseLeave={() => {
                      if (!lockedId) onHover?.(null)
                    }}
                    onClick={() => handleNodeInteraction(chip.id)}
                    onDoubleClick={() => {
                      if (fullNode && fullNode.openable) {
                        onOpen(fullNode.id, fullNode)
                      }
                    }}
                  >
                    {chip.pathStepNumber !== null ? (
                      <StepBadge>{chip.pathStepNumber}</StepBadge>
                    ) : (
                      <ChipDot $color={chip.color} />
                    )}
                    {chip.number && <ChipNumber>{chip.number}</ChipNumber>}
                    <ChipTitle>{chip.label}</ChipTitle>
                    {chip.yearLabel && <ChipYear>{chip.yearLabel}</ChipYear>}
                  </BillboardChip>
                )
              })}

              <BottomLegend aria-hidden>
                <LegendSwatches>
                  <span><SwatchDot $color="#38bdf8" /> 선행 원인</span>
                  <span><SwatchDot $color="#f97316" /> 파생 결과</span>
                  {actorsEnabled && (
                    <span><SwatchDot $color="#fbbf24" /> 공통 인물·국가</span>
                  )}
                </LegendSwatches>
              </BottomLegend>

              {shortestPath && shortestPathNodes.length >= 2 ? (
                <InspectorCard aria-label="최단 인과·연결 경로 추적 결과">
                  <InspectorHead>
                    <InspectorMeta>
                      <SwatchDot $color="#facc15" />
                      <span>최단 연결 경로 ({shortestPathNodes.length - 1}단계)</span>
                    </InspectorMeta>
                    <CloseBtn
                      type="button"
                      onClick={() => {
                        setPathStartId(null)
                        setPathEndId(null)
                      }}
                      aria-label="경로 추적 해제"
                    >
                      <FiX size={13} />
                    </CloseBtn>
                  </InspectorHead>
                  <InspectorTitle>
                    {shortestPathNodes[0].label} → {shortestPathNodes[shortestPathNodes.length - 1].label}
                  </InspectorTitle>
                  <PathStepList>
                    {shortestPathNodes.map((stepNode, idx) => (
                      <PathStepBtn
                        key={stepNode.id}
                        type="button"
                        onClick={() => {
                          setPathStartId(null)
                          setPathEndId(null)
                          setLockedId(stepNode.id)
                          flyToNode(stepNode)
                        }}
                      >
                        <StepBadge>{idx + 1}</StepBadge>
                        <span>{stepNode.label}</span>
                        {stepNode.yearLabel && <ChipYear>{stepNode.yearLabel}</ChipYear>}
                      </PathStepBtn>
                    ))}
                  </PathStepList>
                </InspectorCard>
              ) : (
                lockedNode && (
                  <InspectorCard aria-label="선택된 마디 인과 계보">
                    <InspectorHead>
                      <InspectorMeta>
                        <SwatchDot $color={lockedNode.color} />
                        <span>
                          {lockedNode.subtitle ??
                            (lockedNode.kind === 'center' ? '중심 사건' : '연관 사건')}
                        </span>
                        {lockedNode.yearLabel && <span>· {lockedNode.yearLabel}</span>}
                      </InspectorMeta>
                      <CloseBtn
                        type="button"
                        onClick={() => setLockedId(null)}
                        aria-label="선택 해제"
                      >
                        <FiX size={13} />
                      </CloseBtn>
                    </InspectorHead>

                    <InspectorTitle>{lockedNode.label}</InspectorTitle>

                    {directCausalDetails.causes.length > 0 && (
                      <LineageGroup>
                        <LineageLabel $tone="cause">
                          ← 직접 원인 ({directCausalDetails.causes.length}
                          {upstreamNodes.length > directCausalDetails.causes.length
                            ? ` · 누적 선조 ${upstreamNodes.length}`
                            : ''}
                          )
                        </LineageLabel>
                        <ReasonCardList>
                          {directCausalDetails.causes.slice(0, 3).map(({ edge, node }) => (
                            <ReasonItemBtn
                              key={edge.id}
                              type="button"
                              onClick={() => handleNodeInteraction(node.id)}
                            >
                              <ReasonTop>
                                <RelationTag $tone="cause">
                                  {edge.relationLabel ?? '원인'}
                                </RelationTag>
                                <strong>{node.label}</strong>
                              </ReasonTop>
                              {edge.description && (
                                <ReasonDesc>{edge.description}</ReasonDesc>
                              )}
                            </ReasonItemBtn>
                          ))}
                        </ReasonCardList>
                      </LineageGroup>
                    )}

                    {directCausalDetails.causes.length === 0 && upstreamNodes.length > 0 && (
                      <LineageGroup>
                        <LineageLabel $tone="cause">
                          ← 선행 원인 사슬 ({upstreamNodes.length})
                        </LineageLabel>
                        <LineageList>
                          {upstreamNodes.slice(0, 4).map((item) => (
                            <JumpChip
                              key={item.id}
                              type="button"
                              onClick={() => handleNodeInteraction(item.id)}
                            >
                              {item.label}
                            </JumpChip>
                          ))}
                        </LineageList>
                      </LineageGroup>
                    )}

                    {directCausalDetails.effects.length > 0 && (
                      <LineageGroup>
                        <LineageLabel $tone="effect">
                          직접 결과 ({directCausalDetails.effects.length}
                          {downstreamNodes.length > directCausalDetails.effects.length
                            ? ` · 누적 파생 ${downstreamNodes.length}`
                            : ''}
                          ) →
                        </LineageLabel>
                        <ReasonCardList>
                          {directCausalDetails.effects.slice(0, 3).map(({ edge, node }) => (
                            <ReasonItemBtn
                              key={edge.id}
                              type="button"
                              onClick={() => handleNodeInteraction(node.id)}
                            >
                              <ReasonTop>
                                <RelationTag $tone="effect">
                                  {edge.relationLabel ?? '결과'}
                                </RelationTag>
                                <strong>{node.label}</strong>
                              </ReasonTop>
                              {edge.description && (
                                <ReasonDesc>{edge.description}</ReasonDesc>
                              )}
                            </ReasonItemBtn>
                          ))}
                        </ReasonCardList>
                      </LineageGroup>
                    )}

                    {directCausalDetails.effects.length === 0 && downstreamNodes.length > 0 && (
                      <LineageGroup>
                        <LineageLabel $tone="effect">
                          파생 결과 사슬 ({downstreamNodes.length}) →
                        </LineageLabel>
                        <LineageList>
                          {downstreamNodes.slice(0, 4).map((item) => (
                            <JumpChip
                              key={item.id}
                              type="button"
                              onClick={() => handleNodeInteraction(item.id)}
                            >
                              {item.label}
                            </JumpChip>
                          ))}
                        </LineageList>
                      </LineageGroup>
                    )}

                    {neighborNodes.length > 0 && (
                      <LineageGroup>
                        <LineageLabel $tone="neutral">
                          연결 소속 · 주역 ({neighborNodes.length})
                        </LineageLabel>
                        <LineageList>
                          {neighborNodes.slice(0, 5).map((item) => (
                            <JumpChip
                              key={item.id}
                              type="button"
                              onClick={() => handleNodeInteraction(item.id)}
                            >
                              {item.label}
                            </JumpChip>
                          ))}
                        </LineageList>
                      </LineageGroup>
                    )}

                    <InspectorActions>
                      {lockedNode.openable && (
                        <ActionBtn
                          type="button"
                          $primary
                          onClick={() => onOpen(lockedNode.id, lockedNode)}
                        >
                          {openActionLabel(lockedNode)}
                          <FiExternalLink size={11} aria-hidden />
                        </ActionBtn>
                      )}
                      {model.nodes.length >= 3 && (
                        <ActionBtn
                          type="button"
                          onClick={() => {
                            setPathStartId(lockedNode.id)
                            setPathEndId(null)
                            setPickingPathTarget(true)
                          }}
                          title="다른 마디를 클릭해 두 마디 사이의 최단 인과·주역 연결 경로를 추적합니다"
                        >
                          <FiNavigation size={11} aria-hidden />
                          경로 추적
                        </ActionBtn>
                      )}
                      {onRecenter &&
                        lockedNode.kind === 'event' &&
                        lockedNode.id !== model.centerNodeId && (
                          <ActionBtn
                            type="button"
                            onClick={() => onRecenter(lockedNode.entityId)}
                          >
                            <FiTarget size={11} aria-hidden />
                            새 중심으로 펼치기
                          </ActionBtn>
                        )}
                    </InspectorActions>
                  </InspectorCard>
                )
              )}
            </CanvasMount>
          )}
        </StageArea>
      </Shell>
    </>
  )
}

export default Mindmap3DCanvas

const FullscreenBackdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1090;
  background: rgba(2, 6, 17, 0.72);
  backdrop-filter: blur(2px);
`

const Shell = styled.div<{ $height: number; $fullscreen: boolean }>`
  display: flex;
  flex-direction: column;
  height: ${({ $height, $fullscreen }) =>
    $fullscreen ? 'calc(100vh - 32px)' : `${$height}px`};
  min-height: 440px;
  border-radius: 16px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  overflow: hidden;

  ${({ $fullscreen }) =>
    $fullscreen &&
    `
    position: fixed;
    inset: 16px;
    z-index: 1100;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.52);
  `}
`

const TopBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 0 0 10px;
  background: ${({ theme }) => ledgerBackground(theme.mode)};
`

const BarGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

/** 아이콘 묶음 — 옅은 면 알약 하나에 단추 여럿 */
const IconGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.045)')};
`

/** 아이콘 단추 — 켜진 것은 흰 면 + 강조색, 꺼진 것은 흐린 글자. 고른 시점만 이름이 붙어 넓어진다 */
const IconToggle = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 30px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: ${({ theme, $active }) => ($active ? theme.colors.background.primary : 'transparent')};
  box-shadow: ${({ $active }) => ($active ? '0 1px 2px rgba(0,0,0,0.08), 0 1px 6px rgba(0,0,0,0.05)' : 'none')};
  color: ${({ theme, $active }) => ($active ? ledgerAccent(theme.mode) : theme.colors.text.tertiary)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s, color 0.14s;

  svg {
    width: 15px;
    height: 15px;
  }
  span {
    color: ${({ theme }) => theme.colors.text.primary};
    padding-right: 3px;
  }
  &:hover {
    color: ${({ theme, $active }) => ($active ? ledgerAccent(theme.mode) : theme.colors.text.primary)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

const HelpGlyph = styled.span`
  display: inline-flex;
  align-items: center;
  margin-left: 2px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: help;
  svg {
    width: 16px;
    height: 16px;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    border-radius: 50%;
  }
`

const SearchWrap = styled.div`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.045)')};
  color: ${({ theme }) => theme.colors.text.tertiary};

  > svg {
    width: 14px;
    height: 14px;
  }
`

const SearchInput = styled.input`
  width: 72px;
  transition: width 0.18s ease;
  &:focus {
    width: 150px;
  }
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SearchDropdown = styled.div`
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 30;
  width: 248px;
  max-height: 240px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 4px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.24);
`

const SearchResultBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 7px;
  border: none;
  border-radius: 4px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const SearchResultTitle = styled.span`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const StageArea = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'radial-gradient(circle at 50% 45%, #121c32 0%, #060912 88%)'
      : 'radial-gradient(circle at 50% 45%, #f6f9ff 0%, #e5ecf6 90%)'};
  overflow: hidden;
`

const CanvasMount = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
`

const PathPickBanner = styled.div`
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 15;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid #facc15;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(24, 20, 8, 0.94)' : 'rgba(254, 252, 232, 0.96)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
`

const BannerCancelBtn = styled.button`
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11px;
  cursor: pointer;
`

const BillboardChip = styled.button<{
  $roleState: ProjectedBillboard['roleState']
  $isActor: boolean
}>`
  position: absolute;
  transform: translate(-50%, -100%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 210px;
  padding: 2px 8px 2px 6px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $roleState, $isActor }) =>
      $roleState === 'focus' || $roleState === 'path'
        ? '#facc15'
        : $roleState === 'ancestor'
          ? '#38bdf8'
          : $roleState === 'descendant'
            ? '#f97316'
            : $isActor
              ? 'rgba(251, 191, 36, 0.55)'
              : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $isActor }) =>
    $isActor
      ? theme.mode === 'dark'
        ? 'rgba(30, 24, 12, 0.92)'
        : 'rgba(255, 251, 235, 0.95)'
      : theme.mode === 'dark'
        ? 'rgba(10, 16, 29, 0.88)'
        : 'rgba(255, 255, 255, 0.92)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  font-weight: ${({ $roleState }) => ($roleState === 'normal' ? 600 : 700)};
  cursor: pointer;
  z-index: ${({ $roleState }) =>
    $roleState === 'focus' || $roleState === 'path'
      ? 9
      : $roleState === 'normal'
        ? 2
        : 5};
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.18);
`

const StepBadge = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: #facc15;
  color: #111827;
  font-size: 10px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
`

const ChipDot = styled.span<{ $color: string }>`
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
`

const ChipNumber = styled.span`
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ChipTitle = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ChipYear = styled.span`
  flex-shrink: 0;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const BottomLegend = styled.div`
  position: absolute;
  left: 12px;
  bottom: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 5px 10px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(8, 13, 23, 0.7)' : 'rgba(255, 255, 255, 0.8)'};
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  pointer-events: none;
`

const LegendSwatches = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
`

const SwatchDot = styled.i<{ $color: string }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
`

const InspectorCard = styled.aside`
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 12;
  width: 282px;
  max-height: calc(100% - 24px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(11, 18, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)'};
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.24);
`

const InspectorHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`

const InspectorMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const InspectorTitle = styled.strong`
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

const LineageGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const LineageLabel = styled.span<{ $tone: 'cause' | 'effect' | 'neutral' }>`
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ theme, $tone }) =>
    $tone === 'cause'
      ? '#38bdf8'
      : $tone === 'effect'
        ? '#f97316'
        : theme.colors.text.tertiary};
`

const ReasonCardList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const ReasonItemBtn = styled.button`
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const ReasonTop = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;

  strong {
    flex: 1;
    font-size: 11.5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const RelationTag = styled.span<{ $tone: 'cause' | 'effect' }>`
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid
    ${({ $tone }) =>
      $tone === 'cause' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(249, 115, 22, 0.45)'};
  color: ${({ $tone }) => ($tone === 'cause' ? '#38bdf8' : '#f97316')};
  font-size: 10px;
  font-weight: 700;
`

const ReasonDesc = styled.span`
  font-size: 11px;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const PathStepList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 4px;
`

const PathStepBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  text-align: left;
  cursor: pointer;

  span:nth-child(2) {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const LineageList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`

const JumpChip = styled.button`
  max-width: 100%;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const InspectorActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 4px;
`

const ActionBtn = styled.button<{ $primary?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $primary }) =>
      $primary ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $primary }) =>
    $primary ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $primary }) =>
    $primary ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const FallbackBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  padding: 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
