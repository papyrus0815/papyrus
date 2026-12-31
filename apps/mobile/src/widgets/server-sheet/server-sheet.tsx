import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/src/entities/session/auth-store'
import { pingApiServer, type ServerPingResult } from '@/src/shared/api/http'
import { haptics } from '@/src/shared/lib/haptics'
import { keepWords } from '@/src/shared/lib/text'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Typography } from '@/src/shared/theme/tokens'
import { BottomSheet } from '@/src/shared/ui/bottom-sheet'
import { LineField, SheetButton } from '@/src/shared/ui/form-fields'

/** 어느 컴퓨터의 기록을 볼지 — 로그인과 내 서재가 함께 쓴다. 열 때만 그려서 늘 지금 주소로 시작한다 */
export function ServerSheet({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme()
  const queryClient = useQueryClient()
  const resolvedApiUrl = useAuthStore((state) => state.resolvedApiUrl)
  const apiHostOverride = useAuthStore((state) => state.apiHostOverride)
  const updateApiHost = useAuthStore((state) => state.updateApiHost)
  const [draft, setDraft] = useState(apiHostOverride ?? '')
  const [pinging, setPinging] = useState(false)
  const [pingResult, setPingResult] = useState<ServerPingResult | null>(null)

  const tryConnect = async () => {
    setPinging(true)
    setPingResult(null)
    try {
      const result = await pingApiServer(draft.trim() || null)
      setPingResult(result)
      if (result.ok) haptics.success()
      else haptics.warning()
    } finally {
      setPinging(false)
    }
  }

  const save = async () => {
    await updateApiHost(draft.trim() || null)
    // 다른 컴퓨터의 기록이 섞여 보이지 않게 새로 불러온다
    void queryClient.invalidateQueries()
    haptics.selection()
    onClose()
  }

  return (
    <BottomSheet
      visible
      title="서버 연결"
      onClose={onClose}
      footer={
        <View style={styles.actions}>
          <View style={styles.flex}>
            <SheetButton
              tone="quiet"
              label={pinging ? '확인하는 중' : '연결해 보기'}
              loading={pinging}
              onPress={() => void tryConnect()}
            />
          </View>
          <View style={styles.flex}>
            <SheetButton
              label="이 주소 쓰기"
              disabled={draft.trim() === (apiHostOverride ?? '')}
              onPress={() => void save()}
            />
          </View>
        </View>
      }
    >
      <Text style={[Typography.bodyMd, { color: colors.text.secondary }]}>
        {keepWords(
          '기록은 컴퓨터의 파피루스 서버에서 가져와요. 비워 두면 앱이 알아서 찾습니다.',
        )}
      </Text>
      <LineField
        first
        label="서버 주소"
        value={draft}
        onChangeText={(nextText) => {
          setDraft(nextText)
          setPingResult(null)
        }}
        placeholder={resolvedApiUrl || '예: 172.30.1.7:8000'}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        multiline={false}
      />
      {pingResult ? (
        <View style={styles.ping}>
          <Ionicons
            name={pingResult.ok ? 'checkmark-circle' : 'alert-circle'}
            size={18}
            color={pingResult.ok ? colors.status.success : colors.status.warning}
          />
          <Text
            style={[Typography.bodyMd, styles.flex, { color: colors.text.primary }]}
          >
            {keepWords(
              pingResult.ok
                ? `잘 연결됐어요 (${(pingResult.latencyMs / 1000).toFixed(2)}초)`
                : '연결되지 않았어요. 컴퓨터의 서버가 켜져 있는지, 같은 와이파이인지 확인해 주세요.',
            )}
          </Text>
        </View>
      ) : null}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  ping: { flexDirection: 'row', gap: 8 },
})
