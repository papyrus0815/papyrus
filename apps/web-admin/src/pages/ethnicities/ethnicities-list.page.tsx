import React, { useEffect, useState } from 'react'

import { FiEdit2, FiPlus, FiSearch, FiTrash2, FiUsers } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'

import { DIGIT_DISPLAY } from '@/entities/event/ui/ledger-tokens'
import type { Ethnicity } from '@/shared/api/ethnicity'
import { ethnicityApi } from '@/shared/api/ethnicity'
import { getUploadImageUrl } from '@/shared/api/upload'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'

const Page = styled.div`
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
  flex-wrap: wrap;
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

const Title = styled.h1`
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

const ToolbarRight = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const SearchWrap = styled.div`
  position: relative;
  display: inline-flex;
  align-items: center;
`

const SearchIcon = styled(FiSearch)`
  position: absolute;
  left: 9px;
  pointer-events: none;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#8a8a8a' : '#737373')};
`

const SearchInput = styled.input`
  height: 30px;
  padding: 0 10px 0 28px;
  border-radius: 6px;
  min-width: 210px;
  font-size: 12.5px;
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

const SubBar = styled.div`
  padding: 8px 20px;
  font-size: 12.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1a1a1a' : '#fcfcfc')};
  border-bottom: 1px solid
    ${({ theme }) => (theme.mode === 'dark' ? '#262626' : '#e5e5e5')};
`

const Btn = styled.button<{ $primary?: boolean; $danger?: boolean; $iconOnly?: boolean }>`
  height: ${({ $iconOnly }) => ($iconOnly ? '28px' : '30px')};
  padding: ${({ $iconOnly }) => ($iconOnly ? '0 8px' : '0 12px')};
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;

  ${({ theme, $primary, $danger }) => {
    if ($primary) {
      return css`
        background: ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        color: ${theme.mode === 'dark' ? '#141414' : '#ffffff'};
        border: 1px solid ${theme.mode === 'dark' ? '#f0f0f0' : '#171717'};
        &:hover {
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
            &:hover {
              background: rgba(248, 113, 113, 0.1);
            }
          `
        : css`
            background: #ffffff;
            color: #b91c1c;
            border: 1px solid #fecaca;
            &:hover {
              background: #fef2f2;
            }
          `
    }
    return theme.mode === 'dark'
      ? css`
          background: transparent;
          color: #d4d4d4;
          border: 1px solid #2c2c2c;
          &:hover {
            background: #242424;
            color: #f0f0f0;
          }
        `
      : css`
          background: #ffffff;
          color: #262626;
          border: 1px solid #e0e0e0;
          &:hover {
            background: #f5f5f5;
            color: #171717;
          }
        `
  }}
`

const List = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
`

const ListItem = styled.li<{ $selected?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 20px;
  border-radius: 0;
  cursor: pointer;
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
          background: transparent;
          &:hover {
            background: ${theme.mode === 'dark' ? '#1e1e1e' : '#fafafa'};
          }
        `}
`

const Thumb = styled.div`
  width: 34px;
  height: 34px;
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
`

const ItemContent = styled.div`
  flex: 1;
  min-width: 0;
`

const ItemName = styled.div`
  font-weight: 600;
  font-size: 13.5px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#f0f0f0' : '#171717')};
`

const ItemMeta = styled.div`
  font-size: 12px;
  margin-top: 2px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const ItemActions = styled.div`
  display: flex;
  gap: 6px;
`

const EmptyBox = styled.div`
  padding: 64px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

const LoadingText = styled.p`
  margin: 0;
  padding: 48px 24px;
  text-align: center;
  font-size: 13px;
  color: ${({ theme }) => (theme.mode === 'dark' ? '#9e9e9e' : '#666666')};
`

export const EthnicitiesListPage: React.FC = () => {
  const navigate = useNavigate()
  const [list, setList] = useState<Ethnicity[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const load = () => {
    setLoading(true)
    ethnicityApi
      .getAll()
      .then(setList)
      .catch(() => setList([]))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return list
    const q = search.trim().toLowerCase()
    return list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        (e.nameLocal?.toLowerCase().includes(q) ?? false),
    )
  }, [list, search])

  const handleCreate = () => navigate('/ethnicities/new')
  const handleEdit = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    navigate(`/ethnicities/${id}/edit`)
  }
  const handleDelete = async (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (
      !(await confirm({
        title: '삭제 확인',
        message: `'${name}' 민족을 삭제하시겠습니까?`,
        danger: true,
      }))
    )
      return
    try {
      await ethnicityApi.delete(id)
      if (selectedId === id) setSelectedId(null)
      load()
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '삭제에 실패했습니다.')
    }
  }

  return (
    <Page>
      <TopBar>
        <TitleGroup>
          <FiUsers size={15} />
          <Title>민족 관리</Title>
          <CountBadge>
            {search.trim() ? `${filtered.length} / ${list.length}` : list.length}
          </CountBadge>
        </TitleGroup>
        <ToolbarRight>
          <SearchWrap>
            <SearchIcon size={13} />
            <SearchInput
              type="text"
              placeholder="민족명 검색..."
              aria-label="민족 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </SearchWrap>
          <Btn $primary type="button" onClick={handleCreate}>
            <FiPlus size={14} />
            민족 추가
          </Btn>
        </ToolbarRight>
      </TopBar>

      <SubBar>
        민족 마스터 데이터를 등록·수정·삭제합니다. 현대 국가 및 역사적 국가 상세에서 구성 민족으로 연결할 수 있습니다.
      </SubBar>

      {loading ? (
        <LoadingText>불러오는 중...</LoadingText>
      ) : filtered.length === 0 ? (
        <EmptyBox>
          {search
            ? '검색 결과가 없습니다.'
            : '등록된 민족이 없습니다. 민족 추가로 등록하세요.'}
        </EmptyBox>
      ) : (
        <List>
          {filtered.map((e) => (
            <ListItem
              key={e.id}
              $selected={selectedId === e.id}
              onClick={() => setSelectedId(e.id)}
            >
              <Thumb>
                {e.thumbnailUrl ? (
                  <img
                    src={getUploadImageUrl(e.thumbnailUrl)}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <FiUsers size={15} />
                )}
              </Thumb>
              <ItemContent>
                <ItemName>{e.name}</ItemName>
                <ItemMeta>
                  {e.nameLocal && `${e.nameLocal} · `}
                  {e.parent ? `상위: ${e.parent.name}` : '최상위 분류'}
                </ItemMeta>
              </ItemContent>
              <ItemActions>
                <Btn
                  type="button"
                  $iconOnly
                  onClick={(ev) => handleEdit(e.id, ev)}
                  title="수정"
                  aria-label={`${e.name} 수정`}
                >
                  <FiEdit2 size={14} />
                </Btn>
                <Btn
                  type="button"
                  $danger
                  $iconOnly
                  onClick={(ev) => handleDelete(e.id, e.name, ev)}
                  title="삭제"
                  aria-label={`${e.name} 삭제`}
                >
                  <FiTrash2 size={14} />
                </Btn>
              </ItemActions>
            </ListItem>
          ))}
        </List>
      )}
    </Page>
  )
}
