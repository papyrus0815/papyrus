/**
 * 유물관 (`/collection`) — AI Studio 플랫 모노크롬 규격
 * 파피로 역사 유물을 수집하고 프로필 진열장에 전시하며, 각 유물이 백과 엔티티로 연결된다.
 */
import { useMemo, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowUpRight, FiCompass } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'

import {
  type Artifact,
  type UserArtifact,
  artifactsQueryOptions,
  invalidateArtifacts,
  linkedEntityPath,
  linkedTypeLabel,
  myCollectionQueryOptions,
  newRequestId,
  purchaseArtifact,
  rarityMeta,
  setArtifactDisplay,
} from '@/entities/artifact'
import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import { walletMeQueryOptions } from '@/entities/wallet'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

const SET_LABEL: Record<string, string> = {
  JOSEON_ROYAL: '조선 왕실 유물',
}

const RARITY_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'LEGENDARY', label: '국보급' },
  { key: 'RARE', label: '보물' },
  { key: 'COMMON', label: '일반' },
]

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const maybe = error as { message?: unknown }
    if (typeof maybe.message === 'string' && maybe.message.trim()) return maybe.message
  }
  return fallback
}

export default function CollectionPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [rarityFilter, setRarityFilter] = useState('all')

  const { data: artifacts } = useQuery(artifactsQueryOptions())
  const { data: collection } = useQuery(myCollectionQueryOptions)
  const { data: wallet } = useQuery(walletMeQueryOptions)
  const balance = wallet?.balance ?? 0

  const afterChange = () => invalidateArtifacts(queryClient)

  const purchaseMutation = useMutation({
    mutationFn: (artifactId: string) => purchaseArtifact(artifactId, newRequestId()),
    onSuccess: () => {
      afterChange()
      notify.success('유물을 수집했습니다! 진열장에서 확인하세요.')
    },
    onError: (error) => notify.error(errorMessage(error, '수집에 실패했습니다.')),
  })

  const displayMutation = useMutation({
    mutationFn: (variables: { userArtifactId: string; displayed: boolean }) =>
      setArtifactDisplay(variables.userArtifactId, variables.displayed),
    onSuccess: () => afterChange(),
    onError: (error) => notify.error(errorMessage(error, '진열 변경에 실패했습니다.')),
  })

  const busy = purchaseMutation.isPending || displayMutation.isPending

  const sets = useMemo(() => {
    const bySet = new Map<string, { total: number; owned: number }>()
    for (const artifact of artifacts ?? []) {
      if (!artifact.setKey) continue
      const entry = bySet.get(artifact.setKey) ?? { total: 0, owned: 0 }
      entry.total += 1
      if (artifact.owned) entry.owned += 1
      bySet.set(artifact.setKey, entry)
    }
    return [...bySet.entries()].map(([setKey, value]) => ({ setKey, ...value }))
  }, [artifacts])

  const visible = (artifacts ?? []).filter(
    (artifact) => rarityFilter === 'all' || artifact.rarity === rarityFilter,
  )
  const ownedCount = (artifacts ?? []).filter((artifact) => artifact.owned).length

  const openLink = (artifact: Artifact | UserArtifact) => {
    const path = linkedEntityPath(artifact.linkedType, artifact.linkedId)
    if (path) navigate(path)
  }

  const handleCollect = async (artifact: Artifact) => {
    if (artifact.owned) return
    if (balance < artifact.pricePapy) {
      notify.error(`파피가 ${(artifact.pricePapy - balance).toLocaleString()} 부족해요. 상점에서 환전해보세요.`)
      navigate(pathKeys.shop())
      return
    }
    const ok = await confirm({
      title: '유물 수집',
      message: `'${artifact.name}'을(를) ${artifact.pricePapy.toLocaleString()} 파피로 수집할까요?`,
    })
    if (!ok) return
    purchaseMutation.mutate(artifact.id)
  }

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <FiCompass size={15} />
          <Title>유물관</Title>
          <CountBadge>{ownedCount} / {artifacts?.length ?? 0}</CountBadge>
        </TitleGroup>
        <BalancePill type="button" onClick={() => navigate(pathKeys.shop())}>
          <span>내 파피</span>
          <strong>{balance.toLocaleString()}</strong>
        </BalancePill>
      </TopBar>

      <SubBar>
        역사 유물을 모아 진열장을 채워보세요. 유물의 백과 링크를 누르면 실제 역사 기록으로 이동합니다.
      </SubBar>

      <Content>
        {sets.length > 0 && (
          <SetRow>
            {sets.map((set) => {
              const complete = set.owned >= set.total
              return (
                <SetCard key={set.setKey} $complete={complete}>
                  <SetHead>
                    <SetName>{SET_LABEL[set.setKey] ?? set.setKey}</SetName>
                    <SetCount>
                      {set.owned}/{set.total}
                      {complete && ' · 완료'}
                    </SetCount>
                  </SetHead>
                  <SetTrack>
                    <SetFill style={{ width: `${Math.round((set.owned / set.total) * 100)}%` }} />
                  </SetTrack>
                </SetCard>
              )
            })}
          </SetRow>
        )}

        <FilterRow>
          {RARITY_FILTERS.map((filter) => (
            <FilterChip
              key={filter.key}
              type="button"
              $active={rarityFilter === filter.key}
              onClick={() => setRarityFilter(filter.key)}
            >
              {filter.label}
            </FilterChip>
          ))}
        </FilterRow>

        {visible.length > 0 ? (
          <Grid>
            {visible.map((artifact) => {
              const rarity = rarityMeta(artifact.rarity)
              const linkLabel = linkedTypeLabel(artifact.linkedType)
              const linkable = !!linkedEntityPath(artifact.linkedType, artifact.linkedId)
              const affordable = balance >= artifact.pricePapy
              return (
                <Card
                  key={artifact.id}
                  $owned={artifact.owned}
                  style={{ borderColor: artifact.owned ? rarity.color : undefined }}
                >
                  <RarityRibbon style={{ color: rarity.color, borderColor: rarity.color }}>
                    {rarity.label}
                  </RarityRibbon>
                  <Thumb style={{ background: `${rarity.color}14` }}>
                    {artifact.imageUrl ? (
                      <img src={artifact.imageUrl} alt="" />
                    ) : (
                      <ThumbPlaceholder>{artifact.name.slice(0, 1)}</ThumbPlaceholder>
                    )}
                  </Thumb>
                  <Body>
                    <Name>{artifact.name}</Name>
                    {artifact.era && <Era>{artifact.era}</Era>}
                    {linkLabel && (
                      <LinkChip
                        type="button"
                        $clickable={linkable}
                        onClick={() => linkable && openLink(artifact)}
                        title={linkable ? '백과로 이동' : undefined}
                      >
                        {linkLabel}
                        {linkable && <FiArrowUpRight size={11} />}
                      </LinkChip>
                    )}
                    <Footer>
                      <Price>{artifact.pricePapy.toLocaleString()} 파피</Price>
                      {artifact.owned ? (
                        <OwnedTag>수집 완료</OwnedTag>
                      ) : affordable ? (
                        <CollectButton
                          type="button"
                          disabled={busy}
                          onClick={() => handleCollect(artifact)}
                        >
                          수집
                        </CollectButton>
                      ) : (
                        <ShortFall type="button" onClick={() => navigate(pathKeys.shop())}>
                          {(artifact.pricePapy - balance).toLocaleString()} 부족
                        </ShortFall>
                      )}
                    </Footer>
                  </Body>
                </Card>
              )
            })}
          </Grid>
        ) : (
          <EmptyState>해당 조건의 유물이 없습니다.</EmptyState>
        )}

        <SectionTitle>내 진열장 ({ownedCount})</SectionTitle>
        {collection && collection.length > 0 ? (
          <DisplayGrid>
            {collection.map((item) => {
              const rarity = rarityMeta(item.rarity)
              const linkLabel = linkedTypeLabel(item.linkedType)
              const linkable = !!linkedEntityPath(item.linkedType, item.linkedId)
              return (
                <DisplayCard key={item.id} $displayed={item.displayed}>
                  <DisplayThumb style={{ background: `${rarity.color}14` }}>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" />
                    ) : (
                      <ThumbPlaceholder $small>{item.name.slice(0, 1)}</ThumbPlaceholder>
                    )}
                  </DisplayThumb>
                  <DisplayBody>
                    <Name>{item.name}</Name>
                    {item.era && <Era>{item.era}</Era>}
                    {linkLabel && (
                      <LinkChip
                        type="button"
                        $clickable={linkable}
                        onClick={() => linkable && openLink(item)}
                      >
                        {linkLabel}
                        {linkable && <FiArrowUpRight size={11} />}
                      </LinkChip>
                    )}
                  </DisplayBody>
                  <DisplayToggle
                    type="button"
                    $on={item.displayed}
                    disabled={busy}
                    onClick={() =>
                      displayMutation.mutate({
                        userArtifactId: item.id,
                        displayed: !item.displayed,
                      })
                    }
                  >
                    {item.displayed ? '진열 중' : '숨김'}
                  </DisplayToggle>
                </DisplayCard>
              )
            })}
          </DisplayGrid>
        ) : (
          <EmptyState>아직 수집한 유물이 없습니다. 위에서 첫 유물을 모아보세요.</EmptyState>
        )}
      </Content>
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
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Title = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const CountBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const BalancePill = styled.button`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 11px;
  border-radius: 6px;
  cursor: pointer;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  font-size: 12px;

  strong {
    font-size: 13px;
    font-weight: 700;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  }

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#404040' : '#bdbdbd'};
  }
`

