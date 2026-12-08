/**
 * 파피 상점 페이지 (`/wallet` / `/shop`) — AI Studio 플랫 모노크롬 규격
 * 잔액 / 포인트 환전 / 프로모 / 코스메틱 상점 / 인벤토리 + 실시간 미리보기 패널
 */
import { useRef, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiShoppingBag } from 'react-icons/fi'
import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import { sessionQueryOptions } from '@/entities/session'
import {
  type AvatarFramePayload,
  type ItemCategory,
  type NicknameColorPayload,
  type ProfileThemePayload,
  type ShopItem,
  type UserItem,
  CosmeticPreview,
  avatarFrameStyle,
  equipUserItem,
  exchangePapy,
  invalidateWallet,
  newRequestId,
  nicknameColor,
  profileBackground,
  purchaseShopItem,
  redeemPromo,
  useEquippedCosmetics,
  walletItemsQueryOptions,
  walletMeQueryOptions,
  walletShopQueryOptions,
} from '@/entities/wallet'
import { useThemeStore } from '@/shared/styles/theme.store'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

const CATEGORY_LABEL: Record<ItemCategory, string> = {
  AVATAR_FRAME: '아바타 프레임',
  NICKNAME_COLOR: '닉네임 색상',
  GRADE_THEME: '등급 테마',
  BADGE_FRAME: '뱃지 테두리',
  PROFILE_THEME: '프로필 배경',
}

const REASON_LABEL: Record<string, string> = {
  PURCHASE_TOPUP: '충전',
  ADMIN_GRANT: '운영 지급',
  PROMO_CODE: '프로모',
  POINT_EXCHANGE: '포인트 환전',
  CONSUME: '구매',
  REFUND_REVERSAL: '환불',
  ADMIN_ADJUST: '보정',
}

const CATEGORY_FILTERS: { key: ItemCategory | 'all'; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'AVATAR_FRAME', label: '아바타 프레임' },
  { key: 'NICKNAME_COLOR', label: '닉네임 색상' },
  { key: 'GRADE_THEME', label: '등급 테마' },
  { key: 'BADGE_FRAME', label: '뱃지 테두리' },
  { key: 'PROFILE_THEME', label: '프로필 배경' },
]

function rarityOf(price: number): { label: string; color: string } {
  if (price >= 100) return { label: '에픽', color: '#d97706' }
  if (price >= 60) return { label: '레어', color: '#059669' }
  return { label: '일반', color: '#737373' }
}

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const maybe = error as { message?: unknown }
    if (typeof maybe.message === 'string' && maybe.message.trim()) return maybe.message
  }
  return fallback
}

