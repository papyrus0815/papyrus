import styled from 'styled-components'

const MONO =
  "'IBM Plex Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace"

export const LoginShell = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
  display: grid;
  grid-template-columns: minmax(460px, 1.06fr) minmax(420px, 0.94fr);
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#141414' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 959px) {
    grid-template-columns: minmax(0, 1fr);
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#141414' : '#fafafa'};
  }
`

/* ─── 좌측 브랜드 · 아카이브 소개 컬럼 ─── */

export const BrandColumn = styled.section`
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: clamp(28px, 4vh, 40px) clamp(32px, 4.5vw, 56px);
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#181818' : '#f7f7f7'};
  border-right: 1px solid ${({ theme }) => theme.colors.border.default};
  overflow: hidden;

  @media (max-width: 959px) {
    display: none;
  }
`

export const BrandGridBackdrop = styled.div`
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: ${({ theme }) =>
    theme.mode === 'dark'
      ? `linear-gradient(to right, rgba(255, 255, 255, 0.028) 1px, transparent 1px),
         linear-gradient(to bottom, rgba(255, 255, 255, 0.028) 1px, transparent 1px)`
      : `linear-gradient(to right, rgba(0, 0, 0, 0.032) 1px, transparent 1px),
         linear-gradient(to bottom, rgba(0, 0, 0, 0.032) 1px, transparent 1px)`};
  background-size: 40px 40px;
  mask-image: radial-gradient(
    ellipse 85% 75% at 35% 45%,
    #000 35%,
    transparent 100%
  );
`

export const BrandHeader = styled.header`
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`

export const BrandIdentity = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`

export const BrandEmblem = styled.div`
  width: 32px;
  height: 32px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
`

export const BrandWordmark = styled.div`
  font-size: 15.5px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};

  span {
    font-weight: 450;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

export const BrandTag = styled.span`
  font-family: ${MONO};
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  padding: 4px 8px;
  border-radius: 5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1f1f1f' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
`

export const BrandHeroBody = styled.div`
  position: relative;
  z-index: 1;
  max-width: 500px;
  margin: auto 0;
  padding: 32px 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
`

export const EyebrowPill = styled.span`
  font-family: ${MONO};
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.07em;
  padding: 4px 9px;
  border-radius: 5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#212121' : '#ffffff'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
`

export const ShowcaseTitle = styled.h2`
  margin: 0;
  font-size: clamp(24px, 2.35vw, 31px);
  font-weight: 650;
  line-height: 1.32;
  letter-spacing: -0.03em;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
`

export const ShowcaseLead = styled.p`
  margin: 0;
  font-size: 14px;
  line-height: 1.65;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

export const CapabilityLedger = styled.div`
  width: 100%;
  margin-top: 8px;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#141414' : '#ffffff'};
  overflow: hidden;
`

export const CapabilityRow = styled.div`
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  padding: 14px 16px;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border.default};
  }
`

export const CapabilityIndex = styled.span`
  font-family: ${MONO};
  font-size: 11px;
  font-weight: 600;
  line-height: 20px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const CapabilityBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const CapabilityTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  color: ${({ theme }) => theme.colors.text.primary};

  svg {
    color: ${({ theme }) => theme.colors.text.secondary};
    flex-shrink: 0;
  }

  strong {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.35;
  }
`

export const CapabilityDesc = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

export const BrandFooter = styled.footer`
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-family: ${MONO};
  font-size: 10.5px;
  letter-spacing: 0.06em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/* ─── 우측 인증 스테이지 컬럼 ─── */

export const AuthColumn = styled.main`
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 100vh;
  min-height: 100dvh;
  padding: max(20px, env(safe-area-inset-top)) clamp(20px, 4vw, 44px)
    max(20px, env(safe-area-inset-bottom));
`

export const TopUtilityBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
`

export const UtilityButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    border-color: ${({ theme }) => theme.colors.border.medium};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const SoundControlCluster = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px 0 6px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};

  @media (max-width: 480px) {
    padding: 0 5px;
    gap: 0;
  }
`

export const SoundButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background-color 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const VolumeSlider = styled.input`
  width: 68px;
  height: 3px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.border.default};
  outline: none;
  -webkit-appearance: none;
  appearance: none;
  cursor: pointer;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.text.primary};
    cursor: pointer;
  }

  &::-moz-range-thumb {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.text.primary};
    cursor: pointer;
    border: none;
  }

  @media (max-width: 480px) {
    display: none;
  }
`

export const AuthStage = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 24px 0;
`

export const LoginPanel = styled.div`
  width: 100%;
  max-width: 384px;
  display: flex;
  flex-direction: column;
  gap: 24px;

  @media (max-width: 959px) {
    max-width: 408px;
    padding: 28px 24px;
    border-radius: 8px;
    border: 1px solid ${({ theme }) => theme.colors.border.default};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1a1a1a' : '#ffffff'};
  }

  @media (max-width: 480px) {
    padding: 24px 18px;
    gap: 20px;
  }
`

export const AuthFooterNote = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: ${MONO};
  font-size: 10.5px;
  letter-spacing: 0.05em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
