import { useCallback, useEffect, useRef, useState } from 'react'

import { FiCheck, FiX, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import {
  assistEventTerritoryTransfers,
  type EventTerritoryAssistResponse,
  type EventTerritoryAssistSuggestion,
} from '@/shared/api/event-territory-assist'
import {
  territoryMethodLabel,
  type TerritoryTransferInput,
} from '@/shared/api/territory-transfers'

import * as AiStyles from './ai-panel.styles'
import { formatArea, formatPopulation } from './territory-transfer.lib'

export interface TerritoryAiAssistPanelProps {
  eventId: string
  saving: boolean
  onApply: (inputs: TerritoryTransferInput[]) => Promise<void>
  onClose: () => void
}

function suggestionToInput(
  suggestion: EventTerritoryAssistSuggestion,
): TerritoryTransferInput {
  return {
    fromCountryId: suggestion.from.countryId,
    fromHistoricalCountryId: suggestion.from.historicalCountryId,
    fromName:
      suggestion.from.countryId || suggestion.from.historicalCountryId
        ? null
        : suggestion.from.name,
    toCountryId: suggestion.to.countryId,
    toHistoricalCountryId: suggestion.to.historicalCountryId,
    toName:
      suggestion.to.countryId || suggestion.to.historicalCountryId
        ? null
        : suggestion.to.name,
    regionName: suggestion.regionName,
    method: suggestion.method,
    areaKm2: suggestion.areaKm2,
    population: suggestion.population,
    treatyId: suggestion.treatyId,
    effectiveEra: null,
    effectiveYear: null,
    effectiveMonth: null,
    effectiveDay: null,
    geometry: null,
    note: suggestion.note,
  }
}

export function TerritoryAiAssistPanel({
  eventId,
  saving,
  onApply,
  onClose,
}: TerritoryAiAssistPanelProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<EventTerritoryAssistResponse | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [extraText, setExtraText] = useState('')
  const startedRef = useRef(false)

  const runAssist = useCallback(
    async (extra?: string) => {
      setLoading(true)
      setError(null)
      try {
        const response = await assistEventTerritoryTransfers({
          eventId,
          extraText: extra?.trim() || undefined,
        })
        setResult(response)
        setSelectedKeys(
          new Set(response.suggestions.map((item) => item.suggestionKey)),
        )
        if (response.errorDetail && response.suggestions.length === 0) {
          setError(response.errorDetail)
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'AI 제안을 불러오지 못했습니다.',
        )
      } finally {
        setLoading(false)
      }
    },
    [eventId],
  )

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void runAssist()
  }, [runAssist])

  const toggleKey = (targetKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(targetKey)) next.delete(targetKey)
      else next.add(targetKey)
      return next
    })
  }

  const chosenSuggestions = (result?.suggestions ?? []).filter((item) =>
    selectedKeys.has(item.suggestionKey),
  )

  return (
    <AiStyles.Panel aria-label="AI 영토 이전 초안 제안">
      <AiStyles.ProgressLine $loading={loading} />
      <HeaderBar>
        <TitleSide>
          <FiZap size={13} aria-hidden />
          <strong>AI 영토 이전 제안</strong>
          {result?.modelName ? <ModelMeta>{result.modelName}</ModelMeta> : null}
        </TitleSide>
        <CloseIconBtn type="button" onClick={onClose} aria-label="AI 제안 닫기">
          <FiX size={15} />
        </CloseIconBtn>
      </HeaderBar>

      {loading ? (
        <StatusText>
          사건 기록과 참여국을 바탕으로 분할·할양·병합 내역을 분석하는 중…
        </StatusText>
      ) : error ? (
        <ErrorText>{error}</ErrorText>
      ) : result && result.suggestions.length === 0 ? (
        <StatusText>
          추가로 제안할 영토 이전 내역을 찾지 못했습니다. 아래 참고 메모에 단서를 적어 다시 찾을 수 있습니다.
        </StatusText>
      ) : (
        <SuggestionList>
          {(result?.suggestions ?? []).map((item) => {
            const isChecked = selectedKeys.has(item.suggestionKey)
            return (
              <SuggestionRow
                key={item.suggestionKey}
                $checked={isChecked}
                onClick={() => toggleKey(item.suggestionKey)}
              >
                <CheckCircle $checked={isChecked} aria-hidden>
                  {isChecked ? <FiCheck size={11} /> : null}
                </CheckCircle>
                <SuggestionMain>
                  <SuggestionHeadline>
                    <strong>{item.regionName}</strong>
                    <MethodBadge>{territoryMethodLabel(item.method)}</MethodBadge>
                    {item.areaKm2 != null ? (
                      <MetaSpan>{formatArea(item.areaKm2)}</MetaSpan>
                    ) : null}
                    {item.population != null ? (
                      <MetaSpan>{formatPopulation(item.population)}</MetaSpan>
                    ) : null}
                  </SuggestionHeadline>
                  <PartyFlowLine>
                    <span>
                      {item.from.name ?? '미상'}
                      {!item.from.matched && item.from.name ? (
                        <FreeNameHint>(자유 이름)</FreeNameHint>
                      ) : null}
                    </span>
                    <span>→</span>
                    <strong>
                      {item.to.name ?? '미상'}
                      {!item.to.matched && item.to.name ? (
                        <FreeNameHint>(자유 이름)</FreeNameHint>
                      ) : null}
                    </strong>
                  </PartyFlowLine>
                  {item.note ? <NoteText>{item.note}</NoteText> : null}
                </SuggestionMain>
              </SuggestionRow>
            )
          })}
        </SuggestionList>
      )}

      <ExtraRow>
        <ExtraInput
          type="text"
          value={extraText}
          onChange={(changeEvt) => setExtraText(changeEvt.target.value)}
          placeholder="참고 단서 덧붙여 다시 찾기 (예: 운스트루트강을 경계로 남부는 프랑크, 북부는 작센 분할)"
        />
        <GhostBtn
          type="button"
          disabled={loading}
          onClick={() => void runAssist(extraText)}
        >
          {loading ? '분석 중…' : '다시 찾기'}
        </GhostBtn>
        {chosenSuggestions.length > 0 ? (
          <PrimaryApplyBtn
            type="button"
            disabled={saving || loading}
            onClick={() =>
              void onApply(chosenSuggestions.map(suggestionToInput))
            }
          >
            {saving
              ? '반영 중…'
              : `선택한 ${chosenSuggestions.length}줄 반영`}
          </PrimaryApplyBtn>
        ) : null}
      </ExtraRow>
    </AiStyles.Panel>
  )
}

const HeaderBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
`

const TitleSide = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: ${({ theme }) => ledgerAccent(theme.mode)};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;
  }
`

const ModelMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CloseIconBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const StatusText = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ErrorText = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.error};
`

const SuggestionList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`

const SuggestionRow = styled.div<{ $checked: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid
    ${({ $checked, theme }) =>
      $checked
        ? ledgerAccent(theme.mode)
        : ledgerHairlineStrong(theme.mode)};
  background: ${({ $checked, theme }) =>
    $checked ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  cursor: pointer;
`

const CheckCircle = styled.span<{ $checked: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  margin-top: 1px;
  border-radius: 5px;
  border: 1.5px solid
    ${({ $checked, theme }) =>
      $checked ? ledgerAccent(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ $checked, theme }) =>
    $checked ? ledgerAccent(theme.mode) : 'transparent'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  flex-shrink: 0;
`

const SuggestionMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
`

const SuggestionHeadline = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const MethodBadge = styled.span`
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const MetaSpan = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-variant-numeric: tabular-nums;
`

const PartyFlowLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 600;
  }
`

const FreeNameHint = styled.small`
  margin-left: 4px;
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const NoteText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ExtraRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const ExtraInput = styled.input`
  flex: 1 1 240px;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12px;
`

const GhostBtn = styled.button`
  height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
`

const PrimaryApplyBtn = styled.button`
  height: 30px;
  padding: 0 13px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: progress;
  }
`
