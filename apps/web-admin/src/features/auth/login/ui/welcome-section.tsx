import React from 'react'

import * as S from './welcome-section.styles'

const DEFAULT_APP_TITLE = 'Papyrus'
const RAW_TITLE = import.meta.env.VITE_APP_TITLE?.trim()
export const LOGIN_APP_TITLE =
  !RAW_TITLE || RAW_TITLE.toUpperCase() === 'PAPYRUS'
    ? DEFAULT_APP_TITLE
    : RAW_TITLE

export function StudioSparkleMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.5C12.45 7.4 16.6 11.55 21.5 12C16.6 12.45 12.45 16.6 12 21.5C11.55 16.6 7.4 12.45 2.5 12C7.4 11.55 11.55 7.4 12 2.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

export const WelcomeSection: React.FC = React.memo(() => {
  return (
    <S.WelcomeContainer>
      <S.MobileBrandRow>
        <S.StudioLogoBadge aria-hidden="true">
          <StudioSparkleMark size={16} />
        </S.StudioLogoBadge>
        <S.MobileBrandName>
          {LOGIN_APP_TITLE} <span>AI Studio</span>
        </S.MobileBrandName>
      </S.MobileBrandRow>

      <S.WelcomeHeadingGroup>
        <S.WelcomeTitle>워크스페이스 로그인</S.WelcomeTitle>
        <S.WelcomeSubtitle>
          계정 정보를 입력해 사료 리서치와 역사 아카이브 스튜디오에 접속하세요.
        </S.WelcomeSubtitle>
      </S.WelcomeHeadingGroup>
    </S.WelcomeContainer>
  )
})

WelcomeSection.displayName = 'WelcomeSection'
