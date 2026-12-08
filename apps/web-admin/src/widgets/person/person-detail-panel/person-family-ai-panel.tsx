/**
 * 인물 상세 '가족 관계' — AI로 가족 찾기 패널.
 *
 * AI가 기록에서 부모·양부모·배우자·자녀·형제자매를 찾고, 서버가 DB 인물과 맞춰 상태를 붙인다.
 * - 연결 가능(MATCHED)은 기본으로 고르고, 같은 이름이 여럿(AMBIGUOUS)이면 누구인지 고른 뒤 고를 수 있다.
 * - 이미 연결됨(LINKED)은 흐리게, 그 자리에 다른 인물이 있는 것(CONFLICT)은 이유만 보이고 고를 수 없다
 *   (덮어쓰기는 지금처럼 '아버지 변경' 등으로 사람이 직접).
 * - DB에 없는 인물(UNREGISTERED)은 이름·생몰·근거만 보인다.
 * 연결은 수동 연결과 같은 linkPersonFamily를 부모 → 배우자 → 자녀 → 형제 순서로 하나씩 부른다
 * (형제는 부모가 이어져 있어야 이을 수 있어서 부모를 먼저).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { FiCheck, FiRefreshCw, FiX, FiZap } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import {
  findPersonFamilyWithAi,
  type PersonFamilyAssistResponse,
  type PersonFamilyCandidate,
  type PersonFamilyRole,
} from '@/shared/api/person-family-assist'
import { linkPersonFamily } from '@/shared/api/persons'
import { MARRIAGE_RANK_LABELS } from '@/shared/lib/marriage-rank-labels'
import { getSavedPreferredAiModel } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

const ROLE_ORDER: PersonFamilyRole[] = [
  'father',
  'mother',
  'adoptiveFather',
  'adoptiveMother',
  'spouse',
  'child',
  'sibling',
]

const ROLE_LABEL: Record<PersonFamilyRole, string> = {
  father: '아버지',
  mother: '어머니',
  adoptiveFather: '양부',
  adoptiveMother: '양모',
  spouse: '배우자',
  child: '자녀',
  sibling: '형제자매',
}

const LINEAGE_LABEL: Record<string, string> = {
  FULL: '친형제',
  PATERNAL_HALF: '이복',
  MATERNAL_HALF: '이부',
  ADOPTIVE: '입양 형제',
}

const STATUS_LABEL: Record<PersonFamilyCandidate['status'], string> = {
  LINKED: '이미 연결됨',
  MATCHED: '연결 가능',
  AMBIGUOUS: '동명이인 — 고르세요',
  CONFLICT: '다른 인물이 있음',
  UNREGISTERED: '미등록',
}

const candidateKey = (candidate: PersonFamilyCandidate, index: number) =>
  `${candidate.role}:${candidate.name}:${index}`

/** 자녀를 이을 때 이 인물이 들어갈 부모 자리 — 성별을 모르면 이을 수 없다 */
function parentSlotOf(gender: string | null | undefined): 'father' | 'mother' | null {
  const upper = (gender ?? '').toUpperCase()
  if (upper === 'MALE') return 'father'
  if (upper === 'FEMALE') return 'mother'
  return null
}

function conflictText(candidate: PersonFamilyCandidate): string {
  const current = candidate.current
  const who = current ? `${current.name}${current.lifeLabel ? `(${current.lifeLabel})` : ''}` : '다른 인물'
  if (candidate.role === 'child') return `이 인물의 부모 자리에 이미 ${who}이(가) 있어요`
  if (candidate.role === 'sibling') return `부모가 달라요 — 상대의 부모: ${who}`
  return `지금 ${ROLE_LABEL[candidate.role]}: ${who} — 바꾸려면 위의 '${ROLE_LABEL[candidate.role]} 변경'으로`
}

interface PersonFamilyAiPanelProps {
  personId: string
  personGender: string | null | undefined
  onClose: () => void
  /** 연결한 뒤 — 상세·가계도 캐시를 새로 받는다 */
  onApplied: () => Promise<unknown> | void
}

