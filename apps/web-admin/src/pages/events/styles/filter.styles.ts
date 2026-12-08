/**
 * Filter Bar Styled Components
 * 사건 카탈로그 상단 필터 바(트리거 그룹 · 계층 토글) + 표시 옵션(정렬) 스타일.
 *
 * ## 이 파일의 두 규약 (검토 배치 5)
 *
 * 1. **형태는 자기 컴포넌트가 말한다.** 예전엔 `FilterGroup`이 `& button, & select { … !important }`로
 *    자손의 배경·보더·radius·높이를 통째로 덮어써서, `FilterTriggerButton`이 선언한 것 중
 *    살아남는 건 `color` 하나뿐이었다. 그 결과 활성 표시도 포커스 링도 "새 `!important`를
 *    달아야만" 보였고, 다음 사람이 또 같은 벽을 만났다(검토 VIS-11).
 *    지금은 그룹이 **사이(divider)와 껍데기(외곽 보더·radius·클리핑)** 만 그리고,
 *    컨트롤은 `$inGroup` variant로 '그룹 안에서의 자기 형태'를 여기서 직접 표현한다.
 *
 * 2. **색은 토큰으로.** 중립 표면 8값은 `CONTROL`, 브랜드 색은 `BRAND` 경유(검토 VIS-1).
 *
 * ⚠️ 죽은 표면 22개 export(세기 버튼 리스트·칩·체크박스·리셋 버튼 등)는 이 배치에서 제거했다.
 * 유일한 소비처였던 `widgets/event-list/ui/filter-panel.tsx`가 참조 0의 고아 위젯이었다(검토 VIS-10).
 */
import styled, { css } from 'styled-components'

import {
  BRAND,
  CONTROL,
  MOTION,
  focusRingInset,
  toolbarControlHeight,
} from './theme'

/* FilterBlock — toolbar 아이템들이 직접 flex로 배치되는 row. */
export const FilterBlock = styled.div`
  display: inline-flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
`

/**
 * FilterGroup — 연관된 filter 트리거 4개를 한 묶음 border로.
 *
 * 외곽 1px border 1개 + 내부 hairline divider → 한 *그룹* 인상(Linear/Notion 데이터 툴바 패턴).
 *
 * `$overflowing`: 우측 페이드 마스크를 **실제로 넘칠 때만** 건다(검토 VIS-7).
 * 예전엔 ≤768px이면 상시 적용이라, 넘치지 않는 폭에서도 그룹의 우측 모서리와 보더가
 * 항상 흐렸다. 선례(RWD-4, ViewSegmented)는 '마스크 삭제'였지만 여기는 다르다 —
 * 375~400px 폰 대역에서는 트리거 4개가 **실제로 넘치고**, 그때 페이드가 없으면
 * "오른쪽에 더 있다"는 유일한 어포던스가 사라진다. 그래서 삭제가 아니라 조건화다.
 * 측정은 `widgets/event-filters-panel`이 ResizeObserver로 한다(CSS만으로는 판정 불가).
 */
