import React, { useState } from 'react'

import {
  FiArrowDown,
  FiCheck,
  FiClock,
  FiCornerDownLeft,
  FiFileText,
  FiLock,
  FiRefreshCw,
  FiSearch,
  FiUpload,
  FiX,
} from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  DIGIT_DISPLAY,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type {
  CountryLawQaResponse,
  LawBatchDraftItem,
  LawBatchParseResponse,
} from '@/shared/api/ai-copilot'
import type { createLaw, LawRow, LawTypeRow } from '@/shared/api/election'
import { AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { TOAST_DURATION, notify } from '@/shared/ui/toast'

export type CountryLawAiMode = 'qa' | 'batch'

interface CountryLawAiPanelProps {
  mode: CountryLawAiMode
  countryId?: string
  historicalCountryId?: string
  existingLaws: ReadonlyArray<LawRow>
  lawTypes: ReadonlyArray<LawTypeRow>
  historicalCountryOptions: ReadonlyArray<{ id: string; name: string }>
  onFocusLawRow: (lawId: string) => void
  onBatchCommitLaws: (
    bodies: Array<Parameters<typeof createLaw>[0]>,
  ) => Promise<void>
  onClose: () => void
}

const SAMPLE_STATUTE_TEXT = `# 바이마르 공화국 헌법 주요 조항 발췌 (1919년 8월 11일 제정·시행)

바이마르 국민제헌의회는 1919년 7월 31일 본회의에서 찬성 262표, 반대 75표로 본 헌법을 의결하고, 제국대통령 프리드리히 에베르트가 서명·공포한다.

제1장 국가와 권력 구조
제1조(국체와 국민주권) ① 독일국은 공화국이다. 국가 권력은 국민으로부터 나온다.
제22조(비례대표 선거 원칙) 의회의 의원은 만 20세 이상의 남녀에 의한 보편·평등·직접·비밀 선거로 비례대표 원칙에 따라 선출한다.
제48조(대통령 국가긴급권) ② 공공의 안녕과 질서가 중대하게 침해되거나 위협받을 때 대통령은 공공 질서 회복에 필요한 조치를 취할 수 있으며 기본권 일부를 일시 정지할 수 있다.`

function renderAnswerWithLawChips(
  text: string,
  onClickRef: (refKey: string) => void,
): React.ReactNode {
  const lines = text.split('\n')
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim()
    if (!trimmed) {
      return <div key={`sp-${lineIdx}`} style={{ height: 6 }} />
    }
    const headingMatch = /^#{1,4}\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      return (
        <AnswerSubHead key={`hd-${lineIdx}`}>
          {headingMatch[1].replace(/\*\*/g, '')}
        </AnswerSubHead>
      )
    }
    const cleanLine = trimmed.replace(/^[-•*]\s+/, '')
    const isBullet = /^[-•*]\s+/.test(trimmed)
    const segments = cleanLine.split(/(\[L\d+\]|\*\*[^*]+\*\*)/g)

    const rendered = segments.map((seg, segIdx) => {
      const refMatch = /^\[(L\d+)\]$/.exec(seg)
      if (refMatch) {
        const refKey = refMatch[1]
        return (
          <InlineLawChip
            key={`${lineIdx}-${segIdx}`}
            type="button"
            onClick={() => onClickRef(refKey)}
            title={`${refKey} 근거 법령 위치로 이동`}
          >
            {refKey}
          </InlineLawChip>
        )
      }
      if (seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={`${lineIdx}-${segIdx}`}>{seg.slice(2, -2)}</strong>
      }
      return <React.Fragment key={`${lineIdx}-${segIdx}`}>{seg}</React.Fragment>
    })

    return (
      <AnswerLine key={`ln-${lineIdx}`} $bullet={isBullet}>
        {rendered}
      </AnswerLine>
    )
  })
}

