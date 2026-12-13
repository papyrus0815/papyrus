import { buildPartitionMarkers, type PartitionMarkerInput } from './cabinet-partition-markers'

const row = (
  id: string,
  partitionName: string | null,
  startSignedYear: number | null,
  endSignedYear: number | null,
): PartitionMarkerInput => ({ id, partitionName, startSignedYear, endSignedYear })

/* 프랑크 왕국 — 481 클로비스 단독, 511 네 아들 분할, 558–561 클로타르 1세 통일, 561 다시 분할 */
const FRANKS_ASC: PartitionMarkerInput[] = [
  row('clovis', null, 481, 511),
  row('theuderic', '아우스트라시아 분국', 511, 534),
  row('chlodomer', '오를레앙 분국', 511, 524),
  row('childebert', '파리 분국', 511, 558),
  row('chlothar-n', '네우스트리아 분국', 511, 558),
  row('chlothar-sole', null, 558, 561),
  row('guntram', '부르군트 분국', 561, 592),
  row('sigebert', '아우스트라시아 분국', 561, 575),
]

describe('buildPartitionMarkers', () => {
  it('겹치는 분국 재위를 한 덩어리로 묶어 첫 행에만 머리를 단다', () => {
    const markers = buildPartitionMarkers(FRANKS_ASC)
    expect([...markers.keys()]).toEqual(['theuderic', 'guntram'])
    expect(markers.get('theuderic')).toEqual({
      kind: 'partition',
      key: 'partition-theuderic',
      label: '분할 통치 511–558',
      detail: '분국 4곳 — 아우스트라시아 분국 · 오를레앙 분국 · 파리 분국 · 네우스트리아 분국',
    })
    expect(markers.get('guntram')?.label).toBe('분할 통치 561–592')
  })

  it('왕국 자신의 재위(통일 시기)에는 머리를 달지 않는다', () => {
    const markers = buildPartitionMarkers(FRANKS_ASC)
    expect(markers.has('clovis')).toBe(false)
    expect(markers.has('chlothar-sole')).toBe(false)
  })

  it('내림차순이면 덩어리 가운데 화면에서 먼저 오는(가장 늦은) 행에 단다', () => {
    const markers = buildPartitionMarkers([...FRANKS_ASC].reverse())
    expect(markers.has('sigebert')).toBe(true)
    expect(markers.get('sigebert')?.label).toBe('분할 통치 561–592')
    expect(markers.has('chlothar-n')).toBe(true)
  })

  it('같은 분국이 덩어리 안에 두 번 나와도 이름은 한 번만 센다', () => {
    const markers = buildPartitionMarkers([
      row('a1', '부르군트 분국', 561, 592),
      row('a2', '부르군트 분국', 592, 595),
      row('b1', '아우스트라시아 분국', 575, 595),
    ])
    expect(markers.get('a1')).toMatchObject({
      detail: '분국 2곳 — 부르군트 분국 · 아우스트라시아 분국',
    })
  })

  it('시작 연도가 없는 재위는 건너뛴다', () => {
    expect(buildPartitionMarkers([row('x', '파리 분국', null, null)]).size).toBe(0)
  })
})
