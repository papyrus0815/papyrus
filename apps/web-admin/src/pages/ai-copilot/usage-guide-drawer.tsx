import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'

import {
  LuArrowRight,
  LuBookOpen,
  LuDatabase,
  LuFileText,
  LuLock,
  LuScrollText,
  LuShieldCheck,
  LuX,
} from 'react-icons/lu'
import styled, { css } from 'styled-components'

import {
  BODY_TEXT,
  DIGIT_DISPLAY,
  MOTION,
  ledgerChipFill,
  ledgerElevated,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerScrim,
} from '@/entities/event/ui/ledger-tokens'
import { Z_INDEX } from '@/shared/styles/z-index'

const ROUND_SANS =
  "'Google Sans', 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif"

type GuideTabTarget = 'rag' | 'ingest' | 'agent' | 'eval'
type GuideTone = 'indigo' | 'amber' | 'emerald' | 'sky'

interface UsageGuideDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectTab: (tab: GuideTabTarget) => void
}

export function UsageGuideDrawer({
  isOpen,
  onClose,
  onSelectTab,
}: UsageGuideDrawerProps) {
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const jumpTo = (target: GuideTabTarget) => {
    onSelectTab(target)
    onClose()
  }

  return createPortal(
    <>
      <Backdrop onClick={onClose} aria-hidden="true" />
      <DrawerPanel
        role="dialog"
        aria-modal="true"
        aria-label="사료 리서치 사용 안내"
      >
        <DrawerHeader>
          <HeaderTitleGroup>
            <HeaderBadge>
              <LuScrollText size={16} />
            </HeaderBadge>
            <div>
              <h2>사료 리서치 사용 안내</h2>
              <p>근거 각주 질의부터 원문 발췌 등록, 사료 점검까지 한눈에 보기</p>
            </div>
          </HeaderTitleGroup>
          <CloseBtn type="button" onClick={onClose} aria-label="안내 닫기">
            <LuX size={17} />
          </CloseBtn>
        </DrawerHeader>

        <DrawerBody>
          <SectionBlock>
            <SectionLabel>메뉴별 활용법</SectionLabel>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox $tone="indigo">
                    <LuBookOpen size={14} />
                  </IconBox>
                  사료 질의 — 출처 각주가 달린 답변 받기
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('rag')}>
                  열기 <LuArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  사건 배경, 조약 조항, 법령 내용, 학설별 피해 수치를 묻거나 추천
                  질문 카드를 누릅니다.
                </li>
                <li>
                  특정 시대 이전 사료만 대조하려면 <b>연도 상한</b>을 켜고
                  연도(예: <code>1939</code>)를 입력합니다.
                </li>
                <li>
                  답변 속 <b>C1 · C2</b> 알약을 누르면 우측 참조 사료 카드가
                  강조되며, <b>원문 열기</b>로 정본 상세로 이동합니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox $tone="amber">
                    <LuFileText size={14} />
                  </IconBox>
                  문서로 등록 — 조약문·사료를 초안으로 발췌
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('ingest')}>
                  열기 <LuArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  편집기에 조약문·법령·사료를 붙여넣거나{' '}
                  <b>파일 열기(PDF·TXT·HTML)</b> 또는 URL을 입력합니다.
                </li>
                <li>
                  <b>원문에서 항목 추출</b>을 누르면 사건 제목·개요, 조항, 표 안의
                  수치, 날짜 이상 여부가 자동 분리됩니다.
                </li>
                <li>
                  다듬은 뒤 반영할 항목(<b>사건·단락</b>, <b>조약·조항</b>,{' '}
                  <b>법령</b>, <b>수치</b>)을 골라 한 번에 저장합니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox $tone="emerald">
                    <LuShieldCheck size={14} />
                  </IconBox>
                  기록 점검 — 출처 누락·날짜 역전 찾기
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('agent')}>
                  열기 <LuArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  자주 쓰는 점검 프리셋을 고르거나 찾고 싶은 조건을 적은 뒤{' '}
                  <b>점검 실행</b>을 누릅니다.
                </li>
                <li>
                  출처 인용이 비어 있는 수치, 서명일·발효일이 어긋난 조약, 세부
                  조항이 빠진 조약을 모아 보여줍니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox $tone="sky">
                    <LuDatabase size={14} />
                  </IconBox>
                  색인 · 내역 — 서고 색인 갱신 및 진단 로그
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('eval')}>
                  열기 <LuArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  우측 상단 <b>모델 선택</b> 알약에서 빠른 응답용 Flash부터 고추론
                  모델까지 즉시 전환할 수 있습니다.
                </li>
                <li>
                  새 사건·조약을 여러 건 등록한 뒤에는 상단 <b>색인 갱신</b>을
                  눌러 최신 검색 서고에 반영하세요.
                </li>
              </StepOrderedList>
            </FeatureCard>
          </SectionBlock>

          <SectionBlock>
            <SectionLabel>자동 인식되는 원문 서식 팁</SectionLabel>
            <FormatSampleBox>{`# 조약 또는 법령 제목 (1919년 6월 28일 서명)

제1조(목적) 조항 번호가 있으면 조항 단위로 나뉩니다.
비밀의정서 부속 합의
제1조 '비밀의정서'·'극비' 아래는 비밀 조항으로 분류됩니다.

| 항목 | 수치 | 비고 |
| 동원 병력 | 100,000~120,000 | 표는 측정 수치로 추출됩니다 |`}</FormatSampleBox>
          </SectionBlock>

          <SectionBlock>
            <SectionLabel>단축키 · 보안 안내</SectionLabel>
            <ShortcutGrid>
              <ShortcutRow>
                <span>질문 바로 실행</span>
                <div>
                  <Kbd>⌘</Kbd> + <Kbd>Enter</Kbd>
                </div>
              </ShortcutRow>
              <ShortcutRow>
                <span>어느 화면에서든 리서치 열기</span>
                <div>
                  <Kbd>⌘</Kbd> + <Kbd>K</Kbd>
                </div>
              </ShortcutRow>
              <ShortcutRow>
                <span>안내 창 닫기</span>
                <div>
                  <Kbd>Esc</Kbd>
                </div>
              </ShortcutRow>
            </ShortcutGrid>

            <SecurityNote>
              <LuLock size={14} />
              <span>
                원문 속 주민등록번호·전화번호·이메일 등 개인식별정보는 외부 전송
                전에 자동 마스킹되며, 비밀 조항이나{' '}
                <b>외부 전송 없이 내부에서만 분석</b> 문서는 외부로 전송되지
                않습니다.
              </span>
            </SecurityNote>
          </SectionBlock>
        </DrawerBody>
      </DrawerPanel>
    </>,
    document.body,
  )
}

