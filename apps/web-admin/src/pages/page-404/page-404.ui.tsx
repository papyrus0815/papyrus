import React from 'react'
import { FiArrowLeft } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'

const Container = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 24px;
  box-sizing: border-box;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#f7f7f7')};
`

const Card = styled.div`
  width: 100%;
  max-width: 400px;
  padding: 36px 28px;
  border-radius: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
`

const Code = styled.h1`
  ${DIGIT_DISPLAY}
  margin: 0;
  font-size: 40px;
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Message = styled.p`
  margin: 0 0 12px;
  font-size: 13.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 16px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 0.88;
  }
`

export default function Page404() {
  const navigate = useNavigate()

  return (
    <Container>
      <Card>
        <Code>404</Code>
        <Message>요청하신 페이지를 찾을 수 없습니다.</Message>
        <BackButton type="button" onClick={() => navigate('/')}>
          <FiArrowLeft size={14} /> 홈으로 돌아가기
        </BackButton>
      </Card>
    </Container>
  )
}
