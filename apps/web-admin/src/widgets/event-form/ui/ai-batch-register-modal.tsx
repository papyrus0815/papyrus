/** AI가 찾은 새 자료를 한 번에 등록하기 전에 보는 명단 — 뺄 것을 고른 뒤 등록한다. */
import { useState } from 'react'

import styled from 'styled-components'

import type {
  EventFormAssistParticipant,
  EventFormAssistUnmatchedMilitaryUnit,
  EventFormAssistUnmatchedOrganization,
  EventFormAssistUnmatchedPerson,
} from '@/shared/api/ai-copilot'
import { Modal, ModalBody, ModalFooter } from '@/shared/ui/modal'

export interface AiBatchReady {
  countries: EventFormAssistParticipant[]
  units: EventFormAssistUnmatchedMilitaryUnit[]
  persons: EventFormAssistUnmatchedPerson[]
  organizations: EventFormAssistUnmatchedOrganization[]
}

const keyOf = (kind: keyof AiBatchReady, index: number) => `${kind}:${index}`

export function AiBatchRegisterModal({
  ready,
  onClose,
  onRegister,
}: {
  ready: AiBatchReady
  onClose: () => void
  onRegister: (selected: AiBatchReady) => void
}) {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set())
  const groups = [
    {
      kind: 'countries' as const,
      label: '나라',
      rows: ready.countries.map((item) => ({ name: item.name, detail: item.roleDescription })),
    },
    {
      kind: 'persons' as const,
      label: '인물',
      rows: ready.persons.map((item) => ({
        name: item.name,
        detail: [item.originalName, item.role].filter(Boolean).join(' · '),
      })),
    },
    {
      kind: 'organizations' as const,
      label: '기구·조직',
      rows: ready.organizations.map((item) => ({ name: item.name, detail: null })),
    },
    {
      kind: 'units' as const,
      label: '부대',
      rows: ready.units.map((item) => ({ name: item.name, detail: item.countryName })),
    },
  ].filter((group) => group.rows.length > 0)
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0)
  const chosenCount = total - excluded.size
  const pick = <Item,>(kind: keyof AiBatchReady, items: Item[]) =>
    items.filter((_item, index) => !excluded.has(keyOf(kind, index)))

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="새로 등록할 자료"
      subtitle="기존 자료에서 비슷한 것을 찾지 못했습니다. 이미 있는 것이 섞여 있으면 빼 주세요."
      maxWidth="520px"
    >
      <ModalBody>
        <Groups>
          {groups.map((group) => (
            <fieldset key={group.kind}>
              <legend>
                {group.label} {group.rows.length}
              </legend>
              {group.rows.map((row, index) => {
                const key = keyOf(group.kind, index)
                return (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={!excluded.has(key)}
                      onChange={() =>
                        setExcluded((previous) => {
                          const next = new Set(previous)
                          if (!next.delete(key)) next.add(key)
                          return next
                        })
                      }
                    />
                    <span>
                      <strong>{row.name}</strong>
                      {row.detail && <small>{row.detail}</small>}
                    </span>
                  </label>
                )
              })}
            </fieldset>
          ))}
        </Groups>
      </ModalBody>
      <ModalFooter>
        <FooterButton type="button" onClick={onClose}>
          취소
        </FooterButton>
        <FooterButton
          type="button"
          $primary
          disabled={chosenCount === 0}
          onClick={() =>
            onRegister({
              countries: pick('countries', ready.countries),
              units: pick('units', ready.units),
              persons: pick('persons', ready.persons),
              organizations: pick('organizations', ready.organizations),
            })
          }
        >
          {chosenCount}건 등록
        </FooterButton>
      </ModalFooter>
    </Modal>
  )
}

const Groups = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: none;
  }
  legend {
    margin-bottom: 4px;
    padding: 0;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 12px;
    font-weight: 600;
  }
  label {
    display: flex;
    align-items: center;
    gap: 11px;
    min-height: 44px;
    cursor: pointer;
  }
  input {
    flex: none;
    width: 17px;
    height: 17px;
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.text.primary};
  }
  span {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  strong {
    color: ${({ theme }) => theme.colors.text.primary};
    font-size: 14px;
    font-weight: 650;
  }
  small {
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 12px;
  }
`

const FooterButton = styled.button<{ $primary?: boolean }>`
  height: 38px;
  padding: 0 16px;
  border: none;
  border-radius: 10px;
  background: ${({ $primary, theme }) =>
    $primary ? (theme.mode === 'dark' ? '#f4f4f5' : '#18181b') : 'transparent'};
  color: ${({ $primary, theme }) =>
    $primary ? (theme.mode === 'dark' ? '#18181b' : '#ffffff') : theme.colors.text.secondary};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
`