const toneIconCss = (tone: GuideTone, mode: 'light' | 'dark') => {
  if (tone === 'amber') {
    return css`
      background: ${mode === 'dark'
        ? 'rgba(251, 191, 36, 0.16)'
        : 'rgba(245, 158, 11, 0.12)'};
      color: ${mode === 'dark' ? '#fcd34d' : '#b45309'};
    `
  }
  if (tone === 'emerald') {
    return css`
      background: ${mode === 'dark'
        ? 'rgba(52, 211, 153, 0.16)'
        : 'rgba(16, 185, 129, 0.12)'};
      color: ${mode === 'dark' ? '#6ee7b7' : '#059669'};
    `
  }
  if (tone === 'sky') {
    return css`
      background: ${mode === 'dark'
        ? 'rgba(56, 189, 248, 0.16)'
        : 'rgba(14, 165, 233, 0.12)'};
      color: ${mode === 'dark' ? '#7dd3fc' : '#0284c7'};
    `
  }
  return css`
    background: ${mode === 'dark'
      ? 'rgba(129, 140, 248, 0.16)'
      : 'rgba(99, 102, 241, 0.11)'};
    color: ${mode === 'dark' ? '#a5b4fc' : '#4f46e5'};
  `
}

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.DRAWER_OVERLAY};
  background: ${({ theme }) => ledgerScrim(theme.mode)};
  backdrop-filter: blur(3px);
`

const DrawerPanel = styled.aside`
  ${BODY_TEXT}
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(520px, 94vw);
  z-index: ${Z_INDEX.DRAWER_CONTENT};
  background: ${({ theme }) => ledgerElevated(theme.mode)};
  border-left: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  box-shadow: -12px 0 36px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  color: ${({ theme }) => theme.colors.text.primary};
`

const DrawerHeader = styled.header`
  padding: 18px 22px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
`

const HeaderBadge = styled.span`
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  ${({ theme }) => toneIconCss('amber', theme.mode)}
`

const HeaderTitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  h2 {
    margin: 0;
    font-family: ${ROUND_SANS};
    font-size: 16px;
    font-weight: 750;
    letter-spacing: -0.02em;
  }

  p {
    margin: 2px 0 0;
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const CloseBtn = styled.button`
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerChipFill(theme.mode)};
  }
`

const DrawerBody = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 20px 22px 36px;
  display: flex;
  flex-direction: column;
  gap: 22px;
`

const SectionBlock = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const SectionLabel = styled.h3`
  margin: 0;
  font-family: ${ROUND_SANS};
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FeatureCard = styled.div`
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#ffffff'};
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const FeatureTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const FeatureTitle = styled.div`
  font-family: ${ROUND_SANS};
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 9px;
`

const IconBox = styled.span<{ $tone: GuideTone }>`
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  ${({ theme, $tone }) => toneIconCss($tone, theme.mode)}
`

const JumpBtn = styled.button`
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-family: ${ROUND_SANS};
  font-size: 11.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: all ${MOTION.fast} ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerChipFill(theme.mode)};
  }
`

const StepOrderedList = styled.ol`
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  line-height: 1.58;
  color: ${({ theme }) => theme.colors.text.secondary};

  b {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 650;
  }

  code {
    ${DIGIT_DISPLAY}
    font-size: 11px;
    padding: 0 5px;
    border-radius: 5px;
    background: ${({ theme }) => ledgerChipFill(theme.mode)};
  }
`

const FormatSampleBox = styled.pre`
  ${DIGIT_DISPLAY}
  margin: 0;
  padding: 13px 15px;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#f8f9fb'};
  font-size: 11.5px;
  line-height: 1.62;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
  overflow-x: auto;
`

const ShortcutGrid = styled.div`
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#ffffff'};
  overflow: hidden;
`

const ShortcutRow = styled.div`
  padding: 9px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  &:last-child {
    border-bottom: none;
  }
`

const Kbd = styled.kbd`
  ${DIGIT_DISPLAY}
  display: inline-block;
  padding: 1px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 650;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
`

const SecurityNote = styled.div`
  padding: 11px 14px;
  border-radius: 14px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 11.5px;
  line-height: 1.56;
  color: ${({ theme }) => theme.colors.text.secondary};

  svg {
    margin-top: 2px;
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }

  b {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 650;
  }
`
