/**
 * 사건 등록 AI 초안의 근거 — 요약 줄과 칸 옆 근거 줄.
 *
 * 등록 AI는 시기·인물·참여국을 모델 지식으로 채워, 무엇이 맞는지 확인할 단서가 없었다(상세의 서술 AI는
 * 아카이브 근거를 붙인다). 초안이 나오면 같은 아카이브에서 근거를 찾아 **항목마다 근거가 있는지** 보여 주고,
 * 근거가 없는 항목은 '확인 필요'로 남긴다. 저장에는 관여하지 않는 읽기 전용 띠다.
 *
 * 근거는 한 번 찾아(useEventFormGrounding) 각 칸 옆(기간·참여국·참여 인물)에 그 칸의 항목만 붙이고,
 * 맨 위 요약 줄(AiDraftReviewBar)은 '근거 확인 필요 n'과 전체 기록만 갖는다. 카드 없이 왼쪽 선 하나.
 */
import { useEffect, useMemo, useState } from 'react'

import { FiBookOpen, FiCheck, FiChevronDown, FiChevronUp, FiRotateCcw, FiX } from 'react-icons/fi'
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
  PERSON_RECORD: '인물 기록',
  POLITY_RECORD: '국가 기록',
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

export interface EventFormGrounding {
  result: EventFormGroundingResponse | null
  loading: boolean
  /** 근거 찾기 실패 — 근거 표시는 모두 숨긴다(초안 자체는 이미 반영됐다) */
  failed: boolean
}

