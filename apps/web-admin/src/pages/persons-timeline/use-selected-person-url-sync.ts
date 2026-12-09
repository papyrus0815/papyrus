/**
 * 인물 목록 우측 드로어에 띄운 인물 ↔ URL `?selected=` ↔ 세션 저장값 동기화.
 *
 * 라우터(React Router 7)는 주소 변경을 transition으로 한 박자 늦게 반영한다. 그래서 드로어를 닫거나
 * 열면 잠깐 '패널 상태는 바뀌었는데 주소는 아직 옛 값'인 렌더가 생긴다. 예전에는 이 순간을
 * '주소가 바뀌었다(뒤로 가기 등)'로 오인해 패널을 되돌렸다가, 주소가 따라오면 다시 바꿔
 * 닫힘 → 열림 → 닫힘(열림 → 닫힘 → 열림)으로 깜빡였다.
 *
 * 그래서 주소 값이 실제로 바뀔 때만 반응하고, 그 값이 이 훅이 방금 쓴 값이면(늦게 반영된 것)
 * 무시한다. 바깥에서 바뀐 주소(뒤로 가기·외부 링크)만 패널에 반영한다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const SELECTED_PERSON_KEY = 'person-list-selected-id'

/** 첫 렌더의 선택 인물 — URL(?selected=)이 우선, 없으면 세션 저장값 */
export function readInitialSelectedPerson(urlSelected: string | null): string | null {
  const fromUrl = urlSelected?.trim()
  if (fromUrl) return fromUrl
  try {
    const fromSession = sessionStorage.getItem(SELECTED_PERSON_KEY)?.trim()
    return fromSession || null
  } catch {
    return null
  }
}

function persistSelected(personId: string | null) {
  try {
    if (personId) {
      sessionStorage.setItem(SELECTED_PERSON_KEY, personId)
    } else {
      sessionStorage.removeItem(SELECTED_PERSON_KEY)
    }
  } catch {
    /* ignore */
  }
}

export interface SelectedPersonUrlSyncOptions {
  /** 목록 지면일 때만 동기화(상세 지면 /persons-timeline/:id 에서는 끈다) */
  enabled: boolean
  /** 지금 URL의 ?selected= 값 */
  urlSelected: string | null
  /** ?selected= 를 바꾼다(replace) — 같은 값이면 아무것도 하지 않아도 된다 */
  writeUrlSelected: (personId: string | null) => void
}

export function useSelectedPersonUrlSync({
  enabled,
  urlSelected,
  writeUrlSelected,
}: SelectedPersonUrlSyncOptions) {
  const [initialSelected] = useState(() => readInitialSelectedPerson(urlSelected))
  /** 드로어를 연 목록 인물 — null이면 닫힘 */
  const [panelPersonId, setPanelPersonId] = useState<string | null>(initialSelected)
  /** 드로어 안에서 링크로 옮겨 간 인물까지 반영한 '지금 보이는' 인물 — 목록 강조용 */
  const [activePanelPersonId, setActivePanelPersonId] = useState<string | null>(initialSelected)

  /** 마지막으로 본 URL 값 — 값이 실제로 바뀔 때만 반응하려고 */
  const lastSeenUrlRef = useRef<string | null>(urlSelected)
  /** 이 훅이 마지막으로 쓴 URL 값 — 늦게 반영된 자기 쓰기를 바깥 변경으로 오인하지 않으려고 */
  const lastWrittenUrlRef = useRef<string | null>(urlSelected)

  const writeSelected = useCallback(
    (personId: string | null) => {
      lastWrittenUrlRef.current = personId
      writeUrlSelected(personId)
      persistSelected(personId)
    },
    [writeUrlSelected],
  )

  // 세션에서 복원한 인물을 URL에도 적는다(첫 렌더 한 번 — 공유·새로고침 때 유지)
  const restoredRef = useRef(false)
  useEffect(() => {
    if (!enabled || restoredRef.current) return
    restoredRef.current = true
    if (initialSelected && !urlSelected) writeSelected(initialSelected)
  }, [enabled, initialSelected, urlSelected, writeSelected])

  // 바깥에서 바뀐 주소(뒤로 가기·외부 링크)만 패널에 반영
  useEffect(() => {
    if (!enabled) return
    if (urlSelected === lastSeenUrlRef.current) return
    lastSeenUrlRef.current = urlSelected
    if (urlSelected === lastWrittenUrlRef.current) return
    lastWrittenUrlRef.current = urlSelected
    const nextSelected = urlSelected?.trim() || null
    setPanelPersonId(nextSelected)
    setActivePanelPersonId(nextSelected)
    persistSelected(nextSelected)
  }, [enabled, urlSelected])

  /** 목록에서 인물을 골라 드로어를 연다(이전·다음 이동 포함) */
  const openPanel = useCallback(
    (personId: string) => {
      setPanelPersonId(personId)
      setActivePanelPersonId(personId)
      writeSelected(personId)
    },
    [writeSelected],
  )

  /** 드로어 안 링크로 다른 인물로 옮겨 갔을 때 — 드로어의 기준 인물은 그대로 */
  const markShown = useCallback(
    (personId: string) => {
      setActivePanelPersonId(personId)
      writeSelected(personId)
    },
    [writeSelected],
  )

  const closePanel = useCallback(() => {
    setPanelPersonId(null)
    setActivePanelPersonId(null)
    writeSelected(null)
  }, [writeSelected])

  return { panelPersonId, activePanelPersonId, openPanel, markShown, closePanel }
}
