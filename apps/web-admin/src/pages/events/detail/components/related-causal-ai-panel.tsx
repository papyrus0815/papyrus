/**
 * 인과 도미노 'AI로 찾기' 패널 — 이 사건의 원인 쪽(전신·배경·도화선)·결과 쪽(후속·대응) 사건 제안.
 *
 * - 등록된 사건: 체크한 것만 '고른 n건 잇기'로 관련 사건 API에 저장(사유 = AI가 쓴 한 문장).
 * - 미등록 사건: '등록'을 누르면 새 사건 등록 창이 제목·연도·관계가 채워진 채 열린다(AI가 몰래 만들지 않는다).
 *   표기만 비슷한 등록 사건이 있으면 '혹시 이 사건?'으로 바로 잇게 한다.
 * 카드 없이 위아래 hairline만 쓰는 상세 AI 패널(ai-panel.styles) 결을 따른다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { FiAlertTriangle, FiCheck, FiGitBranch, FiPlus, FiX } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

import {
  type EventCausalLinksResponse,
  type EventCausalLinksSide,
  type EventCausalSuggestion,
  formatCausalYear,
  suggestEventCausalLinks,
  toCreatePreset,
} from '@/shared/api/event-causal-links'
import { createEventRelation } from '@/shared/api/event-relations'
import { pathKeys } from '@/shared/router'
import { notify } from '@/shared/ui/toast'

import { eventRelationKeys } from '../use-event-relations'
import * as S from './ai-panel.styles'
import {
  CAUSAL_PANEL_TITLE,
  causalRelationPhrase,
  defaultSelectedKeys,
  groupCausalSuggestions,
} from './related-causal-ai.lib'

export type CausalCreatePreset = ReturnType<typeof toCreatePreset>

export interface RelatedCausalAiPanelProps {
  eventId: string
  eventTitle: string
  side: EventCausalLinksSide
  onClose: () => void
  /** 미등록 제안 '등록' — 새 사건 등록 창을 프리필로 연다. 없으면 버튼을 두지 않는다 */
  onCreateNew?: (preset: CausalCreatePreset) => void
}

