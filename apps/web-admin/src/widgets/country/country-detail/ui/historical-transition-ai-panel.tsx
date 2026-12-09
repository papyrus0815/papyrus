/**
 * 역사국가 상세 '계승' — AI로 전신·후신 찾기 패널.
 *
 * AI가 기록에서 바로 앞 나라(전신)와 바로 뒤 나라(후신)를 찾고, 서버가 DB 역사국가와 맞춰 상태를 붙인다.
 * - 이을 수 있는 것(MATCHED)은 기본으로 고르고, 같은 이름이 여럿(AMBIGUOUS)이면 어느 나라인지 고른 뒤 고를 수 있다.
 * - 전환 유형은 AI 값으로 채우되 줄마다 바꿀 수 있다. 상위국 병합(아키텐 공국 → 프랑스 왕국 1453 정복)은
 *   정복·합병·조약만 고를 수 있다(등록 화면·서버 검사와 같은 규칙).
 * - 이미 이어짐(LINKED)인데 AI가 본 전환 유형이 다르면 두 값을 보여 주고 바꾸기를 제안한다.
 * - 반대 방향(REVERSED)·소속 관계(MEMBERSHIP)는 이유만 보이고 고를 수 없다.
 * - DB에 없는 나라(UNREGISTERED)는 그 자리에서 등록(이름을 채운 등록 창)하고, 등록하면 이을 수 있게 된다.
 * 잇는 것은 수동 추가와 같은 createHistoricalCountryTransition을 하나씩 부른다
 * (순환·상위국 후신 같은 검사는 서버가 그대로 한다).
 * 섹션 안에 놓이므로 카드로 감싸지 않는다 — 위아래 가는 선만.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useQuery } from '@tanstack/react-query'

import { FiCheck, FiRefreshCw, FiX, FiZap } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import {
  createHistoricalCountryTransition,
  getAllHistoricalCountries,
  type TransitionEventType,
  updateHistoricalCountryTransition,
} from '@/shared/api/historical-countries'
import {
  findHistoricalTransitionsWithAi,
  type HistoricalTransitionAssistResponse,
  type HistoricalTransitionCandidate,
  type HistoricalTransitionDirection,
} from '@/shared/api/historical-transition-assist'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { HistoricalCountryCreateHost } from '@/shared/ui/country-picker-create/historical-country-create'

const DIRECTION_LABEL: Record<HistoricalTransitionDirection, string> = {
  predecessor: '전신',
  successor: '후신',
}

const STATUS_LABEL: Record<HistoricalTransitionCandidate['status'], string> = {
  LINKED: '이미 이어짐',
  MATCHED: '이을 수 있음',
  AMBIGUOUS: '같은 이름 여럿 — 고르세요',
  REVERSED: '반대 방향으로 이어져 있음',
  MEMBERSHIP: '소속 관계 — 계승 아님',
  UNREGISTERED: '미등록',
}

/** 상위국 병합에 쓰는 전환 유형 — 등록 화면 SUZERAIN_AS_SUCCESSOR_EVENT_TYPES와 같다 */
const SUZERAIN_ANNEXATION_EVENT_TYPES: TransitionEventType[] = ['CONQUEST', 'UNION', 'TREATY']

const candidateKey = (candidate: HistoricalTransitionCandidate, index: number) =>
  `${candidate.direction}:${candidate.name}:${index}`

/** 서버 오류 본문({ message })에서 사람이 읽을 문장만 */
function errorMessageOf(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  try {
    const parsed = JSON.parse(raw) as { message?: unknown }
    if (typeof parsed.message === 'string') return parsed.message
    if (Array.isArray(parsed.message)) return parsed.message.join(', ')
  } catch {
    // JSON이 아니면 그대로
  }
  return raw
}

interface HistoricalTransitionAiPanelProps {
  historicalCountryId: string
  countryName: string
  /** 전환 유형 라벨 — 계승 섹션과 같은 표를 받는다 */
  eventTypeLabels: Record<string, string>
  onClose: () => void
  /** 이은 뒤 — 계승 목록·건국 카드 캐시를 새로 받는다 */
  onApplied: () => void
}

