/** AI가 찾은 자료 하나를 등록하는 창 — 점선 카드를 누르면 열리고, 사건에 이어지면 닫힌다. */
import { type ComponentProps, useEffect, useRef } from 'react'

import styled from 'styled-components'

import { eventCountryRoleLabel } from '@/entities/event/model'
import { Modal, ModalBody } from '@/shared/ui/modal'

import { AI_FOUND_LABEL, type AiFoundKind, aiFoundSideLabel, type AiFoundValue } from './ai-found'
import { UnmatchedEntityCandidates } from './unmatched-entity-candidates'
import { UnmatchedPersonCandidates } from './unmatched-person-candidates'

type PersonProps = ComponentProps<typeof UnmatchedPersonCandidates>
type EntityProps = ComponentProps<typeof UnmatchedEntityCandidates>

export function AiFoundModal({
  target,
  found,
  onClose,
  onSkip,
  personProps,
  entityProps,
}: {
  target: { kind: AiFoundKind; name: string }
  found: Pick<AiFoundValue, AiFoundKind>
  onClose: () => void
  /** 이 자료를 쓰지 않는다 */
  onSkip: (kind: AiFoundKind, name: string) => void
  personProps: Omit<PersonProps, 'candidates' | 'onDismiss'>
  entityProps: Omit<
    EntityProps,
    'participants' | 'organizations' | 'onSkipParticipant' | 'onSkipOrganization' | 'onDismiss'
  >
}) {
  const { kind, name } = target
  const isTarget = (item: { name: string }) => item.name === name
  const persons = kind === 'persons' ? found.persons.filter(isTarget) : []
  const nations = kind === 'nations' ? found.nations.filter(isTarget) : []
  const organizations = kind === 'organizations' ? found.organizations.filter(isTarget) : []
  const item = persons[0] ?? nations[0] ?? organizations[0]
  // 사건에 이어져 명단에서 빠졌으면 닫는다 — 열어 둔 채면 다시 채울 때 저절로 떠오른다
  const gone = !item
  // 첫 단추에 초점이 가면 그 풍선말이 창 제목을 가린다
  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (gone) onClose()
  }, [gone, onClose])
  if (!item) return null
  const detail = [
    persons[0]?.originalName,
    persons[0]?.role ?? nations[0]?.roleDescription,
    nations[0] && !nations[0].roleDescription ? eventCountryRoleLabel(nations[0].role) : null,
    aiFoundSideLabel(item.side),
  ].filter(Boolean)
  const skip = () => onSkip(kind, name)

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={name}
      subtitle={[`새 ${AI_FOUND_LABEL[kind]}`, ...detail].join(' · ')}
      maxWidth="600px"
      initialFocusRef={contentRef}
    >
      <ModalBody ref={contentRef} tabIndex={-1} style={{ outline: 'none' }}>
        {kind === 'persons' ? (
          <UnmatchedPersonCandidates
            {...personProps}
            embedded
            inlineMode
            solo
            candidates={persons}
            onDismiss={onClose}
          />
        ) : (
          <UnmatchedEntityCandidates
            {...entityProps}
            embedded
            inlineMode
            solo
            participants={nations}
            organizations={organizations}
            onSkipParticipant={skip}
            onSkipOrganization={skip}
            onDismiss={onClose}
          />
        )}
        <SkipLine type="button" onClick={skip}>
          이 사건에 넣지 않기
        </SkipLine>
      </ModalBody>
    </Modal>
  )
}

const SkipLine = styled.button`
  align-self: flex-start;
  margin-top: 14px;
  padding: 4px 0;
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
