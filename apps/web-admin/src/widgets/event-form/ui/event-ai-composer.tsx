/**
 * AI 도우미의 말 거는 칸 — 처음엔 '어떤 사건인가요?' 하나만 크게 묻고,
 * 채운 뒤에는 한 줄로 접혀 무엇을 채웠는지를 보여 준다. 모델·범위·덮어쓰기는 '설정'에 모은다.
 */
import { useEffect, useRef, useState } from 'react'

import { FiArrowUpRight, FiChevronDown, FiEdit2, FiRotateCcw, FiX } from 'react-icons/fi'
import { LuPaperclip, LuSparkles } from 'react-icons/lu'
import styled, { keyframes } from 'styled-components'

import { describeAiErrorForUser } from '@/shared/lib/ai-error-presenter'
import { AI_ASSIST_MODEL_CHOICES, AiModelSelectDropdown } from '@/shared/ui/ai-form-assist-bar'
import {
  getSavedPreferredAiModel,
  savePreferredAiModel,
} from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

import { type AiFilledKey, type AiFilledValues, listAiFilled } from '../lib/ai-filled'
import type { EventAiFillScope } from './event-ai-studio-sidebar'

export interface EventAiComposerProps {
  seedText: string
  loading: boolean
  scope: EventAiFillScope
  onScopeChange: (scope: EventAiFillScope) => void
  overwrite: boolean
  onOverwriteChange: (next: boolean) => void
  /** 채운 적이 있으면 요약 글 — 없으면 null */
  summary: string | null
  filled: AiFilledValues
  onJumpToFilled: (key: AiFilledKey, step: 2 | 3 | 4 | 5) => void
  errorMessage: string | null
  diagnostics: ReadonlyArray<string>
  onRun: (promptText: string, modelId: string) => void
  onUndo?: () => void
}