export default function WalletPage() {
  const queryClient = useQueryClient()
  const isDark = useThemeStore((state) => state.mode === 'dark')
  const exchangeRef = useRef<HTMLDivElement>(null)

  const [categoryFilter, setCategoryFilter] = useState<ItemCategory | 'all'>('all')
  const [exchangeInput, setExchangeInput] = useState('')
  const [promoInput, setPromoInput] = useState('')
  const [previewItem, setPreviewItem] = useState<ShopItem | null>(null)

  const { data: wallet } = useQuery(walletMeQueryOptions)
  const { data: session } = useQuery(sessionQueryOptions)
  const { data: shopItems } = useQuery(
    walletShopQueryOptions(categoryFilter === 'all' ? undefined : categoryFilter),
  )
  const { data: inventory } = useQuery(walletItemsQueryOptions)
  const equipped = useEquippedCosmetics()

  const myName = session?.displayName || session?.account || '나'
  const balance = wallet?.balance ?? 0

  const afterChange = () => invalidateWallet(queryClient)

  const exchangeMutation = useMutation({
    mutationFn: (papy: number) => exchangePapy(papy, newRequestId()),
    onSuccess: () => {
      afterChange()
      setExchangeInput('')
      notify.success('포인트를 파피로 환전했습니다.')
    },
    onError: (error) => notify.error(errorMessage(error, '환전에 실패했습니다.')),
  })

  const promoMutation = useMutation({
    mutationFn: (code: string) => redeemPromo(code),
    onSuccess: () => {
      afterChange()
      setPromoInput('')
      notify.success('프로모 코드를 교환했습니다.')
    },
    onError: (error) => notify.error(errorMessage(error, '프로모 교환에 실패했습니다.')),
  })

  const purchaseMutation = useMutation({
    mutationFn: (itemId: string) => purchaseShopItem(itemId, newRequestId()),
    onSuccess: () => {
      afterChange()
      notify.success('아이템을 구매했습니다. 보관함에서 장착해보세요!')
    },
    onError: (error) => notify.error(errorMessage(error, '구매에 실패했습니다.')),
  })

  const equipMutation = useMutation({
    mutationFn: (variables: { userItemId: string; equipped: boolean }) =>
      equipUserItem(variables.userItemId, variables.equipped),
    onSuccess: (_result, variables) => {
      afterChange()
      notify.success(variables.equipped ? '아이템을 장착했습니다.' : '장착을 해제했습니다.')
    },
    onError: (error) => notify.error(errorMessage(error, '장착에 실패했습니다.')),
  })

  const busy =
    exchangeMutation.isPending ||
    promoMutation.isPending ||
    purchaseMutation.isPending ||
    equipMutation.isPending

  const ownedByItemId = new Map((inventory ?? []).map((userItem) => [userItem.itemId, userItem]))

  const maxExchange = wallet
    ? Math.min(wallet.exchangeableNow, wallet.dailyExchangeRemaining)
    : 0

  const handleExchange = () => {
    const amount = Number(exchangeInput)
    if (!Number.isInteger(amount) || amount <= 0) {
      notify.error('환전할 파피는 1 이상의 정수여야 합니다.')
      return
    }
    exchangeMutation.mutate(amount)
  }

  const handlePromo = () => {
    const code = promoInput.trim()
    if (!code) {
      notify.error('프로모 코드를 입력하세요.')
      return
    }
    promoMutation.mutate(code)
  }

  const scrollToExchange = () =>
    exchangeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  const handlePurchase = async (item: ShopItem) => {
    if (ownedByItemId.has(item.id)) return
    if (balance < item.pricePapy) {
      scrollToExchange()
      notify.error(`파피가 ${(item.pricePapy - balance).toLocaleString()} 부족해요. 포인트를 환전해보세요.`)
      return
    }
    const ok = await confirm({
      title: '아이템 구매',
      message: `'${item.name}'을(를) ${item.pricePapy.toLocaleString()} 파피에 구매할까요?`,
    })
    if (!ok) return
    purchaseMutation.mutate(item.id)
  }

  const handleEquipFromShop = (item: ShopItem) => {
    const ownedItem = ownedByItemId.get(item.id)
    if (!ownedItem) return
    equipMutation.mutate({ userItemId: ownedItem.id, equipped: !ownedItem.equipped })
  }

  const handleEquipFromInventory = (item: UserItem) => {
    equipMutation.mutate({ userItemId: item.id, equipped: !item.equipped })
  }

  const previewFrame: AvatarFramePayload | null =
    previewItem?.category === 'AVATAR_FRAME'
      ? (previewItem.payload as AvatarFramePayload)
      : equipped.avatarFrame
  const previewNameColor: NicknameColorPayload | null =
    previewItem?.category === 'NICKNAME_COLOR'
      ? (previewItem.payload as NicknameColorPayload)
      : equipped.nicknameColor
  const previewProfile: ProfileThemePayload | null =
    previewItem?.category === 'PROFILE_THEME'
      ? (previewItem.payload as ProfileThemePayload)
      : equipped.profileTheme
  const meBackground = profileBackground(previewProfile)
  const meNameColor = nicknameColor(previewNameColor, isDark)
  const previewOwned = previewItem ? ownedByItemId.get(previewItem.id) : undefined
  const previewAffordable = previewItem ? balance >= previewItem.pricePapy : false

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <FiShoppingBag size={15} />
          <Title>파피 상점</Title>
        </TitleGroup>
        <BalancePill>
          <span>내 파피</span>
          <strong>{balance.toLocaleString()}</strong>
        </BalancePill>
      </TopBar>

      <SubBar>
        기여로 모은 포인트를 파피로 환전해 아바타 프레임·닉네임 색상·등급 테마를 꾸밀 수 있습니다.
      </SubBar>

      <Content>
        <EarnRow ref={exchangeRef}>
          <EarnCard>
            <CardTitle>포인트 환전</CardTitle>
            <CardHint>
              {wallet
                ? `${wallet.pointsPerPapy} 포인트당 1 파피 · 지금 ${maxExchange.toLocaleString()} 파피까지 (오늘 ${wallet.dailyExchangeRemaining.toLocaleString()} 남음)`
                : '불러오는 중…'}
            </CardHint>
            <InputRow>
              <TextInput
                type="number"
                min={1}
                max={maxExchange || undefined}
                placeholder="환전할 파피"
                value={exchangeInput}
                onChange={(event) => setExchangeInput(event.target.value)}
                disabled={busy || maxExchange <= 0}
              />
              <PrimaryButton
                type="button"
                onClick={handleExchange}
                disabled={busy || maxExchange <= 0}
              >
                환전
              </PrimaryButton>
            </InputRow>
          </EarnCard>

          <EarnCard>
            <CardTitle>프로모 코드</CardTitle>
            <CardHint>받은 코드를 입력해 파피를 받으세요 (계정당 1회).</CardHint>
            <InputRow>
              <TextInput
                type="text"
                placeholder="코드 입력"
                value={promoInput}
                onChange={(event) => setPromoInput(event.target.value)}
                disabled={busy}
              />
              <PrimaryButton type="button" onClick={handlePromo} disabled={busy}>
                교환
              </PrimaryButton>
            </InputRow>
          </EarnCard>
        </EarnRow>

        {wallet && wallet.recent.length > 0 && (
          <RecentCard>
            <CardTitle>최근 거래</CardTitle>
            <LedgerList>
              {wallet.recent.slice(0, 6).map((entry) => (
                <LedgerRow key={entry.id}>
                  <span>{REASON_LABEL[entry.reason] ?? entry.reason}</span>
                  <LedgerAmount $positive={entry.amount >= 0}>
                    {entry.amount >= 0 ? '+' : ''}
                    {entry.amount.toLocaleString()}
                  </LedgerAmount>
                </LedgerRow>
              ))}
            </LedgerList>
          </RecentCard>
        )}

        <SectionTitle>상점</SectionTitle>
        <ShopLayout>
          <MeColumn>
            <MePreviewCard
              $hasCustomBg={!!meBackground}
              style={meBackground ? { background: meBackground } : undefined}
            >
              <MeAvatar
                $hasCustomBg={!!meBackground}
                style={avatarFrameStyle(previewFrame)}
              >
                {(myName.trim().charAt(0) || '나').toUpperCase()}
              </MeAvatar>
              <MeName style={meNameColor ? { color: meNameColor } : undefined}>
                {myName}
              </MeName>
              {previewItem &&
                (previewItem.category === 'GRADE_THEME' ||
                  previewItem.category === 'BADGE_FRAME') && (
                  <MeAccent>
                    <CosmeticPreview
                      category={previewItem.category}
                      payload={previewItem.payload}
                      sampleName={myName}
                    />
                  </MeAccent>
                )}
              <MeCaption $hasCustomBg={!!meBackground}>
                {previewItem
                  ? `미리보기 · ${previewItem.name}`
                  : '상품에 올려보면 내 모습으로 보여줘요'}
              </MeCaption>
              {previewItem &&
                (previewOwned ? (
                  <MeCta
                    type="button"
                    disabled={busy || previewOwned.equipped}
                    onClick={() => handleEquipFromShop(previewItem)}
                  >
                    {previewOwned.equipped ? '장착 중' : '장착하기'}
                  </MeCta>
                ) : previewAffordable ? (
                  <MeCta
                    type="button"
                    disabled={busy}
                    onClick={() => handlePurchase(previewItem)}
                  >
                    {previewItem.pricePapy.toLocaleString()} 파피로 구매
                  </MeCta>
                ) : (
                  <MeCta type="button" onClick={scrollToExchange}>
                    {(previewItem.pricePapy - balance).toLocaleString()} 파피 부족 · 환전하기
                  </MeCta>
                ))}
            </MePreviewCard>
          </MeColumn>

          <div>
            <FilterRow>
              {CATEGORY_FILTERS.map((filter) => (
                <FilterChip
                  key={filter.key}
                  type="button"
                  $active={categoryFilter === filter.key}
                  onClick={() => setCategoryFilter(filter.key)}
                >
                  {filter.label}
                </FilterChip>
              ))}
            </FilterRow>

            {shopItems && shopItems.length > 0 ? (
              <ShopGrid>
                {shopItems.map((item) => {
                  const owned = ownedByItemId.get(item.id)
                  const rarity = rarityOf(item.pricePapy)
                  const affordable = balance >= item.pricePapy
                  return (
                    <ItemCard
                      key={item.id}
                      $active={previewItem?.id === item.id}
                      $equipped={!!owned?.equipped}
                      onMouseEnter={() => setPreviewItem(item)}
                      onClick={() => setPreviewItem(item)}
                    >
                      <RarityRibbon style={{ color: rarity.color, borderColor: rarity.color }}>
                        {rarity.label}
                      </RarityRibbon>
                      <ItemThumb>
                        <CosmeticPreview
                          category={item.category}
                          payload={item.payload}
                          sampleName={myName}
                        />
                      </ItemThumb>
                      <ItemBody>
                        <ItemCategoryTag>
                          {CATEGORY_LABEL[item.category] ?? item.category}
                        </ItemCategoryTag>
                        <ItemName>{item.name}</ItemName>
                        <ItemFooter>
                          <ItemPrice>{item.pricePapy.toLocaleString()} 파피</ItemPrice>
                          {owned ? (
                            <OwnedTag>{owned.equipped ? '장착 중' : '보유'}</OwnedTag>
                          ) : affordable ? (
                            <BuyButton
                              type="button"
                              disabled={busy}
                              onClick={(event) => {
                                event.stopPropagation()
                                handlePurchase(item)
                              }}
                            >
                              구매
                            </BuyButton>
                          ) : (
                            <ShortFall
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                scrollToExchange()
                              }}
                            >
                              {(item.pricePapy - balance).toLocaleString()} 부족
                            </ShortFall>
                          )}
                        </ItemFooter>
                      </ItemBody>
                    </ItemCard>
                  )
                })}
              </ShopGrid>
            ) : (
              <EmptyState>판매 중인 상품이 없습니다.</EmptyState>
            )}
          </div>
        </ShopLayout>

        <SectionTitle>내 보관함</SectionTitle>
        {inventory && inventory.length > 0 ? (
          <InventoryGrid>
            {inventory.map((item) => (
              <InventoryRow key={item.id} $equipped={item.equipped}>
                <InvThumb>
                  <CosmeticPreview
                    category={item.category}
                    payload={item.payload}
                    sampleName={myName}
                    size={42}
                  />
                </InvThumb>
                <InvBody>
                  <ItemCategoryTag>
                    {CATEGORY_LABEL[item.category] ?? item.category}
                  </ItemCategoryTag>
                  <InventoryName>{item.name}</InventoryName>
                </InvBody>
                <EquipButton
                  type="button"
                  $equipped={item.equipped}
                  onClick={() => handleEquipFromInventory(item)}
                  disabled={busy}
                >
                  {item.equipped ? '해제' : '장착'}
                </EquipButton>
              </InventoryRow>
            ))}
          </InventoryGrid>
        ) : (
          <EmptyState>
            아직 보유한 아이템이 없습니다. 상점에서 코스메틱을 구매해보세요.
          </EmptyState>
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

const BalancePill = styled.div`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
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

const EarnRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`

const EarnCard = styled.div`
  border-radius: 6px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const RecentCard = styled(EarnCard)``

const CardTitle = styled.h2`
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CardHint = styled.p`
  margin: 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const InputRow = styled.div`
  display: flex;
  gap: 8px;
`

const TextInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13px;

  &:focus {
    outline: none;
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e8e8e8' : '#171717'};
  }
  &:disabled {
    opacity: 0.5;
  }
`

const PrimaryButton = styled.button`
  height: 32px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-weight: 600;
  font-size: 12.5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`

const LedgerList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`

const LedgerRow = styled.div`
  ${DIGIT_DISPLAY}
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 3px 0;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#efefef')};

  &:last-child {
    border-bottom: none;
  }
`

const LedgerAmount = styled.span<{ $positive: boolean }>`
  font-weight: 700;
  color: ${({ $positive, theme }) =>
    $positive ? theme.colors.success : theme.colors.error};
`

const SectionTitle = styled.h2`
  margin: 6px 0 0;
  padding-top: 14px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  font-size: 14px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ShopLayout = styled.div`
  display: grid;
  grid-template-columns: 256px 1fr;
  gap: 16px;
  align-items: start;

  @media (max-width: 820px) {
    grid-template-columns: 1fr;
  }
`

const MeColumn = styled.div`
  position: relative;
`

const MePreviewCard = styled.div<{ $hasCustomBg?: boolean }>`
  position: sticky;
  top: 56px;
  max-height: calc(100vh - 72px);
  overflow-y: auto;
  border-radius: 6px;
  padding: 20px 16px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2a2a2a' : '#e5e5e5')};
  color: ${({ theme, $hasCustomBg }) =>
    $hasCustomBg ? '#ffffff' : theme.colors.text.primary};
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;

  @media (max-width: 820px) {
    position: static;
    max-height: none;
    overflow: visible;
  }
`

const MeAvatar = styled.div<{ $hasCustomBg?: boolean }>`
  width: 68px;
  height: 68px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 800;
  color: ${({ theme, $hasCustomBg }) =>
    $hasCustomBg ? '#ffffff' : theme.mode === 'dark' ? '#141414' : '#ffffff'};
  background: ${({ theme, $hasCustomBg }) =>
    $hasCustomBg
      ? 'rgba(255, 255, 255, 0.22)'
      : theme.mode === 'dark'
        ? '#f0f0f0'
        : '#171717'};
`

const MeName = styled.div`
  font-size: 16px;
  font-weight: 800;
`

const MeAccent = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
`

const MeCaption = styled.div<{ $hasCustomBg?: boolean }>`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme, $hasCustomBg }) =>
    $hasCustomBg ? 'rgba(255, 255, 255, 0.85)' : theme.colors.text.secondary};
  min-height: 16px;
