/**
 * 조망 › 3D 시공간 큐브 (Space-Time Cube) — 연속·대형 사건의 하위 전개 입체 분석.
 *
 * - 바닥(X: 동서 경도, Z: 남북 위도) = 하위 사건들이 펼쳐진 전구·지역 지도
 * - 수직 높이(Y: 아래=시작 → 위=종료) = 시간의 흐름 및 시기(Phase) 층위
 * - 카메라 시점 전환을 통해 [3D 입체 조망] ↔ [위에서 보기(2D 지도)] ↔ [옆에서 보기(시간 연표)]를
 *   하나의 연속된 공간 안에서 자연스럽게 넘나들며, [▶ 시간순 추적]으로 전선 이동을 단계별 재생한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { geoPath, geoTransform } from 'd3-geo'
import {
  FiBox,
  FiLayers,
  FiMap,
  FiPause,
  FiPlay,
  FiRefreshCw,
  FiShuffle,
  FiTrendingUp,
} from 'react-icons/fi'
import styled, { useTheme } from 'styled-components'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { feature as topoFeature, mesh as topoMesh } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import worldAtlasCountries110m from 'world-atlas/countries-110m.json'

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
import type { EventOverviewNode, EventOverviewRelation } from '@/shared/api/event-overview'

import type { EventPhase } from '../detail/components/event-phase.lib'
import type { OverviewGrouping } from './event-overview.lib'
import {
  buildSpaceTimeCubeModel,
  type SpaceTimeCubeModel,
  type SpaceTimeNode3D,
} from './space-time-cube.lib'

const MAP_GROUP_COLORS = ['#0d9488', '#d97706', '#db2777', '#0b57d0', '#65a30d'] as const
const MAP_OTHER_COLOR = '#6e6e6e'

type CameraPresetKey = 'iso' | 'map' | 'timeline'

interface CameraGoal {
  position: THREE.Vector3
  target: THREE.Vector3
}

interface ProjectedBadge {
  id: string
  number: string
  title: string
  color: string
  screenX: number
  screenY: number
  emphasized: boolean
}

export interface OverviewSpaceTimePanelProps {
  root: EventOverviewNode
  ordered: ReadonlyArray<EventOverviewNode>
  numberById: ReadonlyMap<string, string>
  dateLabelById: ReadonlyMap<string, string>
  grouping: OverviewGrouping
  relations: ReadonlyArray<EventOverviewRelation>
  rootPhases?: ReadonlyArray<EventPhase>
  visibleIds: Set<string> | null
  hotId: string | null
  onHover: (id: string | null) => void
  onOpen: (id: string) => void
}

function presetCameraGoal(preset: CameraPresetKey, cubeHeight: number): CameraGoal {
  const midY = cubeHeight * 0.46
  if (preset === 'map') {
    return {
      position: new THREE.Vector3(0, 23.5, 0.04),
      target: new THREE.Vector3(0, 0, 0),
    }
  }
  if (preset === 'timeline') {
    return {
      position: new THREE.Vector3(0, midY, 23.5),
      target: new THREE.Vector3(0, midY, 0),
    }
  }
  return {
    position: new THREE.Vector3(14.8, 11.4, 15.8),
    target: new THREE.Vector3(0, midY, 0),
  }
}

/**
 * 큐브 바닥(Y=0)에 깔리는 지역 지도 캔버스 텍스처.
 * space-time-cube.lib.ts의 (minLng..maxLng, minLat..maxLat) 투영 비율과 1:1 일치하도록 렌더링한다.
 */
