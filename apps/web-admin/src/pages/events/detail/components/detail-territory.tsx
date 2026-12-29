import { useEffect, useMemo, useRef, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowRight, FiEdit2, FiLink, FiMap, FiPlus, FiX, FiZap } from 'react-icons/fi'
import { LuMapPinned } from 'react-icons/lu'
import styled from 'styled-components'

import { ledgerAccent, ledgerAccentSubtle, ledgerHairlineStrong, ledgerHoverFill, RADIUS } from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'
import { getAllCountries } from '@/shared/api/countries'
import { eventKeys } from '@/shared/api/event-query-keys'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import {
  type TerritoryTransfer,
  type TerritoryTransferInput,
  getEventTerritoryTransfers,
  syncEventTerritoryTransfers,
  territoryMethodLabel,
  territoryTransferKeys,
  toTerritoryInput,
} from '@/shared/api/territory-transfers'
import { confirm } from '@/shared/ui/confirm-dialog'
import { CountryPicker } from '@/shared/ui/country-picker'
import type { JurisdictionReferenceShape } from '@/shared/ui/jurisdiction-map-field'
import {
  hasRenderableTerritoryGeometry,
  TERRITORY_PARTY_PALETTE,
  type TerritoryMapShapeItem,
  TerritoryTransfersMap,
} from '@/shared/ui/territory-transfers-map'
import { notify } from '@/shared/ui/toast'

import * as S from '../styles'
import { type EventDetail } from '../use-event-detail'
import { HeaderControlBtn } from './actors/actors.styles'
import { TerritoryAiAssistPanel } from './territory-ai-assist-panel'
import {
  type TerritoryParty,
  effectiveLabel,
  formatArea,
  formatPartyRegionsSummary,
  formatPopulation,
  partyKey,
  partyName,
  summarizeTerritory,
} from './territory-transfer.lib'
import {
  type TerritoryDraft,
  TerritoryTransferModal,
  draftToInput,
  emptyTerritoryDraft,
} from './territory-transfer-modal'

/**
 * 영토 이전 — "이 사건으로 어느 땅이 누구에게서 누구에게로" (docs/event-territory-transfer-review.md).
 *
 * 예전엔 참여국 역할 설명(자유 글)에 '영토 약 21만km² 상실'처럼만 있어 누가 얼마를 가져갔는지 한눈에 볼 수 없었다.
 * 위는 나라별 합계(받은 쪽 막대 · 내준 쪽 한 줄), 아래는 받은 나라별로 묶은 줄. 쓰기는 줄 단위 창(목록 동기화 PUT).
 */
interface DetailTerritoryProps {
  event: EventDetail
  /** 세부가 영토 변경이면 비어 있어도 보인다(빈 상태가 곧 첫 줄 안내) */
  expectTerritory: boolean
  readOnly?: boolean
  /** 외부('+ 영토 이전 추가')에서 바로 입력 모달까지 열 때 증가하는 시퀀스 */
  openAddSeq?: number
  onCountryClick?: (countryId: string) => void
}

