import styled from 'styled-components'

export const WelcomeContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  gap: 16px;
`

export const MobileBrandRow = styled.div`
  display: none;
  align-items: center;
  gap: 10px;

  @media (max-width: 959px) {
    display: inline-flex;
  }
`

export const StudioLogoBadge = styled.div`
  width: 32px;
  height: 32px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#f4f4f4'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  flex-shrink: 0;
`

export const MobileBrandName = styled.div`
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};

  span {
    font-weight: 450;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

export const WelcomeHeadingGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 7px;
`

export const WelcomeTitle = styled.h1`
  margin: 0;
  font-size: 23px;
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.25;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;

  @media (max-width: 480px) {
    font-size: 21px;
  }
`

export const WelcomeSubtitle = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 13.5px;
  line-height: 1.55;
  margin: 0;
  word-break: keep-all;
`
