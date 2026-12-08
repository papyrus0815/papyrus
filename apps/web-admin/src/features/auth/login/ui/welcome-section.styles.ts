import styled from 'styled-components'

export const WelcomeContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
`

export const StudioLogoBadge = styled.div`
  width: 46px;
  height: 46px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#262626' : '#f2f2f2'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  margin-bottom: 4px;
`

export const WelcomeTitle = styled.h1`
  margin: 0;
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;

  span {
    font-weight: 400;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  @media (max-width: 480px) {
    font-size: 21px;
  }
`

export const WelcomeSubtitle = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 13.5px;
  line-height: 1.55;
  margin: 0;
  max-width: 340px;
  word-break: keep-all;
`