export function HistoricalTransitionAiPanel({
  historicalCountryId,
  countryName,
  eventTypeLabels,
  onClose,
  onApplied,
}: HistoricalTransitionAiPanelProps) {
  const [result, setResult] = useState<HistoricalTransitionAssistResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestNonce, setRequestNonce] = useState(0)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  /** 같은 이름 중 고른 나라 */
  const [pickedMatch, setPickedMatch] = useState<Record<string, string>>({})
  /** 줄마다 바꾼 전환 유형 */
  const [eventTypeOverride, setEventTypeOverride] = useState<Record<string, TransitionEventType>>({})
  /** 이번에 이은 후보 — 화면에서 '이미 이어짐'으로 바꿔 보인다 */
  const [linkedNow, setLinkedNow] = useState<Set<string>>(new Set())
  /** 이번에 등록한 미등록 나라 — 그 줄을 이을 수 있게 바꾼다 */
  const [registeredNow, setRegisteredNow] = useState<Record<string, { id: string; name: string }>>({})
  /** 등록 창을 연 줄 */
  const [registeringKey, setRegisteringKey] = useState<string | null>(null)
  /** 기존 계승의 전환 유형을 AI 값으로 바꾼 줄 */
  const [retypedNow, setRetypedNow] = useState<Record<string, TransitionEventType>>({})
  const [retypingKey, setRetypingKey] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [applyReport, setApplyReport] = useState<{ done: number; failures: string[] } | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    findHistoricalTransitionsWithAi({ historicalCountryId, preferredModel: getSavedPreferredAiModel() })
      .then((response) => {
        if (cancelled) return
        setResult(response)
        setChecked(
          new Set(
            response.candidates
              .map((candidate, index) => ({ candidate, key: candidateKey(candidate, index) }))
              .filter(({ candidate }) => candidate.status === 'MATCHED')
              .map(({ key }) => key),
          ),
        )
        setPickedMatch({})
        setEventTypeOverride({})
        setLinkedNow(new Set())
        setRegisteredNow({})
        setRetypedNow({})
        setApplyReport(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(errorMessageOf(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [historicalCountryId, requestNonce])

  const entries = useMemo(
    () =>
      (result?.candidates ?? []).map((candidate, index) => ({
        candidate,
        key: candidateKey(candidate, index),
      })),
    [result],
  )

  /** 등록 창의 '전임/후임 역사국가' 선택지 — 창을 열 때만 받는다 */
  const { data: allHistoricalCountries = [] } = useQuery({
    queryKey: ['historical-countries-list'],
    queryFn: getAllHistoricalCountries,
    enabled: registeringKey != null,
  })
  const historicalCountryOptions = useMemo(
    () => allHistoricalCountries.map((country) => ({ id: country.id, name: country.name })),
    [allHistoricalCountries],
  )

  /** 등록하고 나면 미등록 줄도 이을 수 있는 줄이다 */
  const statusOf = (candidate: HistoricalTransitionCandidate, key: string): HistoricalTransitionCandidate['status'] => {
    if (linkedNow.has(key)) return 'LINKED'
    if (candidate.status === 'UNREGISTERED' && registeredNow[key]) return 'MATCHED'
    return candidate.status
  }

  const targetIdOf = (candidate: HistoricalTransitionCandidate, key: string): string | null => {
    if (registeredNow[key]) return registeredNow[key].id
    if (candidate.status === 'MATCHED') return candidate.matches[0]?.historicalCountryId ?? null
    if (candidate.status === 'AMBIGUOUS') return pickedMatch[key] ?? null
    return null
  }

  const selectable = (candidate: HistoricalTransitionCandidate, key: string) => {
    const status = statusOf(candidate, key)
    return status === 'MATCHED' || (status === 'AMBIGUOUS' && Boolean(pickedMatch[key]))
  }

  const eventTypeOptionsOf = (candidate: HistoricalTransitionCandidate): string[] =>
    candidate.suzerainAnnexation ? SUZERAIN_ANNEXATION_EVENT_TYPES : Object.keys(eventTypeLabels)

  /** 상위국 병합인데 AI 유형이 셋 밖이면 정복으로 */
  const eventTypeOf = (candidate: HistoricalTransitionCandidate, key: string): TransitionEventType => {
    const chosen = eventTypeOverride[key] ?? candidate.eventType
    return candidate.suzerainAnnexation && !SUZERAIN_ANNEXATION_EVENT_TYPES.includes(chosen) ? 'CONQUEST' : chosen
  }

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

  const retype = async (candidate: HistoricalTransitionCandidate, key: string) => {
    const existing = candidate.existingTransition
    if (!existing) return
    setRetypingKey(key)
    try {
      await updateHistoricalCountryTransition(existing.id, { eventType: candidate.eventType })
      setRetypedNow((previous) => ({ ...previous, [key]: candidate.eventType }))
      onApplied()
    } catch (error) {
      setApplyReport({ done: 0, failures: [`${candidate.name}: ${errorMessageOf(error)}`] })
    } finally {
      setRetypingKey(null)
    }
  }

  const selectedEntries = entries.filter(({ candidate, key }) => checked.has(key) && selectable(candidate, key))

  const toggle = (key: string) =>
    setChecked((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const apply = async () => {
    if (selectedEntries.length === 0) return
    setApplying(true)
    const failures: string[] = []
    const succeeded = new Set<string>()
    for (const { candidate, key } of selectedEntries) {
      const targetId = targetIdOf(candidate, key)
      if (!targetId) continue
      try {
        await createHistoricalCountryTransition({
          predecessorId: candidate.direction === 'predecessor' ? targetId : historicalCountryId,
          successorId: candidate.direction === 'predecessor' ? historicalCountryId : targetId,
          eventType: eventTypeOf(candidate, key),
          transitionScope: candidate.transitionScope,
        })
        succeeded.add(key)
      } catch (error) {
        failures.push(`${candidate.name}: ${errorMessageOf(error)}`)
      }
    }
    setLinkedNow((previous) => new Set([...previous, ...succeeded]))
    setChecked((previous) => new Set([...previous].filter((key) => !succeeded.has(key))))
    setApplyReport({ done: succeeded.size, failures })
    setApplying(false)
    if (succeeded.size > 0) onApplied()
  }

  const groups = (['predecessor', 'successor'] as const)
    .map((direction) => ({
      direction,
      items: entries.filter(({ candidate }) => candidate.direction === direction),
    }))
    .filter((group) => group.items.length > 0)

  const counts = {
    linkable: entries.filter(
      ({ candidate, key }) => selectable(candidate, key) || candidate.status === 'AMBIGUOUS',
    ).length,
    unregistered: entries.filter(({ candidate }) => candidate.status === 'UNREGISTERED').length,
  }

  return (
    <Panel aria-label="AI가 찾은 계승" aria-busy={loading || applying}>
      <PanelHead>
        <PanelTitle>
          <FiZap size={13} aria-hidden />
          AI가 찾은 계승
        </PanelTitle>
        {result && !loading && (
          <PanelMeta>
            후보 {entries.length}곳 · 이을 수 있음 {counts.linkable} · 미등록 {counts.unregistered}
            {result.latencyMs ? ` · ${(result.latencyMs / 1000).toFixed(1)}초` : ''}
          </PanelMeta>
        )}
        <HeadActions>
          <GhostBtn
            type="button"
            onClick={() => setRequestNonce((value) => value + 1)}
            disabled={loading || applying}
          >
            <FiRefreshCw size={12} aria-hidden />
            다시 찾기
          </GhostBtn>
          <IconBtn type="button" aria-label="AI 계승 찾기 닫기" onClick={onClose}>
            <FiX size={14} />
          </IconBtn>
        </HeadActions>
      </PanelHead>

      {loading ? (
        <StatusLine role="status">{countryName}의 전신·후신을 찾는 중… (5~20초)</StatusLine>
      ) : loadError ? (
        <ErrorLine role="alert">계승을 찾지 못했어요 — {loadError}</ErrorLine>
      ) : result?.errorDetail ? (
        <ErrorLine role="alert">계승을 찾지 못했어요 — {result.errorDetail}</ErrorLine>
      ) : entries.length === 0 ? (
        <StatusLine>AI가 기록에서 확실한 전신·후신을 찾지 못했어요.</StatusLine>
      ) : (
        <>
          <Hint>
            근거와 전환 유형을 확인한 뒤 고르세요. 상위국·분국 같은 소속 관계는 잇지 않아요(상위국이 병합해 끝낸 경우만
            정복·합병·조약으로) — 소속은 &lsquo;소속·구성&rsquo;에서 관리합니다. 미등록 나라는 그 자리에서 등록할 수 있어요.
          </Hint>
          {groups.map((group) => (
            <Group key={group.direction}>
              <GroupLabel>{DIRECTION_LABEL[group.direction]}</GroupLabel>
              <Rows>
                {group.items.map(({ candidate, key }) => {
                  const status = statusOf(candidate, key)
                  const canSelect = selectable(candidate, key)
                  const registered = registeredNow[key]
                  const single = candidate.matches.length === 1 ? candidate.matches[0] : null
                  const shownName = registered?.name ?? single?.name ?? candidate.name
                  const periodLabel = single?.periodLabel ?? candidate.periodLabel
                  const eventType = eventTypeOf(candidate, key)
                  const isPickable = status === 'MATCHED' || status === 'AMBIGUOUS'
                  const existing = candidate.existingTransition
                  const existingType = retypedNow[key] ?? existing?.eventType
                  const typeDiffers =
                    status === 'LINKED' && !linkedNow.has(key) && existing != null && existingType !== candidate.eventType
                  return (
                    <Row key={key} $muted={!isPickable}>
                      <RowMain>
                        {isPickable ? (
                          <Check
                            type="checkbox"
                            checked={checked.has(key) && canSelect}
                            disabled={!canSelect || applying}
                            onChange={() => toggle(key)}
                            aria-label={`${shownName}을(를) ${DIRECTION_LABEL[candidate.direction]}으로 잇기`}
                          />
                        ) : (
                          <CheckSpacer aria-hidden>{status === 'LINKED' ? <FiCheck size={13} /> : null}</CheckSpacer>
                        )}
                        <Name>{shownName}</Name>
                        {periodLabel && <Period>{periodLabel}</Period>}
                        {isPickable ? (
                          <EventSelect
                            value={eventType}
                            disabled={applying}
                            aria-label={`${shownName} 전환 유형`}
                            onChange={(event) =>
                              setEventTypeOverride((previous) => ({
                                ...previous,
                                [key]: event.target.value as TransitionEventType,
                              }))
                            }
                          >
                            {eventTypeOptionsOf(candidate).map((typeKey) => (
                              <option key={typeKey} value={typeKey}>
                                {eventTypeLabels[typeKey]}
                              </option>
                            ))}
                          </EventSelect>
                        ) : (
                          <Tag>{eventTypeLabels[existingType ?? eventType] ?? eventType}</Tag>
                        )}
                        {candidate.suzerainAnnexation && isPickable && <Tag>상위국 병합</Tag>}
                        <StatusTag $status={status}>
                          {registered ? '방금 등록함' : STATUS_LABEL[status]}
                        </StatusTag>
                        {status === 'UNREGISTERED' && (
                          <InlineBtn type="button" onClick={() => setRegisteringKey(key)} disabled={applying}>
                            등록
                          </InlineBtn>
                        )}
                      </RowMain>
                      {typeDiffers && (
                        <SubLine>
                          지금 유형은 {eventTypeLabels[existingType ?? ''] ?? existingType}, AI는{' '}
                          {eventTypeLabels[candidate.eventType] ?? candidate.eventType}(으)로 봐요
                          <InlineBtn
                            type="button"
                            onClick={() => void retype(candidate, key)}
                            disabled={retypingKey != null || applying}
                          >
                            {retypingKey === key
                              ? '바꾸는 중…'
                              : `${eventTypeLabels[candidate.eventType] ?? candidate.eventType}(으)로 바꾸기`}
                          </InlineBtn>
                        </SubLine>
                      )}
                      {status === 'AMBIGUOUS' && (
                        <Choices role="radiogroup" aria-label={`${candidate.name} 중 어느 나라인지`}>
                          {candidate.matches.map((match) => (
                            <ChoiceLabel key={match.historicalCountryId}>
                              <input
                                type="radio"
                                name={`transition-ai-${key}`}
                                checked={pickedMatch[key] === match.historicalCountryId}
                                onChange={() => {
                                  setPickedMatch((previous) => ({ ...previous, [key]: match.historicalCountryId }))
                                  setChecked((previous) => new Set(previous).add(key))
                                }}
                              />
                              {match.name}
                              {match.periodLabel ? ` (${match.periodLabel})` : ''}
                            </ChoiceLabel>
                          ))}
                        </Choices>
                      )}
                      {status === 'UNREGISTERED' && candidate.originalName && (
                        <SubLine>원어 {candidate.originalName}</SubLine>
                      )}
                      {candidate.evidence && <Evidence>{candidate.evidence}</Evidence>}
                    </Row>
                  )
                })}
              </Rows>
            </Group>
          ))}
          <Footer>
            {applyReport && (
              <ReportLine role="status">
                {applyReport.done}곳 이었어요
                {applyReport.failures.length > 0 &&
                  ` · ${applyReport.failures.length}곳 실패 — ${applyReport.failures.join(' / ')}`}
              </ReportLine>
            )}
            <PrimaryBtn
              type="button"
              onClick={() => void apply()}
              disabled={selectedEntries.length === 0 || applying}
            >
              {applying ? '잇는 중…' : `고른 ${selectedEntries.length}곳 잇기`}
            </PrimaryBtn>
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

/* 섹션 안 — 카드 없이 위아래 가는 선만 (좌측 강조선 금지) */
const Panel = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0 0 14px;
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
  color: ${({ theme }) => theme.colors.primary};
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

const buttonBase = css`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const GhostBtn = styled.button`
  ${buttonBase}
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const IconBtn = styled.button`
  ${buttonBase}
  padding: 0 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const PrimaryBtn = styled.button`
  ${buttonBase}
  height: 30px;
  padding: 0 14px;
  border: 1px solid transparent;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.button.text};
`

const StatusLine = styled.p`
  margin: 0;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ErrorLine = styled(StatusLine)`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
`

const Hint = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const Group = styled.div`
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr);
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
  min-height: 26px;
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

const EventSelect = styled.select`
  height: 24px;
  padding: 0 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const InlineBtn = styled.button`
  ${buttonBase}
  height: 22px;
  margin-left: 8px;
  padding: 0 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: transparent;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const STATUS_TONE: Record<HistoricalTransitionCandidate['status'], { light: string; dark: string }> = {
  LINKED: { light: '#15803d', dark: '#86efac' },
  MATCHED: { light: '#262626', dark: '#e5e5e5' },
  AMBIGUOUS: { light: '#b45309', dark: '#fcd34d' },
  REVERSED: { light: '#b45309', dark: '#fcd34d' },
  MEMBERSHIP: { light: '#666666', dark: '#a1a1aa' },
  UNREGISTERED: { light: '#666666', dark: '#a1a1aa' },
}

const StatusTag = styled.span<{ $status: HistoricalTransitionCandidate['status'] }>`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme, $status }) => STATUS_TONE[$status][theme.mode === 'dark' ? 'dark' : 'light']};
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

const SubLine = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  padding-left: 23px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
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
  padding-top: 4px;
`

const ReportLine = styled.span`
  margin-right: auto;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`
