import React, { useState } from 'react'
import { View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import {
  countriesApi,
  historicalCountriesApi,
  nationRecordsApi,
  qk,
} from '@/src/shared/api/endpoints'
import type {
  NationScope,
  TradeItem,
  TradeItemDraft,
  TradeRecord,
} from '@/src/shared/api/nation-records.types'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, DashedSlot, LineField, TextAddButton } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'
import { CountryMark } from '@/src/widgets/event-detail/participant-rows'
import { NationPicker, type PickedNation } from '@/src/widgets/event-form/nation-picker'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { numberProblem, readNumber } from './figure-sheets'
import { joinDots, moneyText } from './nation.lib'
import { BarRow, PartTitle, partStyle } from './peek-more'

type Direction = TradeItem['direction']

const GROUPS: { direction: Direction; isPartner: boolean; label: string }[] = [
  { direction: 'EXPORT', isPartner: false, label: '판 물건' },
  { direction: 'EXPORT', isPartner: true, label: '어디에 팔았나' },
  { direction: 'IMPORT', isPartner: false, label: '산 물건' },
  { direction: 'IMPORT', isPartner: true, label: '어디서 샀나' },
]

const nameOf = (item: TradeItem) =>
  (item.grain === 'PARTNER' ? item.partnerName : null) ?? item.name ?? '이름 모를 물건'

/** 무엇을 누구와 사고팔았는지 막대로 견준다 */
export function TradeGoods({
  trade,
  onWrite,
}: {
  trade: TradeRecord
  /** 새로 적거나(null) 고친다 */
  onWrite: (item: TradeItem | null) => void
}) {
  const items = trade.items ?? []
  if (items.length === 0)
    return (
      <DashedSlot
        icon="cube-outline"
        label="사고판 물건 적기"
        hint="무엇을 어느 나라와 주고받았는지"
        onPress={() => onWrite(null)}
      />
    )
  const largest = Math.max(...items.map((item) => item.sharePct ?? 0))
  return (
    <>
      {GROUPS.map(({ direction, isPartner, label }) => {
        const rows = items
          .filter(
            (item) =>
              item.direction === direction && (item.grain === 'PARTNER') === isPartner,
          )
          .sort((left, right) => (right.sharePct ?? -1) - (left.sharePct ?? -1))
        return rows.length > 0 ? (
          <View key={label} style={partStyle}>
            <PartTitle>{label}</PartTitle>
            {rows.map((item) => (
              <BarRow
                key={item.id}
                name={nameOf(item)}
                note={item.grain === 'PARTNER' ? null : item.partnerName}
                value={joinDots(
                  item.valueNormalized
                    ? moneyText(item.valueNormalized, trade.currencyCode)
                    : null,
                  item.sharePct == null ? null : `${item.sharePct}%`,
                )}
                ratio={item.sharePct && largest ? item.sharePct / largest : 0}
                onPress={() => onWrite(item)}
              />
            ))}
          </View>
        ) : null
      })}
      <TextAddButton label="물건이나 나라 더 적기" onPress={() => onWrite(null)} />
    </>
  )
}