export function CountryLawAiPanel({
  mode,
  countryId,
  historicalCountryId,
  existingLaws,
  lawTypes,
  historicalCountryOptions,
  onFocusLawRow,
  onBatchCommitLaws,
  onClose,
}: CountryLawAiPanelProps) {
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )

  // --- Mode 1: 법령 근거 질의 상태 ---
  const [questionInput, setQuestionInput] = useState('')
  const [useYearFilter, setUseYearFilter] = useState(false)
  const [effectiveYearText, setEffectiveYearText] = useState('1933')
  const [qaLoading, setQaLoading] = useState(false)
  const [qaResult, setQaResult] = useState<CountryLawQaResponse | null>(null)
  const [activeRefKey, setActiveRefKey] = useState<string | null>(null)

  // --- Mode 2: 조문 원문 일괄 등록 상태 ---
  const [batchRawText, setBatchRawText] = useState('')
  const [localOnlyMode, setLocalOnlyMode] = useState(false)
  const [parseLoading, setParseLoading] = useState(false)
  const [commitLoading, setCommitLoading] = useState(false)
  const [batchResult, setBatchResult] =
    useState<LawBatchParseResponse | null>(null)
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({})

  const handleModelChange = (next: string) => {
    setSelectedModel(next)
    savePreferredAiModel(next)
  }

  const quickQuestions = React.useMemo(() => {
    const sampleName = existingLaws[0]?.name
    return [
      sampleName
        ? `${sampleName}의 핵심 조문과 제정 배경, 헌정 체제상 의미를 정리해줘`
        : '등록된 주요 헌법·법령의 통치구조와 핵심 규율 내용을 비교해줘',
      '대통령·행정부의 권한이나 비상조치와 관련된 법령·조문이 있는지 알려줘',
      '제정 이후 폐지되었거나 체제 전환의 계기가 된 법령들을 시기순으로 설명해줘',
    ]
  }, [existingLaws])

  const executeLawQa = async (overrideQuestion?: string) => {
    const targetQ = (overrideQuestion ?? questionInput).trim()
    if (!targetQ || qaLoading) return
    if (overrideQuestion) setQuestionInput(overrideQuestion)
    setQaLoading(true)
    try {
      const parsedYear =
        useYearFilter && Number.isFinite(Number(effectiveYearText))
          ? Number.parseInt(effectiveYearText, 10)
          : null
      const { queryCountryLawQa } = await import('@/shared/api/ai-copilot')
      const res = await queryCountryLawQa({
        question: targetQ,
        countryId: countryId ?? null,
        historicalCountryId: historicalCountryId ?? null,
        effectiveYear: parsedYear,
        preferredModel: selectedModel,
      })
      setQaResult(res)
      setActiveRefKey(null)
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '법령 질의 처리 중 오류가 발생했습니다.',
      )
    } finally {
      setQaLoading(false)
    }
  }

  const handleClickRef = (refKey: string) => {
    setActiveRefKey(refKey)
    const target = qaResult?.referencedLaws.find(
      (item) => item.refKey === refKey,
    )
    if (target) {
      onFocusLawRow(target.lawId)
    }
  }

  const handleFileLoad = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setBatchRawText(String(reader.result ?? ''))
      notify.success(`${file.name} 원문을 불러왔습니다.`)
    }
    reader.readAsText(file, 'utf-8')
    ev.target.value = ''
  }

  const executeBatchParse = async () => {
    if (!batchRawText.trim() || parseLoading) return
    setParseLoading(true)
    try {
      const { parseStatuteBatch } = await import('@/shared/api/ai-copilot')
      const res = await parseStatuteBatch({
        rawText: batchRawText,
        countryId: countryId ?? null,
        historicalCountryId: historicalCountryId ?? null,
        availableLawTypes: lawTypes.map((lt) => ({ id: lt.id, name: lt.name })),
        availableHistoricalCountries: historicalCountryOptions.map((hc) => ({
          id: hc.id,
          name: hc.name,
        })),
        forceLocalOnly: localOnlyMode,
        preferredModel: selectedModel,
      })
      setBatchResult(res)
      const nextChecked: Record<string, boolean> = {}
      for (const item of res.items) {
        nextChecked[item.tempId] = true
      }
      setCheckedIds(nextChecked)
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '조문 원문 분석 중 오류가 발생했습니다.',
      )
    } finally {
      setParseLoading(false)
    }
  }

  const toggleItemChecked = (tempId: string) => {
    setCheckedIds((prev) => ({ ...prev, [tempId]: !prev[tempId] }))
  }

  const selectedDraftItems: LawBatchDraftItem[] = React.useMemo(() => {
    if (!batchResult) return []
    return batchResult.items.filter((item) => checkedIds[item.tempId])
  }, [batchResult, checkedIds])

  const allBatchChecked = React.useMemo(() => {
    if (!batchResult || batchResult.items.length === 0) return false
    return batchResult.items.every((item) => Boolean(checkedIds[item.tempId]))
  }, [batchResult, checkedIds])

  const toggleAllBatchItems = () => {
    if (!batchResult) return
    const nextVal = !allBatchChecked
    const nextMap: Record<string, boolean> = {}
    for (const item of batchResult.items) {
      nextMap[item.tempId] = nextVal
    }
    setCheckedIds(nextMap)
  }

  const handleCommitSelected = async () => {
    if (selectedDraftItems.length === 0 || commitLoading) return
    setCommitLoading(true)
    try {
      const payloads: Array<Parameters<typeof createLaw>[0]> =
        selectedDraftItems.map((item) => ({
          name: item.name,
          summary: item.summary || null,
          articleNumber: item.articleNumber,
          paragraphNumber: item.paragraphNumber,
          startDate: item.startDate,
          endDate: item.endDate,
          note: item.note,
          lawTypeId: item.matchedLawTypeId,
          countryId: historicalCountryId ? null : (countryId ?? null),
          historicalCountryId:
            historicalCountryId ?? item.matchedHistoricalCountryId ?? null,
        }))
      await onBatchCommitLaws(payloads)
      void import('@/shared/api/ai-copilot')
        .then((mod) => mod.syncAiVectors(false))
        .catch(() => {})
      notify.success(
        `선택한 조문 ${payloads.length}건을 법령 원장에 일괄 등록했습니다.`,
      )
      setBatchResult(null)
      setBatchRawText('')
      onClose()
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '일괄 등록 중 오류가 발생했습니다.',
      )
    } finally {
      setCommitLoading(false)
    }
  }

  const isBusy = qaLoading || parseLoading || commitLoading

  return (
    <FlushSection
      role="region"
      aria-label={
        mode === 'qa' ? '국가 법령 근거 질의' : '법령 원문 다중 조문 등록'
      }
    >
      <TopProgressLine $busy={isBusy} aria-hidden="true" />

      <SectionHeaderRow>
        <HeaderLeftInline>
          <AccentIcon aria-hidden="true">
            {isBusy ? (
              <SpinIcon size={13} />
            ) : mode === 'qa' ? (
              <FiSearch size={13.5} />
            ) : (
              <FiFileText size={13.5} />
            )}
          </AccentIcon>
          <HeaderTitle>
            {mode === 'qa'
              ? '등록 법령 · 조문 근거 질의'
              : '법령 원문 조·항 분리 및 일괄 등록'}
          </HeaderTitle>
          <HeaderSub>
            {mode === 'qa'
              ? `등록 법령 ${existingLaws.length}건 기준 답변 · 각주(L1·L2) 클릭 시 원장 이동`
              : '여러 조문(제1조, 제2조…) 원문을 조·항 단위로 분리해 한 번에 등록합니다.'}
          </HeaderSub>
        </HeaderLeftInline>

        <HeaderRight>
          <AiModelSelectDropdown
            ariaLabel="법령 분석 모델 선택"
            value={selectedModel}
            disabled={isBusy}
            onChange={handleModelChange}
          />
          <CloseBtn
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="패널 닫기"
          >
            <FiX size={15} />
          </CloseBtn>
        </HeaderRight>
      </SectionHeaderRow>

      {mode === 'qa' ? (
        <QaBody>
          <QuickLinksRow>
            <QuickLabel>예시 질문</QuickLabel>
            {quickQuestions.map((qText) => (
              <TextLinkBtn
                key={qText}
                type="button"
                disabled={qaLoading}
                onClick={() => {
                  void executeLawQa(qText)
                }}
              >
                {qText}
              </TextLinkBtn>
            ))}
          </QuickLinksRow>

          <QueryInputBar>
            <QueryInput
              value={questionInput}
              disabled={qaLoading}
              onChange={(ev) => setQuestionInput(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey) {
                  ev.preventDefault()
                  void executeLawQa()
                }
              }}
              placeholder="궁금한 조문 내용(예: 제48조 긴급권), 제정 배경, 시기별 법제 변화를 질문하세요..."
            />

            <YearFilterGroup>
              <YearToggleBtn
                type="button"
                $active={useYearFilter}
                onClick={() => setUseYearFilter((prev) => !prev)}
                title="특정 연도 시점에 시행 중이던 유효 법령만 추려서 검색합니다"
              >
                <FiClock size={12} />
                <span>{useYearFilter ? '시행 연도 제한' : '시행 연도 지정'}</span>
              </YearToggleBtn>
              {useYearFilter && (
                <YearNumberInput
                  type="text"
                  inputMode="numeric"
                  value={effectiveYearText}
                  onChange={(ev) =>
                    setEffectiveYearText(ev.target.value.replace(/[^\d-]/g, ''))
                  }
                  aria-label="시행 기준 연도"
                  placeholder="1933"
                />
              )}
            </YearFilterGroup>

            <PrimaryBtn
              type="button"
              disabled={qaLoading || !questionInput.trim()}
              onClick={() => {
                void executeLawQa()
              }}
            >
              {qaLoading ? (
                <>
                  <SpinIcon size={12.5} />
                  <span>조문 대조 중…</span>
                </>
              ) : (
                <>
                  <span>질의</span>
                  <FiCornerDownLeft size={12} />
                </>
              )}
            </PrimaryBtn>
          </QueryInputBar>

          {qaResult && (
            <QaResultLedgerSplit>
              <AnswerFlushCol>
                <ResultMetaRow>
                  <span>
                    검토 대상 {qaResult.totalCandidateCount}건 중 근거 조문{' '}
                    <b>{qaResult.referencedLaws.length}건</b> 인용
                  </span>
                  <span>·</span>
                  <span>{(qaResult.latencyMs / 1000).toFixed(1)}초</span>
                  {qaResult.effectiveYearApplied != null && (
                    <>
                      <span>·</span>
                      <MetaHighlight>
                        {qaResult.effectiveYearApplied}년 시행 유효 법령 기준
                      </MetaHighlight>
                    </>
                  )}
                </ResultMetaRow>
                <AnswerContent>
                  {renderAnswerWithLawChips(qaResult.answer, handleClickRef)}
                </AnswerContent>
              </AnswerFlushCol>

              <RefListFlushCol>
                <RefPaneTitle>
                  참조된 법령 · 조문 ({qaResult.referencedLaws.length})
                </RefPaneTitle>
                {qaResult.referencedLaws.map((ref) => (
                  <RefLawLedgerRow
                    key={ref.lawId}
                    type="button"
                    $active={activeRefKey === ref.refKey}
                    onClick={() => {
                      setActiveRefKey(ref.refKey)
                      onFocusLawRow(ref.lawId)
                    }}
                  >
                    <RefTopLine>
                      <RefKeyText>{ref.refKey}</RefKeyText>
                      <RefLawTitle>{ref.name}</RefLawTitle>
                      {ref.clauseLabel && (
                        <RefClauseText>{ref.clauseLabel}</RefClauseText>
                      )}
                    </RefTopLine>
                    <RefMetaLine>
                      {[
                        ref.lawTypeName,
                        ref.historicalCountryName,
                        ref.dateLabel,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '분류·일자 미기재'}
                      <JumpHint>
                        원장 보기 <FiArrowDown size={10.5} />
                      </JumpHint>
                    </RefMetaLine>
                    <RefSnippet>{ref.summarySnippet}</RefSnippet>
                  </RefLawLedgerRow>
                ))}
              </RefListFlushCol>
            </QaResultLedgerSplit>
          )}
        </QaBody>
      ) : (
        <BatchBody>
          <BatchTopToolbar>
            <QuickLinksRow>
              <TextLinkBtn
                type="button"
                disabled={parseLoading || commitLoading}
                onClick={() => setBatchRawText(SAMPLE_STATUTE_TEXT)}
              >
                예시 원문 불러오기 (바이마르 헌법 제1·22·48조)
              </TextLinkBtn>
              <DotSep aria-hidden="true">·</DotSep>
              <FileUploadLink>
                <FiUpload size={11.5} />
                <span>원문 파일 열기 (.txt · .md)</span>
                <input
                  type="file"
                  accept=".txt,.md"
                  onChange={handleFileLoad}
                  hidden
                />
              </FileUploadLink>
              {batchRawText.trim().length > 0 && (
                <>
                  <DotSep aria-hidden="true">·</DotSep>
                  <TextLinkBtn
                    type="button"
                    disabled={parseLoading || commitLoading}
                    onClick={() => setBatchRawText('')}
                  >
                    비우기
                  </TextLinkBtn>
                </>
              )}
            </QuickLinksRow>

            <SecuritySwitchLabel $checked={localOnlyMode}>
              <HiddenCheckInput
                type="checkbox"
                checked={localOnlyMode}
                disabled={parseLoading || commitLoading}
                onChange={(ev) => setLocalOnlyMode(ev.target.checked)}
              />
              <SwitchTrackMini $checked={localOnlyMode} aria-hidden="true">
                <SwitchThumbMini $checked={localOnlyMode} />
              </SwitchTrackMini>
              <FiLock size={11.5} />
              <span>내부 파서로만 분리</span>
            </SecuritySwitchLabel>
          </BatchTopToolbar>

          <BatchLedgerSplit $hasResult={Boolean(batchResult)}>
            <RawEditorCol>
              <StatuteTextarea
                rows={batchResult ? 7 : 5}
                value={batchRawText}
                disabled={parseLoading || commitLoading}
                onChange={(ev) => setBatchRawText(ev.target.value)}
                onKeyDown={(ev) => {
                  if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
                    ev.preventDefault()
                    void executeBatchParse()
                  }
                }}
                placeholder={`# 법령 제목 (제정 연월일)\n제1조(목적) 조문 본문...\n제2조(권한) 조문 본문...\n\n위와 같이 여러 조문이 담긴 원문을 붙여넣고 [조문 분리 · 초안 생성]을 누르세요 (⌘+Enter).`}
              />
              <EditorActionRow>
                <CharCountText>
                  {batchRawText.length.toLocaleString()}자 입력됨 · ⌘+Enter 실행
                </CharCountText>
                <PrimaryBtn
                  type="button"
                  disabled={parseLoading || !batchRawText.trim()}
                  onClick={() => {
                    void executeBatchParse()
                  }}
                >
                  {parseLoading ? (
                    <>
                      <SpinIcon size={12.5} />
                      <span>조문 분리 중…</span>
                    </>
                  ) : (
                    <>
                      <span>조문 분리 · 초안 생성</span>
                      <FiCornerDownLeft size={11.5} />
                    </>
                  )}
                </PrimaryBtn>
              </EditorActionRow>
            </RawEditorCol>

            {batchResult && (
              <ParsedResultFlushCol>
                <SecurityNoticeLine
                  $secret={batchResult.externalCallBlocked}
                  $hasPii={batchResult.piiRedactedCount > 0}
                >
                  <FiLock size={12} />
                  <span>
                    {batchResult.externalCallBlocked
                      ? '비공개·내부 전용 설정에 따라 외부 전송 없이 내부 조문 파서로 분리했습니다.'
                      : batchResult.piiRedactedCount > 0
                        ? `개인식별정보 ${batchResult.piiRedactedCount}건 가명 마스킹 후 조문 ${batchResult.items.length}건을 추출했습니다.`
                        : `총 ${batchResult.items.length}개 조문 레코드를 분리했습니다.`}
                  </span>
                </SecurityNoticeLine>

                <DraftClauseTable>
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          aria-label="전체 조문 선택"
                          checked={allBatchChecked}
                          onChange={toggleAllBatchItems}
                        />
                      </th>
                      <th style={{ width: 140 }}>법령명 · 분류</th>
                      <th style={{ width: 88 }}>조 · 항</th>
                      <th style={{ width: 92 }}>시행일</th>
                      <th>추출된 조문 요약</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchResult.items.map((item) => {
                      const isChecked = Boolean(checkedIds[item.tempId])
                      const clauseStr =
                        item.articleNumber != null
                          ? `제${item.articleNumber}조${item.paragraphNumber != null ? ` 제${item.paragraphNumber}항` : ''}`
                          : '전문·총칙'
                      return (
                        <tr
                          key={item.tempId}
                          data-unchecked={!isChecked || undefined}
                        >
                          <td>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleItemChecked(item.tempId)}
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 650 }}>{item.name}</div>
                            <SubtleMeta>
                              {item.suggestedLawTypeName ?? '법률'}
                              {item.isSecret ? ' · 비밀조항' : ''}
                            </SubtleMeta>
                          </td>
                          <td className="mono">{clauseStr}</td>
                          <td className="mono">{item.startDate ?? '-'}</td>
                          <td>{item.summary}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </DraftClauseTable>

                <CommitFooterRow>
                  <SubtleMeta>
                    선택됨 <b>{selectedDraftItems.length}</b> /{' '}
                    {batchResult.items.length}건
                  </SubtleMeta>
                  <PrimaryBtn
                    type="button"
                    disabled={commitLoading || selectedDraftItems.length === 0}
                    onClick={() => {
                      void handleCommitSelected()
                    }}
                  >
                    <FiCheck size={13} />
                    <span>
                      {commitLoading
                        ? '일괄 등록 중…'
                        : `선택 조문 ${selectedDraftItems.length}건 일괄 등록`}
                    </span>
                  </PrimaryBtn>
                </CommitFooterRow>
              </ParsedResultFlushCol>
            )}
          </BatchLedgerSplit>
        </BatchBody>
      )}
    </FlushSection>
  )
}

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`

const sweep = keyframes`
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(260%);
  }
