import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'

import {
  FiArrowRight,
  FiBookOpen,
  FiCheckSquare,
  FiDatabase,
  FiFilePlus,
  FiLock,
  FiMessageSquare,
  FiX,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  BODY_TEXT,
  DIGIT_DISPLAY,
  MOTION,
  RADIUS,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerChipFill,
  ledgerElevated,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerScrim,
} from '@/entities/event/ui/ledger-tokens'
import { Z_INDEX } from '@/shared/styles/z-index'

type GuideTabTarget = 'rag' | 'ingest' | 'agent' | 'eval'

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
      <DrawerPanel role="dialog" aria-modal="true" aria-label="사료 리서치 사용 안내">
        <DrawerHeader>
          <HeaderTitleGroup>
            <FiBookOpen size={17} />
            <div>
              <h2>사료 리서치 사용 안내</h2>
              <p>질의부터 원문 발췌 등록, 데이터 점검까지 한눈에 익히기</p>
            </div>
          </HeaderTitleGroup>
          <CloseBtn type="button" onClick={onClose} aria-label="안내 닫기">
            <FiX size={18} />
          </CloseBtn>
        </DrawerHeader>

        <DrawerBody>
          {/* 1. 4가지 메뉴별 사용 순서 */}
          <SectionBlock>
            <SectionLabel>메뉴별 사용 방법</SectionLabel>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox>
                    <FiMessageSquare size={14} />
                  </IconBox>
                  1. 사료 질의 — 출처 각주가 달린 답변 받기
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('rag')}>
                  열기 <FiArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  하단 입력창에 사건 배경, 조약 조항, 법령 내용, 피해 수치 등을
                  질문하거나 추천 질문을 누릅니다.
                </li>
                <li>
                  특정 시대 시점까지만 보고 싶다면 <b>연도 상한 지정</b>을 켜고
                  연도(예: <code>1939</code>)를 입력합니다.
                </li>
                <li>
                  답변 문장 끝의 <b>C1 · C2</b> 번호를 누르면 우측 목록에서
                  근거가 된 원문 구절이 강조되며, <b>원문 열기</b>로 해당
                  사건·조약 상세 페이지로 바로 이동합니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox>
                    <FiFilePlus size={14} />
                  </IconBox>
                  2. 문서로 등록 — 긴 원문을 사건·조약·수치로 자동 정리
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('ingest')}>
                  열기 <FiArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  좌측 편집기에 조약문·법령·사료 텍스트를 붙여넣거나 상단{' '}
                  <b>파일 열기(PDF·TXT·HTML)</b> 또는 웹 URL을 입력합니다.
                </li>
                <li>
                  좌측 하단 <b>원문에서 항목 추출</b>을 누르면 우측에 사건 제목,
                  개요, 조항 목록, 표 안의 수치, 날짜 이상 여부가 분리됩니다.
                </li>
                <li>
                  내용을 다듬은 뒤 우측 하단에서 저장할 항목(<b>사건·단락</b>,{' '}
                  <b>조약·조항</b>, <b>법령</b>, <b>수치</b>)을 체크하고{' '}
                  <b>선택 항목 등록</b>을 누르면 한 번에 반영됩니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox>
                    <FiCheckSquare size={14} />
                  </IconBox>
                  3. 기록 점검 — 누락된 출처·날짜 오류 찾기
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('agent')}>
                  열기 <FiArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  좌측에서 자주 쓰는 점검 항목을 고르거나 찾고 싶은 조건을 적은
                  뒤 <b>점검 실행</b>을 누릅니다.
                </li>
                <li>
                  출처 인용이 비어 있는 수치, 서명일과 발효일이 어긋난 조약,
                  본문 조항이 빠진 조약을 표로 모아 보여줍니다.
                </li>
              </StepOrderedList>
            </FeatureCard>

            <FeatureCard>
              <FeatureTop>
                <FeatureTitle>
                  <IconBox>
                    <FiDatabase size={14} />
                  </IconBox>
                  4. 색인 · 내역 — 검색 대상 갱신 및 작업 기록 확인
                </FeatureTitle>
                <JumpBtn type="button" onClick={() => jumpTo('eval')}>
                  열기 <FiArrowRight size={12} />
                </JumpBtn>
              </FeatureTop>
              <StepOrderedList>
                <li>
                  우측 상단 <b>모델 선택 버튼</b>을 눌러 용도에 맞게 분석 모델(빠른 응답용 Flash · 추론 강화용 Gemini 4 Hydrogen/Neon/Carbon 등)을 즉시 전환할 수 있습니다.
                </li>
                <li>
                  다른 화면에서 새로운 사건이나 조약을 여러 건 추가했다면 우측
                  상단 <b>색인 갱신</b>을 눌러 최신 검색 대상에 반영하세요.
                </li>
                <li>
                  최근 질의·추출 내역과 민감정보 보호 처리 여부를 시간순으로
                  확인할 수 있습니다.
                </li>
              </StepOrderedList>
            </FeatureCard>
          </SectionBlock>

          {/* 2. 문서 자동 인식 서식 팁 */}
          <SectionBlock>
            <SectionLabel>문서로 등록 시 잘 인식되는 원문 서식 팁</SectionLabel>
            <TipDesc>
              평문 그대로 붙여넣어도 동작하지만, 아래처럼 조항 번호나 표 형식이
              포함되어 있으면 조항과 정량 수치를 훨씬 정확하게 분리합니다.
            </TipDesc>
            <FormatSampleBox>{`# 조약 또는 법령 제목 (1919년 6월 28일 서명)

제1장 본문 규정
제1조(목적) 조항 제목과 본문을 적으면 조항 단위로 나뉩니다.
비밀의정서 부속 합의
제1조 '비밀의정서'·'극비' 아래 조항은 비밀 조항으로 자동 분류됩니다.

| 항목 | 수치 | 비고 |
| --- | --- | --- |
| 동원 병력 | 100,000~120,000 | 표는 측정 수치 초안으로 추출됩니다 |

[1] 출처 서적명, p. 123-125 (각주는 출처·인용 위치로 연결됩니다)`}</FormatSampleBox>
          </SectionBlock>

          {/* 3. 단축키 및 개인정보 보호 안내 */}
          <SectionBlock>
            <SectionLabel>단축키 및 보안 안내</SectionLabel>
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
              <FiLock size={14} />
              <span>
                원문 속 주민등록번호·전화번호·이메일·주소 등 개인식별정보는 외부
                전송 전에 자동으로 마스킹되며, 비밀 조항이나{' '}
                <b>외부 전송 없이 내부에서만 분석</b> 옵션을 켠 문서는 외부로
                전송되지 않습니다.
              </span>
            </SecurityNote>
          </SectionBlock>
        </DrawerBody>
      </DrawerPanel>
    </>,
    document.body,
  )
}

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${Z_INDEX.DRAWER_OVERLAY};
  background: ${({ theme }) => ledgerScrim(theme.mode)};
  backdrop-filter: blur(2px);
