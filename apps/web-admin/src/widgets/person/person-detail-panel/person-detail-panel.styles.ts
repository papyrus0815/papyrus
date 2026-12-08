/**
 * person-detail-panel 스타일 — 컴포넌트에서 분리.
 * 변경 시 person-detail-panel.tsx의 import 함께 확인.
 */
import { motion } from 'framer-motion'
import styled, { css } from 'styled-components'

import { glassCardMixin } from '@/shared/styles/mixins'
import { OVERLAY_STYLES, Z_INDEX } from '@/shared/styles/z-index'
import { RichTextReadView } from '@/shared/ui/rich-text-read-view'
import {
  type InfluenceTier,
  getInfluenceTierGradient,
} from '@/shared/lib/influence-tier'

import { subSectionSeam } from './sub-section-seam'

export const BioMentionModalOverlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  -webkit-backdrop-filter: ${OVERLAY_STYLES.BACKDROP_FILTER};
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
`

export const BioMentionModalPanel = styled(motion.div)`
  /* 공용 glassCardMixin — 다른 모달(공용 ModalBox)과 톤 일치 (다크: rgba(20,20,20,0.92)) */
  ${({ theme }) => glassCardMixin(theme)}
  position: relative;
  border-radius: 16px;
  width: 100%;
  max-width: 740px;
  height: 68vh;
  min-height: 400px;
  max-height: 78vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  z-index: ${Z_INDEX.MODAL_CONTENT};
`

export const BioMentionModalHeader = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  padding: 16px 20px 12px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#fafbfc'};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

export const BioMentionModalBack = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 600;
  border: none;
  border-radius: 10px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#f1f5f9'};
  transition:
    color 0.15s ease,
    background 0.15s ease;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.tertiary};
  }
`

export const BioMentionModalTitle = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 18px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const BioMentionModalOpenDetail = styled.a`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 10px;
  cursor: pointer;
  text-decoration: none;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#a8c7fa' : '#0842a0'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(26, 115, 232,0.14)'
      : 'rgba(26, 115, 232,0.08)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232,0.3)' : 'rgba(26, 115, 232,0.2)'};
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
  &:hover {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#c2e7ff' : '#0842a0')};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(26, 115, 232,0.22)'
        : 'rgba(26, 115, 232,0.14)'};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232,0.5)' : 'rgba(26, 115, 232,0.35)'};
  }
  &:active {
    transform: translateY(1px);
  }
`

export const BioMentionModalClose = styled.button`
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#fff'};
  border-radius: 50%;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    color 0.2s ease,
    background 0.2s ease,
    box-shadow 0.2s ease;
  box-shadow: none;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => theme.colors.background.tertiary};
    box-shadow: none;
  }
  &:active {
    transform: scale(0.97);
  }
`

export const BioMentionModalBody = styled.div`
  overflow: auto;
  flex: 1;
  min-height: 280px;
  padding: 20px 24px 32px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#ffffff'};
  &::-webkit-scrollbar {
    width: 8px;
  }
  &::-webkit-scrollbar-track {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#f8fafc'};
    border-radius: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.2)' : '#cbd5e1'};
    border-radius: 4px;
  }
`

export const BioTermTooltipOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  background: transparent;
`

export const BioTermTooltipPopover = styled.div<{ $x: number; $y: number }>`
  position: fixed;
  left: ${({ $x }) => $x}px;
  top: ${({ $y }) => $y}px;
  transform: translate(12px, 12px);
  max-width: 360px;
  padding: 14px 18px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(30, 30, 30, 0.96)' : '#fff'};
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'transparent'};
  box-shadow: none;
  z-index: ${Z_INDEX.MODAL_CONTENT};
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.primary};
  strong {
    display: block;
    margin-bottom: 6px;
    font-size: 12px;
    color: #0d9488;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

export const BioDynastyTooltipPopover = styled.div<{ $x: number; $y: number }>`
  position: fixed;
  left: ${({ $x }) => $x}px;
  top: ${({ $y }) => $y}px;
  transform: translate(12px, 12px);
  max-width: 360px;
  padding: 14px 18px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(30, 30, 30, 0.96)' : '#fff'};
  border-radius: 12px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'transparent'};
  box-shadow: none;
  z-index: ${Z_INDEX.MODAL_CONTENT};
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.primary};
  strong {
    display: block;
    margin-bottom: 6px;
    font-size: 12px;
    color: #1a73e8;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

/**
 * ── 개요 디자인 체계 ──
 * 개요의 섹션 머리와 버튼이 섹션마다 따로 놀았다(실측 버튼 스타일 12종: 높이 17~38px,
 * 모서리 0·7·8·9·10·12·999px, 인디고 틴트·보라 틴트·그라데이션 채움·회색 테두리가 섞임).
 * 여기 두 가지가 단일 출처다 — 개요에 섹션을 더할 때는 이 둘을 쓴다.
 */

/** 섹션 소제목 — 15px 굵게 + 아이콘 타일(24px, 옅은 인디고). 접는 섹션·관계·묶음·능력치가 같은 모양 */
export const sectionHeadingCss = css`
  display: inline-flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};

  /* 직속 아이콘만 타일로 — 접기 화살표(span 안 svg)는 그대로 */
  > svg {
    flex-shrink: 0;
    box-sizing: border-box;
    width: 24px;
    height: 24px;
    padding: 5px;
    border-radius: 7px;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232,0.16)' : 'rgba(26, 115, 232,0.08)'};
  }
`

/**
 * 섹션 액션 버튼 — 사건 상세(EditIconButton)와 동일한 조용한 고스트/헤어라인 규약.
 * 기본 상태에서는 테두리·배경을 비워 본문 읽기를 방해하지 않고, hover 시에만 1px 헤어라인 테두리와
 * 진한 전경색을 드러낸다.
 */
export const sectionActionButtonCss = css`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    color 0.12s ease,
    background 0.12s ease;

  svg {
    flex-shrink: 0;
    width: 12px;
    height: 12px;
  }

  &:hover:not(:disabled) {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)'};
    color: ${({ theme }) => theme.colors.text.primary};
    background: transparent;
  }

  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

export const PanelRoot = styled.div<{ $embed?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
  background: transparent;

  @media (max-width: 968px) {
    padding: ${(p) => (p.$embed ? '0' : '0')};
  }
`

export const TopNavBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 14px;
  margin-bottom: 16px;

  /* 좁은 폭에선 앱 공통 프로필 버블(우상단 고정, 약 48px)이 우측 버튼을 덮었다 — 그만큼 비켜 선다 */
  @media (max-width: 640px) {
    padding-right: 56px;
  }
`

export const TopNavLeft = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`

export const TopNavSep = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
  opacity: 0.5;
  font-size: 12px;
  user-select: none;
`

/**
 * 인물 머리 — 사진 왼쪽 · 이름·정보 오른쪽 가로 배치.
 * (가운데 세로 쌓기일 땐 사진·이름·국가·생몰이 한 줄씩 내려가 본문 전에 ~440px을 먹었다)
 * 좁은 폭(≤640)에서만 다시 가운데 세로로 쌓는다.
 */
export const HeaderRow = styled.header`
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  text-align: left;
  gap: 16px;
  padding: 28px 28px 24px;
  /* 좁은 폭도 가로 배치(작은 사진 왼쪽) — 가운데 세로 쌓기는 사진·이름·국가·생몰이 한 줄씩
     내려가 390px에서 머리 카드만 첫 화면 대부분(약 600px)을 먹었다 */
  @media (max-width: 640px) {
    padding: 18px 16px 16px;
  }
  background: transparent;
`

/**
 * 인물 머리 카드 — 머리(사진·이름) · 핵심 정보 줄(KPI) · 생애 타임라인을 한 상자에.
 *
 * 예전엔 머리만 테두리 상자였고, KPI 줄('성별 남 | 영향력 ★95')은 상자 **밖**에서 위아래
 * 괘선만 가진 채 따로 떠 있었다. 정보는 같은 인물의 요약인데 상자가 갈라 '다른 덩어리'로
 * 읽혔고, 상자 오른쪽 절반은 비어 있었다. 이제 한 상자 안에서 괘선으로만 나눈다.
 */
export const HeroCard = styled.div`
  margin-bottom: 24px;
  border-radius: 20px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};
`

export const HeaderLeft = styled.div`
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 28px;
  min-width: 0;
  width: 100%;
  @media (max-width: 640px) {
    gap: 14px;
  }
`

export const AvatarButton = styled.button<{ $loading?: boolean }>`
  position: relative;
  width: 120px;
  height: 120px;
  /* 좁은 폭은 사진이 이름 위에 서므로(세로 쌓기) 한 단 줄여 첫 화면에 탭까지 들어오게 */
  @media (max-width: 640px) {
    width: 64px;
    height: 64px;
  }
  border-radius: 9999px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 44px;
  font-weight: 700;
  cursor: ${({ $loading }) => ($loading ? 'wait' : 'pointer')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : '#e2e8f0'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.6)' : '#94a3b8'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#f1f5f9'};
  padding: 0;
  transition: border-color 0.2s;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.3)' : '#94a3b8'};
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
  }

  svg {
    opacity: 0.9;
  }

  &:hover > span {
    opacity: 1;
  }
`

export const AvatarOverlay = styled.span`
  position: absolute;
  inset: 0;
  border-radius: 9999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.42);
  color: #fff;
  opacity: 0;
  transition: opacity 0.18s ease;
  pointer-events: none;
`

export const AvatarSpinner = styled.span`
  width: 22px;
  height: 22px;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: avatarSpin 0.7s linear infinite;
  @keyframes avatarSpin {
    to { transform: rotate(360deg); }
  }
`

export const HeaderTitleBlock = styled.div`
  min-width: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding-top: 6px;
  @media (max-width: 640px) {
    padding-top: 0;
  }
`

export const PageTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  flex-wrap: wrap;
`

export const CountryFlagImg = styled.img`
  width: 22px;
  height: 15px;
  object-fit: cover;
  border-radius: 3px;
  flex-shrink: 0;
  box-shadow: none;
`

export const CountryBracket = styled.span`
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 8px;
  letter-spacing: 0.02em;
  color: #1a73e8;
  background: rgba(26, 115, 232, 0.1);
  border: 1px solid rgba(26, 115, 232, 0.2);
`

export const DetailCountryRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 4px 12px 4px 8px;
  border-radius: 100px;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.1);
          &:hover {
            background: rgba(255,255,255,0.10);
            border-color: rgba(255,255,255,0.18);
          }
        `
      : css`
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          &:hover {
            background: #e2e8f0;
            border-color: #cbd5e1;
          }
        `}
