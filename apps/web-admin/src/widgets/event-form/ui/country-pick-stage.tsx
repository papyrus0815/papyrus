/**
 * 참여 국가 고르기 — 위는 그해의 지도, 아래는 이름으로 고르는 나라 줄.
 * 지도에서 비추는 곳(유럽·동아시아…)을 바꾸면 나라 줄도 그곳의 나라로 좁혀진다.
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import styled from 'styled-components'

import {
  areaAround,
  type CountryPin,
  MAP_AREAS,
  type MapAreaKey,
  nationsInArea,
} from '../lib/country-pick-model'
import type { Land, PlanePoint } from '../lib/world-land'
import { AiFoundRow } from './ai-found'
import { CountryPickMap } from './country-pick-map'
import { NationRow } from './nation-row'

export function CountryPickStage({
  nations,
  lands,
  selectedKeys,
  colorOf,
  onToggle,
  eventPoint,
  emptyText,
  titleNationCount,
  onAddTitleNations,
  playClickSound,
}: {
  nations: readonly CountryPin[]
  lands: readonly Land[] | null
  selectedKeys: ReadonlySet<string>
  colorOf: (key: string) => string | null
  onToggle: (nation: CountryPin) => void
  /** 사건 장소의 좌표 — 관계있는 나라를 모를 때 비출 곳 */
  eventPoint: PlanePoint | null
  emptyText: string | null
  /** 사건명에 나왔는데 아직 안 고른 나라 수 */
  titleNationCount: number
  onAddTitleNations: () => void
  playClickSound?: () => void
}) {
  const [area, setArea] = useState<MapAreaKey>('world')
  const [pointedKey, setPointedKey] = useState<string | null>(null)

  // 처음 한 번만 비출 곳을 정한다 — 고르는 동안에는 지도도 나라 줄도 저절로 바뀌지 않는다
  const settledRef = useRef(false)
  useEffect(() => {
    if (settledRef.current || nations.length === 0 || !lands) return
    settledRef.current = true
    const pointsOf = (belongs: (nation: CountryPin) => boolean) =>
      nations.flatMap((nation) => (nation.point && belongs(nation) ? [nation.point] : []))
    const related = [
      pointsOf((nation) => selectedKeys.has(nation.key) || nation.reason === 'title'),
      eventPoint ? [eventPoint] : [],
      pointsOf((nation) => nation.reason === 'parent'),
    ].find((points) => points.length > 0)
    setArea(areaAround(related ?? []))
  }, [nations, lands, selectedKeys, eventPoint])

  const shown = useMemo(() => nationsInArea(nations, area), [nations, area])
  const areaLabel = MAP_AREAS.find((item) => item.key === area)?.label ?? '세계'

  return (
    <>
      <CountryPickMap
        pins={nations}
        lands={lands}
        selectedKeys={selectedKeys}
        colorOf={colorOf}
        onToggle={onToggle}
        area={area}
        onAreaChange={(next) => {
          playClickSound?.()
          settledRef.current = true
          setArea(next)
        }}
        pointedKey={pointedKey}
        caption="땅은 오늘날 국경으로 어림한 것"
        emptyText={emptyText}
      />
      <AiFoundRow kind="nations" />
      {nations.length > 0 && (
        <RowHead>
          <span>
            {area === 'world' ? '이때의 나라' : `${areaLabel}의 나라`} <b>{shown.length}</b>
          </span>
          {titleNationCount >= 2 && (
            <button type="button" aria-label="사건명 추천 참여국 모두 추가" onClick={onAddTitleNations}>
              사건명에 나온 {titleNationCount}개국 모두 고르기
            </button>
          )}
        </RowHead>
      )}
      {shown.length > 0 ? (
        <NationRow
          label={area === 'world' ? '이때의 나라' : `${areaLabel}의 나라`}
          nations={shown}
          lands={lands}
          selectedKeys={selectedKeys}
          colorOf={colorOf}
          onToggle={onToggle}
          onPoint={setPointedKey}
          playClickSound={playClickSound}
        />
      ) : (
        nations.length > 0 && <NoNation>이때 {areaLabel}에 등록된 나라가 없습니다</NoNation>
      )}
    </>
  )
}

const RowHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 28px;
  margin-top: 5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 700;

  b {
    margin-left: 3px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 600;
  }
  button {
    height: 28px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
`

const NoNation = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12.5px;
`
