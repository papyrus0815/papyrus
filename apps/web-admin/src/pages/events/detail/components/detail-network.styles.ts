import { Link } from 'react-router-dom'
import styled, { css, keyframes } from 'styled-components'

import {
  MOTION,
  ledgerAccent,
  ledgerAccentBorder,
  ledgerAccentHover,
  ledgerAccentSubtle,
  ledgerBackground,
  ledgerHairlineStrong,
  ledgerRowWash,
  ledgerSubtleFill,
  withAlpha,
  RADIUS,
} from '@/entities/event/ui/ledger-tokens'
import { domainAccent, type EventDomainDef } from '@/entities/event/model/event-domain'
import { metaText } from '@/pages/events/styles/theme'

/**
 * 연관(네트워크) 섹션 styled 레이어 — detail-network 컨테이너·블록(parent/children/
 * keywords)·링크 후보 픽커 훅이 공유한다. 스타일만 모은 파일이라 로직 import 없음.
 *
 * 문법은 person-detail-panel의 flat-list-rows 정본(UnifiedCard 계열)을 이 지면
 * 어휘로 번역: 행 사이 `& + &` 헤어라인 · `::before` 인셋 워시 · 킥커 글리프
 * 소프트 디스크 · 편집 크롬 hover-reveal(+focus-visible/hover:none/reduced-motion
 * 폴백 4종). 포커스 링 색은 ledgerAccent로 단일화.
 */

export const HierBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`

/**
 * 블록 마이크로 라벨 — 상위/추가 상위/하위/키워드 공용(용도중립 이름으로 복제 방지).
 *
 * 받는 값이 전부 한글이다('상위 사건'·'하위 사건'·'키워드'). uppercase는 한글에 아무
 * 일도 하지 않고, 0.08em은 라틴 스몰캡스용 트래킹이라 11px 한글을 낱자로 흩뜨린다.
 * 색도 metaText로 — 11px은 text.tertiary가 AA에 가장 크게 미달하는 크기대다.
 */
export const BlockLabel = styled.span`
  display: block;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: ${metaText};
`

/* 안내·고지문 — 목록이 '조건 밖 N건' 같은 누락 고지를 metaText로 옮긴 것과 같은 자리. */
export const HelperNote = styled.span`
  font-size: 12.5px;
  font-weight: 500;
  color: ${metaText};
`

/** 데이터 점검 경고 — 호박색(상태 '주의'), 아이콘 대신 글로 무엇이 이상한지 말한다. 소속 줄 아래 국면 줄과 같은 들여쓰기 */
export const WarnNote = styled.span`
  padding-left: 34px;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.5;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#fbbf24' : '#b45309')};
`

/**
 * 최상위(앵커) 사건 상태 배지 — 상세 상위 블록의 **긍정형·상시 노출** 표기.
 *
 * 기존 계층 크롬은 hover에서만 뜨는 부정형 '해제' 버튼 하나뿐이라, '이 사건이 최상위다'라는
 * 상태를 화면이 한 번도 말하지 않았다(docs/event-root-designation-review.md 근인 1).
 * $reveal 스코프는 TextBtn만 투명화하므로 이 배지는 그 안에서도 항상 보인다.
 */
/**
 * 하위 '모으기' 픽커의 스테이징 바 — 고른 건수와 확정 버튼.
 *
 * SelectModal에는 푸터 슬롯이 없어 headerExtra에 얹는다. 헤더는 목록이 길어져도
 * 스크롤 밖으로 나가지 않아, 50건을 훑으며 고르는 동안 확정 버튼이 늘 보인다.
 */
export const StageBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
`

