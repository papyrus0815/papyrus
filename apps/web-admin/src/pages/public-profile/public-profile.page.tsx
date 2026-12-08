/**
 * 공개 프로필 (`/profile/:accountId`) — AI Studio 플랫 모노크롬 규격
 * 타 사용자의 등급·뱃지·유물 진열장·등록 인물·등록 사건 열람
 */
import React, { useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import { FiArrowLeft, FiEdit2 } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import styled from 'styled-components'

import {
  linkedEntityPath,
  rarityMeta,
  visitedCollectionQueryOptions,
} from '@/entities/artifact'
import { CommentModal } from '@/entities/comment'
import { visitedEventsQueryOptions } from '@/entities/event/model'
import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import {
  BadgeList,
  GradeChip,
  fmtNum,
  gamificationProfileQueryOptions,
} from '@/entities/gamification'
import { visitedPersonsQueryOptions } from '@/entities/person/api'
import { sessionQueryOptions } from '@/entities/session'
import {
  avatarFrameStyle,
  nicknameColor,
  profileBackground,
  useEquippedCosmetics,
} from '@/entities/wallet'
import type { VisitedEventCard } from '@/shared/api/events'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { formatPersonLifespan } from '@/shared/lib/tenure-person-utils'
import { pathKeys } from '@/shared/router'
import { useThemeStore } from '@/shared/styles/theme.store'

function eventYearLabel(event: {
  startEra: string | null
  startYear: number | null
  startDate: string | null
}): string {
  if (event.startYear != null) {
    return event.startEra === 'BC'
      ? `기원전 ${event.startYear}년`
      : `${event.startYear}년`
  }
  if (event.startDate) {
    const year = new Date(event.startDate).getUTCFullYear()
    if (!Number.isNaN(year)) return `${year}년`
  }
  return ''
}

export default function PublicProfilePage() {
  const { accountId = '' } = useParams()
  const navigate = useNavigate()
  const isDark = useThemeStore((state) => state.mode === 'dark')

  const { data: profile, isLoading, isError } = useQuery(
    gamificationProfileQueryOptions(accountId),
  )
  const { data: me } = useQuery(sessionQueryOptions)
  const cosmetics = useEquippedCosmetics(accountId)
  const { data: visitedArtifacts } = useQuery(visitedCollectionQueryOptions(accountId))
  const { data: visitedPersons } = useQuery(visitedPersonsQueryOptions(accountId))
  const { data: visitedEvents } = useQuery(visitedEventsQueryOptions(accountId))

  const viewerIsOwner = !!me?.id && me.id === accountId
  const heroBg = profileBackground(cosmetics.profileTheme)
  const nameColor = nicknameColor(cosmetics.nicknameColor, isDark)
  const artifacts = visitedArtifacts ?? []
  const persons = visitedPersons ?? []
  const events = visitedEvents ?? []
  const [openEvent, setOpenEvent] = useState<VisitedEventCard | null>(null)

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <BackBtn type="button" onClick={() => navigate(-1)}>
            <FiArrowLeft size={14} /> 뒤로
          </BackBtn>
          <TopTitle>{profile?.username ? `${profile.username} 프로필` : '공개 프로필'}</TopTitle>
        </TitleGroup>
        {viewerIsOwner && (
          <OwnerCta type="button" onClick={() => navigate(pathKeys.profile.root())}>
            <FiEdit2 size={13} /> 내 프로필 설정
          </OwnerCta>
        )}
      </TopBar>

      <Wrap>
        {isLoading && <Muted>프로필을 불러오는 중...</Muted>}
        {(isError || (!isLoading && !profile)) && (
          <Muted>프로필을 찾을 수 없습니다.</Muted>
        )}

        {profile && (
          <>
            <Hero
              $hasCustomBg={!!heroBg}
              style={heroBg ? { background: heroBg } : undefined}
            >
              {profile.heroThumbnail ? (
                <Avatar
                  src={profile.heroThumbnail}
                  alt=""
                  style={avatarFrameStyle(cosmetics.avatarFrame)}
                />
              ) : (
                <AvatarFallback style={avatarFrameStyle(cosmetics.avatarFrame)}>
                  {profile.username.charAt(0).toUpperCase()}
                </AvatarFallback>
              )}
              <HeroInfo>
                <Name style={nameColor ? { color: nameColor } : undefined}>
                  {profile.username}
                </Name>
                <HeroMeta>
                  <GradeChip gradeCode={profile.gradeCode} points={profile.totalPoints} />
                  {profile.heroName && <HeroName>{profile.heroName}</HeroName>}
                </HeroMeta>
              </HeroInfo>
            </Hero>

            <Stats>
              <Stat>
                <StatValue>{profile.rank ? `${fmtNum(profile.rank)}위` : '미랭크'}</StatValue>
                <StatLabel>전체 순위</StatLabel>
              </Stat>
              <Stat>
                <StatValue>{fmtNum(profile.totalPoints)}P</StatValue>
                <StatLabel>누적 점수</StatLabel>
              </Stat>
              <Stat>
                <StatValue>{fmtNum(profile.contributionCount)}건</StatValue>
                <StatLabel>등록</StatLabel>
              </Stat>
              <Stat>
                <StatValue>{profile.badges.length}개</StatValue>
                <StatLabel>뱃지</StatLabel>
              </Stat>
            </Stats>

            {profile.centuryBreakdown.length > 0 && (
              <Panel>
                <PanelTitle>기여한 세기 ({profile.centuryBreakdown.length})</PanelTitle>
                <CenturyChips>
                  {profile.centuryBreakdown.map((century) => (
                    <CenturyChip key={century.century ?? 'unknown'}>
                      {century.label}
                      <ChipCount>{fmtNum(century.entryCount)}</ChipCount>
                    </CenturyChip>
                  ))}
                </CenturyChips>
              </Panel>
            )}

            <Panel>
              <PanelTitle>획득 뱃지 ({profile.badges.length})</PanelTitle>
              {profile.badges.length > 0 ? (
                <BadgeList badges={profile.badges} />
              ) : (
                <Muted>아직 획득한 뱃지가 없습니다.</Muted>
              )}
            </Panel>

            <Panel>
              <PanelTitle>유물 진열장 ({artifacts.length})</PanelTitle>
              {artifacts.length > 0 ? (
                <Shelf>
                  {artifacts.map((item) => {
                    const rarity = rarityMeta(item.rarity)
                    const linkPath = linkedEntityPath(item.linkedType, item.linkedId)
                    return (
                      <ShelfItem
                        key={item.id}
                        style={{ background: `${rarity.color}14` }}
                        title={item.name}
                        $clickable={!!linkPath}
                        onClick={() => linkPath && navigate(linkPath)}
                      >
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt="" />
                        ) : (
                          <span>{item.name.slice(0, 1)}</span>
                        )}
                      </ShelfItem>
                    )
                  })}
                </Shelf>
              ) : (
                <Muted>진열한 유물이 없습니다.</Muted>
              )}
            </Panel>

            <Panel>
              <PanelTitle>등록 인물관 ({persons.length})</PanelTitle>
              {persons.length > 0 ? (
                <PersonGrid>
                  {persons.map((person) => (
                    <PersonCard key={person.id} title={getPersonDisplayName(person)}>
                      {person.profileImageUrl ? (
                        <PersonAvatar src={person.profileImageUrl} alt="" />
                      ) : (
                        <PersonAvatarFallback>
                          {getPersonDisplayName(person, true).charAt(0) || '?'}
                        </PersonAvatarFallback>
                      )}
                      <PersonName>{getPersonDisplayName(person, true)}</PersonName>
                      {(person.birthYear != null || person.deathYear != null) && (
                        <PersonLifespan>{formatPersonLifespan(person)}</PersonLifespan>
                      )}
                    </PersonCard>
                  ))}
                </PersonGrid>
              ) : (
                <Muted>등록한 인물이 없습니다.</Muted>
              )}
            </Panel>

            <Panel>
              <PanelTitle>등록 사건관 ({events.length})</PanelTitle>
              {events.length > 0 ? (
                <EventList>
                  {events.map((event) => (
                    <EventRow
                      key={event.id}
                      title={`${event.title} — 댓글 보기`}
                      onClick={() => setOpenEvent(event)}
                    >
                      <EventTitle>{event.title}</EventTitle>
                      <EventDate>{eventYearLabel(event)}</EventDate>
                    </EventRow>
                  ))}
                </EventList>
              ) : (
                <Muted>등록한 사건이 없습니다.</Muted>
              )}
            </Panel>
          </>
        )}

        {openEvent && (
          <CommentModal
            ownerType="EVENT"
            recordId={openEvent.id}
            title={openEvent.title}
            subtitle={eventYearLabel(openEvent)}
            onClose={() => setOpenEvent(null)}
          />
        )}
      </Wrap>
    </Page>
  )
}

