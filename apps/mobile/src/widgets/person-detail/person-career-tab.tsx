import React, { useState } from 'react'
import { Text } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import type { PersonAward, PersonEducation } from '@/src/shared/api/person-learning.types'
import type { PersonDetail, PersonTenure } from '@/src/shared/api/types'
import { formatEraSpan } from '@/src/shared/lib/date'
import { nav } from '@/src/shared/lib/nav'
import { formatPersonDisplayName } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { ActionSheet } from '@/src/shared/ui/action-sheet'
import { type AddTile, AddTiles } from '@/src/shared/ui/add-tiles'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ListRow, RowGroup, RowIcon } from '@/src/shared/ui/list-row'
import { AvatarThumb, EmptyState, LoadingState } from '@/src/shared/ui/primitives'
import { SectionAddButton } from '@/src/shared/ui/section-add-button'
import { AwardSheet } from './award-sheet'
import { EducationSheet } from './education-sheet'
import {
  awardsOf,
  describeAward,
  describeEducation,
  educationsOf,
  schoolNameOf,
} from './learning.lib'
import { endReasonLabel, joinRealmTitle, tenuresOf, tenureTitle } from './tenure.lib'
import { TenureFinder } from './tenure-finder'
import { type TenureDraft, TenureSheet } from './tenure-sheet'

const AFFILIATION_LABELS: Record<string, string> = {
  CITIZENSHIP: '국적·신민',
  ALLEGIANCE: '충성·봉사',
  PRIMARY_RESIDENCE: '주요 거주',
  EXILE: '망명지',
  ORIGIN: '출신',
}

/** 부호 있는 연도(기원전은 음수)를 읽기 쉬운 말로 */
function formatSignedYear(signedYear: number): string {
  return signedYear < 0 ? `기원전 ${-signedYear}년` : `${signedYear}년`
}