export function EventAiComposer({
  seedText,
  loading,
  scope,
  onScopeChange,
  overwrite,
  onOverwriteChange,
  summary,
  filled,
  onJumpToFilled,
  errorMessage,
  diagnostics,
  onRun,
  onUndo,
}: EventAiComposerProps) {
  const [text, setText] = useState(() => seedText.trim())
  const [model, setModel] = useState(() => getSavedPreferredAiModel() || 'gemini-3-flash-preview')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [rewriting, setRewriting] = useState(false)
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const folded = Boolean(summary) && !loading && !errorMessage && !rewriting
  useEffect(() => {
    const textarea = textareaRef.current
    if (folded || !textarea) return
    // 손가락으로 쓰는 화면에서는 자판이 저절로 올라와 창을 가린다
    if (window.matchMedia?.('(pointer: coarse)').matches) return
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
  }, [folded])
  // 새로 채우면 다시 접는다
  useEffect(() => {
    if (loading) setRewriting(false)
  }, [loading])

  const prompt = text.trim() || seedText.trim()
  const run = () => {
    if (prompt && !loading) onRun(prompt, model)
  }
  const loadFile = (file: File | undefined) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const content = String(reader.result ?? '').trim()
      if (content) setText(content)
      textareaRef.current?.focus()
    }
    reader.readAsText(file, 'utf-8')
  }
  const modelLabel = AI_ASSIST_MODEL_CHOICES.find((choice) => choice.id === model)?.label ?? model
  const error = errorMessage ? describeAiErrorForUser(errorMessage) : null
  const filledFields = listAiFilled(filled)

  if (folded) {
    return (
      <Card role="region" aria-label="AI가 채운 내용">
        <FoldedPrompt>
          <span>{prompt}</span>
          <button type="button" onClick={() => setRewriting(true)}>
            <FiEdit2 size={12} aria-hidden />
            고쳐서 다시 채우기
          </button>
        </FoldedPrompt>
        <FilledHead title={summary ?? undefined}>
          <LuSparkles size={14} aria-hidden />
          <strong>
            {filledFields.length > 0 ? `${filledFields.length}가지를 채웠습니다` : '새로 채운 칸이 없습니다'}
          </strong>
          {onUndo && filledFields.length > 0 && (
            <button type="button" aria-label="이전 값으로 되돌리기" onClick={onUndo}>
              <FiRotateCcw size={12} aria-hidden />
              되돌리기
            </button>
          )}
        </FilledHead>
        {filledFields.length > 0 ? (
          <FilledList aria-label="AI가 채운 칸">
            {filledFields.map((field) => (
              <button key={field.key} type="button" onClick={() => onJumpToFilled(field.key, field.step)}>
                {field.label}
              </button>
            ))}
          </FilledList>
        ) : (
          <Note>이미 적은 칸은 그대로 두었습니다. 바꾸려면 설정에서 덮어쓰기를 켜 주세요.</Note>
        )}
        {diagnostics.length > 0 && (
          <Diagnostics
            notes={diagnostics}
            open={diagnosticsOpen}
            onToggle={() => setDiagnosticsOpen((previous) => !previous)}
          />
        )}
      </Card>
    )
  }

  return (
    <Card role="region" aria-label="AI에게 사건 알려 주기" aria-busy={loading}>
      <Question htmlFor="event-ai-prompt">어떤 사건인가요?</Question>
      <Prompt
        ref={textareaRef}
        id="event-ai-prompt"
        rows={3}
        value={text}
        disabled={loading}
        placeholder="사건 이름만 적어도 됩니다. 설명이나 사료 원문을 붙여 넣으면 더 자세히 채웁니다"
        onChange={(change) => setText(change.target.value)}
        onKeyDown={(keyEvent) => {
          if ((keyEvent.metaKey || keyEvent.ctrlKey) && keyEvent.key === 'Enter') {
            keyEvent.preventDefault()
            keyEvent.stopPropagation()
            keyEvent.nativeEvent.stopImmediatePropagation()
            run()
          }
        }}
      />
      <Actions>
        <QuietButton
          type="button"
          aria-expanded={settingsOpen}
          disabled={loading}
          onClick={() => setSettingsOpen((previous) => !previous)}
        >
          <span>
            {scope === 'basic' ? '기본만' : '전체'} · {overwrite ? '덮어쓰기' : '빈 칸만'}
          </span>
          <FiChevronDown size={13} aria-hidden style={{ rotate: settingsOpen ? '180deg' : undefined }} />
        </QuietButton>
        <QuietButton
          type="button"
          aria-label="파일 불러오기"
          title="텍스트 파일(.txt, .md) 불러오기"
          disabled={loading}
          onClick={() => fileRef.current?.click()}
        >
          <LuPaperclip size={14} aria-hidden />
        </QuietButton>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,text/plain"
          hidden
          onChange={(change) => {
            loadFile(change.target.files?.[0])
            change.target.value = ''
          }}
        />
        {text.trim() && (
          <QuietButton
            type="button"
            aria-label="비우기"
            title="비우기"
            disabled={loading}
            onClick={() => {
              setText('')
              textareaRef.current?.focus()
            }}
          >
            <FiX size={14} aria-hidden />
          </QuietButton>
        )}
        {rewriting && (
          <QuietButton type="button" onClick={() => setRewriting(false)}>
            취소
          </QuietButton>
        )}
        <RunButton
          type="button"
          disabled={loading || !prompt}
          aria-label={loading ? '양식을 채우는 중' : '양식 자동 채우기'}
          title={prompt ? '양식 자동 채우기 (⌘↵)' : '사건 이름이나 설명을 먼저 적어 주세요'}
          onClick={run}
        >
          <LuSparkles size={14} aria-hidden />
          {loading ? '채우는 중' : '채우기'}
        </RunButton>
      </Actions>

      {settingsOpen && !loading && (
        <Settings>
          <div>
            <span>채울 범위</span>
            <Segment role="radiogroup" aria-label="AI 채우기 범위">
              {(
                [
                  ['full', '전체', '기간·참여국은 물론 진영·인물·부대·조약·연관 사건까지 채웁니다'],
                  ['basic', '기본만', '제목·기간·분야·참여국·위치만 채웁니다'],
                ] as const
              ).map(([value, label, hint]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={scope === value}
                  title={hint}
                  onClick={() => onScopeChange(value)}
                >
                  {label}
                </button>
              ))}
            </Segment>
          </div>
          <div>
            <span>이미 적은 칸</span>
            <Segment role="radiogroup" aria-label="이미 적은 칸 처리">
              {(
                [
                  [false, '그대로 두기'],
                  [true, '덮어쓰기'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={overwrite === value}
                  onClick={() => onOverwriteChange(value)}
                >
                  {label}
                </button>
              ))}
            </Segment>
          </div>
          <div>
            <span title={modelLabel}>AI 모델</span>
            <AiModelSelectDropdown
              value={model}
              onChange={(next) => {
                setModel(next)
                savePreferredAiModel(next)
              }}
              ariaLabel="AI 모델 선택"
            />
          </div>
        </Settings>
      )}

      {loading ? (
        <Working role="status">
          <i aria-hidden />
          기록과 맞춰 보며 양식을 채우고 있습니다
        </Working>
      ) : (
        !error && (
          <Note>기간·참여국·진영·인물·위치를 찾아 양식에 넣습니다. 무엇을 넣었는지는 여기에 보여 드립니다.</Note>
        )
      )}
      {!loading && error && (
        <ErrorBox role="alert">
          <strong>{error.headline}</strong>
          <span>{error.actionGuide}</span>
          {error.actionUrl && (
            <a href={error.actionUrl.href} target="_blank" rel="noopener noreferrer">
              {error.actionUrl.label}
              <FiArrowUpRight size={12} aria-hidden />
            </a>
          )}
        </ErrorBox>
      )}
      {!loading && diagnostics.length > 0 && (
        <Diagnostics
          notes={diagnostics}
          open={diagnosticsOpen}
          onToggle={() => setDiagnosticsOpen((previous) => !previous)}
        />
      )}
    </Card>
  )
}