/** 마지막 AI 초안의 근거를 한 번 찾는다 — 기간·참여국·인물 칸과 맨 위 요약 줄이 이 결과를 나눠 쓴다 */
export function useEventFormGrounding(input: EventFormGroundingInput | null): EventFormGrounding {
  const [state, setState] = useState<EventFormGrounding>({ result: null, loading: false, failed: false })

  useEffect(() => {
    if (!input) {
      setState({ result: null, loading: false, failed: false })
      return
    }
    let cancelled = false
    setState({ result: null, loading: true, failed: false })
    findEventFormGrounding(input)
      .then((response) => {
        if (!cancelled) setState({ result: response, loading: false, failed: false })
      })
      .catch(() => {
        if (!cancelled) setState({ result: null, loading: false, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [input])

  return state
}

const sameName = (left: string, right: string) =>
  left.replace(/\s+/g, '') === right.replace(/\s+/g, '')

/** 이름 → 근거 번호(없으면 빈 배열). 근거 결과가 없으면 undefined */
export function personGroundingOf(
  grounding: EventFormGrounding,
  name: string,
): string[] | undefined {
  const check = grounding.result?.checks.find(
    (item) => item.kind === 'person' && sameName(item.label, name),
  )
  return check?.refKeys
}

export interface EventFormGroundingChecksProps {
  grounding: EventFormGrounding
  kinds: ReadonlyArray<EventFormGroundingCheck['kind']>
  /** 다른 자리(미등록 후보 칩)에서 이미 근거를 보여 주는 이름 — 두 번 나오지 않게 뺀다 */
  excludeLabels?: ReadonlyArray<string>
}

/**
 * 한 칸(기간·참여국·인물) 옆에 붙는 근거 줄 — 그 칸의 항목만, 근거가 있으면 번호, 없으면 '확인 필요'.
 * '근거 보기'는 이 줄이 가리키는 기록만 펼친다.
 */
export function EventFormGroundingChecks({ grounding, kinds, excludeLabels = [] }: EventFormGroundingChecksProps) {
  const [expanded, setExpanded] = useState(false)
  const checks = useMemo(
    () =>
      (grounding.result?.checks ?? []).filter(
        (check) =>
          kinds.includes(check.kind) && !excludeLabels.some((label) => sameName(label, check.label)),
      ),
    [grounding.result, kinds, excludeLabels],
  )
  if (grounding.failed || grounding.loading || checks.length === 0) return null

  const refKeys = new Set(checks.flatMap((check) => check.refKeys))
  const refs = (grounding.result?.refs ?? []).filter((ref) => refKeys.has(ref.refKey))

  return (
    <ChecksLine role="note" aria-label={`${kinds.map((kind) => CHECK_KIND_LABEL[kind]).join('·')} 근거`}>
      <ChecksLead>
        <FiBookOpen aria-hidden size={12} />
        근거
      </ChecksLead>
      {checks.map((check) => (
        <CheckChip
          key={`${check.kind}:${check.label}`}
          $tone={check.refKeys.length > 0 ? 'ok' : 'missing'}
          title={
            check.refKeys.length > 0
              ? `아카이브 기록 ${check.refKeys.join(', ')}에 나옵니다`
              : '아카이브에서 이 항목이 나오는 기록을 찾지 못했습니다 — 직접 확인해 주세요'
          }
        >
          {kinds.length > 1 && <CheckKind>{CHECK_KIND_LABEL[check.kind]}</CheckKind>}
          {check.label}
          <RefKeys>{check.refKeys.length > 0 ? check.refKeys.join('·') : '확인 필요'}</RefKeys>
        </CheckChip>
      ))}
      {refs.length > 0 && (
        <ToggleBtn type="button" onClick={() => setExpanded((open) => !open)} aria-expanded={expanded}>
          {expanded ? <FiChevronUp size={12} aria-hidden /> : <FiChevronDown size={12} aria-hidden />}
          {expanded ? '근거 접기' : `근거 ${refs.length}건 보기`}
        </ToggleBtn>
      )}
      {expanded && <GroundingRefList refs={refs} />}
    </ChecksLine>
  )
}

function GroundingRefList({ refs }: { refs: EventFormGroundingResponse['refs'] }) {
  return (
    <RefList>
      {refs.map((ref) => (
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
  )
}

export interface AiDraftReviewItem {
  key: string
  label: string
  count: number
  /** 그 칸으로 데려간다 — 위저드면 단계를 바꾼 뒤 스크롤 */
  onJump: () => void
}

export interface AiDraftReviewBarProps {
  /** '13개 항목 반영 · …' — 없으면(되돌리기 후 등) 확인할 것만 */
  summaryNote: string | null
  onUndo?: () => void
  onDismiss: () => void
  grounding: EventFormGrounding
  /** 각 칸 옆에서 마저 할 일 — 미등록 인물·참여국·조직 */
  items: ReadonlyArray<AiDraftReviewItem>
}

/**
 * 등록 모달 맨 위의 AI 초안 요약 한 줄 — 반영 결과, 되돌리기, 확인할 것(누르면 그 칸으로), 근거 전체.
 * 예전엔 반영·미등록 인물·근거·미등록 참여국 띠가 3~4개 쌓여 양식을 화면 밖으로 밀었다.
 * 미등록 후보와 근거는 이제 각 칸(기간·참여국·참여 인물) 옆에 있다.
 */
export function AiDraftReviewBar({ summaryNote, onUndo, onDismiss, grounding, items }: AiDraftReviewBarProps) {
  const [expanded, setExpanded] = useState(false)
  const pending = items.filter((item) => item.count > 0)
  const checks = grounding.result?.checks ?? []
  const unsupported = checks.filter((check) => check.refKeys.length === 0)
  const refs = grounding.result?.refs ?? []
  if (!summaryNote && pending.length === 0 && !grounding.loading && unsupported.length === 0 && refs.length === 0) {
    return null
  }

  return (
    <ReviewBar role="status" aria-label="AI 초안 확인">
      <ReviewLine>
        <ReviewLead>
          <FiCheck size={13} aria-hidden />
          AI 초안 반영됨
        </ReviewLead>
        {summaryNote && <ReviewNote>{summaryNote}</ReviewNote>}
        {(pending.length > 0 || unsupported.length > 0) && <ReviewDivider aria-hidden />}
        {pending.map((item) => (
          <ReviewJump key={item.key} type="button" onClick={item.onJump} title={`${item.label} 칸으로 가기`}>
            {item.label} <b>{item.count}</b>
          </ReviewJump>
        ))}
        {grounding.loading ? (
          <ReviewNote>근거 찾는 중…</ReviewNote>
        ) : (
          !grounding.failed &&
          checks.length > 0 && (
            <ReviewJump
              type="button"
              $tone={unsupported.length > 0 ? 'missing' : undefined}
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
              title="초안의 시기·인물·참여국이 아카이브 기록에 나오는지"
            >
              {unsupported.length > 0 ? (
                <>
                  근거 확인 필요 <b>{unsupported.length}</b>
                </>
              ) : (
                <>근거 모두 확인됨</>
              )}
              {expanded ? <FiChevronUp size={12} aria-hidden /> : <FiChevronDown size={12} aria-hidden />}
            </ReviewJump>
          )
        )}
        <ReviewActions>
          {onUndo && (
            <ReviewUndoBtn type="button" onClick={onUndo}>
              <FiRotateCcw size={11.5} aria-hidden />
              이전 값으로 되돌리기
            </ReviewUndoBtn>
          )}
          <DismissBtn type="button" onClick={onDismiss} aria-label="AI 초안 안내 닫기" title="닫기">
            <FiX size={13} />
          </DismissBtn>
        </ReviewActions>
      </ReviewLine>
      {expanded && (
        <ReviewDetail>
          {unsupported.length > 0 && (
            <ReviewNote>
              아카이브에 근거가 없는 항목 — {unsupported.map((check) => `${CHECK_KIND_LABEL[check.kind]} ${check.label}`).join(', ')}
            </ReviewNote>
          )}
          {refs.length > 0 ? (
            <GroundingRefList refs={refs} />
          ) : (
            <ReviewNote>아카이브에 관련 기록이 없습니다 — 초안을 직접 확인해 주세요</ReviewNote>
          )}
        </ReviewDetail>
      )}
    </ReviewBar>
  )
}

const accent = css`
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a5b4fc' : '#4f46e5')};
`





const DismissBtn = styled.button`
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
  flex-basis: 100%;
  margin: 4px 0 0;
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

/* 칸 옆 근거 줄 — 라벨 + 칩 + 펼치기, 넘치면 줄바꿈 */
const ChecksLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
`

const ChecksLead = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 650;
  ${accent}
`

const ReviewBar = styled.div`
  margin-bottom: 14px;
  padding: 2px 0 2px 10px;
  border-left: 2px solid ${({ theme }) => (theme.mode === 'dark' ? '#34d399' : '#059669')};
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
`

const ReviewLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  min-height: 28px;
`

const ReviewLead = styled.strong`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 650;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#34d399' : '#047857')};
`

const ReviewNote = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;
  line-height: 1.5;
`

const ReviewDivider = styled.span`
  width: 1px;
  height: 12px;
  background: ${({ theme }) => theme.colors.border.medium};
`

const ReviewJump = styled.button<{ $tone?: 'missing' }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px ${({ $tone }) => ($tone === 'missing' ? 'dashed' : 'solid')}
    ${({ $tone, theme }) =>
      $tone === 'missing'
        ? theme.mode === 'dark'
          ? 'rgba(251, 191, 36, 0.5)'
          : 'rgba(217, 119, 6, 0.45)'
        : theme.mode === 'dark'
          ? 'rgba(129, 140, 248, 0.45)'
          : 'rgba(79, 70, 229, 0.3)'};
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.primary};
  cursor: pointer;

  b {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)')};
  }
`

const ReviewActions = styled.span`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
`

const ReviewUndoBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 4px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ReviewDetail = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 880px;
`
