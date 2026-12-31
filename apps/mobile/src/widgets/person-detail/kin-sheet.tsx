import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { personsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import type {
  FamilyLinkInput,
  Person,
  PersonDetail,
  SpouseMeta,
} from '@/src/shared/api/types'
import { formatPersonLifespan } from '@/src/shared/lib/date'
import { datePayload, dateProblem, toDateField } from '@/src/shared/lib/date-field'
import { haptics } from '@/src/shared/lib/haptics'
import { formatPersonDisplayName, keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { DateLine } from '@/src/shared/ui/date-line'
import { showDialog } from '@/src/shared/ui/dialog'
import { ChoiceChip, LineField, SheetButton } from '@/src/shared/ui/form-fields'
import { AvatarThumb } from '@/src/shared/ui/primitives'
import { SheetGroup, SheetSubject } from '@/src/shared/ui/sheet-group'
import {
  isGender,
  type KinChoice,
  type KinRole,
  MARRIAGE_END_REASONS,
  MARRIAGE_RANKS,
  replacedParentNotes,
  sharedParentNames,
  SIBLING_LINEAGES,
  siblingProblem,
  type SiblingLineage,
  type SpouseRelation,
  unlinkNotice,
} from './kin.lib'

export type KinTarget =
  | { role: KinRole; choice: KinChoice }
  | { role: 'spouse'; saved: SpouseRelation }

/** 고른 사람과 어떤 사이인지 정하고 잇는 아래 창. 배우자는 나중에 고칠 때도 쓴다 */
export function KinSheet({
  person,
  persons,
  target,
  onClose,
}: {
  person: PersonDetail
  persons: readonly Person[]
  target: KinTarget
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const { role } = target
  const saved = 'saved' in target ? target.saved : null
  const chosen = 'choice' in target ? target.choice.person : null
  const isNew = 'choice' in target && !chosen
  const name = saved?.spouse
    ? formatPersonDisplayName(saved.spouse)
    : 'choice' in target
      ? target.choice.name
      : '이름 없음'
  const isParent = role === 'father' || role === 'mother'
  const bloodTaken =
    role === 'father'
      ? Boolean(person.fatherId)
      : role === 'mother' && Boolean(person.motherId)
  const adoptiveTaken =
    role === 'father'
      ? Boolean(person.adoptiveFatherId ?? person.adoptiveFather)
      : role === 'mother' && Boolean(person.adoptiveMotherId ?? person.adoptiveMother)

  const [isAdoptive, setIsAdoptive] = useState(bloodTaken)
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | null>(null)
  const [parentSide, setParentSide] = useState<'father' | 'mother' | null>(
    isGender(person, 'MALE') ? 'father' : isGender(person, 'FEMALE') ? 'mother' : null,
  )
  const [otherParentId, setOtherParentId] = useState<string | null>(null)
  const [lineage, setLineage] = useState<SiblingLineage>('FULL')
  const [rank, setRank] = useState<string | null>(saved?.marriageRank ?? null)
  const [endReason, setEndReason] = useState<string | null>(
    saved?.marriageEndReason ?? null,
  )
  const [note, setNote] = useState(saved?.note ?? '')
  const [firstStart] = useState(() =>
    toDateField(
      saved && {
        era: saved.marriageStartEra,
        year: saved.marriageStartYear,
        month: saved.marriageStartMonth,
        day: saved.marriageStartDay,
      },
      saved?.marriageStartDate,
    ),
  )
  const [firstEnd] = useState(() =>
    toDateField(
      saved && {
        era: saved.marriageEndEra,
        year: saved.marriageEndYear,
        month: saved.marriageEndMonth,
        day: saved.marriageEndDay,
      },
      saved?.marriageEndDate,
    ),
  )
  const [start, setStart] = useState(firstStart)
  const [end, setEnd] = useState(firstEnd)

  const nameOf = (id: string) => {
    if (id === person.id) return formatPersonDisplayName(person)
    const found = persons.find((item) => item.id === id)
    return found ? formatPersonDisplayName(found) : '이미 이어진 사람'
  }
  const spouses = (person.spouseRelations ?? []).flatMap((relation) =>
    relation.spouse && relation.spouse.id !== chosen?.id ? [relation.spouse] : [],
  )
  // 이미 다른 한쪽 부모가 있는 아이에게는 다시 묻지 않는다
  const otherParentKnown =
    parentSide === 'mother'
      ? Boolean(isAdoptive ? chosen?.adoptiveFatherId : chosen?.fatherId)
      : Boolean(isAdoptive ? chosen?.adoptiveMotherId : chosen?.motherId)

  const linkInput = (): Omit<FamilyLinkInput, 'targetId'> => {
    if (role === 'father') return { kind: isAdoptive ? 'adoptiveFather' : 'father' }
    if (role === 'mother') return { kind: isAdoptive ? 'adoptiveMother' : 'mother' }
    if (role === 'child')
      return {
        kind: 'child',
        isAdoptive,
        parentSlot: parentSide ?? undefined,
        otherParentId: otherParentKnown ? undefined : (otherParentId ?? undefined),
      }
    if (role === 'sibling') return { kind: 'sibling', siblingLineage: lineage }
    return { kind: 'spouse', ...spouseChanges() }
  }

  /** 손댄 칸만 보낸다 — 그대로 둔 날짜는 저장된 정밀도를 지킨다 */
  const spouseChanges = (): SpouseMeta => ({
    ...(rank !== (saved?.marriageRank ?? null) ? { marriageRank: rank } : {}),
    ...(start !== firstStart ? { marriageStart: datePayload(start) } : {}),
    ...(end !== firstEnd ? { marriageEnd: datePayload(end) } : {}),
    ...(endReason !== (saved?.marriageEndReason ?? null)
      ? { marriageEndReason: endReason }
      : {}),
    ...(note.trim() !== (saved?.note ?? '').trim()
      ? { note: note.trim() || null }
      : {}),
  })

  const newPersonGender = (): string | null => {
    if (role === 'father') return 'MALE'
    if (role === 'mother') return 'FEMALE'
    if (role === 'spouse') {
      if (isGender(person, 'MALE')) return 'FEMALE'
      return isGender(person, 'FEMALE') ? 'MALE' : null
    }
    return gender
  }

  const mutation = useMutation({
    mutationFn: async (removing: boolean) => {
      if (saved?.spouse) {
        return removing
          ? personsApi.unlinkFamily(person.id, 'spouse', saved.spouse.id)
          : personsApi.updateSpouse(person.id, saved.spouse.id, spouseChanges())
      }
      if (chosen) {
        return personsApi.linkFamily(person.id, { ...linkInput(), targetId: chosen.id })
      }
      const isOldNation = Boolean(person.country?.isHistorical)
      const created = await personsApi.create({
        name,
        gender: newPersonGender(),
        countryId: isOldNation ? null : (person.country?.id ?? null),
        historicalCountryId: isOldNation ? (person.country?.id ?? null) : null,
      })
      try {
        return await personsApi.linkFamily(person.id, {
          ...linkInput(),
          targetId: created.id,
        })
      } catch (err) {
        // 잇지 못했으면 방금 올린 이름만 덩그러니 남지 않게 거둔다
        await personsApi.remove(created.id).catch(() => undefined)
        throw err
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: qk.persons.all })
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('가족을 잇지 못했어요', formatErrorMessage(err))
    },
  })

  const problem =
    role === 'sibling'
      ? siblingProblem(lineage, person, chosen)
      : role === 'spouse'
        ? (dateProblem(start, '혼인한') ?? dateProblem(end, '끝난'))
        : role === 'child' && !parentSide
          ? '이 인물이 아버지인지 어머니인지 골라 주세요.'
          : null
  const notes = replacedParentNotes(linkInput(), person, chosen, nameOf)
  const shared =
    role === 'sibling' && !problem
      ? sharedParentNames(lineage, person, chosen, nameOf)
      : []
  const busy = mutation.isPending
  const portrait = saved?.spouse?.profileImageUrl ?? chosen?.profileImageUrl

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={saved ? '혼인 고치기' : '가족 잇기'}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {problem ? (
            <Text style={[Typography.bodySm, { color: colors.status.danger }]}>
              {keepWords(problem)}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {saved ? (
              <View style={styles.flex}>
                <SheetButton
                  label="빼기"
                  tone="quiet"
                  disabled={busy}
                  onPress={() =>
                    showDialog('배우자에서 뺄까요?', unlinkNotice('spouse', name), [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '빼기',
                        style: 'destructive',
                        onPress: () => mutation.mutate(true),
                      },
                    ])
                  }
                />
              </View>
            ) : null}
            <View style={styles.flex}>
              <SheetButton
                label={saved ? '고치기' : '잇기'}
                loading={busy}
                disabled={Boolean(problem)}
                onPress={() => mutation.mutate(false)}
              />
            </View>
          </View>
        </View>
      }
    >
      <SheetSubject
        mark={<AvatarThumb uri={portrait} name={name} size={52} />}
        title={name}
        detail={
          isNew
            ? '인물 목록에도 새로 올라가요'
            : chosen
              ? formatPersonLifespan(chosen)
              : null
        }
      />

      {isParent || role === 'child' ? (
        <SheetGroup
          label="어떤 사이인가요"
          hint={
            bloodTaken && isParent
              ? '낳아 준 분은 이미 이어져 있어요. 바꾸려면 먼저 빼 주세요.'
              : null
          }
        >
          {isParent && bloodTaken ? null : (
            <ChoiceChip
              label={isParent ? '낳아 준 부모' : '낳은 자녀'}
              selected={!isAdoptive}
              onPress={() => setIsAdoptive(false)}
            />
          )}
          {isParent && adoptiveTaken ? null : (
            <ChoiceChip
              label={isParent ? '길러 준 양부모' : '입양한 자녀'}
              selected={isAdoptive}
              onPress={() => setIsAdoptive(true)}
            />
          )}
        </SheetGroup>
      ) : null}

      {role === 'child' && !person.gender ? (
        <SheetGroup label="이 인물은 아이의 누구인가요">
          <ChoiceChip
            label="아버지"
            selected={parentSide === 'father'}
            onPress={() => setParentSide('father')}
          />
          <ChoiceChip
            label="어머니"
            selected={parentSide === 'mother'}
            onPress={() => setParentSide('mother')}
          />
        </SheetGroup>
      ) : null}

      {role === 'child' && !otherParentKnown && spouses.length > 0 ? (
        <SheetGroup
          label={parentSide === 'mother' ? '아버지는 누구인가요' : '어머니는 누구인가요'}
          hint="모르면 비워 두어도 돼요"
        >
          {spouses.map((spouse) => (
            <ChoiceChip
              key={spouse.id}
              label={formatPersonDisplayName(spouse)}
              selected={otherParentId === spouse.id}
              onPress={() =>
                setOtherParentId((previous) =>
                  previous === spouse.id ? null : spouse.id,
                )
              }
            />
          ))}
        </SheetGroup>
      ) : null}

      {role === 'sibling' ? (
        <SheetGroup
          label="어떤 사이인가요"
          hint={
            shared.length > 0 ? `${shared.join(' · ')} 아래 함께 놓여요` : null
          }
        >
          {SIBLING_LINEAGES.map((item) => (
            <ChoiceChip
              key={item.key}
              label={item.label}
              selected={lineage === item.key}
              onPress={() => setLineage(item.key)}
            />
          ))}
        </SheetGroup>
      ) : null}

      {isNew && (role === 'child' || role === 'sibling') ? (
        <SheetGroup label="성별">
          {(['MALE', 'FEMALE'] as const).map((item) => (
            <ChoiceChip
              key={item}
              label={item === 'MALE' ? '남성' : '여성'}
              selected={gender === item}
              onPress={() => setGender((previous) => (previous === item ? null : item))}
            />
          ))}
        </SheetGroup>
      ) : null}

      {role === 'spouse' ? (
        <>
          <View style={styles.dates}>
            <DateLine label="혼인" value={start} onChange={setStart} />
            <DateLine label="끝" value={end} onChange={setEnd} />
          </View>
          <SheetGroup label="어떻게 끝났나요">
            {MARRIAGE_END_REASONS.map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.label}
                selected={endReason === item.key}
                onPress={() =>
                  setEndReason((previous) => (previous === item.key ? null : item.key))
                }
              />
            ))}
          </SheetGroup>
          <SheetGroup label="어떤 혼인이었나요" hint="왕실처럼 자리가 나뉘던 때만 골라 주세요">
            {MARRIAGE_RANKS.map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.label}
                selected={rank === item.key}
                onPress={() =>
                  setRank((previous) => (previous === item.key ? null : item.key))
                }
              />
            ))}
          </SheetGroup>
          <LineField
            first
            label="혼인 이야기"
            value={note}
            onChangeText={setNote}
            placeholder="예: 지참금으로 프로방스를 얻었다"
          />
        </>
      ) : null}

      {notes.map((line) => (
        <Text key={line} style={[Typography.bodySm, { color: colors.status.danger }]}>
          {keepWords(line)}
        </Text>
      ))}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: 10 },
  buttons: { flexDirection: 'row', gap: 10 },
  dates: { gap: 10 },
})