/** 그해에 사고판 물건 하나, 또는 상대한 나라 하나 */
export function TradeItemSheet({
  scope,
  trade,
  saved,
  onClose,
}: {
  scope: NationScope
  trade: TradeRecord
  saved: TradeItem | null
  onClose: () => void
}) {
  const [direction, setDirection] = useState<Direction>(saved?.direction ?? 'EXPORT')
  const [goods, setGoods] = useState<{ id: string | null; name: string } | null>(null)
  const [partner, setPartner] = useState<PickedNation | null>(null)
  const [firstShare] = useState(() => (saved?.sharePct == null ? '' : String(saved.sharePct)))
  const [share, setShare] = useState(firstShare)
  const [picking, setPicking] = useState<'goods' | 'partner' | null>(null)
  const isNew = !saved
  const goodsQuery = useQuery({
    queryKey: qk.tradeGoods,
    queryFn: () => nationRecordsApi.tradeGoods(),
    enabled: isNew,
  })
  const countriesQuery = useQuery({
    queryKey: qk.countries.list(),
    queryFn: () => countriesApi.getAll(),
    enabled: isNew,
  })
  const oldCountriesQuery = useQuery({
    queryKey: qk.historicalCountries.list(),
    queryFn: () => historicalCountriesApi.getAll(),
    enabled: isNew,
  })

  const isTaken =
    isNew &&
    Boolean(goods ?? partner) &&
    (trade.items ?? []).some(
      (item) =>
        item.direction === direction &&
        (goods ? item.grain !== 'PARTNER' && item.name === goods.name : item.grain === 'PARTNER') &&
        (item.partnerCountryId ?? item.partnerHistoricalCountryId ?? null) ===
          (partner?.id ?? null),
    )
  const draft = (): TradeItemDraft => ({
    direction,
    grain: goods ? (partner ? 'PARTNER_COMMODITY' : 'COMMODITY') : 'PARTNER',
    commodityId: goods?.id ?? null,
    name: goods?.name ?? partner!.name,
    partnerCountryId: partner && !partner.isHistorical ? partner.id : null,
    partnerHistoricalCountryId: partner?.isHistorical ? partner.id : null,
    sharePct: readNumber(share),
  })

  return (
    <RecordSheet
      title={saved ? '비율 고치기' : '사고판 것 적기'}
      savedName={saved ? nameOf(saved) : null}
      incomplete={isNew && !goods && !partner}
      problem={
        isTaken
          ? '이미 적혀 있어요. 그 줄을 눌러 고쳐 주세요.'
          : numberProblem('차지한 비율', share, { max: 100 })
      }
      onSave={() =>
        nationRecordsApi.changeTradeItems(scope, trade.id, (items) =>
          saved
            ? items.map((item) =>
                item.id === saved.id ? { ...item, sharePct: readNumber(share) } : item,
              )
            : [...items, draft()],
          saved?.id,
        )
      }
      onRemove={() =>
        nationRecordsApi.changeTradeItems(
          scope,
          trade.id,
          (items) => items.filter((item) => item.id !== saved?.id),
          saved?.id,
        )
      }
      onClose={onClose}
    >
      {saved ? (
        <SheetSubject
          mark={<RowIcon name={saved.grain === 'PARTNER' ? 'flag-outline' : 'cube-outline'} />}
          title={nameOf(saved)}
          detail={joinDots(
            `${trade.year}년`,
            saved.direction === 'EXPORT' ? '판 것' : '산 것',
            saved.grain === 'PARTNER' ? null : saved.partnerName,
          )}
        />
      ) : (
        <>
          <SheetGroup label="팔았나요, 샀나요">
            <ChoiceChip
              label="팔았어요"
              selected={direction === 'EXPORT'}
              onPress={() => setDirection('EXPORT')}
            />
            <ChoiceChip
              label="샀어요"
              selected={direction === 'IMPORT'}
              onPress={() => setDirection('IMPORT')}
            />
          </SheetGroup>
          {goods ? (
            <PickRow
              mark={<RowIcon name="cube-outline" />}
              label="물건"
              value={goods.name}
              onPress={() => setPicking('goods')}
            />
          ) : (
            <DashedSlot
              icon="cube-outline"
              label="어떤 물건인가요"
              hint="나라만 적으려면 비워 두세요"
              onPress={() => setPicking('goods')}
            />
          )}
          {partner ? (
            <PickRow
              mark={<CountryMark country={{ name: partner.name, emoji: partner.emoji ?? null }} size={44} />}
              label="상대한 나라"
              value={partner.name}
              onPress={() => setPicking('partner')}
            />
          ) : (
            <DashedSlot
              icon="flag-outline"
              label="어느 나라와 주고받았나요"
              hint="모르면 비워 두세요"
              onPress={() => setPicking('partner')}
            />
          )}
        </>
      )}
      <LineField
        first
        label={`${direction === 'EXPORT' ? '판 것' : '산 것'} 가운데 차지한 비율(%)`}
        value={share}
        onChangeText={setShare}
        keyboardType="decimal-pad"
        placeholder="예: 12.5"
      />
      <EntityPickerModal
        visible={picking === 'goods'}
        title="어떤 물건인가요?"
        placeholder="물건 이름으로 찾기"
        selectedId={goods?.id}
        options={(goodsQuery.data ?? []).map((item) => ({
          id: item.id,
          label: item.name,
          subtitle: joinDots(item.categoryName, item.enName),
          emoji: item.categoryEmoji,
        }))}
        onCreate={(name) => setGoods({ id: null, name })}
        onSelect={(option) => setGoods(option && { id: option.id, name: option.label })}
        onClose={() => setPicking(null)}
      />
      <NationPicker
        single
        visible={picking === 'partner'}
        title="어느 나라와 주고받았나요?"
        modernCountries={(countriesQuery.data ?? []).filter(
          (country) => country.id !== scope.id,
        )}
        historicalCountries={(oldCountriesQuery.data ?? []).filter(
          (country) => country.id !== scope.id,
        )}
        pickedUids={
          new Set(partner ? [`${partner.isHistorical ? 'hc' : 'c'}-${partner.id}`] : [])
        }
        eventYear={trade.signedYear}
        startScope={scope.isHistorical ? undefined : 'modern'}
        onToggle={(nation) =>
          setPartner((previous) => (previous?.id === nation.id ? null : nation))
        }
        onClose={() => setPicking(null)}
      />
    </RecordSheet>
  )
}
