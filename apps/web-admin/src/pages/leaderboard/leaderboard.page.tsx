/**
 * 리더보드 페이지 (`/leaderboard`) — AI Studio 플랫 모노크롬 규격
 * - 42px 스티키 상단바 + 플러시 5단 KPI 스트립 + 명예의 전당 / 내 등급 분할 레이아웃
 */
import React, { useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiActivity, FiAward, FiEdit3, FiTrendingUp, FiZap } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import {
  ActivityList,
  BadgeCollection,
  GradeChip,
  GradeProgressCard,
  ScoreGuide,
  fmtNum,
  gamificationActivityQueryOptions,
  gamificationBadgesQueryOptions,
  gamificationCenturiesQueryOptions,
  gamificationCountriesQueryOptions,
  gamificationLeaderboardQueryOptions,
  gamificationSummaryQueryOptions,
  type CenturyFilter,
  type LeaderboardEntry,
  type LeaderboardPeriod,
} from '@/entities/gamification'
import { sessionQueryOptions } from '@/entities/session'
import { pathKeys } from '@/shared/router'
import { LoadingBar } from '@/shared/ui/loading-bar'

const PERIODS: { key: LeaderboardPeriod; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'week', label: '이번 주' },
  { key: 'month', label: '이번 달' },
]

const RANK_LABELS: Record<number, string> = { 1: '1위', 2: '2위', 3: '3위' }

function LeaderAvatar({
  src,
  name,
  size = 32,
}: {
  src: string | null
  name: string
  size?: number
}) {
  const [errored, setErrored] = useState(false)
  if (!src || errored) {
    return (
      <AvatarFallback style={{ width: size, height: size, fontSize: size * 0.4 }}>
        {(name || '?').charAt(0).toUpperCase()}
      </AvatarFallback>
    )
  }
  return (
    <Avatar
      style={{ width: size, height: size }}
      src={src}
      alt=""
      onError={() => setErrored(true)}
    />
  )
}

