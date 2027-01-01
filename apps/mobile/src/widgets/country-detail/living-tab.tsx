import React, { useState } from 'react'
import { Text } from 'react-native'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  GroundItem,
  NationOrganization,
  NationScope,
  RegionHolding,
  TradeItem,
} from '@/src/shared/api/nation-records.types'
import { nav } from '@/src/shared/lib/nav'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { EmptyState, ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import { getTerritoryMethodLabel } from '@/src/widgets/event-detail/outcome.lib'
import {
  byMaturity,
  countText,
  dateText,
  GROUND_TYPES,
  HOLDING_KINDS,
  isoParts,
  joinDots,
  maturityLabel,
  moneyText,
  ORGANIZATION_TYPES,
  sortByDate,
  spanText,
} from './nation.lib'
import { eraNation, NationSection } from './nation-rows'
import { FactLines, type Peek, RecordPeek } from './record-peek'
import { summarizeLists, useNationList } from './use-nation-list'

const signedParts = (year: number | null) =>
  year === null
    ? null
    : { era: year < 0 ? ('BC' as const) : ('AD' as const), year: Math.abs(year) }

const latest = <Item extends { year: number }>(items: readonly Item[]) =>
  items.reduce<Item | null>(
    (best, item) => (!best || item.year > best.year ? item : best),
    null,
  )

const percent = (value?: number | null) => (value == null ? null : `${value}%`)

const groundMeta = (item: GroundItem) =>
  joinDots(
    GROUND_TYPES[item.type],
    item.heightM ? `높이 ${item.heightM.toLocaleString()}m` : null,
    item.lengthKm ? `길이 ${item.lengthKm.toLocaleString()}km` : null,
    item.areaSqKm ? `넓이 ${item.areaSqKm.toLocaleString()}km²` : null,
    item.capacity,
    item.openedYear ? `${item.openedYear}년에 엶` : null,
  )

const tradeLines = (items: readonly TradeItem[], direction: TradeItem['direction']) =>
  items
    .filter((item) => item.direction === direction)
    .map((item) =>
      joinDots(
        item.name,
        item.partnerName,
        item.sharePct == null ? null : `${item.sharePct}%`,
      ),
    )
    .join('\n')

/** 같은 땅을 이어 다스린 기록은 한 줄로 모은다 */
function groupHoldings(holdings: readonly RegionHolding[]) {
  const groups = new Map<string, RegionHolding[]>()
  for (const holding of holdings) {
    groups.set(holding.placeId, [...(groups.get(holding.placeId) ?? []), holding])
  }
  return [...groups.values()].map((rows) => {
    const sorted = [...rows].sort(
      (left, right) => (left.startYear ?? Infinity) - (right.startYear ?? Infinity),
    )
    const startYear = sorted[0].startYear
    const isOpen = rows.some((row) => row.endYear === null)
    return {
      rows: sorted,
      name: sorted[0].placeName,
      start: signedParts(startYear),
      end: isOpen ? null : signedParts(Math.max(...rows.map((row) => row.endYear!))),
      kinds: [...new Set(sorted.map((row) => HOLDING_KINDS[row.kind]))]
        .filter(Boolean)
        .join(', '),
    }
  })
}

/** 땅과 살림살이 — 다스린 땅·지형·시설과 인구·교역·기업 */
export function LivingTab({ scope, nationName }: { scope: NationScope; nationName: string }) {
  const { colors } = useTheme()
  const [peek, setPeek] = useState<Peek | null>(null)
  const isModern = !scope.isHistorical

  const changes = useNationList(scope.id, 'territory', () =>
    nationRecordsApi.territoryChanges(scope),
  )
  const organizations = useNationList(scope.id, 'organizations', () =>
    nationRecordsApi.organizations(scope),
  )
  const trades = useNationList(scope.id, 'trades', () => nationRecordsApi.trades(scope))
  const holdings = useNationList(
    scope.id,
    'holdings',
    () => nationRecordsApi.holdings(scope.id),
    !isModern,
  )
  // 아래는 오늘날 나라에만 있는 기록
  const divisions = useNationList(
    scope.id,
    'divisions',
    () => nationRecordsApi.divisions(scope.id),
    isModern,
  )
  const cities = useNationList(
    scope.id,
    'cities',
    () => nationRecordsApi.cities(scope.id),
    isModern,
  )
  const nature = useNationList(
    scope.id,
    'nature',
    () => nationRecordsApi.nature(scope.id),
    isModern,
  )
  const facilities = useNationList(
    scope.id,
    'facilities',
    () => nationRecordsApi.facilities(scope.id),
    isModern,
  )
  const bonds = useNationList(
    scope.id,
    'bonds',
    () => nationRecordsApi.bonds(scope.id),
    isModern,
  )
  const demographics = useNationList(
    scope.id,
    'demographics',
    () => nationRecordsApi.demographics(scope.id),
    isModern,
  )
  const lists = [
    changes,
    organizations,
    trades,
    holdings,
    divisions,
    cities,
    nature,
    facilities,
    bonds,
    demographics,
  ]
  const state = summarizeLists(lists)
  if (state.isLoading) return <LoadingState label="지도와 장부를 펼치고 있어요" />

  const people = latest(demographics.items.filter((row) => row.population))
  const firstPeople = demographics.items
    .filter((row) => row.population)
    .reduce<(typeof demographics.items)[number] | null>(
      (best, row) => (!best || row.year < best.year ? row : best),
      null,
    )
  const bondYear = latest(bonds.items)?.year
  const bondRows = bonds.items
    .filter((bond) => bond.year === bondYear && bond.yieldRate !== null)
    .sort(byMaturity)
  const isBlank = !state.isError && lists.every((list) => list.items.length === 0)

  const organizationPeek = (organization: NationOrganization): Peek => ({
    title: organization.name,
    facts: [
      { label: '원어 이름', value: organization.localName },
      { label: '갈래', value: ORGANIZATION_TYPES[organization.type] },
      {
        label: '언제',
        value: spanText(
          isoParts(organization.foundedDate),
          isoParts(organization.dissolvedDate),
        ),
      },
      { label: '나라', value: eraNation(organization, isModern) },
    ],
    stories: [{ title: '이야기', content: organization.description }],
  })

  return (
    <>
      {state.isError ? <ErrorState error={state.error} onRetry={state.retry} /> : null}
      {isBlank ? (
        <EmptyState
          title="아직 땅과 살림 기록이 없어요"
          description={`${nationName}의 땅이 오간 일은 사건의 ‘결과’에서 적으면 여기에도 모여요.`}
        />
      ) : null}

      {people ? (
        <DetailSection icon="people-outline" title="인구">
          <FactLines
            facts={[
              { label: `${people.year}년`, value: `${countText(Number(people.population))}명` },
              {
                label: firstPeople ? `${firstPeople.year}년` : '',
                value:
                  firstPeople && firstPeople.year !== people.year
                    ? `${countText(Number(firstPeople.population))}명`
                    : null,
              },
              {
                label: '기대수명',
                value: people.lifeExpectancy ? `${people.lifeExpectancy}세` : null,
              },
              {
                label: '출산율',
                value: people.fertilityRate ? `한 사람이 ${people.fertilityRate}명` : null,
              },
              { label: '도시에 삶', value: percent(people.urbanizationRate) },
              { label: '14세까지', value: percent(people.populationAge0To14) },
              { label: '65세부터', value: percent(people.populationAge65Plus) },
            ]}
          />
        </DetailSection>
      ) : null}

      <NationSection
        icon="map-outline"
        title="다스린 땅"
        rows={sortByDate(groupHoldings(holdings.items), (group) => group.start, false).map(
          (group) => ({
            key: group.rows[0].placeId,
            title: group.name,
            meta: joinDots(spanText(group.start, group.end), group.kinds),
            onPress: () =>
              setPeek({
                title: group.name,
                facts: [],
                links: group.rows.map((row) => ({
                  key: row.id,
                  icon: row.eventId ? 'book-outline' : 'time-outline',
                  title: joinDots(
                    spanText(signedParts(row.startYear), signedParts(row.endYear)),
                    HOLDING_KINDS[row.kind],
                  ),
                  meta: row.note ?? '',
                  onPress: row.eventId ? () => nav.toEventDetail(row.eventId!) : undefined,
                })),
              }),
          }),
        )}
      />
      <NationSection
        icon="swap-horizontal-outline"
        title="오간 땅"
        rows={sortByDate(
          changes.items,
          (change) =>
            change.effectiveYear
              ? { era: change.effectiveEra, year: change.effectiveYear }
              : { era: change.event.startEra, year: change.event.startYear },
          isModern,
        ).map((change) => ({
          key: change.id,
          title: change.regionName,
          meta: joinDots(
            change.direction === 'gained'
              ? `${change.from.name ?? '어딘가'}에서 얻음`
              : `${change.to.name ?? '어딘가'}에 내줌`,
            getTerritoryMethodLabel(change.method),
          ),
          detail: change.event.title,
          onPress: () => nav.toEventDetail(change.event.id),
        }))}
      />
      <NationSection
        icon="grid-outline"
        title="지방"
        rows={divisions.items.map((division) => ({
          key: division.id,
          title: division.name,
          meta: joinDots(
            division.localName,
            division.children?.length ? `안에 ${division.children.length}곳` : null,
          ),
          detail: division.children?.map((child) => child.name).join(', '),
        }))}
      />
      <NationSection
        icon="business-outline"
        title="도시"
        rows={cities.items.map((city) => ({
          key: city.id,
          title: city.name,
          meta: city.population ? `${countText(Number(city.population))}명` : null,
        }))}
      />
      <NationSection
        icon="leaf-outline"
        title="산과 강"
        rows={nature.items.map((item) => ({
          key: item.id,
          title: item.name,
          meta: groundMeta(item),
          detail: item.region,
        }))}
      />
      <NationSection
        icon="train-outline"
        title="길과 항구"
        rows={facilities.items.map((item) => ({
          key: item.id,
          title: item.name,
          meta: groundMeta(item),
          detail: item.region,
        }))}
      />
      <NationSection
        icon="cube-outline"
        title="사고판 것"
        rows={sortByDate(
          trades.items,
          (trade) => ({ era: trade.era, year: trade.year }),
          isModern,
        ).map((trade) => ({
          key: trade.id,
          title: dateText({ era: trade.era, year: trade.year }) ?? '',
          meta: joinDots(
            trade.exportValueNormalized
              ? `수출 ${moneyText(trade.exportValueNormalized, trade.currencyCode)}`
              : null,
            trade.importValueNormalized
              ? `수입 ${moneyText(trade.importValueNormalized, trade.currencyCode)}`
              : null,
            trade.items?.length ? `물건 ${trade.items.length}가지` : null,
          ),
          detail: trade.note,
          onPress: () =>
            setPeek({
              title: `${dateText({ era: trade.era, year: trade.year })}에 사고판 것`,
              facts: [
                {
                  label: '수출',
                  value: trade.exportValueNormalized
                    ? moneyText(trade.exportValueNormalized, trade.currencyCode)
                    : null,
                },
                {
                  label: '수입',
                  value: trade.importValueNormalized
                    ? moneyText(trade.importValueNormalized, trade.currencyCode)
                    : null,
                },
                { label: '판 것', value: tradeLines(trade.items ?? [], 'EXPORT') },
                { label: '산 것', value: tradeLines(trade.items ?? [], 'IMPORT') },
                { label: '출처', value: trade.sourceName },
              ],
              stories: [{ title: '덧붙임', content: trade.note }],
            }),
        }))}
      />
      {bondRows.length > 0 ? (
        <DetailSection icon="trending-up-outline" title={`국채 금리 ${bondYear}년`}>
          <FactLines
            facts={bondRows.map((bond) => ({
              label: maturityLabel(bond.maturity),
              value: `${bond.yieldRate}%`,
            }))}
          />
          {bondRows[0].source ? (
            <Text style={[Typography.caption, { color: colors.text.muted }]}>
              {keepWords(bondRows[0].source)}
            </Text>
          ) : null}
        </DetailSection>
      ) : null}
      <NationSection
        icon="briefcase-outline"
        title="기업과 단체"
        rows={sortByDate(
          organizations.items,
          (organization) => isoParts(organization.foundedDate),
          isModern,
        ).map((organization) => ({
          key: organization.id,
          title: organization.name,
          meta: joinDots(
            ORGANIZATION_TYPES[organization.type],
            spanText(
              isoParts(organization.foundedDate),
              isoParts(organization.dissolvedDate),
            ),
          ),
          detail: joinDots(organization.localName, eraNation(organization, isModern)),
          onPress: () => setPeek(organizationPeek(organization)),
        }))}
      />
      {peek ? <RecordPeek peek={peek} onClose={() => setPeek(null)} /> : null}
    </>
  )
}
