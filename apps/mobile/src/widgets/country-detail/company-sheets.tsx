import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nationRecordsApi, personsApi, qk } from '@/src/shared/api/endpoints'
import type {
  CompanyHistory,
  NationCompany,
  NationScope,
} from '@/src/shared/api/nation-records.types'
import { isoDateProblem, isoPayload, toKnownDateField } from '@/src/shared/lib/date-field'
import {
  formatPersonDisplayName,
  preserveRichHtmlIfUnchanged,
  stripHtmlToPlain,
} from '@/src/shared/lib/text'
import { DateLine } from '@/src/shared/ui/date-line'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, EmptySlot, LineField } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import { RecordSheet } from '@/src/widgets/person-detail/record-sheet'
import { type NationPerson, PersonFinder } from './person-finder'
import { COMPANY_HISTORY_TYPES } from './nation.lib'

/** 세운 사람 — 회사 기록에는 이름만 있어 성까지 읽으려면 그 사람을 따로 받아 온다 */
export function useFounder(founderId: string | null | undefined) {
  return useQuery({
    queryKey: qk.persons.detail(founderId ?? ''),
    queryFn: () => personsApi.getById(founderId!),
    enabled: Boolean(founderId),
  }).data
}

/** 누가 어디에 왜 세웠는지 */
export function CompanyOriginSheet({
  company,
  scope,
  persons,
  onClose,
}: {
  company: NationCompany
  scope: NationScope
  persons: readonly NationPerson[]
  onClose: () => void
}) {
  const savedFounder = useFounder(company.founder?.id)
  // undefined는 손대지 않음, null은 비움
  const [founder, setFounder] = useState<NationPerson | null | undefined>(undefined)
  const [city, setCity] = useState<{ id: string; name: string } | null | undefined>(undefined)
  const firstSite = company.websiteUrl ?? ''
  const firstStory = stripHtmlToPlain(company.foundingBackground)
  const [site, setSite] = useState(firstSite)
  const [story, setStory] = useState(firstStory)
  const [picking, setPicking] = useState<'founder' | 'city' | null>(null)
  const citiesQuery = useQuery({
    queryKey: qk.nationRecords.of(scope.id, 'cities'),
    queryFn: () => nationRecordsApi.cities(scope.id),
    enabled: !scope.isHistorical,
  })
  const cities = citiesQuery.data ?? []
  const shownFounder = founder === undefined ? (savedFounder ?? company.founder) : founder
  const shownCity = city === undefined ? company.headquartersCity : city
  const address = site.trim()
  // 주소만 적어도 열리는 주소로 담는다
  const fullAddress = address && !/^https?:\/\//i.test(address) ? `https://${address}` : address

  return (
    <RecordSheet
      title="누가 어디에 세웠나"
      savedName={company.name}
      incomplete={false}
      problem={
        site !== firstSite && address && !/^https?:\/\/[^\s/.]+\.[^\s]+$/i.test(fullAddress)
          ? '누리집 주소를 다시 봐 주세요.'
          : null
      }
      onSave={() =>
        nationRecordsApi.write('/companies', company.id, {
          ...(founder === undefined ? {} : { founderId: founder?.id ?? null }),
          ...(city === undefined ? {} : { headquartersCityId: city?.id ?? null }),
          ...(site === firstSite ? {} : { websiteUrl: fullAddress || null }),
          ...(story.trim() === firstStory
            ? {}
            : {
                foundingBackground: preserveRichHtmlIfUnchanged(
                  company.foundingBackground,
                  story,
                ),
              }),
        })
      }
      onClose={onClose}
    >
      {shownFounder ? (
        <PickRow
          mark={
            <AvatarThumb
              uri={'profileImageUrl' in shownFounder ? shownFounder.profileImageUrl : null}
              name={formatPersonDisplayName(shownFounder)}
              size={44}
            />
          }
          label="세운 사람"
          value={formatPersonDisplayName(shownFounder)}
          onPress={() => setPicking('founder')}
          onClear={() => setFounder(null)}
        />
      ) : (
        <EmptySlot
          icon="person-add-outline"
          label="세운 사람"
          hint="인물에 적어 둔 사람 가운데 골라요"
          onPress={() => setPicking('founder')}
        />
      )}
      {shownCity ? (
        <PickRow
          mark={<RowIcon name="business-outline" />}
          label="본사"
          value={shownCity.name}
          onPress={cities.length > 0 ? () => setPicking('city') : undefined}
          onClear={() => setCity(null)}
        />
      ) : cities.length > 0 ? (
        <EmptySlot
          icon="business-outline"
          label="본사"
          hint="이 나라의 도시 가운데 골라요"
          onPress={() => setPicking('city')}
        />
      ) : null}
      <LineField
        first
        label="누리집"
        value={site}
        onChangeText={setSite}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="예: www.krupp.com"
      />
      <LineField
        first
        label="어떻게 세워졌나"
        value={story}
        onChangeText={setStory}
        placeholder="왜, 무엇으로 시작했는지"
      />
      <PersonFinder
        visible={picking === 'founder'}
        title="누가 세웠나요?"
        heading="이 나라 사람"
        persons={persons}
        onPick={(person) => {
          setFounder(person)
          setPicking(null)
        }}
        onClose={() => setPicking(null)}
      />
      <EntityPickerModal
        visible={picking === 'city'}
        title="본사는 어디인가요?"
        allowClear={false}
        placeholder="도시 이름으로 찾기"
        selectedId={shownCity?.id}
        options={cities.map((item) => ({
          id: item.id,
          label: item.name,
          leading: <RowIcon name="business-outline" />,
        }))}
        onSelect={(option) => option && setCity({ id: option.id, name: option.label })}
        onClose={() => setPicking(null)}
      />
    </RecordSheet>
  )
}

