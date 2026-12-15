import { useEffect } from 'react'

import { motion } from 'framer-motion'
import {
  FiClock,
  FiCpu,
  FiGlobe,
  FiMoon,
  FiSun,
  FiVolume2,
  FiVolumeX,
} from 'react-icons/fi'

import { LoginFormFeature, WelcomeSection } from '@/features/auth/login'
import {
  LOGIN_APP_TITLE,
  StudioSparkleMark,
} from '@/features/auth/login/ui/welcome-section'
import loginBgm from '@/shared/assets/sound/login bgm.mp3'
import { useBgm } from '@/shared/hooks/use-bgm.hook'
import { useBackgroundStore } from '@/shared/store/background.store'
import { useThemeStore } from '@/shared/styles/theme.store'

import * as S from './login-page.styles'

const STUDIO_CAPABILITIES = [
  {
    code: '01',
    icon: FiClock,
    title: '사건 · 인과 연표 아카이브',
    description:
      '단일·묶음 사건 계층과 조약·선전포고, 참여 진영, 시간순 서술 단락을 정본으로 연결합니다.',
  },
  {
    code: '02',
    icon: FiGlobe,
    title: '국가 · 강역 · 인물 계보',
    description:
      '시대별 영토 이전 지도와 헌정 체제·내각·재위, 인물 생애 연대기를 한 흐름으로 탐색합니다.',
  },
  {
    code: '03',
    icon: FiCpu,
    title: '근거 기반 AI 리서치 스튜디오',
    description:
      '아카이브 정본과 사료 출처를 교차 검증하여 서술·빈칸·영토 초안을 보조합니다.',
  },
] as const

export default function LoginPage() {
  const setBackgroundEnabled = useBackgroundStore((state) => state.setEnabled)
  const { mode, toggleTheme } = useThemeStore()

  const { volume, isMuted, handleVolumeChange, handleMuteToggle } = useBgm({
    src: loginBgm,
    initialVolume: 0.1,
  })

  useEffect(() => {
    setBackgroundEnabled(false)
  }, [setBackgroundEnabled])

  const volumePercent = isMuted ? 0 : Math.round(volume * 100)

  return (
    <S.LoginShell>
      {/* 좌측: 브랜드 · 역사 아카이브 스튜디오 브리프 (데스크톱 분할) */}
      <S.BrandColumn aria-label="Papyrus AI Studio 소개">
        <S.BrandGridBackdrop aria-hidden="true" />

        <S.BrandHeader>
          <S.BrandIdentity>
            <S.BrandEmblem aria-hidden="true">
              <StudioSparkleMark size={17} />
            </S.BrandEmblem>
            <S.BrandWordmark>
              {LOGIN_APP_TITLE} <span>AI Studio</span>
            </S.BrandWordmark>
          </S.BrandIdentity>
          <S.BrandTag>ARCHIVE WORKSPACE</S.BrandTag>
        </S.BrandHeader>

        <S.BrandHeroBody>
          <S.EyebrowPill>HISTORICAL KNOWLEDGE &amp; AI RESEARCH</S.EyebrowPill>
          <S.ShowcaseTitle>
            사료와 연표를 하나의 맥락으로 연결하는 역사 아카이브 워크스페이스
          </S.ShowcaseTitle>
          <S.ShowcaseLead>
            사건·국가 강역·인물 계보·조약 데이터를 구조화된 정본으로 축적하고,
            근거 기반 AI 도구로 리서치와 서술을 이어갑니다.
          </S.ShowcaseLead>

          <S.CapabilityLedger aria-label="핵심 워크스페이스 구성">
            {STUDIO_CAPABILITIES.map((capability) => {
              const IconComponent = capability.icon
              return (
                <S.CapabilityRow key={capability.code}>
                  <S.CapabilityIndex aria-hidden="true">
                    {capability.code}
                  </S.CapabilityIndex>
                  <S.CapabilityBody>
                    <S.CapabilityTitleRow>
                      <IconComponent size={14} aria-hidden="true" />
                      <strong>{capability.title}</strong>
                    </S.CapabilityTitleRow>
                    <S.CapabilityDesc>{capability.description}</S.CapabilityDesc>
                  </S.CapabilityBody>
                </S.CapabilityRow>
              )
            })}
          </S.CapabilityLedger>
        </S.BrandHeroBody>

        <S.BrandFooter>
          <span>CHRONOLOGY · CARTOGRAPHY · PROSOPOGRAPHY</span>
          <span>{LOGIN_APP_TITLE.toUpperCase()} STUDIO</span>
        </S.BrandFooter>
      </S.BrandColumn>

      {/* 우측: 인증 스테이지 + 상단 테마·사운드 유틸리티 */}
      <S.AuthColumn>
        <S.TopUtilityBar aria-label="화면 및 사운드 설정">
          <S.UtilityButton
            type="button"
            onClick={toggleTheme}
            aria-label={
              mode === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
            }
            title={mode === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
          >
            {mode === 'dark' ? (
              <FiSun size={14} aria-hidden="true" />
            ) : (
              <FiMoon size={14} aria-hidden="true" />
            )}
            <span>{mode === 'dark' ? '라이트' : '다크'}</span>
          </S.UtilityButton>

          <S.SoundControlCluster>
            <S.SoundButton
              onClick={handleMuteToggle}
              type="button"
              aria-label={isMuted ? '배경음악 켜기' : '배경음악 끄기'}
              aria-pressed={isMuted}
              title={
                isMuted
                  ? '배경음악 켜기'
                  : `배경음악 끄기 (${volumePercent}%)`
              }
            >
              {isMuted ? (
                <FiVolumeX size={15} aria-hidden="true" />
              ) : (
                <FiVolume2 size={15} aria-hidden="true" />
              )}
            </S.SoundButton>
            <S.VolumeSlider
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              aria-label="배경음악 볼륨"
            />
          </S.SoundControlCluster>
        </S.TopUtilityBar>

        <S.AuthStage>
          <S.LoginPanel
            as={motion.div}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <WelcomeSection />
            <LoginFormFeature />
          </S.LoginPanel>
        </S.AuthStage>

        <S.AuthFooterNote>
          <span>Authorized Workspace Access Only</span>
        </S.AuthFooterNote>
      </S.AuthColumn>
    </S.LoginShell>
  )
}
