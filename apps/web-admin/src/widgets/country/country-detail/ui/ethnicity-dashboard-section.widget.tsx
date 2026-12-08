/**
 * 민족 섹션 (`/ethnicity` 우측 본문) — AI Studio 플랫 모노크롬 규격
 * 전역 민족 목록 + 등록/수정 폼 (`list | form`)
 * 좌측 EthnicityListSidebar(`?ethnicityId=`) 선택 행 앵커 및 하이라이트 연동
 */
import React, { useEffect, useState } from 'react'
import { FiArrowLeft, FiEdit2, FiPlus, FiSave, FiTrash2, FiUsers } from 'react-icons/fi'
import { useSearchParams } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import {
  useCreateEthnicity,
  useDeleteEthnicity,
  useEthnicities,
  useUpdateEthnicity,
} from '@/features/ethnicity/use-ethnicities.hook'
import type { Ethnicity } from '@/shared/api/ethnicity'
import { getUploadImageUrl } from '@/shared/api/upload'
import { confirm } from '@/shared/ui/confirm-dialog'

export function EthnicityDashboardSection() {
  const [searchParams] = useSearchParams()
  const activeEthnicityId = searchParams.get('ethnicityId')

  const { data: ethnicities = [], isLoading } = useEthnicities()
  const createEthnicity = useCreateEthnicity()
  const updateEthnicity = useUpdateEthnicity()
  const deleteEthnicity = useDeleteEthnicity()

  const [view, setView] = useState<'list' | 'form'>('list')
  const [editing, setEditing] = useState<Ethnicity | null>(null)
  const [form, setForm] = useState({
    name: '',
    nameLocal: '',
    description: '',
    thumbnailUrl: '',
    parentId: '',
  })
  const [formError, setFormError] = useState<string | null>(null)

  const list = Array.isArray(ethnicities) ? ethnicities : []
  const parentOptions = list.filter((e) => !editing || e.id !== editing.id)

  useEffect(() => {
    if (editing) {
      setForm({
        name: editing.name ?? '',
        nameLocal: editing.nameLocal ?? '',
        description: editing.description ?? '',
        thumbnailUrl: editing.thumbnailUrl ?? '',
        parentId: editing.parentId ?? '',
      })
    } else {
      setForm({
        name: '',
        nameLocal: '',
        description: '',
        thumbnailUrl: '',
        parentId: '',
      })
    }
    setFormError(null)
  }, [editing, view])

  const goToList = () => {
    setView('list')
    setEditing(null)
  }
  const openCreate = () => {
    setEditing(null)
    setView('form')
  }
  const openEdit = (e: Ethnicity) => {
    setEditing(e)
    setView('form')
  }

  const handleSave = async () => {
    setFormError(null)
    if (!form.name.trim()) {
      setFormError('민족명을 입력해주세요.')
      return
    }
    try {
      const payload = {
        name: form.name.trim(),
        nameLocal: form.nameLocal.trim() || null,
        description: form.description.trim() || null,
        thumbnailUrl: form.thumbnailUrl.trim() || null,
        parentId: form.parentId || null,
      }
      if (editing) {
        await updateEthnicity.mutateAsync({ id: editing.id, data: payload })
      } else {
        await createEthnicity.mutateAsync(payload)
      }
      goToList()
    } catch (err: unknown) {
      const msg = (err as Error)?.message?.includes('Unique constraint failed')
        ? '이미 존재하는 민족명입니다. 다른 이름을 사용해주세요.'
        : (err as Error)?.message || '저장 중 오류가 발생했습니다.'
      setFormError(msg)
    }
  }

  const handleDelete = async (id: string) => {
    if (
      !(await confirm({
        title: '삭제 확인',
        message: '이 민족을 삭제하시겠습니까?',
        danger: true,
      }))
    )
      return
    await deleteEthnicity.mutateAsync(id)
    if (editing?.id === id) goToList()
  }

  const isSaving = createEthnicity.isPending || updateEthnicity.isPending

  return (
    <Wrap>
      <TopBar>
        {view === 'form' ? (
          <>
            <TitleGroup>
              <ActionBtn type="button" onClick={goToList}>
                <FiArrowLeft size={14} /> 목록으로
              </ActionBtn>
              <Title>{editing ? '민족 수정' : '민족 등록'}</Title>
            </TitleGroup>
            <ActionBtn
              type="button"
              $primary
              onClick={handleSave}
              disabled={isSaving}
            >
              <FiSave size={14} />
              {isSaving ? '저장 중…' : editing ? '저장' : '등록'}
            </ActionBtn>
          </>
        ) : (
          <>
            <TitleGroup>
              <FiUsers size={15} />
              <Title>민족</Title>
              <CountBadge>{list.length}</CountBadge>
            </TitleGroup>
            <ActionBtn
              type="button"
              $primary
              onClick={openCreate}
              aria-label="새 민족 추가"
            >
              <FiPlus size={14} /> 새 민족 추가
            </ActionBtn>
          </>
        )}
      </TopBar>

      <SubBar>
        슬라브족·게르만족 등 구성 민족을 등록하고 관리합니다. 국가 상세의 민족 탭에서 해당 국가에 연결할 수 있습니다.
      </SubBar>

      <Section aria-label="민족 현황">
        {view === 'form' ? (
          <FormWrap>
            {formError && <ErrorBanner>{formError}</ErrorBanner>}

            <FormRow>
              <FormLabel htmlFor="eth-dash-name">
                민족명 <RequiredStar>*</RequiredStar>
              </FormLabel>
              <FormControl>
                <Input
                  id="eth-dash-name"
                  type="text"
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="예: 슬라브족"
                />
              </FormControl>
            </FormRow>

            <FormRow>
              <FormLabel htmlFor="eth-dash-local">현지명 / 원어명</FormLabel>
              <FormControl>
                <Input
                  id="eth-dash-local"
                  type="text"
                  value={form.nameLocal}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, nameLocal: e.target.value }))
                  }
                  placeholder="예: Slavs"
                />
              </FormControl>
            </FormRow>

            <FormRow>
              <FormLabel htmlFor="eth-dash-parent">상위 민족</FormLabel>
              <FormControl>
                <Select
                  id="eth-dash-parent"
                  value={form.parentId}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, parentId: e.target.value }))
                  }
                >
                  <option value="">— 없음 —</option>
                  {parentOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.nameLocal ? ` (${p.nameLocal})` : ''}
                    </option>
                  ))}
                </Select>
              </FormControl>
            </FormRow>

            <FormRow>
              <FormLabel htmlFor="eth-dash-thumb">썸네일 URL</FormLabel>
              <FormControl>
                <Input
                  id="eth-dash-thumb"
                  type="text"
                  value={form.thumbnailUrl}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, thumbnailUrl: e.target.value }))
                  }
                  placeholder="이미지 URL 입력"
                />
                {form.thumbnailUrl && (
                  <ThumbPreview>
                    <img
                      src={getUploadImageUrl(form.thumbnailUrl)}
                      alt=""
                      onError={(e) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  </ThumbPreview>
                )}
              </FormControl>
            </FormRow>

            <FormRow $noBorder>
              <FormLabel htmlFor="eth-dash-desc">설명</FormLabel>
              <FormControl>
                <Textarea
                  id="eth-dash-desc"
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="민족에 대한 설명"
                  rows={3}
                />
              </FormControl>
            </FormRow>
          </FormWrap>
        ) : isLoading ? (
          <StatusBox>불러오는 중…</StatusBox>
        ) : list.length === 0 ? (
          <StatusBox>
            <EmptyTitle>등록된 민족이 없습니다</EmptyTitle>
            <EmptyDesc>
              상단 <strong>새 민족 추가</strong> 버튼을 눌러 첫 민족을 등록해 보세요.
            </EmptyDesc>
          </StatusBox>
        ) : (
          <List>
            {list.map((e) => (
              <ListRow
                key={e.id}
                data-entity-id={e.id}
                $selected={activeEthnicityId === e.id}
              >
                <RowThumb>
                  {e.thumbnailUrl ? (
                    <img
                      src={getUploadImageUrl(e.thumbnailUrl)}
                      alt=""
                      onError={(ev) => {
                        ev.currentTarget.style.display = 'none'
                      }}
                    />
                  ) : (
                    <FiUsers size={15} />
                  )}
                </RowThumb>
                <RowMain>
                  <RowHeader>
                    <RowName>{e.name}</RowName>
                    {e.nameLocal && <RowLocal>{e.nameLocal}</RowLocal>}
                    {e.parent && <ParentChip>상위: {e.parent.name}</ParentChip>}
                  </RowHeader>
                  {e.description && <RowDesc>{e.description}</RowDesc>}
                </RowMain>
                <RowActions>
                  <ActionBtn
                    type="button"
                    $compact
                    onClick={() => openEdit(e)}
                  >
                    <FiEdit2 size={13} /> 수정
                  </ActionBtn>
                  <ActionBtn
                    type="button"
                    $compact
                    $danger
                    onClick={() => handleDelete(e.id)}
                    disabled={deleteEthnicity.isPending}
                  >
                    <FiTrash2 size={13} /> 삭제
                  </ActionBtn>
                </RowActions>
              </ListRow>
            ))}
          </List>
        )}
      </Section>
    </Wrap>
  )
}

