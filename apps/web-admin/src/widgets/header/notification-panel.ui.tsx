import styled from 'styled-components'

import { LoadingBar } from '@/shared/ui/loading-bar'
import {
  getNotificationEntityTypeLabel,
  getNotificationSubResourceLabel,
  type NotificationMessage,
} from '@/entities/notification'

// 시간 문자열은 서버(또는 게이미피케이션)에서 이미 사람이 읽기 좋은 형태로 포맷되어 오므로 그대로 표시한다.

interface NotificationPanelBodyProps {
  messages: NotificationMessage[]
  /** 데스크톱 드롭다운은 제목을 함께 표시, 모바일 모달은 헤더에 제목이 따로 있어 숨김 */
  showTitle?: boolean
  /** 첫 로드 중이면 스켈레톤 표시 (기존 목록이 있으면 깜빡임 방지를 위해 표시하지 않음) */
  isLoading?: boolean
  onMarkAllRead: () => void
  onSelect: (msg: NotificationMessage) => void
}

/**
 * 알림 패널 본문 — "모두 읽음" 헤더 + 메시지 리스트.
 * 데스크톱 드롭다운과 모바일 모달이 동일 마크업을 공유하기 위한 단일 컴포넌트.
 */
export function NotificationPanelBody({
  messages,
  showTitle = false,
  isLoading = false,
  onMarkAllRead,
  onSelect,
}: NotificationPanelBodyProps) {
  const isEmpty = messages.length === 0
  const showSkeleton = isLoading && isEmpty

  return (
    <>
      <DropdownHeaderRow>
        {showTitle && <DropdownTitle>메시지</DropdownTitle>}
        <SmallButton type="button" onClick={onMarkAllRead}>
          모두 읽음
        </SmallButton>
      </DropdownHeaderRow>
      <MessageList role="list">
        {showSkeleton && <LoadingBar label="알림을 불러오는 중" style={{ padding: '12px 16px' }} />}

        {!showSkeleton && isEmpty && (
          <EmptyNotice>
            <EmptyTitle>아직 새 소식이 없도다</EmptyTitle>
            <EmptySubtitle>새 알림이 도착하면 이곳에 표시되느니라</EmptySubtitle>
          </EmptyNotice>
        )}

        {messages.map((msg) => {
          const typeLabel = getNotificationEntityTypeLabel(msg.ownerType)
          const subLabel = getNotificationSubResourceLabel(msg.subResourceType)
          return (
            <MessageItem key={msg.id} role="listitem">
              <MessageRow $unread={!!msg.unread} onClick={() => onSelect(msg)}>
                <UnreadDot $visible={!!msg.unread} />
                <MessageBody>
                  <MessageTitleRow>
                    {typeLabel && <EntityTypeChip>{typeLabel}</EntityTypeChip>}
                    {subLabel && <SubResourceChip>{subLabel}</SubResourceChip>}
                    <MessageTitle>{String(msg.title ?? '')}</MessageTitle>
                  </MessageTitleRow>
                  {msg.preview && (
                    <MessagePreview>{String(msg.preview)}</MessagePreview>
                  )}
                  <MessageMeta>
                    {msg.time}
                    {msg.actorName ? ` · ${msg.actorName}` : ''}
                  </MessageMeta>
                </MessageBody>
              </MessageRow>
            </MessageItem>
          )
        })}
      </MessageList>
    </>
  )
}

const DropdownHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 8px 8px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
`

const DropdownTitle = styled.div`
  font-size: 13.5px;
  font-weight: 650;
  color: ${({ theme }) => theme.colors.text.primary};
`

const SmallButton = styled.button`
  height: 28px;
  padding: 0 10px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 5px;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.hover};
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border.medium};
  }
`

const MessageList = styled.div`
  max-height: 360px;
  overflow-y: auto;
  padding: 6px 2px;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.border.default};
    border-radius: 3px;
  }

  &::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) => theme.colors.border.medium};
  }
`

const EmptyNotice = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 36px 20px;
  text-align: center;
  gap: 6px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  background: ${({ theme }) => theme.colors.background.secondary};
`

const EmptyTitle = styled.div`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const EmptySubtitle = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  line-height: 1.5;
`

const MessageItem = styled.div`
  list-style: none;
`

const MessageRow = styled.button<{ $unread: boolean }>`
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 10px;
  margin-bottom: 2px;
  border: none;
  background: ${({ $unread, theme }) =>
    $unread ? theme.colors.background.secondary : 'transparent'};
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.14s ease;

  &:hover {
    background: ${({ $unread, theme }) =>
      $unread ? theme.colors.activeLight : theme.colors.hover};
  }
`

const UnreadDot = styled.span<{ $visible: boolean }>`
  width: 7px;
  height: 7px;
  margin-top: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.text.primary};
  opacity: ${({ $visible }) => ($visible ? 1 : 0)};
  flex-shrink: 0;
`

const MessageBody = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
`

const MessageTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`

const EntityTypeChip = styled.span`
  display: inline-block;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) => theme.colors.activeLight};
  flex-shrink: 0;
`

const SubResourceChip = styled.span`
  display: inline-block;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: ${({ theme }) => theme.colors.background.secondary};
  border: 1px solid ${({ theme }) => theme.colors.border.light};
  flex-shrink: 0;
`

const MessageTitle = styled.div`
  font-size: 14px;
  color: ${({ theme }) => theme.colors.text.primary};
  font-weight: 600;
  line-height: 1.45;
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

const MessagePreview = styled.div`
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`

const MessageMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.tertiary};
  font-weight: 500;
`
