import React, { useMemo, useState } from 'react'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FiBookOpen, FiEdit2, FiPlus, FiTrash2 } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'

import { useReligions } from '@/shared/api/religion'
import { deleteReligion } from '@/shared/api/religions'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

import { formatFoundationDate } from './religion-date'
import * as S from './religions.styles'

/**
 * 종교 카탈로그 — 인물의 '종교' 칸이 고르는 마스터 데이터를 등록·수정·삭제한다.
 * 목록 쿼리 키는 인물 등록 폼(`useReligions`)과 같은 `['religions']`라, 여기서 고치면
 * 인물 폼의 선택지도 바로 갱신된다.
 */
export const ReligionsListPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: religions = [], isLoading, isError } = useReligions()
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const deleteMutation = useMutation({
    mutationFn: (religionId: string) => deleteReligion(religionId),
    onSuccess: (_, religionId) => {
      if (expandedId === religionId) setExpandedId(null)
      void queryClient.invalidateQueries({ queryKey: ['religions'] })
      notify.success('삭제했습니다.')
    },
    onError: (error) =>
      notify.error(error instanceof Error ? error.message : '삭제에 실패했습니다.'),
  })

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return religions
    return religions.filter(
      (religion) =>
        religion.name.toLowerCase().includes(query) ||
        (religion.description?.toLowerCase().includes(query) ?? false),
    )
  }, [religions, search])

  const handleEdit = (religionId: string, mouseEvent: React.MouseEvent) => {
    mouseEvent.stopPropagation()
    navigate(pathKeys.religions.edit(religionId))
  }

  const handleDelete = async (
    religionId: string,
    name: string,
    mouseEvent: React.MouseEvent,
  ) => {
    mouseEvent.stopPropagation()
    const ok = await confirm({
      title: '삭제 확인',
      message: `'${name}'을(를) 삭제하시겠습니까? 이 종교로 표시된 인물의 종교 칸은 비워집니다.`,
      danger: true,
    })
    if (ok) deleteMutation.mutate(religionId)
  }

  return (
    <S.Page>
      <S.TopBar>
        <S.TitleGroup>
          <FiBookOpen size={15} />
          <S.Title>종교 관리</S.Title>
          <S.CountBadge>
            {search.trim()
              ? `${filtered.length} / ${religions.length}`
              : religions.length}
          </S.CountBadge>
        </S.TitleGroup>

        <S.Toolbar>
          <S.SearchInput
            type="search"
            placeholder="종교명·설명 검색..."
            aria-label="종교 검색"
            value={search}
            onChange={(changeEvent) => setSearch(changeEvent.target.value)}
          />
          <S.Btn
            $primary
            type="button"
            onClick={() => navigate(pathKeys.religions.create())}
          >
            <FiPlus size={14} />
            종교 추가
          </S.Btn>
        </S.Toolbar>
      </S.TopBar>

      <S.Subtitle>
        종교 마스터 데이터를 등록·수정·삭제합니다. 인물 등록·수정 폼의 &lsquo;종교&rsquo; 칸에서 여기 등록한
        종교를 고를 수 있습니다.
      </S.Subtitle>

      {isLoading ? (
        <S.MutedText>불러오는 중...</S.MutedText>
      ) : isError ? (
        <S.EmptyBox>종교 목록을 불러오지 못했습니다.</S.EmptyBox>
      ) : filtered.length === 0 ? (
        <S.EmptyBox>
          {search ? '검색 결과가 없습니다.' : '등록된 종교가 없습니다. 종교 추가로 등록하세요.'}
        </S.EmptyBox>
      ) : (
        <S.List aria-label="종교 목록">
          {filtered.map((religion) => {
            const founded = formatFoundationDate(religion.foundationDate)
            const expanded = expandedId === religion.id
            return (
              <S.ListItem
                key={religion.id}
                $selected={expanded}
                aria-expanded={religion.description ? expanded : undefined}
                onClick={() => setExpandedId(expanded ? null : religion.id)}
              >
                <S.Badge aria-hidden>{religion.name.slice(0, 1)}</S.Badge>
                <S.ItemContent>
                  <S.ItemName>{religion.name}</S.ItemName>
                  <S.ItemMeta>{founded ? `창시 ${founded}` : '창시 시기 미상'}</S.ItemMeta>
                  {religion.description && (
                    <S.ItemDescription $expanded={expanded}>
                      {religion.description}
                    </S.ItemDescription>
                  )}
                </S.ItemContent>
                <S.ItemActions>
                  <S.Btn
                    type="button"
                    $iconOnly
                    onClick={(mouseEvent) => handleEdit(religion.id, mouseEvent)}
                    title="수정"
                    aria-label={`${religion.name} 수정`}
                  >
                    <FiEdit2 size={14} />
                  </S.Btn>
                  <S.Btn
                    type="button"
                    $danger
                    $iconOnly
                    disabled={deleteMutation.isPending}
                    onClick={(mouseEvent) =>
                      void handleDelete(religion.id, religion.name, mouseEvent)
                    }
                    title="삭제"
                    aria-label={`${religion.name} 삭제`}
                  >
                    <FiTrash2 size={14} />
                  </S.Btn>
                </S.ItemActions>
              </S.ListItem>
            )
          })}
        </S.List>
      )}
    </S.Page>
  )
}
