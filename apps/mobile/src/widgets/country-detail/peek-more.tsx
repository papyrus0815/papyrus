import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { nationRecordsApi, qk } from '@/src/shared/api/endpoints'
import type {
  CompanyHistory,
  ElectionDetail,
  NationCompany,
  NationTenure,
} from '@/src/shared/api/nation-records.types'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName, keepWords, stripHtmlToPlain } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { EmptySlot, TextAddButton } from '@/src/shared/ui/form-fields'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import { RichContent } from '@/src/shared/ui/rich-content'
import { CABINET_PARTY_ROLES, COMPANY_HISTORY_TYPES, dateText, isoParts, joinDots } from './nation.lib'
import type { Alliance } from './alliance-sheet'
import type { CabinetParty } from './cabinet-sheets'
import { useFounder } from './company-sheets'
import { tenureRow } from './nation-rows'
import type { PartyResult } from './party-result-sheet'
import type { BallotOption, Candidacy } from './vote-sheets'
import { FactLines, type Leave } from './record-peek'

const usePeekData = <Data,>(id: string, what: string, load: () => Promise<Data>) =>
  useQuery({ queryKey: qk.nationRecords.of(id, what), queryFn: load })

type Loaded = { isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }

/** 아직 오는 중이거나 못 받았을 때. 다 왔으면 null */
function waitingFor(query: Loaded, label: string) {
  if (query.isLoading) return <LoadingState label={label} />
  return query.isError ? (
    <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  ) : null
}

const percentText = (value: string | number | null | undefined) =>
  value == null ? null : `${Number(value)}%`

export function PartTitle({ children }: { children: string }) {
  const { colors } = useTheme()
  return (
    <Text style={[Typography.titleSm, { color: colors.text.muted }]}>{children}</Text>
  )
}