export const FilterGroup = styled.div<{ $overflowing?: boolean }>`
  display: inline-flex;
  align-items: stretch;
  ${toolbarControlHeight}
  border-radius: 8px;
  overflow: hidden;
  transition: border-color ${MOTION.fast};
  /*
   * 면(fill) 없음 — **테두리 한 겹만** 그룹을 만든다.
   *
   * 453px짜리 회색 면이 검색 필드(흰 면 + 테두리) 바로 옆에 서면, 도구줄 상단이 큰
   * 색 덩어리 둘로 읽혀 목록 지면에서 가장 무거운 층이 된다("상단 툴바가 무겁다",
   * 사용자 판정 2026-09-24). 그룹의 경계·내부 구획·높이는 테두리와 hairline이 이미
   * 전부 만들고 있어, 면은 무게만 싣고 있었다.
   * 면은 **상태**에만 남는다 — 트리거 hover(insetHover)와 활성 필터의 tint.
   */
  background: transparent;
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? CONTROL.borderDark : CONTROL.borderLight};

  /* 형제 **사이**의 hairline — '사이'는 컨테이너의 관심사라 여기 남는다.
   * 자손 결합자도 !important도 필요 없다: 직속 자식(PopoverWrap)은 자기 보더가 없다.
   * 단, 세기 우측에 종속 부착되는 범위 확장 슬롯([data-joined-left='true'])은
   * 강한 칸막이 대신 옅은 점선/헤어라인으로 이어 한 묶음(15세기 ~ 17세기까지)으로 읽히게 한다. */
  & > * + * {
    border-left: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark' ? CONTROL.dividerDark : CONTROL.dividerLight};
  }

  & > [data-joined-left='true'] {
    border-left-color: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.07)'
        : 'rgba(0, 0, 0, 0.07)'};
  }

  & > [data-joined-left='true'][data-range-active='true'] {
    border-left-color: transparent;
  }

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#404040' : '#cccccc'};
  }

  &:focus-within {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#525252' : '#a3a3a3'};
  }

  /* 좁은 폭 — 트리거 4개 합폭이 뷰포트를 넘으면 우측이 overflow:hidden으로 잘려
   * 접근 불가하던 문제. 가로 스크롤로 전부 접근 가능하게. */
  @media (max-width: 768px) {
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    &::-webkit-scrollbar {
      display: none;
    }
    & > * {
      flex-shrink: 0;
    }
    ${({ $overflowing }) =>
      $overflowing &&
      css`
        mask-image: linear-gradient(
          to right,
          #000 calc(100% - 14px),
          transparent
        );
        -webkit-mask-image: linear-gradient(
          to right,
          #000 calc(100% - 14px),
          transparent
        );
      `}
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/**
 * 필터 축 트리거 — 그룹 안(`$inGroup`)과 밖 두 형태를 **자기 파일에서** 표현한다.
 *
 * 활성 표시는 `data-active` 속성을 소비한다(검토 IA-8/INT-7/VIS-3/A11Y-6).
 * 이 속성은 위젯이 예전부터 내보내고 있었는데 레포 전체에 소비하는 CSS가 0개였다 —
 * 즉 활성/비활성 트리거의 유일한 차이가 **라벨 문자열**이었다. 색 단독은 금지라
 * ⑴ 값 굵기(700) ⑵ 좌측 3px 인디케이터 ⑶ 색·배경 **3중 인코딩**으로 낸다.
 */
export const FilterTriggerButton = styled.button<{
  $inGroup?: boolean
  $compact?: boolean
  $joinedRightActive?: boolean
}>`
  /* 활성 좌측 인디케이터(::before)의 기준 */
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background ${MOTION.fast}, border-color ${MOTION.fast},
    color ${MOTION.fast};

  /**
   * 아이콘은 **중립**이다 — 브랜드 색은 상태에만 쓴다.
   *
   * 예전엔 네 트리거(분류·대륙·국가·세기)의 아이콘이 필터가 걸렸든 아니든 늘
   * BRAND.primary였다. 그런데 이 지면에서 파랑은 ⑴ '이 축에 필터가 걸려 있다',
   * ⑵ '계층 보기 켜짐', ⑶ 주 액션(새 사건 등록) 세 가지를 말한다. 아무것도 안 걸린
   * 기본 상태에서 이미 파랑이 네 군데 있으니, 실제로 하나가 켜져도 **한눈에 구별되지
   * 않았다**(실측: 세기만 활성인 화면에서 파란 잉크 5곳).
   * 중립으로 내리면 도구줄의 파랑은 '지금 걸려 있는 것'과 '주 액션'만 남는다.
   */
  svg {
    color: ${({ theme }) => theme.colors.text.tertiary};
    flex-shrink: 0;
    transition: color ${MOTION.fast};
  }

  /* 활성일 때만 버튼 색(= 브랜드)을 물려받는다 — 아래 [data-active] 블록이 color를 준다. */
  &[data-active='true'] svg {
    color: inherit;
  }

  ${({ $inGroup, $compact, theme }) =>
    $inGroup
      ? css`
          /* 껍데기(보더·radius·배경)는 그룹이 그린다 — 여기서는 비운다.
           * 비활성 상태에서는 라벨 고유폭에 맞춰 불필요한 빈 여백을 없애고,
           * 값이 선택되면 TriggerValue(max-width: 15ch)만큼 자연스럽게 확장된다. */
          height: 100%;
          min-width: 0;
          padding: ${$compact ? '7px 10px 7px 9px' : '7px 12px'};
          border: none;
          border-radius: 0;
          background: transparent;
          color: ${theme.mode === 'dark'
            ? CONTROL.textDark
            : theme.colors.text.secondary};

          @media (max-width: 768px) {
            min-width: 0;
          }

          &:hover {
            background: ${theme.mode === 'dark'
              ? CONTROL.insetHoverDark
              : CONTROL.insetHoverLight};
            color: ${theme.colors.text.primary};
          }

          /* 바깥 spread 링은 그룹의 overflow:hidden에 잘린다 — 안쪽으로 그린다. */
          &:focus-visible {
            ${focusRingInset}
          }
        `
      : css`
          ${toolbarControlHeight}
          border-radius: 8px;
          background: ${theme.mode === 'dark'
            ? CONTROL.bgDark
            : CONTROL.bgLight};
          border: 1px solid
            ${theme.mode === 'dark' ? CONTROL.borderDark : CONTROL.borderLight};
          color: ${theme.mode === 'dark'
            ? CONTROL.textDark
            : CONTROL.textLight};

          &:hover {
            border-color: ${theme.mode === 'dark' ? '#404040' : '#cccccc'};
            background: ${theme.mode === 'dark'
              ? CONTROL.bgHoverDark
              : CONTROL.bgHoverLight};
          }

          &:focus-visible {
            outline: none;
            box-shadow: ${BRAND.focusRing};
          }
        `}

  /* ── 활성(필터 적용 중) ─────────────────────────────────────────────
   * 라이트 모드에서 기존 좌측 2px 검정 세로선(::before left:0)이 그룹 구분선(#e5e5e5) 및
   * 세기 ~ 범위(~까지) 연결부 한가운데를 까만 세로줄로 찍어 가르던 시각 결함을 제거하고,
   * 정제된 토널 워시 + 하단 2px 인셋 언더라인으로 통일한다. */
  &[data-active='true'] {
    color: ${({ theme }) =>
      theme.mode === 'dark' ? BRAND.primaryTextOnDark : '#111111'};
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : 'rgba(0, 0, 0, 0.05)'};

    &::after {
      content: '';
      position: absolute;
      left: ${({ $compact }) => ($compact ? '0px' : '9px')};
      right: ${({ $joinedRightActive }) =>
        $joinedRightActive ? '0px' : '9px'};
      bottom: 0;
      height: 2px;
      border-radius: ${({ $compact, $joinedRightActive }) =>
        `${$compact ? '0' : '2px'} ${$joinedRightActive ? '0' : '2px'} 0 0`};
      background: ${({ theme }) =>
        theme.mode === 'dark' ? BRAND.primaryTextOnDark : BRAND.primary};
    }
  }

  &[data-active='true']:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(0, 0, 0, 0.08)'};
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

