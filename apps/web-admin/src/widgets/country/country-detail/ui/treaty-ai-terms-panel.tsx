import React, { useState } from 'react'

import {
  FiCheck,
  FiCornerDownLeft,
  FiFileText,
  FiLock,
  FiRefreshCw,
  FiUpload,
  FiX,
} from 'react-icons/fi'
import styled, { css, keyframes } from 'styled-components'

import {
  ledgerAccent,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type { TreatyTermDraftItem } from '@/shared/api/ai-copilot'
import { treatyApi } from '@/shared/api/treaty'
import { AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'
import { TOAST_DURATION, notify } from '@/shared/ui/toast'

const SAMPLE_TREATY_RAW_TEXT = `# 독소 불가침 조약 및 비밀 부속 의정서 발췌 (1939년 8월 23일)

제1조(불가침 의무) 양 체약국은 단독으로나 타국과 결합하여 상호에 대해 어떠한 폭력 행위, 침략 행위 또는 공격도 감행하지 않을 것을 약속한다.
제2조(제3국 교전 시 중립) 체약국 일방이 제3국으로부터 적대 행위의 대상이 될 경우, 타방 체약국은 어떠한 형태로든 그 제3국을 지원하지 아니한다.
제4조(적대 동맹 불참) 양 체약국은 타방에 직·간접적으로 대항하는 어떠한 국가 연합에도 참여하지 아니한다.

비밀 부속 의정서 (세력권 획정 합의)
제1조(발트 지역 경계) 핀란드·에스토니아·라트비아·리투아니아에 속하는 영토에서 정치적·영토적 재편이 발생할 경우 리투아니아 북부 국경을 독일과 소련의 세력권 경계로 한다.`

interface EditableTreatyTermItem extends TreatyTermDraftItem {
  checked: boolean
}

export interface TreatyAiTermsBatchPanelProps {
  treatyId: string
  treatyName: string
  existingTermCount: number
  hasSummary: boolean
  onSaved: () => void
  onClose: () => void
}

export function TreatyAiTermsBatchPanel({
  treatyId,
  treatyName,
  existingTermCount,
  hasSummary,
  onSaved,
  onClose,
}: TreatyAiTermsBatchPanelProps) {
  const [selectedModel, setSelectedModel] = useState<string>(
    () => getSavedPreferredAiModel() || 'gemini-3-flash-preview',
  )
  const [rawText, setRawText] = useState('')
  const [localOnlyMode, setLocalOnlyMode] = useState(false)
  const [parseLoading, setParseLoading] = useState(false)
  const [commitLoading, setCommitLoading] = useState(false)
  const [suggestedSummary, setSuggestedSummary] = useState<string | null>(null)
  const [applySummaryToo, setApplySummaryToo] = useState(false)
  const [parseMeta, setParseMeta] = useState<{
    containsSecretClause: boolean
    externalCallBlocked: boolean
    piiRedactedCount: number
    latencyMs: number
  } | null>(null)
  const [draftItems, setDraftItems] = useState<EditableTreatyTermItem[]>([])

  const handleFileLoad = (changeEvent: React.ChangeEvent<HTMLInputElement>) => {
    const file = changeEvent.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setRawText(String(reader.result ?? ''))
      notify.success(`${file.name} 조약 원문을 불러왔습니다.`)
    }
    reader.readAsText(file, 'utf-8')
    changeEvent.target.value = ''
  }

  const handleRunParse = async () => {
    if (!rawText.trim() || parseLoading) return
    setParseLoading(true)
    try {
      const { parseTreatyTermsBatch } = await import('@/shared/api/ai-copilot')
      const res = await parseTreatyTermsBatch({
        rawText,
        treatyName,
        forceLocalOnly: localOnlyMode,
        preferredModel: selectedModel,
      })
      setDraftItems(
        res.items.map((item) => ({
          ...item,
          checked: true,
        })),
      )
      setSuggestedSummary(res.suggestedSummary)
      setApplySummaryToo(Boolean(res.suggestedSummary && !hasSummary))
      setParseMeta({
        containsSecretClause: res.containsSecretClause,
        externalCallBlocked: res.externalCallBlocked,
        piiRedactedCount: res.piiRedactedCount,
        latencyMs: res.latencyMs,
      })
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '조약 원문 조항 분석 중 오류가 발생했습니다.',
      )
    } finally {
      setParseLoading(false)
    }
  }

  const selectedItems = draftItems.filter(
    (item) => item.checked && item.content.trim().length > 0,
  )
  const allChecked =
    draftItems.length > 0 && draftItems.every((item) => item.checked)

  const toggleAllItems = () => {
    const nextVal = !allChecked
    setDraftItems((prev) => prev.map((item) => ({ ...item, checked: nextVal })))
  }

  const handleCommitSelected = async () => {
    if (selectedItems.length === 0 || commitLoading) return
    setCommitLoading(true)
    try {
      for (let idx = 0; idx < selectedItems.length; idx += 1) {
        const termDraft = selectedItems[idx]
        await treatyApi.addTerm({
          treatyId,
          order: existingTermCount + idx,
          title: termDraft.title.trim() || null,
          content: termDraft.content.trim(),
          isSecret: termDraft.isSecret,
        })
      }
      if (applySummaryToo && suggestedSummary?.trim()) {
        await treatyApi.update(treatyId, { summary: suggestedSummary.trim() })
      }
      void import('@/shared/api/ai-copilot')
        .then((mod) =>
          mod.syncAiVectorsIncremental({ treatyIds: [treatyId] }),
        )
        .catch(() => {})
      notify.success(
        `조항 ${selectedItems.length}건을 「${treatyName}」에 일괄 등록했습니다.`,
      )
      onSaved()
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : '조항 일괄 등록 중 오류가 발생했습니다.',
      )
    } finally {
      setCommitLoading(false)
    }
  }

  const busy = parseLoading || commitLoading

  return (
    <FlushSection role="region" aria-label="AI 조약 원문 조항 일괄 분리">
      <TopProgressLine $busy={busy} aria-hidden="true" />

      <HeaderRow>
        <TitleInline>
          <AccentIcon aria-hidden="true">
            {busy ? <SpinIcon size={13} /> : <FiFileText size={13.5} />}
          </AccentIcon>
          <SectionTitle>AI 조약 원문 조항 분리</SectionTitle>
          <HintText>
            원문을 붙여넣으면 제1조·제2조 및 비밀의정서를 자동 분리해 등록합니다.
          </HintText>
        </TitleInline>

        <RightControls>
          <AiModelSelectDropdown
            ariaLabel="조약 파싱 AI 모델 선택"
            value={selectedModel}
            disabled={busy}
            onChange={(nextModel) => {
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          />

          <CloseBtn
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="패널 닫기"
          >
            <FiX size={15} />
          </CloseBtn>
        </RightControls>
      </HeaderRow>

      <UtilityBar>
        <UtilTextLinks>
          <TextActionBtn
            type="button"
            disabled={busy}
            onClick={() => setRawText(SAMPLE_TREATY_RAW_TEXT)}
          >
            예시 원문 넣기 (독소 불가침 조약)
          </TextActionBtn>
          <DotSep aria-hidden="true">·</DotSep>
          <FileUploadLink>
            <FiUpload size={11.5} aria-hidden="true" />
            <span>파일 불러오기 (.txt · .md)</span>
            <input
              type="file"
              accept=".txt,.md,text/plain"
              onChange={handleFileLoad}
            />
          </FileUploadLink>
          {rawText.trim().length > 0 && (
            <>
              <DotSep aria-hidden="true">·</DotSep>
              <TextActionBtn
                type="button"
                disabled={busy}
                onClick={() => setRawText('')}
              >
                비우기
              </TextActionBtn>
            </>
          )}
        </UtilTextLinks>

        <LocalGuardLabel
          $checked={localOnlyMode}
          title="켜면 외부 클라우드 모델 전송을 차단하고 서버 내부 구문 파서만 사용합니다"
        >
          <HiddenCheckbox
            type="checkbox"
            checked={localOnlyMode}
            disabled={busy}
            onChange={(ev) => setLocalOnlyMode(ev.target.checked)}
          />
          <SwitchTrack $checked={localOnlyMode} aria-hidden="true">
            <SwitchThumb $checked={localOnlyMode} />
          </SwitchTrack>
          <FiLock size={11.5} aria-hidden="true" />
          <span>기밀 보호 (내부 파서만 사용)</span>
        </LocalGuardLabel>
      </UtilityBar>

      <RawTextarea
        rows={5}
        value={rawText}
        disabled={busy}
        onChange={(ev) => setRawText(ev.target.value)}
        onKeyDown={(ev) => {
          if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
            ev.preventDefault()
            void handleRunParse()
          }
        }}
        placeholder={`「${treatyName}」의 조문 원문(제1조, 제2조, 부속 비밀의정서 등)을 붙여넣으세요...`}
      />

      <ActionRow>
        <MetaNote>
          {rawText.trim().length > 0
            ? `${rawText.length.toLocaleString()}자 입력됨 · ⌘+Enter 실행`
            : '조문 번호(제1조, Article 1 등)를 기준으로 분리합니다'}
        </MetaNote>
        <ParsePrimaryBtn
          type="button"
          disabled={!rawText.trim() || busy}
          onClick={() => void handleRunParse()}
        >
          {parseLoading ? (
            <>
              <SpinIcon size={12.5} aria-hidden="true" />
              <span>조항 분리 분석 중…</span>
            </>
          ) : (
            <>
              <span>조항 자동 분리 미리보기</span>
              <FiCornerDownLeft size={11.5} aria-hidden="true" />
            </>
          )}
        </ParsePrimaryBtn>
      </ActionRow>

      {parseMeta && draftItems.length > 0 && (
        <ResultLedgerSection>
          <ResultHeader>
            <ResultHeaderLeft>
              <strong>
                분리된 조항 {selectedItems.length}/{draftItems.length}건 선택됨
                <span>({(parseMeta.latencyMs / 1000).toFixed(1)}초)</span>
              </strong>
              <TextActionBtn type="button" onClick={toggleAllItems}>
                {allChecked ? '전체 선택 해제' : '전체 선택'}
              </TextActionBtn>
            </ResultHeaderLeft>
            <MetaBadges>
              {parseMeta.containsSecretClause && (
                <SecretGuardText>
                  <FiLock size={11} aria-hidden="true" />
                  비밀 조항 감지 · 외부 클라우드 차단됨
                </SecretGuardText>
              )}
              {parseMeta.piiRedactedCount > 0 && (
                <span>개인정보 마스킹 {parseMeta.piiRedactedCount}건</span>
              )}
            </MetaBadges>
          </ResultHeader>

          {suggestedSummary && (
            <SummaryFlushRow>
              <label>
                <input
                  type="checkbox"
                  checked={applySummaryToo}
                  onChange={(ev) => setApplySummaryToo(ev.target.checked)}
                />
                <span>조약 약정 요지도 함께 반영</span>
              </label>
              <FlushLineInput
                type="text"
                value={suggestedSummary}
                onChange={(ev) => setSuggestedSummary(ev.target.value)}
                aria-label="추천 약정 요지 편집"
              />
            </SummaryFlushRow>
          )}

          <TermLedgerList>
            {draftItems.map((termRow, rowIdx) => (
              <TermLedgerRow
                key={termRow.tempId}
                $dimmed={!termRow.checked}
                $secret={termRow.isSecret}
              >
                <div className="term-top">
                  <label className="term-check">
                    <input
                      type="checkbox"
                      checked={termRow.checked}
                      onChange={() =>
                        setDraftItems((prev) =>
                          prev.map((entry) =>
                            entry.tempId === termRow.tempId
                              ? { ...entry, checked: !entry.checked }
                              : entry,
                          ),
                        )
                      }
                    />
                    <span className="term-idx">
                      #{existingTermCount + rowIdx + 1}
                    </span>
                  </label>
                  <FlushTitleInput
                    type="text"
                    value={termRow.title}
                    placeholder="조항 제목"
                    aria-label={`조항 ${rowIdx + 1} 제목`}
                    onChange={(ev) => {
                      const nextVal = ev.target.value
                      setDraftItems((prev) =>
                        prev.map((entry) =>
                          entry.tempId === termRow.tempId
                            ? { ...entry, title: nextVal }
                            : entry,
                        ),
                      )
                    }}
                  />
                  <SecretTextToggle
                    type="button"
                    $active={termRow.isSecret}
                    onClick={() =>
                      setDraftItems((prev) =>
                        prev.map((entry) =>
                          entry.tempId === termRow.tempId
                            ? { ...entry, isSecret: !entry.isSecret }
                            : entry,
                        ),
                      )
                    }
                  >
                    <FiLock size={11} aria-hidden="true" />
                    <span>{termRow.isSecret ? '비밀 조항' : '공개 조항'}</span>
                  </SecretTextToggle>
                </div>
                <FlushBodyTextarea
                  rows={2}
                  value={termRow.content}
                  aria-label={`조항 ${rowIdx + 1} 본문`}
                  onChange={(ev) => {
                    const nextBody = ev.target.value
                    setDraftItems((prev) =>
                      prev.map((entry) =>
                        entry.tempId === termRow.tempId
                          ? { ...entry, content: nextBody }
                          : entry,
                      ),
                    )
                  }}
                />
              </TermLedgerRow>
            ))}
          </TermLedgerList>

          <CommitRow>
            <CommitBtn
              type="button"
              disabled={selectedItems.length === 0 || commitLoading}
              onClick={() => void handleCommitSelected()}
            >
              {commitLoading ? (
                <>
                  <SpinIcon size={12.5} aria-hidden="true" />
                  <span>일괄 등록 중…</span>
                </>
              ) : (
                <>
                  <FiCheck size={13} aria-hidden="true" />
                  <span>선택한 조항 {selectedItems.length}건 일괄 등록</span>
                </>
              )}
            </CommitBtn>
          </CommitRow>
        </ResultLedgerSection>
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

// Zero outer card — separated only by top/bottom 1px ledger hairlines
const FlushSection = styled.div`
  position: relative;
  margin: 10px 0 18px;
  padding: 14px 0 16px;
  border-top: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 10px;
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
          #1a73e8,
          #8ab4f8,
          transparent
        );
        animation: ${sweep} 1.2s ease-in-out infinite;
      }
    `}
`

const HeaderRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const TitleInline = styled.div`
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

const SectionTitle = styled.h3`
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const HintText = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const RightControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const UtilityBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
`

const UtilTextLinks = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const DotSep = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const TextActionBtn = styled.button`
  padding: 2px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 550;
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

const FileUploadLink = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  input {
    display: none;
  }
`

const LocalGuardLabel = styled.label<{ $checked?: boolean }>`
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

const HiddenCheckbox = styled.input`
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`

const SwitchTrack = styled.span<{ $checked: boolean }>`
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

const SwitchThumb = styled.span<{ $checked: boolean }>`
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ffffff;
  transform: ${({ $checked }) =>
    $checked ? 'translateX(12px)' : 'translateX(0)'};
  transition: transform 0.15s ease;
`

const RawTextarea = styled.textarea`
  display: block;
  width: 100%;
  resize: vertical;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#fafbfc'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  outline: none;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:focus {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#ffffff'};
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const ActionRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
`

const MetaNote = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ParsePrimaryBtn = styled.button`
  height: 32px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 14px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

// Flat ledger results — NO ResultBox card, NO TermDraftCard boxes!
const ResultLedgerSection = styled.div`
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const ResultHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  font-size: 12.5px;
`

const ResultHeaderLeft = styled.div`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  strong {
    color: ${({ theme }) => theme.colors.text.primary};

    span {
      margin-left: 6px;
      font-weight: 500;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`

const MetaBadges = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SecretGuardText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
  font-weight: 650;
`

const SummaryFlushRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  font-size: 12px;

  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
    cursor: pointer;

    input {
      accent-color: #0b57d0;
    }
  }
`

const FlushLineInput = styled.input`
  flex: 1 1 260px;
  padding: 4px 0;
  border: none;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  outline: none;

  &:focus {
    border-bottom-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const TermLedgerList = styled.div`
  display: flex;
  flex-direction: column;
`

const TermLedgerRow = styled.div<{ $dimmed?: boolean; $secret?: boolean }>`
  padding: 10px 0 10px ${({ $secret }) => ($secret ? '10px' : '0')};
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  border-left: ${({ $secret }) =>
    $secret ? '2px solid rgba(239, 68, 68, 0.65)' : 'none'};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.45 : 1)};
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: opacity 0.14s ease;

  .term-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .term-check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;

    input {
      accent-color: #0b57d0;
      cursor: pointer;
    }
  }

  .term-idx {
    font-size: 11.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const FlushTitleInput = styled.input`
  flex: 1 1 180px;
  padding: 3px 0;
  border: none;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  outline: none;

  &:hover:not(:focus) {
    border-bottom-color: ${({ theme }) => ledgerHairline(theme.mode)};
  }

  &:focus {
    border-bottom-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const SecretTextToggle = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border: none;
  background: transparent;
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#fca5a5'
        : '#b91c1c'
      : theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? '#fecaca'
          : '#991b1b'
        : theme.colors.text.primary};
  }
`

const FlushBodyTextarea = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 4px 0 2px 22px;
  border: none;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.8px;
  line-height: 1.6;
  outline: none;

  &:focus {
    color: ${({ theme }) => theme.colors.text.primary};
    border-bottom-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

const CommitRow = styled.div`
  padding-top: 4px;
  display: flex;
  justify-content: flex-end;
`

const CommitBtn = styled.button`
  height: 33px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 15px;
  border-radius: 7px;
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