export function DetailTerritory({
  event,
  expectTerritory,
  readOnly = false,
  openAddSeq = 0,
  onCountryClick,
}: DetailTerritoryProps) {
  const queryClient = useQueryClient()
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: territoryTransferKeys.event(event.id),
    queryFn: () => getEventTerritoryTransfers(event.id),
    staleTime: 30_000,
  })
  const [editing, setEditing] = useState<TerritoryDraft | null>(null)
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null)
  const [aiAssistOpen, setAiAssistOpen] = useState(false)
  const [aiAssistSeq, setAiAssistSeq] = useState(0)
  const [linkingFreePartyName, setLinkingFreePartyName] = useState<string | null>(null)
  const lastHandledAddSeqRef = useRef(0)

  const { data: allModernCountries = [], isLoading: modernLoading } = useQuery({
    queryKey: ['countries', 'all'],
    queryFn: getAllCountries,
    enabled: linkingFreePartyName !== null,
    staleTime: 5 * 60_000,
  })
  const { data: allHistoricalCountries = [], isLoading: historicalLoading } = useQuery({
    queryKey: ['historical-countries', 'all'],
    queryFn: getAllHistoricalCountries,
    enabled: linkingFreePartyName !== null,
    staleTime: 5 * 60_000,
  })

  const participants = useMemo<TerritoryParty[]>(
    () => [
      ...(event.relatedHistoricalCountries ?? []).map((country) => ({
        countryId: null,
        historicalCountryId: country.id,
        name: country.name,
      })),
      ...(event.relatedCountries ?? []).map((country) => ({
        countryId: country.id,
        historicalCountryId: null,
        name: country.name ?? null,
      })),
    ],
    [event.relatedCountries, event.relatedHistoricalCountries],
  )
  const treaties = useMemo(() => (event.treaties ?? []).map((treaty) => ({ id: treaty.id, name: treaty.name })), [event.treaties])

  const saveMutation = useMutation({
    mutationFn: (next: ReturnType<typeof toTerritoryInput>[]) => syncEventTerritoryTransfers(event.id, next),
    onSuccess: (saved) => {
      queryClient.setQueryData(territoryTransferKeys.event(event.id), saved)
      /* 참여국이 채워졌을 수 있다(내준 나라 = 피해국 · 받은 나라 = 수혜국) — 상세와 나라 쪽 영토 변천도 */
      void queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
      void queryClient.invalidateQueries({ queryKey: [...territoryTransferKeys.all, 'party'] })
    },
    onError: (error) => {
      const text = error instanceof Error ? error.message : ''
      notify.error(text.includes('403') ? '본인이 등록한 사건만 고칠 수 있습니다' : '영토 이전을 저장하지 못했습니다')
    },
  })

  const saveDraft = async (draft: TerritoryDraft) => {
    const input = draftToInput(draft)
    const next = draft.id
      ? rows.map((row) => (row.id === draft.id ? input : toTerritoryInput(row)))
      : [...rows.map(toTerritoryInput), input]
    await saveMutation.mutateAsync(next)
    notify.success(draft.id ? '영토 이전을 고쳤습니다' : `‘${input.regionName}’ 줄을 더했습니다`)
    setEditing(null)
  }

  const removeRow = async (row: TerritoryTransfer) => {
    const ok = await confirm({
      title: '영토 이전 줄 지우기',
      message: `‘${row.regionName}’(${partyName(row.from)} → ${partyName(row.to)}) 줄을 지울까요?`,
      confirmLabel: '지우기',
      danger: true,
    })
    if (!ok) return
    await saveMutation.mutateAsync(rows.filter((other) => other.id !== row.id).map(toTerritoryInput))
    notify.success('줄을 지웠습니다')
  }

  const editRow = (row: TerritoryTransfer) =>
    setEditing({
      id: row.id,
      from: row.from,
      to: row.to,
      regionName: row.regionName,
      method: row.method,
      areaKm2: row.areaKm2 != null ? String(row.areaKm2) : '',
      population: row.population != null ? String(row.population) : '',
      treatyId: row.treaty?.id ?? null,
      effectiveEra: row.effectiveEra ?? 'AD',
      effectiveYear: row.effectiveYear != null ? String(row.effectiveYear) : '',
      effectiveMonth: row.effectiveMonth != null ? String(row.effectiveMonth) : '',
      effectiveDay: row.effectiveDay != null ? String(row.effectiveDay) : '',
      geometry: hasRenderableTerritoryGeometry(row.geometry)
        ? {
            type: row.geometry.type,
            coordinates: row.geometry.coordinates.map(
              (coord): [number, number] => [coord[0], coord[1]],
            ),
            ...(row.geometry.color ? { color: row.geometry.color } : {}),
          }
        : null,
      note: row.note ?? '',
    })

  /* 새 줄 — 직전 줄의 내준 나라·방식·근거 조약을 이어받는다(분할은 한 나라가 여러 줄을 내준다). 첫 줄이면 패전국/멸망국/피해국 → 승전국/수혜국 자동 추론 */
  const addRow = () => {
    const last = rows[rows.length - 1]
    if (last) {
      setEditing(
        emptyTerritoryDraft({
          from: last.from,
          method: last.method,
          treatyId: last.treaty?.id ?? null,
        }),
      )
      return
    }
    const sides = event.sides ?? []
    const defeatSideIds = new Set(
      sides.filter((side) => side.outcome === 'DEFEAT').map((side) => side.id),
    )
    const victorySideIds = new Set(
      sides.filter((side) => side.outcome === 'VICTORY').map((side) => side.id),
    )
    const allCountryEntries = [
      ...(event.relatedHistoricalCountries ?? []).map((country) => ({
        party: {
          countryId: null,
          historicalCountryId: country.id,
          name: country.name,
        } satisfies TerritoryParty,
        role: country.role,
        sideId: country.sideId,
      })),
      ...(event.relatedCountries ?? []).map((country) => ({
        party: {
          countryId: country.id,
          historicalCountryId: null,
          name: country.name ?? null,
        } satisfies TerritoryParty,
        role: country.role,
        sideId: country.sideId,
      })),
    ]
    const dissolvedEntry = allCountryEntries.find(
      (entry) => entry.role === 'DISSOLVED',
    )
    const inferredFrom =
      allCountryEntries.find(
        (entry) => entry.sideId && defeatSideIds.has(entry.sideId),
      )?.party ??
      dissolvedEntry?.party ??
      allCountryEntries.find(
        (entry) => entry.role === 'TARGET' || entry.role === 'VICTIM',
      )?.party
    const fromPartyKey = inferredFrom ? partyKey(inferredFrom) : ''
    const winnerEntries = allCountryEntries.filter(
      (entry) =>
        partyKey(entry.party) !== fromPartyKey &&
        ((entry.sideId && victorySideIds.has(entry.sideId)) ||
          entry.role === 'INITIATOR' ||
          entry.role === 'BENEFICIARY'),
    )
    const inferredTo = winnerEntries[0]?.party
    const inferredMethod = dissolvedEntry
      ? winnerEntries.length >= 2
        ? 'PARTITION'
        : winnerEntries.length === 1
          ? 'ANNEXATION'
          : 'CESSION'
      : 'CESSION'
    setEditing(
      emptyTerritoryDraft({
        ...(inferredFrom ? { from: inferredFrom } : {}),
        ...(inferredTo ? { to: inferredTo } : {}),
        method: inferredMethod,
        treatyId: treaties[0]?.id ?? null,
      }),
    )
  }

  useEffect(() => {
    if (
      !readOnly &&
      !isLoading &&
      openAddSeq > 0 &&
      openAddSeq !== lastHandledAddSeqRef.current
    ) {
      lastHandledAddSeqRef.current = openAddSeq
      addRow()
    }
  }, [openAddSeq, isLoading, readOnly])

  const addRowForGroup = (group: { party: TerritoryParty; rows: TerritoryTransfer[] }) => {
    const lastInGroup = group.rows[group.rows.length - 1]
    setEditing(
      emptyTerritoryDraft({
        ...(lastInGroup ? { from: lastInGroup.from } : {}),
        to: group.party,
        method: lastInGroup?.method ?? 'CESSION',
        treatyId: lastInGroup?.treaty?.id ?? treaties[0]?.id ?? null,
      }),
    )
  }

  const bulkPartitionPreset = useMemo(() => {
    const sides = event.sides ?? []
    const defeatSideIds = new Set(
      sides.filter((side) => side.outcome === 'DEFEAT').map((side) => side.id),
    )
    const victorySideIds = new Set(
      sides.filter((side) => side.outcome === 'VICTORY').map((side) => side.id),
    )
    const entries = [
      ...(event.relatedHistoricalCountries ?? []).map((country) => ({
        party: {
          countryId: null,
          historicalCountryId: country.id,
          name: country.name,
        } satisfies TerritoryParty,
        role: country.role,
        sideId: country.sideId,
      })),
      ...(event.relatedCountries ?? []).map((country) => ({
        party: {
          countryId: country.id,
          historicalCountryId: null,
          name: country.name ?? null,
        } satisfies TerritoryParty,
        role: country.role,
        sideId: country.sideId,
      })),
    ]
    const fromCandidate =
      entries.find((entry) => entry.role === 'DISSOLVED')?.party ??
      entries.find((entry) => entry.sideId && defeatSideIds.has(entry.sideId))
        ?.party ??
      entries.find(
        (entry) => entry.role === 'TARGET' || entry.role === 'VICTIM',
      )?.party
    if (!fromCandidate) return null
    const fromKey = partyKey(fromCandidate)

    const foundedTargets = entries
      .filter(
        (entry) =>
          entry.role === 'FOUNDED' && partyKey(entry.party) !== fromKey,
      )
      .map((entry) => entry.party)
    const victorTargets = entries
      .filter(
        (entry) =>
          partyKey(entry.party) !== fromKey &&
          ((entry.sideId && victorySideIds.has(entry.sideId)) ||
            entry.role === 'INITIATOR' ||
            entry.role === 'BENEFICIARY'),
      )
      .map((entry) => entry.party)

    const rawTargets =
      foundedTargets.length >= 2 ? foundedTargets : victorTargets
    const seenKeys = new Set<string>()
    const targets: TerritoryParty[] = []
    for (const targetParty of rawTargets) {
      const targetKey = partyKey(targetParty)
      if (!targetKey || seenKeys.has(targetKey)) continue
      seenKeys.add(targetKey)
      targets.push(targetParty)
    }
    if (targets.length < 2) return null
    return { from: fromCandidate, targets }
  }, [event.relatedCountries, event.relatedHistoricalCountries, event.sides])

  const handleCreateBulkPartition = async () => {
    if (!bulkPartitionPreset) return
    const defaultTreatyId = treaties[0]?.id ?? null
    const generatedInputs: TerritoryTransferInput[] =
      bulkPartitionPreset.targets.map((targetParty) => ({
        fromCountryId: bulkPartitionPreset.from.countryId,
        fromHistoricalCountryId: bulkPartitionPreset.from.historicalCountryId,
        fromName: null,
        toCountryId: targetParty.countryId,
        toHistoricalCountryId: targetParty.historicalCountryId,
        toName: null,
        regionName: `${partyName(targetParty)} 분할 획득령`,
        method: 'PARTITION',
        areaKm2: null,
        population: null,
        treatyId: defaultTreatyId,
        effectiveEra: null,
        effectiveYear: null,
        effectiveMonth: null,
        effectiveDay: null,
        geometry: null,
        note: null,
      }))
    await saveMutation.mutateAsync([
      ...rows.map(toTerritoryInput),
      ...generatedInputs,
    ])
    notify.success(
      `분할 초안 ${generatedInputs.length}줄을 만들었습니다 — 지역명과 영역 지도를 다듬어 주세요`,
    )
  }

  const handleLinkFreeNameToCountry = async (
    freeName: string,
    selectedCountry: { id: string; name: string; isHistorical: boolean },
  ) => {
    const nextInputs = rows.map((row) => {
      const base = toTerritoryInput(row)
      const matchFrom =
        !row.from.countryId &&
        !row.from.historicalCountryId &&
        row.from.name === freeName
      const matchTo =
        !row.to.countryId &&
        !row.to.historicalCountryId &&
        row.to.name === freeName
      return {
        ...base,
        ...(matchFrom
          ? {
              fromCountryId: selectedCountry.isHistorical
                ? null
                : selectedCountry.id,
              fromHistoricalCountryId: selectedCountry.isHistorical
                ? selectedCountry.id
                : null,
              fromName: null,
            }
          : {}),
        ...(matchTo
          ? {
              toCountryId: selectedCountry.isHistorical
                ? null
                : selectedCountry.id,
              toHistoricalCountryId: selectedCountry.isHistorical
                ? selectedCountry.id
                : null,
              toName: null,
            }
          : {}),
      }
    })
    await saveMutation.mutateAsync(nextInputs)
    setLinkingFreePartyName(null)
    notify.success(
      `‘${freeName}’ 항목을 정식 국가 ‘${selectedCountry.name}’(으)로 연결했습니다`,
    )
  }

  const { gained, lost } = useMemo(() => summarizeTerritory(rows), [rows])
  const anyGainHasArea = useMemo(() => gained.some((total) => total.hasArea), [gained])
  const maxGained = Math.max(1, ...gained.map((total) => total.areaKm2))
  const totalArea = lost.reduce((sum, total) => sum + total.areaKm2, 0)

  const partyColorByKey = useMemo(() => {
    const colorMap = new Map<string, string>()
    gained.forEach((total, index) => {
      colorMap.set(
        total.key,
        TERRITORY_PARTY_PALETTE[index % TERRITORY_PARTY_PALETTE.length]!,
      )
    })
    return colorMap
  }, [gained])

  const mapShapeItems = useMemo<TerritoryMapShapeItem[]>(() => {
    const items: TerritoryMapShapeItem[] = []
    for (const row of rows) {
      if (!hasRenderableTerritoryGeometry(row.geometry)) continue
      const toKey = partyKey(row.to) || 'none'
      const toLabel = partyName(row.to)
      const fromLabel = partyName(row.from)
      const fallbackColor =
        partyColorByKey.get(toKey) ?? TERRITORY_PARTY_PALETTE[0]
      const metaParts = [
        row.areaKm2 != null ? formatArea(row.areaKm2) : null,
        row.population != null ? formatPopulation(row.population) : null,
        effectiveLabel(row),
      ].filter(Boolean)

      items.push({
        id: row.id,
        regionName: row.regionName,
        geometry: {
          type: row.geometry.type,
          coordinates: row.geometry.coordinates.map(
            (coord): [number, number] => [coord[0], coord[1]],
          ),
          ...(row.geometry.color ? { color: row.geometry.color } : {}),
        },
        color: fallbackColor,
        groupKey: toKey,
        groupLabel: toLabel,
        headline: `${row.regionName} · ${territoryMethodLabel(row.method)}`,
        subline: `${fromLabel} → ${toLabel}`,
        meta: metaParts.length > 0 ? metaParts.join(' · ') : null,
      })
    }
    return items
  }, [rows, partyColorByKey])

  const groups = useMemo(() => {
    const byTo = new Map<string, { party: TerritoryParty; rows: TerritoryTransfer[] }>()
    for (const row of rows) {
      const key = partyKey(row.to) || 'none'
      const group = byTo.get(key) ?? { party: row.to, rows: [] }
      group.rows.push(row)
      byTo.set(key, group)
    }
    const order = new Map(gained.map((total, index) => [total.key, index]))
    return [...byTo.entries()]
      .sort(([left], [right]) => (order.get(left) ?? 99) - (order.get(right) ?? 99))
      .map(([key, group]) => ({ key, ...group }))
  }, [rows, gained])

  const modalReferenceShapes = useMemo<JurisdictionReferenceShape[]>(() => {
    if (!editing) return []
    const shapes: JurisdictionReferenceShape[] = []
    for (const row of rows) {
      if (editing.id && row.id === editing.id) continue
      if (!hasRenderableTerritoryGeometry(row.geometry)) continue
      const toKey = partyKey(row.to) || 'none'
      shapes.push({
        id: row.id,
        label: `${partyName(row.to)} — ${row.regionName}`,
        color:
          row.geometry.color ||
          partyColorByKey.get(toKey) ||
          TERRITORY_PARTY_PALETTE[0],
        type: row.geometry.type,
        coordinates: row.geometry.coordinates.map(
          (coord): [number, number] => [coord[0], coord[1]],
        ),
      })
    }
    return shapes
  }, [editing, rows, partyColorByKey])

  const eventFocusPoint = useMemo(
    () =>
      event.locationLatitude != null && event.locationLongitude != null
        ? { lat: event.locationLatitude, lng: event.locationLongitude }
        : null,
    [event.locationLatitude, event.locationLongitude],
  )

  if (!expectTerritory && rows.length === 0) return null

  const partyLink = (party: TerritoryParty) => {
    if ((party.countryId || party.historicalCountryId) && onCountryClick) {
      return (
        <PartyButton
          type="button"
          onClick={() =>
            onCountryClick(party.countryId ?? party.historicalCountryId!)
          }
        >
          {partyName(party)}
        </PartyButton>
      )
    }
    const isFreeName =
      !party.countryId &&
      !party.historicalCountryId &&
      Boolean(party.name?.trim())
    return (
      <FreePartyWrap>
        <span>{partyName(party)}</span>
        {!readOnly && isFreeName && party.name ? (
          <LinkCountryMiniBtn
            type="button"
            title={`‘${party.name}’을(를) 등록된 국가·역사 국가와 정식 연결합니다`}
            onClick={() => setLinkingFreePartyName(party.name)}
          >
            <FiLink size={10} aria-hidden />
            <span>국가 연결</span>
          </LinkCountryMiniBtn>
        ) : null}
      </FreePartyWrap>
    )
  }

  return (
    <S.Section id="territory">
      <S.SectionHeaderGroup>
        <S.SectionHeader>
          <S.SectionTitle $sub>영토 이전</S.SectionTitle>
          {rows.length > 0 && (
            <S.SectionSubtitle>
              {rows.length}줄{totalArea > 0 ? ` · 넘어간 땅 ${formatArea(totalArea)}` : ''}
            </S.SectionSubtitle>
          )}
          {!readOnly && rows.length > 0 && (
            <S.SectionActions>
              <HeaderControlBtn
                type="button"
                $active={aiAssistOpen}
                onClick={() => {
                  if (aiAssistOpen) {
                    setAiAssistOpen(false)
                    return
                  }
                  setAiAssistSeq((seq) => seq + 1)
                  setAiAssistOpen(true)
                }}
              >
                <FiZap size={13} aria-hidden />
                AI 제안
              </HeaderControlBtn>
              <HeaderControlBtn type="button" onClick={addRow}>
                <FiPlus size={13} aria-hidden />
                영토 이전 추가
              </HeaderControlBtn>
            </S.SectionActions>
          )}
        </S.SectionHeader>
      </S.SectionHeaderGroup>

      {!readOnly && aiAssistOpen && (
        <TerritoryAiAssistPanel
          key={aiAssistSeq}
          eventId={event.id}
          saving={saveMutation.isPending}
          onClose={() => setAiAssistOpen(false)}
          onApply={async (suggestedInputs) => {
            await saveMutation.mutateAsync([
              ...rows.map(toTerritoryInput),
              ...suggestedInputs,
            ])
            setAiAssistOpen(false)
            notify.success(
              `AI 제안 ${suggestedInputs.length}줄을 영토 이전에 반영했습니다`,
            )
          }}
        />
      )}

      {isLoading ? (
        <S.HelperText>영토 이전을 불러오는 중…</S.HelperText>
      ) : isError ? (
        <S.HelperText>영토 이전을 불러오지 못했습니다.</S.HelperText>
      ) : rows.length === 0 ? (
        /* 한 줄 빈 상태 — 무엇이 연동되는지는 단추 툴팁 */
        <S.EmptyInline>
          <S.EmptyInlineLead>
            <S.EmptyInlineIcon $tone="#3b82f6" aria-hidden>
              <LuMapPinned />
            </S.EmptyInlineIcon>
            <S.EmptyInlineText>아직 기록된 이전이 없어요</S.EmptyInlineText>
          </S.EmptyInlineLead>
          {!readOnly && (
            <S.EmptyInlineActions>
              <S.EmptyPrimaryAction
                type="button"
                data-tip="분할·할양·병합·반환된 지역과 당사국을 적으면 나라별 득실 합계와 영토 연표·지도가 이어져요"
                onClick={addRow}
              >
                <FiPlus aria-hidden />
                영토 이전 기록
              </S.EmptyPrimaryAction>
              <S.EmptySecondaryAction
                type="button"
                data-tip="참여 국가·시기를 바탕으로 AI가 이전 내역을 제안해요"
                onClick={() => {
                  setAiAssistSeq((seq) => seq + 1)
                  setAiAssistOpen(true)
                }}
              >
                <FiZap aria-hidden />
                AI 제안
              </S.EmptySecondaryAction>
              {bulkPartitionPreset ? (
                <S.EmptySecondaryAction
                  type="button"
                  disabled={saveMutation.isPending}
                  data-tip={`${partyName(bulkPartitionPreset.from)} → ${partyName(bulkPartitionPreset.targets[0]!)} 외 ${
                    bulkPartitionPreset.targets.length - 1
                  }곳 분할을 ${bulkPartitionPreset.targets.length}줄 초안으로 한 번에 만들어요`}
                  onClick={() => void handleCreateBulkPartition()}
                >
                  <FiPlus aria-hidden />
                  분할 {bulkPartitionPreset.targets.length}줄 일괄 초안
                </S.EmptySecondaryAction>
              ) : null}
            </S.EmptyInlineActions>
          )}
        </S.EmptyInline>
      ) : (
        <>
          {/* 양방향 영토 이동 플로우 인포그래픽 + 나라별 합계 */}
          <Summary role="region" aria-label="영토 이전 흐름 인포그래픽">
            <FlowGrid>
              <FlowCol>
                <FlowColLabel $lost>내준 쪽 · 상실</FlowColLabel>
                {lost.map((total) => (
                  <LostLine key={total.key}>
                    <strong>{partyLink(total.party)}</strong>
                    <span>
                      −{total.hasArea ? formatArea(total.areaKm2) : `${total.rows}개 지역`}
                      {total.hasPopulation ? ` · 인구 ${formatPopulation(total.population)}` : ''}
                    </span>
                  </LostLine>
                ))}
              </FlowCol>

              <FlowArrowBox aria-hidden>
                <FlowArrowBadge>
                  {rows.length}개 지역
                  {totalArea > 0 ? ` · ${formatArea(totalArea)}` : ''}
                </FlowArrowBadge>
                <FlowArrowLine>
                  <FiArrowRight size={16} />
                </FlowArrowLine>
              </FlowArrowBox>

              <FlowCol>
                <FlowColLabel>받은 쪽 · 획득</FlowColLabel>
                {gained.map((total) => {
                  const regionSummary = formatPartyRegionsSummary(total.regions)
                  return (
                    <GainLine key={total.key}>
                      <GainName>
                        <PartyColorDot
                          $color={partyColorByKey.get(total.key) ?? TERRITORY_PARTY_PALETTE[0]}
                          aria-hidden
                        />
                        {partyLink(total.party)}
                      </GainName>
                      {anyGainHasArea ? (
                        <Bar aria-hidden>
                          <span
                            style={{
                              width: total.hasArea
                                ? `${Math.max(4, (total.areaKm2 / maxGained) * 100)}%`
                                : 0,
                              background:
                                partyColorByKey.get(total.key) ?? undefined,
                            }}
                          />
                        </Bar>
                      ) : (
                        <GainRegionPreview title={total.regions.join(', ')}>
                          {regionSummary ?? ''}
                        </GainRegionPreview>
                      )}
                      <GainValue>
                        +{total.hasArea ? formatArea(total.areaKm2) : `${total.rows}개 지역`}
                        {total.hasPopulation ? ` · ${formatPopulation(total.population)}` : ''}
                      </GainValue>
                    </GainLine>
                  )
                })}
              </FlowCol>
            </FlowGrid>
          </Summary>

          {mapShapeItems.length > 0 && (
            <TerritoryTransfersMap
              title="영토 분할 · 이전 지도"
              items={mapShapeItems}
              highlightedItemId={hoveredRowId}
              onSelectItem={
                !readOnly
                  ? (itemId) => {
                      const matched = rows.find((row) => row.id === itemId)
                      if (matched) editRow(matched)
                    }
                  : undefined
              }
            />
          )}

          {groups.map((group) => (
            <Group key={group.key} aria-label={`${partyName(group.party)}이(가) 받은 땅`}>
              <GroupHeadRow>
                <GroupHead>
                  <PartyColorDot
                    $color={partyColorByKey.get(group.key) ?? TERRITORY_PARTY_PALETTE[0]}
                    aria-hidden
                  />
                  → {partyLink(group.party)}
                </GroupHead>
                {!readOnly && (
                  <GroupAddBtn
                    type="button"
                    onClick={() => addRowForGroup(group)}
                    aria-label={`${partyName(group.party)}이(가) 받은 땅 줄 추가`}
                    data-tip={`${partyName(group.party)}이(가) 받은 땅 줄 추가`}
                  >
                    <FiPlus size={14} aria-hidden />
                  </GroupAddBtn>
                )}
              </GroupHeadRow>
              <Rows>
                {group.rows.map((row) => {
                  const when = effectiveLabel(row)
                  const hasMapShape = hasRenderableTerritoryGeometry(row.geometry)
                  return (
                    <Row
                      key={row.id}
                      onMouseEnter={() => setHoveredRowId(row.id)}
                      onMouseLeave={() =>
                        setHoveredRowId((current) =>
                          current === row.id ? null : current,
                        )
                      }
                    >
                      <RowMain>
                        <Region>{row.regionName}</Region>
                        <MethodTag>{territoryMethodLabel(row.method)}</MethodTag>
                        {hasMapShape && (
                          <MapShapeTag title="지도에 영역이 지정됨">
                            <FiMap size={10} aria-hidden />
                            <span>지도</span>
                          </MapShapeTag>
                        )}
                        <Meta>
                          ← {partyLink(row.from)}
                          {row.areaKm2 != null && ` · ${formatArea(row.areaKm2)}`}
                          {row.population != null && ` · ${formatPopulation(row.population)}`}
                          {when && ` · ${when}`}
                          {row.treaty && ` · ${row.treaty.name}`}
                        </Meta>
                        {row.note && <Note>{row.note}</Note>}
                      </RowMain>
                      {!readOnly && (
                        <RowActions>
                          <IconButton type="button" onClick={() => editRow(row)} aria-label={`‘${row.regionName}’ 줄 고치기`}>
                            <FiEdit2 />
                          </IconButton>
                          <IconButton type="button" onClick={() => void removeRow(row)} aria-label={`‘${row.regionName}’ 줄 지우기`}>
                            <FiX />
                          </IconButton>
                        </RowActions>
                      )}
                    </Row>
                  )
                })}
              </Rows>
            </Group>
          ))}
        </>
      )}

      {editing && (
        <TerritoryTransferModal
          isOpen
          onClose={() => setEditing(null)}
          initial={editing}
          participants={participants}
          treaties={treaties}
          accentColor={
            partyColorByKey.get(partyKey(editing.to)) ?? TERRITORY_PARTY_PALETTE[0]
          }
          initialFocusPoint={eventFocusPoint}
          referenceShapes={modalReferenceShapes}
          saving={saveMutation.isPending}
          onSave={(draft) => void saveDraft(draft).catch(() => undefined)}
        />
      )}

      <CountryPicker
        mode="single"
        isOpen={linkingFreePartyName !== null}
        onClose={() => setLinkingFreePartyName(null)}
        title={
          linkingFreePartyName
            ? `‘${linkingFreePartyName}’ 정식 국가 · 역사 국가 연결`
            : '국가 연결'
        }
        modernCountries={allModernCountries}
        historicalCountries={allHistoricalCountries}
        isLoading={modernLoading || historicalLoading}
        onSelect={(picked) => {
          if (linkingFreePartyName) {
            void handleLinkFreeNameToCountry(linkingFreePartyName, picked)
          }
        }}
      />
    </S.Section>
  )
}