/**
 * 트리거 라벨은 `필드명 · 값` **2요소**다(검토 VIS-4).
 *
 * 예전엔 값이 필드명을 *치환*했다. 그래서 '연합군 점령하 오스트리아' 하나로 트리거가
 * ≈80 → ≈210px가 되고 오른쪽 컨트롤이 전부 밀려 액션 줄이 새 줄로 내려갔다.
 * 동시에 값이 걸린 축은 **축 이름이 화면에서 사라져** 무슨 필터인지도 알 수 없었다.
 * 두 문제 다 '치환'이 원인이라 슬롯을 둘로 나눈다 — 필드명은 상시, 값은 폭 상한.
 */
export const TriggerAxis = styled.span`
  flex-shrink: 0;
`

/** 필드명과 값 사이 구분자 — 장식이라 접근 이름에서는 뺀다(`aria-hidden`) */
export const TriggerSeparator = styled.span`
  flex-shrink: 0;
  opacity: 0.45;
`

export const TriggerValue = styled.span`
  /* '기원전 12세기까지' 등 범위 라벨이 잘리지 않도록 15ch 허용 */
  max-width: 15ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  /* 활성 3중 인코딩 중 '굵기' — 굵어지는 건 값뿐이라 필드명은 자리를 안 옮긴다. */
  font-weight: 700;
`