function createRegionalFloorTexture(
  bounds: SpaceTimeCubeModel['bounds'],
  isDark: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return new THREE.CanvasTexture(canvas)
  }

  ctx.fillStyle = isDark ? '#0b1220' : '#eaf0f8'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const lngSpan = Math.max(0.5, bounds.maxLng - bounds.minLng)
  const latSpan = Math.max(0.5, bounds.maxLat - bounds.minLat)

  const projection = geoTransform({
    point(lng: number, lat: number) {
      const px = ((lng - bounds.minLng) / lngSpan) * canvas.width
      const py = ((bounds.maxLat - lat) / latSpan) * canvas.height
      this.stream.point(px, py)
    },
  })
  const pathGenerator = geoPath(projection, ctx)

  const topology = worldAtlasCountries110m as unknown as Topology<{
    countries: GeometryCollection
    land: GeometryCollection
  }>
  const landGeo = topoFeature(topology, topology.objects.land)
  ctx.beginPath()
  pathGenerator(landGeo)
  ctx.fillStyle = isDark ? '#182338' : '#ffffff'
  ctx.fill()
  ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.36)' : 'rgba(51, 65, 85, 0.35)'
  ctx.lineWidth = 1.6
  ctx.stroke()

  const bordersMesh = topoMesh(
    topology,
    topology.objects.countries,
    (left, right) => left !== right,
  )
  ctx.beginPath()
  pathGenerator(bordersMesh)
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(100, 116, 139, 0.26)'
  ctx.lineWidth = 1.1
  ctx.stroke()

  // 경위도 격자선 (4x4 등분)
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)'
  ctx.lineWidth = 1
  for (let gridStep = 1; gridStep < 4; gridStep += 1) {
    const ratio = gridStep / 4
    const pos = Math.round(ratio * canvas.width)
    ctx.beginPath()
    ctx.moveTo(pos, 0)
    ctx.lineTo(pos, canvas.height)
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(0, pos)
    ctx.lineTo(canvas.width, pos)
    ctx.stroke()
  }

  // 방위 및 경위도 표기
  ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.72)' : 'rgba(71, 85, 105, 0.78)'
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(`N · ${bounds.maxLat.toFixed(1)}°`, canvas.width / 2, 30)
  ctx.fillText(`S · ${bounds.minLat.toFixed(1)}°`, canvas.width / 2, canvas.height - 14)

  ctx.textAlign = 'left'
  ctx.fillText(`W ${bounds.minLng.toFixed(1)}°`, 16, canvas.height / 2)
  ctx.textAlign = 'right'
  ctx.fillText(`E ${bounds.maxLng.toFixed(1)}°`, canvas.width - 16, canvas.height / 2)

  // 테두리 프레임
  ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.42)' : 'rgba(37, 99, 235, 0.32)'
  ctx.lineWidth = 4
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function OverviewSpaceTimePanel({
  root,
  ordered,
  numberById,
  dateLabelById,
  grouping,
  relations,
  rootPhases = [],
  visibleIds,
  hotId,
  onHover,
  onOpen,
}: OverviewSpaceTimePanelProps) {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  const [preset, setPreset] = useState<CameraPresetKey>('iso')
  const [showTrajectory, setShowTrajectory] = useState(true)
  const [showCausal, setShowCausal] = useState(true)
  const [showSlices, setShowSlices] = useState(true)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playIndex, setPlayIndex] = useState<number | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [badges, setBadges] = useState<ProjectedBadge[]>([])

  const groupIndex = useMemo(
    () => new Map(grouping.groups.map((groupItem) => [groupItem.id, groupItem.index])),
    [grouping],
  )
  const colorOf = useCallback(
    (eventId: string) => {
      const groupId = grouping.groupIdOf.get(eventId)
      const idx = groupId !== undefined ? groupIndex.get(groupId) : undefined
      return idx !== undefined && idx < MAP_GROUP_COLORS.length
        ? MAP_GROUP_COLORS[idx]
        : MAP_OTHER_COLOR
    },
    [grouping, groupIndex],
  )

  const model = useMemo(
    () =>
      buildSpaceTimeCubeModel({
        root,
        ordered,
        numberById,
        dateLabelById,
        colorOf,
        phases: rootPhases,
        relations,
      }),
    [root, ordered, numberById, dateLabelById, colorOf, rootPhases, relations],
  )

  const playableNodes = useMemo(
    () =>
      visibleIds
        ? model.nodes.filter((nodeItem) => visibleIds.has(nodeItem.id))
        : model.nodes,
    [model.nodes, visibleIds],
  )

  const activePlayNode =
    playIndex !== null && playableNodes[playIndex] ? playableNodes[playIndex] : null
  const effectiveHotId = activePlayNode?.id ?? hotId

  // Three.js 씬 레퍼런스
  const stageRef = useRef<HTMLDivElement | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const contentGroupRef = useRef<THREE.Group | null>(null)
  const floorMatRef = useRef<THREE.MeshBasicMaterial | null>(null)
  const cameraGoalRef = useRef<CameraGoal | null>(null)
  const nodesRef = useRef<ReadonlyArray<SpaceTimeNode3D>>(model.nodes)
  const hotIdRef = useRef<string | null>(effectiveHotId)
  const visibleIdsRef = useRef<Set<string> | null>(visibleIds)
  const onHoverRef = useRef(onHover)
  const onOpenRef = useRef(onOpen)

  nodesRef.current = model.nodes
  hotIdRef.current = effectiveHotId
  visibleIdsRef.current = visibleIds
  onHoverRef.current = onHover
  onOpenRef.current = onOpen

  const applyCameraPreset = useCallback(
    (nextPreset: CameraPresetKey) => {
      setIsPlaying(false)
      setPlayIndex(null)
      setPreset(nextPreset)
      cameraGoalRef.current = presetCameraGoal(nextPreset, model.cubeSize.height)
    },
    [model.cubeSize.height],
  )

  const focusNode3D = useCallback((nodeItem: SpaceTimeNode3D) => {
    const cam = cameraRef.current
    if (!cam) return
    const currentOffset = cam.position
      .clone()
      .sub(controlsRef.current?.target ?? new THREE.Vector3(0, 4.5, 0))
    const clampedDist = Math.min(18, Math.max(9.5, currentOffset.length()))
    const nextTarget = new THREE.Vector3(nodeItem.posX, nodeItem.posY, nodeItem.posZ)
    const nextPos = nextTarget
      .clone()
      .add(currentOffset.normalize().multiplyScalar(clampedDist))
    nextPos.y = Math.max(2.2, nextPos.y)
    cameraGoalRef.current = {
      position: nextPos,
      target: nextTarget,
    }
  }, [])

  // 시간순 자동 추적 타이머
  useEffect(() => {
    if (!isPlaying || playableNodes.length === 0) return undefined
    const timer = window.setInterval(() => {
      setPlayIndex((prev) => {
        const nextIdx = prev === null ? 0 : prev + 1
        if (nextIdx >= playableNodes.length) {
          setIsPlaying(false)
          return prev
        }
        return nextIdx
      })
    }, 1500)
    return () => window.clearInterval(timer)
  }, [isPlaying, playableNodes.length])

  useEffect(() => {
    if (!activePlayNode) return
    onHoverRef.current(activePlayNode.id)
    focusNode3D(activePlayNode)
  }, [activePlayNode, focusNode3D])

  const handleTogglePlayback = () => {
    if (playableNodes.length === 0) return
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    const nextStart =
      playIndex === null || playIndex >= playableNodes.length - 1 ? 0 : playIndex
    setPreset('iso')
    setPlayIndex(nextStart)
    setIsPlaying(true)
  }

  // 1) WebGL 렌더러 · 카메라 · 컨트롤 초기화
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

    const initWidth = Math.max(320, container.clientWidth)
    const initHeight = Math.max(420, container.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(initWidth, initHeight)
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, initWidth / initHeight, 0.1, 160)
    const initialGoal = presetCameraGoal('iso', model.cubeSize.height)
    camera.position.copy(initialGoal.position)
    cameraRef.current = camera

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 6
    controls.maxDistance = 42
    controls.maxPolarAngle = Math.PI * 0.495
    controls.target.copy(initialGoal.target)
    controls.update()
    controlsRef.current = controls

    const cancelGoalOnUserDrag = () => {
      cameraGoalRef.current = null
    }
    controls.addEventListener('start', cancelGoalOnUserDrag)

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.3)
    scene.add(ambientLight)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15)
    keyLight.position.set(16, 24, 18)
    scene.add(keyLight)

    // 바닥 지도 플레인
    const floorGeo = new THREE.PlaneGeometry(model.cubeSize.width, model.cubeSize.depth)
    const floorMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    })
    floorMatRef.current = floorMat
    const floorMesh = new THREE.Mesh(floorGeo, floorMat)
    floorMesh.rotation.x = -Math.PI / 2
    floorMesh.position.y = 0
    scene.add(floorMesh)

    const contentGroup = new THREE.Group()
    scene.add(contentGroup)
    contentGroupRef.current = contentGroup

    // 포인터 클릭 · 호버 레이캐스팅
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    let pointerDownPos: { posX: number; posY: number } | null = null

    const pickNodeId = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      const hits = raycaster.intersectObjects(contentGroup.children, false)
      const matched = hits.find(
        (hitItem) => typeof hitItem.object.userData?.nodeId === 'string',
      )
      return matched ? (matched.object.userData.nodeId as string) : null
    }

    const onPointerDown = (pointerEvent: PointerEvent) => {
      pointerDownPos = { posX: pointerEvent.clientX, posY: pointerEvent.clientY }
    }

    const onPointerMove = (pointerEvent: PointerEvent) => {
      if (pointerEvent.buttons > 0) return
      const hitId = pickNodeId(pointerEvent.clientX, pointerEvent.clientY)
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab'
      if (hitId !== hotIdRef.current) {
        onHoverRef.current(hitId)
      }
    }

    const onPointerUp = (pointerEvent: PointerEvent) => {
      if (!pointerDownPos) return
      const moved = Math.hypot(
        pointerEvent.clientX - pointerDownPos.posX,
        pointerEvent.clientY - pointerDownPos.posY,
      )
      pointerDownPos = null
      if (moved > 6) return
      const hitId = pickNodeId(pointerEvent.clientX, pointerEvent.clientY)
      if (hitId) {
        onOpenRef.current(hitId)
      }
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const nextW = Math.max(320, container.clientWidth)
            const nextH = Math.max(420, container.clientHeight)
            camera.aspect = nextW / nextH
            camera.updateProjectionMatrix()
            renderer.setSize(nextW, nextH)
          })
        : null
    resizeObserver?.observe(container)

    let rafId = 0
    let lastBadgeSync = 0
    const tempProjVec = new THREE.Vector3()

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

      controls.update()
      renderer.render(scene, camera)

      // 110ms 간격으로 주요/강조 노드의 2D 이름표 좌표 갱신
      if (timestamp - lastBadgeSync > 110) {
        lastBadgeSync = timestamp
        const stageW = container.clientWidth
        const stageH = container.clientHeight
        const activeFilter = visibleIdsRef.current
        const currentHot = hotIdRef.current
        const sourceNodes = nodesRef.current
        const maxPlainBadges = sourceNodes.length <= 16 ? 16 : 10
        const nextBadges: ProjectedBadge[] = []

        for (const nodeItem of sourceNodes) {
          if (activeFilter && !activeFilter.has(nodeItem.id) && nodeItem.id !== currentHot) {
            continue
          }
          const isHot = nodeItem.id === currentHot
          if (!isHot && !nodeItem.isCollection && nextBadges.length >= maxPlainBadges) {
            continue
          }
          tempProjVec.set(nodeItem.posX, nodeItem.posY + 0.36, nodeItem.posZ)
          tempProjVec.project(camera)
          if (tempProjVec.z > 1 || tempProjVec.z < -1) continue
          const screenX = (tempProjVec.x * 0.5 + 0.5) * stageW
          const screenY = (-tempProjVec.y * 0.5 + 0.5) * stageH
          if (screenX < 28 || screenX > stageW - 28 || screenY < 20 || screenY > stageH - 20) {
            continue
          }
          nextBadges.push({
            id: nodeItem.id,
            number: nodeItem.number,
            title: nodeItem.title,
            color: nodeItem.color,
            screenX: Math.round(screenX),
            screenY: Math.round(screenY),
            emphasized: isHot,
          })
        }
        setBadges(nextBadges)
      }
    }
    rafId = window.requestAnimationFrame(animate)

    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObserver?.disconnect()
      controls.removeEventListener('start', cancelGoalOnUserDrag)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
      floorGeo.dispose()
      if (floorMat.map) floorMat.map.dispose()
      floorMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement)
      }
      cameraRef.current = null
      controlsRef.current = null
      contentGroupRef.current = null
      floorMatRef.current = null
    }
  }, [model.cubeSize.depth, model.cubeSize.height, model.cubeSize.width])

  // 2) 지역 바닥 지도 텍스처 갱신 (테마 또는 경계 변경 시)
  useEffect(() => {
    const floorMat = floorMatRef.current
    if (!floorMat) return undefined
    const nextTexture = createRegionalFloorTexture(model.bounds, isDark)
    const previousMap = floorMat.map
    floorMat.map = nextTexture
    floorMat.needsUpdate = true
    if (previousMap) previousMap.dispose()
    return undefined
  }, [model.bounds, isDark])

  // 3) 큐브 와이어프레임 · 시간 층위 슬라이스 · 3D 사건 구체 · 수직 낙하선 · 궤적 곡선 갱신
  useEffect(() => {
    const group = contentGroupRef.current
    if (!group) return undefined

    const disposables: Array<{ dispose: () => void }> = []
    group.clear()

    const halfW = model.cubeSize.width / 2
    const halfD = model.cubeSize.depth / 2
    const topY = model.cubeSize.height

    // 3-1) 큐브 네 모서리 수직 시간 기둥 및 상단 테두리
    const frameColor = isDark ? 0x334155 : 0x94a3b8
    const frameMat = new THREE.LineBasicMaterial({
      color: frameColor,
      transparent: true,
      opacity: isDark ? 0.5 : 0.45,
    })
    disposables.push(frameMat)

    const corners: ReadonlyArray<readonly [number, number]> = [
      [-halfW, -halfD],
      [halfW, -halfD],
      [halfW, halfD],
      [-halfW, halfD],
    ]
    for (const [cornerX, cornerZ] of corners) {
      const postGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cornerX, 0, cornerZ),
        new THREE.Vector3(cornerX, topY, cornerZ),
      ])
      disposables.push(postGeo)
      group.add(new THREE.Line(postGeo, frameMat))
    }

    const ceilingGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW, topY, -halfD),
      new THREE.Vector3(halfW, topY, -halfD),
      new THREE.Vector3(halfW, topY, halfD),
      new THREE.Vector3(-halfW, topY, halfD),
      new THREE.Vector3(-halfW, topY, -halfD),
    ])
    disposables.push(ceilingGeo)
    group.add(new THREE.Line(ceilingGeo, frameMat))

    // 3-2) 수직 시간 층위(Elevation Slices) 반투명 평면
    if (showSlices) {
      const slicePlaneGeo = new THREE.PlaneGeometry(
        model.cubeSize.width,
        model.cubeSize.depth,
      )
      disposables.push(slicePlaneGeo)

      for (const sliceItem of model.slices) {
        const sliceMat = new THREE.MeshBasicMaterial({
          color: sliceItem.isPhase ? 0x38bdf8 : isDark ? 0x64748b : 0x94a3b8,
          transparent: true,
          opacity: sliceItem.isPhase ? (isDark ? 0.07 : 0.06) : 0.03,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
        disposables.push(sliceMat)
        const sliceMesh = new THREE.Mesh(slicePlaneGeo, sliceMat)
        sliceMesh.rotation.x = -Math.PI / 2
        sliceMesh.position.y = sliceItem.posY
        group.add(sliceMesh)

        const borderGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-halfW, sliceItem.posY, -halfD),
          new THREE.Vector3(halfW, sliceItem.posY, -halfD),
          new THREE.Vector3(halfW, sliceItem.posY, halfD),
          new THREE.Vector3(-halfW, sliceItem.posY, halfD),
          new THREE.Vector3(-halfW, sliceItem.posY, -halfD),
        ])
        const borderMat = new THREE.LineBasicMaterial({
          color: sliceItem.isPhase ? 0x38bdf8 : frameColor,
          transparent: true,
          opacity: sliceItem.isPhase ? 0.34 : 0.18,
        })
        disposables.push(borderGeo, borderMat)
        group.add(new THREE.Line(borderGeo, borderMat))
      }
    }

    // 3-3) 시간순 3D 전선 이동 궤적선 (Trajectory Curve)
    const activeSequence = visibleIds
      ? model.nodes.filter((nodeItem) => visibleIds.has(nodeItem.id))
      : model.nodes

    if (showTrajectory && activeSequence.length >= 2) {
      const trajVectors = activeSequence.map(
        (nodeItem) => new THREE.Vector3(nodeItem.posX, nodeItem.posY, nodeItem.posZ),
      )
      const curvePoints =
        trajVectors.length >= 3
          ? new THREE.CatmullRomCurve3(trajVectors, false, 'catmullrom', 0.25).getPoints(
              Math.min(240, trajVectors.length * 14),
            )
          : trajVectors
      const trajGeo = new THREE.BufferGeometry().setFromPoints(curvePoints)
      const trajMat = new THREE.LineBasicMaterial({
        color: isDark ? 0x60a5fa : 0x2563eb,
        transparent: true,
        opacity: 0.72,
      })
      disposables.push(trajGeo, trajMat)
      group.add(new THREE.Line(trajGeo, trajMat))
    }

    // 3-4) 큐브 내부 인과 브리지 아크
    if (showCausal && model.causalBridges.length > 0) {
      const nodeLookup = new Map(model.nodes.map((nodeItem) => [nodeItem.id, nodeItem]))
      for (const bridge of model.causalBridges) {
        const fromNode = nodeLookup.get(bridge.fromId)
        const toNode = nodeLookup.get(bridge.toId)
        if (!fromNode || !toNode) continue
        if (visibleIds && (!visibleIds.has(fromNode.id) || !visibleIds.has(toNode.id))) {
          continue
        }
        const startVec = new THREE.Vector3(fromNode.posX, fromNode.posY, fromNode.posZ)
        const endVec = new THREE.Vector3(toNode.posX, toNode.posY, toNode.posZ)
        const midVec = startVec.clone().add(endVec).multiplyScalar(0.5)
        midVec.y += 0.65
        const bridgeCurve = new THREE.QuadraticBezierCurve3(startVec, midVec, endVec)
        const bridgeGeo = new THREE.BufferGeometry().setFromPoints(
          bridgeCurve.getPoints(26),
        )
        const bridgeMat = new THREE.LineBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.88,
        })
        disposables.push(bridgeGeo, bridgeMat)
        group.add(new THREE.Line(bridgeGeo, bridgeMat))
      }
    }

    // 3-5) 각 하위 사건 3D 구체 · 지속시간 수직 바 · 바닥 투영 낙하선
    const sphereGeo = new THREE.SphereGeometry(0.24, 20, 20)
    const collectionGeo = new THREE.OctahedronGeometry(0.32, 0)
    const shadowRingGeo = new THREE.RingGeometry(0.14, 0.24, 20)
    disposables.push(sphereGeo, collectionGeo, shadowRingGeo)

    for (const nodeItem of model.nodes) {
      const isDimmed = Boolean(visibleIds && !visibleIds.has(nodeItem.id))
      const isHot = nodeItem.id === effectiveHotId
      const baseColor = new THREE.Color(isHot ? '#facc15' : nodeItem.color)

      const nodeMat = new THREE.MeshPhongMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: isHot ? 0.68 : isDimmed ? 0.08 : 0.3,
        transparent: true,
        opacity: isDimmed ? 0.22 : 0.95,
      })
      disposables.push(nodeMat)

      const nodeMesh = new THREE.Mesh(
        nodeItem.isCollection ? collectionGeo : sphereGeo,
        nodeMat,
      )
      nodeMesh.position.set(nodeItem.posX, nodeItem.posY, nodeItem.posZ)
      if (isHot) {
        nodeMesh.scale.setScalar(1.38)
      }
      nodeMesh.userData = { nodeId: nodeItem.id }
      group.add(nodeMesh)

      // 사건 기간이 긴 경우 시작 Y ~ 종료 Y 수직 지속 기둥 표시
      const durationSpan = nodeItem.endPosY - nodeItem.posY
      if (durationSpan > 0.18) {
        const barGeo = new THREE.CylinderGeometry(0.055, 0.055, durationSpan, 8)
        const barMat = new THREE.MeshBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: isDimmed ? 0.12 : 0.45,
        })
        disposables.push(barGeo, barMat)
        const barMesh = new THREE.Mesh(barGeo, barMat)
        barMesh.position.set(
          nodeItem.posX,
          nodeItem.posY + durationSpan / 2,
          nodeItem.posZ,
        )
        barMesh.userData = { nodeId: nodeItem.id }
        group.add(barMesh)
      }

      // 바닥 지도로 내려꽂히는 수직 투영선 + 바닥 그림자 링
      if (!isDimmed || isHot) {
        const dropGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(nodeItem.posX, 0.02, nodeItem.posZ),
          new THREE.Vector3(nodeItem.posX, nodeItem.posY, nodeItem.posZ),
        ])
        const dropMat = new THREE.LineBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: isHot ? 0.85 : 0.34,
        })
        disposables.push(dropGeo, dropMat)
        group.add(new THREE.Line(dropGeo, dropMat))

        const ringMat = new THREE.MeshBasicMaterial({
          color: baseColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isHot ? 0.88 : 0.45,
        })
        disposables.push(ringMat)
        const ringMesh = new THREE.Mesh(shadowRingGeo, ringMat)
        ringMesh.rotation.x = -Math.PI / 2
        ringMesh.position.set(nodeItem.posX, 0.02, nodeItem.posZ)
        ringMesh.userData = { nodeId: nodeItem.id }
        group.add(ringMesh)
      }
    }

    return () => {
      for (const item of disposables) item.dispose()
    }
  }, [
    model,
    isDark,
    visibleIds,
    effectiveHotId,
    showTrajectory,
    showCausal,
    showSlices,
  ])

  return (
    <CubeSection aria-label="3D 시공간 전장 큐브">
      <TopToolbar>
        <ToolbarGroup>
          <PresetSwitch role="group" aria-label="3D 카메라 시점 변환">
            <PresetBtn
              type="button"
              $active={preset === 'iso'}
              aria-pressed={preset === 'iso'}
              onClick={() => applyCameraPreset('iso')}
              title="지리(바닥)와 시간(높이)을 동시에 보는 3D 입체 시점"
            >
              <FiBox size={13} aria-hidden />
              입체 조망 (3D)
            </PresetBtn>
            <PresetBtn
              type="button"
              $active={preset === 'map'}
              aria-pressed={preset === 'map'}
              onClick={() => applyCameraPreset('map')}
              title="위에서 수직으로 내려다보아 시간축을 바닥 지도로 압축합니다"
            >
              <FiMap size={13} aria-hidden />
              위에서 보기 (지도)
            </PresetBtn>
            <PresetBtn
              type="button"
              $active={preset === 'timeline'}
              aria-pressed={preset === 'timeline'}
              onClick={() => applyCameraPreset('timeline')}
              title="옆에서 수평으로 바라보아 동서 위치 대비 시간 상승 흐름(연표)을 봅니다"
            >
              <FiTrendingUp size={13} aria-hidden />
              옆에서 보기 (연표)
            </PresetBtn>
          </PresetSwitch>

          <PlayBtn
            type="button"
            $playing={isPlaying}
            onClick={handleTogglePlayback}
            disabled={playableNodes.length === 0}
            title="하위 사건들을 시간 순서대로 하나씩 카메라로 따라가며 입체 전선 이동을 추적합니다"
          >
            {isPlaying ? <FiPause size={13} aria-hidden /> : <FiPlay size={13} aria-hidden />}
            {isPlaying && playIndex !== null
              ? `추적 중 (${playIndex + 1}/${playableNodes.length})`
              : '시간순 추적'}
          </PlayBtn>

          <StatsSummary>
            하위 <strong>{model.nodes.length}건</strong>
            <span>
              {' '}
              (정밀 좌표 {model.exactCount}
              {model.approximatedCount > 0 ? ` · 보정 위치 ${model.approximatedCount}` : ''})
            </span>
          </StatsSummary>
        </ToolbarGroup>

        <ToolbarGroup>
          <ToggleBtn
            type="button"
            $active={showTrajectory}
            aria-pressed={showTrajectory}
            onClick={() => setShowTrajectory((prev) => !prev)}
          >
            전개 궤적선
          </ToggleBtn>
          {model.causalBridges.length > 0 && (
            <ToggleBtn
              type="button"
              $active={showCausal}
              aria-pressed={showCausal}
              onClick={() => setShowCausal((prev) => !prev)}
            >
              <FiShuffle size={12} aria-hidden />
              내부 인과 ({model.causalBridges.length})
            </ToggleBtn>
          )}
          <ToggleBtn
            type="button"
            $active={showSlices}
            aria-pressed={showSlices}
            onClick={() => setShowSlices((prev) => !prev)}
          >
            <FiLayers size={12} aria-hidden />
            시간 층위면
          </ToggleBtn>
          <ToggleBtn
            type="button"
            onClick={() => applyCameraPreset('iso')}
            title="기본 3D 입체 시점으로 되돌립니다"
          >
            <FiRefreshCw size={12} aria-hidden />
            초기화
          </ToggleBtn>
        </ToolbarGroup>
      </TopToolbar>

      <BodyLayout>
        <StageWrapper>
          {webglFailed ? (
            <FallbackNotice role="status">
              <strong>WebGL 3D 가속을 사용할 수 없는 환경입니다.</strong>
              <span>상단 보기 탭의 「발생 지도」나 「간트 연표」를 이용해 주세요.</span>
            </FallbackNotice>
          ) : (
            <CanvasContainer ref={stageRef}>
              {badges.map((badge) => (
                <NodeCallout
                  key={badge.id}
                  type="button"
                  $emphasized={badge.emphasized}
                  style={{
                    left: `${badge.screenX}px`,
                    top: `${badge.screenY}px`,
                  }}
                  onMouseEnter={() => onHover(badge.id)}
                  onMouseLeave={() => onHover(null)}
                  onClick={() => onOpen(badge.id)}
                >
                  <CalloutNum $color={badge.color}>{badge.number}</CalloutNum>
                  <CalloutLabel>{badge.title}</CalloutLabel>
                </NodeCallout>
              ))}

              <AxisGuideOverlay aria-hidden>
                <span>바닥(X·Z): 전장 지도 · 높이(Y ↑): 시간 흐름(아래=초기 → 위=후기)</span>
              </AxisGuideOverlay>
            </CanvasContainer>
          )}
        </StageWrapper>

        <SequenceRail aria-label="시간순 하위 사건 궤적 목록">
          <RailHeader>
            <strong>시공간 상승 순서 (아래→위)</strong>
            <span>{playableNodes.length}건</span>
          </RailHeader>

          {model.slices.some((sliceItem) => sliceItem.isPhase) && (
            <PhaseChipStrip>
              {model.slices
                .filter((sliceItem) => sliceItem.isPhase)
                .map((sliceItem) => (
                  <PhaseChip key={sliceItem.id}>
                    {sliceItem.label}
                    {sliceItem.sublabel ? ` (${sliceItem.sublabel})` : ''}
                  </PhaseChip>
                ))}
            </PhaseChipStrip>
          )}

          <RailList>
            {model.nodes.map((nodeItem) => {
              const isDimmed = Boolean(visibleIds && !visibleIds.has(nodeItem.id))
              const isHot = nodeItem.id === effectiveHotId
              return (
                <RailItemBtn
                  key={nodeItem.id}
                  type="button"
                  $hot={isHot}
                  $dimmed={isDimmed}
                  onMouseEnter={() => {
                    if (!isPlaying) onHover(nodeItem.id)
                  }}
                  onMouseLeave={() => {
                    if (!isPlaying) onHover(null)
                  }}
                  onClick={() => {
                    focusNode3D(nodeItem)
                    onOpen(nodeItem.id)
                  }}
                >
                  <RailItemTop>
                    <NodeNumBadge $color={nodeItem.color}>{nodeItem.number}</NodeNumBadge>
                    <RailDate>{nodeItem.dateLabel || '날짜 미상'}</RailDate>
                  </RailItemTop>
                  <RailTitle>{nodeItem.title}</RailTitle>
                  <RailMeta>
                    {nodeItem.locationLabel}
                    {!nodeItem.isExactCoord ? ' · 추정' : ''}
                  </RailMeta>
                </RailItemBtn>
              )
            })}
          </RailList>
        </SequenceRail>
      </BodyLayout>
    </CubeSection>
  )
}

