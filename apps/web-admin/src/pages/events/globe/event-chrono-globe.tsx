/**
 * 4D 시공 지구본 · 도미노 아틀라스 (Chrono-Globe) — `/events?view=globe`
 *
 * - 3D 지구본(Three.js + 오프라인 세계 대륙/국경 고해상도 캔버스 텍스처) 위에
 *   사건 규모(하위 사건·참여국·연관 수)에 비례하는 3D 빛 기둥(Beacon Pillar)을 세운다.
 * - [전체 필터 조망] 모드에서는 상단 검색·분야·국가·세기 필터를 통과한 사건 전체를 한눈에 보고,
 *   [4D 시대 재생] 모드에서는 하단 YearScrubber(▶ 재생 · 1/5/10년 단위)로 시대를 넘기며
 *   당해 발발한 사건의 충격파 링과 당사국 교전·인과 도미노 3D 탄도 아크가 지구 위에서 번져 나간다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'
import {
  FiCompass,
  FiExternalLink,
  FiGlobe,
  FiLayers,
  FiPlay,
  FiRefreshCw,
  FiRotateCw,
  FiShuffle,
} from 'react-icons/fi'
import { Link } from 'react-router-dom'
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
import {
  EVENT_RELATION_LABELS,
  type EventRelationType,
  getEventRelations,
} from '@/shared/api/event-relations'
import { pathKeys } from '@/shared/router'
import { YearScrubber } from '@/shared/ui/year-scrubber'

import {
  buildCountryCoordinateIndex,
  buildGlobeArcs,
  buildGlobeBeacons,
  buildGlobeMilestones,
  type CountryCoordinateRef,
  filterBeaconsByYear,
  type GlobeArc,
  type GlobeBeacon,
  type GlobeEventSource,
  greatCircleRadians,
  latLngToCartesian,
} from './chrono-globe.lib'

export interface EventChronoGlobeProps {
  events: ReadonlyArray<GlobeEventSource>
  countries: ReadonlyArray<CountryCoordinateRef>
  historicalCountries: ReadonlyArray<CountryCoordinateRef>
  selectedEventId: string | null
  onSelectEvent: (eventId: string) => void
  hasMoreData?: boolean
  onLoadAllEvents?: () => void
}

type GlobeTimeMode = 'all' | 'playback'

interface ProjectedCallout {
  id: string
  title: string
  yearLabel: string
  color: string
  screenX: number
  screenY: number
  selected: boolean
}

interface HoverTip {
  beacon: GlobeBeacon
  clientX: number
  clientY: number
}

const GLOBE_RADIUS = 1

/**
 * 오프라인 세계 대륙·국경·경위선 2048×1024 캔버스 텍스처 생성.
 * 외부 타일 서버나 API 키 없이 즉시 고해상도 지구본 표면을 렌더링한다.
 */
function createWorldCartographyTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return new THREE.CanvasTexture(canvas)
  }

  // 1) 해양 배경 그라디언트
  const oceanGradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
  if (isDark) {
    oceanGradient.addColorStop(0, '#070b14')
    oceanGradient.addColorStop(0.5, '#0c1424')
    oceanGradient.addColorStop(1, '#070b14')
  } else {
    oceanGradient.addColorStop(0, '#e3ebf5')
    oceanGradient.addColorStop(0.5, '#eef3f9')
    oceanGradient.addColorStop(1, '#e3ebf5')
  }
  ctx.fillStyle = oceanGradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const projection = geoEquirectangular()
    .scale(canvas.width / (2 * Math.PI))
    .translate([canvas.width / 2, canvas.height / 2])
  const pathGenerator = geoPath(projection, ctx)

  // 2) 10도 경위선 그리드
  ctx.beginPath()
  pathGenerator(geoGraticule10())
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(100, 116, 139, 0.12)'
  ctx.lineWidth = 0.9
  ctx.stroke()

  // 3) 대륙 면 및 해안선
  const topology = worldAtlasCountries110m as unknown as Topology<{
    countries: GeometryCollection
    land: GeometryCollection
  }>
  const landGeo = topoFeature(topology, topology.objects.land)
  ctx.beginPath()
  pathGenerator(landGeo)
  ctx.fillStyle = isDark ? '#182235' : '#ffffff'
  ctx.fill()
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.48)' : 'rgba(71, 85, 105, 0.42)'
  ctx.lineWidth = 1.35
  ctx.stroke()

  // 4) 국가 경계선
  const bordersGeo = topoMesh(
    topology,
    topology.objects.countries,
    (leftArc, rightArc) => leftArc !== rightArc,
  )
  ctx.beginPath()
  pathGenerator(bordersGeo)
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(100, 116, 139, 0.22)'
  ctx.lineWidth = 0.85
  ctx.stroke()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function EventChronoGlobe({
  events,
  countries,
  historicalCountries,
  selectedEventId,
  onSelectEvent,
  hasMoreData = false,
  onLoadAllEvents,
}: EventChronoGlobeProps) {
  const theme = useTheme()
  const isDark = theme.mode === 'dark'

  const [timeMode, setTimeMode] = useState<GlobeTimeMode>('all')
  const [showArcs, setShowArcs] = useState(true)
  const [showLabels, setShowLabels] = useState(true)
  const [autoRotate, setAutoRotate] = useState(false)
  const [webglFailed, setWebglFailed] = useState(false)
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null)
  const [callouts, setCallouts] = useState<ProjectedCallout[]>([])

  const countryCoords = useMemo(
    () => buildCountryCoordinateIndex(countries, historicalCountries),
    [countries, historicalCountries],
  )

  const allBeacons = useMemo(
    () => buildGlobeBeacons(events, countryCoords),
    [events, countryCoords],
  )

  const allBeaconsById = useMemo(
    () => new Map(allBeacons.map((beacon) => [beacon.id, beacon])),
    [allBeacons],
  )

  const sourceEventsById = useMemo(
    () => new Map(events.map((eventItem) => [eventItem.id, eventItem])),
    [events],
  )

  const timelineMeta = useMemo(
    () => buildGlobeMilestones(allBeacons),
    [allBeacons],
  )

  const [activeYear, setActiveYear] = useState<number | null>(null)
  const effectiveYear = activeYear ?? timelineMeta.defaultYear

  const yearFiltered = useMemo(() => {
    if (timeMode === 'all') {
      return {
        active: allBeacons,
        ignitedIds: new Set<string>(),
      }
    }
    return filterBeaconsByYear(allBeacons, effectiveYear, 1)
  }, [timeMode, allBeacons, effectiveYear])

  const visibleBeacons = yearFiltered.active
  const ignitedIds = yearFiltered.ignitedIds

  // 선택된 사건의 인과 관계 조회 → 3D 도미노 탄도 아크로 실시간 투영
  const selectedRelationsQuery = useQuery({
    queryKey: ['events', 'relations', selectedEventId],
    queryFn: () => getEventRelations(selectedEventId!),
    enabled: Boolean(selectedEventId),
    staleTime: 30_000,
  })

  const formattedSelectedRelations = useMemo(() => {
    return (selectedRelationsQuery.data ?? []).map((relItem) => {
      const labels = EVENT_RELATION_LABELS[relItem.relationType as EventRelationType]
      const relationLabel = labels
        ? relItem.direction === 'incoming'
          ? labels.incoming
          : labels.outgoing
        : '연관 사건'
      return {
        id: relItem.id,
        direction: relItem.direction,
        relationLabel: `${relationLabel}: ${relItem.event.title}`,
        counterpartId: relItem.event.id,
        counterpartTitle: relItem.event.title,
      }
    })
  }, [selectedRelationsQuery.data])

  const visibleArcs = useMemo<GlobeArc[]>(() => {
    if (!showArcs) return []
    return buildGlobeArcs({
      visibleBeacons,
      sourceEventsById,
      countryCoords,
      allBeaconsById,
      selectedEventId,
      selectedRelations: formattedSelectedRelations,
    })
  }, [
    showArcs,
    visibleBeacons,
    sourceEventsById,
    countryCoords,
    allBeaconsById,
    selectedEventId,
    formattedSelectedRelations,
  ])

  const exactCount = useMemo(
    () => visibleBeacons.filter((beacon) => beacon.precision === 'exact').length,
    [visibleBeacons],
  )
  const approxCount = visibleBeacons.length - exactCount

  const selectedBeacon = selectedEventId
    ? (allBeaconsById.get(selectedEventId) ?? null)
    : null

  // 우측 피드 정렬: 선택 사건 우선 → 당해 발발 → 중요도(weight) 순
  const feedBeacons = useMemo(() => {
    return visibleBeacons
      .slice()
      .sort((left, right) => {
        const leftIgnited = ignitedIds.has(left.id) ? 1 : 0
        const rightIgnited = ignitedIds.has(right.id) ? 1 : 0
        if (leftIgnited !== rightIgnited) return rightIgnited - leftIgnited
        return right.weight - left.weight
      })
      .slice(0, 80)
  }, [visibleBeacons, ignitedIds])

  // ── Three.js Scene Refs ──
  const stageRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const beaconsGroupRef = useRef<THREE.Group | null>(null)
  const arcsGroupRef = useRef<THREE.Group | null>(null)
  const pulseRingsRef = useRef<THREE.Mesh[]>([])
  const arcMaterialsRef = useRef<THREE.LineBasicMaterial[]>([])
  const flyTargetRef = useRef<THREE.Vector3 | null>(null)
  const pointerDownPosRef = useRef<{ posX: number; posY: number } | null>(null)
  const visibleBeaconsRef = useRef<ReadonlyArray<GlobeBeacon>>(visibleBeacons)
  visibleBeaconsRef.current = visibleBeacons
  const selectedIdRef = useRef<string | null>(selectedEventId)
  selectedIdRef.current = selectedEventId
  const showLabelsRef = useRef<boolean>(showLabels)
  showLabelsRef.current = showLabels

  const flyToLatLng = useCallback((lat: number, lng: number) => {
    const camera = cameraRef.current
    if (!camera) return
    const currentDist = Math.max(1.85, Math.min(3.1, camera.position.length()))
    const targetPoint = latLngToCartesian(lat, lng, currentDist)
    flyTargetRef.current = new THREE.Vector3(
      targetPoint.posX,
      targetPoint.posY,
      targetPoint.posZ,
    )
  }, [])

  const handleFocusBeacon = useCallback(
    (beacon: GlobeBeacon) => {
      flyToLatLng(beacon.lat, beacon.lng)
      onSelectEvent(beacon.id)
    },
    [flyToLatLng, onSelectEvent],
  )

  const handleResetCamera = useCallback(() => {
    const targetPoint = latLngToCartesian(28, 35, 2.55)
    flyTargetRef.current = new THREE.Vector3(
      targetPoint.posX,
      targetPoint.posY,
      targetPoint.posZ,
    )
  }, [])

  // 선택 사건이 외부에서 바뀌면 해당 위치로 부드럽게 비행
  useEffect(() => {
    if (!selectedBeacon) return
    flyToLatLng(selectedBeacon.lat, selectedBeacon.lng)
  }, [selectedBeacon, flyToLatLng])

  // autoRotate 동기화
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate
      controlsRef.current.autoRotateSpeed = 0.65
    }
  }, [autoRotate])

  // 1) WebGL 씬 초기화 (테마 변경 시 텍스처·조명 재구성)
  useEffect(() => {
    const host = stageRef.current
    if (!host) return undefined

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

    const width = Math.max(320, host.clientWidth)
    const height = Math.max(360, host.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height)
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100)
    const initialCam = latLngToCartesian(28, 45, 2.55)
    camera.position.set(initialCam.posX, initialCam.posY, initialCam.posZ)
    cameraRef.current = camera

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.minDistance = 1.42
    controls.maxDistance = 4.3
    controls.rotateSpeed = 0.65
    controls.zoomSpeed = 0.85
    controlsRef.current = controls

    // 사용자 직접 드래그 시작 시 진행 중인 카메라 자동 비행 해제
    const cancelFly = () => {
      flyTargetRef.current = null
    }
    controls.addEventListener('start', cancelFly)

    // 조명
    const ambientLight = new THREE.AmbientLight(0xffffff, isDark ? 1.15 : 1.55)
    scene.add(ambientLight)
    const sunLight = new THREE.DirectionalLight(0xffffff, isDark ? 1.25 : 0.9)
    sunLight.position.set(4, 3, 5)
    scene.add(sunLight)
    const rimLight = new THREE.DirectionalLight(
      isDark ? 0x38bdf8 : 0x64748b,
      isDark ? 0.65 : 0.3,
    )
    rimLight.position.set(-4, -2, -4)
    scene.add(rimLight)

    // 지구 구체
    const worldTexture = createWorldCartographyTexture(isDark)
    const globeGeometry = new THREE.SphereGeometry(GLOBE_RADIUS, 72, 48)
    const globeMaterial = new THREE.MeshPhongMaterial({
      map: worldTexture,
      shininess: isDark ? 14 : 6,
      specular: new THREE.Color(isDark ? 0x1e293b : 0x94a3b8),
    })
    const globeMesh = new THREE.Mesh(globeGeometry, globeMaterial)
    scene.add(globeMesh)

    // 대기권 외곽 광원 링
    const atmosphereGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.038, 64, 32)
    const atmosphereMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x38bdf8 : 0x93c5fd,
      transparent: true,
      opacity: isDark ? 0.09 : 0.08,
      side: THREE.BackSide,
      depthWrite: false,
    })
    const atmosphereMesh = new THREE.Mesh(atmosphereGeo, atmosphereMat)
    scene.add(atmosphereMesh)

    // 다크 모드 배경 성운 입자
    let starPoints: THREE.Points | null = null
    if (isDark) {
      const starCount = 420
      const starPositions = new Float32Array(starCount * 3)
      for (let starIndex = 0; starIndex < starCount; starIndex += 1) {
        const dist = 8 + Math.random() * 14
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        starPositions[starIndex * 3] = dist * Math.sin(phi) * Math.cos(theta)
        starPositions[starIndex * 3 + 1] = dist * Math.cos(phi)
        starPositions[starIndex * 3 + 2] = dist * Math.sin(phi) * Math.sin(theta)
      }
      const starGeo = new THREE.BufferGeometry()
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
      const starMat = new THREE.PointsMaterial({
        color: 0x94a3b8,
        size: 0.045,
        transparent: true,
        opacity: 0.45,
      })
      starPoints = new THREE.Points(starGeo, starMat)
      scene.add(starPoints)
    }

    const beaconsGroup = new THREE.Group()
    const arcsGroup = new THREE.Group()
    scene.add(beaconsGroup)
    scene.add(arcsGroup)
    beaconsGroupRef.current = beaconsGroup
    arcsGroupRef.current = arcsGroup

    // 포인터 Raycasting (호버 툴팁 & 클릭 선택)
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()

    const pickBeaconAt = (clientX: number, clientY: number): GlobeBeacon | null => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return null
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      const hits = raycaster.intersectObjects(beaconsGroup.children, true)
      for (const hit of hits) {
        const beaconId = hit.object.userData?.beaconId as string | undefined
        if (beaconId) {
          return visibleBeaconsRef.current.find((item) => item.id === beaconId) ?? null
        }
      }
      return null
    }

    const onPointerMove = (pointerEvent: PointerEvent) => {
      const hitBeacon = pickBeaconAt(pointerEvent.clientX, pointerEvent.clientY)
      renderer.domElement.style.cursor = hitBeacon ? 'pointer' : 'grab'
      if (hitBeacon) {
        setHoverTip({
          beacon: hitBeacon,
          clientX: pointerEvent.clientX,
          clientY: pointerEvent.clientY,
        })
      } else {
        setHoverTip(null)
      }
    }

    const onPointerDown = (pointerEvent: PointerEvent) => {
      pointerDownPosRef.current = {
        posX: pointerEvent.clientX,
        posY: pointerEvent.clientY,
      }
    }

    const onPointerUp = (pointerEvent: PointerEvent) => {
      const downPos = pointerDownPosRef.current
      pointerDownPosRef.current = null
      if (!downPos) return
      const moved = Math.hypot(
        pointerEvent.clientX - downPos.posX,
        pointerEvent.clientY - downPos.posY,
      )
      if (moved > 5) return
      const hitBeacon = pickBeaconAt(pointerEvent.clientX, pointerEvent.clientY)
      if (hitBeacon) {
        flyToLatLng(hitBeacon.lat, hitBeacon.lng)
        onSelectEvent(hitBeacon.id)
      }
    }

    const onPointerLeave = () => {
      setHoverTip(null)
    }

    const domEl = renderer.domElement
    domEl.addEventListener('pointermove', onPointerMove)
    domEl.addEventListener('pointerdown', onPointerDown)
    domEl.addEventListener('pointerup', onPointerUp)
    domEl.addEventListener('pointerleave', onPointerLeave)

    // 리사이즈 대응
    const resizeObserver = new ResizeObserver(() => {
      const nextW = Math.max(320, host.clientWidth)
      const nextH = Math.max(360, host.clientHeight)
      camera.aspect = nextW / nextH
      camera.updateProjectionMatrix()
      renderer.setSize(nextW, nextH)
    })
    resizeObserver.observe(host)

    // 애니메이션 루프 + 전면 주요 사건 HTML 콜아웃 투영
    let rafId = 0
    let frameCounter = 0
    const clock = new THREE.Clock()
    const tempVec = new THREE.Vector3()
    const camDir = new THREE.Vector3()

    const animate = () => {
      rafId = window.requestAnimationFrame(animate)
      const elapsed = clock.getElapsedTime()

      if (flyTargetRef.current) {
        camera.position.lerp(flyTargetRef.current, 0.08)
        if (camera.position.distanceTo(flyTargetRef.current) < 0.015) {
          flyTargetRef.current = null
        }
      }

      controls.update()

      // 충격파 링 펄스 애니메이션
      for (const ringMesh of pulseRingsRef.current) {
        const phaseOffset = (ringMesh.userData.phaseOffset as number) ?? 0
        const cycle = (elapsed * 0.85 + phaseOffset) % 1
        const scaleVal = 1 + cycle * 2.4
        ringMesh.scale.set(scaleVal, scaleVal, 1)
        const mat = ringMesh.material as THREE.MeshBasicMaterial
        mat.opacity = (1 - cycle) * 0.72
      }

      // 3D 아크 호흡 효과
      arcMaterialsRef.current.forEach((arcMat, arcIdx) => {
        const baseOpacity = (arcMat.userData?.baseOpacity as number) ?? 0.65
        arcMat.opacity =
          baseOpacity * (0.75 + 0.25 * Math.sin(elapsed * 2.6 + arcIdx * 0.7))
      })

      renderer.render(scene, camera)

      // 6프레임마다 카메라 정면을 향한 상위 중요 사건 최대 8개 화면 좌표 투영
      frameCounter += 1
      if (frameCounter % 6 === 0) {
        if (!showLabelsRef.current) {
          setCallouts((prev) => (prev.length === 0 ? prev : []))
        } else {
          const canvasW = domEl.clientWidth
          const canvasH = domEl.clientHeight
          camDir.copy(camera.position).normalize()
          const candidates = visibleBeaconsRef.current
            .slice()
            .sort((left, right) => {
              if (left.id === selectedIdRef.current) return -1
              if (right.id === selectedIdRef.current) return 1
              return right.weight - left.weight
            })

          const nextCallouts: ProjectedCallout[] = []
          for (const beacon of candidates) {
            if (nextCallouts.length >= 8) break
            const tipPos = latLngToCartesian(
              beacon.lat,
              beacon.lng,
              GLOBE_RADIUS + beacon.pillarHeight + 0.025,
            )
            tempVec.set(tipPos.posX, tipPos.posY, tipPos.posZ)
            const surfaceNormal = tempVec.clone().normalize()
            if (surfaceNormal.dot(camDir) < 0.42) continue

            tempVec.project(camera)
            const screenX = (tempVec.x * 0.5 + 0.5) * canvasW
            const screenY = (-tempVec.y * 0.5 + 0.5) * canvasH
            if (
              screenX < 40 ||
              screenX > canvasW - 40 ||
              screenY < 32 ||
              screenY > canvasH - 32
            ) {
              continue
            }
            const overlaps = nextCallouts.some(
              (placed) =>
                Math.abs(placed.screenX - screenX) < 118 &&
                Math.abs(placed.screenY - screenY) < 34,
            )
            if (overlaps && beacon.id !== selectedIdRef.current) continue

            nextCallouts.push({
              id: beacon.id,
              title: beacon.title,
              yearLabel: beacon.yearLabel,
              color: beacon.color,
              screenX: Math.round(screenX),
              screenY: Math.round(screenY),
              selected: beacon.id === selectedIdRef.current,
            })
          }
          setCallouts(nextCallouts)
        }
      }
    }

    animate()

    return () => {
      window.cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
      controls.removeEventListener('start', cancelFly)
      controls.dispose()
      domEl.removeEventListener('pointermove', onPointerMove)
      domEl.removeEventListener('pointerdown', onPointerDown)
      domEl.removeEventListener('pointerup', onPointerUp)
      domEl.removeEventListener('pointerleave', onPointerLeave)

      beaconsGroup.clear()
      arcsGroup.clear()
      globeGeometry.dispose()
      globeMaterial.dispose()
      worldTexture.dispose()
      atmosphereGeo.dispose()
      atmosphereMat.dispose()
      if (starPoints) {
        starPoints.geometry.dispose()
        ;(starPoints.material as THREE.Material).dispose()
      }
      renderer.dispose()
      if (domEl.parentElement === host) {
        host.removeChild(domEl)
      }
      beaconsGroupRef.current = null
      arcsGroupRef.current = null
      cameraRef.current = null
      controlsRef.current = null
    }
  }, [isDark, flyToLatLng, onSelectEvent])

  // 2) 비콘 기둥 및 충격파 링 갱신
  useEffect(() => {
    const group = beaconsGroupRef.current
    if (!group) return undefined

    const disposables: Array<{ dispose: () => void }> = []
    group.clear()
    pulseRingsRef.current = []

    const upAxis = new THREE.Vector3(0, 1, 0)
    const forwardAxis = new THREE.Vector3(0, 0, 1)
    const baseDiscGeo = new THREE.CylinderGeometry(0.013, 0.015, 0.004, 12)
    const ringGeo = new THREE.RingGeometry(0.015, 0.023, 24)
    disposables.push(baseDiscGeo, ringGeo)

    visibleBeacons.forEach((beacon, beaconIndex) => {
      const isSelected = beacon.id === selectedEventId
      const isIgnited = ignitedIds.has(beacon.id)
      const surfacePos = latLngToCartesian(beacon.lat, beacon.lng, GLOBE_RADIUS)
      const normal = new THREE.Vector3(
        surfacePos.posX,
        surfacePos.posY,
        surfacePos.posZ,
      ).normalize()

      const radius = isSelected ? 0.013 : beacon.isCollection ? 0.0105 : 0.0075
      const pillarGeo = new THREE.CylinderGeometry(
        radius * 0.65,
        radius,
        beacon.pillarHeight,
        6,
      )
      const pillarColor = new THREE.Color(isSelected ? '#facc15' : beacon.color)
      const pillarMat = new THREE.MeshPhongMaterial({
        color: pillarColor,
        emissive: pillarColor,
        emissiveIntensity: isSelected ? 0.72 : isIgnited ? 0.55 : 0.28,
        transparent: true,
        opacity: beacon.precision === 'exact' ? 0.94 : 0.76,
      })
      disposables.push(pillarGeo, pillarMat)

      const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat)
      pillarMesh.quaternion.setFromUnitVectors(upAxis, normal)
      pillarMesh.position
        .copy(normal)
        .multiplyScalar(GLOBE_RADIUS + beacon.pillarHeight / 2)
      pillarMesh.userData = { beaconId: beacon.id }
      group.add(pillarMesh)

      // 바닥 받침 원판 (클릭 타깃 확대 겸용)
      const baseMat = new THREE.MeshBasicMaterial({
        color: pillarColor,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.65,
      })
      disposables.push(baseMat)
      const baseMesh = new THREE.Mesh(baseDiscGeo, baseMat)
      baseMesh.quaternion.setFromUnitVectors(upAxis, normal)
      baseMesh.position.copy(normal).multiplyScalar(GLOBE_RADIUS + 0.002)
      baseMesh.userData = { beaconId: beacon.id }
      group.add(baseMesh)

      // 선택되었거나 당해 발발한 사건 또는 대형 사건에 충격파 링 부여
      if (isSelected || isIgnited || beacon.isCollection) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: isSelected ? 0xfacc15 : pillarColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
        disposables.push(ringMat)
        const ringMesh = new THREE.Mesh(ringGeo, ringMat)
        ringMesh.quaternion.setFromUnitVectors(forwardAxis, normal)
        ringMesh.position.copy(normal).multiplyScalar(GLOBE_RADIUS + 0.004)
        ringMesh.userData = { phaseOffset: (beaconIndex % 7) / 7 }
        group.add(ringMesh)
        pulseRingsRef.current.push(ringMesh)
      }
    })

    return () => {
      for (const item of disposables) item.dispose()
      pulseRingsRef.current = []
    }
  }, [visibleBeacons, selectedEventId, ignitedIds])

  // 3) 3D 인과 · 전선 탄도 아크 갱신
  useEffect(() => {
    const group = arcsGroupRef.current
    if (!group) return undefined

    const disposables: Array<{ dispose: () => void }> = []
    group.clear()
    arcMaterialsRef.current = []

    for (const arc of visibleArcs) {
      const startCart = latLngToCartesian(arc.fromLat, arc.fromLng, GLOBE_RADIUS + 0.006)
      const endCart = latLngToCartesian(arc.toLat, arc.toLng, GLOBE_RADIUS + 0.006)
      const startVec = new THREE.Vector3(startCart.posX, startCart.posY, startCart.posZ)
      const endVec = new THREE.Vector3(endCart.posX, endCart.posY, endCart.posZ)

      const angularDist = greatCircleRadians(
        arc.fromLat,
        arc.fromLng,
        arc.toLat,
        arc.toLng,
      )
      const altitude = Math.min(0.52, 0.08 + angularDist * 0.24)
      const midVec = startVec
        .clone()
        .add(endVec)
        .multiplyScalar(0.5)
      if (midVec.lengthSq() < 0.001) {
        midVec.set(0, 1, 0)
      }
      midVec.normalize().multiplyScalar(GLOBE_RADIUS + altitude)

      const curve = new THREE.QuadraticBezierCurve3(startVec, midVec, endVec)
      const points = curve.getPoints(44)
      const lineGeo = new THREE.BufferGeometry().setFromPoints(points)
      const isCausal = arc.kind === 'causal-in' || arc.kind === 'causal-out'
      const baseOpacity = isCausal ? 0.92 : 0.55
      const lineMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(arc.color),
        transparent: true,
        opacity: baseOpacity,
      })
      lineMat.userData = { baseOpacity }
      disposables.push(lineGeo, lineMat)

      const lineObj = new THREE.Line(lineGeo, lineMat)
      group.add(lineObj)
      arcMaterialsRef.current.push(lineMat)
    }

    return () => {
      for (const item of disposables) item.dispose()
      arcMaterialsRef.current = []
    }
  }, [visibleArcs])

  return (
    <Workspace aria-label="4D 시공 지구본 상황실">
      <TopDeck>
        <DeckLeft>
          <ModeSwitch role="group" aria-label="지구본 시간 모드">
            <ModeBtn
              type="button"
              $active={timeMode === 'all'}
              aria-pressed={timeMode === 'all'}
              onClick={() => setTimeMode('all')}
              title="현재 걸린 검색·필터 결과 사건 전체를 지구본에 한꺼번에 표시합니다"
            >
              <FiGlobe size={13} aria-hidden />
              전체 필터 조망
            </ModeBtn>
            <ModeBtn
              type="button"
              $active={timeMode === 'playback'}
              aria-pressed={timeMode === 'playback'}
              onClick={() => {
                setTimeMode('playback')
                if (activeYear == null) setActiveYear(timelineMeta.defaultYear)
              }}
              title="연도 타임슬라이더를 재생하며 시대별 사건 발발과 도미노 확산을 시뮬레이션합니다"
            >
              <FiPlay size={13} aria-hidden />
              4D 시대 재생
            </ModeBtn>
          </ModeSwitch>

          <TelemetryText>
            지구본 투영 <strong>{visibleBeacons.length}건</strong>
            {visibleBeacons.length > 0 && (
              <span>
                {' '}
                (정밀 좌표 {exactCount}
                {approxCount > 0 ? ` · 참여국 기준 ${approxCount}` : ''})
              </span>
            )}
            {visibleArcs.length > 0 && <span> · 궤적 아크 {visibleArcs.length}개</span>}
          </TelemetryText>

          {hasMoreData && onLoadAllEvents && (
            <DeckActionBtn type="button" onClick={onLoadAllEvents}>
              전체 사건 모두 불러오기
            </DeckActionBtn>
          )}
        </DeckLeft>

        <DeckRight>
          <DeckActionBtn
            type="button"
            $active={showArcs}
            aria-pressed={showArcs}
            onClick={() => setShowArcs((prev) => !prev)}
            title="교전 당사국·전선 이동·인과 사건 사이의 3D 탄도 아크를 켜거나 끕니다"
          >
            <FiShuffle size={12} aria-hidden />
            인과 · 전선 아크
          </DeckActionBtn>
          <DeckActionBtn
            type="button"
            $active={showLabels}
            aria-pressed={showLabels}
            onClick={() => setShowLabels((prev) => !prev)}
          >
            주요 이름표
          </DeckActionBtn>
          <DeckActionBtn
            type="button"
            $active={autoRotate}
            aria-pressed={autoRotate}
            onClick={() => setAutoRotate((prev) => !prev)}
          >
            <FiRotateCw size={12} aria-hidden />
            자동 공전
          </DeckActionBtn>
          <DeckActionBtn type="button" onClick={handleResetCamera} title="초기 카메라 각도로 복귀">
            <FiRefreshCw size={12} aria-hidden />
            시점 초기화
          </DeckActionBtn>
        </DeckRight>
      </TopDeck>

      <MainGrid>
        <CanvasColumn>
          {webglFailed ? (
            <FallbackBox role="status">
              <strong>WebGL 3D 가속을 사용할 수 없는 환경입니다.</strong>
              <span>브라우저 하드웨어 가속을 켜거나 상단 보기 전환에서 게시판·연대표를 이용해 주세요.</span>
            </FallbackBox>
          ) : (
            <CanvasStage ref={stageRef}>
              {callouts.map((callout) => (
                <FloatingCallout
                  key={callout.id}
                  type="button"
                  $selected={callout.selected}
                  style={{
                    left: `${callout.screenX}px`,
                    top: `${callout.screenY}px`,
                  }}
                  onClick={() => {
                    const targetBeacon = allBeaconsById.get(callout.id)
                    if (targetBeacon) handleFocusBeacon(targetBeacon)
                  }}
                >
                  <ColorDot $color={callout.color} aria-hidden />
                  <CalloutTitle>{callout.title}</CalloutTitle>
                </FloatingCallout>
              ))}

              <LegendOverlay aria-hidden>
                <span>드래그: 지구 회전 · 휠: 줌 · 기둥 높이: 사건 규모(하위·참여국)</span>
                {showArcs && (
                  <ArcLegendRow>
                    <span><LegendLine $color="#ef4444" /> 교전 전선</span>
                    <span><LegendLine $color="#a78bfa" /> 하위 전개 궤적</span>
                    <span><LegendLine $color="#38bdf8" /> 선행 원인</span>
                    <span><LegendLine $color="#f97316" /> 파생 결과</span>
                  </ArcLegendRow>
                )}
              </LegendOverlay>
            </CanvasStage>
          )}

          {timeMode === 'playback' && (
            <ScrubberDock>
              <YearScrubber
                value={effectiveYear}
                min={timelineMeta.minYear}
                max={timelineMeta.maxYear}
                milestones={timelineMeta.milestones}
                intervalMs={420}
                flush
                onChange={(nextYear) => setActiveYear(nextYear)}
                trailing={
                  <PlaybackBadge>
                    활성 {visibleBeacons.length}건
                    {ignitedIds.size > 0 && ` · 발발 ${ignitedIds.size}건`}
                  </PlaybackBadge>
                }
              />
            </ScrubberDock>
          )}
        </CanvasColumn>

        <SideFeed aria-label="지구본 사건 상황 피드">
          {selectedBeacon && (
            <FocusCard>
              <FocusMetaRow>
                <DomainTag>
                  <ColorDot $color={selectedBeacon.color} aria-hidden />
                  {selectedBeacon.domainLabel}
                </DomainTag>
                <span>{selectedBeacon.yearLabel}</span>
              </FocusMetaRow>
              <FocusTitle>{selectedBeacon.title}</FocusTitle>
              {selectedBeacon.subtitle && (
                <FocusSubtitle>{selectedBeacon.subtitle}</FocusSubtitle>
              )}
              <FocusLocation>
                <FiCompass size={12} aria-hidden />
                <span>{selectedBeacon.locationLabel}</span>
                {selectedBeacon.descendantCount > 0 && (
                  <strong> · 하위 {selectedBeacon.descendantCount}건</strong>
                )}
              </FocusLocation>

              {formattedSelectedRelations.length > 0 && (
                <CausalList>
                  <CausalHeading>3D 도미노 인과 연결 ({formattedSelectedRelations.length})</CausalHeading>
                  {formattedSelectedRelations.slice(0, 4).map((rel) => {
                    const targetInGlobe = allBeaconsById.get(rel.counterpartId)
                    return (
                      <CausalJumpBtn
                        key={rel.id}
                        type="button"
                        onClick={() => {
                          if (targetInGlobe) handleFocusBeacon(targetInGlobe)
                          else onSelectEvent(rel.counterpartId)
                        }}
                      >
                        <CausalDir $outgoing={rel.direction === 'outgoing'}>
                          {rel.direction === 'outgoing' ? '결과 →' : '← 원인'}
                        </CausalDir>
                        <span>{rel.counterpartTitle}</span>
                      </CausalJumpBtn>
                    )
                  })}
                </CausalList>
              )}

              <FocusActions>
                <FocusLinkBtn to={pathKeys.events.detail(selectedBeacon.id)}>
                  사건 상세 보기
                  <FiExternalLink size={12} aria-hidden />
                </FocusLinkBtn>
                {selectedBeacon.isCollection && (
                  <FocusCubeLink
                    to={`${pathKeys.events.detail(selectedBeacon.id)}?tab=survey&sv=spacetime`}
                    title="이 대형 사건의 하위 전선 이동을 3D 시공간 큐브로 분석합니다"
                  >
                    <FiLayers size={12} aria-hidden />
                    3D 시공간 전장
                  </FocusCubeLink>
                )}
              </FocusActions>
            </FocusCard>
          )}

          <FeedHeader>
            <strong>
              {timeMode === 'playback'
                ? `${effectiveYear < 0 ? `BC ${Math.abs(effectiveYear)}` : `${effectiveYear}년`} 전후 활성 사건`
                : '투영된 주요 사건'}
            </strong>
            <span>{visibleBeacons.length}건</span>
          </FeedHeader>

          <FeedList>
            {feedBeacons.length === 0 ? (
              <EmptyFeedNote>
                {timeMode === 'playback'
                  ? '이 연도에 진행 중인 사건이 없습니다. 아래 분수령 칩을 누르거나 재생해 보세요.'
                  : '현재 필터 조건에 위치 투영 가능한 사건이 없습니다.'}
              </EmptyFeedNote>
            ) : (
              feedBeacons.map((beacon) => {
                const isSelected = beacon.id === selectedEventId
                const isIgnited = ignitedIds.has(beacon.id)
                return (
                  <FeedItemBtn
                    key={beacon.id}
                    type="button"
                    $selected={isSelected}
                    onClick={() => handleFocusBeacon(beacon)}
                  >
                    <FeedItemTop>
                      <DomainTag>
                        <ColorDot $color={beacon.color} aria-hidden />
                        {beacon.domainLabel}
                      </DomainTag>
                      <FeedYear>{beacon.yearLabel}</FeedYear>
                    </FeedItemTop>
                    <FeedTitleRow>
                      <FeedTitle>{beacon.title}</FeedTitle>
                      {isIgnited && <IgnitedBadge>발발</IgnitedBadge>}
                    </FeedTitleRow>
                    <FeedSubMeta>
                      {beacon.locationLabel}
                      {beacon.descendantCount > 0 ? ` · 하위 ${beacon.descendantCount}건` : ''}
                    </FeedSubMeta>
                  </FeedItemBtn>
                )
              })
            )}
          </FeedList>
        </SideFeed>
      </MainGrid>

      {hoverTip && (
        <HoverTooltip
          style={{
            left: `${hoverTip.clientX + 14}px`,
            top: `${hoverTip.clientY + 14}px`,
          }}
        >
          <HoverMeta>
            <ColorDot $color={hoverTip.beacon.color} />
            <span>{hoverTip.beacon.domainLabel}</span>
            <span>·</span>
            <span>{hoverTip.beacon.yearLabel}</span>
          </HoverMeta>
          <strong>{hoverTip.beacon.title}</strong>
          <small>{hoverTip.beacon.locationLabel}</small>
        </HoverTooltip>
      )}
    </Workspace>
  )
}