export const StageCommitBtn = styled.button`
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: ${RADIUS.SM};
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  /**
   * 강조색은 ledgerAccent 하나로 — 여기엔 생 블루(#2563eb)가 박혀 있어 같은 화면의
   * 인디고 액센트(레일·포커스 링)와 계열이 갈려 있었다. ledger-tokens가 "곳곳의 하드코딩을
   * 이 토큰으로 통일한다"고 선언한 바로 그 자리다.
   *
   * ⚠️ 채운 버튼이라 전경색은 모드마다 다르다 — 다크의 ledgerAccent는 **밝은** 인디고
   *    (#a8c7fa)여서 흰 글자를 얹으면 대비가 무너진다. 다크에서는 지면 잉크색을 글자로 쓴다.
   */
  color: ${({ theme }) =>
    theme.mode === 'dark' ? ledgerBackground(theme.mode) : '#fff'};
  background: ${({ theme }) => ledgerAccent(theme.mode)};
  cursor: pointer;

  &:disabled {
    /* 아직 고른 것이 없을 때 — 숨기지 않고 흐리게 둬서 '여기가 확정 지점'을 미리 알린다. */
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0, 0, 0, 0.10)'};
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: default;
  }

  &:not(:disabled):hover {
    background: ${({ theme }) => ledgerAccentHover(theme.mode)};
  }
`

export const TextBtn = styled.button`
  /* 최소 24×24 터치 타깃(WCAG 2.5.8) — 12.5px 텍스트라도 클릭 영역은 24px 확보. */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 24px;
  min-width: 24px;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  /* 기본 opacity는 1 — 투명화는 소속 reveal 스코프($reveal HierRow·ExtraChip)만
     수행하므로, 스코프 밖 TextBtn('새 하위 사건 만들기' 등)은 상시 노출. */
  transition: color ${MOTION.fast}, opacity ${MOTION.fast};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.XS};
    color: ${({ theme }) => theme.colors.text.primary};
    opacity: 1;
  }

  &:disabled {
    /* opacity 감쇠 대신 명시색 — 다크에서 대비 침몰 방지. */
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: not-allowed;
  }
`

/* 칩 '사유' 토글 버튼 — TextBtn 계열, 사유 보유 시 강조·펼침 시 액센트. */
export const ReasonToggleBtn = styled(TextBtn)<{ $hasReason?: boolean }>`
  color: ${({ theme, $hasReason }) =>
    $hasReason ? theme.colors.text.primary : theme.colors.text.tertiary};

  &[aria-expanded='true'] {
    color: ${({ theme }) => ledgerAccent(theme.mode)};
  }
`

/** '외 N개 더 보기' — 공개(비파괴) 컨트롤을 mutation 시그니처(TextBtn)에서 분리.
    어떤 reveal 스코프에도 안 들어가 상시 노출. */
export const MoreBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 24px;
  min-width: 24px;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  transition: color ${MOTION.fast};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.XS};
  }
`

/** $reveal opt-in — 편집 크롬(TextBtn) 은닉은 주 상위 행(parent-block)만.
    추가·등록 어포던스가 있는 행은 미지정으로 상시 노출을 보장한다(AddBtn은
    셀렉터가 TextBtn 한정이라 $reveal 행 안에서도 항상 보임). */
export const HierRow = styled.div<{ $reveal?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;

  ${({ $reveal }) =>
    $reveal &&
    css`
      ${TextBtn} {
        opacity: 0;
      }

      &:hover ${TextBtn},
      &:focus-within ${TextBtn} {
        opacity: 1;
      }

      /* 키보드 포커스 시 가시화 — opacity:0 + hover만 있으면 Tab 이동해도 계속
         투명해 보이지 않는다. */
      ${TextBtn}:focus-visible {
        opacity: 1;
      }

      /* 터치 환경 — hover-reveal은 발견성 0이 되므로 반투명 상시 노출. */
      @media (hover: none) {
        ${TextBtn} {
          opacity: 0.55;
        }
      }
    `}
`

