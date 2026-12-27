/**
 * 콘텐츠 댓글 스레드 (목록 + 입력). 모달(<CommentModal>)과 사건 상세 인라인 섹션이 공유.
 * 폴리모픽(ownerType+recordId)이라 추후 인물·국가 댓글에도 그대로 재사용.
 */
import { useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LuMessageCircle, LuSendHorizontal } from 'react-icons/lu'
import styled from 'styled-components'

import { notify } from '@/shared/ui/toast'
import { confirm } from '@/shared/ui/confirm-dialog'

import {
  type Comment,
  commentsQueryOptions,
  createComment,
  deleteComment,
  invalidateComments,
} from './comment.api'

interface CommentSectionProps {
  ownerType: string
  recordId: string
}

function extractMessage(error: unknown, fallback: string): string {
  const raw = (error as { message?: string })?.message
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.message) return String(parsed.message)
  } catch {
    // raw가 JSON이 아니면 그대로 사용
  }
  return raw.length < 120 ? raw : fallback
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export function CommentSection({ ownerType, recordId }: CommentSectionProps) {
  const queryClient = useQueryClient()
  const {
    data: comments,
    isLoading,
    isError,
    refetch,
  } = useQuery(commentsQueryOptions(ownerType, recordId))
  const [text, setText] = useState('')

  const createMutation = useMutation({
    mutationFn: () => createComment(ownerType, recordId, text.trim()),
    onSuccess: () => {
      setText('')
      invalidateComments(queryClient, ownerType, recordId)
    },
    onError: (error) => notify.error(extractMessage(error, '댓글 등록에 실패했습니다')),
  })

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),
    onSuccess: () => invalidateComments(queryClient, ownerType, recordId),
    onError: (error) => notify.error(extractMessage(error, '댓글 삭제에 실패했습니다')),
  })

  const handleSubmit = () => {
    if (text.trim()) createMutation.mutate()
  }

  const handleDelete = async (commentId: string) => {
    const confirmed = await confirm({
      title: '댓글 삭제',
      message: '이 댓글을 삭제할까요?',
      danger: true,
    })
    if (confirmed) deleteMutation.mutate(commentId)
  }

  const list: Comment[] = comments ?? []

  return (
    <>
      {isLoading ? (
        <Muted>댓글을 불러오는 중…</Muted>
      ) : isError ? (
        <Muted>
          댓글을 불러오지 못했습니다.{' '}
          <RetryButton type="button" onClick={() => refetch()}>
            다시 시도
          </RetryButton>
        </Muted>
      ) : list.length === 0 ? (
        <Muted>
          <LuMessageCircle aria-hidden />
          첫 댓글을 남겨보세요
        </Muted>
      ) : (
        <List>
          {list.map((comment) => (
            <Item key={comment.id}>
              {comment.authorAvatarUrl ? (
                <Avatar src={comment.authorAvatarUrl} alt="" />
              ) : (
                <AvatarFallback>{comment.authorName.charAt(0).toUpperCase()}</AvatarFallback>
              )}
              <Main>
                <MetaRow>
                  <Author>{comment.authorName}</Author>
                  <Time>{formatTime(comment.createdAt)}</Time>
                </MetaRow>
                <Text>{comment.content}</Text>
              </Main>
              {comment.canDelete && (
                <DeleteButton type="button" onClick={() => handleDelete(comment.id)}>
                  삭제
                </DeleteButton>
              )}
            </Item>
          ))}
        </List>
      )}

      <InputRow>
        <Textarea
          value={text}
          onChange={(changeEvent) => setText(changeEvent.target.value)}
          placeholder={isError ? '댓글을 사용할 수 없습니다' : '댓글을 입력하세요'}
          aria-label="댓글 입력"
          maxLength={1000}
          rows={2}
          disabled={isError}
        />
        <SubmitButton
          type="button"
          onClick={handleSubmit}
          disabled={isError || !text.trim() || createMutation.isPending}
          aria-label="댓글 등록"
          title="등록"
        >
          <LuSendHorizontal aria-hidden />
        </SubmitButton>
      </InputRow>
    </>
  )
}

const Muted = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 12px 0 16px;
  text-align: center;

  svg {
    width: 15px;
    height: 15px;
    opacity: 0.7;
  }
`

const RetryButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  text-decoration: underline;
`

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 320px;
  overflow-y: auto;
  margin-bottom: 12px;
`

const Item = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
`

const Avatar = styled.img`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
`

const AvatarFallback = styled.div`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.button.text};
  background: ${({ theme }) => theme.colors.button.primary};
  flex-shrink: 0;
`

const Main = styled.div`
  flex: 1;
  min-width: 0;
`

const MetaRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
`

const Author = styled.span`
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text.primary};
`

const Time = styled.time`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
`

const Text = styled.p`
  margin: 2px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: pre-wrap;
  word-break: break-word;
`

const DeleteButton = styled.button`
  flex-shrink: 0;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 2px 4px;
`

/* 입력칸 + 보내기 — 테두리 상자와 회색 '등록' 단추가 따로 서던 것을, 옅은 면 하나에 둥근 보내기 단추를 얹어 한 덩어리로 */
const InputRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: flex-end;
  padding: 6px 6px 6px 14px;
  border-radius: 18px;
  background: ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)')};
  transition: box-shadow 0.15s ease;

  &:focus-within {
    box-shadow: 0 0 0 2px ${({ theme }) => (theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.12)')};
  }
`

const Textarea = styled.textarea`
  flex: 1;
  resize: none;
  min-height: 40px;
  padding: 9px 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 13.5px;
  line-height: 1.5;
  font-family: inherit;

  &:focus {
    outline: none;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

const SubmitButton = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: none;
  background: ${({ theme }) => theme.colors.button.primary};
  color: ${({ theme }) => theme.colors.button.text};
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.15s ease;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover:not(:disabled) {
    transform: scale(1.05);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`
