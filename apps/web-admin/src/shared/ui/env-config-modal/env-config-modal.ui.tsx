import React from 'react'
import styled from 'styled-components'
import { Z_INDEX, OVERLAY_STYLES } from '@/shared/styles/z-index'
import { glassCardMixin } from '@/shared/styles/mixins'

const ModalOverlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: ${OVERLAY_STYLES.BACKGROUND};
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: ${Z_INDEX.MODAL_OVERLAY};
`

const ModalContent = styled.div`
  ${({ theme }) => glassCardMixin(theme)}
  padding: 1.75rem;
  border-radius: 8px;
  max-width: 500px;
  width: 90%;
`

const Title = styled.h2`
  color: ${({ theme }) => theme.colors.error};
  font-size: 1.25rem;
  font-weight: 700;
  margin-bottom: 0.875rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
`

const Message = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.6;
  margin-bottom: 1.25rem;
`

const CodeBlock = styled.pre`
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  padding: 0.875rem 1rem;
  border-radius: 6px;
  margin: 1rem 0;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8125rem;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ActionButton = styled.button`
  background: #dc2626;
  color: #ffffff;
  padding: 0.625rem 1.25rem;
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
  margin-right: 0.5rem;

  &:hover {
    background: #b91c1c;
  }
`

const SecondaryButton = styled.button`
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 0.625rem 1.25rem;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.background.tertiary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

interface EnvConfigModalProps {
  missingEnvKeys: string[]
  onClose?: () => void
  onReload?: () => void
}

export function EnvConfigModal({
  missingEnvKeys,
  onClose,
  onReload,
}: EnvConfigModalProps) {
  const handleReload = () => {
    window.location.reload()
  }

  return (
    <ModalOverlay>
      <ModalContent>
        <Title>⚠️ 환경 변수 설정 필요</Title>

        <Message>
          애플리케이션 실행에 필요한 환경 변수가 설정되지 않았습니다. 다음 환경
          변수들을 설정해주세요:
        </Message>

        <CodeBlock>
          {missingEnvKeys.map((key) => `${key}=your_value_here`).join('\n')}
        </CodeBlock>

        <Message>
          <strong>설정 방법:</strong>
          <br />
          1. <code>apps/web/.env</code> 파일을 생성하세요
          <br />
          2. 위의 환경 변수들을 추가하세요
          <br />
          3. 개발 서버를 재시작하세요
        </Message>

        <div>
          <ActionButton onClick={onReload || handleReload}>
            새로고침
          </ActionButton>
          {onClose && (
            <SecondaryButton onClick={onClose}>무시하고 계속</SecondaryButton>
          )}
        </div>
      </ModalContent>
    </ModalOverlay>
  )
}

export default EnvConfigModal
