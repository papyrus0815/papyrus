import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { DEATH_TYPE_LABELS } from '@/src/shared/lib/person-labels'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import {
  DateLine,
  type HistoricalDateFieldValue,
} from '@/src/shared/ui/date-line'
import { DetailSection } from '@/src/shared/ui/detail-section'
import { ChoiceChip, FieldLabel, LineField } from '@/src/shared/ui/form-fields'
import { livedYears, type PersonDraft } from './person-draft'

/** 태어나서 떠날 때까지 */
export function LifeStep({
  draft,
  aiFilled,
  onPatch,
}: {
  draft: PersonDraft
  aiFilled: ReadonlySet<string>
  onPatch: (partial: Partial<PersonDraft>) => void
}) {
  const { colors } = useTheme()
  const lived = livedYears(draft)
  return (
    <>
      <DetailSection icon="sunny-outline" title="태어남">
        <DateLine
          hideLabel
          label="태어난 날"
          disabled={draft.birth.isUnknown}
          value={draft.birth}
          onChange={(birth) => onPatch({ birth })}
        />
        <View style={styles.chips}>
          <CertaintyChips
            value={draft.birth}
            onChange={(birth) => onPatch({ birth })}
          />
        </View>
        <LineField
          label="태어난 곳"
          aiFilled={aiFilled.has('태어난 곳')}
          value={draft.birthPlace}
          onChangeText={(birthPlace) => onPatch({ birthPlace })}
          placeholder="예: 한성부 건천동"
        />
      </DetailSection>

      <DetailSection icon="moon-outline" title="세상을 떠남">
        <DateLine
          hideLabel
          label="떠난 날"
          disabled={draft.isAlive || draft.death.isUnknown}
          value={draft.death}
          onChange={(death) => onPatch({ death })}
        />
        <View style={styles.chips}>
          <ChoiceChip
            label="지금 살아 있음"
            selected={draft.isAlive}
            onPress={() => onPatch({ isAlive: !draft.isAlive })}
          />
          {draft.isAlive ? null : (
            <CertaintyChips
              value={draft.death}
              onChange={(death) => onPatch({ death })}
            />
          )}
        </View>
        {draft.isAlive ? null : (
          <>
            {lived && lived.years >= 0 ? (
              <Text style={[Typography.bodySm, { color: colors.text.muted }]}>
                {lived.isExact
                  ? `만 ${lived.years}세까지 살았어요`
                  : `약 ${lived.years}년을 살았어요`}
              </Text>
            ) : null}
            <View>
              <LineField
                label="떠난 곳"
                aiFilled={aiFilled.has('떠난 곳')}
                value={draft.deathPlace}
                onChangeText={(deathPlace) => onPatch({ deathPlace })}
                placeholder="예: 노량 앞바다"
              />
              <LineField
                label="떠난 까닭"
                aiFilled={aiFilled.has('떠난 까닭')}
                value={draft.deathCause}
                onChangeText={(deathCause) => onPatch({ deathCause })}
                placeholder="예: 왜군의 총탄을 맞음"
              />
            </View>
            <View style={styles.how}>
              <FieldLabel label="어떻게 떠났나요" />
              <View style={styles.chips}>
                {Object.entries(DEATH_TYPE_LABELS).map(([typeKey, label]) => {
                  const selected = draft.deathType === typeKey
                  return (
                    <ChoiceChip
                      key={typeKey}
                      label={label}
                      selected={selected}
                      onPress={() =>
                        onPatch({ deathType: selected ? null : typeKey })
                      }
                    />
                  )
                })}
              </View>
            </View>
          </>
        )}
      </DetailSection>
    </>
  )
}

function CertaintyChips({
  value,
  onChange,
}: {
  value: HistoricalDateFieldValue
  onChange: (next: HistoricalDateFieldValue) => void
}) {
  return (
    <>
      <ChoiceChip
        label="대략"
        selected={Boolean(value.isApproximate)}
        onPress={() =>
          onChange({
            ...value,
            isApproximate: !value.isApproximate,
            isUnknown: false,
          })
        }
      />
      <ChoiceChip
        label="날짜를 모름"
        selected={Boolean(value.isUnknown)}
        onPress={() =>
          onChange({
            ...value,
            isUnknown: !value.isUnknown,
            isApproximate: false,
          })
        }
      />
    </>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  how: { gap: 8 },
})
