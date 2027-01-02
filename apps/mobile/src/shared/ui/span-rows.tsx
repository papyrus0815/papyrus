import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@/src/shared/theme/theme-provider'
import { Space, Typography } from '@/src/shared/theme/tokens'
import { ListRow, RowGroup } from './list-row'

export interface SpanRow {
  key: string
  title: string
  meta: string
  detail?: string | null
  leading: React.ReactNode
  /** 기원전은 음수. 언제인지 모르면 null */
  start: number | null
  /** 아직 이어지거나 끝을 모르면 null */
  end: number | null
  onPress: () => void
}

const yearText = (year: number) => (year < 0 ? `기원전 ${-year}` : String(year))

/** 언제 얼마나 이어졌는지 줄마다 막대로 견주는 목록 */
export function SpanRows({
  rows,
  firstVisible = 8,
}: {
  rows: readonly SpanRow[]
  firstVisible?: number
}) {
  const { colors } = useTheme()
  const thisYear = new Date().getFullYear()
  const known = rows.filter((row) => row.start !== null)
  const first = Math.min(...known.map((row) => row.start!))
  const last = Math.max(...known.map((row) => row.end ?? thisYear))
  const width = Math.max(1, last - first)
  const percent = (years: number) => `${(years / width) * 100}%` as const
  const comparable = known.length > 1
  return (
    <>
      {comparable ? (
        <View style={styles.axis}>
          <Text style={[Typography.micro, { color: colors.text.muted }]}>{yearText(first)}</Text>
          <Text style={[Typography.micro, { color: colors.text.muted }]}>{yearText(last)}</Text>
        </View>
      ) : null}
      <RowGroup
        items={rows}
        keyOf={(row) => row.key}
        firstVisible={firstVisible}
        renderRow={(row) => (
          <View>
            <ListRow
              leading={row.leading}
              title={row.title}
              meta={row.meta}
              detail={row.detail}
              onPress={row.onPress}
            />
            {comparable && row.start !== null ? (
              <View style={[styles.track, { backgroundColor: colors.bg.subtle }]}>
                <View
                  style={[
                    styles.bar,
                    {
                      marginLeft: percent(row.start - first),
                      width: percent(
                        Math.max((row.end ?? thisYear) - row.start, width / 50),
                      ),
                      backgroundColor: colors.brand.primary,
                    },
                  ]}
                />
              </View>
            ) : null}
          </View>
        )}
      />
    </>
  )
}

const ROW_INDENT = 56

const styles = StyleSheet.create({
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginLeft: ROW_INDENT,
    marginBottom: -8,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: -3,
    marginBottom: 14,
    marginLeft: Space.lg + ROW_INDENT,
    marginRight: Space.lg,
  },
  bar: { height: 6, borderRadius: 3 },
})