`

const SpinIcon = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`

// Zero outer card — flat top & bottom ledger hairlines only
const FlushSection = styled.section`
  position: relative;
  width: 100%;
  margin: 4px 0 16px;
  padding: 13px 0 15px;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 11px;
`

const TopProgressLine = styled.div<{ $busy?: boolean }>`
  position: absolute;
  top: -1px;
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
  pointer-events: none;

  ${({ $busy }) =>
    $busy &&
    css`
      &::after {
        content: '';
        position: absolute;
        inset: 0;
        width: 40%;
        background: linear-gradient(
          90deg,
          transparent,
          #6366f1,
          #818cf8,
          transparent
        );
        animation: ${sweep} 1.2s ease-in-out infinite;
      }
    `}
`

const SectionHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
`

const HeaderLeftInline = styled.div`
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
`

const AccentIcon = styled.span`
  display: inline-flex;
  align-self: center;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
`

const HeaderTitle = styled.h3`
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeaderSub = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
`

const CloseBtn = styled.button`
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const QaBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const QuickLinksRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
`

const QuickLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const DotSep = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextLinkBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const QueryInputBar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

const QueryInput = styled.input`
  flex: 1 1 320px;
  height: 35px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#fafbfc'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  outline: none;

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

const YearFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const YearToggleBtn = styled.button<{ $active?: boolean }>`
  height: 35px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
`