`

const DrawerPanel = styled.aside`
  ${BODY_TEXT}
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(540px, 94vw);
  z-index: ${Z_INDEX.DRAWER_CONTENT};
  background: ${({ theme }) => ledgerElevated(theme.mode)};
  border-left: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  box-shadow: -12px 0 36px rgba(0, 0, 0, 0.28);
  display: flex;
  flex-direction: column;
  color: ${({ theme }) => theme.colors.text.primary};
`

const DrawerHeader = styled.header`
  padding: 18px 22px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
`

const HeaderTitleGroup = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 11px;

  svg {
    margin-top: 2px;
    flex-shrink: 0;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  p {
    margin: 3px 0 0;
    font-size: 12px;
    color: ${({ theme }) => theme.colors.text.secondary};
  }
`

const CloseBtn = styled.button`
  width: 30px;
  height: 30px;
  border-radius: ${RADIUS.SM};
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
  gap: 24px;
`

const SectionBlock = styled.section`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

const SectionLabel = styled.h3`
  margin: 0;
  font-size: 12px;
  font-weight: 750;
  color: ${({ theme }) => theme.colors.text.tertiary};
  letter-spacing: 0.01em;
`

const FeatureCard = styled.div`
  padding: 13px 15px;
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.022)' : '#f8fafc'};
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
  font-size: 13px;
  font-weight: 750;
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

const IconBox = styled.span`
  width: 24px;
  height: 24px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`

const JumpBtn = styled.button`
  height: 25px;
  padding: 0 9px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerAccentBorder(theme.mode)};
  background: transparent;
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  font: inherit;
  font-size: 11.5px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  transition: background ${MOTION.fast} ease;

  &:hover {
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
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
    padding: 0 4px;
    border-radius: 3px;
    background: ${({ theme }) => ledgerChipFill(theme.mode)};
  }
`

const TipDesc = styled.p`
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const FormatSampleBox = styled.pre`
  ${DIGIT_DISPLAY}
  margin: 0;
  padding: 12px 14px;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#111216' : '#f1f5f9'};
  font-size: 11.5px;
  line-height: 1.62;
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: pre-wrap;
  overflow-x: auto;
`

const ShortcutGrid = styled.div`
  display: flex;
  flex-direction: column;
  border-radius: ${RADIUS.SM};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  overflow: hidden;
`

const ShortcutRow = styled.div`
  padding: 8px 12px;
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
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 650;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  color: ${({ theme }) => theme.colors.text.primary};
`

const SecurityNote = styled.div`
  padding: 10px 12px;
  border-radius: ${RADIUS.SM};
  background: ${({ theme }) => ledgerChipFill(theme.mode)};
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 11.5px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};

  svg {
    margin-top: 2px;
    flex-shrink: 0;
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  b {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`