export default OverviewSpaceTimePanel

const CubeSection = styled.section`
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  overflow: hidden;
`

const TopToolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 9px 14px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const ToolbarGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const PresetSwitch = styled.div`
  display: inline-flex;
  padding: 2px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
`

const PresetBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border: none;
  border-radius: 4px;
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  cursor: pointer;

  &:hover {
    color: ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  }
`

const PlayBtn = styled.button<{ $playing: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $playing }) =>
      $playing ? '#f97316' : ledgerAccentBorder(theme.mode)};
  background: ${({ theme, $playing }) =>
    $playing ? 'rgba(249, 115, 22, 0.14)' : ledgerAccentSubtle(theme.mode)};
  color: ${({ theme, $playing }) =>
    $playing ? '#f97316' : ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const ToggleBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }
`

const StatsSummary = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const BodyLayout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 290px;
  height: 580px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
    height: auto;
  }
`

const StageWrapper = styled.div`
  position: relative;
  min-height: 460px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'radial-gradient(circle at 50% 42%, #111b2e 0%, #060a12 86%)'
      : 'radial-gradient(circle at 50% 42%, #f5f8fd 0%, #e4ebf5 88%)'};
  overflow: hidden;
`

const CanvasContainer = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 460px;
`

const NodeCallout = styled.button<{ $emphasized: boolean }>`
  position: absolute;
  transform: translate(-50%, -100%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 190px;
  padding: 2px 7px 2px 4px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $emphasized }) =>
      $emphasized ? '#facc15' : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(11, 18, 32, 0.88)' : 'rgba(255, 255, 255, 0.92)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  font-weight: ${({ $emphasized }) => ($emphasized ? 700 : 600)};
  cursor: pointer;
  z-index: ${({ $emphasized }) => ($emphasized ? 5 : 2)};
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.18);
`

