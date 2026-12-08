/**
 * 역사 국가 등록/수정/삭제 모달 상태 + 저장 로직 hook.
 *
 * - 편집 대상 `HistoricalCountry`와 preset 값을 관리
 * - 서버 상세(useHistoricalCountry) 자동 조회
 * - create·update·delete 뮤테이션 일원화
 */
import { useCallback, useRef, useState } from 'react'

import type { HistoricalCountry } from '@/entities/historical-country/api'
import {
  type HistoricalMembershipRole,
  linkSuzerainMembership,
} from '@/shared/api/historical-countries'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import {
  useCreateHistoricalCountry,
  useDeleteHistoricalCountry,
  useHistoricalCountry,
  useUpdateHistoricalCountry,
} from '@/features/historical-country'

export type HistoricalCountryFormPreset =
  | { stateType: 'SHOGUNATE'; entityKind: 'REGIME' }
  | undefined

export type HistoricalCountrySavePayload = Omit<
  HistoricalCountry,
  // 건국·멸망 배경은 개요 카드 소유 — 폼 저장이 싣지 않는다(undefined=그대로)
  'id' | 'createdAt' | 'updatedAt' | 'foundingNote' | 'dissolutionNote'
> & {
  id?: string
  parentModernCountryIds?: string[]
  parentHistoricalCountryIds?: string[]
  transitionEventType?: string
  /** 후임 연결 시 전환 성격 (국가 교체 vs 정권 교체) */
  transitionScope?: 'STATE_SUCCESSION' | 'REGIME_CHANGE' | null
  /**
   * 상위국(종주국) — 신규 등록 때만. 저장 뒤 소속(Membership)으로 잇는다(계승 관계가 아니다).
   * 수정 모드의 소속 관계는 상세의 관계 탭에서 관리한다.
   */
  suzerain?: { historicalCountryId: string; role: HistoricalMembershipRole } | null
}

interface UseHistoricalCountryFormModalOptions {
  /** 저장 성공 후 호출. id는 저장된 역사 국가의 id, mode는 동작 종류. */
  onSaved?: (id: string, mode: 'create' | 'edit') => void
}

export function useHistoricalCountryFormModal(
  opts: UseHistoricalCountryFormModalOptions = {},
) {
  const createMutation = useCreateHistoricalCountry()
  const updateMutation = useUpdateHistoricalCountry()
  const deleteMutation = useDeleteHistoricalCountry()

  const [editing, setEditing] = useState<HistoricalCountry | null>(null)
  const [preset, setPreset] = useState<HistoricalCountryFormPreset>(undefined)
  const onSavedRef = useRef(opts.onSaved)
  onSavedRef.current = opts.onSaved

  // 수정 모드에서만 서버 상세를 가져온다 (parentModernCountryIds 등 전체 데이터)
  const { data: editingDetail } = useHistoricalCountry(editing?.id)

  const openCreate = useCallback(
    (initialPreset?: HistoricalCountryFormPreset) => {
      setEditing({} as HistoricalCountry)
      setPreset(initialPreset)
    },
    [],
  )

  const openEdit = useCallback((country: HistoricalCountry) => {
    setEditing(country)
    setPreset(undefined)
  }, [])

  const close = useCallback(() => {
    setEditing(null)
    setPreset(undefined)
  }, [])

  const save = useCallback(
    async (data: HistoricalCountrySavePayload) => {
      const loadingToast = notify.loading(
        data.id ? '수정하는 중...' : '등록하는 중...',
      )
      try {
        const shared = {
          name: data.name,
          // Update DTO는 null=비움, Create DTO는 null 미허용(아래에서 undefined로 생략)
          enName: data.enName ?? null,
          nameOrigin: data.nameOrigin ?? null,
          description: data.description ?? null,
          history: data.history ?? null,
          thumbnailUrl: data.thumbnailUrl ?? null,
          startEra: data.startEra ?? null,
          startYear: data.startYear ?? null,
          startMonth: data.startMonth ?? null,
          startDay: data.startDay ?? null,
          endEra: data.endEra ?? null,
          endYear: data.endYear ?? null,
          endMonth: data.endMonth ?? null,
          endDay: data.endDay ?? null,
          stateType: data.stateType,
          entityKind: data.entityKind ?? null,
          parentModernCountryIds: data.parentModernCountryIds,
          parentHistoricalCountryIds: data.parentHistoricalCountryIds,
          transitionEventType: data.transitionEventType,
          transitionScope: data.transitionScope ?? null,
        }
        let savedId: string | undefined
        if (data.id) {
          const res = await updateMutation.mutateAsync({ id: data.id, data: shared })
          savedId = res?.id ?? data.id
          notify.success('수정되었습니다', { id: loadingToast })
        } else {
          // CreateHistoricalCountryDto는 일부 필드 null 미허용 — undefined로 생략
          const res = await createMutation.mutateAsync({
            ...shared,
            enName: shared.enName ?? undefined,
            nameOrigin: shared.nameOrigin ?? undefined,
            description: shared.description ?? undefined,
            history: shared.history ?? undefined,
            thumbnailUrl: shared.thumbnailUrl ?? undefined,
            startEra: shared.startEra ?? undefined,
            startYear: shared.startYear ?? undefined,
            startMonth: shared.startMonth ?? undefined,
            startDay: shared.startDay ?? undefined,
            endEra: shared.endEra ?? undefined,
            endYear: shared.endYear ?? undefined,
            endMonth: shared.endMonth ?? undefined,
            endDay: shared.endDay ?? undefined,
          })
          savedId = res?.id
          notify.success('등록되었습니다', { id: loadingToast })
          if (savedId && data.suzerain) {
            try {
              await linkSuzerainMembership({
                memberCountryId: savedId,
                suzerainCountryId: data.suzerain.historicalCountryId,
                role: data.suzerain.role,
                start: {
                  era: data.startEra,
                  year: data.startYear,
                  month: data.startMonth,
                  day: data.startDay,
                },
                end: {
                  era: data.endEra,
                  year: data.endYear,
                  month: data.endMonth,
                  day: data.endDay,
                },
              })
            } catch (error) {
              // 나라 등록은 이미 끝났다 — 소속만 못 이었음을 알리고 상세에서 다시 잇게 한다
              notify.error(
                `상위국 소속 연결 실패 — 상세의 관계 탭에서 다시 이어 주세요: ${(error as Error).message}`,
              )
            }
          }
        }
        close()
        if (savedId) {
          onSavedRef.current?.(savedId, data.id ? 'edit' : 'create')
        }
      } catch (error) {
        notify.error(
          (data.id ? '수정 실패: ' : '등록 실패: ') + (error as Error).message,
          { id: loadingToast },
        )
        throw error
      }
    },
    [createMutation, updateMutation, close],
  )

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (
        !(await confirm({
          title: '삭제 확인',
          message: '정말 삭제하시겠습니까?',
          danger: true,
        }))
      )
        return false
      const loadingToast = notify.loading('삭제하는 중...')
      try {
        await deleteMutation.mutateAsync(id)
        notify.success('삭제되었습니다', { id: loadingToast })
        return true
      } catch (err) {
        notify.error('삭제 실패: ' + (err as Error).message, {
          id: loadingToast,
        })
        return false
      }
    },
    [deleteMutation],
  )

  /** CountryDetailFormModal의 `editing` prop에 그대로 전달하면 되는 값 */
  const editingForModal =
    editing === null ? null : editing?.id ? (editingDetail ?? editing) : editing

  return {
    editing,
    editingForModal,
    preset,
    isOpen: editing !== null,
    openCreate,
    openEdit,
    close,
    save,
    remove,
  }
}