`

export const DetailCountryFlagEmoji = styled.span`
  font-size: 16px;
  line-height: 1;
  flex-shrink: 0;
`

export const DetailCountryName = styled.span`
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(203,213,225,0.9)' : '#475569'};
`

export const PageTitle = styled.h1`
  margin: 0;
  font-size: 30px;
  font-weight: 800;
  letter-spacing: -0.6px;
  line-height: 1.2;
  text-align: inherit;
  word-break: keep-all;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  @media (max-width: 640px) {
    font-size: 19px;
    white-space: normal;
  }
`

export const MonarchTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
`

export const MonarchCrownIcon = styled.span`
  font-size: 13px;
  line-height: 1;
  flex-shrink: 0;
`

export const MonarchNameLabel = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(251,191,36,0.9)' : 'rgba(160,110,0,0.95)'};
  letter-spacing: 0.02em;
`

export const MonarchPositionBadge = styled.span`
  font-size: 10px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 100px;
  letter-spacing: 0.02em;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(251,191,36,0.85)' : 'rgba(140,95,0,0.9)'};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(251,191,36,0.12)' : 'rgba(251,191,36,0.18)'};
  border: 1px solid ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(251,191,36,0.25)' : 'rgba(251,191,36,0.4)'};
`

export const PageSubtitleInline = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font-size: 14px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.secondary : '#64748b'};

  svg {
    color: #1a73e8;
    flex-shrink: 0;
  }
`

export const PageSubtitle = styled.p`
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.5;
  /* 좁은 폭에서 '(향년 78 / 세)'처럼 낱말 중간에서 쪼개지지 않게 — 공백에서만 줄바꿈 */
  word-break: keep-all;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const RegisteredByline = styled.p`
  /* 관리용 정보 — 좁은 폭에선 머리 카드 높이(첫 화면)를 지키려 내린다 */
  @media (max-width: 640px) {
    display: none;
  }
  margin: 8px 0 0;
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const NameMetaBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
`

export const NameMetaRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
`

export const NameMetaLabel = styled.span`
  flex: 0 0 36px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const NameMetaValue = styled.span`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

export const NameMetaOriginal = styled(NameMetaValue)`
  font-family: 'Noto Serif KR', 'Source Han Serif', serif;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.02em;
`

export const NicknameRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  /* 좁은 폭에서 머리 블록이 가운데 정렬(align-items:center)이면 이 줄이 내용 폭으로 늘어나
     머리 카드 밖으로 삐져나갔다(390px 실측) — 부모 폭에 묶고, 칩 안 사유가 말줄임되게 한다 */
  max-width: 100%;
`

export const NicknameChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.10)' : 'rgba(26, 115, 232, 0.07)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.22)' : 'rgba(26, 115, 232, 0.15)'};
`

export const NicknameType = styled.span`
  /* 좁은 칩에서 '애칭'이 '애 / 칭'으로 세로로 쪼개졌다 — 라벨·값은 줄바꿈하지 않고 사유만 말줄임 */
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const NicknameValue = styled.span`
  flex-shrink: 0;
  white-space: nowrap;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

/** 별칭 이유·유래 — 칩 안 값 뒤 muted 접미. 길면 말줄임(전문은 title 툴팁). */
export const NicknameReason = styled.span`
  max-width: 220px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  &::before {
    content: '· ';
  }
`

export const BackToListButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 2px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.14s ease;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: 2px;
    border-radius: 4px;
  }
`

export const OutlineButton = styled.button`
  ${sectionActionButtonCss}
`

export const DeleteButton = styled.button`
  ${sectionActionButtonCss}

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.error};
    border-color: ${({ theme }) => theme.colors.error};
  }
`

/* ── 삭제 확인 모달 ────────────────────────────────────────────── */

export const DeleteConfirmOverlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(8px);
  z-index: ${Z_INDEX.MODAL_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
`

export const DeleteConfirmDialog = styled(motion.div)`
  width: 100%;
  max-width: 380px;
  border-radius: 20px;
  padding: 32px 28px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  z-index: ${Z_INDEX.MODAL_CONTENT};
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(28, 28, 32, 0.97);
          border: 1px solid rgba(239, 68, 68, 0.2);
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
        `
      : css`
          background: #ffffff;
          border: 1px solid rgba(239, 68, 68, 0.15);
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.18);
        `}
`

export const DeleteConfirmIconWrap = styled.div`
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 16px;
  color: #ef4444;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.22);
        `
      : css`
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.18);
        `}
`

export const DeleteConfirmTitle = styled.h2`
  margin: 0 0 6px;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const DeleteConfirmPersonName = styled.p`
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 600;
  color: #ef4444;
`

export const DeleteConfirmDesc = styled.p`
  margin: 0 0 24px;
  font-size: 13px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const DeleteConfirmActions = styled.div`
  display: flex;
  gap: 10px;
  width: 100%;
`

export const DeleteConfirmCancelBtn = styled.button`
  flex: 1;
  padding: 12px 0;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: ${theme.colors.text.primary};
          &:hover:not(:disabled) { background: rgba(255, 255, 255, 0.12); }
        `
      : css`
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          color: #475569;
          &:hover:not(:disabled) { background: #e9eef5; }
        `}
`

export const DeleteConfirmDeleteBtn = styled.button<{ $loading?: boolean }>`
  flex: 1;
  padding: 12px 0;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
  border: none;
  background: #ef4444;
  color: #ffffff;
  opacity: ${({ $loading }) => ($loading ? 0.7 : 1)};
  &:disabled { cursor: not-allowed; }
  &:hover:not(:disabled) {
    background: #dc2626;
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(239, 68, 68, 0.35);
  }
`

/**
 * 인물 핵심 정보 대시보드 — 헤더 아래 한 줄.
 * 카드 중첩 없이, 하나의 줄(divider) 안에서 라벨 위 / 값 아래 형식으로
 * 균등하게 나열. 정보가 적어도 빈약해 보이지 않도록 큰 타이포 + 넉넉한 패딩.
 */
export const KpiStrip = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 0;
  padding: 14px 0;
  /* 머리 카드(HeroCard) 안 — 위 괘선 하나로 머리와 나눈다(아래는 카드 테두리 또는 타임라인 괘선) */
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};

  &:empty {
    display: none;
  }
`

export const KpiItem = styled.div`
  /* 내용 폭만큼 — 항목이 2~3개뿐인 인물에서 칸이 화면 전체로 벌어지지 않게 */
  flex: 0 1 auto;
  min-width: 120px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 4px;
  padding: 4px 32px 4px 20px;
  text-align: left;

  /* 첫 칸은 머리 글줄과 왼쪽 선을 맞춘다 */
  &:first-child {
    padding-left: 28px;
  }

  & + & {
    border-left: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#e2e8f0'};
  }
  @media (max-width: 760px) {
    flex: 1 1 33.333%;
    min-width: 0;
    padding: 10px 12px;
    &:nth-child(3n+1) {
      border-left: none;
    }
  }
  /* 390px에서도 3칸 한 줄 — 값이 '남'·'약 36년'·'★72'처럼 짧아 50%(두 줄)로 쪼갤 이유가 없었다 */
  @media (max-width: 480px) {
    padding: 8px 10px;
  }
`

export const KpiLabel = styled.span`
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#94a3b8'};
`

export const KpiValue = styled.span`
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.4px;
  line-height: 1.15;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  word-break: keep-all;
`

export const KpiSubValue = styled.span`
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: -0.01em;
`

export const KpiLink = styled.button`
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
  text-align: inherit;
  letter-spacing: inherit;
  transition: color 0.15s ease;
  &:hover {
    color: #1a73e8;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: 2px;
    border-radius: 4px;
  }
`

export const SectionLabel = styled.div`
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: #1a73e8;
`

export const SectionLabelRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
`

export const FamilyBadgeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
`

export const FamilyBadge = styled.span`
  display: inline-flex;
  align-items: center;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.005em;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.045)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.secondary : '#475569'};
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;

  &:is(button) {
    cursor: pointer;
    &:hover {
      border-color: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(168, 199, 250,0.45)' : 'rgba(26, 115, 232,0.32)'};
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(26, 115, 232,0.14)' : 'rgba(26, 115, 232,0.08)'};
      color: ${({ theme }) => (theme.mode === 'dark' ? '#c2e7ff' : '#0842a0')};
    }
    &:focus-visible {
      outline: 2px solid #1a73e8;
      outline-offset: 2px;
    }
  }
`

/** 개요 탭 섹션 래퍼 — 섹션 간 일관된 수직 리듬 (divider 대체) */
export const OverviewSections = styled.div`
  display: flex;
  flex-direction: column;
  gap: 28px;
  /* 묶음(장) 번호 — OverviewClusterLabel이 01·02…를 매긴다. 조건부 묶음이 빠져도 번호가 이어진다 */
  counter-reset: person-chapter;

  /* 접힌(닫힌) 접이식 섹션이 연달아 올 때만 간격을 당긴다 — 열린 섹션끼리는 정상 간격(28px) 유지 */
  & > [data-collapsible][data-open='false'] + [data-collapsible] {
    margin-top: -14px;
  }
`

/** 개요 4클러스터(생애·요약 / 이력·활동 / 관계 / 소속·맥락) 구분 라벨 — 라벨 + 우측 divider 선.
    위쪽에 여백을 더하고 아래쪽을 당겨(margin) 라벨이 뒤따르는 섹션 묶음에 붙어 보이게 한다. */
