import React from 'react'
import { FlatList, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import { RecordThumb } from '@/src/entities/recent/record-thumb'
import { nav } from '@/src/shared/lib/nav'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { ListRow, RowDivider } from '@/src/shared/ui/list-row'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeader,
} from '@/src/shared/ui/primitives'
import { useCare } from '@/src/widgets/care/use-care'

/** 비어 있는 칸 하나를 차례로 채워 가는 목록 — 채우고 돌아오면 줄이 빠진다 */
export default function CareGapScreen() {
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ gap: string }>()
  const { gaps, error, retry } = useCare()
  const gap = gaps?.find((entry) => entry.key === params.gap)

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg.canvas }]}
    >
      <ScreenHeader
        title={gap ? `${gap.label} ${gap.records.length.toLocaleString()}${gap.unit} 남음` : '비어 있는 칸'}
        subtitle={gap?.hint}
        onBack={() => nav.back()}
      />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : !gaps ? (
        <LoadingState label="빈 칸을 세고 있어요" />
      ) : (
        <FlatList
          data={gap?.records ?? []}
          keyExtractor={(record) => record.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={RowDivider}
          ListEmptyComponent={<EmptyState title="다 채웠어요" />}
          renderItem={({ item }) => (
            <ListRow
              leading={<RecordThumb {...item} />}
              title={item.title}
              titleLines={2}
              meta={item.note}
              onPress={item.open}
            />
          )}
        />
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { paddingTop: 4, paddingBottom: 48 },
})
