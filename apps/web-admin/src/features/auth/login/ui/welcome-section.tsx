import React from 'react'

import * as S from './welcome-section.styles'

const DEFAULT_APP_TITLE = 'Papyrus'
const RAW_TITLE = import.meta.env.VITE_APP_TITLE?.trim()
const APP_TITLE =
  !RAW_TITLE || RAW_TITLE.toUpperCase() === 'PAPYRUS'
    ? DEFAULT_APP_TITLE
    : RAW_TITLE

export const WelcomeSection: React.FC = React.memo(() => {
  return (
    <S.WelcomeContainer>
      <S.StudioLogoBadge aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
          <defs>
            <linearGradient
              id="login-studio-sparkle"
              x1="2"
              y1="2"
              x2="22"
              y2="22"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#4285f4" />
              <stop offset="55%" stopColor="#8ab4f8" />
              <stop offset="100%" stopColor="#a8c7fa" />
            </linearGradient>
          </defs>
          <path
            d="M12 2.5C12.45 7.4 16.6 11.55 21.5 12C16.6 12.45 12.45 16.6 12 21.5C11.55 16.6 7.4 12.45 2.5 12C7.4 11.55 11.55 7.4 12 2.5Z"
            fill="url(#login-studio-sparkle)"
          />
        </svg>
      </S.StudioLogoBadge>
      <S.WelcomeTitle>
        {APP_TITLE} <span>AI Studio</span>
      </S.WelcomeTitle>
      <S.WelcomeSubtitle>
        계정에 로그인하여 사료 리서치와 역사 아카이브 워크스페이스를 시작하세요
      </S.WelcomeSubtitle>
    </S.WelcomeContainer>
  )
})

WelcomeSection.displayName = 'WelcomeSection'
