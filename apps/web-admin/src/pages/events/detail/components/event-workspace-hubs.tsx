/**
 * 사건 상세 상단 통합 허브 메뉴 2종:
 *  1) EventAddRecordHub (`+ 기록 추가`) — 본문 곳곳에 흩어져 있던 5종 빈 항목 추가 패턴
 *     (⋯ 메타 추가 · 더 기록하기 · 더 연결하기 · 모듈 추가)을 1줄 뜻풀이와 함께 한 곳의 카탈로그로 통합.
 *  2) EventAiHub (`AI 도우미`) — 7곳에 파편화되어 역할 구분이 어려웠던 AI 기능을 목적별 설명과 함께 한 메뉴로 통합.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'

import {
  FiBarChart2,
  FiBookOpen,
  FiCalendar,
  FiChevronDown,
  FiCpu,
  FiEdit3,
  FiFileText,
  FiFlag,
  FiGitMerge,
  FiGlobe,
  FiImage,
  FiLayers,
  FiMap,
  FiPlus,
  FiRefreshCw,
  FiShield,
  FiShuffle,
  FiType,
  FiUsers,
  FiZap,
} from 'react-icons/fi'
import styled from 'styled-components'

import {
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairline,
  ledgerHairlineStrong,
  ledgerHoverFill,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'

export interface AddRecordHubItem {
  id: string
  icon: ReactNode
  title: string
  description: string
  badge?: string
  onSelect: () => void
}

export interface AddRecordHubSection {
  id: string
  label: string
  items: AddRecordHubItem[]
}

export interface EventAddRecordHubProps {
  isCollection: boolean
  isMilitaryContext: boolean
  onAddSubtitle?: () => void
  onAddOriginalTitle?: () => void
  onAddOriginalDate?: () => void
  onAddSeries?: () => void
  onAddImage?: () => void
  onWriteSummary?: () => void
  onWriteBackground?: () => void
  onWriteNarrative?: () => void
  onWriteAftermath?: () => void
  onOpenActors: () => void
  onOpenMetrics: () => void
  onOpenForces?: () => void
  onOpenTerritory: () => void
  onOpenStatehood: () => void
  onOpenTreaty?: () => void
  onOpenContextLinks: () => void
  onOpenLinks: () => void
}

export function EventAddRecordHub({
  isCollection,
  isMilitaryContext,
  onAddSubtitle,
  onAddOriginalTitle,
  onAddOriginalDate,
  onAddSeries,
  onAddImage,
  onWriteSummary,
  onWriteBackground,
  onWriteNarrative,
  onWriteAftermath,
  onOpenActors,
  onOpenMetrics,
  onOpenForces,
  onOpenTerritory,
  onOpenStatehood,
  onOpenTreaty,
  onOpenContextLinks,
  onOpenLinks,
}: EventAddRecordHubProps) {
  const [open, setOpen] = useState(false)
  const hostRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (pointerEvent: MouseEvent) => {
      if (!hostRef.current?.contains(pointerEvent.target as Node)) setOpen(false)
    }
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const metaItems: AddRecordHubItem[] = [
    ...(onAddSubtitle
      ? [
          {
            id: 'subtitle',
            icon: <FiType aria-hidden />,
            title: '부제 · 이칭 · 작전명',
            description: '통칭이나 작전명, 핵심 성격을 제목 아래 한 줄로 덧붙입니다',
            onSelect: onAddSubtitle,
          },
        ]
      : []),
    ...(onAddOriginalTitle
      ? [
          {
            id: 'original-title',
            icon: <FiGlobe aria-hidden />,
            title: '원어 · 한자 사건명',
            description: '현지 원어 표기나 한자 사건명을 제목 아래에 병기합니다',
            onSelect: onAddOriginalTitle,
          },
        ]
      : []),
    ...(onAddOriginalDate
      ? [
          {
            id: 'original-date',
            icon: <FiCalendar aria-hidden />,
            title: '원 사료 날짜 (음력 · 구력)',
            description: '음력·율리우스력 등 사료에 적힌 원래 역법 날짜를 기록합니다',
            onSelect: onAddOriginalDate,
          },
        ]
      : []),
    ...(onAddSeries
      ? [
          {
            id: 'series',
            icon: <FiRefreshCw aria-hidden />,
            title: '정기 회의 · 행사 시리즈',
            description: '회차별로 이어지는 정상회의·정례 행사 시리즈에 묶습니다',
            onSelect: onAddSeries,
          },
        ]
      : []),
    ...(onAddImage
      ? [
          {
            id: 'image',
            icon: <FiImage aria-hidden />,
            title: '사료 · 대표 이미지',
            description: '관련 사진·지도·사료 이미지를 캡션과 함께 등록합니다',
            onSelect: onAddImage,
          },
        ]
      : []),
  ]

  const narrativeItems: AddRecordHubItem[] = [
    ...(onWriteSummary
      ? [
          {
            id: 'summary',
            icon: <FiEdit3 aria-hidden />,
            title: '사건 핵심 요약',
            description: '언제·누구 사이의 어떤 사건인지 한두 문단으로 개괄합니다',
            onSelect: onWriteSummary,
          },
        ]
      : []),
    ...(onWriteBackground
      ? [
          {
            id: 'background',
            icon: <FiBookOpen aria-hidden />,
            title: '배경 · 원인 서술',
            description: '사건 직전의 정세, 구조적 원인, 직접적인 도화선을 적습니다',
            onSelect: onWriteBackground,
          },
        ]
      : []),
    ...(onWriteNarrative
      ? [
          {
            id: 'narrative',
            icon: <FiLayers aria-hidden />,
            title: isCollection ? '하위 사건 연표' : '전개 단락 서술',
            description: isCollection
              ? '세부 하위 사건(전투·회담·조약 등)을 시간순으로 추가합니다'
              : '발단·전환점·결말 순으로 사건 경과를 단락별로 서술합니다',
            onSelect: onWriteNarrative,
          },
        ]
      : []),
    ...(onWriteAftermath
      ? [
          {
            id: 'aftermath',
            icon: <FiFileText aria-hidden />,
            title: '여파 · 파장 서술',
            description: '사건 직후의 영향과 국제질서·후속 사건에 남긴 파장을 적습니다',
            onSelect: onWriteAftermath,
          },
        ]
      : []),
  ]

  const actorAndOutcomeItems: AddRecordHubItem[] = [
    {
      id: 'actors',
      icon: <FiUsers aria-hidden />,
      title: '참여 주체 · 대립 진영',
      description: '관여한 국가·인물·기관·정당·기업을 연결하고 진영을 나눕니다',
      badge: '참여',
      onSelect: onOpenActors,
    },
    {
      id: 'metrics',
      icon: <FiBarChart2 aria-hidden />,
      title: '피해 · 규모 수치',
      description: '병력·사상자·피해액·득표율 등 출처 기반 숫자를 기록합니다',
      badge: '결과·수치',
      onSelect: onOpenMetrics,
    },
    ...(isMilitaryContext && onOpenForces
      ? [
          {
            id: 'forces',
            icon: <FiShield aria-hidden />,
            title: '참전 부대 편성 · 병기 · 교리',
            description: '진영별 투입 군부대(전투서열), 주요 장비, 작전 교리를 비교합니다',
            badge: '전력',
            onSelect: onOpenForces,
          },
        ]
      : []),
    {
      id: 'territory',
      icon: <FiMap aria-hidden />,
      title: '영토 이전 기록',
      description: '할양·병합·반환으로 넘어간 영토와 국가별 득실을 기록합니다',
      badge: '결과·수치',
      onSelect: onOpenTerritory,
    },
    {
      id: 'statehood',
      icon: <FiFlag aria-hidden />,
      title: '국가 성립 · 소멸',
      description: '이 사건의 결과로 건국·독립·멸망한 국가를 지정합니다',
      badge: '결과·수치',
      onSelect: onOpenStatehood,
    },
  ]

  const linkItems: AddRecordHubItem[] = [
    ...(onOpenTreaty
      ? [
          {
            id: 'treaty',
            icon: <FiFileText aria-hidden />,
            title: '체결 · 관련 조약',
            description: '이 사건에서 체결·비준·파기된 조약을 연결하거나 생성합니다',
            badge: '연관',
            onSelect: onOpenTreaty,
          },
        ]
      : []),
    {
      id: 'relations',
      icon: <FiShuffle aria-hidden />,
      title: '소속 · 전후 인과 사건',
      description: '소속된 큰 사건이나 원인이 된 사건·결과로 이어진 사건을 연결합니다',
      badge: '연관',
      onSelect: onOpenLinks,
    },
    {
      id: 'context-links',
      icon: <FiGlobe aria-hidden />,
      title: '작용 요인 (지형 · 기후 · 법령 · 시설)',
      description: '사건 전개에 영향을 준 지형·하천·기후·법령·기반시설을 연결합니다',
      badge: '연관',
      onSelect: onOpenContextLinks,
    },
  ]

  const sections: AddRecordHubSection[] = [
    ...(metaItems.length > 0
      ? [{ id: 'sec-meta', label: '비어 있는 표제 · 일시 · 사진', items: metaItems }]
      : []),
    ...(narrativeItems.length > 0
      ? [{ id: 'sec-narrative', label: '비어 있는 본문 서술', items: narrativeItems }]
      : []),
    { id: 'sec-actors-outcomes', label: '참여 주체 · 사건 결과 · 수치', items: actorAndOutcomeItems },
    { id: 'sec-links', label: '사건 관계망 · 작용 요인', items: linkItems },
  ]

  const runAction = (action: () => void) => {
    setOpen(false)
    action()
  }

  return (
    <Host ref={hostRef}>
      <HubTrigger
        type="button"
        $active={open}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="사건 기록 항목 추가"
        title="이 사건에 추가할 수 있는 항목과 각 기능의 의미를 한눈에 봅니다"
        onClick={() => setOpen((prev) => !prev)}
      >
        <FiPlus aria-hidden />
        <TriggerLabel>기록 추가</TriggerLabel>
        <ChevronIcon aria-hidden />
      </HubTrigger>

      {open && (
        <Popover role="menu" aria-label="기록 추가 카탈로그">
          <PopoverHeader>
            <strong>이 사건에 기록 추가</strong>
            <span>항목을 누르면 해당 위치로 이동해 바로 입력을 시작합니다</span>
          </PopoverHeader>
          <PopoverBody>
            {sections.map((sectionItem, sectionIndex) => (
              <SectionBlock key={sectionItem.id}>
                {sectionIndex > 0 && <SectionDivider role="separator" />}
                <SectionTitle>{sectionItem.label}</SectionTitle>
                {sectionItem.items.map((entry) => (
                  <CatalogItem
                    key={entry.id}
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(entry.onSelect)}
                  >
                    <ItemIconWrap>{entry.icon}</ItemIconWrap>
                    <ItemTextCol>
                      <ItemTitleRow>
                        <ItemTitle>{entry.title}</ItemTitle>
                        {entry.badge && <ItemBadge>{entry.badge}</ItemBadge>}
                      </ItemTitleRow>
                      <ItemDesc>{entry.description}</ItemDesc>
                    </ItemTextCol>
                  </CatalogItem>
                ))}
              </SectionBlock>
            ))}
          </PopoverBody>
        </Popover>
      )}
    </Host>
  )
}

export interface EventAiHubProps {
  isCollection: boolean
  gapFillActive: boolean
  bulkNarrativeActive: boolean
  canOrganizeSides: boolean
  onToggleGapFill: () => void
  onOpenBulkNarrative?: () => void
  onOpenSectionAi: (kind: 'background' | 'narrative' | 'aftermath') => void
  onOpenSidesAi: () => void
  onOpenRelatedSection: () => void
}

export function EventAiHub({
  isCollection,
  gapFillActive,
  bulkNarrativeActive,
  canOrganizeSides,
  onToggleGapFill,
  onOpenBulkNarrative,
  onOpenSectionAi,
  onOpenSidesAi,
  onOpenRelatedSection,
}: EventAiHubProps) {
  const [open, setOpen] = useState(false)
  const hostRef = useRef<HTMLSpanElement>(null)
  const anyActive = gapFillActive || bulkNarrativeActive

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (pointerEvent: MouseEvent) => {
      if (!hostRef.current?.contains(pointerEvent.target as Node)) setOpen(false)
    }
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const runAction = (action: () => void) => {
    setOpen(false)
    action()
  }

  return (
    <Host ref={hostRef}>
      <AiHubTrigger
        type="button"
        $active={open || anyActive}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="AI 사건 작성 도우미"
        title="누락된 참여 주체 채우기 · 본문 서술 초안 작성 · 진영 자동 편성"
        onClick={() => setOpen((prev) => !prev)}
      >
        <FiZap aria-hidden />
        <TriggerLabel>AI 도우미</TriggerLabel>
        <ChevronIcon aria-hidden />
      </AiHubTrigger>

      {open && (
        <Popover role="menu" aria-label="AI 도우미 작업 선택">
          <PopoverHeader>
            <strong>AI 사건 도우미</strong>
            <span>원하는 작업을 고르면 제안 내용을 먼저 검토한 뒤 선택 반영합니다</span>
          </PopoverHeader>
          <PopoverBody>
            <SectionBlock>
              <SectionTitle>구조화 데이터 · 관계 제안</SectionTitle>
              <CatalogItem
                type="button"
                role="menuitem"
                $highlighted={gapFillActive}
                onClick={() => runAction(onToggleGapFill)}
              >
                <ItemIconWrap $accent>
                  <FiZap aria-hidden />
                </ItemIconWrap>
                <ItemTextCol>
                  <ItemTitleRow>
                    <ItemTitle>
                      {gapFillActive ? '누락 정보 채우기 패널 닫기' : '누락 정보 자동 채우기'}
                    </ItemTitle>
                    <ItemBadge $accent>추천</ItemBadge>
                  </ItemTitleRow>
                  <ItemDesc>
                    비어 있는 부제·장소·키워드·참여국·인물·조직·참전 부대·연관 사건을 한 번에 찾아 제안합니다
                  </ItemDesc>
                </ItemTextCol>
              </CatalogItem>

              {canOrganizeSides && (
                <CatalogItem
                  type="button"
                  role="menuitem"
                  onClick={() => runAction(onOpenSidesAi)}
                >
                  <ItemIconWrap $accent>
                    <FiGitMerge aria-hidden />
                  </ItemIconWrap>
                  <ItemTextCol>
                    <ItemTitleRow>
                      <ItemTitle>대립 진영 자동 편성</ItemTitle>
                      <ItemBadge>참여</ItemBadge>
                    </ItemTitleRow>
                    <ItemDesc>
                      연결된 참여 국가·인물을 분석해 양측 진영 이름, 승패 결과, 진영 배정을 정리합니다
                    </ItemDesc>
                  </ItemTextCol>
                </CatalogItem>
              )}

              <CatalogItem
                type="button"
                role="menuitem"
                onClick={() => runAction(onOpenRelatedSection)}
              >
                <ItemIconWrap $accent>
                  <FiShuffle aria-hidden />
                </ItemIconWrap>
                <ItemTextCol>
                  <ItemTitleRow>
                    <ItemTitle>인과 · 전후 사건 탐색</ItemTitle>
                    <ItemBadge>연관</ItemBadge>
                  </ItemTitleRow>
                  <ItemDesc>
                    연관 탭의 인과 사건 구역으로 이동해 원인이 되었거나 결과로 이어진 사건을 잇습니다
                  </ItemDesc>
                </ItemTextCol>
              </CatalogItem>
            </SectionBlock>

            <SectionDivider role="separator" />

            <SectionBlock>
              <SectionTitle>본문 서술 초안 작성 (개요 탭)</SectionTitle>
              {onOpenBulkNarrative && (
                <CatalogItem
                  type="button"
                  role="menuitem"
                  $highlighted={bulkNarrativeActive}
                  onClick={() => runAction(onOpenBulkNarrative)}
                >
                  <ItemIconWrap $accent>
                    <FiCpu aria-hidden />
                  </ItemIconWrap>
                  <ItemTextCol>
                    <ItemTitleRow>
                      <ItemTitle>
                        {isCollection ? '배경 · 여파 한 번에 쓰기' : '배경 · 전개 · 여파 한 번에 쓰기'}
                      </ItemTitle>
                      <ItemBadge $accent>일괄 초안</ItemBadge>
                    </ItemTitleRow>
                    <ItemDesc>
                      아직 비어 있는 사건 서술 전체의 뼈대와 단락 초안을 한 번에 작성합니다
                    </ItemDesc>
                  </ItemTextCol>
                </CatalogItem>
              )}

              <QuickSectionRow role="group" aria-label="갈래별 AI 초안 바로 열기">
                <QuickSectionBtn
                  type="button"
                  onClick={() => runAction(() => onOpenSectionAi('background'))}
                >
                  <FiCpu size={12} aria-hidden />
                  배경 초안
                </QuickSectionBtn>
                {!isCollection && (
                  <QuickSectionBtn
                    type="button"
                    onClick={() => runAction(() => onOpenSectionAi('narrative'))}
                  >
                    <FiCpu size={12} aria-hidden />
                    전개 초안
                  </QuickSectionBtn>
                )}
                <QuickSectionBtn
                  type="button"
                  onClick={() => runAction(() => onOpenSectionAi('aftermath'))}
                >
                  <FiCpu size={12} aria-hidden />
                  여파 초안
                </QuickSectionBtn>
              </QuickSectionRow>
            </SectionBlock>
          </PopoverBody>
        </Popover>
      )}
    </Host>
  )
}

const Host = styled.span`
  position: relative;
  display: inline-flex;
`

const HubTrigger = styled.button<{ $active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? ledgerHairlineStrong(theme.mode) : 'transparent'};
  background: ${({ theme, $active }) =>
    $active ? ledgerHoverFill(theme.mode) : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.text.primary : metaText};
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition:
    background 0.14s ease,
    color 0.14s ease,
    border-color 0.14s ease;

  svg {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => ledgerHoverFill(theme.mode)};
    border-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }
`

const AiHubTrigger = styled(HubTrigger)`
  color: ${({ theme }) => ledgerAccent(theme.mode)};
  background: ${({ theme, $active }) =>
    $active ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  border-color: ${({ theme, $active }) =>
    $active ? ledgerAccentBorder(theme.mode) : 'transparent'};

  &:hover {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    border-color: ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }
`

const TriggerLabel = styled.span`
  @container eventdetail (max-width: 760px) {
    display: none;
  }
`

const ChevronIcon = styled(FiChevronDown)`
  width: 11px !important;
  height: 11px !important;
  opacity: 0.72;

  @container eventdetail (max-width: 760px) {
    display: none;
  }
`

const Popover = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 35;
  width: 344px;
  max-width: calc(100vw - 24px);
  border-radius: ${RADIUS.MD};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: ${({ theme }) => ledgerBackground(theme.mode)};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 14px 36px rgba(0, 0, 0, 0.58)'
      : '0 14px 36px rgba(0, 0, 0, 0.13)'};
  overflow: hidden;
`

const PopoverHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 13px 9px;
  border-bottom: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};

  strong {
    font-size: 12.5px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }

  span {
    font-size: 11.5px;
    line-height: 1.45;
    color: ${metaText};
  }
`

const PopoverBody = styled.div`
  max-height: min(72vh, 480px);
  overflow-y: auto;
  padding: 6px;
`

const SectionBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const SectionDivider = styled.div`
  height: 1px;
  margin: 5px 6px;
  background: ${({ theme }) => ledgerHairline(theme.mode)};
`

const SectionTitle = styled.div`
  padding: 5px 8px 3px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: ${metaText};
`

const CatalogItem = styled.button<{ $highlighted?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 9px;
  width: 100%;
  padding: 7px 8px;
  border: 1px solid
    ${({ theme, $highlighted }) =>
      $highlighted ? ledgerAccentBorder(theme.mode) : 'transparent'};
  border-radius: ${RADIUS.SM};
  background: ${({ theme, $highlighted }) =>
    $highlighted ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;

  &:hover,
  &:focus-visible {
    background: ${({ theme, $highlighted }) =>
      $highlighted
        ? ledgerAccentSubtle(theme.mode)
        : theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.06)'
          : 'rgba(0, 0, 0, 0.045)'};
    outline: none;
  }
`

const ItemIconWrap = styled.span<{ $accent?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => ledgerHairline(theme.mode)};
  background: ${({ theme, $accent }) =>
    $accent ? ledgerAccentSubtle(theme.mode) : 'transparent'};
  color: ${({ theme, $accent }) =>
    $accent ? ledgerAccent(theme.mode) : theme.colors.text.secondary};
  flex-shrink: 0;

  svg {
    width: 13px;
    height: 13px;
  }
`

const ItemTextCol = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
`

const ItemTitleRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`

const ItemTitle = styled.span`
  font-size: 12.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ItemBadge = styled.span<{ $accent?: boolean }>`
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $accent }) =>
      $accent ? ledgerAccentBorder(theme.mode) : ledgerHairline(theme.mode)};
  font-size: 10px;
  font-weight: 650;
  color: ${({ theme, $accent }) =>
    $accent ? ledgerAccent(theme.mode) : metaText};
`

const ItemDesc = styled.span`
  font-size: 11.5px;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
  word-break: keep-all;
`

const QuickSectionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px 8px 4px;
`

const QuickSectionBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;

  svg {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:hover,
  &:focus-visible {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)')};
    color: ${({ theme }) => ledgerAccent(theme.mode)};
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
    outline: none;
  }
`