export default function LeaderboardPage() {
  const navigate = useNavigate()
  const [period, setPeriod] = useState<LeaderboardPeriod>('all')
  const [century, setCentury] = useState<CenturyFilter>(null)
  const [country, setCountry] = useState<string | null>(null)
  const { data: summary, isError: summaryError } = useQuery(gamificationSummaryQueryOptions)
  const { data: badges, isError: badgesError } = useQuery(gamificationBadgesQueryOptions)
  const { data: centuries } = useQuery(gamificationCenturiesQueryOptions)
  const { data: countries } = useQuery(gamificationCountriesQueryOptions)
  const {
    data: leaderboard,
    isLoading,
    isError,
  } = useQuery(gamificationLeaderboardQueryOptions(100, period, century, country))
  const { data: account } = useQuery(sessionQueryOptions)
  const { data: activity } = useQuery(gamificationActivityQueryOptions(8))

  const openProfile = (accountId: string) => navigate(pathKeys.publicProfile(accountId))

  const meInList = !!leaderboard?.some((r) => r.isMe)
  const showMyRank =
    period === 'all' && century == null && country == null && !!summary?.rank && !meInList
  const earnedCount = badges?.filter((b) => b.earned).length ?? 0
  const podium = leaderboard?.slice(0, 3) ?? []
  const rest = leaderboard?.slice(3) ?? []

  return (
    <Wrap>
      <TopBar>
        <TitleGroup>
          <FiAward size={15} />
          <PageTitle>리더보드</PageTitle>
        </TitleGroup>
        <TopMeta>콘텐츠를 등록할수록 점수가 쌓이고 등급·뱃지가 올라갑니다.</TopMeta>
      </TopBar>

      {/* 플러시 KPI 스트립 */}
      <KpiStrip>
        <KpiCard>
          <KpiIcon><FiZap size={15} /></KpiIcon>
          <KpiBody>
            <KpiLabel>내 점수</KpiLabel>
            <KpiValue>{summary ? `${fmtNum(summary.totalPoints)}P` : '—'}</KpiValue>
          </KpiBody>
        </KpiCard>
        <KpiCard>
          <KpiIcon><FiTrendingUp size={15} /></KpiIcon>
          <KpiBody>
            <KpiLabel>전체 순위</KpiLabel>
            <KpiValue>{summary?.rank ? `${fmtNum(summary.rank)}위` : '미랭크'}</KpiValue>
          </KpiBody>
        </KpiCard>
        <KpiCard>
          <KpiIcon><FiEdit3 size={15} /></KpiIcon>
          <KpiBody>
            <KpiLabel>등록 수</KpiLabel>
            <KpiValue>{summary ? `${fmtNum(summary.contributionCount)}건` : '—'}</KpiValue>
          </KpiBody>
        </KpiCard>
        <KpiCard>
          <KpiIcon><FiAward size={15} /></KpiIcon>
          <KpiBody>
            <KpiLabel>획득 뱃지</KpiLabel>
            <KpiValue>{badges ? `${earnedCount}/${badges.length}` : '—'}</KpiValue>
          </KpiBody>
        </KpiCard>
        <KpiCard>
          <KpiIcon><FiActivity size={15} /></KpiIcon>
          <KpiBody>
            <KpiLabel>연속 등록</KpiLabel>
            <KpiValue>{summary ? `${summary.streakDays}일` : '—'}</KpiValue>
          </KpiBody>
        </KpiCard>
      </KpiStrip>

      <Body>
        {/* 내 뱃지 컬렉션 */}
        <Panel>
          <PanelTitle>
            내 뱃지 컬렉션{' '}
            {badges && <Count>{earnedCount}/{badges.length}</Count>}
          </PanelTitle>
          {badges ? (
            <BadgeCollection badges={badges} />
          ) : badgesError ? (
            <Muted>뱃지 정보를 불러오지 못했습니다.</Muted>
          ) : (
            <LoadingBar label="불러오는 중" minHeight={64} />
          )}
        </Panel>

        <ContentGrid>
          {/* 좌: 명예의 전당 */}
          <Main>
            <Panel>
              <PanelHeader>
                <PanelTitle>명예의 전당</PanelTitle>
                <Controls>
                  {countries && countries.length > 0 && (
                    <CenturySelect
                      value={country ?? 'all'}
                      onChange={(e) => {
                        const v = e.target.value
                        setCountry(v === 'all' ? null : v)
                      }}
                      aria-label="국가 슬라이스"
                    >
                      <option value="all">전체 국가</option>
                      {countries.map((c) => (
                        <option key={c.countryId} value={c.countryId}>
                          {c.name}
                          {c.historical ? ' (역사)' : ''} ({fmtNum(c.entryCount)})
                        </option>
                      ))}
                    </CenturySelect>
                  )}
                  {centuries && centuries.length > 0 && (
                    <CenturySelect
                      value={century == null ? 'all' : String(century)}
                      onChange={(e) => {
                        const v = e.target.value
                        setCentury(v === 'all' ? null : v === 'unknown' ? 'unknown' : parseInt(v, 10))
                      }}
                      aria-label="세기 슬라이스"
                    >
                      <option value="all">전체 세기</option>
                      {centuries.map((c) => (
                        <option
                          key={c.century ?? 'unknown'}
                          value={c.century == null ? 'unknown' : String(c.century)}
                        >
                          {c.label} ({fmtNum(c.entryCount)})
                        </option>
                      ))}
                    </CenturySelect>
                  )}
                  <Tabs>
                    {PERIODS.map((p) => (
                      <Tab
                        key={p.key}
                        type="button"
                        $active={period === p.key}
                        onClick={() => setPeriod(p.key)}
                      >
                        {p.label}
                      </Tab>
                    ))}
                  </Tabs>
                </Controls>
              </PanelHeader>

              {century != null && (
                <CenturyHint>
                  {century === 'unknown'
                    ? '세기를 매길 수 없는 콘텐츠(현대 국가·연도 미상) 기준 순위입니다.'
                    : `${centuries?.find((c) => c.century === century)?.label ?? `${century}세기`} 콘텐츠 기여 기준 순위입니다.`}
                </CenturyHint>
              )}

              {isLoading && <LoadingBar label="랭킹을 불러오는 중" minHeight={240} />}
              {isError && <Muted>랭킹을 불러오지 못했습니다.</Muted>}
              {leaderboard && leaderboard.length === 0 && (
                <Muted>
                  {country != null
                    ? '이 국가에 기여한 사용자가 아직 없습니다. 관련 콘텐츠를 등록하면 첫 주인공이 됩니다.'
                    : century != null
                      ? '이 세기에 기여한 사용자가 아직 없습니다. 관련 콘텐츠를 등록하면 첫 주인공이 됩니다.'
                      : '아직 점수를 획득한 사용자가 없습니다. 첫 등록의 주인공이 되어보세요.'}
                </Muted>
              )}

              {podium.length > 0 && (
                <Podium>
                  {podium.map((row) => (
                    <PodiumCard
                      key={row.accountId}
                      $rank={row.rank}
                      $me={row.isMe}
                      onClick={() => openProfile(row.accountId)}
                    >
                      <RankRibbon $rank={row.rank}>
                        {RANK_LABELS[row.rank] ?? `${row.rank}위`}
                      </RankRibbon>
                      <LeaderAvatar
                        src={row.heroThumbnail}
                        name={row.username}
                        size={row.rank === 1 ? 56 : 48}
                      />
                      <PodiumName>
                        {row.username}
                        {row.isMe && <MeTag>나</MeTag>}
                      </PodiumName>
                      <GradeChip gradeCode={row.gradeCode} />
                      <PodiumPoints>{fmtNum(row.totalPoints)}P</PodiumPoints>
                      <PodiumSub>등록 {fmtNum(row.contributionCount)}건</PodiumSub>
                    </PodiumCard>
                  ))}
                </Podium>
              )}

              {rest.length > 0 && (
                <Table>
                  {rest.map((row, i) => {
                    const prev = rest[i - 1]
                    const gap = !!prev && row.rank > prev.rank + 1
                    return (
                      <React.Fragment key={row.accountId}>
                        {gap && <RankGap>⋯</RankGap>}
                        <RankingRow row={row} onOpen={openProfile} />
                      </React.Fragment>
                    )
                  })}
                </Table>
              )}

              {showMyRank && summary && (
                <>
                  <RankGap>⋯</RankGap>
                  <Table>
                    <Row $me>
                      <Rank $rank={summary.rank ?? 0}>{summary.rank}</Rank>
                      <AvatarCell>
                        <LeaderAvatar src={null} name={account?.account ?? '나'} />
                      </AvatarCell>
                      <NameCell>
                        <UserName>
                          {account?.account ?? '나'}
                          <MeTag>나</MeTag>
                        </UserName>
                        <MobileGrade>
                          <GradeChip gradeCode={summary.gradeCode} />
                        </MobileGrade>
                      </NameCell>
                      <GradeCell>
                        <GradeChip gradeCode={summary.gradeCode} />
                      </GradeCell>
                      <Contrib>{fmtNum(summary.contributionCount)}건</Contrib>
                      <Points>{fmtNum(summary.totalPoints)}P</Points>
                    </Row>
                  </Table>
                </>
              )}
            </Panel>
          </Main>

          {/* 우: 내 상태 사이드바 */}
          <Sidebar>
            <Panel>
              <PanelTitle>내 등급</PanelTitle>
              {summary ? (
                <GradeProgressCard summary={summary} />
              ) : summaryError ? (
                <Muted>점수 정보를 불러오지 못했습니다.</Muted>
              ) : (
                <LoadingBar label="불러오는 중" minHeight={64} />
              )}
            </Panel>
            <Panel>
              <PanelTitle>최근 활동</PanelTitle>
              {activity ? (
                <ActivityList items={activity} />
              ) : (
                <LoadingBar label="불러오는 중" minHeight={64} />
              )}
            </Panel>
            <Panel>
              <PanelTitle>점수 올리는 법</PanelTitle>
              <ScoreGuide />
            </Panel>
          </Sidebar>
        </ContentGrid>
      </Body>
    </Wrap>
  )
}