/** 이름·수·막대 한 줄 */
export function BarRow({
  name,
  note,
  value,
  ratio,
  color,
  onPress,
}: {
  name: string
  note?: string | null
  value: string
  ratio: number
  color?: string | null
  /** 누르면 고친다 */
  onPress?: () => void
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={onPress ? '결과 고치기' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.bar, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.barText}>
        <Text style={[Typography.titleMd, styles.flex, { color: colors.text.primary }]}>
          {keepWords(name)}
          {note ? (
            <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
              {'  '}
              {keepWords(note)}
            </Text>
          ) : null}
        </Text>
        <Text style={[Typography.bodyMd, styles.number, { color: colors.text.secondary }]}>
          {value}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.min(100, Math.max(0, ratio * 100))}%`,
              backgroundColor: color ?? colors.text.muted,
            },
          ]}
        />
      </View>
    </Pressable>
  )
}

/** 선거에서 적거나 고칠 것 — saved가 없으면 새로 적는다 */
export type VoteEdit =
  | { what: 'party'; saved: PartyResult | null; takenIds: ReadonlySet<string> }
  | { what: 'person'; saved: Candidacy | null; takenIds: ReadonlySet<string> }
  | { what: 'ballot'; saved: BallotOption | null; order: number }
  | {
      what: 'alliance'
      saved: Alliance | null
      results: ElectionDetail['partyResults']
      alliances: readonly Alliance[]
    }

/** 선거 결과 — 정당이 얻은 자리, 후보가 얻은 표, 국민투표의 답 */
export function ElectionResults({
  electionId,
  electionType,
  onWrite,
}: {
  electionId: string
  electionType: string
  onWrite: (edit: VoteEdit) => void
}) {
  const { colors } = useTheme()
  const query = usePeekData(electionId, 'election', () =>
    nationRecordsApi.election(electionId),
  )
  if (!query.data) return waitingFor(query, '개표 결과를 펼치고 있어요')
  const { partyResults, candidacies, ballotOptions, alliances, totalSeats } = query.data
  const allianceOf = new Map(alliances.map((alliance) => [alliance.id, alliance.name]))
  const parties = partyResults
    .filter((row) => row.seatsWon != null || row.voteSharePercent != null)
    .sort(
      (left, right) =>
        (right.seatsWon ?? -1) - (left.seatsWon ?? -1) ||
        Number(right.voteSharePercent ?? 0) - Number(left.voteSharePercent ?? 0),
    )
  // 총 의석을 모르면 나온 자리를 다 더해 견준다
  const allSeats = totalSeats || parties.reduce((sum, row) => sum + (row.seatsWon ?? 0), 0)
  const people = [...candidacies].sort(
    (left, right) =>
      Number(right.result?.voteSharePercent ?? 0) -
      Number(left.result?.voteSharePercent ?? 0),
  )
  const editParty = (saved: PartyResult | null) => () =>
    onWrite({
      what: 'party',
      saved,
      takenIds: new Set(partyResults.flatMap((row) => row.party?.id ?? [])),
    })
  const editPerson = (saved: Candidacy | null) => () =>
    onWrite({
      what: 'person',
      saved,
      takenIds: new Set(candidacies.flatMap((row) => row.person?.id ?? [])),
    })
  const editBallot = (saved: BallotOption | null) => () =>
    onWrite({ what: 'ballot', saved, order: ballotOptions.length })
  const editAlliance = (saved: Alliance | null) => () =>
    onWrite({ what: 'alliance', saved, results: partyResults, alliances })
  const isBallot = electionType === 'REFERENDUM_OR_PLEBISCITE'
  // 사람을 뽑는 선거는 후보부터, 의회 선거는 정당부터 묻는다
  const isAboutPeople = ['PRESIDENTIAL_OR_HEAD', 'BY_ELECTION', 'PRIMARY'].includes(
    electionType,
  )
  const partySlot =
    !isBallot && parties.length === 0 ? (
      <EmptySlot
        key="party"
        icon="bar-chart-outline"
        label="정당 결과 적기"
        hint="어느 정당이 몇 자리를 얻었는지"
        onPress={editParty(null)}
      />
    ) : null
  const personSlot =
    !isBallot && people.length === 0 ? (
      <EmptySlot
        key="person"
        icon="person-add-outline"
        label="후보 적기"
        hint="누가 나와 얼마나 표를 얻었는지"
        onPress={editPerson(null)}
      />
    ) : null
  return (
    <>
      {people.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>누가 나왔나</PartTitle>
          {people.map((row) => (
            <BarRow
              key={row.id}
              name={row.person ? formatPersonDisplayName(row.person) : '이름 모를 후보'}
              note={joinDots(row.party?.name, row.result?.elected && '당선')}
              value={percentText(row.result?.voteSharePercent) ?? ''}
              ratio={Number(row.result?.voteSharePercent ?? 0) / 100}
              color={row.result?.elected ? colors.brand.primary : null}
              onPress={editPerson(row)}
            />
          ))}
          <TextAddButton label="후보 더 적기" onPress={editPerson(null)} />
        </View>
      ) : null}
      {parties.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>정당이 얻은 자리</PartTitle>
          {parties.map((row) => (
            <BarRow
              key={row.id}
              name={row.party?.name ?? '이름 모를 정당'}
              note={allianceOf.get(row.allianceId ?? '')}
              value={joinDots(
                row.seatsWon != null && `${row.seatsWon.toLocaleString()}석`,
                percentText(row.voteSharePercent),
              )}
              ratio={
                row.seatsWon != null && allSeats
                  ? row.seatsWon / allSeats
                  : Number(row.voteSharePercent ?? 0) / 100
              }
              color={row.party?.brandColor}
              onPress={row.party ? editParty(row) : undefined}
            />
          ))}
          <TextAddButton label="정당 결과 더 적기" onPress={editParty(null)} />
        </View>
      ) : null}
      {ballotOptions.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>무엇을 골랐나</PartTitle>
          {ballotOptions.map((option) => (
            <BarRow
              key={option.id}
              name={option.label}
              value={percentText(option.result?.voteSharePercent) ?? ''}
              ratio={Number(option.result?.voteSharePercent ?? 0) / 100}
              onPress={editBallot(option)}
            />
          ))}
          <TextAddButton label="답 더 적기" onPress={editBallot(null)} />
        </View>
      ) : isBallot ? (
        <EmptySlot
          icon="checkbox-outline"
          label="답 적기"
          hint="찬성과 반대가 얼마나 나왔는지"
          onPress={editBallot(null)}
        />
      ) : null}
      {isAboutPeople ? [personSlot, partySlot] : [partySlot, personSlot]}
      {alliances.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>손잡은 정당</PartTitle>
          <RowGroup
            items={alliances}
            keyOf={(alliance) => alliance.id}
            renderRow={(alliance) => (
              <ListRow
                leading={<RowIcon name="people-outline" />}
                title={alliance.name}
                meta={partyResults
                  .flatMap((row) =>
                    row.allianceId === alliance.id && row.party ? [row.party.name] : [],
                  )
                  .join(', ')}
                detail={oneLine(alliance.notes)}
                detailLines={6}
                accessibilityHint="연합 고치기"
                onPress={editAlliance(alliance)}
              />
            )}
          />
          <TextAddButton label="연합 더 적기" onPress={editAlliance(null)} />
        </View>
      ) : partyResults.length > 1 ? (
        <TextAddButton label="손잡은 정당 적기" onPress={editAlliance(null)} />
      ) : null}
    </>
  )
}

/** 정당이 치른 선거 — 지난 선거부터 차례로 */
export function PartyElections({ partyId }: { partyId: string }) {
  const query = usePeekData(partyId, 'party-results', () =>
    nationRecordsApi.partyResults(partyId),
  )
  if (!query.data) return waitingFor(query, '지난 선거를 찾고 있어요')
  if (query.data.length === 0) return null
  const rows = [...query.data].sort((left, right) =>
    (left.election.pollDate ?? '').localeCompare(right.election.pollDate ?? ''),
  )
  return (
    <View style={styles.part}>
      <PartTitle>선거에서 얻은 자리</PartTitle>
      {rows.map(({ id, election, seatsWon, voteSharePercent }) => (
        <BarRow
          key={id}
          name={election.shortName ?? election.name}
          value={joinDots(
            seatsWon != null && `${seatsWon.toLocaleString()}석`,
            percentText(voteSharePercent),
          )}
          ratio={
            seatsWon != null && election.totalSeats
              ? seatsWon / election.totalSeats
              : Number(voteSharePercent ?? 0) / 100
          }
        />
      ))}
    </View>
  )
}

/** 내각을 이룬 정당과 각료 */
export function CabinetMembers({
  cabinetId,
  head,
  leave,
  onParty,
  onPick,
}: {
  cabinetId: string
  /** 내각을 이끈 사람 — 명단 맨 앞에 선다 */
  head: NationTenure | null
  leave: Leave
  /** 함께한 정당을 새로 적거나(null) 고친다 */
  onParty: (saved: CabinetParty | null, taken: readonly CabinetParty[]) => void
  /** 함께 일한 사람을 고르러 간다 */
  onPick: () => void
}) {
  const query = usePeekData(cabinetId, 'cabinet', () => nationRecordsApi.cabinet(cabinetId))
  if (!query.data) return waitingFor(query, '각료 명단을 펼치고 있어요')
  const { politicalParties, memberTenures } = query.data
  const people = [
    ...(head ? [head] : []),
    ...memberTenures.filter((tenure) => tenure.id !== head?.id),
  ]
  return (
    <>
      {politicalParties.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>{`함께한 정당 ${politicalParties.length}`}</PartTitle>
          <RowGroup
            items={CABINET_PARTY_ROLES.flatMap(({ key, label }) =>
              politicalParties
                .filter((item) => item.role === key)
                .map((item) => ({ item, label })),
            )}
            keyOf={({ item }) => item.id}
            renderRow={({ item, label }) => (
              <ListRow
                leading={<RowIcon name="megaphone-outline" />}
                title={item.party?.name ?? '이름 모를 정당'}
                meta={label}
                detail={item.notes}
                onPress={() => onParty(item, politicalParties)}
              />
            )}
          />
          <TextAddButton
            label="정당 더 적기"
            onPress={() => onParty(null, politicalParties)}
          />
        </View>
      ) : (
        <EmptySlot
          icon="megaphone-outline"
          label="함께한 정당 적기"
          hint="어느 정당이 이끌고 누가 손잡았는지"
          onPress={() => onParty(null, politicalParties)}
        />
      )}
      {people.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>{`함께 일한 사람 ${people.length}`}</PartTitle>
          <RowGroup
            items={people.map((tenure) => tenureRow(tenure, false))}
            keyOf={(row) => row.key}
            renderRow={(row) => (
              <ListRow
                leading={row.leading}
                title={row.title}
                meta={row.meta}
                onPress={row.onPress ? leave(row.onPress) : undefined}
              />
            )}
          />
        </View>
      ) : null}
      {people.length <= 1 ? (
        <EmptySlot
          icon="people-outline"
          label="각료 고르기"
          hint="그때 자리에 있던 사람 가운데 골라요"
          onPress={onPick}
        />
      ) : (
        <TextAddButton label="각료 더하거나 빼기" onPress={onPick} />
      )}
    </>
  )
}

/** 이 기록이 나오는 사건. 없으면 그리지 않는다 */
export function RecordEvents({
  path,
  id,
  leave,
}: {
  path: Parameters<typeof nationRecordsApi.eventsOf>[0]
  id: string
  leave: Leave
}) {
  const query = usePeekData(id, 'record-events', () => nationRecordsApi.eventsOf(path, id))
  if (!query.data) return waitingFor(query, '어느 사건에 나오는지 찾고 있어요')
  if (query.data.length === 0) return null
  return (
    <View style={styles.part}>
      <PartTitle>{`나오는 사건 ${query.data.length}`}</PartTitle>
      <RowGroup
        items={query.data}
        keyOf={(event, index) => `${event.id}-${index}`}
        firstVisible={6}
        renderRow={(event) => (
          <ListRow
            leading={<RowIcon name="book-outline" />}
            title={event.title}
            titleLines={2}
            meta={dateText({ era: event.era, year: event.year })}
            detail={event.note}
            detailLines={2}
            onPress={leave(() => nav.toEventDetail(event.id))}
          />
        )}
      />
    </View>
  )
}

/** 목록에서 미리 보는 글 — 빈 줄로 자리를 쓰지 않는다 */
const oneLine = (html: string | null) => stripHtmlToPlain(html).replace(/\s+/g, ' ')

/** 아는 데까지만 적은 때 */
export const historyDate = ({ occurredAt, occurredAtPrecision }: CompanyHistory) => {
  const parts = isoParts(occurredAt)
  if (!parts || occurredAtPrecision === 'day') return dateText(parts)
  const { era, year, month } = parts
  if (occurredAtPrecision === 'year') return dateText({ era, year })
  return dateText(occurredAtPrecision === 'month' ? { era, year, month: month ?? 1 } : parts)
}

/** 기업의 세운 사람·본사·걸어온 길 */
export function CompanyStory({
  companyId,
  leave,
  onOrigin,
  onHistory,
}: {
  companyId: string
  leave: Leave
  onOrigin: (company: NationCompany) => void
  onHistory: (saved: CompanyHistory | null) => void
}) {
  const query = usePeekData(companyId, 'company', () => nationRecordsApi.company(companyId))
  const founderPerson = useFounder(query.data?.founder?.id)
  if (!query.data) return waitingFor(query, '회사 내력을 펼치고 있어요')
  const company = query.data
  const { headquartersCity, websiteUrl, foundingBackground } = company
  const founder = founderPerson ?? company.founder
  const hasOrigin = Boolean(founder || headquartersCity || websiteUrl || foundingBackground)
  // 옛일부터. 언제인지 모르는 일은 맨 뒤
  const histories = [...(company.histories ?? [])].sort((left, right) =>
    (left.occurredAt ?? '9999').localeCompare(right.occurredAt ?? '9999'),
  )
  return (
    <>
      <FactLines
        facts={[
          { label: '세운 사람', value: founder && formatPersonDisplayName(founder) },
          { label: '본사', value: headquartersCity?.name },
          { label: '누리집', value: websiteUrl },
        ]}
      />
      {foundingBackground ? (
        <View style={styles.part}>
          <PartTitle>어떻게 세워졌나</PartTitle>
          <RichContent content={foundingBackground} maxBlocksBeforeFold={Infinity} />
        </View>
      ) : null}
      {hasOrigin ? (
        <TextAddButton
          icon="create-outline"
          label="세운 사람과 본사 고치기"
          onPress={leave(() => onOrigin(company))}
        />
      ) : (
        <EmptySlot
          icon="person-add-outline"
          label="누가 어디에 세웠는지 적기"
          hint="세운 사람과 본사, 세운 까닭"
          onPress={leave(() => onOrigin(company))}
        />
      )}
      {histories.length > 0 ? (
        <View style={styles.part}>
          <PartTitle>{`걸어온 길 ${histories.length}`}</PartTitle>
          <RowGroup
            items={histories}
            keyOf={(history) => history.id}
            firstVisible={6}
            renderRow={(history) => (
              <ListRow
                leading={<RowIcon name="footsteps-outline" />}
                title={history.title}
                titleLines={2}
                meta={joinDots(
                  historyDate(history),
                  history.type === 'GENERAL' ? null : COMPANY_HISTORY_TYPES[history.type],
                )}
                detail={oneLine(history.content)}
                detailLines={3}
                accessibilityHint="이야기 펼치기"
                onPress={leave(() => onHistory(history))}
              />
            )}
          />
          <TextAddButton label="걸어온 길 더 적기" onPress={leave(() => onHistory(null))} />
        </View>
      ) : (
        <EmptySlot
          icon="footsteps-outline"
          label="걸어온 길 적기"
          hint="첫 공장, 새 물건, 합친 일"
          onPress={leave(() => onHistory(null))}
        />
      )}
      <RecordEvents path="/companies" id={companyId} leave={leave} />
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  part: { gap: 10 },
  bar: { gap: 6 },
  barText: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  number: { fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
})

export const partStyle = styles.part
