import React, { useState } from 'react'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  BondYield,
  CompanyHistory,
  DemographicRow,
  GroundItem,
  NationCompany,
  NationDivision,
  NationOrganization,
  NationScope,
  RegionHolding,
  TradeItem,
  TradeRecord,
} from '@/src/shared/api/nation-records.types'
import { nav } from '@/src/shared/lib/nav'
import { type AddTile, AddTiles } from '@/src/shared/ui/add-tiles'
import { RowIcon } from '@/src/shared/ui/list-row'
import { EmptyState, ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import { getTerritoryMethodLabel } from '@/src/widgets/event-detail/outcome.lib'
import { AgeBandsSheet } from './age-bands-sheet'
import { CompanyHistorySheet, CompanyOriginSheet } from './company-sheets'
import { DivisionInside, divisionSpan, DivisionSheet } from './division-sheet'
import { BondSheet, PopulationSheet, TradeSheet } from './figure-sheets'
import {
  COMPANY_HISTORY_TYPES,
  countText,
  dateText,
  GROUND_TYPES,
  HOLDING_KINDS,
  isoParts,
  joinDots,
  moneyText,
  ORGANIZATION_TYPES,
  sortByDate,
  spanText,
} from './nation.lib'
import { type GroundKind, groundIcon, GroundSheet } from './ground-sheet'
import { eraNation, NationSection } from './nation-rows'
import type { NationPerson } from './person-finder'
import { NationRecordSheet } from './nation-record-sheet'
import { type NationRecordDraft, organizationDraft } from './nation-records'
import { CompanyStory, historyDate } from './peek-more'
import { BondSection, PopulationSection } from './population-section'
import { type Peek, RecordPeek } from './record-peek'
import { TradeGoods, TradeItemSheet } from './trade-goods'
import { summarizeLists, useNationList } from './use-nation-list'

const signedParts = (year: number | null) =>
  year === null
    ? null
    : { era: year < 0 ? ('BC' as const) : ('AD' as const), year: Math.abs(year) }

const groundMeta = (item: GroundItem) =>
  joinDots(
    GROUND_TYPES[item.type],
    item.heightM ? `높이 ${item.heightM.toLocaleString()}m` : null,
    item.lengthKm ? `길이 ${item.lengthKm.toLocaleString()}km` : null,
    item.areaSqKm ? `넓이 ${item.areaSqKm.toLocaleString()}km²` : null,
    item.capacity,
    item.openedYear ? `${item.openedYear}년에 엶` : null,
  )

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
export function LivingTab({
  scope,
  nationName,
  persons,
}: {
  scope: NationScope
  nationName: string
  persons: readonly NationPerson[]
}) {
  const [peek, setPeek] = useState<Peek | null>(null)
  const [editing, setEditing] = useState<{
    kind: 'organization' | 'company'
    saved: NationRecordDraft | null
  } | null>(null)
  const [figure, setFigure] = useState<
    | { what: 'people'; saved: DemographicRow | null }
    | { what: 'ages'; saved: DemographicRow }
    | { what: 'bond'; saved: BondYield | null }
    | { what: 'trade'; saved: TradeRecord | null }
    | null
  >(null)
  const [ground, setGround] = useState<{
    kind: GroundKind
    saved: GroundItem | null
  } | null>(null)
  const [goods, setGoods] = useState<{ trade: TradeRecord; saved: TradeItem | null } | null>(
    null,
  )
  const [division, setDivision] = useState<{
    parent: NationDivision | null
    saved: NationDivision | null
  } | null>(null)
  const [origin, setOrigin] = useState<NationCompany | null>(null)
  const [history, setHistory] = useState<{
    companyId: string
    saved: CompanyHistory | null
  } | null>(null)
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
  const divisions = useNationList(scope.id, 'divisions', () =>
    nationRecordsApi.divisions(scope),
  )
  // 아래는 오늘날 나라에만 있는 기록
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
  const ethnicities = useNationList(scope.id, 'ethnicities', () =>
    nationRecordsApi.ethnicities(scope),
  )
  // 기업의 자세한 내용은 단체 기록과 따로 담겨 있다
  const companies = useNationList('every-nation', 'companies', () =>
    nationRecordsApi.companies(),
  )
  const lists = [
    ethnicities,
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
  const state = summarizeLists([...lists, companies])
  if (state.isLoading) return <LoadingState label="지도와 장부를 펼치고 있어요" />

  const isBlank = !state.isError && lists.every((list) => list.items.length === 0)

  const edit =
    (kind: 'organization' | 'company', saved: NationRecordDraft | null) => () =>
      setEditing({ kind, saved })
  const closeFigure = () => setFigure(null)
  const historyPeek = (companyId: string, saved: CompanyHistory): Peek => ({
    title: saved.title,
    facts: [
      { label: '언제', value: historyDate(saved) },
      {
        label: '갈래',
        value: saved.type !== 'GENERAL' && COMPANY_HISTORY_TYPES[saved.type],
      },
    ],
    stories: [
      { title: '이야기', content: saved.content },
      { title: '덧붙임', content: saved.note },
    ],
    onEdit: () => setHistory({ companyId, saved }),
  })
  const companyMore = (organizationId: string): Peek['more'] => {
    const company = companies.items.find((item) => item.organizationId === organizationId)
    return company
      ? (leave) => (
          <CompanyStory
            companyId={company.id}
            leave={leave}
            onOrigin={setOrigin}
            onHistory={(saved) =>
              saved
                ? setPeek(historyPeek(company.id, saved))
                : setHistory({ companyId: company.id, saved })
            }
          />
        )
      : undefined
  }
  // 기업은 단체 번호가 아니라 기업 번호로 고친다
  const companyEdit = (organization: NationOrganization) => {
    const company = companies.items.find((item) => item.organizationId === organization.id)
    return company
      ? edit('company', { ...organizationDraft(organization), id: company.id })
      : undefined
  }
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
    ...(organization.type === 'COMPANY'
      ? { more: companyMore(organization.id), onEdit: companyEdit(organization) }
      : { onEdit: edit('organization', organizationDraft(organization)) }),
  })
  const divisionPeek = (place: NationDivision): Peek => ({
    title: place.name,
    facts: [
      { label: '원어 이름', value: place.localName },
      { label: '언제', value: divisionSpan(place) },
    ],
    stories: [{ title: '이름의 뜻', content: place.nameMeaning }],
    more: (leave) => (
      <DivisionInside
        division={place}
        leave={leave}
        onOpen={(child) => setPeek(divisionPeek(child))}
        onAdd={() => setDivision({ parent: place, saved: null })}
      />
    ),
    onEdit: () => setDivision({ parent: null, saved: place }),
  })
  const groundRow = (kind: GroundKind, item: GroundItem) => ({
    key: item.id,
    title: item.name,
    meta: groundMeta(item),
    detail: item.region,
    leading: (
      <RowIcon
        name={groundIcon(item.type, kind === 'nature' ? 'leaf-outline' : 'train-outline')}
      />
    ),
    onPress: () =>
      setPeek({
        title: item.name,
        facts: [
          { label: '원어 이름', value: item.localName },
          { label: '갈래', value: GROUND_TYPES[item.type] },
          { label: '어디', value: item.region },
          { label: '높이', value: item.heightM && `${item.heightM.toLocaleString()}m` },
          { label: '길이', value: item.lengthKm && `${item.lengthKm.toLocaleString()}km` },
          { label: '넓이', value: item.areaSqKm && `${item.areaSqKm.toLocaleString()}km²` },
          { label: '얼마나 오가나', value: item.capacity },
          { label: '연 해', value: item.openedYear && `${item.openedYear}년` },
        ].map((fact) => ({ ...fact, value: fact.value || null })),
        onEdit: () => setGround({ kind, saved: item }),
      }),
  })
  const sortedOrganizations = sortByDate(
    organizations.items,
    (organization) => isoParts(organization.foundedDate),
    isModern,
  )
  const organizationRow = (organization: NationOrganization) => ({
    key: organization.id,
    title: organization.name,
    meta: joinDots(
      organization.type === 'COMPANY' ? null : ORGANIZATION_TYPES[organization.type],
      spanText(isoParts(organization.foundedDate), isoParts(organization.dissolvedDate)),
    ),
    detail: joinDots(organization.localName, eraNation(organization, isModern)),
    onPress: () => setPeek(organizationPeek(organization)),
  })
  const companyRows = sortedOrganizations
    .filter((organization) => organization.type === 'COMPANY')
    .map(organizationRow)
  const groupRows = sortedOrganizations
    .filter((organization) => organization.type !== 'COMPANY')
    .map(organizationRow)
  const missing: (AddTile & { shown: boolean })[] = [
    {
      key: 'people',
      shown: isModern && !demographics.isError && !demographics.items.some((row) => row.population),
      icon: 'people-outline',
      label: '인구 적기',
      hint: '어느 해에 몇 명이 살았는지',
      onPress: () => setFigure({ what: 'people', saved: null }),
    },
    {
      key: 'trade',
      shown: !trades.isError && trades.items.length === 0,
      icon: 'cube-outline',
      label: '교역 적기',
      hint: '얼마를 팔고 샀는지',
      onPress: () => setFigure({ what: 'trade', saved: null }),
    },
    {
      key: 'company',
      shown: !organizations.isError && companyRows.length === 0,
      icon: 'briefcase-outline',
      label: '기업 적기',
      hint: '무엇을 만들거나 판 곳인지',
      onPress: edit('company', null),
    },
    {
      key: 'organization',
      shown: !organizations.isError && groupRows.length === 0,
      icon: 'people-circle-outline',
      label: '단체 적기',
      hint: '학교나 종교단체, 노동조합',
      onPress: edit('organization', null),
    },
    {
      key: 'bond',
      shown: isModern && !bonds.isError && bonds.items.length === 0,
      icon: 'trending-up-outline',
      label: '금리 적기',
      hint: '나라가 돈을 빌릴 때의 이자',
      onPress: () => setFigure({ what: 'bond', saved: null }),
    },
  ]
  const groundTiles: typeof missing = [
    {
      key: 'division',
      shown: !divisions.isError && divisions.items.length === 0,
      icon: 'grid-outline',
      label: '지방 적기',
      hint: '도와 주, 그 안의 고을',
      onPress: () => setDivision({ parent: null, saved: null }),
    },
    {
      key: 'nature',
      shown: isModern && !nature.isError && nature.items.length === 0,
      icon: 'leaf-outline',
      label: '산과 강 적기',
      hint: '호수와 바닷가도',
      onPress: () => setGround({ kind: 'nature', saved: null }),
    },
    {
      key: 'facility',
      shown: isModern && !facilities.isError && facilities.items.length === 0,
      icon: 'train-outline',
      label: '길과 항구 적기',
      hint: '철도와 공항도',
      onPress: () => setGround({ kind: 'facility', saved: null }),
    },
  ]
  const tiles = [...missing, ...groundTiles].filter((tile) => tile.shown)

  return (
    <>
      {state.isError ? <ErrorState error={state.error} onRetry={state.retry} /> : null}
      {isBlank ? (
        <EmptyState
          title="아직 땅과 살림 기록이 없어요"
          description={`${nationName}의 땅이 오간 일은 사건의 ‘결과’에서 적으면 여기에도 모여요.`}
        />
      ) : null}

      <PopulationSection
        rows={demographics.items}
        onWrite={(saved) => setFigure({ what: 'people', saved })}
        onWriteAges={(saved) => setFigure({ what: 'ages', saved })}
      />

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
        addLabel="지방 추가"
        onAdd={() => setDivision({ parent: null, saved: null })}
        rows={divisions.items.map((place) => ({
          key: place.id,
          title: place.name,
          meta: joinDots(
            place.localName,
            place.children?.length ? `안에 ${place.children.length}곳` : null,
          ),
          detail: place.children?.map((child) => child.name).join(', '),
          onPress: () => setPeek(divisionPeek(place)),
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
        addLabel="산과 강 추가"
        onAdd={() => setGround({ kind: 'nature', saved: null })}
        rows={nature.items.map((item) => groundRow('nature', item))}
      />
      <NationSection
        icon="train-outline"
        title="길과 항구"
        addLabel="길과 항구 추가"
        onAdd={() => setGround({ kind: 'facility', saved: null })}
        rows={facilities.items.map((item) => groundRow('facility', item))}
      />
      <NationSection
        icon="cube-outline"
        title="사고판 것"
        addLabel="교역 추가"
        onAdd={() => setFigure({ what: 'trade', saved: null })}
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
                { label: '출처', value: trade.sourceName },
              ],
              stories: [{ title: '덧붙임', content: trade.note }],
              more: (leave) => (
                <TradeGoods
                  trade={trade}
                  onWrite={(saved) => leave(() => setGoods({ trade, saved }))()}
                />
              ),
              editLabel: '금액 고치기',
              onEdit: () => setFigure({ what: 'trade', saved: trade }),
            }),
        }))}
      />
      <BondSection
        bonds={bonds.items}
        onWrite={(saved) => setFigure({ what: 'bond', saved })}
      />
      <NationSection
        icon="briefcase-outline"
        title="기업"
        addLabel="기업 추가"
        onAdd={edit('company', null)}
        rows={companyRows}
      />
      <NationSection
        icon="people-circle-outline"
        title="단체"
        addLabel="단체 추가"
        onAdd={edit('organization', null)}
        rows={groupRows}
      />
      <NationSection
        icon="person-outline"
        title="민족"
        rows={ethnicities.items.map((ethnicity) => ({
          key: ethnicity.id,
          title: ethnicity.name,
          meta: joinDots(ethnicity.nameLocal, ethnicity.parent?.name),
          detail: ethnicity.languageFamily,
          onPress: () =>
            setPeek({
              title: ethnicity.name,
              facts: [
                { label: '원어 이름', value: ethnicity.nameLocal },
                { label: '갈라져 나온', value: ethnicity.parent?.name },
                { label: '말', value: ethnicity.languageFamily },
              ],
              stories: [
                { title: '이야기', content: ethnicity.description },
                { title: '그 뒤', content: ethnicity.legacyNote },
              ],
            }),
        }))}
      />
      <AddTiles tiles={tiles.slice(0, 3)} />
      <AddTiles tiles={tiles.slice(3, 6)} />
      <AddTiles tiles={tiles.slice(6)} />
      {peek ? <RecordPeek peek={peek} onClose={() => setPeek(null)} /> : null}
      {editing ? (
        <NationRecordSheet
          scope={scope}
          {...editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {division ? (
        <DivisionSheet scope={scope} {...division} onClose={() => setDivision(null)} />
      ) : null}
      {origin ? (
        <CompanyOriginSheet
          company={origin}
          scope={scope}
          persons={persons}
          onClose={() => setOrigin(null)}
        />
      ) : null}
      {history ? (
        <CompanyHistorySheet {...history} onClose={() => setHistory(null)} />
      ) : null}
      {ground ? (
        <GroundSheet countryId={scope.id} {...ground} onClose={() => setGround(null)} />
      ) : null}
      {goods ? (
        <TradeItemSheet scope={scope} {...goods} onClose={() => setGoods(null)} />
      ) : null}
      {figure?.what === 'people' ? (
        <PopulationSheet
          countryId={scope.id}
          rows={demographics.items}
          saved={figure.saved}
          onClose={closeFigure}
        />
      ) : null}
      {figure?.what === 'ages' ? (
        <AgeBandsSheet countryId={scope.id} saved={figure.saved} onClose={closeFigure} />
      ) : null}
      {figure?.what === 'bond' ? (
        <BondSheet
          countryId={scope.id}
          rows={bonds.items}
          saved={figure.saved}
          onClose={closeFigure}
        />
      ) : null}
      {figure?.what === 'trade' ? (
        <TradeSheet
          scope={scope}
          rows={trades.items}
          saved={figure.saved}
          onClose={closeFigure}
        />
      ) : null}
    </>
  )
}