const YearNumberInput = styled.input`
  ${DIGIT_DISPLAY}
  width: 68px;
  height: 35px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  text-align: center;
  outline: none;
`

const PrimaryBtn = styled.button`
  height: 35px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#6366f1' : '#4f46e5')};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

// Flat ledger split — vertical hairline divider instead of AnswerPane/RefLawCard boxes!
const QaResultLedgerSplit = styled.div`
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(260px, 1fr);
  gap: 18px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
    gap: 14px;
  }
`

const AnswerFlushCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 18px;
  border-right: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  @media (max-width: 960px) {
    padding-right: 0;
    padding-bottom: 12px;
    border-right: none;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

const ResultMetaRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const MetaHighlight = styled.span`
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-weight: 650;
`

const AnswerContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const AnswerSubHead = styled.h4`
  margin: 6px 0 2px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const AnswerLine = styled.p<{ $bullet?: boolean }>`
  margin: 0;
  font-size: 13px;
  line-height: 1.64;
  color: ${({ theme }) => theme.colors.text.primary};
  padding-left: ${({ $bullet }) => ($bullet ? '12px' : '0')};
  position: relative;

  ${({ $bullet, theme }) =>
    $bullet
      ? `
    &::before {
      content: '•';
      position: absolute;
      left: 0;
      color: ${ledgerAccent(theme.mode)};
      font-weight: 700;
    }
  `
      : ''}
`