export const OverviewClusterLabel = styled.div`
  /*
   * 장(章) 머리 — 묶음 사이 경계. 예전엔 18px 제목 + 오른쪽 가는 선뿐이라 소제목(14px)과 위계 차가
   * 작았고, 재임 카드 15장이 이어지면 어디까지가 한 묶음인지 읽히지 않았다.
   * 이제 위에 넉넉한 숨(48px) + 전폭 괘선 + 장 번호 배지(01·02…) + 20px 제목으로 '새 장'을 연다.
   */
  counter-increment: person-chapter;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 24px 0 -10px;
  padding-top: 28px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e2e8f0')};
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: ${({ theme }) => theme.colors.text.primary};
  /* 고정 내비(축약 머리 + 탭 + 섹션 칩) 아래로 착지 */
  scroll-margin-top: var(--person-sticky-offset, 16px);

  &::before {
    content: counter(person-chapter, decimal-leading-zero);
    flex-shrink: 0;
    padding: 3px 7px;
    border-radius: 6px;
    font-family: ui-monospace, 'SF Mono', Menlo, monospace;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#c2e7ff' : '#0842a0')};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232,0.2)' : 'rgba(26, 115, 232,0.1)'};
  }

  /* 첫 장은 고정 내비 바로 밑이라 괘선·숨을 두지 않는다 */
  &:first-child {
    margin-top: 0;
    padding-top: 0;
    border-top: none;
  }
`

/** 개요 점프 내비(UX8) — 사건 상세 RailNavItem 톤의 평문 수평 앵커 행(알약 상자 중첩 제거). */
export const OverviewJumpNav = styled.nav`
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 0;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)')};
`