const CalloutNum = styled.span<{ $color: string }>`
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 999px;
  background: ${({ $color }) => $color};
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`

const CalloutLabel = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const AxisGuideOverlay = styled.div`
  position: absolute;
  left: 12px;
  bottom: 10px;
  padding: 5px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(9, 14, 24, 0.8)' : 'rgba(255, 255, 255, 0.86)'};
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  pointer-events: none;
`

const SequenceRail = styled.aside`
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};

  @media (max-width: 960px) {
    border-left: none;
    border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    max-height: 320px;
  }
`

const RailHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const PhaseChipStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 7px 10px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const PhaseChip = styled.span`
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 10.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RailList = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const RailItemBtn = styled.button<{ $hot: boolean; $dimmed: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 7px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $hot }) => ($hot ? ledgerAccentBorder(theme.mode) : 'transparent')};
  background: ${({ theme, $hot }) =>
    $hot ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.42 : 1)};
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme, $hot }) =>
      $hot ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }
`

const RailItemTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`

const NodeNumBadge = styled.span<{ $color: string }>`
  padding: 1px 6px;
  border-radius: 999px;
  background: ${({ $color }) => $color};
  color: #ffffff;
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`

const RailDate = styled.span`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RailTitle = styled.span`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const RailMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const FallbackNotice = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  min-height: 420px;
  padding: 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
