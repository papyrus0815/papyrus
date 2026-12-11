/**
 * 민족 상세 — AI로 관련 국가 찾기.
 *
 * AI가 이 민족이 세웠거나(FOUNDER) 주요 구성 민족이었던(MAJOR) 역사·현대 국가를 찾고, 서버가 DB 나라와 맞춘다.
 * - 이을 수 있는 '세운 나라'만 기본으로 고르고(주요 구성은 판단이 갈리니 직접 고른다), 같은 이름이 여럿이면 어느 나라인지 고른 뒤 고를 수 있다.
 * - 이미 이어짐·미등록은 이유만 보인다. 미등록 역사 국가는 그 자리에서 등록할 수 있다.
 * 잇는 것은 민족 쪽 연결 API(ethnicityApi.connectLinks)로 한 번에 — 나라의 다른 민족 연결은 그대로 둔다.
 * 상세 안에 놓이므로 카드로 감싸지 않는다 — 위아래 가는 선만.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiCheck, FiRefreshCw, FiX, FiZap } from 'react-icons/fi'
import styled from 'styled-components'

import { ethnicityApi } from '@/shared/api/ethnicity'
import {
  type EthnicityCountriesAssistResponse,
  type EthnicityCountryCandidate,
  type EthnicityCountryKind,
  findEthnicityCountriesWithAi,
} from '@/shared/api/ethnicity-ai-assist'
import { getAllHistoricalCountries } from '@/shared/api/historical-countries'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { HistoricalCountryCreateHost } from '@/shared/ui/country-picker-create/historical-country-create'

import { readableErrorMessage } from '../model/readable-error'
import { GhostButton, SolidButton } from './ethnicity.styles'

const KIND_LABEL: Record<EthnicityCountryKind, string> = {
  historical: '역사 국가',
  modern: '현대 국가',
}

const ROLE_LABEL: Record<EthnicityCountryCandidate['role'], string> = {
  FOUNDER: '세운 나라',
  MAJOR: '주요 구성 민족',
}

const STATUS_LABEL: Record<EthnicityCountryCandidate['status'], string> = {
  LINKED: '이미 이어짐',
  MATCHED: '이을 수 있음',
  AMBIGUOUS: '같은 이름 여럿 — 고르세요',
  UNREGISTERED: '미등록',
}

const candidateKey = (candidate: EthnicityCountryCandidate, index: number) =>
  `${candidate.kind}:${candidate.name}:${index}`


interface EthnicityCountriesAiPanelProps {
  ethnicityId: string
  ethnicityName: string
  onClose: () => void
  /** 이은 뒤 — 연결 목록·민족 목록 캐시를 새로 받는다 */
  onApplied: () => void
}

