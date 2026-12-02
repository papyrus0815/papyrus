import React, { useState } from 'react'

import {
  FiCheck,
  FiCpu,
  FiFileText,
  FiLock,
  FiRefreshCw,
  FiUpload,
  FiX,
} from 'react-icons/fi'
import styled, { keyframes } from 'styled-components'

import {
  RADIUS,
  ledgerAccent,
  ledgerAccentSubtle,
  ledgerHairline,
  ledgerHairlineStrong,
} from '@/entities/event/ui/ledger-tokens'
import type { TreatyTermDraftItem } from '@/shared/api/ai-copilot'
import { treatyApi } from '@/shared/api/treaty'
import {
  SHARED_AI_ASSIST_CHOICES,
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

  return (
    <PanelCard role="region" aria-label="AI 조약 원문 조항 일괄 분리">
      <TopRow>
        <TitleGroup>
          <Badge>
            <FiFileText size={12} aria-hidden />
            <span>AI 조약 원문 조항 분리</span>
          </Badge>
          <HintText>
            조약 원문을 붙여넣으면 제1조·제2조 및 비밀의정서(비밀 조항)를 자동 분리하여 일괄 등록합니다.
          </HintText>
        </TitleGroup>

        <RightControls>
          <ModelSelect
            aria-label="조약 파싱 AI 모델 선택"
            value={selectedModel}
            disabled={parseLoading || commitLoading}
            onChange={(changeEvent) => {
              const nextModel = changeEvent.target.value
              setSelectedModel(nextModel)
              savePreferredAiModel(nextModel)
            }}
          >
            {SHARED_AI_ASSIST_CHOICES.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </ModelSelect>

          <CloseBtn type="button" onClick={onClose} aria-label="패널 닫기">
            <FiX size={15} />
          </CloseBtn>
        </RightControls>
      </TopRow>

      <UtilityBar>
        <UtilActions>
          <SampleBtn
            type="button"
            disabled={parseLoading}
            onClick={() => setRawText(SAMPLE_TREATY_RAW_TEXT)}
          >
            예시 원문 넣기 (독소 불가침 조약 + 비밀의정서)
          </SampleBtn>
          <FileUploadLabel>
            <FiUpload size={11.5} aria-hidden />
            <span>.txt / .md 불러오기</span>
            <input
              type="file"
              accept=".txt,.md,text/plain"
              onChange={handleFileLoad}
            />
          </FileUploadLabel>
        </UtilActions>

        <LocalGuardLabel title="체크하면 외부 클라우드 모델 전송을 차단하고 서버 내부 구문 파서만 사용합니다">
          <input
            type="checkbox"
            checked={localOnlyMode}
            onChange={(ev) => setLocalOnlyMode(ev.target.checked)}
          />
          <FiLock size={11.5} aria-hidden />
          <span>기밀 보호 (외부 LLM 전송 차단)</span>
        </LocalGuardLabel>
      </UtilityBar>

      <RawTextarea
        rows={5}
        value={rawText}
        disabled={parseLoading || commitLoading}
        onChange={(ev) => setRawText(ev.target.value)}
        placeholder={`「${treatyName}」의 조문 원문(제1조, 제2조, 부속 비밀의정서 등)을 붙여넣으세요...`}
      />

      <ActionRow>
        <ParsePrimaryBtn
          type="button"
          disabled={!rawText.trim() || parseLoading || commitLoading}
          onClick={() => void handleRunParse()}
        >
          {parseLoading ? (
            <>
              <SpinIcon size={13} aria-hidden />
              <span>조항 분리 분석 중…</span>
            </>
          ) : (
            <>
              <FiCpu size={13} aria-hidden />
              <span>조항 자동 분리 미리보기</span>
            </>
          )}
        </ParsePrimaryBtn>
      </ActionRow>

      {parseMeta && draftItems.length > 0 && (
        <ResultBox>
          <ResultHeader>
            <strong>
              분리된 조항 {selectedItems.length}/{draftItems.length}건 선택됨
              <span>({(parseMeta.latencyMs / 1000).toFixed(1)}초)</span>
            </strong>
            <MetaBadges>
              {parseMeta.containsSecretClause && (
                <SecretGuardPill>
                  <FiLock size={11} aria-hidden />
                  비밀 조항 감지 · 외부 클라우드 차단됨
                </SecretGuardPill>
              )}
              {parseMeta.piiRedactedCount > 0 && (
                <span>개인정보 마스킹 {parseMeta.piiRedactedCount}건</span>
              )}
            </MetaBadges>
          </ResultHeader>

          {suggestedSummary && (
            <SummaryOptionRow>
              <label>
                <input
                  type="checkbox"
                  checked={applySummaryToo}
                  onChange={(ev) => setApplySummaryToo(ev.target.checked)}
                />
                <span>조약 약정 요지도 함께 반영:</span>
              </label>
              <input
                type="text"
                value={suggestedSummary}
                onChange={(ev) => setSuggestedSummary(ev.target.value)}
                aria-label="추천 약정 요지 편집"
              />
            </SummaryOptionRow>
          )}

          <TermDraftList>
            {draftItems.map((termRow, rowIdx) => (
              <TermDraftCard key={termRow.tempId} $dimmed={!termRow.checked}>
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
                    <span className="term-idx">{existingTermCount + rowIdx + 1}</span>
                  </label>
                  <TitleInput
                    type="text"
                    value={termRow.title}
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
                  <SecretToggleBtn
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
                    <FiLock size={11} aria-hidden />
                    <span>{termRow.isSecret ? '비밀 조항' : '공개 조항'}</span>
                  </SecretToggleBtn>
                </div>
                <ContentInput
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
              </TermDraftCard>
            ))}
          </TermDraftList>

          <CommitRow>
            <CommitBtn
              type="button"
              disabled={selectedItems.length === 0 || commitLoading}
              onClick={() => void handleCommitSelected()}
            >
              <FiCheck size={13} aria-hidden />
              <span>
                {commitLoading
                  ? '일괄 등록 중…'
                  : `선택한 조항 ${selectedItems.length}건 일괄 등록`}
              </span>
            </CommitBtn>
          </CommitRow>
        </ResultBox>
      )}
    </PanelCard>
  )
}

const spin = keyframes`
  to {
    transform: rotate(360deg);
  }
`

const SpinIcon = styled(FiRefreshCw)`
  animation: ${spin} 0.9s linear infinite;
`

const PanelCard = styled.div`
  margin: 12px 0 18px;
  padding: 14px 16px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const TopRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const TitleGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
`

const HintText = styled.span`
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RightControls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const ModelSelect = styled.select`
  padding: 4px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 600;
`

const CloseBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
`

const UtilityBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
`

const UtilActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const SampleBtn = styled.button`
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.8px;
  font-weight: 600;
  cursor: pointer;
`

const FileUploadLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.55)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 11.8px;
  font-weight: 600;
  cursor: pointer;

  input {
    display: none;
  }
`

const LocalGuardLabel = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  input {
    accent-color: #4f46e5;
  }
`

const RawTextarea = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 9px 11px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.68)' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  outline: none;
`

const ActionRow = styled.div`
  display: flex;
  justify-content: flex-end;
`

const ParsePrimaryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const ResultBox = styled.div`
  padding: 12px 14px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.72)' : '#ffffff'};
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
  gap: 8px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const SecretGuardPill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(239, 68, 68, 0.12);
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
  font-weight: 700;
`

const SummaryOptionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  font-size: 12px;

  label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 650;
    color: ${({ theme }) => theme.colors.text.primary};
    cursor: pointer;
  }

  input[type='text'] {
    flex: 1 1 260px;
    padding: 4px 8px;
    border-radius: ${RADIUS.SM};
    border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(15, 23, 42, 0.6)' : '#ffffff'};
    color: ${({ theme }) => theme.colors.text.primary};
    font: inherit;
    font-size: 12px;
  }
`

const TermDraftList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const TermDraftCard = styled.div<{ $dimmed?: boolean }>`
  padding: 8px 10px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  opacity: ${({ $dimmed }) => ($dimmed ? 0.5 : 1)};
  display: flex;
  flex-direction: column;
  gap: 6px;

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
      accent-color: #4f46e5;
    }
  }

  .term-idx {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    font-size: 11px;
    font-weight: 700;
  }
`

const TitleInput = styled.input`
  flex: 1 1 180px;
  padding: 4px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
`

const SecretToggleBtn = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active ? 'rgba(239, 68, 68, 0.45)' : ledgerHairlineStrong(theme.mode)};
  background: ${({ $active }) =>
    $active ? 'rgba(239, 68, 68, 0.12)' : 'transparent'};
  color: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#fca5a5'
        : '#b91c1c'
      : theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
`

const ContentInput = styled.textarea`
  width: 100%;
  resize: vertical;
  padding: 6px 8px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  line-height: 1.55;
`

const CommitRow = styled.div`
  display: flex;
  justify-content: flex-end;
`

const CommitBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: ${RADIUS.SM};
  border: none;
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`
