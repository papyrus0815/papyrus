/**
 * 인물 등록·수정 **페이지** 전용 틀 — 사건 등록 페이지(pages/events/create)와 같은 모양.
 *   머리 막대: 돌아가기·제목 | 단계 알약 | AI·초기화·저장
 *   본문: 가운데 한 열(940) + 양옆 둥근 이전/다음, 칸은 라벨이 위
 * 색은 묶음 제목의 아이콘 원에만 — 칸은 바탕색 + 얇은 테, 고른 칩·지금 단계는 무채색. 단추는 모두 알약.
 * 등록 모달·빠른 등록은 이 파일을 쓰지 않는다. 폼 안쪽은 `PageStepColumn` 안에서만 덮어쓴다.
 */
import styled from 'styled-components'

import {
  CoreFieldCell,
  FormGroup,
  FormGroupIcon,
  FormGroupSummaryBadge,
  FormGroupTitle,
  BiographyGroupSlot,
  NameCell,
  ProfileHeader,
  ProfileIdentity,
} from '@/shared/ui/person-register-modal/person-register-view.styles'
import {
  FieldControl,
  FieldLabel,
  FieldRow,
} from '@/shared/ui/register-form-layout/register-form-layout.styles'

/** 이 폭부터 본문 양옆에 이전/다음 자리가 난다 — 아래에선 본문 아래 한 줄 */
const SIDE_NAV_MIN_WIDTH = '1024px'
const SIDE_NAV_BELOW = '1023.98px'

export const PageShell = styled.div`
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.background.primary};
`

/** 폭은 앱 왼쪽 메뉴를 접었는지에 따라 달라진다 — 화면이 아니라 막대 자신의 폭으로 줄바꿈을 정한다 */
export const PageTopBar = styled.header`
  flex-shrink: 0;
  container: person-page-bar / inline-size;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(18, 20, 24, 0.92)'
      : 'rgba(255, 255, 255, 0.92)'};
  border-bottom: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(15, 23, 42, 0.08)'};
`

export const PageTopBarInner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 10px 24px;

  @container person-page-bar (max-width: 1120px) {
    flex-wrap: wrap;
  }
  @media (max-width: 768px) {
    padding: 10px 16px;
  }
`

export const PageTopBarLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;

  @media (max-width: 768px) {
    /* 오른쪽 위에 떠 있는 둥근 단추(테마 풍경)와 겹치지 않게 */
    flex: 1 0 100%;
    box-sizing: border-box;
    min-height: 44px;
    padding-right: 60px;
  }
`

export const PageBackBtn = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.12)'};
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.04)'};
  }
`

export const PageTitle = styled.h1`
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

export const PageStepNav = styled.nav`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.07)'
      : 'rgba(15, 23, 42, 0.055)'};

  /* 좁으면 둘째 줄로 내리고, 그래도 넘치면 옆으로 민다 */
  @container person-page-bar (max-width: 1120px) {
    order: 3;
    max-width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
    flex-shrink: 1;
    overflow-x: auto;
    scrollbar-width: none;
  }
`

export const PageStepPill = styled.button<{ $active: boolean }>`
  flex-shrink: 0;
  height: 29px;
  padding: 0 11px;
  border: none;
  border-radius: 999px;
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? '#262932' : '#ffffff') : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  font: inherit;
  font-size: 12px;
  font-weight: ${({ $active }) => ($active ? 700 : 600)};
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled):not([aria-current]) {
    color: ${({ theme }) => theme.colors.text.primary};
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`

export const PageStepBadge = styled.span<{ $done?: boolean }>`
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  box-sizing: border-box;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(16, 185, 129, 0.14)'
      : theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.09)'};
  color: ${({ $done, theme }) =>
    $done
      ? theme.mode === 'dark'
        ? '#34d399'
        : '#047857'
      : theme.colors.text.primary};
`

export const PageTopBarRight = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;

  /* 'AI 초안'은 공용 단추라 이 막대 안에서만 알약으로 */
  button[aria-expanded] {
    height: 33px;
    padding: 0 12px;
    border-radius: 999px;
  }
  button[aria-expanded='false']:not(:hover) {
    background: transparent;
  }

  @media (max-width: 768px) {
    order: 4;
    flex: 1 1 100%;
    min-width: 0;
    gap: 6px;

    /* 폭이 모자란 줄 — '초기화'는 아이콘만(이름은 aria-label) */
    [data-compact] > span {
      display: none;
    }

    & > button:last-child {
      flex: 1;
      justify-content: center;
    }
  }
