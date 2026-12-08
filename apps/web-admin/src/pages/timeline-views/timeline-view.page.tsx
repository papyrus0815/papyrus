/**
 * 단순 대시보드 뷰 공통 페이지 — 우측 본문만 담당한다.
 *
 * - ethnicity — 전용 위젯
 * - legislature — 안내 및 허브 바로가기
 *
 * 좌측 목록(민족/조직)은 레이아웃이 소유한다 — ContentAreaShell 참고.
 */
import { useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { EthnicityDashboardSection } from '@/widgets/country/country-detail/ui/ethnicity-dashboard-section.widget'
import { type DashboardContentView } from '@/widgets/content-shell'

const PLACEHOLDERS: Partial<
  Record<
    DashboardContentView,
    { title: string; desc: string; fullPath?: string; fullLabel?: string }
  >
> = {
  legislature: {
    title: '저원 (입법 기관)',
    desc: '조직·입법 기관 정보를 관리합니다.',
    fullPath: '/organizations/',
    fullLabel: '전체 보기',
  },
}

export type TimelineSimpleView = Extract<
  DashboardContentView,
  'ethnicity' | 'legislature'
>

interface Props {
  view: TimelineSimpleView
}

export default function TimelineViewPage({ view }: Props) {
  const navigate = useNavigate()

  const renderRight = () => {
    if (view === 'ethnicity') return <EthnicityDashboardSection />
    const ph = PLACEHOLDERS[view]
    if (!ph) return null
    return (
      <PageWrap>
        <TopBar>
          <TopBarTitle>{ph.title}</TopBarTitle>
        </TopBar>
        <DashboardMenuContentPanel>
          <DashboardMenuContentTitle>{ph.title}</DashboardMenuContentTitle>
          <DashboardMenuContentDesc>{ph.desc}</DashboardMenuContentDesc>
          {ph.fullPath && ph.fullLabel && (
            <ButtonGroup>
              <DashboardMenuContentButton
                type="button"
                $primary
                onClick={() => navigate(ph.fullPath!)}
              >
                {ph.fullLabel}
              </DashboardMenuContentButton>
              {view === 'legislature' && (
                <>
                  <DashboardMenuContentButton
                    type="button"
                    onClick={() => navigate('/organizations?view=international')}
                  >
                    국제기구·다자협의체·정기회의 허브
                  </DashboardMenuContentButton>
                  <DashboardMenuContentButton
                    type="button"
                    onClick={() => navigate('/government')}
                  >
                    전 국가 정부·내각 허브 보기
                  </DashboardMenuContentButton>
                </>
              )}
            </ButtonGroup>
          )}
        </DashboardMenuContentPanel>
      </PageWrap>
    )
  }

  return <Root key={view}>{renderRight()}</Root>
}

const Root = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const PageWrap = styled.div`
  width: 100%;
  min-height: 100%;
  flex: 1;
  display: flex;
  flex-direction: column;
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  min-height: 42px;
  padding: 6px 20px;
  display: flex;
  align-items: center;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TopBarTitle = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const DashboardMenuContentPanel = styled.div`
  flex: 1;
  padding: 48px 24px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
`

const DashboardMenuContentTitle = styled.h2`
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const DashboardMenuContentDesc = styled.p`
  margin: 0 0 20px;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  line-height: 1.5;
  max-width: 360px;
`

const ButtonGroup = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
`

const DashboardMenuContentButton = styled.button<{ $primary?: boolean }>`
  height: 32px;
  padding: 0 14px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;

  ${({ theme, $primary }) =>
    $primary
      ? css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          &:hover {
            opacity: 0.88;
          }
        `
      : theme.mode === 'dark'
        ? css`
            border: 1px solid #2c2c2c;
            background: transparent;
            color: #d4d4d4;
            &:hover {
              background: #242424;
              border-color: #3d3d3d;
              color: #f0f0f0;
            }
          `
        : css`
            border: 1px solid #e0e0e0;
            background: #ffffff;
            color: #262626;
            &:hover {
              background: #f5f5f5;
              border-color: #171717;
              color: #171717;
            }
          `}
`