/** 주 상위 링크 — 섹션의 제1 시각 앵커(15px/700). */
export const ParentLink = styled(Link)`
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

export const ExtraParentsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

/** 추가 상위 칩 — 보더 필 해체(무보더), 칩 경계는 interpunct(·)로
    (hero CountryInline·UnifiedFact 전례와 동형). 항목 귀속 편집 컨트롤
    (사유·승격·✕ = 직계 button)만 자기 스코프 hover-reveal. */
export const ExtraChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;

  & + &::before {
    content: '·';
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-weight: 400;
  }

  > button {
    opacity: 0;
  }

  &:hover > button,
  &:focus-within > button {
    opacity: 1;
  }

  > button:focus-visible {
    opacity: 1;
  }

  /* 터치 환경 — hover-reveal은 발견성 0이 되므로 반투명 상시 노출. */
  @media (hover: none) {
    > button {
      opacity: 0.55;
    }
  }
`

/** $pending — 제목 동기화 중 폴백을 정상 제목과 즉시 구분(이탤릭·tertiary). */
export const ExtraChipLink = styled(Link)<{ $pending?: boolean }>`
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: none;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  ${({ $pending }) =>
    $pending &&
    css`
      font-style: italic;
      font-weight: 500;
      color: ${({ theme }) => theme.colors.text.tertiary};
    `}

  &:hover,
  &:focus-visible {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.FOCUS};
  }
`

/* 연결 사유 편집 라인 — 주 상위 행/추가 상위 칩 아래. 좌측 얇은 킥커 + InlineText. */
export const ReasonLine = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-left: 2px;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const ReasonKicker = styled.span`
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

/* 하위 행의 연결 사유 라인 — 행 내부 서브라인(워시 z-index:0 위). 카드 밖
   들여쓰기 매직넘버는 행 편입으로 소멸. */
export const ChildReasonRow = styled.div`
  display: flex;
  position: relative;
  z-index: 1;
  padding: 0;
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`

/**
 * 같은 상위 안의 이전·다음 사건 — 두 장의 카드. 예전엔 라벨 없는 글자 링크가 열 양 끝에 흩어져
 * (전체 폭 지면에서 다음 사건이 오른쪽 끝에 홀로) 무엇으로 가는 링크인지 읽히지 않았다.
 */
export const SiblingNav = styled.nav`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  margin-top: 6px;

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

export const SiblingLink = styled(Link)<{ $alignEnd?: boolean }>`
  grid-column: ${({ $alignEnd }) => ($alignEnd ? '2' : '1')};
  display: flex;
  flex-direction: column;
  align-items: ${({ $alignEnd }) => ($alignEnd ? 'flex-end' : 'flex-start')};
  gap: 3px;
  min-width: 0;
  padding: 10px 14px;
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  border-radius: ${RADIUS.MD};
  text-align: ${({ $alignEnd }) => ($alignEnd ? 'right' : 'left')};
  text-decoration: none;
  color: ${({ theme }) => theme.colors.text.primary};
  transition:
    border-color 0.14s,
    background 0.14s;

  &:hover {
    border-color: ${({ theme }) => theme.colors.text.tertiary};
    background: ${({ theme }) => ledgerAccentSubtle(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }

  @media (max-width: 560px) {
    grid-column: 1;
  }
`

/** 카드 머리 — '‹ 이전 사건' / '다음 사건 ›' */
export const SiblingKicker = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${metaText};

  svg {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
  }
`

export const SiblingText = styled.span`
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 600;
`

/** 하위 행 제거 버튼 — 채운 원 대신 투명 hover-reveal(UnifiedEditBtn 규약).
    reveal은 ChildRow 스코프가 담당. 24px 터치 타깃. */
export const RemoveChildBtn = styled.button`
  position: absolute;
  top: 8px;
  right: 4px;
  z-index: 2; /* ::before 워시(z-index:0) 위에서 클릭 가능하게 */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: ${RADIUS.SM};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  opacity: 0;
  transform: scale(0.92);
  transition: opacity ${MOTION.fast}, transform ${MOTION.fast},
    background ${MOTION.fast}, color ${MOTION.fast};

  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(0, 0, 0, 0.05)'};
    color: ${({ theme }) => theme.colors.error};
  }

  /* 키보드 포커스 시 가시화 — opacity:0 + hover만 있으면 Tab 이동해도 계속
     투명해 보이지 않는다. */
  &:focus-visible {
    opacity: 1;
    transform: scale(1);
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }

  /* 모션 민감 사용자 — transition에서 transform 항 제거(scale 정지, 정본 규약). */
  @media (prefers-reduced-motion: reduce) {
    transition: opacity ${MOTION.fast}, background ${MOTION.fast},
      color ${MOTION.fast};
    transform: none;
  }

  svg {
    width: 12px;
    height: 12px;
  }
