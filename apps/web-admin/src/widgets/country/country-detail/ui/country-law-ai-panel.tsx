import React, { useState } from 'react'

import {
  FiArrowDown,
  FiCheck,
  FiClock,
  FiCornerDownLeft,
  FiCpu,
  FiFileText,
  FiLock,
  FiSearch,
  FiUpload,
  FiX,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  DIGIT_DISPLAY,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  ledgerSubtleFill,
} from '@/entities/event/ui/ledger-tokens'
import type {
  CountryLawQaResponse,
  LawBatchDraftItem,
  LawBatchParseResponse,
} from '@/shared/api/ai-copilot'
import type { createLaw, LawRow, LawTypeRow } from '@/shared/api/election'
import { AI_ASSIST_MODEL_CHOICES } from '@/shared/ui/ai-form-assist-bar'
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

  const handleModelChange = (ev: React.ChangeEvent<HTMLSelectElement>) => {
    const next = ev.target.value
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

  return (
    <PanelShell
      role="region"
      aria-label={mode === 'qa' ? '국가 법령 근거 질의' : '법령 원문 다중 조문 등록'}
    >
      <PanelHeader>
        <HeaderLeft>
          <HeaderBadge>
            {mode === 'qa' ? <FiSearch size={12.5} /> : <FiFileText size={12.5} />}
          </HeaderBadge>
          <div>
            <HeaderTitle>
              {mode === 'qa'
                ? '등록 법령 · 조문 근거 질의'
                : '법령 원문 조·항 분리 및 일괄 등록'}
            </HeaderTitle>
            <HeaderSub>
              {mode === 'qa'
                ? `이 국가에 등록된 법령 ${existingLaws.length}건을 기준으로 답변하며, 각주(L1·L2)를 누르면 아래 원장의 해당 조문으로 바로 이동합니다.`
                : '여러 조문(제1조, 제2조…)이 담긴 헌법·법령 원문을 붙여넣으면 조·항 단위로 나누어 법 분류·시행일과 함께 한 번에 등록합니다.'}
            </HeaderSub>
          </div>
        </HeaderLeft>

        <HeaderRight>
          <ModelSelectBox title="분석 모델 선택">
            <FiCpu size={11.5} />
            <select
              aria-label="법령 분석 모델 선택"
              value={selectedModel}
              onChange={handleModelChange}
            >
              {AI_ASSIST_MODEL_CHOICES.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </ModelSelectBox>
          <CloseBtn type="button" onClick={onClose} aria-label="패널 닫기">
            <FiX size={15} />
          </CloseBtn>
        </HeaderRight>
      </PanelHeader>

      {mode === 'qa' ? (
        <QaBody>
          <QuickChipRow>
            <QuickLabel>예시 질문:</QuickLabel>
            {quickQuestions.map((qText) => (
              <QuickChip
                key={qText}
                type="button"
                disabled={qaLoading}
                onClick={() => {
                  void executeLawQa(qText)
                }}
              >
                {qText}
              </QuickChip>
            ))}
          </QuickChipRow>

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
                '조문 대조 중...'
              ) : (
                <>
                  <span>질의</span>
                  <FiCornerDownLeft size={12} />
                </>
              )}
            </PrimaryBtn>
          </QueryInputBar>

          {qaResult && (
            <QaResultSplit>
              <AnswerPane>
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
              </AnswerPane>

              <RefListPane>
                <RefPaneTitle>
                  참조된 법령 · 조문 ({qaResult.referencedLaws.length})
                </RefPaneTitle>
                {qaResult.referencedLaws.map((ref) => (
                  <RefLawCard
                    key={ref.lawId}
                    type="button"
                    $active={activeRefKey === ref.refKey}
                    onClick={() => {
                      setActiveRefKey(ref.refKey)
                      onFocusLawRow(ref.lawId)
                    }}
                  >
                    <RefTopLine>
                      <RefBadge>{ref.refKey}</RefBadge>
                      <RefLawTitle>{ref.name}</RefLawTitle>
                      {ref.clauseLabel && (
                        <RefClauseTag>{ref.clauseLabel}</RefClauseTag>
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
                        아래 원장에서 보기 <FiArrowDown size={10.5} />
                      </JumpHint>
                    </RefMetaLine>
                    <RefSnippet>{ref.summarySnippet}</RefSnippet>
                  </RefLawCard>
                ))}
              </RefListPane>
            </QaResultSplit>
          )}
        </QaBody>
      ) : (
        <BatchBody>
          <BatchTopToolbar>
            <QuickChipRow>
              <QuickChip
                type="button"
                onClick={() => setBatchRawText(SAMPLE_STATUTE_TEXT)}
              >
                예시 원문 불러오기 (바이마르 헌법 제1·22·48조 발췌)
              </QuickChip>
              <FileUploadLabel>
                <FiUpload size={12} />
                <span>원문 파일 열기 (.txt · .md)</span>
                <input
                  type="file"
                  accept=".txt,.md"
                  onChange={handleFileLoad}
                  hidden
                />
              </FileUploadLabel>
            </QuickChipRow>

            <SecurityCheckLabel>
              <input
                type="checkbox"
                checked={localOnlyMode}
                onChange={(ev) => setLocalOnlyMode(ev.target.checked)}
              />
              <FiLock size={11.5} />
              <span>외부 전송 없이 내부 파서로만 분리</span>
            </SecurityCheckLabel>
          </BatchTopToolbar>

          <BatchEditorGrid $hasResult={Boolean(batchResult)}>
            <RawEditorCol>
              <StatuteTextarea
                rows={batchResult ? 7 : 5}
                value={batchRawText}
                onChange={(ev) => setBatchRawText(ev.target.value)}
                placeholder={`# 법령 제목 (제정 연월일)\n제1조(목적) 조문 본문...\n제2조(권한) 조문 본문...\n\n위와 같이 여러 조문이 담긴 원문을 붙여넣고 [조문 분리 · 초안 생성]을 누르세요.`}
              />
              <EditorActionRow>
                <CharCountText>
                  {batchRawText.length.toLocaleString()}자 입력됨
                </CharCountText>
                <PrimaryBtn
                  type="button"
                  disabled={parseLoading || !batchRawText.trim()}
                  onClick={() => {
                    void executeBatchParse()
                  }}
                >
                  {parseLoading ? '조문 분리 중...' : '조문 분리 · 초안 생성'}
                </PrimaryBtn>
              </EditorActionRow>
            </RawEditorCol>

            {batchResult && (
              <ParsedResultCol>
                <SecurityNoticeBar
                  $secret={batchResult.externalCallBlocked}
                  $hasPii={batchResult.piiRedactedCount > 0}
                >
                  <FiLock size={12.5} />
                  <span>
                    {batchResult.externalCallBlocked
                      ? '비공개·내부 전용 설정에 따라 외부 전송 없이 내부 조문 파서로 분리했습니다.'
                      : batchResult.piiRedactedCount > 0
                        ? `원문 내 개인식별정보 ${batchResult.piiRedactedCount}건을 가명 마스킹한 뒤 조문 ${batchResult.items.length}건을 추출했습니다.`
                        : `총 ${batchResult.items.length}개 조문 레코드를 분리했습니다. 등록할 조문을 확인하세요.`}
                  </span>
                </SecurityNoticeBar>

                <DraftClauseTable>
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>선택</th>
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
                        <tr key={item.tempId}>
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
                        ? '일괄 등록 중...'
                        : `선택 조문 ${selectedDraftItems.length}건 일괄 등록`}
                    </span>
                  </PrimaryBtn>
                </CommitFooterRow>
              </ParsedResultCol>
            )}
          </BatchEditorGrid>
        </BatchBody>
      )}
    </PanelShell>
  )
}