`

export const PageAutoSave = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.text.tertiary};

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #10b981;
  }

  /* 한 줄이 빠듯한 폭에선 점만 남긴다(글은 화면 읽기 프로그램·툴팁으로) */
  @container person-page-bar (max-width: 1290px) {
    font-size: 0;
    gap: 0;
  }
`

export const PageGhostBtn = styled.button`
  height: 34px;
  padding: 0 9px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(15, 23, 42, 0.05)'};
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`

export const PageSecondaryBtn = styled(PageGhostBtn)<{ $incomplete?: boolean }>`
  padding: 0 13px;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(15, 23, 42, 0.14)'};
  color: ${({ theme, $incomplete }) =>
    $incomplete ? theme.colors.text.secondary : theme.colors.text.primary};
`

export const PagePrimaryBtn = styled.button<{ $incomplete?: boolean }>`
  height: 34px;
  padding: 0 15px;
  border: none;
  border-radius: 999px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f3f4f6' : '#111827')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#111827' : '#ffffff')};
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  opacity: ${({ $incomplete }) => ($incomplete ? 0.72 : 1)};
  cursor: pointer;
  transition: opacity 0.14s ease;

  &:hover:not(:disabled) {
    opacity: 1;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const PageProgressChip = styled.span`
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  background: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(17, 24, 39, 0.16)'
      : 'rgba(255, 255, 255, 0.2)'};
`

export const PageScroll = styled.main`
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 24px 28px 80px;

  @media (max-width: 768px) {
    padding: 16px 16px 80px;
  }
