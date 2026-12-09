/**
 * 엔티티 연결 모달 — 선택한 텍스트에 인물/사건/국가/정당 등을 연결.
 * 검색어·결과·선택 인덱스·로딩 등 상태는 부모가 보유하고 props로 받는 표현 컴포넌트.
 * 결과는 타입별로 그룹화해 표시하며, ↑/↓/Enter 키보드 내비를 지원한다.
 * (원본: rich-text-editor.tsx 인라인 JSX 추출 — 동작 보존)
 */
import React, { type Dispatch, type SetStateAction } from 'react'

import { createPortal } from 'react-dom'

import { FiX } from 'react-icons/fi'
import styled from 'styled-components'

import { getUploadImageUrl } from '@/shared/api/upload'
import type { MentionItem } from '@/shared/lib/mention/mention-system'
import { MENTION_TYPE_CONFIG } from '@/shared/lib/mention/mention-system'
import { Z_INDEX } from '@/shared/styles/z-index'

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: ${Z_INDEX.RICH_TEXT_EDITOR_OVERLAY};
  display: flex;
  align-items: center;
  justify-content: center;
`

const ModalCard = styled.div`
  background: ${({ theme }) => (theme.mode === 'dark' ? '#1c1c1c' : '#ffffff')};
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  box-shadow: ${({ theme }) =>
    theme.mode === 'dark'
      ? '0 16px 40px rgba(0, 0, 0, 0.5)'
      : '0 12px 32px rgba(0, 0, 0, 0.14)'};
  width: 90%;
  max-width: 600px;
  max-height: 80vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
`

const Header = styled.div`
  padding: 16px 20px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  display: flex;
  align-items: center;
  justify-content: space-between;
`

const Title = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
`

const CloseButton = styled.button`
  border: none;
  background: transparent;
  padding: 6px;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  transition:
    background 0.14s ease,
    color 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.background.tertiary};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`

const Content = styled.div`
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
  overflow-y: auto;
`

