/**
 * 내 프로필 페이지 (`/profile`) — AI Studio 플랫 모노크롬 규격
 * - 42px 스티키 상단바 + 플러시 히어로 스트립 + 2단 카드 그리드 (등급 진행 / 뱃지 / 진열장 / 대표 인물 / 계정 설정)
 */
import React, { useEffect, useState } from 'react'

import { useQuery } from '@tanstack/react-query'
import {
  FiAward,
  FiCalendar,
  FiCheck,
  FiChevronRight,
  FiCopy,
  FiEdit2,
  FiEye,
  FiEyeOff,
  FiHash,
  FiLock,
  FiSearch,
  FiTrendingUp,
  FiUser,
  FiX,
} from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'

import {
  linkedEntityPath,
  myCollectionQueryOptions,
  rarityMeta,
} from '@/entities/artifact'
import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import {
  BadgeList,
  GradeChip,
  GradeProgressCard,
  gamificationBadgesQueryOptions,
  gamificationSummaryQueryOptions,
} from '@/entities/gamification'
import { usePersons } from '@/entities/person/api'
import {
  sessionApi,
  sessionKeys,
  sessionQueryOptions,
} from '@/entities/session'
import {
  avatarFrameStyle,
  nicknameColor,
  profileBackground,
  useEquippedCosmetics,
} from '@/entities/wallet'
import { getPersonDisplayName } from '@/shared/lib/person-display-name'
import { queryClient } from '@/shared/queryClient'
import { pathKeys } from '@/shared/router'
import { useThemeStore } from '@/shared/styles/theme.store'
import { notify } from '@/shared/ui/toast'

function formatDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function extractErrorMessage(err: unknown, fallback: string): string {
  const raw = (err as { message?: string })?.message
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.message) return String(parsed.message)
  } catch {
    // raw가 JSON이 아니면 그대로 사용
  }
  return raw.length < 100 ? raw : fallback
}

export default function ProfilePage() {
  return <ProfileContent />
}

