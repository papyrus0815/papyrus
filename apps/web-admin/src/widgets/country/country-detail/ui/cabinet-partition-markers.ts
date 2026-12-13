/**
 * 분할 통치 표지 — 군주·국가원수 목록에서 분국(PARTITION) 왕들이 나란히 선 시기를 한 머리로 묶는다.
 *
 * 프랑크 왕국은 511년 클로비스 1세가 죽자 네 아들이 아우스트라시아·오를레앙·파리·네우스트리아로 나눠 다스렸다.
 * 이 왕들을 시간순으로 늘어놓으면 행마다 소속이 바뀌어 정치체 전환 표지가 줄마다 섰다 — 대신 겹치는 분국 재위를
 * 한 덩어리로 보고 그 덩어리가 시작하는 자리에 '분할 통치 511–558 · 분국 4곳'을 한 번만 단다.
 */
import type { CabinetListMarker } from './cabinets-section.helpers'

export interface PartitionMarkerInput {
  id: string
  /** 분국 재위면 분국 이름, 왕국 자신의 재위면 null */
  partitionName: string | null
  startSignedYear: number | null
  endSignedYear: number | null
}

const formatYear = (signedYear: number) =>
  signedYear < 0 ? `BC ${Math.abs(signedYear)}` : String(signedYear)

/**
 * 행 id → 그 행 앞에 그릴 분할 통치 표지. rows는 **화면 순서**(오름·내림 어느 쪽이든).
 * 겹치는(시작이 앞 덩어리의 끝 이하인) 분국 재위를 한 덩어리로 묶고, 표지는 덩어리 가운데 화면에서 먼저 오는 행에 단다.
 */
export function buildPartitionMarkers(
  rows: readonly PartitionMarkerInput[],
): Map<string, CabinetListMarker> {
  const partitionIndexes = rows
    .map((_row, displayIndex) => displayIndex)
    .filter(
      (displayIndex) =>
        rows[displayIndex].partitionName != null && rows[displayIndex].startSignedYear != null,
    )
    .sort(
      (leftIndex, rightIndex) =>
        (rows[leftIndex].startSignedYear as number) - (rows[rightIndex].startSignedYear as number) ||
        leftIndex - rightIndex,
    )

  interface Cluster {
    start: number
    end: number
    displayIndexes: number[]
    names: string[]
  }
  const clusters: Cluster[] = []
  for (const displayIndex of partitionIndexes) {
    const row = rows[displayIndex]
    const start = row.startSignedYear as number
    const end = Math.max(start, row.endSignedYear ?? start)
    const current = clusters[clusters.length - 1]
    if (current && start <= current.end) {
      current.end = Math.max(current.end, end)
      current.displayIndexes.push(displayIndex)
      if (!current.names.includes(row.partitionName as string)) {
        current.names.push(row.partitionName as string)
      }
    } else {
      clusters.push({ start, end, displayIndexes: [displayIndex], names: [row.partitionName as string] })
    }
  }

  const markers = new Map<string, CabinetListMarker>()
  for (const cluster of clusters) {
    const firstDisplayIndex = Math.min(...cluster.displayIndexes)
    const rowId = rows[firstDisplayIndex].id
    const span =
      cluster.end > cluster.start
        ? `${formatYear(cluster.start)}–${formatYear(cluster.end)}`
        : formatYear(cluster.start)
    markers.set(rowId, {
      kind: 'partition',
      key: `partition-${rowId}`,
      label: `분할 통치 ${span}`,
      detail: `분국 ${cluster.names.length}곳 — ${cluster.names.join(' · ')}`,
    })
  }
  return markers
}