const PanelShell = styled.section`
  width: 100%;
  margin: 4px 0 14px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(20, 23, 32, 0.9)' : '#f8fafc'};
  overflow: hidden;
`

const PanelHeader = styled.div`
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#ffffff'};
`

const HeaderLeft = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
`

const HeaderBadge = styled.span`
  width: 26px;
  height: 26px;
  margin-top: 1px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  flex-shrink: 0;
`

const HeaderTitle = styled.h3`
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HeaderSub = styled.p`
  margin: 2px 0 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const ModelSelectBox = styled.div`
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 17, 23, 0.8)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  gap: 5px;

  select {
    border: none;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    outline: none;
    cursor: pointer;
  }
`

const CloseBtn = styled.button`
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const QaBody = styled.div`
  padding: 13px 16px 15px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const QuickChipRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
`

const QuickLabel = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const QuickChip = styled.button`
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition: all 0.13s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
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
  height: 36px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(12, 14, 20, 0.85)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  outline: none;

  &:focus {
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

const YearFilterGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
`

const YearToggleBtn = styled.button<{ $active?: boolean }>`
  height: 36px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(255,255,255,0.03)'
        : '#ffffff'};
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
  height: 36px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(12, 14, 20, 0.9)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  text-align: center;
  outline: none;
`