const Page = styled.div`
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
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`

const TopTitle = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const BackBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: transparent;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f5f5f5')};
  }
`

const OwnerCta = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f5f5f5')};
  }
`

const Wrap = styled.div`
  width: 100%;
  max-width: 780px;
  margin: 0 auto;
  padding: 20px 24px 56px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 14px;
`

const Muted = styled.div`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 8px 0;
`

const Hero = styled.div<{ $hasCustomBg?: boolean }>`
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 18px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  color: ${({ $hasCustomBg, theme }) =>
    $hasCustomBg ? '#ffffff' : theme.colors.text.primary};
`

const Avatar = styled.img`
  width: 64px;
  height: 64px;
  border-radius: 50%;
  object-fit: cover;
`

const AvatarFallback = styled.div`
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 800;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const HeroInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
`

const Name = styled.h2`
  font-size: 19px;
  font-weight: 800;
  margin: 0;
  color: inherit;
`

const HeroMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const HeroName = styled.span`
  font-size: 12px;
  opacity: 0.8;
`

const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;

  @media (max-width: 560px) {
    grid-template-columns: repeat(2, 1fr);
  }
`

const Stat = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: center;
  padding: 12px 8px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const StatValue = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 16px;
  font-weight: 800;
  color: ${({ theme }) => theme.colors.text.primary};
`

const StatLabel = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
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
`

const CenturyChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const CenturyChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const ChipCount = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Shelf = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
  gap: 8px;
`

const ShelfItem = styled.div<{ $clickable: boolean }>`
  aspect-ratio: 1;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const PersonGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 12px;
`

const PersonCard = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
`

const PersonAvatar = styled.img`
  width: 52px;
  height: 52px;
  border-radius: 50%;
  object-fit: cover;
`

const PersonAvatarFallback = styled.div`
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  font-weight: 800;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const PersonName = styled.span`
  max-width: 100%;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const PersonLifespan = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 10.5px;
  font-weight: 500;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  white-space: nowrap;
`

const EventList = styled.div`
  display: flex;
  flex-direction: column;
`

const EventRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 10px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
  cursor: pointer;
  transition: background 0.12s ease;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f7f7f7')};
  }
`

const EventTitle = styled.span`
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const EventDate = styled.span`
  ${DIGIT_DISPLAY}
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`
