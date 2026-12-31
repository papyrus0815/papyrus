import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { educationsApi, organizationsApi, qk } from '@/src/shared/api/endpoints'
import type {
  OrganizationItem,
  PersonEducation,
  PersonEducationInput,
  SchoolType,
} from '@/src/shared/api/person-learning.types'
import {
  isoDateProblem,
  isoPayload,
  numberOf,
  toKnownDateField,
} from '@/src/shared/lib/date-field'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { DateLine } from '@/src/shared/ui/date-line'
import { EntityPickerModal } from '@/src/shared/ui/entity-picker-modal'
import { ChoiceChip, DashedSlot, LineField } from '@/src/shared/ui/form-fields'
import { RowIcon } from '@/src/shared/ui/list-row'
import { PickRow } from '@/src/shared/ui/pick-row'
import { SheetGroup } from '@/src/shared/ui/sheet-group'
import {
  degreeChoices,
  guessSchoolKind,
  SCHOOL_KINDS,
  schoolNameOf,
  statusChoices,
} from './learning.lib'
import { RecordSheet } from './record-sheet'

interface PickedSchool {
  /** 없으면 저장할 때 새로 올린다 */
  id: string | null
  name: string
  kind: string
}

const isSchool = (type: string) => SCHOOL_KINDS.some((kind) => kind.key === type)
const schoolIcon = (type: string) =>
  type === 'MILITARY_ACADEMY' ? ('shield-outline' as const) : ('school-outline' as const)

