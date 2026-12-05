/**
 * 사건 등록 AI 초안의 근거 띠.
 *
 * 등록 AI는 시기·인물·참여국을 모델 지식으로 채워, 무엇이 맞는지 확인할 단서가 없었다(상세의 서술 AI는
 * 아카이브 근거를 붙인다). 초안이 나오면 같은 아카이브에서 근거를 찾아 **항목마다 근거가 있는지** 보여 주고,
 * 근거가 없는 항목은 '확인 필요'로 남긴다. 저장에는 관여하지 않는 읽기 전용 띠다.
 *
 * 미등록 후보 띠와 같은 결 — 카드 없이 왼쪽 선 하나(카드 안 카드 금지).
 */
import { useEffect, useMemo, useState } from 'react'

import { FiBookOpen, FiChevronDown, FiChevronUp, FiX } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import type { EventFormAssistResponse } from '@/shared/api/ai-copilot'
import {
  findEventFormGrounding,
  type EventFormGroundingCheck,
  type EventFormGroundingInput,
  type EventFormGroundingResponse,
} from '@/shared/api/event-form-grounding'

const DOC_KIND_LABEL: Record<string, string> = {
  EVENT_SECTION: '사건 기록',
  TREATY_TERM: '조약 조항',
  LAW_ARTICLE: '법 조문',
  CITATION_QUOTE: '사료 인용',
  OBSERVATION_METRIC: '수치',
}

const CHECK_KIND_LABEL: Record<EventFormGroundingCheck['kind'], string> = {
  date: '시기',
  person: '인물',
  country: '참여국',
}

/** 등록 AI 초안 → 근거 찾기 입력. 미등록 인물도 확인 대상이다(오히려 가장 확인이 필요하다) */
export function groundingInputFromDraft(
  draft: Pick<
    EventFormAssistResponse,
    'title' | 'startDate' | 'persons' | 'participants' | 'domain'
  > & { unmatchedPersons?: Array<{ name: string }> },
): EventFormGroundingInput | null {
  const title = draft.title?.trim()
  if (!title) return null
  return {
    title,
    startDate: draft.startDate ?? null,
    domain: draft.domain ?? null,
    personNames: [
      ...(draft.persons ?? []).map((person) => person.name),
      ...(draft.unmatchedPersons ?? []).map((person) => person.name),
    ],
    countryNames: (draft.participants ?? []).map((participant) => participant.name),
  }
}

export interface EventFormGroundingStripProps {
  input: EventFormGroundingInput
  onDismiss: () => void
}

export function EventFormGroundingStrip({ input, onDismiss }: EventFormGroundingStripProps) {
  const [result, setResult] = useState<EventFormGroundingResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    setFailed(false)
    findEventFormGrounding(input)
      .then((response) => {
        if (!cancelled) setResult(response)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [input])

  const { supported, unsupported } = useMemo(() => {
    const checks = result?.checks ?? []
    return {
      supported: checks.filter((check) => check.refKeys.length > 0),
      unsupported: checks.filter((check) => check.refKeys.length === 0),
    }
  }, [result])

  // 근거 찾기가 실패하면 띠를 세우지 않는다 — 초안 자체는 이미 반영됐다
  if (failed) return null

  return (
    <Region role="note" aria-label="AI 초안 근거" aria-busy={!result}>
      <Head>
        <FiBookOpen aria-hidden />
        <LeadLabel>아카이브 근거</LeadLabel>
        <HeadHint>
          {!result
            ? '초안의 시기·인물·참여국을 아카이브에서 찾는 중…'
            : result.refs.length === 0
              ? '아카이브에 관련 기록이 없습니다 — 초안을 직접 확인해 주세요'
              : `관련 기록 ${result.refs.length}건 · 확인됨 ${supported.length} · 확인 필요 ${unsupported.length}`}
        </HeadHint>
        <DismissBtn type="button" onClick={onDismiss} aria-label="근거 띠 닫기" title="닫기">
          <FiX size={13} />
        </DismissBtn>
      </Head>

      {result && result.checks.length > 0 && (
        <Checks>
          {supported.map((check) => (
            <CheckChip key={`${check.kind}:${check.label}`} $tone="ok" title={`근거 ${check.refKeys.join(', ')}`}>
              <CheckKind>{CHECK_KIND_LABEL[check.kind]}</CheckKind>
              {check.label}
              <RefKeys>{check.refKeys.join('·')}</RefKeys>
            </CheckChip>
          ))}
          {unsupported.map((check) => (
            <CheckChip
              key={`${check.kind}:${check.label}`}
              $tone="missing"
              title="아카이브에서 이 항목이 나오는 기록을 찾지 못했습니다 — 직접 확인해 주세요"
            >
              <CheckKind>{CHECK_KIND_LABEL[check.kind]}</CheckKind>
              {check.label}
              <RefKeys>확인 필요</RefKeys>
            </CheckChip>
          ))}
        </Checks>
      )}

      {result && result.refs.length > 0 && (
        <>
          <ToggleBtn type="button" onClick={() => setExpanded((open) => !open)} aria-expanded={expanded}>
            {expanded ? <FiChevronUp size={12} aria-hidden /> : <FiChevronDown size={12} aria-hidden />}
            {expanded ? '근거 접기' : `근거 ${result.refs.length}건 보기`}
          </ToggleBtn>
          {expanded && (
            <RefList>
              {result.refs.map((ref) => (
                <li key={ref.refKey}>
                  <RefHead>
                    <RefKey>{ref.refKey}</RefKey>
                    <strong>{ref.title}</strong>
                    {ref.locator && <RefMeta>· {ref.locator}</RefMeta>}
                    <RefMeta>· {DOC_KIND_LABEL[ref.docKind] ?? ref.docKind}</RefMeta>
                    {ref.yearLabel && <RefMeta>· {ref.yearLabel}</RefMeta>}
                  </RefHead>
                  <RefSnippet>{ref.snippet}</RefSnippet>
                </li>
              ))}
            </RefList>
          )}
        </>
      )}
    </Region>
  )
}

const accent = css`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a5b4fc' : '#4f46e5')};
`

const Region = styled.div`
  margin-bottom: 14px;
  padding: 4px 0 4px 10px;
  border-left: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#818cf8' : '#6366f1')};
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
`

const Head = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;

  > svg {
    ${accent}
  }
`

const LeadLabel = styled.strong`
  font-weight: 650;
  ${accent}
`

const HeadHint = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
`

const DismissBtn = styled.button`
  margin-left: auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Checks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const CheckChip = styled.span<{ $tone: 'ok' | 'missing' }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px ${({ $tone }) => ($tone === 'ok' ? 'solid' : 'dashed')}
    ${({ $tone, theme }) =>
      $tone === 'ok'
        ? theme.mode === 'dark'
          ? 'rgba(129, 140, 248, 0.45)'
          : 'rgba(79, 70, 229, 0.3)'
        : theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.5)'
          : 'rgba(217, 119, 6, 0.45)'};
`

const CheckKind = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11px;
`

const RefKeys = styled.span`
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ToggleBtn = styled.button`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  ${accent}
`

const RefList = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const RefHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px;
  color: ${({ theme }) => theme.colors.text.primary};

  strong {
    font-weight: 600;
  }
`

const RefKey = styled.span`
  font-size: 11px;
  font-weight: 700;
  ${accent}
`

const RefMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RefSnippet = styled.p`
  margin: 2px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`