function ProfileContent() {
  const navigate = useNavigate()
  const { data: account } = useQuery(sessionQueryOptions)
  const { data: summary } = useQuery(gamificationSummaryQueryOptions)
  const { data: badges } = useQuery(gamificationBadgesQueryOptions)
  const { data: myArtifacts } = useQuery(myCollectionQueryOptions)

  const name = account?.displayName || account?.account || '게스트'
  const earned = (badges ?? []).filter((b) => b.earned)
  const displayedArtifacts = (myArtifacts ?? []).filter((item) => item.displayed)
  const gradeCode = summary?.gradeCode ?? account?.gradeCode

  const [thumbErrored, setThumbErrored] = useState(false)
  const showThumb = !!account?.heroThumbnail && !thumbErrored

  const cosmetics = useEquippedCosmetics()
  const isDark = useThemeStore((state) => state.mode === 'dark')
  const avatarStyle = avatarFrameStyle(cosmetics.avatarFrame)
  const nameColor = nicknameColor(cosmetics.nicknameColor, isDark)
  const heroBackground = profileBackground(cosmetics.profileTheme)

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <FiUser size={15} />
          <Title>내 프로필</Title>
        </TitleGroup>
        <LeaderboardBtn
          type="button"
          onClick={() => navigate(pathKeys.leaderboard())}
        >
          <FiAward size={13} />
          리더보드
          <FiChevronRight size={13} />
        </LeaderboardBtn>
      </TopBar>

      {/* 히어로 배너 */}
      <Hero
        $hasCustomBg={!!heroBackground}
        style={heroBackground ? { background: heroBackground } : undefined}
      >
        <HeroLeft>
          {showThumb ? (
            <AvatarImg
              src={account!.heroThumbnail!}
              alt=""
              style={avatarStyle}
              onError={() => setThumbErrored(true)}
            />
          ) : (
            <AvatarFallback style={avatarStyle}>
              {name.charAt(0).toUpperCase()}
            </AvatarFallback>
          )}
          <HeroIdentity>
            <HeroName style={nameColor ? { color: nameColor } : undefined}>
              {name}
            </HeroName>
            <HeroSub>
              {account?.heroName && <HeroTag>{account.heroName}</HeroTag>}
              {gradeCode && (
                <GradeChip
                  gradeCode={gradeCode}
                  cosmetic={cosmetics.gradeTheme}
                />
              )}
            </HeroSub>
          </HeroIdentity>
        </HeroLeft>

        <StatStrip>
          <Stat>
            <StatIcon>
              <FiTrendingUp size={15} />
            </StatIcon>
            <StatBody>
              <StatValue>
                {(summary?.totalPoints ?? account?.totalPoints ?? 0).toLocaleString()}
                <small>P</small>
              </StatValue>
              <StatLabel>누적 점수</StatLabel>
            </StatBody>
          </Stat>
          <Stat>
            <StatIcon>
              <FiAward size={15} />
            </StatIcon>
            <StatBody>
              <StatValue>
                {summary?.rank != null ? `${summary.rank.toLocaleString()}위` : '—'}
              </StatValue>
              <StatLabel>전체 순위</StatLabel>
            </StatBody>
          </Stat>
          <Stat>
            <StatIcon>
              <FiCalendar size={15} />
            </StatIcon>
            <StatBody>
              <StatValue>{formatDate(account?.createdAt)}</StatValue>
              <StatLabel>가입일</StatLabel>
            </StatBody>
          </Stat>
        </StatStrip>
      </Hero>

      <Content>
        <Grid>
          <Col>
            <Card>
              <CardTitle>등급 진행</CardTitle>
              {summary ? (
                <GradeProgressCard
                  summary={summary}
                  cosmetic={cosmetics.gradeTheme}
                />
              ) : (
                <Muted>점수 정보를 불러오는 중...</Muted>
              )}
            </Card>

            <Card>
              <CardTitle>
                뱃지
                {badges && (
                  <Count>
                    {earned.length}/{badges.length}
                  </Count>
                )}
              </CardTitle>
              {badges ? (
                earned.length > 0 ? (
                  <BadgeList badges={earned} frame={cosmetics.badgeFrame} />
                ) : (
                  <Muted>콘텐츠를 등록하고 첫 뱃지를 획득해보세요.</Muted>
                )
              ) : (
                <Muted>뱃지 정보를 불러오는 중...</Muted>
              )}
            </Card>

            <Card>
              <CardTitle>
                유물 진열장
                {myArtifacts && <Count>{displayedArtifacts.length}</Count>}
              </CardTitle>
              {displayedArtifacts.length > 0 ? (
                <ArtifactShelf>
                  {displayedArtifacts.map((item) => {
                    const rarity = rarityMeta(item.rarity)
                    const path = linkedEntityPath(item.linkedType, item.linkedId)
                    return (
                      <ShelfItem
                        key={item.id}
                        style={{ background: `${rarity.color}14` }}
                        title={item.name}
                        onClick={() => path && navigate(path)}
                      >
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt="" />
                        ) : (
                          <span>{item.name.slice(0, 1)}</span>
                        )}
                      </ShelfItem>
                    )
                  })}
                </ArtifactShelf>
              ) : (
                <Muted>유물관에서 유물을 모아 진열해보세요.</Muted>
              )}
              <ShelfMore
                type="button"
                onClick={() => navigate(pathKeys.collection())}
              >
                유물관 가기 →
              </ShelfMore>
            </Card>
          </Col>

          <Col>
            <Card>
              <CardTitle>대표 인물 (아바타)</CardTitle>
              <RepresentativePersonPicker
                currentPersonId={account?.representativePersonId ?? null}
              />
            </Card>

            <Card>
              <CardTitle>계정 설정</CardTitle>
              <DisplayNameForm currentName={account?.displayName ?? ''} />
              <ReadonlyRow>
                <ReadonlyLabel>
                  <FiUser size={12} /> 로그인 ID
                </ReadonlyLabel>
                <ReadonlyValue>{account?.account ?? '—'}</ReadonlyValue>
                <ReadonlyTag>고정</ReadonlyTag>
              </ReadonlyRow>
              <AccountMeta>
                <MetaIcon>
                  <FiHash size={13} />
                </MetaIcon>
                <CopyableId id={account?.id ?? ''} />
              </AccountMeta>
              <SectionDivider />
              <PasswordForm />
            </Card>
          </Col>
        </Grid>
      </Content>
    </Page>
  )
}

