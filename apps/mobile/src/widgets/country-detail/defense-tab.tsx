import React, { useState } from 'react'
import { nationRecordsApi } from '@/src/shared/api/endpoints'
import type {
  NationScope,
  NationTreaty,
  NationUnit,
} from '@/src/shared/api/nation-records.types'
import { nav } from '@/src/shared/lib/nav'
import { type AddTile, AddTiles } from '@/src/shared/ui/add-tiles'
import { EmptyState, ErrorState, LoadingState } from '@/src/shared/ui/primitives'
import {
  dateText,
  isoParts,
  joinDots,
  MEMBER_ROLES,
  ORGANIZATION_TYPES,
  sortByDate,
  spanText,
  tenureGroup,
  tenureStart,
  TREATY_TYPES,
  UNIT_TYPES,
} from './nation.lib'
import { NationRecordSheet } from './nation-record-sheet'
import {
  type NationRecordDraft,
  treatyDraft,
  unitDraft,
  unitEnd,
  unitStart,
} from './nation-records'
import { eraNation, NationSection, tenureRow } from './nation-rows'
import { RecordEvents } from './peek-more'
import { type Peek, RecordPeek } from './record-peek'
import { summarizeLists, useNationList } from './use-nation-list'

const treatyLabel = (type: string) =>
  type === 'OTHER' ? null : `${TREATY_TYPES[type] ?? ''} 조약`.trim()

const signersOf = (treaty: NationTreaty) =>
  (treaty.signatories ?? []).flatMap((signer) => {
    const nation = signer.historicalCountry ?? signer.country
    return nation
      ? [{ ...nation, isHistorical: Boolean(signer.historicalCountry), key: signer.id }]
      : []
  })