export function PersonFamilyAiPanel({
  personId,
  personGender,
  onClose,
  onApplied,
}: PersonFamilyAiPanelProps) {
  const [result, setResult] = useState<PersonFamilyAssistResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [requestNonce, setRequestNonce] = useState(0)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  /** 동명이인 중 고른 인물 */
  const [pickedMatch, setPickedMatch] = useState<Record<string, string>>({})
  /** 이번에 이은 후보 — 화면에서 '연결됨'으로 바꿔 보인다 */
  const [linkedNow, setLinkedNow] = useState<Set<string>>(new Set())
  const [applying, setApplying] = useState(false)
  const [applyReport, setApplyReport] = useState<{ done: number; failures: string[] } | null>(null)

  const childSlot = parentSlotOf(personGender)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    findPersonFamilyWithAi({ personId, preferredModel: getSavedPreferredAiModel() })
      .then((response) => {
        if (cancelled) return
        setResult(response)
        setChecked(
          new Set(
            response.candidates
              .map((candidate, index) => ({ candidate, key: candidateKey(candidate, index) }))
              .filter(({ candidate }) => candidate.status === 'MATCHED')
              .filter(({ candidate }) => candidate.role !== 'child' || parentSlotOf(personGender))
              .map(({ key }) => key),
          ),
        )
        setPickedMatch({})
        setLinkedNow(new Set())
        setApplyReport(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [personId, personGender, requestNonce])

  const entries = useMemo(
    () =>
      (result?.candidates ?? []).map((candidate, index) => ({
        candidate,
        key: candidateKey(candidate, index),
      })),
    [result],
  )

  const targetIdOf = useCallback(
    (candidate: PersonFamilyCandidate, key: string): string | null => {
      if (candidate.status === 'MATCHED') return candidate.matches[0]?.personId ?? null
      if (candidate.status === 'AMBIGUOUS') return pickedMatch[key] ?? null
      return null
    },
    [pickedMatch],
  )

  const selectable = (candidate: PersonFamilyCandidate, key: string) =>
    !linkedNow.has(key) &&
    (candidate.status === 'MATCHED' || (candidate.status === 'AMBIGUOUS' && Boolean(pickedMatch[key]))) &&
    (candidate.role !== 'child' || Boolean(childSlot))

  const selectedEntries = entries.filter(
    ({ candidate, key }) => checked.has(key) && selectable(candidate, key),
  )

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
    const ordered = [...selectedEntries].sort(
      (left, right) => ROLE_ORDER.indexOf(left.candidate.role) - ROLE_ORDER.indexOf(right.candidate.role),
    )
    const failures: string[] = []
    const succeeded = new Set<string>()
    for (const { candidate, key } of ordered) {
      const targetId = targetIdOf(candidate, key)
      if (!targetId) continue
      try {
        if (candidate.role === 'child') {
          if (!childSlot) throw new Error('이 인물의 성별이 없어 자녀를 이을 수 없어요')
          await linkPersonFamily(personId, {
            kind: 'child',
            targetId,
            parentSlot: childSlot,
            isAdoptive: candidate.isAdoptive,
          })
        } else if (candidate.role === 'spouse') {
          await linkPersonFamily(personId, {
            kind: 'spouse',
            targetId,
            ...(candidate.marriageRank ? { marriageRank: candidate.marriageRank } : {}),
          })
        } else if (candidate.role === 'sibling') {
          await linkPersonFamily(personId, {
            kind: 'sibling',
            targetId,
            siblingLineage: candidate.siblingLineage ?? 'FULL',
          })
        } else {
          await linkPersonFamily(personId, { kind: candidate.role, targetId })
        }
        succeeded.add(key)
      } catch (error) {
        failures.push(`${candidate.name}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    setLinkedNow((previous) => new Set([...previous, ...succeeded]))
    setChecked((previous) => new Set([...previous].filter((key) => !succeeded.has(key))))
    setApplyReport({ done: succeeded.size, failures })
    setApplying(false)
    if (succeeded.size > 0) await onApplied()
  }

  const groups = ROLE_ORDER.map((role) => ({
    role,
    items: entries.filter(({ candidate }) => candidate.role === role),
  })).filter((group) => group.items.length > 0)

  const counts = {
    linkable: entries.filter(({ candidate, key }) => selectable(candidate, key) || candidate.status === 'AMBIGUOUS').length,
    unregistered: entries.filter(({ candidate }) => candidate.status === 'UNREGISTERED').length,
  }

  return (
    <Panel aria-label="AI가 찾은 가족" aria-busy={loading || applying}>
      <PanelHead>
        <PanelTitle>
          <FiZap size={13} aria-hidden />
          AI가 찾은 가족
        </PanelTitle>
        {result && !loading && (
          <PanelMeta>
            후보 {entries.length}명 · 연결 가능 {counts.linkable} · 미등록 {counts.unregistered}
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
          <IconBtn type="button" aria-label="AI 가족 찾기 닫기" onClick={onClose}>
            <FiX size={14} />
          </IconBtn>
        </HeadActions>
      </PanelHead>

      {loading ? (
        <StatusLine role="status">기록에서 가족을 찾는 중… (5~20초)</StatusLine>
      ) : loadError ? (
        <ErrorLine role="alert">가족을 찾지 못했어요 — {loadError}</ErrorLine>
      ) : result?.errorDetail ? (
        <ErrorLine role="alert">가족을 찾지 못했어요 — {result.errorDetail}</ErrorLine>
      ) : entries.length === 0 ? (
        <StatusLine>AI가 기록에서 확실한 가족을 찾지 못했어요.</StatusLine>
      ) : (
        <>
          <Hint>
            근거를 확인한 뒤 고르세요. 그 자리에 다른 인물이 있는 것은 바꾸지 않아요.
            {!childSlot && ' 이 인물의 성별이 없어 자녀는 이을 수 없어요.'}
          </Hint>
          {groups.map((group) => (
            <Group key={group.role}>
              <GroupLabel>{ROLE_LABEL[group.role]}</GroupLabel>
              <Rows>
                {group.items.map(({ candidate, key }) => {
                  const done = linkedNow.has(key)
                  const status = done ? 'LINKED' : candidate.status
                  const canSelect = selectable(candidate, key)
                  const shownName =
                    candidate.matches.length === 1 && status !== 'CONFLICT'
                      ? candidate.matches[0].name
                      : candidate.name
                  const lifeLabel =
                    candidate.matches.length === 1 ? (candidate.matches[0].lifeLabel ?? candidate.lifeLabel) : candidate.lifeLabel
                  const tags = [
                    candidate.role === 'spouse' && candidate.marriageRank
                      ? MARRIAGE_RANK_LABELS[candidate.marriageRank] ?? null
                      : null,
                    candidate.role === 'sibling' && candidate.siblingLineage
                      ? LINEAGE_LABEL[candidate.siblingLineage]
                      : null,
                    candidate.role === 'child' && candidate.isAdoptive ? '양자녀' : null,
                  ].filter(Boolean)
                  return (
                    <Row key={key} $muted={status === 'LINKED' || status === 'UNREGISTERED' || status === 'CONFLICT'}>
                      <RowMain>
                        {status === 'MATCHED' || status === 'AMBIGUOUS' ? (
                          <Check
                            type="checkbox"
                            checked={checked.has(key) && canSelect}
                            disabled={!canSelect || applying}
                            onChange={() => toggle(key)}
                            aria-label={`${shownName} ${ROLE_LABEL[candidate.role]}로 연결`}
                          />
                        ) : (
                          <CheckSpacer aria-hidden>{status === 'LINKED' ? <FiCheck size={13} /> : null}</CheckSpacer>
                        )}
                        <Name>{shownName}</Name>
                        {lifeLabel && <Life>{lifeLabel}</Life>}
                        {tags.map((tag) => (
                          <Tag key={tag}>{tag}</Tag>
                        ))}
                        <StatusTag $status={status}>{STATUS_LABEL[status]}</StatusTag>
                      </RowMain>
                      {status === 'AMBIGUOUS' && (
                        <Choices role="radiogroup" aria-label={`${candidate.name} 중 누구인지`}>
                          {candidate.matches.map((match) => (
                            <ChoiceLabel key={match.personId}>
                              <input
                                type="radio"
                                name={`family-ai-${key}`}
                                checked={pickedMatch[key] === match.personId}
                                onChange={() => {
                                  setPickedMatch((previous) => ({ ...previous, [key]: match.personId }))
                                  setChecked((previous) => new Set(previous).add(key))
                                }}
                              />
                              {match.name}
                              {match.lifeLabel ? ` (${match.lifeLabel})` : ''}
                            </ChoiceLabel>
                          ))}
                        </Choices>
                      )}
                      {status === 'CONFLICT' && <SubLine>{conflictText(candidate)}</SubLine>}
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
                {applyReport.done}명 연결했어요
                {applyReport.failures.length > 0 && ` · ${applyReport.failures.length}명 실패 — ${applyReport.failures.join(' / ')}`}
              </ReportLine>
            )}
            <PrimaryBtn type="button" onClick={() => void apply()} disabled={selectedEntries.length === 0 || applying}>
              {applying ? '연결하는 중…' : `고른 ${selectedEntries.length}명 연결`}
            </PrimaryBtn>
          </Footer>
        </>
      )}
    </Panel>
  )
}

/* 카드 대신 왼쪽 선 띠 — 가족 관계 영역 안에 한 겹만 */
const Panel = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 880px;
  margin: 0 0 16px;
  padding: 4px 0 4px 14px;
  border-left: 2px solid ${({ theme }) => theme.colors.primary};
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

const Life = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

const Tag = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const STATUS_TONE: Record<PersonFamilyCandidate['status'], { light: string; dark: string }> = {
  LINKED: { light: '#15803d', dark: '#86efac' },
  MATCHED: { light: '#262626', dark: '#e5e5e5' },
  AMBIGUOUS: { light: '#b45309', dark: '#fcd34d' },
  CONFLICT: { light: '#b45309', dark: '#fcd34d' },
  UNREGISTERED: { light: '#666666', dark: '#a1a1aa' },
}

const StatusTag = styled.span<{ $status: PersonFamilyCandidate['status'] }>`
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