export default EventChronoGlobe

const Workspace = styled.section`
  display: flex;
  flex-direction: column;
  height: calc(100vh - 116px);
  min-height: 560px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  border-radius: ${RADIUS.MD};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  overflow: hidden;
`

const TopDeck = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 8px 14px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
`

const DeckLeft = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
`

const DeckRight = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const ModeSwitch = styled.div`
  display: inline-flex;
  padding: 2px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
`

const ModeBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: none;
  border-radius: 5px;
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:hover {
    color: ${({ theme, $active }) =>
      $active ? ledgerAccent(theme.mode) : theme.colors.text.primary};
  }
`

const TelemetryText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }

  span {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const DeckActionBtn = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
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
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme, $active }) =>
      $active ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }
`

const MainGrid = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(360px, 1fr) 240px;
  }
`

const CanvasColumn = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'radial-gradient(circle at 50% 48%, #101a2e 0%, #060911 78%)'
      : 'radial-gradient(circle at 50% 48%, #f8fafc 0%, #e2e8f0 85%)'};
`

const CanvasStage = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
`

const FloatingCallout = styled.button<{ $selected: boolean }>`
  position: absolute;
  transform: translate(-50%, -100%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 176px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? '#facc15' : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(11, 17, 30, 0.84)'
      : 'rgba(255, 255, 255, 0.9)'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  cursor: pointer;
  pointer-events: auto;
  z-index: 4;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const CalloutTitle = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ColorDot = styled.span<{ $color: string }>`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

const LegendOverlay = styled.div`
  position: absolute;
  left: 14px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(11, 17, 30, 0.75)'
      : 'rgba(255, 255, 255, 0.85)'};
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  pointer-events: none;
`

const ArcLegendRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
`