const SubBar = styled.div`
  padding: 8px 20px;
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const Content = styled.div`
  padding: 18px 20px 56px;
  display: flex;
  flex-direction: column;
  gap: 16px;
`

const SetRow = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
`

const SetCard = styled.div<{ $complete: boolean }>`
  border-radius: 6px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ $complete, theme }) =>
      $complete
        ? theme.colors.success
        : theme.mode === 'dark'
          ? '#262626'
          : '#e5e5e5'};
`

const SetHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const SetName = styled.div`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SetCount = styled.div`
  ${DIGIT_DISPLAY}
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const SetTrack = styled.div`
  height: 5px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background.tertiary};
  overflow: hidden;
`

const SetFill = styled.div`
  height: 100%;
  border-radius: 999px;
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
  transition: width 0.35s ease;
`

const FilterRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const FilterChip = styled.button<{ $active: boolean }>`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;

  ${({ $active, theme }) =>
    $active
      ? css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        `
      : css`
          background: transparent;
          color: ${theme.colors.text.secondary};
          border: 1px solid ${theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
          &:hover {
            color: ${theme.colors.text.primary};
            background: ${theme.mode === 'dark' ? '#222222' : '#f5f5f5'};
          }
        `}
`

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
  gap: 12px;
`

const Card = styled.div<{ $owned: boolean }>`
  position: relative;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover {
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#3d3d3d' : '#cfcfcf'};
  }
`