`

const MeCta = styled.button`
  margin-top: 4px;
  height: 30px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#141414' : '#ffffff')};
  font-weight: 600;
  font-size: 12.5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`

const FilterRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
`

const FilterChip = styled.button<{ $active: boolean }>`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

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

const ShopGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
`

const ItemCard = styled.div<{ $active: boolean; $equipped: boolean }>`
  position: relative;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border: 1px solid
    ${({ $active, $equipped, theme }) =>
      $equipped
        ? theme.colors.success
        : $active
          ? theme.mode === 'dark'
            ? '#f0f0f0'
            : '#171717'
          : theme.mode === 'dark'
            ? '#262626'
            : '#e5e5e5'};
  transition: border-color 0.15s ease;

  &:hover {
    border-color: ${({ $active, $equipped, theme }) =>
      $equipped
        ? theme.colors.success
        : $active
          ? theme.mode === 'dark'
            ? '#f0f0f0'
            : '#171717'
          : theme.mode === 'dark'
            ? '#3d3d3d'
            : '#cfcfcf'};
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

const ItemThumb = styled.div`
  height: 104px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#161616' : '#fafafa')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f0f0f0')};
`

const ItemBody = styled.div`
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
`

const ItemCategoryTag = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const ItemName = styled.div`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const ItemFooter = styled.div`
  margin-top: auto;
  padding-top: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const ItemPrice = styled.span`
  ${DIGIT_DISPLAY}
  font-size: 12.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const BuyButton = styled.button`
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

const InventoryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
`

const InventoryRow = styled.div<{ $equipped: boolean }>`
  border-radius: 6px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#fcfcfc')};
  border: 1px solid
    ${({ $equipped, theme }) =>
      $equipped
        ? theme.colors.success
        : theme.mode === 'dark'
          ? '#262626'
          : '#e5e5e5'};
`

const InvThumb = styled.div`
  width: 48px;
  height: 48px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#161616' : '#f4f4f4')};
  flex-shrink: 0;
`

const InvBody = styled.div`
  flex: 1;
  min-width: 0;
`

const InventoryName = styled.div`
  font-size: 13.5px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EquipButton = styled.button<{ $equipped: boolean }>`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;

  ${({ $equipped, theme }) =>
    $equipped
      ? css`
          background: transparent;
          color: ${theme.colors.text.secondary};
          border: 1px solid ${theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0'};
        `
      : css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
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