export const OverviewJumpChip = styled.button<{ $active?: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 8px 10px 7px;
  font: inherit;
  font-size: 12.5px;
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  border: none;
  border-radius: 0;
  background: transparent;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;
  transition: color 0.14s ease;

  &:hover,
  &:focus-visible {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: -2px;
    border-radius: 4px;
  }

  /* 지금 읽고 있는 묶음 — 고정 내비에서 '여기가 어디인가'를 말한다 */
  ${({ $active, theme }) =>
    $active &&
    css`
      &::after {
        content: '';
        position: absolute;
        left: 8px;
        right: 8px;
        bottom: -1px;
        height: 2px;
        border-radius: 999px;
        background: ${theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'};
      }
    `}
`

/**
 * 고정 내비 — 축약 머리 · 탭 · (개요) 섹션 칩을 한 덩어리로 스크롤 상단에 붙인다.
 *
 * 예전엔 탭과 섹션 칩이 본문과 함께 흘러가 버려서, 조프르(개요 9,835px)처럼 긴 인물은
 * 5,000px 지점에서 '지금 어느 묶음인가'도, 다른 묶음으로 가는 길도 없었다(맨 위로 되돌아가야 했다).
 * 배경은 지면색(background.primary) 그대로 — 불투명해야 밑으로 지나가는 글자가 비치지 않는다.
 * 임베드 모달은 유리 표면이라 지면색이 맞지 않고 짧아서 고정하지 않는다($sticky=false).
 */
export const StickyNavBar = styled.div<{ $sticky: boolean; $raised: boolean }>`
  margin-bottom: 20px;
  background: ${({ theme }) => theme.colors.background.primary};
  transition: box-shadow 0.18s ease;
  ${({ $sticky }) =>
    $sticky &&
    css`
      position: sticky;
      top: 0;
      z-index: 6;
    `}
  /* 실제로 떠 있을 때(머리 카드가 지나간 뒤)만 아래 그림자 — 맨 위에서까지 그리면 탭 밑에 이유 없는 그늘이 진다 */
  ${({ $sticky, $raised, theme }) =>
    $sticky &&
    $raised &&
    css`
      box-shadow: 0 8px 12px -12px
        ${theme.mode === 'dark' ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.25)'};
    `}
`

/**
 * 축약 머리 — 머리 카드가 화면 밖으로 나가면 고정 내비 위에 한 줄(사진·이름·생몰)로 나타난다.
 * 높이 0 ↔ 자기 높이를 grid-rows 0fr/1fr로 전환(높이 값을 하드코딩하지 않는다).
 */
export const CompactIdentity = styled.div<{ $visible: boolean }>`
  display: grid;
  grid-template-rows: ${({ $visible }) => ($visible ? '1fr' : '0fr')};
  transition: grid-template-rows 0.18s ease;

  > div {
    overflow: hidden;
    min-height: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

export const CompactIdentityRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0 2px;
  min-width: 0;

  img,
  > span:first-child {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    object-fit: cover;
    object-position: top center;
  }
`

export const CompactIdentityAvatarFallback = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => theme.colors.background.tertiary};
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const CompactIdentityName = styled.span`
  min-width: 0;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const CompactIdentityMeta = styled.span`
  flex-shrink: 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};

  @media (max-width: 480px) {
    display: none;
  }
`

/** 탭 이름 옆 건수 — 사건 상세 TabCount와 동일한 중립 알약 배지 */
export const TabCount = styled.span`
  min-width: 18px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'};
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const OverviewSectionHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* 좁은 폭에서 버튼 라벨이 버튼 안에서 줄바꿈되는 대신 액션 행이 통째로 내려가도록 */
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 14px;
`

export const OverviewSectionHeading = styled.h3`
  ${sectionHeadingCss}
`

export const CountMuted = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'};
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-variant-numeric: tabular-nums;
`

export const InlineActions = styled.div`
  display: inline-flex;
  gap: 6px;
  align-items: center;
`

export const UnifiedActionRow = styled.div`
  display: inline-flex;
  gap: 6px;
`

// ─── 재임·재위 통합 리스트 (플랫 에디토리얼 행) ─────────────────
// 카드 박스를 없앤 단일 서피스 리스트 — 항목은 '행', 형제 사이는 실선 헤어라인,
// 항목 내부 소섹션(승계·행정부·업적)은 점선 seam. 컨테이너 중첩이 구조적으로 불가.
//
// 조판 규약(2026-08-12 가독성 개편): 크기는 11 / 13 / 15 / 17 **4단만** 쓴다.
// 0.5px 단차(10.5·11.5·12.5)는 실질 1단으로 뭉개져 위계를 못 만든다는 실측 근거로 폐기.
// 서사 값(경위·퇴임 부연·비고)은 max-width 68ch — 같은 패널 BioText·DeathNoteText 선례.
export const UnifiedCardList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
`

export const unifiedKindColor = {
  tenure: {
    // 킥커 글리프 디스크 배경(--entry-soft)
    softBg: 'rgba(26, 115, 232,0.1)',
    softBgDark: 'rgba(26, 115, 232,0.18)',
    // 킥커·액센트 팩트 텍스트(--entry-accent)
    text: '#0842a0',
    textDark: '#a8c7fa',
    // hover/focus 라운드 워시(--entry-wash) — 지속 서피스 아님(트랜지언트 하이라이트)
    wash: 'rgba(26, 115, 232,0.05)',
    washDark: 'rgba(168, 199, 250,0.08)',
    // focus-within 링(--entry-ring) — 0.14 알파는 1.1:1로 사실상 안 보였다(WCAG 1.4.11 3:1 요구)
    ring: 'rgba(67,56,202,0.75)',
    ringDark: 'rgba(168, 199, 250,0.75)',
  },
  reign: {
    softBg: 'rgba(20,184,166,0.1)',
    softBgDark: 'rgba(20,184,166,0.18)',
    text: '#0f766e',
    textDark: '#5eead4',
    wash: 'rgba(20,184,166,0.05)',
    washDark: 'rgba(45,212,191,0.08)',
    ring: 'rgba(15,118,110,0.85)',
    ringDark: 'rgba(45,212,191,0.6)',
  },
} as const

/** kind 액센트를 CSS 변수로 1회 계산 — 킥커 글리프 디스크·액센트 텍스트·hover 워시·
    focus 링이 전부 이 변수를 읽는다 (AchievementSection의 --ach-* 패턴과 동형). */
export const UnifiedCard = styled.li<{ $kind: 'tenure' | 'reign' }>`
  /*
   * 편집 도구는 카드에 손이 닿을 때만 — 재임 15건인 인물에서 '✎'와 '+ 업적·한일 추가'가
   * 15번씩 상시로 서서 읽는 화면을 편집 화면처럼 만들었다. opacity만 내려 자리는 지키고
   * (hover 때 레이아웃이 흔들리지 않게) 키보드 포커스가 들어오면(focus-within) 다시 보인다.
   * hover가 없는 터치 기기에서는 항상 보인다.
   */
  @media (hover: hover) {
    &:not(:hover):not(:focus-within) [data-hover-reveal] {
      opacity: 0;
    }
  }
  [data-hover-reveal] {
    transition: opacity 0.15s ease;
  }
  /* 생애 타임라인에서 점프해 왔을 때 카드 머리가 고정 내비 밑에 가리지 않게 */
  scroll-margin-top: var(--person-sticky-offset, 24px);
  --entry-accent: ${({ $kind, theme }) =>
    theme.mode === 'dark'
      ? unifiedKindColor[$kind].textDark
      : unifiedKindColor[$kind].text};
  --entry-ring: ${({ $kind, theme }) =>
    theme.mode === 'dark'
      ? unifiedKindColor[$kind].ringDark
      : unifiedKindColor[$kind].ring};
  --entry-wash: ${({ $kind, theme }) =>
    theme.mode === 'dark'
      ? unifiedKindColor[$kind].washDark
      : unifiedKindColor[$kind].wash};
  --entry-soft: ${({ $kind, theme }) =>
    theme.mode === 'dark'
      ? unifiedKindColor[$kind].softBgDark
      : unifiedKindColor[$kind].softBg};

  position: relative;
  display: block;
  padding: 16px 12px 16px 16px;

  /* 좌측 액센트 스파인 — 재임(인디고) / 재위(틸) 위계를 한눈에 구분하는 3px 세로 인디케이터 */
  &::after {
    content: '';
    position: absolute;
    left: 2px;
    top: 16px;
    bottom: 16px;
    width: 3px;
    border-radius: 999px;
    background: var(--entry-accent);
    opacity: 0.42;
    transition: opacity 0.15s ease;
    pointer-events: none;
    z-index: 1;
  }
  &:hover::after,
  &:focus-within::after {
    opacity: 0.9;
  }

  /* 형제 행 사이 헤어라인 — 카드 박스 대신 리스트 구분선. 첫 행은 무선.
     15행 리스트에서 유일한 랜드마크라 내부 점선 seam(0.09/0.08)보다 진해야 한다. */
  & + & {
    border-top: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255,255,255,0.09)'
          : 'rgba(15,23,42,0.12)'};
  }

  /* 포커스·하이라이트 링 — 배경 워시 없이 윤곽 링만 표시 (no-box 원칙) */
  &::before {
    content: '';
    position: absolute;
    inset: 6px 4px;
    border-radius: 10px;
    background: transparent;
    opacity: 0;
    transition: opacity 0.15s ease;
    pointer-events: none;
    z-index: 0;
  }
  &:focus-within::before,
  &[data-highlighted='true']::before {
    opacity: 1;
    box-shadow: 0 0 0 2px var(--entry-ring);
  }

  @media (prefers-reduced-motion: reduce) {
    &::before {
      transition: none;
    }
  }
  @media (max-width: 560px) {
    padding: 14px 8px;
  }
`

/* 내용은 워시(::before, z-index:0) 위에 — 수직 리듬은 블록별 margin이 담당 */
export const UnifiedCardMain = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
`

/** 킥커(eyebrow) — kind·서수·연임을 액센트색 한 줄로. 선두 글리프(재위=방패/
    재임=서류)는 액센트 소프트 디스크를 입어, 레일 없이도 종류를 상시 표시한다
    (색맹 안전: 글리프 모양 + '재위/재임' 한글 단어가 색과 독립). */
export const UnifiedEyebrow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding-right: 60px; /* absolute 수정·삭제 버튼 자리 */
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.07em;
  font-variant-numeric: tabular-nums;
  color: var(--entry-accent);
  svg {
    flex-shrink: 0;
    color: var(--entry-accent);
  }
`

/** 행 제목 — 섹션 헤딩(h3) 아래의 h4. 15행 리스트에서 헤딩 점프의 유일한 정박점이다. */
export const UnifiedCardTitle = styled.h4`
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.3;
  text-wrap: balance;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  min-width: 0;
  /* 한글은 어절 단위로 끊어야 읽힌다 — break-word는 '책임 장/교'처럼 낱말을 쪼갠다 */
  word-break: keep-all;
  overflow-wrap: break-word;
  @media (max-width: 560px) {
    font-size: 16px;
  }
`

export const UnifiedCardSubtitle = styled.span`
  margin-top: 2px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const UnifiedHiddenStamp = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** $period — 기간. 이 리스트에서 가장 먼저 찾는 값이라 팩트라인 선두에서 한 단계 크게.
    $accent — 진행 중(– 현재)일 때 kind 액센트로 점등($period 뒤에 와야 색을 덮는다).
    ⚠️ 형제 구분점(·)은 여기가 아니라 부모(UnifiedFactLine)에 있다 — 아래 주석 참조. */
export const UnifiedFact = styled.span<{ $accent?: boolean; $period?: boolean }>`
  white-space: nowrap;
  ${({ $period, theme }) =>
    $period &&
    css`
      font-size: 15px;
      font-weight: 600;
      line-height: 1.45;
      /* 기간만 리플로우 허용 — '기원전 …' 접두가 붙으면 좁은 폭에서 넘친다 */
      white-space: normal;
      word-break: keep-all;
      color: ${theme.colors.text.primary};
    `}
  ${({ $accent }) =>
    $accent &&
    css`
      color: var(--entry-accent);
      font-weight: 600;
    `}
`

/** 팩트 값 앞의 마이크로 라벨 — 현재 소비처는 '기간' 하나.
    나머지 팩트는 값 자체가 자기서술적('32세에 취임')이라 라벨을 달지 않는다. */
export const UnifiedFactKey = styled.span`
  display: inline-flex;
  align-items: center;
  margin-right: 6px;
  padding: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.35;
  vertical-align: baseline;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/**
 * 팩트라인 — 기간(선두·승격)·길이·국가·왕조·나이를 칩 없이 interpunct(·)로 잇는 한 줄.
 *
 * ⚠️ 형제 구분점을 자식 안에서 `& + &::before`로 쓰면 안 된다. styled-components의 `&`는
 * **동적 클래스**(prop 조합마다 다른 해시)로 컴파일되므로, prop이 다른 형제끼리는
 * (예: $period 켜진 기간 ↔ 평범한 길이 팩트) 선택자가 아예 매칭되지 않아 구분점이
 * 조용히 사라진다. 부모에서 `${UnifiedFact}`(정적 컴포넌트 클래스)로 걸어야 prop과 무관하게
 * 성립한다. 조건부 항목이 빠져도 고아 점이 안 생기는 이점은 그대로.
 */
export const UnifiedFactLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  row-gap: 2px;
  margin-top: 8px;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};

  ${UnifiedFact} + ${UnifiedFact}::before {
    content: '·';
    margin: 0 8px;
    font-size: 13px;
    font-weight: 400;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
  /* 15px 기간과 13px 팩트 사이에는 점을 찍지 않는다 — 크기가 다른 위계의 이음매라
     점이 오히려 둘을 같은 급으로 보이게 만든다. 대신 넉넉한 공백으로 띄운다.
     (data-period는 JSX에서 명시로 넘긴다 — transient prop $period는 DOM에 안 남는다) */
  ${UnifiedFact}[data-period] + ${UnifiedFact}::before {
    content: '';
    margin: 0 0 0 14px;
  }
`

/** 연임 — 유일하게 살아남는 배지. pill 채움 대신 각진 아웃라인 스탬프. */
export const UnifiedReappointBadge = styled.span`
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  letter-spacing: 0.06em;
  background: transparent;
  /* 보더를 글자색과 묶는다 — 고정 알파(0.45/0.5)는 1.5:1로 테두리가 사실상 안 보였다 */
  border: 1px solid currentColor;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
`

/**
 * 경위·퇴임·비고·취임(방식)·취임식 정의 그리드.
 * 라벨 열은 고정 44px이 아니라 `max-content` — 44px일 때 '경위'(22px)와 값 사이가
 * 32px까지 벌어져 라벨-값 결합이 끊겼다. 우측 정렬 + max-content면 어느 행이든 정확히 10px.
 * ⚠️ 규약: 라벨은 **최대 3자**('즉위식/서임식/취임식'). 4자 이상이면 트랙이 넓어져
 *    15행의 값 기준선이 행마다 흔들린다.
 */
export const UnifiedDetailGrid = styled.dl`
  display: grid;
  grid-template-columns: minmax(36px, max-content) 1fr;
  column-gap: 12px;
  row-gap: 8px;
  margin: 14px 0 0;
  padding: 4px 0 4px 12px;
  border-left: 2px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.1)'};
`

export const UnifiedDetailLabel = styled.dt`
  grid-column: 1;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.45;
  padding-top: 3px;
  text-align: right;
  white-space: nowrap;
  /* tertiary는 라이트 2.5:1로 WCAG 미달이었다 — 이 라벨이 5개 정보의 유일한 구분 신호다 */
  color: ${({ theme }) => theme.colors.text.secondary};
`

/**
 * 정의 값. 기본형은 **서사**(경위·퇴임 부연·비고, 평균 175자·최대 1,229자)라
 * 읽기 폭 캡을 기본값으로 둔다 — 캡이 없으면 1,328px 컨테이너에서 한 줄 130자로 흐른다.
 * $token — 2~6자 분류 토큰(취임 방식·취임식). 측정폭이 무의미하므로 캡 해제.
 * $muted — 비고. 서사 3종 중 한 등급 낮은 잉크로 경위·퇴임과 위계를 나눈다.
 * $tight — 같은 라벨에 딸린 두 번째 값(퇴임 분류 ↔ 부연)을 붙인다.
 */
export const UnifiedDetailValue = styled.dd<{
  $prewrap?: boolean
  $token?: boolean
  $muted?: boolean
  $tight?: boolean
}>`
  grid-column: 2;
  margin: 0;
  min-width: 0;
  max-width: 68ch;
  font-size: 13px;
  line-height: 1.7;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#d1d5db' : '#374151')};
  word-break: keep-all;
  overflow-wrap: break-word;
  ${({ $muted, theme }) =>
    $muted &&
    css`
      color: ${theme.mode === 'dark' ? theme.colors.text.secondary : '#4b5563'};
    `}
  ${({ $token, theme }) =>
    $token &&
    css`
      max-width: none;
      line-height: 1.4;
      color: ${theme.colors.text.secondary};
    `}
  ${({ $tight }) => $tight && 'margin-top: -6px;'}
  ${({ $prewrap }) => $prewrap && 'white-space: pre-wrap;'}
`

/** 즉위식·취임식·서임식 사건 인라인 미리보기 트리거 버튼 */
export const AccessionEventLink = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#5eead4' : '#0f766e')};
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#99f6e4' : '#0d9488')};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid #14b8a6;
    outline-offset: 2px;
    border-radius: 4px;
  }
`

/** 퇴임/퇴위 사유 분류 토큰 — 같은 라벨 아래 첫 값. 뒤따르는 서사(13px)보다 작고 무겁게. */
export const UnifiedDetailTag = styled.dd`
  grid-column: 2;
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
`

export const UnifiedCardActions = styled.div`
  position: absolute;
  top: 12px;
  right: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

export const UnifiedEditBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  opacity: 0.75;
  transition: opacity 0.15s, color 0.15s;
  ${UnifiedCard}:hover & {
    opacity: 1;
  }
  &:hover {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  }
  &:focus-visible {
    opacity: 1;
    outline: 2px solid ${({ theme }) => theme.colors.button.primary};
    outline-offset: 1px;
  }
  @media (hover: none) {
    opacity: 0.9;
  }
`

export const UnifiedDeleteBtn = styled(UnifiedEditBtn)`
  &:hover {
    color: ${({ theme }) => theme.colors.error};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.error};
  }
`

// ─── 영향력 블록 — 티어 색상은 @/shared/lib/influence-tier에서 관리 ───
export const InfluenceBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 2px 2px;
  /* 0~100 한 줄 척도가 본문 전폭(~1000px)으로 늘어지면 막대 한 칸이 과하게 크다 */
  max-width: 760px;
`

/** 영향력 미평가(null) 빈 상태(UX7) — 능력치 섹션 빈 상태와 동일 톤. */
export const InfluenceEmpty = styled.div`
  padding: 6px 2px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 연보 페치 실패 안내(ER3) — 거짓 빈 상태 대신 실패를 표면화 + 재시도. */
export const LifeEventsErrorNote = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 8px 0;
  padding: 10px 12px;
  font-size: 13px;
  border-radius: 10px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#7f1d1d' : '#fecaca')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fca5a5' : '#b91c1c')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(220,38,38,0.12)' : 'rgba(254,226,226,0.6)'};
  button {
    padding: 4px 12px;
    font-size: 12px;
    border-radius: 7px;
  }
`

export const InfluenceSliderRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`

export const InfluenceSliderInput = styled.input`
  flex: 1;
  accent-color: #1a73e8;
`

export const InfluenceBar = styled.div`
  flex: 1;
  height: 8px;
  border-radius: 4px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'};
  overflow: hidden;
`

export const InfluenceFill = styled.div<{
  $pct: number
  $tier: InfluenceTier | null
}>`
  height: 100%;
  width: ${({ $pct }) => Math.max(0, Math.min(100, $pct))}%;
  background: ${({ $tier }) =>
    $tier
      ? getInfluenceTierGradient($tier)
      : 'linear-gradient(90deg, #cbd5e1 0%, #94a3b8 100%)'};
  border-radius: 4px;
  transition:
    width 0.3s,
    background 0.3s;
`

/** 값 칸 폭 — 아래 눈금 줄이 이 폭(+간격)만큼 오른쪽을 비워 막대와 같은 길이가 된다 */
const INFLUENCE_VALUE_COL = 72

export const InfluenceValueGroup = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  width: ${INFLUENCE_VALUE_COL}px;
  flex-shrink: 0;
`

export const InfluenceValue = styled.span<{ $tier: InfluenceTier | null }>`
  font-weight: 700;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: ${({ $tier, theme }) =>
    $tier === 'top'
      ? '#b45309'
      : $tier === 'high'
        ? '#d97706'
        : $tier === 'mid'
          ? '#0b57d0'
          : $tier === 'low'
            ? theme.colors.text.secondary
            : theme.colors.text.tertiary};
`

export const InfluenceTierLabel = styled.span<{ $tier: InfluenceTier }>`
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: ${({ $tier }) =>
    $tier === 'top'
      ? '#b45309'
      : $tier === 'high'
        ? '#d97706'
        : $tier === 'mid'
          ? '#0b57d0'
          : '#64748b'};
`

/**
 * 기준점 눈금 — 막대와 **같은 좌표**에 둔다(각 기준점을 값 % 위치에 절대 배치).
 * 예전엔 5칸 균등 격자라 30이 20% 자리, 60이 50% 자리에 찍혀 막대 길이와 어긋났다.
 */
export const InfluenceAnchorRow = styled.div`
  position: relative;
  height: 30px;
  margin-right: ${INFLUENCE_VALUE_COL + 12}px;
`

export const InfluenceAnchor = styled.div<{
  $active: boolean
  $tier: InfluenceTier | null
}>`
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  /* 양 끝(0·100)은 막대 끝에 붙여 바깥으로 삐져나가지 않게 */
  &:first-child {
    transform: none;
    align-items: flex-start;
  }
  &:last-child {
    transform: translateX(-100%);
    align-items: flex-end;
  }
  display: flex;
  flex-direction: column;
  align-items: center;
  white-space: nowrap;
  gap: 1px;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.3;
  color: ${({ theme, $active, $tier }) => {
    if (!$active) return theme.colors.text.tertiary
    if ($tier === 'top') return '#b45309'
    if ($tier === 'high') return '#d97706'
    if ($tier === 'mid')
      return theme.mode === 'dark' ? '#a8c7fa' : '#0842a0'
    return theme.colors.text.secondary
  }};
  b {
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
`

// ─── 전기 빈 상태 CTA ────────────────────────────────────────
export const BioEmptyClickable = styled.button`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 36px 28px;
  border-radius: 16px;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.12)'
        : 'rgba(26, 115, 232,0.2)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255,255,255,0.02)'
      : 'rgba(26, 115, 232,0.02)'};
  cursor: pointer;
  text-align: center;
  transition: border-color 0.15s, background 0.15s, transform 0.1s;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.18)'
        : 'rgba(26, 115, 232,0.35)'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.035)'
        : 'rgba(26, 115, 232,0.04)'};
  }
  &:active {
    transform: translateY(1px);
  }
