/**
 * 사건 상세 섹션 제목 — 제목 글자에 맞춰 Lucide 아이콘 원을 앞에 자동으로 붙인다.
 *
 * 선·회색 면 없이 섹션을 구분하려고 둔 장치다. 예전엔 20px 글자만 있어서 '배경' 본문 속 소제목
 * ('3) 38선 무력 충돌…')과 '전개'·'여파' 같은 섹션 제목이 비슷한 무게로 읽혀 경계가 흐렸다.
 * 국가 대시보드(BentoCardTitle)와 같은 방식 — 소비처 22곳은 그대로 `<S.SectionTitle>`을 쓴다.
 */
import {
  Children,
  type ComponentProps,
  type ReactNode,
  isValidElement,
} from 'react'

import { type IconType } from 'react-icons'
import {
  LuBriefcase,
  LuBuilding2,
  LuChartColumn,
  LuCrown,
  LuFlag,
  LuImage,
  LuLandmark,
  LuLink,
  LuListTree,
  LuMapPinned,
  LuMegaphone,
  LuMessageCircle,
  LuNetwork,
  LuRoute,
  LuScroll,
  LuScrollText,
  LuShield,
  LuSwords,
  LuVote,
  LuWaves,
} from 'react-icons/lu'
import styled from 'styled-components'

interface SectionIconRule {
  test: RegExp
  Icon: IconType
  tone: string
}

/** 위에서부터 먼저 맞는 규칙 하나 — 구체적인 말을 앞에 둔다 */
const SECTION_ICON_RULES: ReadonlyArray<SectionIconRule> = [
  { test: /^배경/, Icon: LuScroll, tone: '#d97706' },
  { test: /^전개/, Icon: LuRoute, tone: '#2563eb' },
  { test: /^여파/, Icon: LuWaves, tone: '#0d9488' },
  { test: /선전포고|개전|최후통첩/, Icon: LuMegaphone, tone: '#dc2626' },
  { test: /참전 부대|병기/, Icon: LuShield, tone: '#475569' },
  { test: /작전/, Icon: LuSwords, tone: '#475569' },
  { test: /국가 기관|사령부/, Icon: LuLandmark, tone: '#3b82f6' },
  { test: /정당/, Icon: LuVote, tone: '#e11d48' },
  { test: /기업/, Icon: LuBuilding2, tone: '#d97706' },
  { test: /기구|협의체|조직/, Icon: LuNetwork, tone: '#8b5cf6' },
  { test: /행정부|내각/, Icon: LuBriefcase, tone: '#64748b' },
  { test: /성립|소멸|건국|멸망/, Icon: LuFlag, tone: '#0d9488' },
  { test: /영토/, Icon: LuMapPinned, tone: '#3b82f6' },
  { test: /권력|헌정|선거/, Icon: LuCrown, tone: '#d97706' },
  { test: /조약/, Icon: LuScrollText, tone: '#6366f1' },
  { test: /요인|연관|맥락/, Icon: LuLink, tone: '#64748b' },
  {
    test: /수치|피해|지표|규모|득표|의석/,
    Icon: LuChartColumn,
    tone: '#dc2626',
  },
  { test: /이미지|자료/, Icon: LuImage, tone: '#0891b2' },
  { test: /댓글/, Icon: LuMessageCircle, tone: '#64748b' },
  { test: /하위|묶음/, Icon: LuListTree, tone: '#2563eb' },
]

function childrenText(children: ReactNode): string {
  let text = ''
  Children.forEach(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number')
      text += String(child)
    else if (isValidElement<{ children?: ReactNode }>(child))
      text += childrenText(child.props.children)
  })
  return text.trim()
}

/** 제목에 맞는 아이콘 규칙 — 테스트·다른 머리에서 재사용 */
export function sectionIconFor(title: string): SectionIconRule | undefined {
  return SECTION_ICON_RULES.find((rule) => rule.test.test(title))
}

type SectionTitleProps = ComponentProps<typeof SectionTitleBase>

export function SectionTitle({ children, $sub, ...rest }: SectionTitleProps) {
  const rule = sectionIconFor(childrenText(children))
  return (
    <SectionTitleBase $sub={$sub} {...rest}>
      {rule && (
        <SectionIconDot $tone={rule.tone} $sub={$sub} aria-hidden>
          <rule.Icon />
        </SectionIconDot>
      )}
      {children}
    </SectionTitleBase>
  )
}

/**
 * 섹션 제목 — 큰 섹션 22 : 하위 섹션 16.5. 본문 소제목(15.5 굵게)과 한 단 이상 벌린다.
 */
const SectionTitleBase = styled.h2<{ $sub?: boolean }>`
  font-size: ${({ $sub }) => ($sub ? '16.5px' : '22px')};
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.014em;
  margin: 0;
  color: ${({ theme }) => theme.colors.text.primary};
  display: inline-flex;
  align-items: center;
  gap: ${({ $sub }) => ($sub ? '9px' : '11px')};

  @media (max-width: 640px) {
    font-size: ${({ $sub }) => ($sub ? '15.5px' : '19px')};
  }
`

const SectionIconDot = styled.span<{ $tone: string; $sub?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: ${({ $sub }) => ($sub ? '26px' : '32px')};
  height: ${({ $sub }) => ($sub ? '26px' : '32px')};
  border-radius: 50%;
  /* 다크에선 같은 색을 흰색 쪽으로 밝혀 어두운 바탕에서도 읽히게 */
  color: ${({ $tone, theme }) =>
    theme.mode === 'dark'
      ? `color-mix(in srgb, ${$tone} 70%, #ffffff)`
      : $tone};
  background: ${({ $tone, theme }) =>
    `color-mix(in srgb, ${$tone} ${theme.mode === 'dark' ? 22 : 12}%, transparent)`};

  svg {
    width: ${({ $sub }) => ($sub ? '14px' : '16px')};
    height: ${({ $sub }) => ($sub ? '14px' : '16px')};
  }
`