/** 어디서 무엇을 배웠는지 적거나 고치는 아래 창 */
export function EducationSheet({
  personId,
  saved,
  onClose,
}: {
  personId: string
  saved: PersonEducation | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState<PickedSchool | null>(
    saved?.organization ? { ...saved.organization, kind: '' } : null,
  )
  const [picking, setPicking] = useState(false)
  const [major, setMajor] = useState(saved?.major ?? '')
  const [department, setDepartment] = useState(saved?.department ?? '')
  const [classNumber, setClassNumber] = useState(saved?.classNumber?.toString() ?? '')
  const [degree, setDegree] = useState(saved?.degree ?? null)
  const [status, setStatus] = useState(saved?.status ?? null)
  const [notes, setNotes] = useState(saved?.notes ?? '')
  const [firstStart] = useState(() =>
    toKnownDateField(saved?.startDate, saved?.startDatePrecision),
  )
  const [firstEnd] = useState(() =>
    toKnownDateField(saved?.endDate, saved?.endDatePrecision),
  )
  const [start, setStart] = useState(firstStart)
  const [end, setEnd] = useState(firstEnd)

  const organizationsQuery = useQuery({
    queryKey: qk.organizations,
    queryFn: () => organizationsApi.list(),
  })
  const kind =
    organizationsQuery.data?.find((item) => item.id === picked?.id)?.type ??
    picked?.kind ??
    ''

  const startIso = isoPayload(start)
  const endIso = isoPayload(end)
  // '1893년 9월 ~ 1893년'처럼 한쪽만 더 자세하면 둘 다 아는 데까지만 견준다
  const known = Math.min(startIso.known, endIso.known)
  const isReversed =
    known > 0 && endIso.iso!.slice(0, known) < startIso.iso!.slice(0, known)
  const problem =
    (start === firstStart ? null : isoDateProblem(start, '들어간')) ??
    (end === firstEnd ? null : isoDateProblem(end, '마친')) ??
    (isReversed ? '마친 때가 들어간 때보다 앞서요.' : null)

  const write = (organizationId: string) => {
    const input: PersonEducationInput = {
      organizationId,
      major: major.trim() || null,
      department: department.trim() || null,
      classNumber: numberOf(classNumber),
      degree,
      status,
      notes: notes.trim() || null,
      // 손대지 않은 날짜는 보내지 않아 적힌 그대로 둔다
      ...(start === firstStart
        ? {}
        : { startDate: startIso.iso, startDatePrecision: startIso.precision }),
      ...(end === firstEnd
        ? {}
        : { endDate: endIso.iso, endDatePrecision: endIso.precision }),
    }
    return saved
      ? educationsApi.update(saved.id, input)
      : educationsApi.create(personId, input)
  }

  const save = async () => {
    if (!picked) throw new Error('학교를 골라 주세요.')
    if (picked.id) return write(picked.id)
    const created = await organizationsApi.create({
      name: picked.name,
      type: picked.kind as SchoolType,
    })
    try {
      return await write(created.id)
    } catch (err) {
      // 적지 못했으면 방금 올린 학교만 덩그러니 남지 않게 거둔다
      await organizationsApi.remove(created.id).catch(() => undefined)
      throw err
    } finally {
      await queryClient.invalidateQueries({ queryKey: qk.organizations })
    }
  }

  return (
    <RecordSheet
      title={saved ? '배운 곳 고치기' : '배운 곳 적기'}
      savedName={saved ? schoolNameOf(saved) : null}
      incomplete={!picked}
      problem={problem}
      onSave={save}
      onRemove={async () => saved && educationsApi.remove(saved.id)}
      onClose={onClose}
    >
      {picked ? (
        <PickRow
          mark={<RowIcon name={schoolIcon(kind)} />}
          label="학교"
          value={picked.name}
          onPress={() => setPicking(true)}
        />
      ) : (
        <DashedSlot
          icon="school-outline"
          label="학교"
          hint="대학, 사관학교, 서원, 수도원 학교…"
          onPress={() => setPicking(true)}
        />
      )}
      {picked && !picked.id ? (
        <SheetGroup label="어떤 학교인가요" hint="학교 목록에도 새로 올라가요">
          {SCHOOL_KINDS.map((item) => (
            <ChoiceChip
              key={item.key}
              label={item.label}
              selected={picked.kind === item.key}
              onPress={() => setPicked({ ...picked, kind: item.key })}
            />
          ))}
        </SheetGroup>
      ) : null}

      <View style={styles.dates}>
        <DateLine adOnly label="입학" value={start} onChange={setStart} />
        <DateLine adOnly label="졸업" value={end} onChange={setEnd} />
        <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
          {keepWords('아는 데까지만 적어도 돼요. 해만 적어도 괜찮아요.')}
        </Text>
      </View>

      <LineField
        first
        label="무엇을 배웠나요"
        value={major}
        onChangeText={setMajor}
        maxLength={200}
        placeholder="예: 물리학, 기병 전술"
      />
      {saved?.department ? (
        <LineField
          first
          label="학과"
          value={department}
          onChangeText={setDepartment}
          maxLength={200}
        />
      ) : null}
      {kind === 'MILITARY_ACADEMY' || saved?.classNumber ? (
        <LineField
          first
          label="몇 기였나요"
          value={classNumber}
          onChangeText={(next) =>
            setClassNumber(next.replace(/[^0-9]/g, '').slice(0, 4))
          }
          keyboardType="number-pad"
          placeholder="숫자만"
        />
      ) : null}
      <SheetGroup label="어떻게 마쳤나요">
        {statusChoices(saved?.status).map((item) => (
          <ChoiceChip
            key={item}
            label={item}
            selected={status === item}
            onPress={() => setStatus((previous) => (previous === item ? null : item))}
          />
        ))}
      </SheetGroup>
      <SheetGroup label="받은 학위">
        {degreeChoices(saved?.degree).map((item) => (
          <ChoiceChip
            key={item}
            label={item}
            selected={degree === item}
            onPress={() => setDegree((previous) => (previous === item ? null : item))}
          />
        ))}
      </SheetGroup>
      <LineField
        first
        label="학창 시절 이야기"
        value={notes}
        onChangeText={setNotes}
        placeholder="예: 세 번 만에 입학시험에 붙었다"
      />

      {picking ? (
        <SchoolPicker
          selectedId={picked?.id}
          organizations={organizationsQuery.data ?? []}
          onPick={setPicked}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </RecordSheet>
  )
}

/** 처음엔 학교만 보이고, 이름을 찾으면 교단처럼 가르치던 다른 곳도 뒤에 나온다 */
function SchoolPicker({
  selectedId,
  organizations,
  onPick,
  onClose,
}: {
  selectedId?: string | null
  organizations: readonly OrganizationItem[]
  onPick: (school: PickedSchool) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const wanted = plain(query)
  const found = organizations
    .filter((item) =>
      wanted
        ? [item.name, item.shortName, item.localName].some(
            (name) => name && plain(name).includes(wanted),
          )
        : isSchool(item.type),
    )
    .sort(
      (left, right) =>
        Number(isSchool(right.type)) - Number(isSchool(left.type)) ||
        left.name.localeCompare(right.name, 'ko'),
    )
  return (
    <EntityPickerModal
      visible
      title="어디서 배웠나요?"
      allowClear={false}
      placeholder="학교 이름으로 찾기"
      emptyTitle={wanted ? undefined : '아직 올린 학교가 없어요'}
      emptyDescription={wanted ? undefined : '위에 이름을 적으면 바로 올릴 수 있어요.'}
      searchQuery={query}
      onSearchQueryChange={setQuery}
      selectedId={selectedId}
      options={found.map((item) => ({
        id: item.id,
        label: item.name,
        subtitle: [
          SCHOOL_KINDS.find((kind) => kind.key === item.type)?.label ?? '학교가 아닌 곳',
          item.shortName ?? item.localName,
        ]
          .filter(Boolean)
          .join(' · '),
        leading: (
          <RowIcon name={isSchool(item.type) ? schoolIcon(item.type) : 'business-outline'} />
        ),
      }))}
      onSelect={(option) => {
        const school = found.find((item) => item.id === option?.id)
        if (school) onPick({ id: school.id, name: school.name, kind: school.type })
      }}
      onCreate={(name) => onPick({ id: null, name, kind: guessSchoolKind(name) })}
      onClose={onClose}
    />
  )
}

/** 띄어쓰기와 대소문자를 가리지 않고 견준다 */
const plain = (name: string) => name.normalize('NFC').replace(/\s+/g, '').toLowerCase()

const styles = StyleSheet.create({ dates: { gap: 10 } })