function CopyableId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  const handleCopy = async () => {
    if (!id) return
    try {
      await navigator.clipboard.writeText(id)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      notify.error('계정 ID 복사에 실패했습니다.')
    }
  }
  return (
    <IdText title={id}>
      <span>{id || '—'}</span>
      {id && (
        <CopyBtn type="button" onClick={handleCopy} aria-label="계정 ID 복사">
          {copied ? <FiCheck size={13} /> : <FiCopy size={13} />}
        </CopyBtn>
      )}
    </IdText>
  )
}

function RepresentativePersonPicker({
  currentPersonId,
}: {
  currentPersonId: string | null
}) {
  const { data: persons, isLoading } = usePersons()

  const [selected, setSelected] = useState<string | null>(currentPersonId)
  const [query, setQuery] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setSelected(currentPersonId)
  }, [currentPersonId])

  const filtered = (persons ?? []).filter((p) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const full = getPersonDisplayName(p).toLowerCase()
    return (
      full.includes(q) ||
      full.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
    )
  })

  const changed = selected !== currentPersonId
  const canSubmit = changed && !submitting

  const handleSave = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await sessionApi.setRepresentativePerson({ personId: selected })
      queryClient.invalidateQueries({ queryKey: sessionKeys.currentUser() })
      notify.success('대표 인물이 변경되었습니다.')
    } catch (err) {
      notify.error(extractErrorMessage(err, '대표 인물 변경에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PickerWrap>
      <InputWrap>
        <LeadIcon>
          <FiSearch size={14} />
        </LeadIcon>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="인물 검색"
        />
        {query && (
          <ToggleBtn
            type="button"
            onClick={() => setQuery('')}
            aria-label="검색 초기화"
          >
            <FiX size={14} />
          </ToggleBtn>
        )}
      </InputWrap>

      {isLoading ? (
        <Muted>인물 목록을 불러오는 중...</Muted>
      ) : (persons ?? []).length === 0 ? (
        <Muted>등록한 인물이 없습니다. 인물을 먼저 등록해주세요.</Muted>
      ) : (
        <PersonGrid>
          <PersonChip
            type="button"
            $active={selected === null}
            onClick={() => setSelected(null)}
          >
            <ChipAvatar $empty>
              <FiX size={15} />
            </ChipAvatar>
            <ChipName>지정 안 함</ChipName>
          </PersonChip>

          {filtered.map((p) => {
            const label = getPersonDisplayName(p) || p.name
            return (
              <PersonChip
                key={p.id}
                type="button"
                $active={selected === p.id}
                onClick={() => setSelected(p.id)}
                title={label}
              >
                {p.profileImageUrl ? (
                  <ChipAvatarImg src={p.profileImageUrl} alt="" />
                ) : (
                  <ChipAvatar>
                    <FiUser size={14} />
                  </ChipAvatar>
                )}
                <ChipName>{label}</ChipName>
              </PersonChip>
            )
          })}
          {filtered.length === 0 && <Muted>검색 결과가 없습니다.</Muted>}
        </PersonGrid>
      )}

      <SubmitBtn type="button" onClick={handleSave} disabled={!canSubmit}>
        {submitting ? '저장 중...' : '대표 인물 저장'}
      </SubmitBtn>
    </PickerWrap>
  )
}

function DisplayNameForm({ currentName }: { currentName: string }) {
  const [value, setValue] = useState(currentName)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setValue(currentName)
  }, [currentName])

  const trimmed = value.trim()
  const tooShort = trimmed.length > 0 && trimmed.length < 2
  const changed = trimmed !== currentName
  const canSubmit =
    changed && trimmed.length >= 2 && trimmed.length <= 20 && !submitting

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await sessionApi.changeDisplayName({ displayName: trimmed })
      queryClient.invalidateQueries({ queryKey: sessionKeys.currentUser() })
      notify.success('닉네임이 변경되었습니다.')
    } catch (err) {
      notify.error(extractErrorMessage(err, '닉네임 변경에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Form onSubmit={handleSubmit}>
      <Field>
        <FieldLabel>닉네임</FieldLabel>
        <InputWrap $invalid={tooShort}>
          <LeadIcon>
            <FiEdit2 size={14} />
          </LeadIcon>
          <Input
            value={value}
            maxLength={20}
            onChange={(e) => setValue(e.target.value)}
            placeholder="2~20자"
          />
        </InputWrap>
        {tooShort ? (
          <Hint $error>최소 2자 이상이어야 합니다.</Hint>
        ) : (
          <Hint>리더보드·프로필에 표시되는 이름입니다. (로그인 ID와 무관)</Hint>
        )}
      </Field>
      <SubmitBtn type="submit" disabled={!canSubmit}>
        {submitting ? '저장 중...' : '닉네임 저장'}
      </SubmitBtn>
    </Form>
  )
}

function PasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const tooShort = next.length > 0 && next.length < 8
  const mismatch = confirmPw.length > 0 && next !== confirmPw
  const canSubmit =
    !!current && next.length >= 8 && next === confirmPw && !submitting

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await sessionApi.changePassword({
        currentPassword: current,
        newPassword: next,
      })
      notify.success('비밀번호가 변경되었습니다.')
      setCurrent('')
      setNext('')
      setConfirmPw('')
    } catch (err) {
      notify.error(extractErrorMessage(err, '비밀번호 변경에 실패했습니다.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Form onSubmit={handleSubmit}>
      <FormHead>
        <FiLock size={13} /> 비밀번호 변경
      </FormHead>
      <PasswordField
        label="현재 비밀번호"
        value={current}
        autoComplete="current-password"
        onChange={setCurrent}
      />
      <PasswordField
        label="새 비밀번호"
        value={next}
        autoComplete="new-password"
        onChange={setNext}
        invalid={tooShort}
        hint={tooShort ? '최소 8자 이상이어야 합니다.' : '최소 8자'}
        hintError={tooShort}
      />
      <PasswordField
        label="새 비밀번호 확인"
        value={confirmPw}
        autoComplete="new-password"
        onChange={setConfirmPw}
        invalid={mismatch}
        hint={mismatch ? '새 비밀번호가 일치하지 않습니다.' : undefined}
        hintError={mismatch}
      />
      <SubmitBtn type="submit" disabled={!canSubmit}>
        {submitting ? '변경 중...' : '비밀번호 변경'}
      </SubmitBtn>
    </Form>
  )
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  invalid,
  hint,
  hintError,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete?: string
  invalid?: boolean
  hint?: string
  hintError?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <InputWrap $invalid={!!invalid}>
        <LeadIcon>
          <FiLock size={14} />
        </LeadIcon>
        <Input
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <ToggleBtn
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? '숨기기' : '보기'}
        >
          {show ? <FiEyeOff size={14} /> : <FiEye size={14} />}
        </ToggleBtn>
      </InputWrap>
      {hint && <Hint $error={hintError}>{hint}</Hint>}
    </Field>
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
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Title = styled.h1`
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  margin: 0;
`

const LeaderboardBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;

  &:hover {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f4f4f4')};
  }
`

const Hero = styled.section<{ $hasCustomBg?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px;
  border-radius: 0;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  color: ${({ $hasCustomBg, theme }) =>
    $hasCustomBg ? '#ffffff' : theme.colors.text.primary};

  @media (max-width: 860px) {
    flex-direction: column;
    align-items: stretch;
  }
`

const HeroLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
`

const avatarBase = css`
  width: 64px;
  height: 64px;
  border-radius: 50%;
  flex-shrink: 0;
`

const AvatarImg = styled.img`
  ${avatarBase}
  object-fit: cover;
`

const AvatarFallback = styled.div`
  ${avatarBase}
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 800;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const HeroIdentity = styled.div`
  min-width: 0;
`

const HeroName = styled.div`
  font-size: 19px;
  font-weight: 800;
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const HeroSub = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  flex-wrap: wrap;
`

const HeroTag = styled.span`
  font-size: 12px;
  opacity: 0.8;
`

const StatStrip = styled.div`
  display: flex;
  gap: 8px;

  @media (max-width: 860px) {
    justify-content: space-between;
  }
  @media (max-width: 480px) {
    flex-direction: column;
  }
`

const Stat = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#e5e5e5')};
  min-width: 120px;
`

const StatIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f2f2f2')};
  flex-shrink: 0;
`

const StatBody = styled.div`
  display: flex;
  flex-direction: column;
`

const StatValue = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 15px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.2;

  small {
    font-size: 11px;
    font-weight: 700;
    margin-left: 1px;
    opacity: 0.7;
  }
`

const StatLabel = styled.div`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-top: 2px;
`

const Content = styled.div`
  padding: 18px 20px 56px;
`

const Grid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr);
  gap: 16px;
  align-items: start;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
  }
`

const Col = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
`

const Card = styled.section`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  border-radius: 6px;
  padding: 16px 18px;
`

const CardTitle = styled.h2`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  margin: 0 0 12px;
  display: flex;
  align-items: center;
  gap: 8px;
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
  padding: 6px 0;
`

const ArtifactShelf = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
  gap: 8px;
`

const ShelfItem = styled.div`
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
  cursor: pointer;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const ShelfMore = styled.button`
  margin-top: 12px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

const PickerWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const PersonGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
  padding: 2px;
`

const PersonChip = styled.button<{ $active?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px;
  border-radius: 6px;
  border: 1px solid
    ${({ $active, theme }) =>
      $active
        ? theme.mode === 'dark'
          ? '#f0f0f0'
          : '#171717'
        : theme.mode === 'dark'
          ? '#262626'
          : '#ececec'};
  background: ${({ $active, theme }) =>
    $active
      ? theme.mode === 'dark'
        ? '#262626'
        : '#f2f2f2'
      : theme.mode === 'dark'
        ? '#181818'
        : '#fcfcfc'};
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e8e8e8' : '#171717'};
  }
`

const chipAvatarBase = css`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  flex-shrink: 0;
`

const ChipAvatarImg = styled.img`
  ${chipAvatarBase}
  object-fit: cover;
`

const ChipAvatar = styled.div<{ $empty?: boolean }>`
  ${chipAvatarBase}
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${({ $empty, theme }) =>
    $empty
      ? theme.colors.text.tertiary
      : theme.mode === 'dark'
        ? '#141414'
        : '#ffffff'};
  background: ${({ $empty, theme }) =>
    $empty
      ? theme.mode === 'dark'
        ? '#242424'
        : '#efefef'
      : theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'};
`

const ChipName = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ReadonlyRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
`

const ReadonlyLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  flex-shrink: 0;
`

const ReadonlyValue = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
`

const ReadonlyTag = styled.span`
  font-size: 10px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.tertiary};
  padding: 2px 6px;
  border-radius: 4px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#f2f2f2')};
  flex-shrink: 0;