function Diagnostics({
  notes,
  open,
  onToggle,
}: {
  notes: ReadonlyArray<string>
  open: boolean
  onToggle: () => void
}) {
  return (
    <DiagnosticBox>
      <button type="button" aria-expanded={open} onClick={onToggle}>
        AI 호출 기록 {open ? '접기' : '보기'}
      </button>
      {open && (
        <>
          <ul>
            {notes.map((note, noteIndex) => (
              <li key={`${noteIndex}-${note.slice(0, 24)}`}>{note}</li>
            ))}
          </ul>
          <a href="/ai-copilot?tab=eval" target="_blank" rel="noopener noreferrer">
            전체 AI 호출 로그
          </a>
        </>
      )}
    </DiagnosticBox>
  )
}

const Card = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 16px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff')};
`

const Question = styled.label`
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 16px;
  font-weight: 700;
`

const Prompt = styled.textarea`
  width: 100%;
  min-height: 92px;
  max-height: 280px;
  padding: 12px 14px;
  box-sizing: border-box;
  field-sizing: content;
  resize: none;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(0, 0, 0, 0.2)' : '#f7f7f9')};
  color: ${({ theme }) => theme.colors.text.primary};
  font: inherit;
  font-size: 14px;
  line-height: 1.55;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus,
  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.text.tertiary};
    box-shadow: none;
  }
`

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
`

const QuietButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 8px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

const RunButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 96px;
  height: 36px;
  margin-left: auto;
  padding: 0 15px;
  border: none;
  border-radius: 11px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f4f4f5' : '#18181b')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#18181b' : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
`

const Settings = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.035)' : '#f7f7f9')};

  > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 32px;
    color: ${({ theme }) => theme.colors.text.secondary};
    font-size: 12.5px;
  }
`

const Segment = styled.div`
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 9px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.06)'};

  button {
    height: 26px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button[aria-checked='true'] {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#3a3a40' : '#ffffff')};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 12px;
  line-height: 1.55;
  word-break: keep-all;
`

const breathe = keyframes`
  50% { opacity: 0.25; }
`

const Working = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 37px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};
    animation: ${breathe} 1.4s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    i {
      animation: none;
    }
  }
`

const FoldedPrompt = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;

  > span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: ${({ theme }) => theme.colors.text.secondary};
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  > button {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0;
    border: none;
    background: none;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  > button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const FilledHead = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  padding-top: 10px;
  border-top: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#7c3aed')};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 14.5px;
    font-weight: 700;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-left: auto;
    padding: 0;
    border: none;
    background: none;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const FilledList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  button {
    height: 28px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)'};
    color: ${({ theme }) => theme.colors.text.secondary};
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const ErrorBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  line-height: 1.5;

  strong {
    color: ${({ theme }) => theme.colors.error};
  }
  a {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const DiagnosticBox = styled.div`
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 11.5px;

  button {
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  ul {
    margin: 6px 0;
    padding-left: 16px;
    overflow-wrap: anywhere;
  }
  a {
    color: inherit;
  }
`
