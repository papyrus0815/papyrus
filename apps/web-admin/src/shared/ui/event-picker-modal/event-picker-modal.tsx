/**
 * 공용 사건 선택 모달 — 제목으로 서버 검색(하위 사건 포함, useEventSearch).
 * 행 클릭 시 {id, title}을 onSelect로 넘긴다(모달 닫기는 소비처 책임).
 * 포털 렌더라 소비처의 CSS 변수가 상속되지 않음 — 테마 토큰만 사용.
 * (person-detail-panel tenure-achievements의 업적 연결 피커를 일반화해 추출)
 */
import { FiSearch } from 'react-icons/fi'
import styled from 'styled-components'

import { useEventSearch } from '@/shared/hooks/use-event-search'
import { eventDateLabel } from '@/shared/lib/event-date-label'
import { Modal } from '@/shared/ui/modal'

/** 피커에서 선택된 사건 (id + 표시용 제목) */
export interface EventPickerSelection {
  id: string
  title: string
}

interface EventPickerModalProps {
  isOpen: boolean
  onClose: () => void
  onSelect: (picked: EventPickerSelection) => void
  /** 모달 헤더 제목 */
  title?: string
  /** 이미 연결된 사건 — 목록엔 두되 고를 수 없게(왜 없는지 헷갈리지 않게 숨기지 않는다) */
  excludeEventIds?: ReadonlyArray<string>
}

const EventPickerSearchRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  color: ${({ theme }) => theme.colors.text.tertiary};

  input {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    font-size: 14px;
    color: ${({ theme }) => theme.colors.text.primary};
    outline: none;
    &::placeholder {
      color: ${({ theme }) => theme.colors.text.tertiary};
    }
  }
`

const EventPickerList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  max-height: min(56vh, 400px);
  overflow-y: auto;
`

const EventPickerRow = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s;
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.hover};
  }
  &:disabled {
    cursor: default;
    opacity: 0.55;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: -2px;
  }
`

const EventPickerRowTitle = styled.span`
  font-size: 13.5px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.primary};
  word-break: break-word;
`

const EventPickerRowMeta = styled.span`
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const EventPickerEmpty = styled.p`
  margin: 0;
  padding: 28px 16px;
  text-align: center;
  font-size: 12.5px;
  color: ${({ theme }) => theme.colors.text.tertiary};
`

// ─── 소비처 트리거 행 공용 스타일 — 미선택=점선 [사건 연결] 버튼, 선택=제목 칩+해제 X ───

export const EventPickerLinkBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.text.secondary};
  background: transparent;
  border: 1px dashed ${({ theme }) => theme.colors.border.medium};
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, background 0.15s;
  &:hover {
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.text.primary};
    border-style: solid;
    background: ${({ theme }) => theme.colors.hover};
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text.primary};
    outline-offset: 2px;
  }
`

export const EventPickerLinkedChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 8px 5px 11px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? '#222222' : '#f4f4f4'};
  color: ${({ theme }) => theme.colors.text.primary};
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

export const EventPickerLinkClearBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.15s;
  &:hover {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)'};
  }
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
`

export function EventPickerModal({
  isOpen,
  onClose,
  onSelect,
  title = '사건 연결',
  excludeEventIds,
}: EventPickerModalProps) {
  const excluded = new Set(excludeEventIds ?? [])
  const {
    query: search,
    setQuery: setSearch,
    results,
    isSearching,
    isError,
    hasMore,
  } = useEventSearch(isOpen)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="narrow">
      <EventPickerSearchRow>
        <FiSearch size={14} />
        <input
          type="search"
          value={search}
          onChange={(changeEvent) => setSearch(changeEvent.target.value)}
          placeholder="사건 제목 검색"
          aria-label="사건 제목 검색"
        />
      </EventPickerSearchRow>
      <EventPickerList>
        {isError ? (
          <EventPickerEmpty>사건 목록을 불러오지 못했습니다.</EventPickerEmpty>
        ) : results.length === 0 ? (
          <EventPickerEmpty>
            {isSearching
              ? '불러오는 중…'
              : search.trim()
                ? '검색 결과가 없습니다.'
                : '등록된 사건이 없습니다.'}
          </EventPickerEmpty>
        ) : (
          <>
            {results.map((eventRow) => {
              const alreadyLinked = excluded.has(eventRow.id)
              const meta = [
                alreadyLinked ? '이미 연결됨' : null,
                eventDateLabel(eventRow),
                // 하위 사건은 어느 사건 아래인지 — 이름이 같은 전투·회담을 가른다
                eventRow.parentEventTitle ? `↳ ${eventRow.parentEventTitle}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <EventPickerRow
                  key={eventRow.id}
                  type="button"
                  disabled={alreadyLinked}
                  aria-disabled={alreadyLinked}
                  onClick={() =>
                    onSelect({
                      id: eventRow.id,
                      title: eventRow.title || '연결된 사건',
                    })
                  }
                >
                  <EventPickerRowTitle>{eventRow.title}</EventPickerRowTitle>
                  {meta && <EventPickerRowMeta>{meta}</EventPickerRowMeta>}
                </EventPickerRow>
              )
            })}
            {hasMore && (
              <EventPickerEmpty>
                {search.trim()
                  ? '결과가 더 있습니다 — 검색어를 더 구체적으로 입력하세요.'
                  : '최근 손댄 사건부터 보여 줍니다 — 제목으로 검색하세요.'}
              </EventPickerEmpty>
            )}
          </>
        )}
      </EventPickerList>
    </Modal>
  )
}