`

/**
 * 빈 연결 사유의 진입점 — 흐름 밖(absolute) ✕ 왼쪽에 뜨는 작은 '사유' 버튼.
 *
 * 예전엔 사유가 빈 행마다 '연결 사유 추가' 줄이 상시 서 있어, 하위 18개 사건(1차세계대전)
 * 에서 빈 안내 18줄이 목록 높이의 1/6을 먹었다. hover로 줄을 펼치는 방식은 마우스가 목록을
 * 훑을 때마다 행이 26px씩 늘었다 줄어 목록이 출렁인다 — 그래서 레이아웃 밖에 띄운다.
 */
export const AddReasonBtn = styled(RemoveChildBtn)`
  right: 32px;
  width: auto;
  gap: 3px;
  padding: 0 7px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }

  svg {
    width: 11px;
    height: 11px;
  }
`

/** 하위·관련 사건 리스트 — 넓은 지면에서는 2단 평면 원장 격자로 펼쳐 세로 스크롤을 줄인다. */
export const ChildList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;

  @container eventdetail (min-width: 1100px) {
    &:has(> li:nth-child(2)) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 36px;
      align-items: start;
    }
  }
`

/** 하위 사건 행 — 카드 박스 대신 행 아래 헤어라인 + hover/focus 인셋 라운드 워시. */
export const ChildRow = styled.li`
  position: relative;
  display: block;
  padding: 12px 8px;
  border-radius: 8px;
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(0, 0, 0, 0.07)'};
  transition: background 0.18s ease;

  /* 연결 지도와 함께 가리킴 — 지도 마디에 올리면 이 줄이 진해진다 */
  &[data-hot] {
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0, 0, 0, 0.05)')};
  }

  /* 행 하이라이트 — 지속 서피스가 아니라 hover/focus 시에만 뜨는 라운드 워시.
     상하 6·좌우 4px 인셋이라 구분선과 겹치지 않고, z-index:0으로 내용 뒤에 깔린다. */
  &::before {
    content: '';
    position: absolute;
    inset: 6px 4px;
    border-radius: ${RADIUS.MD};
    background: ${({ theme }) => ledgerRowWash(theme.mode)};
    opacity: 0;
    transition: opacity ${MOTION.fast};
    pointer-events: none;
    z-index: 0;
  }
  &:hover::before,
  &:active::before {
    opacity: 1;
  }

  &:focus-within::before {
    opacity: 1;
    box-shadow: 0 0 0 1.5px ${({ theme }) => ledgerAccentBorder(theme.mode)};
  }

  /* 항목 귀속 편집 컨트롤(제거 ✕ · 사유 추가)만 행 스코프 hover-reveal. */
  ${RemoveChildBtn}, ${AddReasonBtn} {
    opacity: 0;
  }
  &:hover ${RemoveChildBtn},
  &:focus-within ${RemoveChildBtn},
  &:hover ${AddReasonBtn},
  &:focus-within ${AddReasonBtn} {
    opacity: 1;
    transform: scale(1);
  }

  /* 터치 환경 — hover-reveal은 발견성 0이 되므로 반투명 상시 노출. */
  @media (hover: none) {
    ${RemoveChildBtn}, ${AddReasonBtn} {
      opacity: 0.55;
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &::before {
      transition: none;
    }
  }
  @media (max-width: 560px) {
    padding: 11px 4px;
  }
`

