import React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { EventWeaponsAssistResponse } from '@/src/shared/api/event-extras.types'
import { aiApi, eventsApi, qk, weaponsApi } from '@/src/shared/api/endpoints'
import { getPreferredAiModel } from '@/src/widgets/ai-assist/ai-form-assist'
import { type AiPick, AiPicksSheet } from './ai-picks-sheet'
import {
  formatWeaponCount,
  getWeaponCategoryLabel,
  toWeaponInput,
  WEAPON_KINDS,
  weaponKey,
} from './weapons.lib'

type WeaponSuggestion = EventWeaponsAssistResponse['suggestions'][number]

interface WeaponPick extends AiPick {
  row: WeaponSuggestion
}

const describeWeapon = (row: WeaponSuggestion) =>
  [
    [
      getWeaponCategoryLabel(row.kind, row.category) ?? WEAPON_KINDS[row.kind].label,
      row.countryName,
      (row.introducedYear ?? 0) > 0 ? `${row.introducedYear}년부터` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    [
      row.quantity ? `${formatWeaponCount(row.kind, row.quantity)} 동원` : null,
      row.lost ? `${formatWeaponCount(row.kind, row.lost)} 잃음` : null,
      row.role,
    ]
      .filter(Boolean)
      .join(' · '),
    row.note,
    row.similarName
      ? `목록의 ‘${row.similarName}’와 같은 것인지 봐 주세요`
      : null,
  ]
    .filter(Boolean)
    .join('\n')

/** 양쪽이 무엇으로 싸웠는지 AI가 찾아 주고, 고른 것만 담는다 */
export function WeaponFinder({
  eventId,
  onClose,
}: {
  eventId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()

  const apply = async (picks: readonly WeaponPick[]): Promise<string[]> => {
    const missed: string[] = []
    // 양쪽이 함께 쓴 새 병기는 한 번만 올린다
    const createdIds = new Map<string, string>()
    const findItemId = async (row: WeaponSuggestion) => {
      const nameKey = `${row.kind}:${row.name}`
      const known = row.itemId ?? createdIds.get(nameKey)
      if (known) return known
      const created = await weaponsApi.create({
        kind: row.kind,
        name: row.name,
        ...(row.category ? { category: row.category } : {}),
        ...(row.introducedYear !== null && row.introducedYear > 0
          ? { introducedYear: row.introducedYear }
          : {}),
        ...(row.historicalCountryId
          ? { historicalCountryId: row.historicalCountryId }
          : row.countryId
            ? { countryId: row.countryId }
            : {}),
      })
      createdIds.set(nameKey, created.id)
      return created.id
    }

    // 목록째 보내므로 그사이 바뀐 것을 지우지 않게 새로 읽는다
    const saved = await eventsApi.getSideWeapons(eventId)
    for (const sideId of new Set(picks.map((pick) => pick.row.sideId))) {
      const ofSide = picks.filter((pick) => pick.row.sideId === sideId)
      const rows = (saved[sideId] ?? []).map(toWeaponInput)
      for (const { row, confirmLabel, title } of ofSide) {
        try {
          const input = {
            kind: row.kind,
            itemId: await findItemId(row),
            deployedUnitId: null,
            quantity: row.quantity,
            lost: row.lost,
            role: row.role,
            note: row.note,
          }
          if (!rows.some((existing) => weaponKey(existing) === weaponKey(input)))
            rows.push(input)
        } catch {
          missed.push(confirmLabel ?? title)
        }
      }
      try {
        await eventsApi.syncSideWeapons(eventId, sideId, rows)
      } catch {
        missed.push(
          ...ofSide
            .map((pick) => pick.confirmLabel ?? pick.title)
            .filter((label) => !missed.includes(label)),
        )
      }
    }
    return missed
  }

  return (
    <AiPicksSheet<WeaponPick>
      title="AI가 찾은 병기"
      waiting="무기고를 뒤져 보고 있어요"
      emptyText="더 적을 만한 병기를 찾지 못했어요."
      confirmTitle={(count) => `병기 ${count}개를 담을까요?`}
      hint="이름이나 수가 틀릴 수 있으니 살펴보고 담아 주세요. 목록에 없던 병기는 새로 올라가요."
      load={async () => {
        const answer = await aiApi.suggestWeapons({
          eventId,
          preferredModel: await getPreferredAiModel(),
        })
        const sideIds = [...new Set(answer.suggestions.map((row) => row.sideId))]
        return {
          notice: answer.errorDetail ?? answer.fallbackNotice,
          picks: sideIds.flatMap((sideId) =>
            answer.suggestions
              .filter((row) => row.sideId === sideId)
              .map((row): WeaponPick => ({
                key: row.suggestionKey,
                group: row.sideName,
                title: row.name,
                confirmLabel: `${row.sideName} · ${row.name}`,
                unpicked: row.similarName !== null,
                detail: describeWeapon(row),
                row,
              })),
          ),
        }
      }}
      apply={async (picks) => {
        try {
          return await apply(picks)
        } finally {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: qk.weapons }),
            queryClient.invalidateQueries({ queryKey: qk.events.sideWeapons(eventId) }),
            queryClient.invalidateQueries({ queryKey: qk.events.overview(eventId) }),
          ])
        }
      }}
      onClose={onClose}
    />
  )
}