/** 지낸 자리와 앞뒤 사람 — 자리는 누르면 바로 고친다 */
export function PersonCareerTab({ person }: { person: PersonDetail }) {
  const { colors } = useTheme()
  const [editing, setEditing] = useState<PersonTenure | 'new' | null>(null)
  const [draft, setDraft] = useState<TenureDraft | undefined>()
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [finderOpen, setFinderOpen] = useState(false)
  const [school, setSchool] = useState<PersonEducation | 'new' | null>(null)
  const [award, setAward] = useState<PersonAward | 'new' | null>(null)

  const educations = educationsOf(person)
  const awards = awardsOf(person)

  const tenures = tenuresOf(person)
  // 나라를 이끈 적이 있어야 같은 때의 통치자를 견줄 수 있다
  const wasRuler = tenures.some(
    ({ isMonarchical, positionType }) =>
      isMonarchical ||
      positionType === 'HEAD_OF_STATE' ||
      positionType === 'HEAD_OF_GOVERNMENT',
  )

  const reignAdjacencyQuery = useQuery({
    queryKey: qk.persons.reignAdjacency(person.id),
    queryFn: () => personsApi.getReignAdjacency(person.id, 'succession'),
  })

  const contemporariesQuery = useQuery({
    queryKey: qk.persons.contemporaries(person.id),
    queryFn: () => personsApi.getContemporaries(person.id, 25),
    enabled: wasRuler,
  })

  const officeRows = [
    ...tenures.map((tenure) => ({
      key: tenure.id,
      icon: tenure.isMonarchical
        ? ('ribbon-outline' as const)
        : ('briefcase-outline' as const),
      // 여러 나라를 함께 다스린 왕은 왕호가 모두 같으므로 나라와 자리를 앞세운다
      title: joinRealmTitle(
        tenure.historicalCountry?.name || tenure.country?.name,
        tenureTitle(tenure),
      ),
      meta: [
        formatEraSpan(tenure),
        tenure.regnalName,
        tenure.ordinal ? `제${tenure.ordinal}대` : null,
        endReasonLabel(tenure),
      ]
        .filter(Boolean)
        .join(' · '),
      detail: tenure.notes,
      tenure,
    })),
    ...(person.careers ?? []).map((career) => ({
      key: career.id,
      icon: 'briefcase-outline' as const,
      title: career.title || career.organizationName || '경력',
      meta: formatEraSpan(career),
      detail: career.title ? career.organizationName : null,
      tenure: null,
    })),
  ]
  const successionRows = (reignAdjacencyQuery.data?.entries ?? []).flatMap(
    (entry) =>
      [...entry.predecessors, ...entry.successors].map((neighbor, index) => ({
        key: `${entry.subjectRecordId}-${neighbor.relation}-${neighbor.person.id}-${index}`,
        neighbor,
      })),
  )
  const rulers = wasRuler ? (contemporariesQuery.data?.rulers ?? []) : []
  const rulerWindow = contemporariesQuery.data?.meta.window
  // 아무것도 없을 때만 크게 비었다고 말하고, 하나라도 있으면 더 채울 칸으로 물러난다
  const isBlank = officeRows.length + educations.length + awards.length === 0
  const emptyTiles: AddTile[] = [
    ...(officeRows.length === 0 && !isBlank
      ? [
          {
            key: 'office',
            icon: 'ribbon-outline' as const,
            label: '지낸 자리 적기',
            hint: '왕위나 벼슬, 군대와 외교에서 맡은 자리',
            onPress: () => setAddMenuOpen(true),
          },
        ]
      : []),
    ...(educations.length === 0
      ? [
          {
            key: 'education',
            icon: 'school-outline' as const,
            label: '배운 곳 적기',
            hint: '학교에서 무엇을 배우고 언제 마쳤는지',
            onPress: () => setSchool('new'),
          },
        ]
      : []),
    ...(awards.length === 0
      ? [
          {
            key: 'award',
            icon: 'medal-outline' as const,
            label: '상·훈장 적기',
            hint: '언제 누구에게서 무슨 상을 받았는지',
            onPress: () => setAward('new'),
          },
        ]
      : []),
  ]

  return (
    <>
      {officeRows.length > 0 ? (
        <DetailSection
          icon="ribbon-outline"
          title="지낸 자리"
          count={officeRows.length}
          rightAction={
            <SectionAddButton label="지낸 자리 추가" onPress={() => setAddMenuOpen(true)} />
          }
        >
          <RowGroup
            items={officeRows}
            keyOf={(office) => office.key}
            renderRow={(office) => {
              const { tenure } = office
              return (
                <ListRow
                  leading={<RowIcon name={office.icon} />}
                  title={office.title}
                  titleLines={2}
                  meta={office.meta}
                  detail={office.detail}
                  detailLines={2}
                  accessibilityHint={tenure ? '눌러서 고칩니다' : undefined}
                  onPress={tenure ? () => setEditing(tenure) : undefined}
                />
              )
            }}
          />
        </DetailSection>
      ) : isBlank ? (
        <EmptyState
          title="아직 적힌 자리가 없어요"
          description="왕위나 벼슬, 군대와 외교에서 맡은 자리를 적으면 앞사람과 뒷사람도 이어져요."
          actionLabel="지낸 자리 적기"
          onAction={() => setAddMenuOpen(true)}
        />
      ) : null}

      {educations.length > 0 ? (
        <DetailSection
          icon="school-outline"
          title="배운 곳"
          count={educations.length}
          rightAction={
            <SectionAddButton label="배운 곳 추가" onPress={() => setSchool('new')} />
          }
        >
          <RowGroup
            items={educations}
            keyOf={(education) => education.id}
            renderRow={(education) => (
              <ListRow
                leading={<RowIcon name="school-outline" />}
                title={schoolNameOf(education)}
                titleLines={2}
                meta={describeEducation(education)}
                detail={education.notes}
                detailLines={2}
                accessibilityHint="눌러서 고칩니다"
                onPress={() => setSchool(education)}
              />
            )}
          />
        </DetailSection>
      ) : null}

      {awards.length > 0 ? (
        <DetailSection
          icon="medal-outline"
          title="받은 상과 훈장"
          count={awards.length}
          rightAction={
            <SectionAddButton label="상·훈장 추가" onPress={() => setAward('new')} />
          }
        >
          <RowGroup
            items={awards}
            keyOf={(item) => item.id}
            renderRow={(item) => (
              <ListRow
                leading={<RowIcon name="medal-outline" />}
                title={item.awardName}
                titleLines={2}
                meta={describeAward(item)}
                detail={item.description}
                detailLines={2}
                accessibilityHint="눌러서 고칩니다"
                onPress={() => setAward(item)}
              />
            )}
          />
        </DetailSection>
      ) : null}

      {successionRows.length > 0 ? (
        <DetailSection
          icon="swap-vertical-outline"
          title="앞사람과 뒷사람"
          count={successionRows.length}
        >
          <RowGroup
            items={successionRows}
            keyOf={(row) => row.key}
            renderRow={({ neighbor }) => {
              const neighborName = formatPersonDisplayName({
                name: neighbor.person.name ?? '',
                surname: neighbor.person.surname,
                middleName: neighbor.person.middleName,
                nameDisplayOrder: neighbor.person.nameDisplayOrder,
                country: neighbor.person.country ?? undefined,
              })
              return (
                <ListRow
                  leading={
                    <AvatarThumb
                      uri={neighbor.person.profileImageUrl}
                      name={neighborName}
                      size={44}
                    />
                  }
                  title={neighborName}
                  meta={[
                    `${neighbor.relation === 'PREDECESSOR' ? '앞사람' : '뒷사람'}${
                      neighbor.overlapsAnchor ? '(기간 겹침)' : ''
                    }`,
                    neighbor.record.historicalCountry?.name ||
                      neighbor.record.country?.name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={
                    neighbor.person.isOwned && !neighbor.isSelf
                      ? () => nav.toPersonDetail(neighbor.person.id)
                      : undefined
                  }
                />
              )
            }}
          />
        </DetailSection>
      ) : null}

      {person.countryAffiliations && person.countryAffiliations.length > 0 ? (
        <DetailSection
          icon="flag-outline"
          title="속한 나라"
          count={person.countryAffiliations.length}
        >
          <RowGroup
            items={person.countryAffiliations}
            keyOf={(affiliation, index) => affiliation.id || `aff-${index}`}
            renderRow={(affiliation) => {
              const targetName =
                affiliation.historicalCountry?.name ||
                affiliation.country?.name ||
                '나라'
              return (
                <ListRow
                  leading={
                    <AvatarThumb name={targetName} size={44} rounded={false} />
                  }
                  title={targetName}
                  meta={
                    AFFILIATION_LABELS[affiliation.affiliationType] ??
                    affiliation.affiliationType
                  }
                  onPress={() => {
                    if (affiliation.historicalCountryId) {
                      nav.toHistoricalCountryDetail(
                        affiliation.historicalCountryId,
                      )
                    } else if (affiliation.countryId) {
                      nav.toCountryDetail(affiliation.countryId)
                    }
                  }}
                />
              )
            }}
          />
        </DetailSection>
      ) : null}

      {contemporariesQuery.isLoading ? (
        <LoadingState label="같은 때의 통치자를 찾고 있어요" />
      ) : rulers.length > 0 ? (
        <DetailSection
          icon="earth-outline"
          title="같은 때 다른 나라의 통치자"
          count={rulers.length}
        >
          {rulerWindow ? (
            <Text style={[Typography.caption, { color: colors.text.muted }]}>
              {formatSignedYear(rulerWindow.fromYear)} –{' '}
              {formatSignedYear(rulerWindow.toYear)} 사이에 자리에 있던 사람들
            </Text>
          ) : null}
          <RowGroup
            items={rulers}
            keyOf={(ruler) => ruler.person.id}
            firstVisible={10}
            renderRow={(ruler) => {
              const rulerName = formatPersonDisplayName({
                name: ruler.person.name ?? '',
                surname: ruler.person.surname,
                middleName: ruler.person.middleName,
                nameDisplayOrder: ruler.person.nameDisplayOrder,
                country: ruler.person.country ?? undefined,
              })
              const [primaryRecord] = ruler.records
              return (
                <ListRow
                  leading={
                    <AvatarThumb
                      uri={ruler.person.profileImageUrl}
                      name={rulerName}
                      size={44}
                    />
                  }
                  title={rulerName}
                  meta={[
                    primaryRecord?.historicalCountry?.name ||
                      primaryRecord?.country?.name,
                    primaryRecord?.regnalName || primaryRecord?.title,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  detail={`${ruler.overlapYears}년 겹침`}
                  onPress={
                    ruler.person.isOwned
                      ? () => nav.toPersonDetail(ruler.person.id)
                      : undefined
                  }
                />
              )
            }}
          />
        </DetailSection>
      ) : null}

      <AddTiles tiles={emptyTiles} />

      {school ? (
        <EducationSheet
          personId={person.id}
          saved={school === 'new' ? null : school}
          onClose={() => setSchool(null)}
        />
      ) : null}
      {award ? (
        <AwardSheet
          personId={person.id}
          saved={award === 'new' ? null : award}
          onClose={() => setAward(null)}
        />
      ) : null}
      <ActionSheet
        visible={addMenuOpen}
        title="어떻게 적을까요?"
        actions={[
          {
            key: 'ai',
            label: 'AI로 찾기',
            icon: 'sparkles-outline',
            onPress: () => setFinderOpen(true),
          },
          {
            key: 'write',
            label: '직접 적기',
            icon: 'create-outline',
            onPress: () => setEditing('new'),
          },
        ]}
        onClose={() => setAddMenuOpen(false)}
      />
      {finderOpen ? (
        <TenureFinder
          person={person}
          onWrite={(found) => {
            setDraft(found)
            setEditing('new')
          }}
          onClose={() => setFinderOpen(false)}
        />
      ) : null}
      {editing ? (
        <TenureSheet
          person={person}
          saved={editing === 'new' ? null : editing}
          draft={editing === 'new' ? draft : undefined}
          onClose={() => {
            setEditing(null)
            setDraft(undefined)
          }}
        />
      ) : null}
    </>
  )
}
