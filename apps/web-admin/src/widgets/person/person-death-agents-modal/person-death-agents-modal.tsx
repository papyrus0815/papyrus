/**
 * 가해자 편집 모달 — 피살자의 죽음에 관여한 쪽(실행·배후·공모)을 줄 단위로 적는다.
 *
 * 가해자는 인물·조직·이름 글 중 하나 — 아직 인물로 등록되지 않은 사람('5월 쿠데타 장교단')은 이름으로 먼저 두고,
 * 등록되면 인물로 바꾼다. 저장은 목록 통째 교체(순서 = 표시 순서).
 * RegisterModal 셸 + 평평한 줄(헤어라인 구분) — 카드 안에 카드를 두지 않는다.
 */
import React, { useEffect, useId, useMemo, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiLink, FiPlus, FiTrash2, FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { getApiConnection } from '@/shared/api/client'
import { getOrganizations } from '@/shared/api/organizations'
import {
  DEATH_AGENT_ROLE_LABELS,
  DEATH_AGENT_ROLE_ORDER,
  type PersonDeathAgent,
  type PersonDeathAgentInput,
  personDeathAgentApi,
  personDeathAgentKeys,
} from '@/shared/api/person-death-agent'
import { EventPickerModal } from '@/shared/ui/event-picker-modal/event-picker-modal'
import { PersonPickerButton } from '@/shared/ui/person-picker'
import { KitChipGroup, KitChoiceChip } from '@/shared/ui/register-form-kit/register-form-kit'
import { RegisterModal } from '@/shared/ui/register-modal-shell/register-modal'
import {
  PersonRegisterModalFormScroll,
  PersonRegisterModalStickyFooter,
} from '@/shared/ui/register-modal-shell/register-modal-shell'
import { SearchableSelect } from '@/shared/ui/searchable-select'
import { notify } from '@/shared/ui/toast'

import {
  AGENT_MODE_LABELS,
  type AgentMode,
  type AgentRow,
  emptyRow,
  toAgentInput,
  toAgentRow,
} from './person-death-agents-modal.lib'

export interface PersonDeathAgentsModalProps {
  isOpen: boolean
  onClose: () => void
  personId: string
  personName: string
  /** 지금 저장된 가해자 목록 */
  agents: PersonDeathAgent[]
}

export function PersonDeathAgentsModal({
  isOpen,
  onClose,
  personId,
  personName,
  agents,
}: PersonDeathAgentsModalProps) {
  const queryClient = useQueryClient()
  const formId = useId()
  const [rows, setRows] = useState<AgentRow[]>([])
  const [error, setError] = useState<string | null>(null)
  /** 사건 고르기 모달이 열린 줄 */
  const [eventPickRowKey, setEventPickRowKey] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setRows(agents.length > 0 ? agents.map(toAgentRow) : [emptyRow()])
    setError(null)
  }, [isOpen, agents])

  const needsOrganizations = rows.some((row) => row.mode === 'organization')
  const organizationsQuery = useQuery({
    queryKey: ['organizations', 'all', 'death-agent-picker'],
    queryFn: () => getOrganizations(getApiConnection()),
    enabled: isOpen && needsOrganizations,
    staleTime: 5 * 60_000,
  })
  const organizationOptions = useMemo(
    () =>
      (organizationsQuery.data ?? []).map((organization) => ({
        value: organization.id,
        label: organization.name,
        meta: organization.shortName ?? undefined,
      })),
    [organizationsQuery.data],
  )

  const updateRow = (key: string, patch: Partial<AgentRow>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const removeRow = (key: string) => setRows((prev) => prev.filter((row) => row.key !== key))

  const saveMutation = useMutation({
    mutationFn: (inputs: PersonDeathAgentInput[]) => personDeathAgentApi.sync(personId, inputs),
    onSuccess: async () => {
      /* 가해자 쪽 화면('관여한 죽음')도 같은 표를 읽는다 — 인물별 키를 통째로 갱신 */
      await queryClient.invalidateQueries({ queryKey: personDeathAgentKeys.all })
      notify.success('가해자 정보를 저장했습니다')
      onClose()
    },
    onError: (err: unknown) => setError(err instanceof Error ? err.message : '저장하지 못했습니다'),
  })

  const handleSubmit = (evt: React.FormEvent) => {
    evt.preventDefault()
    const inputs: PersonDeathAgentInput[] = []
    for (const [index, row] of rows.entries()) {
      /* 아무것도 안 적은 줄은 조용히 버린다 — 빈 칸 하나 열어 둔 채 저장하는 일이 흔하다 */
      const untouched =
        !row.agentPersonId && !row.agentOrganizationId && !row.agentLabel.trim() && !row.eventId && !row.note.trim()
      if (untouched) continue
      const input = toAgentInput(row, index)
      if (typeof input === 'string') {
        setError(input)
        return
      }
      inputs.push(input)
    }
    setError(null)
    saveMutation.mutate(inputs)
  }

  const pickingRow = rows.find((row) => row.key === eventPickRowKey) ?? null
  const isSaving = saveMutation.isPending

  return (
    <RegisterModal
      isOpen={isOpen}
      onClose={onClose}
      title={`${personName} — 죽음에 관여한 쪽`}
      maxWidth="min(720px, 96vw)"
      minHeight="420px"
    >
      <PersonRegisterModalFormScroll>
        <FormBody id={formId} onSubmit={handleSubmit} noValidate>
          <Lead>
            직접 손을 쓴 쪽은 <strong>실행</strong>, 시키거나 명령한 쪽은 <strong>배후</strong>로 적습니다.
            인물로 등록되지 않은 가해자는 이름만 적어 두고, 나중에 인물로 바꿀 수 있습니다.
          </Lead>

          {rows.map((row, index) => (
            <AgentRowBlock key={row.key} aria-label={`가해자 ${index + 1}`}>
              <RowHead>
                <KitChipGroup role="radiogroup" aria-label="역할">
                  {DEATH_AGENT_ROLE_ORDER.map((role) => (
                    <KitChoiceChip
                      key={role}
                      type="button"
                      role="radio"
                      aria-checked={row.role === role}
                      $selected={row.role === role}
                      onClick={() => updateRow(row.key, { role })}
                    >
                      {DEATH_AGENT_ROLE_LABELS[role]}
                    </KitChoiceChip>
                  ))}
                </KitChipGroup>
                <ModeSwitch role="radiogroup" aria-label="가해자 종류">
                  {(Object.keys(AGENT_MODE_LABELS) as AgentMode[]).map((mode) => (
                    <ModeButton
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={row.mode === mode}
                      $active={row.mode === mode}
                      onClick={() => updateRow(row.key, { mode })}
                    >
                      {AGENT_MODE_LABELS[mode]}
                    </ModeButton>
                  ))}
                </ModeSwitch>
                <RemoveButton type="button" onClick={() => removeRow(row.key)} aria-label={`${index + 1}번째 줄 지우기`}>
                  <FiTrash2 size={13} />
                </RemoveButton>
              </RowHead>

              <RowBody>
                {row.mode === 'person' ? (
                  <PersonPickerButton
                    value={row.agentPersonId}
                    selectedLabel={row.agentPersonName}
                    onChange={(nextId, nextName) =>
                      updateRow(row.key, { agentPersonId: nextId, agentPersonName: nextName })
                    }
                    placeholder="가해 인물 고르기"
                    title="가해 인물 선택"
                    label="가해 인물"
                  />
                ) : row.mode === 'organization' ? (
                  <SearchableSelect
                    size="sm"
                    clearable
                    ariaLabel="가해 조직"
                    value={row.agentOrganizationId}
                    onChange={(nextValue) => updateRow(row.key, { agentOrganizationId: nextValue })}
                    options={organizationOptions}
                    placeholder={
                      organizationsQuery.isLoading ? '조직 목록 불러오는 중…' : `조직 고르기 (${organizationOptions.length})`
                    }
                    searchPlaceholder="조직 이름 검색…"
                    emptyMessage="등록된 조직이 없습니다"
                  />
                ) : (
                  <TextInput
                    aria-label="가해자 이름"
                    value={row.agentLabel}
                    onChange={(evt) => updateRow(row.key, { agentLabel: evt.target.value })}
                    placeholder="예: 5월 쿠데타 장교단, 호송병들"
                    maxLength={100}
                  />
                )}

                <EventLine>
                  {row.eventId ? (
                    <EventChip>
                      <FiLink size={11} aria-hidden />
                      <span>{row.eventTitle || '연결된 사건'}</span>
                      <ChipClear
                        type="button"
                        onClick={() => updateRow(row.key, { eventId: '', eventTitle: '' })}
                        aria-label="관련 사건 연결 끊기"
                      >
                        <FiX size={11} />
                      </ChipClear>
                    </EventChip>
                  ) : (
                    <TextButton type="button" onClick={() => setEventPickRowKey(row.key)}>
                      <FiLink size={11} aria-hidden /> 관련 사건 연결
                    </TextButton>
                  )}
                </EventLine>

                <TextInput
                  aria-label="메모"
                  value={row.note}
                  onChange={(evt) => updateRow(row.key, { note: evt.target.value })}
                  placeholder="메모 (선택) — 예: 권총 3발, 하얼빈역"
                  maxLength={2000}
                />
              </RowBody>
            </AgentRowBlock>
          ))}

          <AddRowButton type="button" onClick={() => setRows((prev) => [...prev, emptyRow()])}>
            <FiPlus size={12} /> 가해자 추가
          </AddRowButton>

          {error ? <ErrorLine role="alert">{error}</ErrorLine> : null}
        </FormBody>
      </PersonRegisterModalFormScroll>

      <PersonRegisterModalStickyFooter>
        <FooterActions>
          <CancelBtn type="button" onClick={onClose} disabled={isSaving}>
            취소
          </CancelBtn>
          <SaveBtn type="submit" form={formId} disabled={isSaving} aria-busy={isSaving}>
            {isSaving ? '저장 중…' : '저장'}
          </SaveBtn>
        </FooterActions>
      </PersonRegisterModalStickyFooter>

      <EventPickerModal
        isOpen={pickingRow != null}
        onClose={() => setEventPickRowKey(null)}
        title="관련 사건 연결"
        onSelect={(picked) => {
          if (pickingRow) updateRow(pickingRow.key, { eventId: picked.id, eventTitle: picked.title })
          setEventPickRowKey(null)
        }}
      />
    </RegisterModal>
  )
}