const Wrap = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TopBar = styled.header`
  position: sticky;
  top: 0;
  z-index: 15;
  min-height: 42px;
  padding: 6px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const TitleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const Title = styled.h2`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const CountBadge = styled.span`
  ${DIGIT_DISPLAY}
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const SubBar = styled.div`
  padding: 8px 20px;
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const Section = styled.section`
  flex: 1;
  display: flex;
  flex-direction: column;
`

const ActionBtn = styled.button<{
  $primary?: boolean
  $danger?: boolean
  $compact?: boolean
}>`
  height: ${({ $compact }) => ($compact ? '28px' : '30px')};
  padding: ${({ $compact }) => ($compact ? '0 10px' : '0 12px')};
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  ${({ theme, $primary, $danger }) => {
    if ($primary) {
      return css`
        background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
        border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        &:hover:not(:disabled) {
          opacity: 0.88;
        }
      `
    }
    if ($danger) {
      return theme.mode === 'dark'
        ? css`
            background: transparent;
            color: #f87171;
            border: 1px solid rgba(248, 113, 113, 0.28);
            &:hover:not(:disabled) {
              background: rgba(248, 113, 113, 0.1);
            }
          `
        : css`
            background: #ffffff;
            color: #b91c1c;
            border: 1px solid #fecaca;
            &:hover:not(:disabled) {
              background: #fef2f2;
            }
          `
    }
    return theme.mode === 'dark'
      ? css`
          background: transparent;
          color: #d4d4d4;
          border: 1px solid #2c2c2c;
          &:hover:not(:disabled) {
            background: #242424;
            color: #f0f0f0;
          }
        `
      : css`
          background: #ffffff;
          color: #262626;
          border: 1px solid #e0e0e0;
          &:hover:not(:disabled) {
            background: #f5f5f5;
            color: #171717;
          }
        `
  }}
`

