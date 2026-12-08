import styled from 'styled-components'

export const WelcomeContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
`

export const StudioLogoBadge = styled.div`
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(168, 199, 250, 0.12)' : '#e8f0fe'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(168, 199, 250, 0.24)'
        : 'rgba(11, 87, 208, 0.16)'};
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