const InlineLawChip = styled.button`
  ${DIGIT_DISPLAY}
  margin: 0 2px;
  padding: 0 4px;
  border: none;
  border-bottom: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: transparent;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  vertical-align: baseline;
`

const RefListFlushCol = styled.div`
  display: flex;
  flex-direction: column;
  max-height: 310px;
  overflow-y: auto;
`

const RefPaneTitle = styled.div`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: 4px;
`

const RefLawLedgerRow = styled.button<{ $active?: boolean }>`
  width: 100%;
  text-align: left;
  padding: 8px 0 8px ${({ $active }) => ($active ? '8px' : '0')};
  border: none;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  border-left: ${({ $active, theme }) =>
    $active ? `2px solid ${ledgerAccent(theme.mode)}` : 'none'};
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;

  &:hover strong,
  &:hover span:nth-child(2) {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const RefTopLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
`

const RefKeyText = styled.span`
  ${DIGIT_DISPLAY}
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 11px;
  font-weight: 700;
`

const RefLawTitle = styled.span`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const RefClauseText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RefMetaLine = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const JumpHint = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-weight: 600;
`

const RefSnippet = styled.div`
  font-size: 11.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

// ─── Batch Mode (Flat Split, Zero Nested Cards) ─────────────────────────────

const BatchBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const BatchTopToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
`

