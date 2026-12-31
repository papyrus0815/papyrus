import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { formatErrorMessage } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { SheetButton } from '@/src/shared/ui/form-fields'

export interface CandidateReview {
  name: string
  /** 이름 아래 한 줄 — 생몰년·나라처럼 짧은 것 */
  facts: (string | null | undefined)[]
  story?: string | null
  /** 알고 보니 이미 등록된 기록이면 새로 만들지 않고 잇기만 한다 */
  isExisting?: boolean
  register: () => Promise<void>
}

export interface CandidateReviewTarget {
  /** 창 제목 — '이 인물을 등록할까요?' */
  question: string
  name: string
  prepare: () => Promise<CandidateReview>
}

/** AI가 찾은 기록을 등록하기 전에 무엇이 들어가는지 읽어 보는 창 */
export function CandidateReviewSheet({
  target,
  onClose,
}: {
  target: CandidateReviewTarget | null
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [review, setReview] = useState<CandidateReview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [registering, setRegistering] = useState(false)
  // 창을 닫거나 다른 기록을 열면 앞서 떠난 요청의 답은 버린다
  const requestRef = useRef(0)

  const load = async (current: CandidateReviewTarget) => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setReview(null)
    setError(null)
    try {
      const prepared = await current.prepare()
      if (requestRef.current === requestId) setReview(prepared)
    } catch (err) {
      if (requestRef.current === requestId) setError(formatErrorMessage(err))
    }
  }

  useEffect(() => {
    if (target) void load(target)
    else requestRef.current += 1
  }, [target])

  const register = async () => {
    if (!review || registering) return
    haptics.medium()
    setRegistering(true)
    setError(null)
    try {
      await review.register()
      haptics.success()
      onClose()
    } catch (err) {
      haptics.error()
      setError(formatErrorMessage(err))
    } finally {
      setRegistering(false)
    }
  }

  const close = () => {
    if (!registering) onClose()
  }
  const facts = (review?.facts ?? []).filter(Boolean).join(' · ')

  return (
    <BottomSheet
      visible={target !== null}
      title={
        review?.isExisting ? '이미 등록된 기록이에요' : (target?.question ?? '')
      }
      onClose={close}
      footer={
        <View style={styles.actions}>
          <View style={styles.side}>
            <SheetButton
              tone="quiet"
              label="취소"
              disabled={registering}
              onPress={close}
            />
          </View>
          <View style={styles.main}>
            {error && !review ? (
              <SheetButton
                label="다시 찾기"
                onPress={() => target && void load(target)}
              />
            ) : (
              <SheetButton
                label={
                  registering
                    ? '넣는 중'
                    : review?.isExisting
                      ? '사건에 넣기'
                      : '등록하고 넣기'
                }
                loading={registering}
                disabled={!review}
                onPress={() => void register()}
              />
            )}
          </View>
        </View>
      }
    >
      <View style={styles.content}>
        <Text style={[Typography.titleXl, { color: colors.text.primary }]}>
          {keepWords(review?.name ?? target?.name ?? '')}
        </Text>
        {facts ? (
          <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
            {keepWords(facts)}
          </Text>
        ) : null}
        {review?.story ? (
          <Text
            style={[Typography.bodyMd, styles.story, { color: colors.text.secondary }]}
          >
            {keepWords(review.story)}
          </Text>
        ) : null}
        {!review && !error ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={colors.brand.primary} />
            <Text style={[Typography.bodyMd, { color: colors.text.muted }]}>
              들어갈 내용을 찾아보고 있어요
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text style={[Typography.bodyMd, { color: colors.text.danger }]}>
            {keepWords(error)}
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  content: { gap: 6, minHeight: 120 },
  story: { marginTop: 8 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10 },
  side: { flex: 1 },
  main: { flex: 2 },
})