export function RelatedCausalAiPanel({ eventId, eventTitle, side, onClose, onCreateNew }: RelatedCausalAiPanelProps) {
  const queryClient = useQueryClient()
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<EventCausalLinksResponse | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  /** 이 패널에서 이미 이은 제안 키 — 줄은 남기되 '이었음'으로 */
  const [linkedKeys, setLinkedKeys] = useState<Set<string>>(new Set())
  const startedRef = useRef(false)

  const run = useCallback(async () => {
    setLoading(true)
    setError(null)
    setLinkedKeys(new Set())
    try {
      const response = await suggestEventCausalLinks({ eventId, side })
      setResult(response)
      setSelected(defaultSelectedKeys(response.suggestions))
      if (response.fallbackNotice) notify.info(response.fallbackNotice)
      if (response.errorDetail) setError(response.errorDetail)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'AI가 사건을 찾지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [eventId, side])

  // 열리자마자 한 번 — 누른 것이 곧 '찾아 달라'는 뜻이다
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void run()
  }, [run])

  const groups = useMemo(() => groupCausalSuggestions(result?.suggestions ?? []), [result])
  const selectable = (suggestion: EventCausalSuggestion) =>
    Boolean(suggestion.match) && !linkedKeys.has(suggestion.key)
  const selectedSuggestions = (result?.suggestions ?? []).filter(
    (suggestion) => selected.has(suggestion.key) && selectable(suggestion),
  )
  const hasSuggestions = (result?.suggestions.length ?? 0) > 0
  const nothingFound = !loading && !error && result != null && !hasSuggestions

  const toggle = (key: string) =>
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: eventRelationKeys.all })
    void queryClient.invalidateQueries({ queryKey: ['events', 'overview'] })
    void queryClient.invalidateQueries({ queryKey: ['events', 'relation-graph'] })
  }

  /** 한 제안을 등록 사건(targetId)에 잇는다 — 실패는 던진다 */
  const linkOne = (suggestion: EventCausalSuggestion, targetId: string) =>
    createEventRelation(eventId, {
      relatedEventId: targetId,
      relationType: suggestion.relationType,
      direction: suggestion.direction,
      description: suggestion.reason || null,
    })

  const applySelected = async () => {
    if (selectedSuggestions.length === 0) return
    setApplying(true)
    try {
      const settled = await Promise.allSettled(
        selectedSuggestions.map((suggestion) => linkOne(suggestion, suggestion.match!.id)),
      )
      const doneKeys = selectedSuggestions
        .filter((_, index) => settled[index].status === 'fulfilled')
        .map((suggestion) => suggestion.key)
      const failed = settled.length - doneKeys.length
      setLinkedKeys((previous) => new Set([...previous, ...doneKeys]))
      await invalidate()
      if (doneKeys.length > 0) notify.success(`사건 ${doneKeys.length}건을 이었습니다`)
      if (failed > 0) notify.error(`${failed}건은 잇지 못했습니다 — 이미 이었거나 권한이 없는 사건입니다`)
    } finally {
      setApplying(false)
    }
  }

  const linkPossibleMatch = async (suggestion: EventCausalSuggestion, targetId: string, targetTitle: string) => {
    setApplying(true)
    try {
      await linkOne(suggestion, targetId)
      setLinkedKeys((previous) => new Set([...previous, suggestion.key]))
      await invalidate()
      notify.success(`‘${targetTitle}’ 사건을 이었습니다`)
    } catch (caught) {
      notify.error(caught instanceof Error ? caught.message : '사건을 잇지 못했습니다')
    } finally {
      setApplying(false)
    }
  }

  const title = CAUSAL_PANEL_TITLE[side]

  return (
    <S.Panel aria-label={title} aria-busy={loading || applying}>
      <S.ProgressLine $loading={loading || applying} aria-hidden="true" />
      <S.HeaderRow>
        <S.TitleLine>
          <S.AccentIcon aria-hidden="true">
            {loading ? <S.SpinIcon size={13} /> : <FiGitBranch size={13.5} />}
          </S.AccentIcon>
          <S.TitleText>{title}</S.TitleText>
          {result && !loading && (
            <S.Meta>
              {hasSuggestions && `제안 ${result.suggestions.length}건 · `}
              {(result.latencyMs / 1000).toFixed(1)}초
            </S.Meta>
          )}
        </S.TitleLine>
        <S.Controls>
          <S.CloseIconBtn type="button" onClick={onClose} disabled={applying} aria-label={`${title} 닫기`} title="닫기">
            <FiX size={15} />
          </S.CloseIconBtn>
        </S.Controls>
      </S.HeaderRow>
      <S.Hint>
        이 사건을 일으켰거나 배경·전 단계가 된 사건(원인 쪽)과, 이 사건이 일으켰거나 이 사건에 대응해 일어난
        사건(결과 쪽)을 제안합니다. 등록된 사건은 체크한 것만 잇고, 아직 없는 사건은 &lsquo;등록&rsquo;으로 새로 만듭니다.
      </S.Hint>

      {loading && (
        <S.SkeletonBlock aria-live="polite">
          <S.SkeletonCaption>
            &lsquo;{eventTitle}&rsquo;과 이어진 사건을 찾는 중입니다 · 보통 10~30초 걸립니다
          </S.SkeletonCaption>
          <S.SkeletonLine $width="62%" />
          <S.SkeletonLine $width="78%" />
          <S.SkeletonLine $width="54%" />
        </S.SkeletonBlock>
      )}

      {!loading && error && (
        <S.Notice $tone="error" role="alert">
          {error}
        </S.Notice>
      )}

      {nothingFound && (
        <S.Notice $tone="muted">
          새로 제안할 사건이 없습니다 — 이미 다 이었거나, 기록만으로는 분명한 연결을 찾지 못했습니다.
        </S.Notice>
      )}

      {!loading &&
        groups.map((group) => (
          <S.Group key={group.side} role="group" aria-label={group.label}>
            <S.GroupLabel>{group.label}</S.GroupLabel>
            <S.GroupBody>
              {group.items.map((suggestion) => {
                const linked = linkedKeys.has(suggestion.key)
                const dateText = suggestion.match?.dateLabel ?? formatCausalYear(suggestion.year)
                const body = (
                  <SuggestionText>
                    <SuggestionHead>
                      {suggestion.match ? (
                        <TitleLink
                          to={pathKeys.events.detail(suggestion.match.id)}
                          onClick={(clickEvent) => clickEvent.stopPropagation()}
                        >
                          {suggestion.match.title}
                        </TitleLink>
                      ) : (
                        <S.RowMain>{suggestion.title}</S.RowMain>
                      )}
                      {dateText && <S.RowSub>{dateText}</S.RowSub>}
                      <RelationTag>{causalRelationPhrase(suggestion)}</RelationTag>
                      {!suggestion.match && <UnregisteredTag>미등록</UnregisteredTag>}
                      {linked && (
                        <LinkedTag>
                          <FiCheck size={11} aria-hidden /> 이었음
                        </LinkedTag>
                      )}
                    </SuggestionHead>
                    {suggestion.reason && <Reason>{suggestion.reason}</Reason>}
                    {suggestion.dateConflict && (
                      <ConflictNote>
                        <FiAlertTriangle size={11} aria-hidden />
                        {suggestion.side === 'BEFORE'
                          ? '이 사건보다 늦게 시작한 사건입니다 — 원인 쪽이 맞는지 확인하세요'
                          : '이 사건보다 먼저 시작한 사건입니다 — 결과 쪽이 맞는지 확인하세요'}
                      </ConflictNote>
                    )}
                    {!suggestion.match && !linked && (
                      <UnmatchedActions>
                        {suggestion.possibleMatches.map((candidate) => (
                          <S.TextLinkBtn
                            key={candidate.id}
                            type="button"
                            disabled={applying}
                            onClick={() => void linkPossibleMatch(suggestion, candidate.id, candidate.title)}
                            title="표기만 다른 같은 사건이면 이 사건에 잇습니다"
                          >
                            혹시 &lsquo;{candidate.title}&rsquo;{candidate.dateLabel ? ` (${candidate.dateLabel})` : ''}? 잇기
                          </S.TextLinkBtn>
                        ))}
                        {onCreateNew && (
                          <S.TextLinkBtn
                            type="button"
                            disabled={applying}
                            onClick={() => onCreateNew(toCreatePreset(suggestion))}
                          >
                            <FiPlus size={11} aria-hidden /> 새 사건으로 등록
                          </S.TextLinkBtn>
                        )}
                      </UnmatchedActions>
                    )}
                  </SuggestionText>
                )
                if (!suggestion.match || linked) {
                  return (
                    <PlainRow key={suggestion.key} $dimmed={linked}>
                      <CheckboxSpacer aria-hidden />
                      {body}
                    </PlainRow>
                  )
                }
                return (
                  <S.CheckRow key={suggestion.key}>
                    <input
                      type="checkbox"
                      checked={selected.has(suggestion.key)}
                      onChange={() => toggle(suggestion.key)}
                      disabled={applying}
                      aria-label={`${suggestion.match.title} 잇기`}
                    />
                    {body}
                  </S.CheckRow>
                )
              })}
            </S.GroupBody>
          </S.Group>
        ))}

      {!loading && (
        <S.Footer>
          <S.TextLinkBtn type="button" disabled={applying} onClick={() => void run()}>
            다시 찾기
          </S.TextLinkBtn>
          <S.FooterActions>
            <S.GhostBtn type="button" onClick={onClose} disabled={applying}>
              닫기
            </S.GhostBtn>
            {hasSuggestions && (
              <S.PrimaryBtn
                type="button"
                disabled={selectedSuggestions.length === 0 || applying}
                onClick={() => void applySelected()}
              >
                {applying ? <S.SpinIcon size={12.5} aria-hidden="true" /> : <FiCheck size={13} />}
                {applying ? '잇는 중…' : `고른 ${selectedSuggestions.length}건 잇기`}
              </S.PrimaryBtn>
            )}
          </S.FooterActions>
        </S.Footer>
      )}
    </S.Panel>
  )
}

const SuggestionText = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`

const SuggestionHead = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
`

const TitleLink = styled(Link)`
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: underline;
  text-decoration-color: ${({ theme }) => theme.colors.text.tertiary};
  text-underline-offset: 2px;

  &:hover {
    text-decoration-color: currentColor;
  }
`

const RelationTag = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const UnregisteredTag = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LinkedTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Reason = styled.span`
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ConflictNote = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

const UnmatchedActions = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  padding-top: 2px;
`

const PlainRow = styled.div<{ $dimmed?: boolean }>`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 4px 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.6 : 1)};
`

/** 체크 없는 줄도 제목 열을 체크 줄과 맞춘다 */
const CheckboxSpacer = styled.span`
  flex: 0 0 13px;
`