const FileUploadLink = styled.label`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

const SecuritySwitchLabel = styled.label<{ $checked?: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 550;
  color: ${({ theme, $checked }) =>
    $checked ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  cursor: pointer;
  user-select: none;
`

const HiddenCheckInput = styled.input`
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`

const SwitchTrackMini = styled.span<{ $checked: boolean }>`
  width: 28px;
  height: 16px;
  padding: 2px;
  border-radius: 999px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  background: ${({ theme, $checked }) =>
    $checked
      ? ledgerAccent(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.16)'};
  transition: background-color 0.15s ease;
`

const SwitchThumbMini = styled.span<{ $checked: boolean }>`
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ffffff;
  transform: ${({ $checked }) =>
    $checked ? 'translateX(12px)' : 'translateX(0)'};
  transition: transform 0.15s ease;
`

const BatchLedgerSplit = styled.div<{ $hasResult?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $hasResult }) =>
    $hasResult ? 'minmax(280px, 0.9fr) minmax(0, 1.35fr)' : '1fr'};
  gap: 18px;

  @media (max-width: 980px) {
    grid-template-columns: 1fr;
    gap: 14px;
  }
`

const RawEditorCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const StatuteTextarea = styled.textarea`
  display: block;
  width: 100%;
  min-height: 130px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#fafbfc'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.55;
  resize: vertical;
  outline: none;

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

const EditorActionRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const CharCountText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ParsedResultFlushCol = styled.div`
  padding-left: 18px;
  border-left: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 10px;

  @media (max-width: 980px) {
    padding-left: 0;
    padding-top: 12px;
    border-left: none;
    border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  }
`

const SecurityNoticeLine = styled.div<{ $secret?: boolean; $hasPii?: boolean }>`
  padding-left: 8px;
  border-left: 2px solid
    ${({ theme, $secret, $hasPii }) =>
      $secret
        ? '#ef4444'
        : $hasPii
          ? '#f59e0b'
          : ledgerAccent(theme.mode)};
  font-size: 12px;
  font-weight: 550;
  display: flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme, $secret, $hasPii }) =>
    $secret
      ? theme.mode === 'dark'
        ? '#fca5a5'
        : '#b91c1c'
      : $hasPii
        ? theme.mode === 'dark'
          ? '#fcd34d'
          : '#b45309'
        : theme.colors.text.secondary};
`

const DraftClauseTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;

  th {
    text-align: left;
    padding: 6px 8px;
    font-size: 11px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    white-space: nowrap;

    input[type='checkbox'] {
      accent-color: #4f46e5;
      cursor: pointer;
    }
  }

  tr[data-unchecked] td {
    opacity: 0.45;
  }

  td {
    padding: 7px 8px;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
    vertical-align: top;
    line-height: 1.45;

    input[type='checkbox'] {
      accent-color: #4f46e5;
      cursor: pointer;
    }
  }

  td.mono {
    ${DIGIT_DISPLAY}
    font-size: 11.5px;
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const SubtleMeta = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const CommitFooterRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 2px;
`