export function EthnicityCountriesAiPanel({
  ethnicityId,
  ethnicityName,
  onClose,
  onApplied,
}: EthnicityCountriesAiPanelProps) {
  const [result, setResult] = useState<EthnicityCountriesAssistResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestNonce, setRequestNonce] = useState(0)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [pickedMatch, setPickedMatch] = useState<Record<string, string>>({})
  const [linkedNow, setLinkedNow] = useState<Set<string>>(new Set())
  const [registeredNow, setRegisteredNow] = useState<Record<string, { id: string; name: string }>>({})
  const [registeringKey, setRegisteringKey] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [applyMessage, setApplyMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    findEthnicityCountriesWithAi({ ethnicityId, preferredModel: getSavedPreferredAiModel() })
      .then((response) => {
        if (cancelled) return
        setResult(response)
        setChecked(
          new Set(
            response.candidates
              .map((candidate, index) => ({ candidate, key: candidateKey(candidate, index) }))
              .filter(({ candidate }) => candidate.status === 'MATCHED' && candidate.role === 'FOUNDER')
              .map(({ key }) => key),
          ),
        )
        setPickedMatch({})
        setLinkedNow(new Set())
        setRegisteredNow({})
        setApplyMessage(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(readableErrorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [ethnicityId, requestNonce])

  const entries = useMemo(
    () =>
      (result?.candidates ?? []).map((candidate, index) => ({ candidate, key: candidateKey(candidate, index) })),
    [result],
  )

  const { data: allHistoricalCountries = [] } = useQuery({
    queryKey: ['historical-countries-list'],
    queryFn: getAllHistoricalCountries,
    enabled: registeringKey != null,
  })
  const historicalCountryOptions = useMemo(
    () => allHistoricalCountries.map((country) => ({ id: country.id, name: country.name })),
    [allHistoricalCountries],
  )

  const statusOf = (candidate: EthnicityCountryCandidate, key: string): EthnicityCountryCandidate['status'] => {
    if (linkedNow.has(key)) return 'LINKED'
    if (candidate.status === 'UNREGISTERED' && registeredNow[key]) return 'MATCHED'
    return candidate.status
  }

  const targetIdOf = (candidate: EthnicityCountryCandidate, key: string): string | null => {
    if (registeredNow[key]) return registeredNow[key].id
    if (candidate.status === 'MATCHED') return candidate.matches[0]?.id ?? null
    if (candidate.status === 'AMBIGUOUS') return pickedMatch[key] ?? null
    return null
  }

  const selectable = (candidate: EthnicityCountryCandidate, key: string) => {
    const status = statusOf(candidate, key)
    return status === 'MATCHED' || (status === 'AMBIGUOUS' && Boolean(pickedMatch[key]))
  }

  const selectedEntries = entries.filter(({ candidate, key }) => checked.has(key) && selectable(candidate, key))

  const toggle = (key: string) =>
    setChecked((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const handleRegistered = useCallback(
    (country: { id: string; name: string }) => {
      if (!registeringKey) return
      const key = registeringKey
      setRegisteredNow((previous) => ({ ...previous, [key]: country }))
      setChecked((previous) => new Set(previous).add(key))
      setRegisteringKey(null)
    },
    [registeringKey],
  )

  const apply = async () => {
    const targets = selectedEntries
      .map(({ candidate, key }) => ({ candidate, key, targetId: targetIdOf(candidate, key) }))
      .filter((item): item is { candidate: EthnicityCountryCandidate; key: string; targetId: string } =>
        Boolean(item.targetId),
      )
    if (targets.length === 0) return
    setApplying(true)
    setApplyMessage(null)
    try {
      await ethnicityApi.connectLinks(ethnicityId, {
        historicalCountryIds: targets
          .filter(({ candidate }) => candidate.kind === 'historical')
          .map(({ targetId }) => targetId),
        countryIds: targets.filter(({ candidate }) => candidate.kind === 'modern').map(({ targetId }) => targetId),
      })
      const done = new Set(targets.map(({ key }) => key))
      setLinkedNow((previous) => new Set([...previous, ...done]))
      setChecked((previous) => new Set([...previous].filter((key) => !done.has(key))))
      setApplyMessage(`${done.size}곳 이었어요`)
      onApplied()
    } catch (error) {
      setApplyMessage(`잇지 못했어요 — ${readableErrorMessage(error)}`)
    } finally {
      setApplying(false)
    }
  }

  const groups = (['historical', 'modern'] as const)
    .map((kind) => ({ kind, items: entries.filter(({ candidate }) => candidate.kind === kind) }))
    .filter((group) => group.items.length > 0)

  return (
    <Panel aria-label="AI가 찾은 관련 국가" aria-busy={loading || applying}>
      <PanelHead>
        <PanelTitle>
          <FiZap size={13} aria-hidden />
          AI가 찾은 관련 국가
        </PanelTitle>
        {result && !loading && (
          <PanelMeta>
            후보 {entries.length}곳{result.latencyMs ? ` · ${(result.latencyMs / 1000).toFixed(1)}초` : ''}
          </PanelMeta>
        )}
        <HeadActions>
          <GhostButton
            type="button"
            onClick={() => setRequestNonce((value) => value + 1)}
            disabled={loading || applying}
          >
            <FiRefreshCw size={12} aria-hidden />
            다시 찾기
          </GhostButton>
          <IconButton type="button" aria-label="AI 관련 국가 찾기 닫기" onClick={onClose}>
            <FiX size={14} />
          </IconButton>
        </HeadActions>
      </PanelHead>

      {loading ? (
        <StatusLine role="status">{ethnicityName}이(가) 세웠거나 주요 구성 민족이었던 나라를 찾는 중… (5~20초)</StatusLine>
      ) : loadError || result?.errorDetail ? (
        <ErrorLine role="alert">관련 국가를 찾지 못했어요 — {loadError ?? result?.errorDetail}</ErrorLine>
      ) : entries.length === 0 ? (
        <StatusLine>AI가 확실한 관련 국가를 찾지 못했어요.</StatusLine>
      ) : (
        <>
          {groups.map((group) => (
            <Group key={group.kind}>
              <GroupLabel>{KIND_LABEL[group.kind]}</GroupLabel>
              <Rows>
                {group.items.map(({ candidate, key }) => {
                  const status = statusOf(candidate, key)
                  const canSelect = selectable(candidate, key)
                  const registered = registeredNow[key]
                  const single = candidate.matches.length === 1 ? candidate.matches[0] : null
                  const shownName = registered?.name ?? single?.name ?? candidate.name
                  const periodLabel = single?.periodLabel ?? candidate.periodLabel
                  const isPickable = status === 'MATCHED' || status === 'AMBIGUOUS'
                  return (
                    <Row key={key} $muted={!isPickable}>
                      <RowMain>
                        {isPickable ? (
                          <Check
                            type="checkbox"
                            checked={checked.has(key) && canSelect}
                            disabled={!canSelect || applying}
                            onChange={() => toggle(key)}
                            aria-label={`${shownName} 잇기`}
                          />
                        ) : (
                          <CheckSpacer aria-hidden>{status === 'LINKED' ? <FiCheck size={13} /> : null}</CheckSpacer>
                        )}
                        <Name>{shownName}</Name>
                        {periodLabel && <Period>{periodLabel}</Period>}
                        <Tag>{ROLE_LABEL[candidate.role]}</Tag>
                        <StatusTag $status={status}>{registered ? '방금 등록함' : STATUS_LABEL[status]}</StatusTag>
                        {status === 'UNREGISTERED' && candidate.kind === 'historical' && (
                          <InlineButton type="button" onClick={() => setRegisteringKey(key)} disabled={applying}>
                            등록
                          </InlineButton>
                        )}
                      </RowMain>
                      {status === 'AMBIGUOUS' && (
                        <Choices role="radiogroup" aria-label={`${candidate.name} 중 어느 나라인지`}>
                          {candidate.matches.map((match) => (
                            <ChoiceLabel key={match.id}>
                              <input
                                type="radio"
                                name={`ethnicity-ai-${key}`}
                                checked={pickedMatch[key] === match.id}
                                onChange={() => {
                                  setPickedMatch((previous) => ({ ...previous, [key]: match.id }))
                                  setChecked((previous) => new Set(previous).add(key))
                                }}
                              />
                              {match.name}
                              {match.periodLabel ? ` (${match.periodLabel})` : ''}
                            </ChoiceLabel>
                          ))}
                        </Choices>
                      )}
                      {candidate.evidence && <Evidence>{candidate.evidence}</Evidence>}
                    </Row>
                  )
                })}
              </Rows>
            </Group>
          ))}
          <Footer>
            {applyMessage && <ReportLine role="status">{applyMessage}</ReportLine>}
            <SolidButton type="button" onClick={() => void apply()} disabled={selectedEntries.length === 0 || applying}>
              {applying ? '잇는 중…' : `고른 ${selectedEntries.length}곳 잇기`}
            </SolidButton>
          </Footer>
        </>
      )}
      <HistoricalCountryCreateHost
        isOpen={registeringKey != null}
        onClose={() => setRegisteringKey(null)}
        initialName={entries.find(({ key }) => key === registeringKey)?.candidate.name}
        modernCountries={[]}
        historicalCountries={historicalCountryOptions}
        onCreated={handleRegistered}
      />
    </Panel>
  )
}

const Panel = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const PanelHead = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`

const PanelTitle = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PanelMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const HeadActions = styled.div`
  display: inline-flex;
  gap: 6px;
  margin-left: auto;
`

const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
`

const StatusLine = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ErrorLine = styled(StatusLine)`
  color: ${({ theme }) => theme.colors.error};
`

const Group = styled.div`
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
`

const GroupLabel = styled.span`
  padding-top: 4px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Rows = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const Row = styled.li<{ $muted: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 3px;
  opacity: ${({ $muted }) => ($muted ? 0.72 : 1)};
`

const RowMain = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-height: 24px;
`

const Check = styled.input`
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: ${({ theme }) => theme.colors.primary};
`

const CheckSpacer = styled.span`
  display: inline-flex;
  justify-content: center;
  width: 15px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#86efac' : '#15803d')};
`

const Name = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Period = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const Tag = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const STATUS_TONE: Record<EthnicityCountryCandidate['status'], { light: string; dark: string }> = {
  LINKED: { light: '#15803d', dark: '#86efac' },
  MATCHED: { light: '#262626', dark: '#e5e5e5' },
  AMBIGUOUS: { light: '#b45309', dark: '#fcd34d' },
  UNREGISTERED: { light: '#666666', dark: '#a1a1aa' },
}

const StatusTag = styled.span<{ $status: EthnicityCountryCandidate['status'] }>`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme, $status }) => STATUS_TONE[$status][theme.mode === 'dark' ? 'dark' : 'light']};
`

const InlineButton = styled.button`
  height: 22px;
  padding: 0 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  padding-left: 23px;
`

const ChoiceLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;
`

const Evidence = styled.span`
  max-width: 72ch;
  padding-left: 23px;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-wrap: wrap;
`

const ReportLine = styled.span`
  margin-right: auto;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