export const ChildTitle = styled.span`
  display: block;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.4;
`

/** 하위 사건 링크 — 박스 소멸(보더·그림자·배경 없음). hover 피드백은 행 워시
    + 제목 밑줄이 담당. */
export const ChildCard = styled(Link)`
  display: block;
  position: relative;
  z-index: 1;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: inherit;
  text-decoration: none;

  &:hover ${ChildTitle} {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: ${RADIUS.XS};
  }
`

/** 킥커(eyebrow) — 분야 글리프 소프트 디스크 + 날짜(없으면 분야명).
    좌측 색 레일(ChildBar) 대체 — 색맹 안전: 글리프 모양이 색과 독립 신호. */
export const ChildEyebrow = styled.div<{ $cat: EventDomainDef }>`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $cat }) => domainAccent($cat.key, theme.mode)};

  > span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    border-radius: ${RADIUS.SM};
    font-size: 10px;
    line-height: 1;
    flex-shrink: 0;
    background: ${({ theme, $cat }) =>
      withAlpha(
        domainAccent($cat.key, theme.mode),
        theme.mode === 'dark' ? 0.18 : 0.1,
      )};
    color: inherit;
  }
`

export const ChildBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
`

export const ChildDesc = styled.span`
  font-size: 12.5px;
  line-height: 1.55;
  margin-top: 2px;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

export const KeywordsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
`

const chipPopIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
`

export const KeywordChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  font-size: 12.5px;
  font-weight: 500;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  border: none;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), color 0.16s ease;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${chipPopIn} 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  &::before {
    content: '#';
    color: ${({ theme }) => theme.colors.text.tertiary};
    margin-right: 1px;
    transition: color 0.16s ease;
  }

  &:hover {
    transform: translateY(-1px);

    &::before {
      color: ${({ theme }) => ledgerAccent(theme.mode)};
    }
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover {
      transform: none;
    }
  }

  /* 항목 귀속 편집 컨트롤(제거 ✕)만 자기 스코프 hover-reveal. */
  > button {
    opacity: 0;
  }

  &:hover > button,
  &:focus-within > button {
    opacity: 1;
  }

  > button:focus-visible {
    opacity: 1;
  }

  /* 터치 환경 — hover-reveal은 발견성 0이 되므로 반투명 상시 노출. */
  @media (hover: none) {
    > button {
      opacity: 0.55;
    }
  }
`

export const ChipX = styled.button.attrs({ 'data-edit-only': '' } as Record<string, string>)`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.background.secondary};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    opacity: 1;
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }

  svg {
    width: 11px;
    height: 11px;
  }