const SearchInput = styled.input`
  width: 100%;
  padding: 10px 14px;
  box-sizing: border-box;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 6px;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => (theme.mode === 'dark' ? '#161616' : '#ffffff')};
  outline: none;
  transition:
    border-color 0.14s ease,
    box-shadow 0.14s ease;

  &:focus {
    border-color: ${({ theme }) => theme.colors.text.primary};
    box-shadow: ${({ theme }) => theme.colors.focusRing.primary};
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SelectedText = styled.div`
  padding: 10px 14px;
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  border-radius: 6px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-weight: 500;

  strong {
    display: block;
    margin-bottom: 3px;
    color: ${({ theme }) => theme.colors.text.tertiary};
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
`

const EmptyNotice = styled.div`
  padding: 24px;
  text-align: center;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-size: 13px;
`

const EmptySubHint = styled.div`
  font-size: 11px;
  margin-top: 10px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  font-size: 11px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: ${({ theme }) => theme.colors.background.secondary};
  border-radius: 5px;
  margin-bottom: 4px;
`

const GroupCount = styled.span`
  margin-left: auto;
  font-size: 10px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EntityRow = styled.div<{ $selected: boolean }>`
  padding: 10px 12px;
  cursor: pointer;
  background: ${({ $selected, theme }) =>
    $selected
      ? theme.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.08)'
        : '#f2f2f2'
      : 'transparent'};
  border-radius: 6px;
  margin-bottom: 3px;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid
    ${({ $selected, theme }) =>
      $selected ? theme.colors.border.default : 'transparent'};
`

const EntityName = styled.span`
  flex: 1;
  font-weight: 500;
  font-size: 13.5px;
  color: ${({ theme }) => theme.colors.text.primary};
`

const EntitySubtitle = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const ResultsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 400px;
  overflow-y: auto;
`

interface EntityLinkModalProps {
  visible: boolean
  selectedText: string
  query: string
  results: MentionItem[]
  selectedIndex: number
  loading: boolean
  /** 서버 검색 모드 여부(entityLinkRemote) */
  remote: boolean
  /** 편집기에 넘긴 로컬 멘션 목록이 있는지(Boolean(mentionEntities)) */
  hasMentionEntities: boolean
  countryId?: string
  playClickSound: () => void
  onQueryChange: (query: string) => void
  onSelectedIndexChange: Dispatch<SetStateAction<number>>
  onInsert: (item: MentionItem) => void
  onClose: () => void
}

function EntityLinkModalComponent({
  visible,
  selectedText,
  query,
  results,
  selectedIndex,
  loading,
  remote,
  hasMentionEntities,
  countryId,
  playClickSound,
  onQueryChange,
  onSelectedIndexChange,
  onInsert,
  onClose,
}: EntityLinkModalProps) {
  if (!visible || typeof document === 'undefined') return null
  return createPortal(
    <Overlay onClick={onClose}>
      <ModalCard onClick={(event) => event.stopPropagation()}>
        <Header>
          <Title>엔티티 연결</Title>
          <CloseButton onClick={onClose} aria-label="닫기">
            <FiX size={20} />
          </CloseButton>
        </Header>
        <Content>
          <SelectedText>
            <strong>선택한 텍스트</strong>"{selectedText}"
          </SelectedText>

          <SearchInput
            type="text"
            placeholder="연결할 엔티티 검색 (인물, 사건, 국가, 정당 등)"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                onSelectedIndexChange((prev) =>
                  prev < results.length - 1 ? prev + 1 : 0,
                )
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                onSelectedIndexChange((prev) =>
                  prev > 0 ? prev - 1 : results.length - 1,
                )
              } else if (event.key === 'Enter') {
                event.preventDefault()
                if (results[selectedIndex]) {
                  onInsert(results[selectedIndex])
                }
              } else if (event.key === 'Escape') {
                event.preventDefault()
                onClose()
              }
            }}
            autoFocus
          />

          <ResultsList>
            {loading ? (
              <EmptyNotice>
                {remote && query.trim().length > 0
                  ? '서버에서 검색 중입니다…'
                  : '인물·사건·국가·정당 등 목록을 불러오는 중입니다…'}
              </EmptyNotice>
            ) : results.length === 0 ? (
              <EmptyNotice>
                {query.trim() === '' ? (
                  <>
                    {remote && !hasMentionEntities ? (
                      <>
                        검색어를 한 글자 이상 입력하면 서버에서
                        인물·사건·국가·정당 등을 찾습니다.
                        {countryId ? (
                          <span> (정당은 이 국가 소속만)</span>
                        ) : null}
                      </>
                    ) : (
                      <>
                        연결할 수 있는 항목이 없습니다. (등록된
                        인물·사건·국가·정당 등이 없거나, 이 편집기에 넘긴 목록이
                        비어 있습니다.)
                        <EmptySubHint>
                          검색어를 입력하면 목록에서 좁혀 볼 수 있습니다.
                        </EmptySubHint>
                      </>
                    )}
                  </>
                ) : (
                  '검색 결과가 없습니다'
                )}
              </EmptyNotice>
            ) : (
              (() => {
                // 타입별로 그룹화
                const grouped: Record<string, MentionItem[]> = {}
                results.forEach((item) => {
                  if (!grouped[item.type]) {
                    grouped[item.type] = []
                  }
                  grouped[item.type].push(item)
                })

                let globalIndex = 0
                return Object.entries(grouped).map(([type, items]) => {
                  const typeConfig =
                    MENTION_TYPE_CONFIG[
                      type as keyof typeof MENTION_TYPE_CONFIG
                    ]
                  const startIndex = globalIndex
                  globalIndex += items.length

                  return (
                    <div key={type} style={{ marginBottom: '12px' }}>
                      <GroupHeader>
                        {typeConfig && typeConfig.icon && (
                          <span style={{ color: typeConfig.color }}>
                            {React.createElement(typeConfig.icon, {
                              size: 14,
                            })}
                          </span>
                        )}
                        <span>{typeConfig?.label || type}</span>
                        <GroupCount>{items.length}</GroupCount>
                      </GroupHeader>
                      {items.map((item, itemIndex) => {
                        const currentIndex = startIndex + itemIndex
                        return (
                          <EntityRow
                            key={`${item.type}-${item.id}`}
                            $selected={currentIndex === selectedIndex}
                            onMouseEnter={() =>
                              onSelectedIndexChange(currentIndex)
                            }
                            onClick={() => {
                              playClickSound()
                              onInsert(item)
                            }}
                          >
                            {(() => {
                              /* 인물이며 프로필 이미지가 있으면 아바타 썸네일 —
                                 동명이인 구분에 도움. 없으면 기존 타입 아이콘. */
                              const avatarRaw =
                                item.type === 'person'
                                  ? (
                                      item.data as {
                                        imageUrl?: string | null
                                      } | null
                                    )?.imageUrl
                                  : undefined
                              if (avatarRaw) {
                                return (
                                  <img
                                    src={getUploadImageUrl(avatarRaw) || avatarRaw}
                                    alt=""
                                    loading="lazy"
                                    style={{
                                      width: 28,
                                      height: 28,
                                      flexShrink: 0,
                                      borderRadius: '50%',
                                      objectFit: 'cover',
                                      filter: 'grayscale(1)',
                                    }}
                                  />
                                )
                              }
                              if (item.icon) {
                                return (
                                  <span
                                    style={{
                                      color: item.color,
                                      flexShrink: 0,
                                    }}
                                  >
                                    {React.createElement(item.icon, {
                                      size: 18,
                                    })}
                                  </span>
                                )
                              }
                              return null
                            })()}
                            <EntityName>{item.name}</EntityName>
                            {item.subtitle && (
                              <EntitySubtitle>{item.subtitle}</EntitySubtitle>
                            )}
                          </EntityRow>
                        )
                      })}
                    </div>
                  )
                })
              })()
            )}
          </ResultsList>
        </Content>
      </ModalCard>
    </Overlay>,
    document.body,
  )
}

export const EntityLinkModal = React.memo(EntityLinkModalComponent)