const FormBody = styled.form`
  display: flex;
  flex-direction: column;
  padding: 4px 4px 12px;
`

const Lead = styled.p`
  margin: 0 0 6px;
  font-size: 12.5px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const AgentRowBlock = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const RowHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`

const ModeSwitch = styled.div`
  display: inline-flex;
  margin-left: auto;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  overflow: hidden;
`

const ModeButton = styled.button<{ $active: boolean }>`
  height: 26px;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  color: ${({ $active, theme }) => ($active ? theme.colors.text.primary : theme.colors.text.tertiary)};
  background: ${({ $active, theme }) => ($active ? theme.colors.hover : 'transparent')};

  & + & {
    border-left: 1px solid ${({ theme }) => theme.colors.border.light};
  }
`

const RemoveButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: ${({ theme }) => theme.colors.hover};
  }
`

const RowBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const TextInput = styled.input`
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: 6px;
  font: inherit;
  font-size: 13.5px;
  outline: none;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.background.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    border-color: ${({ theme }) => theme.colors.border.dark};
  }
`

const EventLine = styled.div`
  display: flex;
  align-items: center;
  min-height: 24px;
`

const EventChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 4px 2px 8px;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 999px;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const ChipClear = styled.button`
  display: inline-flex;
  padding: 2px;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: transparent;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const TextButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  font-size: 12px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`

const AddRowButton = styled(TextButton)`
  margin-top: 12px;
  align-self: flex-start;
`

const ErrorLine = styled.p`
  margin: 14px 0 0;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.error};
`

const FooterActions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: auto;
`

const CancelBtn = styled.button`
  height: 30px;
  padding: 0 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.primary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.hover};
  }
  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }
`

const SaveBtn = styled.button`
  height: 30px;
  padding: 0 16px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border: 1px solid ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  border-radius: 6px;
  cursor: pointer;

  &:hover:not(:disabled) {
    opacity: 0.9;
  }
  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`