const HISTORY_KEYS = Object.keys(COMPANY_HISTORY_TYPES)

/** 회사가 걸어온 길의 한 대목 */
export function CompanyHistorySheet({
  companyId,
  saved,
  onClose,
}: {
  companyId: string
  saved: CompanyHistory | null
  onClose: () => void
}) {
  const [title, setTitle] = useState(saved?.title ?? '')
  const [type, setType] = useState(saved?.type ?? 'GENERAL')
  const [firstDate] = useState(() =>
    toKnownDateField(saved?.occurredAt, saved?.occurredAtPrecision),
  )
  const [date, setDate] = useState(firstDate)
  const firstStory = stripHtmlToPlain(saved?.content)
  const [story, setStory] = useState(firstStory)
  const { iso, precision } = isoPayload(date)

  return (
    <RecordSheet
      title={saved ? '걸어온 길 고치기' : '걸어온 길 적기'}
      savedName={saved?.title ?? null}
      incomplete={!title.trim()}
      problem={date === firstDate ? null : isoDateProblem(date, '언제')}
      onSave={() =>
        nationRecordsApi.writeCompanyHistory(companyId, saved?.id ?? null, {
          title: title.trim(),
          type,
          ...(date === firstDate ? {} : { occurredAt: iso, occurredAtPrecision: precision }),
          ...(story.trim() === firstStory
            ? {}
            : { content: preserveRichHtmlIfUnchanged(saved?.content, story) }),
        })
      }
      onRemove={async () =>
        saved && nationRecordsApi.writeCompanyHistory(companyId, saved.id, null)
      }
      onClose={onClose}
    >
      <LineField
        first
        label="무슨 일"
        value={title}
        onChangeText={setTitle}
        placeholder="예: 첫 공장을 세움"
      />
      <DateLine adOnly label="언제" value={date} onChange={setDate} />
      <SheetGroup label="어떤 일인가요">
        {HISTORY_KEYS.filter((key) => key !== 'OTHER' || saved?.type === key).map((key) => (
          <ChoiceChip
            key={key}
            label={COMPANY_HISTORY_TYPES[key]}
            selected={type === key}
            onPress={() => setType(key)}
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="이야기"
        value={story}
        onChangeText={setStory}
        placeholder="왜 그랬고 무엇이 달라졌는지"
      />
    </RecordSheet>
  )
}