const PrimaryBtn = styled.button`
  height: 36px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#6366f1' : '#4f46e5')};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  white-space: nowrap;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

const QaResultSplit = styled.div`
  margin-top: 4px;
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(280px, 1fr);
  gap: 12px;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
  }
`

const AnswerPane = styled.div`
  padding: 13px 15px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(14, 16, 22, 0.85)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const ResultMetaRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  padding-bottom: 7px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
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
  line-height: 1.62;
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
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  vertical-align: baseline;
`

const RefListPane = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 310px;
  overflow-y: auto;
`

const RefPaneTitle = styled.div`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RefLawCard = styled.button<{ $active?: boolean }>`
  width: 100%;
  text-align: left;
  padding: 9px 11px;
  border-radius: 7px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerAccentBorder(theme.mode) : ledgerHairlineStrong(theme.mode)};
  background: ${({ theme, $active }) =>
    $active
      ? ledgerAccentSubtle(theme.mode)
      : theme.mode === 'dark'
        ? 'rgba(14, 16, 22, 0.8)'
        : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
`

const RefTopLine = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const RefBadge = styled.span`
  ${DIGIT_DISPLAY}
  padding: 1px 5px;
  border-radius: 4px;
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font-size: 10.5px;
  font-weight: 700;
`

const RefLawTitle = styled.span`
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const RefClauseTag = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 4px;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};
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

const BatchBody = styled.div`
  padding: 13px 16px 15px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const BatchTopToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`

const FileUploadLabel = styled.label`
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
`

const SecurityCheckLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  input {
    accent-color: #4f46e5;
  }
`

const BatchEditorGrid = styled.div<{ $hasResult?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $hasResult }) =>
    $hasResult ? 'minmax(280px, 0.9fr) minmax(0, 1.35fr)' : '1fr'};
  gap: 12px;

  @media (max-width: 980px) {
    grid-template-columns: 1fr;
  }
`

const RawEditorCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const StatuteTextarea = styled.textarea`
  width: 100%;
  min-height: 130px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(12, 14, 20, 0.85)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  resize: vertical;
  outline: none;
`

const EditorActionRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const CharCountText = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ParsedResultCol = styled.div`
  padding: 11px 13px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(14, 16, 22, 0.85)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 9px;
`

const SecurityNoticeBar = styled.div<{ $secret?: boolean; $hasPii?: boolean }>`
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 550;
  display: flex;
  align-items: center;
  gap: 7px;
  background: ${({ theme, $secret, $hasPii }) =>
    $secret
      ? theme.mode === 'dark'
        ? 'rgba(239, 68, 68, 0.14)'
        : '#fef2f2'
      : $hasPii
        ? theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.14)'
          : '#fffbeb'
        : ledgerSubtleFill(theme.mode)};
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
  }

  td {
    padding: 7px 8px;
    border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
    vertical-align: top;
    line-height: 1.45;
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