const LegendLine = styled.i<{ $color: string }>`
  display: inline-block;
  width: 12px;
  height: 2px;
  background: ${({ $color }) => $color};
`

const ScrubberDock = styled.div`
  padding: 8px 14px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
`

const PlaybackBadge = styled.span`
  font-size: 11.5px;
  font-weight: 650;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  white-space: nowrap;
`

const SideFeed = styled.aside`
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};

  @media (max-width: 960px) {
    border-left: none;
    border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

const FocusCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 10px;
  padding: 11px 12px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
`

const FocusMetaRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DomainTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FocusTitle = styled.strong`
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

const FocusSubtitle = styled.span`
  font-size: 11.5px;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FocusLocation = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const CausalList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
`

const CausalHeading = styled.span`
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CausalJumpBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 3px 5px;
  border: none;
  border-radius: 4px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  text-align: left;
  cursor: pointer;

  span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const CausalDir = styled.span<{ $outgoing: boolean }>`
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 700;
  color: ${({ $outgoing }) => ($outgoing ? '#f97316' : '#38bdf8')};
`

const FocusActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
`

const FocusLinkBtn = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 11.5px;
  font-weight: 650;
  text-decoration: none;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const FocusCubeLink = styled(FocusLinkBtn)`
  border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const FeedHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const FeedList = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const FeedItemBtn = styled.button<{ $selected: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 7px 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? ledgerAccentBorder(theme.mode) : 'transparent'};
  background: ${({ theme, $selected }) =>
    $selected ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme, $selected }) =>
      $selected ? ledgerAccentSubtle(theme.mode) : ledgerHoverFill(theme.mode)};
  }
`

const FeedItemTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const FeedYear = styled.span`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FeedTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
`

const FeedTitle = styled.span`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const IgnitedBadge = styled.span`
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(249, 115, 22, 0.45);
  background: rgba(249, 115, 22, 0.14);
  color: #f97316;
  font-size: 10px;
  font-weight: 700;
`

const FeedSubMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const EmptyFeedNote = styled.p`
  margin: 16px 10px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FallbackBox = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const HoverTooltip = styled.div`
  position: fixed;
  z-index: 80;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 260px;
  padding: 7px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.24);
  pointer-events: none;

  strong {
    font-size: 12.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  small {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const HoverMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