function RankingRow({
  row,
  onOpen,
}: {
  row: LeaderboardEntry
  onOpen: (id: string) => void
}) {
  return (
    <Row $me={row.isMe} $clickable onClick={() => onOpen(row.accountId)}>
      <Rank $rank={row.rank}>{row.rank}</Rank>
      <AvatarCell>
        <LeaderAvatar src={row.heroThumbnail} name={row.username} />
      </AvatarCell>
      <NameCell>
        <UserName>
          {row.username}
          {row.isMe && <MeTag>나</MeTag>}
        </UserName>
        <MobileGrade>
          <GradeChip gradeCode={row.gradeCode} />
        </MobileGrade>
      </NameCell>
      <GradeCell>
        <GradeChip gradeCode={row.gradeCode} />
      </GradeCell>
      <Contrib>{fmtNum(row.contributionCount)}건</Contrib>
      <Points>{fmtNum(row.totalPoints)}P</Points>
    </Row>
  )
}

const Wrap = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  min-height: 42px;
  padding: 6px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const PageTitle = styled.h1`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  margin: 0;
`

const TopMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const KpiStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};

  @media (max-width: 920px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  @media (max-width: 560px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`

const KpiCard = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  border-right: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};

  &:last-child {
    border-right: none;
  }
`

const KpiIcon = styled.div`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  border-radius: 6px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f2f2f2')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5')};
`

const KpiBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
`

const KpiLabel = styled.span`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const KpiValue = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 17px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Body = styled.div`
  padding: 18px 20px 56px;
  display: flex;
  flex-direction: column;
  gap: 16px;
`

const ContentGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 16px;
  align-items: start;

  @media (max-width: 1024px) {
    grid-template-columns: 1fr;
  }
`

const Main = styled.div`
  min-width: 0;
`

const Sidebar = styled.aside`
  display: flex;
  flex-direction: column;
  gap: 14px;
  position: sticky;
  top: 56px;

  @media (max-width: 1024px) {
    position: static;
    order: -1;
  }
`

const Panel = styled.section`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  border-radius: 6px;
  padding: 15px 16px;
`

const PanelTitle = styled.h2`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  margin: 0 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;

  ${PanelTitle} {
    margin: 0;
  }
`

const Controls = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const CenturySelect = styled.select`
  cursor: pointer;
  height: 28px;
  font-size: 12px;
  font-weight: 600;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
`

const CenturyHint = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin: -4px 0 12px;
`

const Tabs = styled.div`
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#f4f4f4')};
`

const Tab = styled.button<{ $active: boolean }>`
  border: none;
  cursor: pointer;
  height: 24px;
  font-size: 11.5px;
  font-weight: 600;
  padding: 0 10px;
  border-radius: 4px;
  color: ${({ $active, theme }) =>
    $active ? theme.colors.text.primary : theme.colors.text.secondary};
  background: ${({ $active, theme }) =>
    $active ? (theme.mode === 'dark' ? '#2c2c2c' : '#ffffff') : 'transparent'};
`

const Count = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Muted = styled.div`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 8px 0;
`

const Podium = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 14px;

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`

const PodiumCard = styled.div<{ $rank: number; $me: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 12px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border: 1px solid
    ${({ $rank, $me, theme }) =>
      $me
        ? theme.mode === 'dark'
          ? '#f0f0f0'
          : '#171717'
        : $rank === 1
          ? 'rgba(212,175,55,0.55)'
          : $rank === 2
            ? 'rgba(156,163,175,0.45)'
            : 'rgba(205,127,50,0.45)'};
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  }
`

const RankRibbon = styled.span<{ $rank: number }>`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 4px;
  color: ${({ $rank }) =>
    $rank === 1 ? '#b45309' : $rank === 2 ? '#525252' : '#9a3412'};
  background: ${({ $rank, theme }) =>
    $rank === 1
      ? theme.mode === 'dark'
        ? 'rgba(245, 158, 11, 0.18)'
        : '#fef3c7'
      : theme.mode === 'dark'
        ? '#262626'
        : '#eeeeee'};
`

const PodiumName = styled.div`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const PodiumPoints = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 15px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.primary};
`

const PodiumSub = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const RankGap = styled.div`
  text-align: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 13px;
  letter-spacing: 2px;
  padding: 4px 0;
`

const Table = styled.div`
  display: flex;
  flex-direction: column;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#ececec')};
`

const Row = styled.div<{ $me: boolean; $clickable?: boolean }>`
  display: grid;
  grid-template-columns: 38px 38px 1fr auto auto auto;
  align-items: center;
  gap: 10px;
  padding: 9px 8px;
  border-radius: 0;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};
  background: ${({ $me, theme }) =>
    $me ? (theme.mode === 'dark' ? '#242424' : '#f3f3f3') : 'transparent'};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
  transition: background 0.12s ease;

  &:hover {
    background: ${({ $clickable, $me, theme }) =>
      $clickable && !$me
        ? theme.mode === 'dark'
          ? '#202020'
          : '#fafafa'
        : undefined};
  }
`

const Rank = styled.div<{ $rank: number }>`
  ${DIGIT_DISPLAY}
  font-size: 13px;
  font-weight: 700;
  text-align: center;
  color: ${({ $rank, theme }) =>
    $rank === 1
      ? '#D4AF37'
      : $rank === 2
        ? '#9CA3AF'
        : $rank === 3
          ? '#CD7F32'
          : theme.colors.text.secondary};
`

const AvatarCell = styled.div`
  display: flex;
  justify-content: center;
`

const Avatar = styled.img`
  border-radius: 50%;
  object-fit: cover;
`

const AvatarFallback = styled.div`
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const NameCell = styled.div`
  min-width: 0;
`

const UserName = styled.div`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const MeTag = styled.span`
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const GradeCell = styled.div`
  @media (max-width: 520px) {
    display: none;
  }
`

const MobileGrade = styled.div`
  display: none;
  margin-top: 3px;

  @media (max-width: 520px) {
    display: flex;
  }
`

const Contrib = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-align: right;
  min-width: 52px;

  @media (max-width: 640px) {
    display: none;
  }
`

const Points = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  text-align: right;
  min-width: 64px;
`
