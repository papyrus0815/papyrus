import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { EventObservation } from '@/src/shared/api/event-extras.types'
import { observationsApi, qk } from '@/src/shared/api/endpoints'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { showDialog } from '@/src/shared/ui/dialog'
import {
  ChoiceChip,
  LineField,
  SheetButton,
  TextAddButton,
} from '@/src/shared/ui/form-fields'
import {
  formatObservation,
  getUnitSuffix,
  listWritableMetrics,
  type MetricSubject,
} from './outcome.lib'

const onlyNumber = (text: string) => text.replace(/[^0-9.]/g, '')
/** 1200000 → 1,200,000 — 소수점 뒤는 그대로 둔다 */
const withCommas = (text: string) => {
  const [whole, ...fraction] = text.split('.')
  return [whole.replace(/\B(?=(\d{3})+$)/g, ','), ...fraction].join('.')
}
const toAmount = (text: string) => {
  const amount = Number(text)
  return text.trim() && Number.isFinite(amount) ? String(amount) : null
}

/** 병력·사상자 같은 수치를 적거나 고치는 아래 창. 열 때마다 새로 그린다(key) */
export function NumberSheet({
  eventId,
  subjects,
  editing,
  onClose,
}: {
  eventId: string
  subjects: readonly MetricSubject[]
  /** 고치는 중인 수치 — 없으면 새로 적는다 */
  editing: EventObservation | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const [subjectId, setSubjectId] = useState(
    editing?.subjectId ?? subjects[0]?.subjectId ?? '',
  )
  const [metricKey, setMetricKey] = useState(editing?.metric.key ?? '')
  const [showAllMetrics, setShowAllMetrics] = useState(false)
  const [showCountries, setShowCountries] = useState(false)
  const [amount, setAmount] = useState(editing?.low ?? editing?.value ?? '')
  const [upper, setUpper] = useState(editing?.high ?? '')
  const [approx, setApprox] = useState(editing?.approx ?? false)
  const [atLeast, setAtLeast] = useState(editing?.atLeast ?? false)
  const [qualifier, setQualifier] = useState(editing?.qualifier ?? '')

  const metricsQuery = useQuery({
    queryKey: qk.metricDefinitions,
    queryFn: () => observationsApi.getMetrics(),
    staleTime: Infinity,
    enabled: !editing,
  })
  const { common, rest } = listWritableMetrics(metricsQuery.data ?? [])
  const metric =
    editing?.metric ??
    [...common, ...rest].find((item) => item.key === metricKey) ??
    null
  const unit = metric ? getUnitSuffix(metric).trim() : ''

  const low = toAmount(amount)
  const high = atLeast ? null : toAmount(upper)
  const isBackwards = low !== null && high !== null && Number(low) > Number(high)
  const canSave = Boolean(metric && subjectId && low !== null && !isBackwards)

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: qk.events.observations(eventId) })

  const saveMutation = useMutation({
    mutationFn: async () => {
      // 범위와 함께 적혀 있던 가운데 값은 새 범위 안에 있으면 그대로 둔다
      const kept =
        editing?.value && editing.low !== null && low !== null && high !== null &&
        Number(editing.value) >= Number(low) &&
        Number(editing.value) <= Number(high)
          ? editing.value
          : null
      const input = {
        value: high === null ? low : kept,
        low: high === null ? null : low,
        high,
        approx,
        atLeast,
        qualifier: qualifier.trim() || null,
      }
      if (editing) return observationsApi.update(editing.id, input)
      const subject = subjects.find((item) => item.subjectId === subjectId)
      if (!subject || !metric) throw new Error('무엇의 수치인지 골라 주세요.')
      return observationsApi.create({
        ...input,
        subjectType: subject.subjectType,
        subjectId: subject.subjectId,
        metricKey: metric.key,
      })
    },
    onSuccess: async () => {
      await refresh()
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('수치를 적지 못했어요', formatErrorMessage(err))
    },
  })

  const removeMutation = useMutation({
    mutationFn: () => observationsApi.remove(editing!.id),
    onSuccess: async () => {
      await refresh()
      haptics.success()
      onClose()
    },
    onError: (err) => {
      haptics.error()
      showDialog('수치를 지우지 못했어요', formatErrorMessage(err))
    },
  })

  const shownSubjects = showCountries
    ? subjects
    : subjects.filter((item) => item.subjectType !== 'EVENT_PARTICIPANT')
  const editingSubject = subjects.find(
    (item) => item.subjectId === editing?.subjectId,
  )
  const busy = saveMutation.isPending || removeMutation.isPending

  return (
    <BottomSheet
      visible
      closable={!busy}
      title={
        editing
          ? [editingSubject?.label, editing.metric.name].filter(Boolean).join(' · ')
          : '수치 적기'
      }
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          {editing ? (
            <View style={styles.flex}>
              <SheetButton
                label="지우기"
                tone="quiet"
                disabled={busy}
                onPress={() =>
                  showDialog(
                    '이 수치를 지울까요?',
                    `${editing.metric.name} ${formatObservation(editing)} — 지우면 되돌릴 수 없어요.`,
                    [
                      { text: '그냥 둘래요', style: 'cancel' },
                      {
                        text: '지우기',
                        style: 'destructive',
                        onPress: () => removeMutation.mutate(),
                      },
                    ],
                  )
                }
              />
            </View>
          ) : null}
          <View style={styles.flex}>
            <SheetButton
              label={editing ? '고치기' : '적어 두기'}
              loading={saveMutation.isPending}
              disabled={!canSave || busy}
              onPress={() => saveMutation.mutate()}
            />
          </View>
        </View>
      }
    >
      {editing ? null : (
        <>
          <Group label="누구의 수치인가요">
            {shownSubjects.map((subject) => (
              <ChoiceChip
                key={subject.subjectId}
                label={subject.label}
                color={subject.color}
                selected={subject.subjectId === subjectId}
                onPress={() => setSubjectId(subject.subjectId)}
              />
            ))}
            {shownSubjects.length < subjects.length ? (
              <TextAddButton
                label="나라별로 적기"
                onPress={() => setShowCountries(true)}
              />
            ) : null}
          </Group>
          <Group label="무엇을 센 건가요">
            {(showAllMetrics ? [...common, ...rest] : common).map((item) => (
              <ChoiceChip
                key={item.key}
                label={item.name}
                selected={item.key === metricKey}
                onPress={() => setMetricKey(item.key)}
              />
            ))}
            {!showAllMetrics && rest.length > 0 ? (
              <TextAddButton
                label="더 보기"
                onPress={() => setShowAllMetrics(true)}
              />
            ) : null}
          </Group>
        </>
      )}

      <View>
        <LineField
          first
          label={unit ? `얼마나 (${unit})` : '얼마나'}
          value={withCommas(amount)}
          onChangeText={(text) => setAmount(onlyNumber(text))}
          keyboardType="decimal-pad"
          placeholder="숫자만 적어 주세요"
        />
        {atLeast ? null : (
          <LineField
            label="많게는 (범위로 전해질 때만)"
            value={withCommas(upper)}
            onChangeText={(text) => setUpper(onlyNumber(text))}
            keyboardType="decimal-pad"
            placeholder="비워 두어도 돼요"
          />
        )}
        <LineField
          label="덧붙일 말"
          value={qualifier}
          onChangeText={setQualifier}
          placeholder="예: 후방 부대는 뺀 수"
        />
      </View>
      {isBackwards ? (
        <Text style={[Typography.bodySm, { color: colors.text.danger }]}>
          많게는 적은 수가 앞의 수보다 작아요
        </Text>
      ) : null}
      <View style={styles.chips}>
        <ChoiceChip
          label="어림한 수"
          selected={approx}
          onPress={() => setApprox((prev) => !prev)}
        />
        <ChoiceChip
          label="적어도 이만큼"
          selected={atLeast}
          onPress={() => setAtLeast((prev) => !prev)}
        />
      </View>
    </BottomSheet>
  )
}

function Group({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.group}>
      <Text style={[Typography.titleSm, { color: colors.text.muted }]}>
        {label}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  group: { gap: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
})