`

export const BioEmptyTitle = styled.div`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.secondary : '#475569'};
`

export const BioEmptyDesc = styled.div`
  font-size: 12px;
  font-weight: 500;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const BioEmptyCta = styled.span`
  margin-top: 4px;
  font-size: 12.5px;
  font-weight: 700;
  color: #1a73e8;
`

export const TenureAddButton = styled.button`
  ${sectionActionButtonCss}

  /* 추가 버튼 — '+'만 인디고로 '만드는' 버튼임을 표시 */
  svg {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0')};
  }
`

export const TenureEmpty = styled.p`
  margin: 0;
  padding: 8px 0;
  font-size: 13px;
  line-height: 1.6;
  text-align: left;
  background: transparent;
  border: none;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#94a3b8'};
  strong {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.secondary : '#475569'};
    font-weight: 600;
  }
`

export const TenureEmptyAddBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 8px;
  padding: 3px 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(139, 92, 246, 0.4)'
        : 'rgba(109, 40, 217, 0.28)'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(139, 92, 246, 0.14)'
      : 'rgba(109, 40, 217, 0.06)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#c4b5fd' : '#6d28d9')};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.14s ease;

  &:hover {
    opacity: 0.9;
  }
`

export const UnifiedFactLink = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#93c5fd' : '#2563eb')};
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#bfdbfe' : '#1d4ed8')};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/* ── 군주 재위 카드 ──────────────────────────── */
export const ReignCardList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const ReignCard = styled.div`
  display: flex;
  align-items: stretch;
  border-radius: 14px;
  overflow: hidden;
  transition: box-shadow 0.18s ease, transform 0.18s ease;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.07);
          &:hover { background: rgba(255,255,255,0.06); transform: translateY(-1px); box-shadow: 0 4px 16px rgba(0,0,0,0.25); }
        `
      : css`
          background: #fff;
          border: 1px solid #f1f5f9;
          box-shadow: 0 1px 4px rgba(0,0,0,0.04);
          &:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,0.08); }
        `}
`

export const ReignCardAccent = styled.div`
  width: 4px;
  flex-shrink: 0;
  background: linear-gradient(180deg, #f59e0b 0%, #d97706 100%);
`

export const ReignCardBody = styled.div`
  flex: 1;
  min-width: 0;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

export const ReignCardTopRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
`

export const ReignCrownIcon = styled.span`
  font-size: 14px;
  line-height: 1;
  color: #d97706;
  flex-shrink: 0;
  filter: drop-shadow(0 1px 2px rgba(217,119,6,0.3));
`

export const ReignCardTitle = styled.div`
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.02em;
  display: flex;
  align-items: baseline;
  gap: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  ${({ theme }) =>
    theme.mode === 'dark' ? `color: ${theme.colors.text.primary};` : `color: #1e293b;`}
`

export const ReignOrdinal = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: #d97706;
  background: rgba(217, 119, 6, 0.1);
  border-radius: 6px;
  padding: 1px 6px;
  flex-shrink: 0;
`

export const ReignEditBtn = styled.button`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: none;
  cursor: pointer;
  transition: background 0.15s ease;
  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: transparent;
          color: ${theme.colors.text.tertiary};
          &:hover { background: rgba(255,255,255,0.08); color: ${theme.colors.text.primary}; }
        `
      : css`
          background: transparent;
          color: #94a3b8;
          &:hover { background: #f1f5f9; color: #475569; }
        `}
`

export const ReignCardMetaRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
`

export const ReignMetaChip = styled.span<{ $muted?: boolean }>`
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  font-weight: 500;
  border-radius: 6px;
  padding: 2px 7px;
  ${({ theme, $muted }) =>
    theme.mode === 'dark'
      ? $muted
        ? `background: rgba(255,255,255,0.05); color: ${theme.colors.text.tertiary};`
        : `background: rgba(217,119,6,0.12); color: #fbbf24;`
      : $muted
        ? `background: #f8fafc; color: #64748b;`
        : `background: rgba(217,119,6,0.08); color: #92400e;`}
`

export const SectionCard = styled.div`
  border-radius: 20px;
  padding: 24px 28px;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: none;
        `
      : css`
          background: #ffffff;
          border: 1px solid rgba(20, 19, 34, 0.08);
          box-shadow: none;
        `}
`

export const SectionCardBio = styled.div`
  background: transparent;
  padding: 4px 0 150px;
`

export const BioSectionLabelRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
`

export const BioSectionLabel = styled.div`
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: #1a73e8;
`

export const BioText = styled.div`
  font-size: 14.5px;
  line-height: 1.85;
  white-space: pre-wrap;
  word-break: break-word;
  max-width: 68ch;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const DeathInfoBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const PlaceInfoBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

export const PlaceInfoRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 12px;
`

export const PlaceLabel = styled.span`
  flex: 0 0 48px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const PlaceValue = styled.span`
  font-size: 14px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
`

export const LifeCardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
`

export const LifeCard = styled.section<{ $tone: 'birth' | 'death' }>`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: 12px;
  background: ${({ theme, $tone }) =>
    $tone === 'birth'
      ? theme.mode === 'dark'
        ? 'rgba(34, 197, 94, 0.06)'
        : 'rgba(34, 197, 94, 0.04)'
      : theme.mode === 'dark'
        ? 'rgba(148, 163, 184, 0.07)'
        : 'rgba(100, 116, 139, 0.05)'};
  border: 1px solid
    ${({ theme, $tone }) =>
      $tone === 'birth'
        ? theme.mode === 'dark'
          ? 'rgba(34, 197, 94, 0.20)'
          : 'rgba(34, 197, 94, 0.14)'
        : theme.mode === 'dark'
          ? 'rgba(148, 163, 184, 0.22)'
          : 'rgba(100, 116, 139, 0.18)'};
