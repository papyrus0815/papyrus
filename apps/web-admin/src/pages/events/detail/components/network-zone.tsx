import { type ReactNode } from 'react'

import styled from 'styled-components'

import { ledgerAccent } from '@/entities/event/ui/ledger-tokens'
import { metaText } from '@/pages/events/styles/theme'

export type NetworkZoneKind = 'hierarchy' | 'related'

interface NetworkZoneProps {
  kind: NetworkZoneKind
  icon: ReactNode
  title: string
  /** 제목 요소 id — 안쪽 블록이 aria-labelledby로 가리킨다 */
  titleId: string
  /** 선택적 보조 설명 */
  description?: string
  /** 제목 옆 — 도움말 '?' 등 */
  extra?: ReactNode
  /** 구역 헤더 우측 실행 버튼 슬롯 */
  actions?: ReactNode
  children: ReactNode
}

export function NetworkZone({
  kind,
  icon,
  title,
  titleId,
  description,
  extra,
  actions,
  children,
}: NetworkZoneProps) {
  return (
    <Zone $kind={kind} aria-labelledby={titleId}>
      <Head>
        <HeadLeft>
          <HeadText>
            <TitleRow>
              <IconGlyph $kind={kind} aria-hidden>
                {icon}
              </IconGlyph>
              <Title id={titleId}>{title}</Title>
              {extra}
            </TitleRow>
            {description && <Description>{description}</Description>}
          </HeadText>
        </HeadLeft>
        {actions && <HeadActions>{actions}</HeadActions>}
      </Head>
      <Body>{children}</Body>
    </Zone>
  )
}

const neutralInk = ({ theme }: { theme: { mode: string } }) =>
  theme.mode === 'dark' ? '#cbd5e1' : '#475569'

const Zone = styled.section<{ $kind: NetworkZoneKind }>`
  display: flex;
  flex-direction: column;
  gap: 18px;
`

const Head = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding-bottom: 4px;
`

const HeadLeft = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  flex: 1 1 240px;
`

const HeadActions = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`

const IconGlyph = styled.span<{ $kind: NetworkZoneKind }>`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  color: ${({ $kind, theme }) =>
    $kind === 'related' ? ledgerAccent(theme.mode) : neutralInk({ theme })};
`

const HeadText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`

const TitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
`

const Title = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.012em;
  line-height: 1.35;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Description = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${metaText};
`

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
`

export const ZoneTail = styled.div`
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding-top: 8px;

  &:empty {
    display: none;
  }
`