`

const AccountMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 9px 11px;
  border-radius: 6px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#fafafa')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#ececec')};
`

const MetaIcon = styled.span`
  display: inline-flex;
  color: ${({ theme }) => theme.colors.text.tertiary};
  flex-shrink: 0;
`

const IdText = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const CopyBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  cursor: pointer;
  border-radius: 4px;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const SectionDivider = styled.hr`
  border: none;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  margin: 18px 0;
`

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

const FormHead = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
`

const FieldLabel = styled.label`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const InputWrap = styled.div<{ $invalid?: boolean }>`
  display: flex;
  align-items: center;
  height: 36px;
  border-radius: 6px;
  border: 1px solid
    ${({ $invalid, theme }) =>
      $invalid ? '#ef4444' : theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  padding: 0 6px 0 11px;
  transition: border-color 0.15s ease;

  &:focus-within {
    border-color: ${({ $invalid, theme }) =>
      $invalid ? '#ef4444' : theme.mode === 'dark' ? '#e8e8e8' : '#171717'};
  }
`

const LeadIcon = styled.span`
  display: inline-flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  margin-right: 8px;
  flex-shrink: 0;
`

const Input = styled.input`
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13.5px;
  outline: none;

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const ToggleBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.tertiary};
  cursor: pointer;
  border-radius: 5px;
  flex-shrink: 0;

  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Hint = styled.span<{ $error?: boolean }>`
  font-size: 11px;
  color: ${({ $error, theme }) =>
    $error ? '#ef4444' : theme.colors.text.tertiary};
`

const SubmitBtn = styled.button`
  align-self: flex-start;
  height: 32px;
  padding: 0 16px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover:not(:disabled) {
    opacity: 0.88;
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`