const RarityRibbon = styled.span`
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 1;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
  font-size: 10px;
  font-weight: 700;
`

const Thumb = styled.div`
  height: 112px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f0f0f0')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const ThumbPlaceholder = styled.span<{ $small?: boolean }>`
  font-size: ${({ $small }) => ($small ? '16px' : '26px')};
  font-weight: 800;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
`

const Body = styled.div`
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
`

const Name = styled.div`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
  line-height: 1.3;
`

const Era = styled.div`
  font-size: 11.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const LinkChip = styled.button<{ $clickable: boolean }>`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 2px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  background: transparent;
  color: ${({ $clickable, theme }) =>
    $clickable ? theme.colors.text.primary : theme.colors.text.tertiary};
  font-size: 11px;
  font-weight: 600;
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};

  &:hover {
    border-color: ${({ $clickable, theme }) =>
      $clickable
        ? theme.mode === 'dark'
          ? '#e8e8e8'
          : '#171717'
        : undefined};
  }
`

const Footer = styled.div`
  margin-top: auto;
  padding-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const Price = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CollectButton = styled.button`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const ShortFall = styled.button`
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-weight: 600;
  font-size: 11.5px;
  cursor: pointer;
`

const OwnedTag = styled.span`
  font-size: 11.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.success};
`

const SectionTitle = styled.h2`
  margin: 8px 0 0;
  padding-top: 16px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const DisplayGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
`

const DisplayCard = styled.div<{ $displayed: boolean }>`
  border-radius: 6px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  opacity: ${({ $displayed }) => ($displayed ? 1 : 0.6)};
`

const DisplayThumb = styled.div`
  width: 46px;
  height: 46px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const DisplayBody = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const DisplayToggle = styled.button<{ $on: boolean }>`
  height: 28px;
  padding: 0 11px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;

  ${({ $on, theme }) =>
    $on
      ? css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        `
      : css`
          background: transparent;
          color: ${theme.colors.text.secondary};
          border: 1px solid ${theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
        `}

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const EmptyState = styled.div`
  border-radius: 6px;
  padding: 28px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`