`

export const LifeCardHeader = styled.header`
  display: flex;
  align-items: center;
  gap: 8px;
`

export const LifeCardIconWrap = styled.span<{ $tone: 'birth' | 'death' }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  /* 사망은 경고가 아니다 — 빨강 대신 중립 슬레이트 */
  color: ${({ $tone, theme }) =>
    $tone === 'birth' ? '#16a34a' : theme.mode === 'dark' ? '#cbd5e1' : '#475569'};
  background: ${({ $tone, theme }) =>
    $tone === 'birth'
      ? theme.mode === 'dark'
        ? 'rgba(34, 197, 94, 0.18)'
        : 'rgba(34, 197, 94, 0.12)'
      : theme.mode === 'dark'
        ? 'rgba(148, 163, 184, 0.18)'
        : 'rgba(100, 116, 139, 0.12)'};
`

export const LifeCardTitle = styled.h3`
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.primary};
  flex: 1;
`

export const LifeCardAge = styled.span`
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 출생 카드 신분 마커 — 서출(사생아). 가계도 별표(*)와 동일 시맨틱, 사망(적색)과 구분한 앰버 톤. */
export const BirthMarkerPill = styled.span`
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: -0.005em;
  padding: 2px 8px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(245, 158, 11, 0.1)'};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fcd34d' : '#b45309')};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.3)' : 'rgba(245, 158, 11, 0.24)'};
`

export const LifeCardRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
`

export const LifeCardLabel = styled.span`
  flex: 0 0 36px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const LifeCardValue = styled.span`
  flex: 1;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: keep-all;
`

export const SpouseDetailList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const SpouseDetailItem = styled.li`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.06)' : 'rgba(26, 115, 232, 0.04)'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.18)' : 'rgba(26, 115, 232, 0.12)'};
`

export const SpouseDetailHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
`

export const SpouseDetailName = styled.span`
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  padding: 0;
  border: none;
  background: none;

  &:is(button) {
    cursor: pointer;
    text-align: left;
    transition: color 0.14s ease;
    &:hover {
      color: #1a73e8;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    &:focus-visible {
      outline: 2px solid #1a73e8;
      outline-offset: 2px;
      border-radius: 4px;
    }
  }
`

export const SpouseDetailPeriod = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SpouseDetailNote = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  color: ${({ theme }) => theme.colors.text.secondary};
  max-width: 68ch;
`

/** 이력·활동 상단 구성 요약 · 빠른 점프 바 */
export const CareerSummaryStrip = styled.nav`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 0 0 12px;
  background: transparent;
  border: none;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
`

export const CareerSummaryLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 2px;
`

export const CareerSummaryChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
`

export const CareerSummaryChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 0.14s ease,
    border-color 0.14s ease,
    background 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.14)'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.03)'};
  }
`

export const CareerSummaryDot = styled.span<{ $color: string }>`
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: ${({ $color }) => $color};
  flex-shrink: 0;
`

export const CareerSummaryCount = styled.span`
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SimpleEntryList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
`

/**
 * 2단 에디토리얼 도시에(Dossier) 행:
 * - 좌측 열(156px): 기간·연도 타임라인 스파인 (tabular-nums)
 * - 우측 열(1fr): 기관·학교·상훈명 + 직책/학위/분류 배지 + 세부 메타 + 설명
 * - 좁은 화면(≤560px)에서는 자동으로 1단 스택으로 전환
 */
export const SimpleEntryItem = styled.li`
  position: relative;
  display: grid;
  grid-template-columns: 156px minmax(0, 1fr);
  gap: 4px 18px;
  align-items: baseline;
  padding: 12px 10px;
  border-radius: 8px;
  background: transparent;
  border: none;
  transition: background 0.14s ease;

  & + & {
    border-top: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(15, 23, 42, 0.075)'};
    border-radius: 0;
  }

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.025)'
        : 'rgba(15, 23, 42, 0.02)'};
  }

  &:hover button[data-role='entry-delete'],
  &:hover button[data-role='entry-edit'],
  &:focus-within button[data-role='entry-delete'],
  &:focus-within button[data-role='entry-edit'] {
    opacity: 1;
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
    gap: 3px;
    padding: 11px 8px;
  }
`

export const SimpleEntryDateCol = styled.div<{
  $ongoing?: boolean
  $muted?: boolean
}>`
  font-size: 12.5px;
  font-weight: ${({ $ongoing, $muted }) =>
    $ongoing ? 700 : $muted ? 500 : 600};
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
  word-break: keep-all;
  color: ${({ theme, $ongoing, $muted }) =>
    $ongoing
      ? theme.mode === 'dark'
        ? '#a8c7fa'
        : '#0842a0'
      : $muted
        ? theme.colors.text.tertiary
        : theme.colors.text.secondary};
`

export const SimpleEntryMainCol = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

/** 학력·경력·수상 항목 우상단 인라인 수정 버튼 (호버 시 또렷해짐) */
export const SimpleEntryEditBtn = styled.button`
  position: absolute;
  top: 10px;
  right: 32px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  opacity: 0.35;
  transition: opacity 0.15s, background 0.15s, color 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.06)'};
  }

  &:focus-visible {
    opacity: 1;
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
`

/** 학력·경력·수상 항목 우상단 인라인 삭제 버튼 (호버 시 또렷해짐) */
export const SimpleEntryDeleteBtn = styled.button`
  position: absolute;
  top: 10px;
  right: 6px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  opacity: 0.35;
  transition: opacity 0.15s, background 0.15s, color 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.error};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(248, 113, 113, 0.14)'
        : 'rgba(239, 68, 68, 0.1)'};
  }

  &:focus-visible {
    opacity: 1;
    outline: 2px solid ${({ theme }) => theme.colors.error};
    outline-offset: 1px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
`

export const SimpleEntryHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding-right: 56px;
`

export const SimpleEntryTitle = styled.span`
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: -0.015em;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const SimpleEntrySub = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const SimpleEntryRole = styled.span<{
  $tone?: 'neutral' | 'accent' | 'amber' | 'teal'
}>`
  font-size: 11.5px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 5px;
  line-height: 1.3;
  ${({ theme, $tone = 'neutral' }) => {
    if ($tone === 'amber') {
      return css`
        background: ${theme.mode === 'dark'
          ? 'rgba(245, 158, 11, 0.15)'
          : 'rgba(245, 158, 11, 0.1)'};
        color: ${theme.mode === 'dark' ? '#fcd34d' : '#b45309'};
        border: 1px solid
          ${theme.mode === 'dark'
            ? 'rgba(245, 158, 11, 0.28)'
            : 'rgba(245, 158, 11, 0.22)'};
      `
    }
    if ($tone === 'teal') {
      return css`
        background: ${theme.mode === 'dark'
          ? 'rgba(20, 184, 166, 0.15)'
          : 'rgba(13, 148, 136, 0.09)'};
        color: ${theme.mode === 'dark' ? '#5eead4' : '#0f766e'};
        border: 1px solid
          ${theme.mode === 'dark'
            ? 'rgba(20, 184, 166, 0.28)'
            : 'rgba(13, 148, 136, 0.2)'};
      `
    }
    if ($tone === 'accent') {
      return css`
        background: ${theme.mode === 'dark'
          ? 'rgba(26, 115, 232, 0.16)'
          : 'rgba(26, 115, 232, 0.08)'};
        color: ${theme.mode === 'dark' ? '#c2e7ff' : '#0842a0'};
        border: 1px solid
          ${theme.mode === 'dark'
            ? 'rgba(26, 115, 232, 0.28)'
            : 'rgba(26, 115, 232, 0.18)'};
      `
    }
    return css`
      background: ${theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.05)'};
      color: ${theme.colors.text.secondary};
      border: 1px solid
        ${theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.07)'};
    `
  }}
`

export const SimpleEntryPeriod = styled.div`
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.45;
`

export const SimpleEntryDescription = styled.p`
  margin: 2px 0 0;
  max-width: 68ch;
  font-size: 13px;
  line-height: 1.65;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
`

export const ActivityGroupList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 18px;
`

export const ActivityGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

export const ActivityGroupTitle = styled.h4`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 4px 0 2px;
  padding: 2px 0 2px 9px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border-left: 2.5px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#8ab4f8' : '#1a73e8')};
`

export const ActivityGroupCount = styled.span`
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 사건 상세 FillInStrip과 동일한 '더 채울 수 있는 이력' 하단 점선 칩 스트립 */
export const CareerFillInStrip = styled.section<{ $isFirst?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 18px;
  border-top: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(15, 23, 42, 0.08)'};
  ${({ $isFirst }) => $isFirst && 'padding-top: 4px; border-top: none;'}

  &:first-child {
    padding-top: 4px;
    border-top: none;
  }
`

export const CareerFillInTitle = styled.h3`
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const CareerFillInChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

export const CareerFillInChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.16)'};
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;

  svg {
    width: 12px;
    height: 12px;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(15, 23, 42, 0.03)'};
  }

  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: 2px;
  }
`

export const CountryAffiliationList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`

export const CountryAffiliationChip = styled.div<{ $primary: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 999px;
  font-family: inherit;
  font-size: 12.5px;
  background: ${({ theme, $primary }) =>
    $primary
      ? theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.18)'
        : 'rgba(26, 115, 232, 0.10)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : '#f1f5f9'};
  border: 1px solid
    ${({ theme, $primary }) =>
      $primary
        ? theme.mode === 'dark'
          ? 'rgba(26, 115, 232, 0.42)'
          : 'rgba(26, 115, 232, 0.26)'
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : '#e2e8f0'};
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease;

  &:is(button) {
    cursor: pointer;
    &:hover {
      border-color: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(168, 199, 250, 0.5)'
          : 'rgba(26, 115, 232, 0.38)'};
      background: ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(26, 115, 232, 0.24)'
          : 'rgba(26, 115, 232, 0.14)'};
    }
    &:focus-visible {
      outline: 2px solid #1a73e8;
      outline-offset: 2px;
    }
  }
