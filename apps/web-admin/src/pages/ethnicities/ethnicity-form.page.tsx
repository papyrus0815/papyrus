import React, { useEffect, useState } from 'react'

import { FiArrowLeft, FiSave } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import styled, { css } from 'styled-components'

import type { Ethnicity } from '@/shared/api/ethnicity'
import { ethnicityApi } from '@/shared/api/ethnicity'
import { uploadImage, validateImageFile } from '@/shared/api/upload'
import { notify } from '@/shared/ui/toast'

const Page = styled.div`
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  padding-bottom: 48px;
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
  gap: 10px;
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#181818' : '#ffffff')};
`

const BackButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: transparent;
  border: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#2c2c2c' : '#e0e0e0')};
  transition: color 0.15s, background 0.15s;

  &:hover {
    color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
    background: ${({ theme }) => (theme.mode === 'dark' ? '#242424' : '#f5f5f5')};
  }
`

const Title = styled.h1`
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const FormWrap = styled.div`
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 20px 24px 0;
  box-sizing: border-box;
`

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

const Row = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;

  label {
    font-weight: 600;
    font-size: 12.5px;
    color: ${({ theme }) => (theme.mode === 'dark' ? '#d4d4d4' : '#262626')};
  }

  input,
  select,
  textarea {
    padding: 8px 10px;
    border-radius: 6px;
    font-size: 13px;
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
  }

  textarea {
    min-height: 96px;
    resize: vertical;
    font-family: inherit;
    line-height: 1.55;
  }

  select option {
    background: ${({ theme }) => (theme.mode === 'dark' ? '#1d1d1d' : '#ffffff')};
    color: ${({ theme }) => (theme.mode === 'dark' ? '#e8e8e8' : '#171717')};
  }
`

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const Btn = styled.button<{ $primary?: boolean }>`
  height: 32px;
  padding: 0 14px;
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  transition: background 0.15s, opacity 0.15s;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  ${({ theme, $primary }) =>
    $primary
      ? css`
          background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
          border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
          &:hover:not(:disabled) {
            opacity: 0.88;
          }
        `
      : theme.mode === 'dark'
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
          `}
`

const ThumbnailMeta = styled.p`
  font-size: 12px;
  margin: 2px 0 0;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const LoadingText = styled.p`
  margin: 0;
  padding: 48px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

export const EthnicityFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const isEdit = !!id && id !== 'new'
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [parentOptions, setParentOptions] = useState<Ethnicity[]>([])
  const [form, setForm] = useState({
    name: '',
    nameLocal: '',
    description: '',
    thumbnailUrl: '',
    parentId: '',
  })

  useEffect(() => {
    ethnicityApi
      .getAll()
      .then(setParentOptions)
      .catch(() => setParentOptions([]))
  }, [])

  useEffect(() => {
    if (!isEdit) return
    setLoading(true)
    ethnicityApi
      .getById(id!)
      .then((e) => {
        if (e) {
          setForm({
            name: e.name,
            nameLocal: e.nameLocal ?? '',
            description: e.description ?? '',
            thumbnailUrl: e.thumbnailUrl ?? '',
            parentId: e.parentId ?? '',
          })
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [id, isEdit])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      notify.error('민족명을 입력해주세요.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        nameLocal: form.nameLocal.trim() || null,
        description: form.description.trim() || null,
        thumbnailUrl: form.thumbnailUrl.trim() || null,
        parentId: form.parentId || null,
      }
      if (isEdit) {
        await ethnicityApi.update(id!, payload)
      } else {
        await ethnicityApi.create(payload)
      }
      navigate('/ethnicities')
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '저장에 실패했습니다.')
    } finally {
      setSaving(false)
    }
  }

  const handleFileChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0]
    if (!file) return
    try {
      validateImageFile(file)
      const result = await uploadImage(file)
      setForm((prev) => ({ ...prev, thumbnailUrl: result.url }))
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '업로드에 실패했습니다.')
    }
  }

  if (loading) {
    return (
      <Page>
        <TopBar>
          <BackButton type="button" onClick={() => navigate('/ethnicities')}>
            <FiArrowLeft size={14} /> 목록
          </BackButton>
          <Title>{isEdit ? '민족 수정' : '민족 추가'}</Title>
        </TopBar>
        <LoadingText>불러오는 중...</LoadingText>
      </Page>
    )
  }

  return (
    <Page>
      <TopBar>
        <BackButton type="button" onClick={() => navigate('/ethnicities')}>
          <FiArrowLeft size={14} /> 목록
        </BackButton>
        <Title>{isEdit ? '민족 수정' : '민족 추가'}</Title>
      </TopBar>

      <FormWrap>
        <Form onSubmit={handleSubmit}>
          <Row>
            <label htmlFor="ethnicity-name">민족명 *</label>
            <input
              id="ethnicity-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="예: 한민족"
              maxLength={100}
            />
          </Row>
          <Row>
            <label htmlFor="ethnicity-name-local">현지명 / 원어명</label>
            <input
              id="ethnicity-name-local"
              type="text"
              value={form.nameLocal}
              onChange={(e) =>
                setForm((p) => ({ ...p, nameLocal: e.target.value }))
              }
              placeholder="예: 한국어: 한민족"
              maxLength={100}
            />
          </Row>
          <Row>
            <label htmlFor="ethnicity-parent">상위 민족</label>
            <select
              id="ethnicity-parent"
              value={form.parentId}
              onChange={(e) =>
                setForm((p) => ({ ...p, parentId: e.target.value }))
              }
            >
              <option value="">— 없음 —</option>
              {parentOptions
                .filter((p) => !isEdit || p.id !== id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.nameLocal ? ` (${p.nameLocal})` : ''}
                  </option>
                ))}
            </select>
          </Row>
          <Row>
            <label htmlFor="ethnicity-description">설명</label>
            <textarea
              id="ethnicity-description"
              value={form.description}
              onChange={(e) =>
                setForm((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="민족에 대한 간단한 설명"
            />
          </Row>
          <Row>
            <label htmlFor="ethnicity-thumb">썸네일</label>
            <input
              id="ethnicity-thumb"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
            />
            {form.thumbnailUrl && (
              <ThumbnailMeta>현재: {form.thumbnailUrl}</ThumbnailMeta>
            )}
          </Row>
          <Actions>
            <Btn type="button" onClick={() => navigate('/ethnicities')}>
              취소
            </Btn>
            <Btn $primary type="submit" disabled={saving}>
              <FiSave size={14} />
              {saving ? '저장 중...' : '저장'}
            </Btn>
          </Actions>
        </Form>
      </FormWrap>
    </Page>
  )
}
