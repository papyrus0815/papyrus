import React, { useEffect, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FiArrowLeft, FiSave } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'

import { createReligion, getReligionById, updateReligion } from '@/shared/api/religions'
import { pathKeys } from '@/shared/router'
import { notify } from '@/shared/ui/toast'

import { toDateInputValue } from './religion-date'
import * as S from './religions.styles'

interface ReligionFormState {
  name: string
  foundationDate: string
  description: string
}

const EMPTY_FORM: ReligionFormState = { name: '', foundationDate: '', description: '' }

/** 종교 추가(`/religions/new`)·수정(`/religions/:id/edit`) 겸용 폼. */
export const ReligionFormPage: React.FC = () => {
  const { id: religionId } = useParams<{ id: string }>()
  const isEdit = Boolean(religionId)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ReligionFormState>(EMPTY_FORM)

  const religionQuery = useQuery({
    queryKey: ['religions', religionId],
    queryFn: () => getReligionById(religionId as string),
    enabled: isEdit,
  })

  useEffect(() => {
    const religion = religionQuery.data
    if (!religion) return
    setForm({
      name: religion.name,
      foundationDate: toDateInputValue(religion.foundationDate),
      description: religion.description ?? '',
    })
  }, [religionQuery.data])

  const goBack = () => navigate(pathKeys.religions.list())

  const saveMutation = useMutation({
    mutationFn: async (state: ReligionFormState) => {
      const payload = {
        name: state.name.trim(),
        description: state.description.trim(),
        foundationDate: state.foundationDate || undefined,
      }
      return isEdit
        ? updateReligion(religionId as string, payload)
        : createReligion(payload)
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['religions'] })
      notify.success(
        isEdit
          ? `'${saved.name}'을(를) 수정했습니다.`
          : `'${saved.name}'을(를) 추가했습니다.`,
      )
      goBack()
    },
    onError: (error) =>
      notify.error(error instanceof Error ? error.message : '저장에 실패했습니다.'),
  })

  const handleSubmit = (submitEvent: React.FormEvent) => {
    submitEvent.preventDefault()
    if (!form.name.trim()) {
      notify.error('종교명을 입력해주세요.')
      return
    }
    saveMutation.mutate(form)
  }

  if (isEdit && religionQuery.isLoading) {
    return (
      <S.Page $narrow>
        <S.TopBar>
          <S.TitleGroup>
            <S.Btn type="button" onClick={goBack} aria-label="목록으로" title="목록으로">
              <FiArrowLeft size={14} /> 목록
            </S.Btn>
            <S.Title>{isEdit ? '종교 수정' : '종교 추가'}</S.Title>
          </S.TitleGroup>
        </S.TopBar>
        <S.MutedText>불러오는 중...</S.MutedText>
      </S.Page>
    )
  }

  if (isEdit && religionQuery.isError) {
    return (
      <S.Page $narrow>
        <S.TopBar>
          <S.TitleGroup>
            <S.Btn type="button" onClick={goBack} aria-label="목록으로" title="목록으로">
              <FiArrowLeft size={14} /> 목록
            </S.Btn>
            <S.Title>종교 수정</S.Title>
          </S.TitleGroup>
        </S.TopBar>
        <S.EmptyBox>종교 정보를 불러오지 못했습니다.</S.EmptyBox>
      </S.Page>
    )
  }

  return (
    <S.Page $narrow>
      <S.TopBar>
        <S.TitleGroup>
          <S.Btn type="button" onClick={goBack} aria-label="목록으로" title="목록으로">
            <FiArrowLeft size={14} /> 목록
          </S.Btn>
          <S.Title>{isEdit ? '종교 수정' : '종교 추가'}</S.Title>
        </S.TitleGroup>
      </S.TopBar>

      <S.FormWrap>
        <S.Form onSubmit={handleSubmit}>
          <S.Row>
            <label htmlFor="religion-name">종교명 *</label>
            <input
              id="religion-name"
              type="text"
              value={form.name}
              onChange={(changeEvent) =>
                setForm((prev) => ({ ...prev, name: changeEvent.target.value }))
              }
              placeholder="예: 이슬람교"
              maxLength={100}
              autoFocus
            />
          </S.Row>
          <S.Row>
            <label htmlFor="religion-foundation-date">창시일</label>
            <input
              id="religion-foundation-date"
              type="date"
              min="0001-01-01"
              value={form.foundationDate}
              onChange={(changeEvent) =>
                setForm((prev) => ({ ...prev, foundationDate: changeEvent.target.value }))
              }
            />
            <S.Hint>
              연도만 알면 1월 1일로 넣으세요(목록에는 연도만 표시). 기원전 날짜는 아직 저장할 수 없습니다.
            </S.Hint>
          </S.Row>
          <S.Row>
            <label htmlFor="religion-description">설명</label>
            <textarea
              id="religion-description"
              value={form.description}
              onChange={(changeEvent) =>
                setForm((prev) => ({ ...prev, description: changeEvent.target.value }))
              }
              placeholder="기원·교리·확산 등 간단한 설명"
            />
          </S.Row>
          <S.Actions>
            <S.Btn type="button" onClick={goBack}>
              취소
            </S.Btn>
            <S.Btn $primary type="submit" disabled={saveMutation.isPending}>
              <FiSave size={14} />
              {saveMutation.isPending ? '저장 중...' : '저장'}
            </S.Btn>
          </S.Actions>
        </S.Form>
      </S.FormWrap>
    </S.Page>
  )
}
