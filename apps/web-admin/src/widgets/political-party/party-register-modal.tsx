/**
 * 정당 등록·수정 — 저장까지 스스로 하는 PartyFormModal.
 *
 * 국가 상세 「정당」 탭은 자기 목록 쿼리와 엮인 저장을 직접 다루지만, 정당 카탈로그 · 사건 상세의 정당 칸 ·
 * 사건 등록의 '정당 새로 만들기'는 "등록하고 그 정당을 돌려받는" 것만 필요하다. 예전엔 그 셋이 따로 만든
 * 간이 모달(PoliticalPartyQuickCreateModal)을 썼는데, 이념을 자유 글 한 줄로 저장하고(카탈로그 칩과 따로 놂)
 * 종류·로고·기원전 날짜가 없어 같은 정당이 어디서 등록했느냐에 따라 다른 모양으로 쌓였다. 이제 폼은 하나다.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  type CreatePoliticalPartyInput,
  type PoliticalParty,
  politicalPartyApi,
} from '@/shared/api/political-party'
import type { PoliticalPartyFormAssistResponse } from '@/shared/api/political-party-ai-assist'
import { notify } from '@/shared/ui/toast'
import { PartyFormModal } from '@/widgets/country/country-detail/ui/party-form-modal'

export interface PartyRegisterModalProps {
  /** 수정할 정당 — 없으면 등록 */
  editingPartyId?: string | null
  /** 소속 국가 처음 값(사건의 국가 등) — 폼에서 바꿀 수 있다 */
  defaultCountryId?: string | null
  defaultHistoricalCountryId?: string | null
  /** 처음 채워 둘 명칭 */
  defaultName?: string
  /** 사건 미등록 후보 등에서 이미 받아 둔 AI 초안(있으면 재호출 없이 즉시 채움) */
  initialAiDraft?: PoliticalPartyFormAssistResponse | null
  /** 열리자마자 defaultName(+ aiContextHint)으로 AI 초안을 자동 실행할지 여부 */
  autoRunAi?: boolean
  /** 사건명 등 AI 프롬프트에 함께 실을 문맥 */
  aiContextHint?: string
  onClose: () => void
  /** 저장이 끝난 정당 — 등록 후 계속으로 이어 등록한 정당은 넘기지 않는다 */
  onSaved?: (party: PoliticalParty) => void
}

export function PartyRegisterModal({
  editingPartyId = null,
  defaultCountryId = null,
  defaultHistoricalCountryId = null,
  defaultName = '',
  initialAiDraft = null,
  autoRunAi = false,
  aiContextHint,
  onClose,
  onSaved,
}: PartyRegisterModalProps) {
  const queryClient = useQueryClient()
  const isEdit = Boolean(editingPartyId)

  const createMutation = useMutation({
    mutationFn: (payload: { body: CreatePoliticalPartyInput; keepOpen?: boolean }) =>
      politicalPartyApi.create(payload.body),
    onSuccess: (saved, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['political-parties'] })
      if (variables.keepOpen) {
        notify.success(`「${saved.name}」 등록 완료 — 이어서 다음 정당을 입력하세요.`)
        return
      }
      notify.success(`「${saved.name}」 정당을 등록했습니다.`)
      onSaved?.(saved)
      onClose()
    },
    onError: (error: Error) => notify.error(error.message),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreatePoliticalPartyInput }) =>
      politicalPartyApi.update(id, body),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['political-parties'] })
      notify.success(`「${saved.name}」 정당 정보를 수정했습니다.`)
      onSaved?.(saved)
      onClose()
    },
    onError: (error: Error) => notify.error(error.message),
  })

  return (
    <PartyFormModal
      mode={isEdit ? 'edit' : 'create'}
      partyId={editingPartyId ?? undefined}
      countryId={defaultCountryId ?? undefined}
      historicalCountryId={defaultHistoricalCountryId ?? undefined}
      scopeSelectable
      defaultName={defaultName}
      initialAiDraft={initialAiDraft}
      autoRunAi={autoRunAi}
      aiContextHint={aiContextHint}
      saving={createMutation.isPending || updateMutation.isPending}
      onClose={onClose}
      onSubmitCreate={(body, options) =>
        options?.keepOpen
          ? createMutation.mutateAsync({ body, keepOpen: true })
          : createMutation.mutate({ body })
      }
      onSubmitEdit={(id, body) => updateMutation.mutate({ id, body })}
    />
  )
}