const Summary = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
  padding: 4px 0 8px;
  background: transparent;
`

const FlowGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(140px, 0.9fr) auto minmax(180px, 1.3fr);
  align-items: center;
  gap: 12px;

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const FlowCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`

const FlowColLabel = styled.span<{ $lost?: boolean }>`
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme, $lost }) =>
    $lost
      ? theme.mode === 'dark'
        ? '#fca5a5'
        : '#b91c1c'
      : ledgerAccent(theme.mode)};
`

const FlowArrowBox = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 0 4px;

  @media (max-width: 640px) {
    flex-direction: row;
    justify-content: center;
  }
`

const FlowArrowBadge = styled.span`
  padding: 2px 8px;
  border-radius: ${RADIUS.PILL};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`

const FlowArrowLine = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: ${metaText};
`

const LostLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
  font-size: 13px;

  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
  > span {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
`

const GainLine = styled.div`
  display: grid;
  grid-template-columns: minmax(96px, 180px) minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  font-size: 13px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
`

const GainName = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PartyColorDot = styled.span<{ $color: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

const GainRegionPreview = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: ${metaText};

  @media (max-width: 560px) {
    grid-column: 1 / -1;
    order: 3;
  }
`

const Bar = styled.span`
  display: block;
  height: 8px;
  border-radius: 4px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0, 0, 0, 0.05)')};

  > span {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: ${({ theme }) => ledgerAccent(theme.mode)};
  }
  @media (max-width: 560px) {
    grid-column: 1 / -1;
    order: 3;
  }
`

const GainValue = styled.span`
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`

const PartyButton = styled.button`
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-align: left;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 4px;
  }
`

const FreePartyWrap = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const LinkCountryMiniBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  height: 18px;
  border-radius: 999px;
  border: 1px dashed ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${metaText};
  font: inherit;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const Group = styled.section`
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 10px;
`

const GroupHeadRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const GroupHead = styled.h3`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

/*
 * 나라별 '줄 추가' — 나라마다 테두리 단추가 반복돼 어수선했다. 작은 원형 + 아이콘으로,
 * 그 나라 묶음에 마우스를 올리거나 키보드 초점이 들어올 때만 보인다(설명은 툴팁).
 */
const GroupAddBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${metaText};
  cursor: pointer;
  opacity: 0;
  transition:
    opacity 0.12s ease,
    background 0.12s ease,
    color 0.12s ease;

  section:hover > div > &,
  &:focus-visible {
    opacity: 1;
  }
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
  @media (hover: none) {
    opacity: 1;
  }
`

const Rows = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const Row = styled.li`
  position: relative;
  display: flex;
  gap: 8px;
  padding: 6px 8px;
  margin: 0 -8px;
  border-radius: ${RADIUS.SM};

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
  }
`

const RowMain = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  flex: 1;
  min-width: 0;
`

const Region = styled.span`
  font-size: 14.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const MethodTag = styled.span`
  /* 테 대신 옅은 면 */
  padding: 0 7px;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.05)')};
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  color: ${metaText};
`

const MapShapeTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 7px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(59, 130, 246, 0.16)'
      : 'rgba(37, 99, 235, 0.08)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#93c5fd' : '#2563eb')};
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
`

const Meta = styled.span`
  flex-basis: 100%;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Note = styled.span`
  flex-basis: 100%;
  font-size: 12.5px;
  color: ${metaText};
`

const RowActions = styled.div`
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.12s;

  ${Row}:hover &,
  ${Row}:focus-within & {
    opacity: 1;
  }
  @media (hover: none) {
    opacity: 0.6;
  }
`

const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${metaText};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0, 0, 0, 0.05)')};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`