/** 나라 밖과의 일 — 조약·국제기구·외교관과 부대·지휘관 */
export function DefenseTab({
  scope,
  nationName,
}: {
  scope: NationScope
  nationName: string
}) {
  const [peek, setPeek] = useState<Peek | null>(null)
  const [editing, setEditing] = useState<{
    kind: 'treaty' | 'unit'
    saved: NationRecordDraft | null
  } | null>(null)

  const treaties = useNationList(scope.id, 'treaties', () => nationRecordsApi.treaties(scope))
  const memberships = useNationList(scope.id, 'org-memberships', () =>
    nationRecordsApi.memberships(scope),
  )
  const units = useNationList(scope.id, 'units', () => nationRecordsApi.units(scope))
  const tenures = useNationList(scope.id, 'tenures', () => nationRecordsApi.tenures(scope))
  const state = summarizeLists([treaties, memberships, units, tenures])
  if (state.isLoading) return <LoadingState label="조약문과 군사 명부를 꺼내고 있어요" />

  const isModern = !scope.isHistorical
  const sortedTenures = sortByDate(tenures.items, tenureStart, isModern)
  const diplomats = sortedTenures.filter((tenure) => tenureGroup(tenure) === 'diplomat')
  const commanders = sortedTenures.filter((tenure) => tenureGroup(tenure) === 'commander')
  const edit = (kind: 'treaty' | 'unit', saved: NationRecordDraft | null) => () =>
    setEditing({ kind, saved })

  const treatyPeek = (treaty: NationTreaty): Peek => ({
    title: treaty.name,
    facts: [
      { label: '다른 이름', value: treaty.alias },
      { label: '갈래', value: treatyLabel(treaty.type) },
      { label: '서명한 날', value: dateText(isoParts(treaty.signDate)) },
      { label: '서명한 곳', value: treaty.location },
      { label: '효력이 생김', value: dateText(isoParts(treaty.effectiveDate)) },
      { label: '효력이 끝남', value: dateText(isoParts(treaty.expiryDate)) },
      { label: '깨진 날', value: dateText(isoParts(treaty.violationDate)) },
      { label: '깨진 까닭', value: treaty.violationReason },
    ],
    stories: [
      { title: '무엇을 약속했나', content: treaty.summary },
      { title: '배경', content: treaty.background },
      { title: '그 뒤', content: treaty.aftermath },
    ],
    links: [
      ...(treaty.eventLinks ?? []).flatMap(({ id, event }) =>
        event
          ? [
              {
                key: id,
                icon: 'book-outline' as const,
                title: event.title,
                meta: '이어진 사건',
                onPress: () => nav.toEventDetail(event.id),
              },
            ]
          : [],
      ),
      ...signersOf(treaty).map((signer) => ({
        key: signer.key,
        icon: 'flag-outline' as const,
        title: signer.name,
        meta: '서명한 나라',
        // 지금 보고 있는 나라로 다시 들어가지는 않는다
        onPress:
          signer.id === scope.id
            ? undefined
            : () =>
                signer.isHistorical
                  ? nav.toHistoricalCountryDetail(signer.id)
                  : nav.toCountryDetail(signer.id),
      })),
    ],
    onEdit: edit('treaty', treatyDraft(treaty)),
  })
  const unitPeek = (unit: NationUnit): Peek => ({
    title: unit.name,
    facts: [
      { label: '원어 이름', value: unit.nameLocal },
      { label: '규모', value: UNIT_TYPES[unit.unitType ?? ''] },
      { label: '언제', value: spanText(unitStart(unit), unitEnd(unit)) },
      { label: '나라', value: eraNation(unit, isModern) },
      { label: '머문 곳', value: unit.garrison },
    ],
    stories: [{ title: '이야기', content: unit.description }],
    more: (leave) => <RecordEvents path="/military-units" id={unit.id} leave={leave} />,
    links: tenures.items
      .filter((tenure) => tenure.person && tenure.militaryUnit?.id === unit.id)
      .map((tenure) => {
        const row = tenureRow(tenure, false)
        return {
          key: row.key,
          icon: 'person-outline',
          title: row.title,
          meta: row.meta ?? '',
          onPress: row.onPress,
        }
      }),
    onEdit: edit('unit', unitDraft(unit)),
  })

  const isBlank =
    !state.isError &&
    [treaties, memberships, units].every((list) => list.items.length === 0) &&
    diplomats.length + commanders.length === 0
  const tiles: AddTile[] = [
    ...(treaties.items.length === 0 && !treaties.isError
      ? [
          {
            key: 'treaty',
            icon: 'document-text-outline' as const,
            label: '조약 적기',
            hint: '어느 나라와 무엇을 약속했는지',
            onPress: edit('treaty', null),
          },
        ]
      : []),
    ...(units.items.length === 0 && !units.isError
      ? [
          {
            key: 'unit',
            icon: 'shield-outline' as const,
            label: '부대 적기',
            hint: '군과 함대, 사단',
            onPress: edit('unit', null),
          },
        ]
      : []),
  ]

  return (
    <>
      {state.isError ? <ErrorState error={state.error} onRetry={state.retry} /> : null}
      {isBlank ? (
        <EmptyState
          title="아직 나라 밖 이야기가 없어요"
          description={`${nationName}의 조약과 부대를 적으면 여기에 모여요.`}
        />
      ) : null}
      <NationSection
        icon="document-text-outline"
        title="조약"
        addLabel="조약 추가"
        onAdd={edit('treaty', null)}
        rows={sortByDate(
          treaties.items,
          (treaty) => isoParts(treaty.signDate),
          isModern,
        ).map((treaty) => ({
          key: treaty.id,
          title: treaty.name,
          meta: joinDots(dateText(isoParts(treaty.signDate)), treatyLabel(treaty.type)),
          detail: signersOf(treaty)
            .filter((signer) => signer.id !== scope.id)
            .map((signer) => signer.name)
            .join(', '),
          onPress: () => setPeek(treatyPeek(treaty)),
        }))}
      />
      <NationSection
        icon="globe-outline"
        title="함께한 기구"
        rows={memberships.items.flatMap((membership) =>
          membership.organization
            ? [
                {
                  key: membership.id,
                  title: membership.organization.name,
                  meta: joinDots(
                    MEMBER_ROLES[membership.role],
                    ORGANIZATION_TYPES[membership.organization.type],
                    spanText(
                      {
                        era: membership.startEra ?? null,
                        year: membership.startYear ?? null,
                      },
                      { era: membership.endEra ?? null, year: membership.endYear ?? null },
                    ),
                  ),
                },
              ]
            : [],
        )}
      />
      <NationSection
        icon="briefcase-outline"
        title="외교관"
        rows={diplomats.map((tenure) => tenureRow(tenure, isModern))}
      />
      <NationSection
        icon="shield-outline"
        title="부대"
        addLabel="부대 추가"
        onAdd={edit('unit', null)}
        rows={units.items.map((unit) => ({
          key: unit.id,
          title: unit.name,
          meta: joinDots(
            UNIT_TYPES[unit.unitType ?? ''],
            spanText(unitStart(unit), unitEnd(unit)),
          ),
          detail: joinDots(unit.nameLocal, eraNation(unit, isModern)),
          onPress: () => setPeek(unitPeek(unit)),
        }))}
      />
      <NationSection
        icon="star-outline"
        title="지휘관"
        rows={commanders.map((tenure) => tenureRow(tenure, isModern))}
      />
      <AddTiles tiles={tiles} />

      {peek ? <RecordPeek peek={peek} onClose={() => setPeek(null)} /> : null}
      {editing ? (
        <NationRecordSheet scope={scope} {...editing} onClose={() => setEditing(null)} />
      ) : null}
    </>
  )
}