`

export const CountryAffiliationType = styled.span`
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: ${({ theme }) => theme.colors.text.tertiary};
  text-transform: uppercase;
`

export const CountryAffiliationName = styled.span`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const CountryAffiliationPeriod = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FoundedDynastyRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`

export const FoundedDynastyChip = styled.button`
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.14)' : 'rgba(26, 115, 232, 0.08)'};
  color: #1a73e8;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.32)' : 'rgba(26, 115, 232, 0.22)'};
  transition: background-color 0.15s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(26, 115, 232, 0.22)' : 'rgba(26, 115, 232, 0.14)'};
  }
`

export const DeathInfoRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
`

export const DeathTypePill = styled.span`
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.005em;
  padding: 4px 10px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(239, 68, 68, 0.08)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? '#fca5a5' : '#b91c1c'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.32)' : 'rgba(239, 68, 68, 0.22)'};
`

export const DeathCauseText = styled.span`
  font-size: 14px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const DeathNoteText = styled.p`
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  color: ${({ theme }) => theme.colors.text.secondary};
  max-width: 68ch;
`

export const BioEditorWrap = styled.div`
  max-width: 680px;
  margin: 0 auto;
  width: 100%;
`

export const BioProse = styled.div`
  max-width: 680px;
  margin: 0 auto;
  padding: 0 16px;
`

/** 전기: 공통 RichTextReadView + 인물 패널만 살짝 좁은 타이포 */
export const BioContent = styled(RichTextReadView)`
  font-size: 14.5px;
  line-height: 1.8;
  word-break: break-word;
  & p {
    margin: 0 0 0.75em;
  }
  & p:last-child {
    margin-bottom: 0;
  }
`

export const BioEditActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
`

export const PrimaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
  background: #1a73e8;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  box-shadow: none;
  transition: all 0.2s ease;
  &:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: none;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`

export const BioEmptyHint = styled.p`
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
  padding: 4px 0;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const LoadingWrap = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 56px 24px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const Spinner = styled.div`
  width: 32px;
  height: 32px;
  border: 2.5px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.25)'
        : 'rgba(26, 115, 232, 0.15)'};
  border-top-color: #1a73e8;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`

export const LoadingText = styled.div`
  font-size: 13px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const ErrorWrap = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 56px 24px;
  text-align: center;
`

export const ErrorIcon = styled.div`
  font-size: 40px;
  opacity: 0.55;
`

export const ErrorTitle = styled.div`
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const ErrorDesc = styled.div`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const CloseBtn = styled.button`
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
  background: #1a73e8;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  box-shadow: none;
  transition: all 0.2s ease;
  &:hover {
    transform: translateY(-1px);
    box-shadow: none;
  }
`

/** 오류 상태 액션 행(ER1) — 재시도 + 닫기. */
export const ErrorActions = styled.div`
  margin-top: 10px;
  display: flex;
  gap: 8px;
  align-items: center;
`

/** 일시 오류 재시도 버튼(ER1) — 채운 인디고. */
export const PrimaryRetryBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
  background: #1a73e8;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover {
    transform: translateY(-1px);
  }
`

export const HeaderActions = styled.div`
  display: flex;
  gap: 6px;
  align-items: center;
  flex-shrink: 0;

  ${OutlineButton} {
    height: 28px;
    padding: 0 10px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.16)'};
    background: transparent;

    &:hover:not(:disabled) {
      color: ${({ theme }) => theme.colors.text.primary};
      border-color: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 23, 42, 0.28)'};
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.04)'};
    }
  }
`

/**
 * 상세 탭 — 사건 상세(TabBar / Tab)와 동일한 텍스트 + 중립 건수 배지 + 하단 2px 지시선.
 */
export const TabNav = styled.nav`
  display: flex;
  align-items: flex-end;
  flex-wrap: nowrap;
  gap: 6px;
  /* 아래 여백은 감싸는 StickyNavBar가 갖는다(고정되는 덩어리 안에 여백을 두면 그만큼 본문을 가린다) */
  margin-bottom: 0;
  width: 100%;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : '#e2e8f0')};
  &::-webkit-scrollbar {
    display: none;
  }
`

export const TabBtn = styled.button<{ $active: boolean; $empty?: boolean }>`
  /* 빈 탭(건수 0)은 한 단 흐리게 — 눌러 봐야 비어 있다는 걸 알던 것을 미리 말한다(누를 수는 있다: 추가 진입점) */
  opacity: ${({ $active, $empty }) => ($empty && !$active ? 0.55 : 1)};
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 12px 12px 11px;
  border: none;
  border-radius: 0;
  background: transparent;
  font: inherit;
  font-size: 14px;
  font-weight: ${({ $active }) => ($active ? '700' : '500')};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &::after {
    content: '';
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: -1px;
    height: 2px;
    border-radius: 999px;
    background: ${({ $active, theme }) =>
      $active ? (theme.mode === 'dark' ? '#a8c7fa' : '#0b57d0') : 'transparent'};
    transition: background 0.14s ease;
  }

  &:focus-visible {
    outline: 2px solid #1a73e8;
    outline-offset: -2px;
    border-radius: 6px;
  }

  @media (max-width: 768px) {
    padding: 10px 10px 9px;
    font-size: 13px;
    gap: 6px;
  }
`

export const TabContentArea = styled.div`
  display: flex;
  flex-direction: column;
  gap: 32px;
`

export const TabContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 40px;
`

export const ListBlock = styled.div`
  border-radius: 20px;
  overflow: hidden;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: none;
        `
      : css`
          background: #ffffff;
          border: 1px solid rgba(20, 19, 34, 0.08);
          box-shadow: none;
        `}
`

export const ListRowGroupLabel = styled.div`
  padding: 10px 20px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#1a73e8')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(26, 115, 232, 0.08)'
      : 'rgba(26, 115, 232, 0.04)'};
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.15)'
        : 'rgba(26, 115, 232, 0.1)'};
`

export const ListRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 20px;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(226, 232, 240, 0.6)'};
  transition: background 0.15s;
  &:last-child {
    border-bottom: none;
  }
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.03)'
        : 'rgba(26, 115, 232, 0.04)'};
  }
`

export const ListRowLabel = styled.div`
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  flex-shrink: 0;
  min-width: 60px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#94a3b8'};
`

export const ListRowPrimary = styled.div`
  font-size: 14px;
  font-weight: 600;
  flex: 1;
  min-width: 0;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
`

export const ListRowMeta = styled.div`
  font-size: 12px;
  font-weight: 500;
  flex-shrink: 0;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.secondary : '#64748b'};
`

export const TenureListWrap = styled.div`
  max-width: 100%;
`

export const TenureList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
`

export const TenureRow = styled.li`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  border-radius: 12px;
  transition: all 0.2s ease;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.04);
          border: 1.5px solid rgba(255, 255, 255, 0.08);
          &:hover {
            border-color: rgba(26, 115, 232, 0.35);
            background: rgba(26, 115, 232, 0.08);
            transform: translateX(4px);
          }
        `
      : css`
          background: #fafbfc;
          border: 1.5px solid #e2e8f0;
          &:hover {
            background: #ffffff;
            border-color: rgba(26, 115, 232, 0.3);
            transform: translateX(4px);
            box-shadow: none;
          }
        `}
`

export const TenureRowMain = styled.div`
  min-width: 0;
  flex: 1;
`

export const TenureRowTitle = styled.div`
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  margin-bottom: 8px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
`

export const TenureRowMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: 12px;
  font-weight: 500;
`

export const TenureRowMetaItem = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 600;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: ${theme.colors.text.secondary};
        `
      : css`
          background: rgba(26, 115, 232, 0.06);
          border: 1px solid rgba(26, 115, 232, 0.12);
          color: #64748b;
        `}
`

export const TenureRowAgeBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  border-radius: 8px;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          color: #a8c7fa;
          background: rgba(26, 115, 232, 0.18);
          border: 1px solid rgba(26, 115, 232, 0.3);
        `
      : css`
          color: #1a73e8;
          background: rgba(26, 115, 232, 0.1);
          border: 1px solid rgba(26, 115, 232, 0.2);
        `}
`

export const TenureRowSub = styled.div`
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 11.5px;
  line-height: 1.6;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.06);
          color: ${theme.colors.text.tertiary};
        `
      : css`
          background: rgba(26, 115, 232, 0.03);
          border: 1px solid rgba(26, 115, 232, 0.08);
          color: #64748b;
        `}

  span::before {
    content: '·';
    margin-right: 4px;
    opacity: 0.4;
  }
  span:first-child::before {
    content: none;
  }
`

export const TenureRowEditBtn = styled.button`
  ${sectionActionButtonCss}
`

export const TenureSectionCard = styled.div`
  max-width: 720px;
  border-radius: 20px;
  overflow: hidden;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: none;
        `
      : css`
          background: #ffffff;
          border: 1px solid rgba(20, 19, 34, 0.08);
          box-shadow: none;
        `}
`

export const TenureSectionLabel = styled.div`
  padding: 12px 20px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a8c7fa' : '#1a73e8')};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(26, 115, 232, 0.08)'
      : 'rgba(26, 115, 232, 0.04)'};
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.15)'
        : 'rgba(26, 115, 232, 0.1)'};
`

export const TenureItem = styled.div`
  padding: 16px 20px;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(226, 232, 240, 0.6)'};
  transition: background 0.15s;
  &:last-child {
    border-bottom: none;
  }
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.03)'
        : 'rgba(26, 115, 232, 0.04)'};
  }
`

export const TenurePositionTitle = styled.div`
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 6px;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
`

export const TenureMetaRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 9px;
  font-size: 11.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const chipStyles = css`
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 600;

  ${({ theme }) =>
    theme.mode === 'dark'
      ? css`
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: ${theme.colors.text.secondary};
        `
      : css`
          background: rgba(26, 115, 232, 0.06);
          border: 1px solid rgba(26, 115, 232, 0.12);
          color: #64748b;
        `}