const List = styled.div`
  display: flex;
  flex-direction: column;
`

const ListRow = styled.div<{ $selected?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 11px 20px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#ececec')};
  transition: background 0.12s;

  ${({ theme, $selected }) =>
    $selected
      ? css`
          background: ${theme.mode === 'dark' ? '#242424' : '#f3f3f3'};
          box-shadow: inset 2px 0 0
            ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        `
      : css`
          &:hover {
            background: ${theme.mode === 'dark' ? '#1e1e1e' : '#fafafa'};
          }
        `}
`

const RowThumb = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const RowMain = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
`

const RowHeader = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

const RowName = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const RowLocal = styled.span`
  font-size: 12px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const ParentChip = styled.span`
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#a3a3a3' : '#525252')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#222222' : '#f4f4f4')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
`

const RowDesc = styled.p`
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#b5b5b5' : '#404040')};
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

const RowActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

const FormWrap = styled.div`
  width: 100%;
  max-width: 720px;
  padding: 16px 24px 48px;
  display: flex;
  flex-direction: column;
`

const ErrorBanner = styled.div`
  margin-bottom: 14px;
  padding: 9px 12px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f87171' : '#b91c1c')};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(248, 113, 113, 0.1)' : '#fef2f2'};
  border: 1px solid
    ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(248, 113, 113, 0.28)' : '#fecaca'};
`

const FormRow = styled.div<{ $noBorder?: boolean }>`
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
  padding: 14px 0;
  border-bottom: ${({ $noBorder, theme }) =>
    $noBorder
      ? 'none'
      : `1px solid ${theme.mode === 'dark' ? '#242424' : '#ececec'}`};

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
`

const FormLabel = styled.label`
  padding-top: 7px;
  font-size: 12.5px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#262626')};
`

const RequiredStar = styled.span`
  color: #ef4444;
`

const FormControl = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const inputStyles = css`
  width: 100%;
  max-width: 420px;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  font-family: inherit;
  transition: border-color 0.15s;
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};

  &::placeholder {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#737373' : '#8a8a8a')};
  }
  &:focus {
    outline: none;
    border-color: ${({ theme }) =>
      theme.mode === 'dark' ? '#e8e8e8' : '#171717'};
  }
`

const Input = styled.input`
  ${inputStyles}
`

const Select = styled.select`
  ${inputStyles}
  option {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  }
`

const Textarea = styled.textarea`
  ${inputStyles}
  max-width: 520px;
  min-height: 84px;
  resize: vertical;
  line-height: 1.55;
`

const ThumbPreview = styled.div`
  width: 100%;
  max-width: 220px;
  aspect-ratio: 16 / 10;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#fafafa')};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`

const StatusBox = styled.div`
  padding: 64px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const EmptyTitle = styled.h3`
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const EmptyDesc = styled.p`
  margin: 0 auto;
  max-width: 300px;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};

  strong {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
    font-weight: 600;
  }
`