`

/** 본문 한 열 — 양옆 이전/다음 단추 자리(88px씩)는 늘 남긴다 */
export const PageStepColumn = styled.div`
  /* 입력 칸 — 사건 등록 폼과 같은 바탕색 + 얇은 테 */
  --soft-input-fill: transparent;
  --soft-input-hover: ${({ theme }) =>
    theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.03)'
      : 'rgba(15, 23, 42, 0.02)'};
  --soft-input-border: ${({ theme }) => theme.colors.border.default};
  --soft-input-border-hover: ${({ theme }) => theme.colors.border.medium};
  --soft-input-radius: 10px;

  position: relative;
  width: 100%;
  max-width: 940px;
  margin: 0 auto;

  /* 뒤 단계(재위·재임·경력·관계)도 같은 폭 */
  & > section {
    max-width: none;
  }

  @media (min-width: ${SIDE_NAV_MIN_WIDTH}) {
    max-width: min(940px, calc(100% - 120px));
    /* 짧은 단계에서도 이전/다음이 늘 같은 높이에 있게 */
    min-height: calc(100dvh - 180px);
  }

  /* ── 묶음 제목: 옅은 색 원 + 아이콘(FormGroupIcon) ── */
  ${FormGroupTitle}, h2 {
    font-size: 17px;
  }
  ${FormGroupTitle} {
    margin-bottom: 8px;
  }
  ${FormGroupIcon} {
    width: 32px;
    height: 32px;
  }
  ${FormGroup} + ${FormGroup}, ${BiographyGroupSlot} {
    margin-top: 16px;
  }

  /* ── 칸: 라벨이 위, 폭은 열 전체 ── */
  && ${FieldRow}, && ${CoreFieldCell} {
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
    padding: 9px 0;
  }
  && ${FieldRow} > *, && ${CoreFieldCell} > * {
    grid-column: 1;
    grid-row: auto;
    max-width: none;
  }
  && ${FieldControl}, ${ProfileHeader}, ${ProfileIdentity} {
    max-width: none;
  }
  && ${FieldRow} > ${FieldLabel}, && ${CoreFieldCell} > ${FieldLabel} {
    padding-top: 0;
    font-weight: 700;
  }
  /* '사망지 + 출생지와 동일'처럼 보조 단추를 품은 라벨 줄은 가로로 */
  && ${FieldRow} > :has(> ${FieldLabel}) {
    flex-direction: row;
    align-items: center;
    gap: 10px;

    ${FieldLabel} {
      padding-top: 0;
      font-weight: 700;
    }
  }
  && ${NameCell} > ${FieldLabel} {
    font-size: 12.5px;
    letter-spacing: -0.01em;
  }

  /* ── 고른 칩: 짙은 무채색 면 ── */
  [role='radio'][aria-checked='true'],
  button[aria-pressed='true'] {
    border-color: ${({ theme }) => theme.colors.border.medium};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 23, 42, 0.13)'};
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 700;

    &&:hover:not(:disabled) {
      border-color: ${({ theme }) => theme.colors.border.dark};
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.17)'};
    }
  }
  input[type='checkbox'] {
    accent-color: ${({ theme }) => theme.colors.text.primary};
  }

  /* ── 사진 원 ── */
  button[aria-describedby='person-thumbnail-hint'] > span {
    &:first-child {
      color: ${({ theme }) => theme.colors.text.secondary};
      background: ${({ theme }) => theme.colors.background.tertiary};
      box-shadow: none;
    }
    &:last-child {
      color: ${({ theme }) => theme.colors.background.primary};
      background: ${({ theme }) => theme.colors.text.primary};
      box-shadow: none;
    }
  }

  /* ── 이름: 사건명처럼 큰 글씨 밑줄 칸. 예시 글은 작고 옅게 — 채운 이름처럼 보이지 않게 ── */
  && input[data-title-field] {
    height: 48px;
    padding: 0;
    border: none;
    border-bottom: 2px solid ${({ theme }) => theme.colors.border.default};
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -0.02em;

    &::placeholder {
      font-size: 17px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }
  }
  @media (max-width: 1320px) {
    && input[data-title-field] {
      font-size: 21px;
    }
  }
  && input[data-title-field]:focus {
    border-bottom-color: ${({ theme }) => theme.colors.text.primary};
  }
  && input[data-title-field][aria-invalid='true'] {
    border-bottom-color: ${({ theme }) => theme.colors.error};
  }

  /* 원어·뜻 — 사건 폼의 부제·원어 사건명처럼 이름에 딸린 가는 밑줄 칸 */
  && #person-form-group-names > :last-child > :nth-child(-n + 2) input {
    padding-left: 0;
    padding-right: 0;
    border-color: transparent;
    border-bottom-color: ${({ theme }) => theme.colors.border.default};
    border-radius: 0;
    background: transparent;
    font-size: 15px;
    font-weight: 500;

    &:hover:not(:focus) {
      border-color: transparent;
      border-bottom-color: ${({ theme }) => theme.colors.border.medium};
      background: transparent;
    }
    &:focus {
      border-color: transparent;
      border-bottom-color: ${({ theme }) => theme.colors.text.primary};
    }
  }
  /* 별칭 사유 칸의 점선 — 다른 칸과 같은 실선으로 */
  && #person-form-group-names input {
    border-style: solid;
  }

  /* 원어 | 뜻은 한 줄에 — 별칭은 아래 온 폭 */
  @media (min-width: 1200px) {
    #person-form-group-names > :last-child {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 20px;
      row-gap: 14px;

      & > :nth-child(n + 3) {
        grid-column: 1 / -1;
      }
    }
  }
`

/** 본문 바깥 여백에 떠 있는 이전/다음 — 좁은 화면은 칸을 가리지 않게 본문 아래 한 줄로 */
export const PageSideNav = styled.div<{ $side: 'left' | 'right' }>`
  display: flex;
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  z-index: 2;
  align-items: flex-start;
  pointer-events: none;
  ${({ $side }) =>
    $side === 'left'
      ? 'right: calc(100% + 12px); justify-content: flex-end;'
      : 'left: calc(100% + 12px); justify-content: flex-start;'}

  @media (max-width: ${SIDE_NAV_BELOW}) {
    display: none;
  }
  @media (min-width: 1361px) {
    ${({ $side }) =>
      $side === 'left' ? 'right: calc(100% + 24px);' : 'left: calc(100% + 24px);'}
  }
`

export const PageSideStepBtn = styled.button`
  position: sticky;
  top: calc(50vh - 86px);
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 4px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  & > span:first-child {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 42px;
    height: 42px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(15, 23, 42, 0.13)'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(28, 31, 38, 0.92)'
        : 'rgba(255, 255, 255, 0.94)'};
    transition:
      transform 0.14s ease,
      border-color 0.14s ease;
  }

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text.primary};

    & > span:first-child {
      transform: scale(1.06);
      border-color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

export const PageBottomNav = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 28px;

  & > [data-next] {
    margin-left: auto;
  }
  @media (min-width: ${SIDE_NAV_MIN_WIDTH}) {
    display: none;
  }
`