`

export const TenureCountryBadge = styled.span`
  ${chipStyles}
`

export const TenurePeriod = styled.span`
  ${chipStyles}
`

export const TenureTerm = styled.span`
  ${chipStyles}
`

export const TenureSub = styled.div`
  margin-top: 6px;
  font-size: 11px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const EmptyState = styled.div`
  padding: 40px 24px;
  text-align: center;
  font-size: 13px;
  font-weight: 500;
  border-radius: 16px;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(26, 115, 232, 0.3)'
        : 'rgba(26, 115, 232, 0.2)'};
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.tertiary : '#94a3b8'};
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255,255,255,0.02)'
      : 'rgba(26, 115, 232, 0.02)'};
`


// ─── 재임·재위 업적·한일 (인물 상세 카드 내 인라인 / 타임라인 스타일) ───
type AchKind = 'tenure' | 'reign'

/** 부모 카드(재임=인디고 / 재위=틸)와 연동되는 accent 팔레트 */
const achAccent = {
  tenure: {
    base: '#1a73e8',
    strong: '#0b57d0',
    line: 'rgba(26, 115, 232,0.28)',
    soft: 'rgba(26, 115, 232,0.1)',
    softDark: 'rgba(26, 115, 232,0.18)',
    text: '#0842a0',
    textDark: '#a8c7fa',
    ring: 'rgba(26, 115, 232,0.18)',
  },
  reign: {
    base: '#14b8a6',
    strong: '#0d9488',
    line: 'rgba(20,184,166,0.28)',
    soft: 'rgba(20,184,166,0.1)',
    softDark: 'rgba(20,184,166,0.18)',
    text: '#0f766e',
    textDark: '#5eead4',
    ring: 'rgba(20,184,166,0.18)',
  },
} as const

export const AchievementSection = styled.div<{ $kind: AchKind }>`
  --ach-base: ${({ $kind }) => achAccent[$kind].base};
  --ach-strong: ${({ $kind }) => achAccent[$kind].strong};
  --ach-line: ${({ $kind }) => achAccent[$kind].line};
  --ach-soft: ${({ $kind, theme }) =>
    theme.mode === 'dark' ? achAccent[$kind].softDark : achAccent[$kind].soft};
  --ach-text: ${({ $kind, theme }) =>
    theme.mode === 'dark' ? achAccent[$kind].textDark : achAccent[$kind].text};
  --ach-ring: ${({ $kind }) => achAccent[$kind].ring};

  /* 행 내부 소섹션 이음새 — 승계·행정부와 동일 출처(subSectionSeam) */
  ${({ theme }) => subSectionSeam(theme)}
  display: flex;
  flex-direction: column;
  gap: 7px;
`

/**
 * 업적 0건 + 편집 가능일 때의 한 줄 어포던스.
 * 0건에도 seam+헤더(34px)를 그리면 15행 전부가 빈 '업적·한일' 헤더를 이고 있게 된다
 * (조프르 실측 15/15행이 0건 = 리스트 세로의 약 7%가 빈 어포던스).
 */
export const AchievementEmptyAdd = styled.button`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 14px;
  padding: 2px 4px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  &:hover {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.button.primary};
    outline-offset: 2px;
  }
`

export const AchievementHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

export const AchievementToggle = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 4px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: ${({ theme }) => theme.colors.text.secondary};
  transition: color 0.15s;
  &:hover {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  }
  /* 전역 --focus-ring은 box-shadow라 forced-colors에서 사라진다 — outline 기반 자체 링 */
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.button.primary};
    outline-offset: 2px;
  }
  svg.ach-trophy {
    color: var(--ach-base);
  }
`

export const AchievementChevron = styled.span<{ $open: boolean }>`
  display: inline-flex;
  color: ${({ theme }) => theme.colors.text.tertiary};
  transition: transform 0.2s ease;
  transform: rotate(${({ $open }) => ($open ? '90deg' : '0deg')});
`

export const AchievementCount = styled.span`
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  padding: 0 2px;
  background: transparent;
  color: var(--ach-text);
`

export const AchievementAddBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  font-size: 11.5px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.16)'};
  transition: color 0.14s ease, border-color 0.14s ease;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(15, 23, 42, 0.28)'};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.button.primary};
    outline-offset: 2px;
  }
`

export const AchievementTimeline = styled(motion.ul)`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
`

export const AchievementNode = styled.li`
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: flex-start;
  padding: 6px 4px 6px 16px;

  /* 작은 불릿 (연결선 없음) */
  &::before {
    content: '';
    position: absolute;
    left: 3px;
    top: 12px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--ach-base);
  }
`

export const AchievementRowMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const AchievementRowTitle = styled.div`
  font-size: 13px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.4;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  word-break: keep-all;
  overflow-wrap: break-word;
`

export const AchievementRowMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
`

export const AchievementDateChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  padding: 0;
  background: transparent;
  color: var(--ach-text);
  svg {
    opacity: 0.8;
  }
`

export const AchievementEventBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 220px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#5eead4' : '#0f766e')};
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:is(button) {
    cursor: pointer;
    transition: color 0.14s ease;
    &:hover {
      color: ${({ theme }) => (theme.mode === 'dark' ? '#99f6e4' : '#0d9488')};
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    &:focus-visible {
      outline: 2px solid #14b8a6;
      outline-offset: 1px;
      border-radius: 3px;
    }
  }
`

export const AchievementHiddenBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  padding: 0;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AchievementRowDesc = styled.div`
  max-width: 68ch;
  font-size: 13px;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
  word-break: keep-all;
  overflow-wrap: break-word;
`

export const AchievementRowActions = styled.div`
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 0;
  transition: opacity 0.15s;

  ${AchievementNode}:hover & {
    opacity: 1;
  }

  @media (hover: none) {
    opacity: 1;
  }
`

export const AchievementIconBtn = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  &:hover {
    background: ${({ theme, $danger }) =>
      $danger
        ? 'rgba(239,68,68,0.12)'
        : theme.mode === 'dark'
          ? 'rgba(255,255,255,0.08)'
          : 'rgba(15,23,42,0.06)'};
    color: ${({ theme, $danger }) =>
      $danger
        ? '#ef4444'
        : theme.mode === 'dark'
          ? theme.colors.text.primary
          : '#0f172a'};
  }
`

/* 채워진 틴트 박스를 걷어내고 seam 안에 평평하게 흐른다(박스 중첩 방지).
   입력 필드는 각자 1px 보더를 유지 — 입력 어포던스지 장식 컨테이너가 아니다. */
export const AchievementForm = styled(motion.div)`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
`

export const AchievementInput = styled.input`
  width: 100%;
  padding: 8px 11px;
  font-size: 12.5px;
  border-radius: 9px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'};
  background: transparent;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  transition: border-color 0.15s, box-shadow 0.15s;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    outline: none;
    border-color: var(--ach-base);
    box-shadow: 0 0 0 3px var(--ach-ring);
  }
`

export const AchievementTitleInput = styled(AchievementInput)`
  font-size: 13px;
  font-weight: 600;
`

export const AchievementTextarea = styled.textarea`
  width: 100%;
  min-height: 58px;
  resize: vertical;
  padding: 8px 11px;
  font-size: 12.5px;
  line-height: 1.55;
  font-family: inherit;
  border-radius: 9px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'};
  background: transparent;
  color: ${({ theme }) =>
    theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  transition: border-color 0.15s, box-shadow 0.15s;
  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
  &:focus {
    outline: none;
    border-color: var(--ach-base);
    box-shadow: 0 0 0 3px var(--ach-ring);
  }
`

export const AchievementFormRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px 10px;
  align-items: center;
`

export const AchievementDateField = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: ${({ theme }) => theme.colors.text.tertiary};

  input {
    width: auto;
    padding: 6px 9px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    border-radius: 8px;
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'};
    background: transparent;
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
    color-scheme: ${({ theme }) => (theme.mode === 'dark' ? 'dark' : 'light')};
    transition: border-color 0.15s, box-shadow 0.15s;
    &:focus {
      outline: none;
      border-color: var(--ach-base);
      box-shadow: 0 0 0 3px var(--ach-ring);
    }
  }
`

export const AchievementCheckboxRow = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  user-select: none;
  input {
    width: 15px;
    height: 15px;
    accent-color: var(--ach-base);
    cursor: pointer;
  }
`

export const AchievementLinkLabel = styled.span`
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const AchievementLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)'};
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)'};
  }
  &:focus-visible {
    outline: 2px solid var(--ach-base);
    outline-offset: 2px;
  }
`

export const AchievementLinkedChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 240px;
  padding: 2px 6px 2px 9px;
  font-size: 11.5px;
  font-weight: 600;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: transparent;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#5eead4' : '#0f766e')};
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

export const AchievementLinkClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.15s;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)'};
  }
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
`

export const AchievementFormActions = styled.div`
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 7px;
  margin-top: 1px;
`

export const AchievementSaveBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 13px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
  border: none;
  cursor: pointer;
  color: #ffffff;
  background: var(--ach-base);
  transition: background 0.14s ease, opacity 0.14s ease;
  &:hover:not(:disabled) {
    background: var(--ach-strong);
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

export const AchievementCancelBtn = styled.button`
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)'};
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)'};
    color: ${({ theme }) =>
      theme.mode === 'dark' ? theme.colors.text.primary : '#0f172a'};
  }
`

export const AchievementEmpty = styled.p`
  margin: 0;
  padding: 6px 2px 2px;
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

// ─── 가계도 가족 퀵액션 (ego 기준 자녀/부모/배우자 추가·기존 인물 연결) ──────
export const FamilyActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
`

export const FamilyActionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px dashed
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)'};
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.28)'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)'};
  }
  /* aria-disabled(포커스 유지형 비활성)도 native disabled와 동일한 시각 + hover 무효화 */
  &:disabled,
  &[aria-disabled='true'] {
    opacity: 0.5;
    cursor: default;
  }
  &[aria-disabled='true']:hover {
    color: ${({ theme }) => theme.colors.text.secondary};
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)'};
    background: transparent;
  }
`
