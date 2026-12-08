import styled from 'styled-components'

export const LoginContainer = styled.div`
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
  overflow-x: hidden;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#141414' : '#f7f7f7'};
`

export const LoadingOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(20, 20, 20, 0.85)'
      : 'rgba(247, 247, 247, 0.85)'};
  backdrop-filter: blur(8px);
  gap: 1.25rem;
`

export const Spinner = styled.div`
  width: 40px;
  height: 40px;
  border: 3px solid ${({ theme }) => theme.colors.border.default};
  border-top-color: ${({ theme }) => theme.colors.active};
  border-radius: 50%;
  animation: spin 0.8s linear infinite;

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`

export const LoadingText = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 0.875rem;
`

export const ContentContainer = styled.div`
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 2rem;
  padding-top: max(2rem, env(safe-area-inset-top));
  padding-bottom: max(2rem, env(safe-area-inset-bottom));

  @media (max-width: 480px) {
    padding: 1rem;
  }
`

export const LoginPanel = styled.div`
  position: relative;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1e1e1e' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 16px;
  padding: 40px 36px 36px;
  max-width: 440px;
  width: 100%;
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 16px 48px rgba(0, 0, 0, 0.42)'
      : '0 12px 36px rgba(15, 23, 42, 0.08)'};
  z-index: 1;
  pointer-events: auto;

  * {
    pointer-events: auto;
  }

  display: flex;
  flex-direction: column;
  gap: 28px;

  @media (max-width: 480px) {
    padding: 28px 20px;
    border-radius: 20px;
    gap: 22px;
  }
`

export const SoundController = styled.div`
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1e1e1e' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 999px;
  padding: 6px 14px 6px 10px;
  box-shadow: 0 4px 14px ${({ theme }) => theme.colors.shadow.sm};

  @media (max-width: 480px) {
    padding: 6px;
    gap: 0;
  }
`

export const SoundButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  padding: 4px;
  border-radius: 999px;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
  flex-shrink: 0;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const VolumeSlider = styled.input`
  width: 84px;
  height: 4px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.border.default};
  outline: none;
  -webkit-appearance: none;
  appearance: none;
  cursor: pointer;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.active};
    cursor: pointer;
  }

  &::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.active};
    cursor: pointer;
    border: none;
  }

  @media (max-width: 480px) {
    display: none;
  }
`