`

/** 추가 버튼 — 상주 폼 크롬 강등: 대시드 보더는 hover/focus 발현(EditIconButton
    전례와 동형). 버튼 자체는 상시 노출(추가 어포던스 — 텍스트는 항상 보임,
    보더만 침묵). 히트 영역(패딩)은 불변. */
export const AddBtn = styled.button.attrs({ 'data-edit-only': '' } as Record<string, string>)`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 12px;
  border-radius: ${RADIUS.PILL};
  border: 1px dashed transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color ${MOTION.fast}, color ${MOTION.fast};

  &:hover,
  &:focus-visible {
    border-color: ${({ theme }) => ledgerHairlineStrong(theme.mode)};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
  }

  &:disabled {
    /* opacity 감쇠 대신 명시색 — 다크에서 대비 침몰 방지. */
    color: ${({ theme }) => theme.colors.text.tertiary};
    cursor: not-allowed;

    &:hover {
      border-color: transparent;
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }

  svg {
    width: 12px;
    height: 12px;
  }
`

export const KeywordInput = styled.input`
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: ${RADIUS.PILL};
  border: 1px solid ${({ theme }) => ledgerHairlineStrong(theme.mode)};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  min-width: 140px;

  /* 폼 컨트롤이라 보더 신호 유지 + 링은 focus-visible 계열. */
  &:focus {
    border-color: ${({ theme }) => ledgerAccent(theme.mode)};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 1px;
  }
`

/** 연관 섹션의 '연결 추가' 줄 — 비어 있는 블록(상위·하위·관련·키워드)을 칩 하나씩으로 접은 자리 */
export const FoldedLinks = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

export const FoldedLinksLabel = styled.span`
  margin-right: 2px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const FoldedLinkChip = styled.button`
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)')};
  font: inherit;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)')};
  }

  &:focus-visible {
    outline: 2px solid #1f1f1f;
    outline-offset: 2px;
  }
`

/** 소속 — 연관 탭 맨 위. 경로 줄 + 국면 한 줄 + 이전/다음 한 줄 (예전 '소속' 칸 287px를 대신) */
/**
 * 빈 연결 구역 한 줄 — '소속된 큰 사건 · 없음 [＋ 지정]'.
 * 예전엔 빈 구역마다 제목·두 줄 설명·버튼이 한 블록을 차지해 읽을 것 없는 자리가 화면의 절반을 먹었다.
 * 설명은 버튼 title로 내리고, 연속된 빈 줄은 섹션 간격(68px) 대신 붙여 한 묶음으로 보인다.
 */
export const EmptyLine = styled.div.attrs<{ 'data-empty-line'?: string }>({ 'data-empty-line': '' })`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 16px;
  /* 전체 폭 밑줄 대신 옅은 면의 둥근 줄 — 빈 줄 둘이 선 두 개로 표를 이루던 것을 덩어리로 */
  padding: 8px 8px 8px 14px;
  border-radius: 12px;
  background: ${({ theme }) => ledgerSubtleFill(theme.mode)};

  [data-empty-line] + & {
    margin-top: -62px;
  }

  @media (max-width: 768px) {
    [data-empty-line] + & {
      margin-top: -42px;
    }
  }
`

export const EmptyLineText = styled.p`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  margin: 0;
  min-width: 0;

  strong {
    font-size: 14px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  span {
    font-size: 13px;
    color: ${metaText};
  }
`

export const MembershipBar = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 0 14px;
`

export const ParentZoneHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 4px;
`

export const ParentZoneTitleGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

export const ParentZoneTitle = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.012em;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const ParentZoneHint = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${metaText};
`

/** 경로 줄 — 본문 링크보다 한 단 낮은 글씨, 이 사건만 진하게 */
export const MembershipRow = styled.div<{ $reveal?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 6px;
  padding-top: 4px;
  font-size: 14px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:empty {
    display: none;
  }

  a {
    color: inherit;
    text-decoration: none;
    font-weight: 600;
  }
  a:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  a:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 4px;
  }
  strong {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

export const MembershipActions = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  ${TextBtn} {
    white-space: nowrap;
  }
`

/** 국면 한 줄 — 메타 글씨 */
export const MembershipMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${metaText};

  ${TextBtn} {
    white-space: nowrap;
  }
`

/** 이전/다음 — 한 줄 두 칸, 제목은 말줄임 */
export const SiblingStrip = styled.nav`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  width: 100%;
`

export const SiblingStripLink = styled(Link)<{ $alignEnd?: boolean }>`
  grid-column: ${({ $alignEnd }) => ($alignEnd ? '2' : '1')};
  display: inline-flex;
  align-items: center;
  justify-content: ${({ $alignEnd }) => ($alignEnd ? 'flex-end' : 'flex-start')};
  gap: 2px;
  min-width: 0;
  min-height: 28px;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-decoration: none;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  svg {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    color: ${metaText};
  }
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => ledgerAccent(theme.mode)};
    outline-offset: 2px;
    border-radius: 4px;
  }
`

export const MembershipLabel = styled.span`
  margin-right: 4px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

export const MembershipExtra = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`
